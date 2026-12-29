import { sql, type Kysely, type Transaction as Trx } from 'kysely';
import {
  checkDepositSplits,
  checkAssessmentSplits,
  checkLoanSplits,
  checkStatementSplits,
  checkWegSplits,
  checkVersion,
  planSplits,
  sameSplits,
  type Direction,
  type ReplaceSplitsOutcome,
  type SplitInput,
  type SplitTransaction,
  type TransactionId,
  type TransactionSplit,
  type TransactionSplitRepository,
  type TransactionStatus,
} from '../../domains/ledger/index.js';
import type { AuditActor, BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { lockLoansOf } from './loan-repository.js';
import { lockDepositsOf } from './security-deposit-repository.js';
import { lockStatementsOf } from './weg-annual-statement-repository.js';
import { lockAssessmentsOf } from './weg-special-assessment-repository.js';
import { unitsWithMembershipOn } from './weg-repository.js';
import { fromNumericAmount, toNumericAmount } from './money-column.js';
import { type EveryColumn } from './every-column.js';
import type { Database, TransactionSplitTable } from './schema.js';

/**
 * Columns the INSERT of a split leaves to the database: the generated ones. Every other column must be written, or the
 * typecheck fails (`EveryColumn`, #629, VC-X-145); the four links (`loan_id` and the others) are optional in `schema.ts`
 * but written, `null` when the split names none.
 */
type SplitLeftToTheDatabase = 'id' | 'created_at';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PostgreSQL implementation of the split port. The Transaction row is locked
 * `FOR UPDATE`, so a concurrent replacement (or, later, a confirm) waits and
 * then sees the new state; the split set is replaced as a whole (delete +
 * insert) in the same database transaction.
 */
export class PostgresTransactionSplitRepository implements TransactionSplitRepository {
  constructor(private readonly db: Kysely<Database>) {}

  replaceSplits(
    transactionId: string,
    mreRealmId: string,
    splits: readonly SplitInput[],
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<ReplaceSplitsOutcome> {
    if (!UUID.test(transactionId)) return Promise.resolve({ kind: 'NOT_FOUND' });
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<ReplaceSplitsOutcome> => {
        const row = await trx
          .selectFrom('ledger_transaction')
          .select(['id', 'amount', 'currency', 'direction', 'status', 'version', sql<string>`to_char(booking_date, 'YYYY-MM-DD')`.as('booking_date')])
          .where('id', '=', transactionId)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        if (row === undefined) return { kind: 'NOT_FOUND' };
        const transaction: SplitTransaction = {
          id: row.id as TransactionId,
          amount: fromNumericAmount(row.amount, row.currency),
          direction: row.direction as Direction,
          status: row.status as TransactionStatus,
          version: row.version,
        };

        const current = await currentSplits(trx, transaction.id);
        // Repeating the current set is a no-op even once frozen: naturally idempotent (§33.1).
        if (sameSplits(current, splits)) return { kind: 'REPLACED', transaction, splits: current, changed: false };

        const plan = planSplits(transaction, splits);
        if (plan.kind !== 'APPLY') return plan;
        const conflict = checkVersion(transaction.version, expectedVersions);
        if (conflict !== undefined) return conflict;

        const codes = [...new Set(splits.map((s) => s.financialCategoryCode))];
        const categories = await trx.selectFrom('financial_category').select(['id', 'code']).where('code', 'in', codes).where('active', '=', true).execute();
        const categoryIds = new Map(categories.map((c) => [c.code, c.id]));
        const unknown = codes.filter((c) => !categoryIds.has(c));
        if (unknown.length > 0) return { kind: 'UNKNOWN_CATEGORY', codes: unknown };

        const references = [...new Set(splits.flatMap((s) => (s.propertyReferenceId === null ? [] : [s.propertyReferenceId])))];
        if (references.length > 0) {
          const invalid = references.filter((id) => !UUID.test(id));
          const found =
            invalid.length === references.length
              ? []
              : await trx
                  .selectFrom('property_reference')
                  .select('id')
                  .where(
                    'id',
                    'in',
                    references.filter((id) => UUID.test(id)),
                  )
                  .where('mre_realm_id', '=', mreRealmId)
                  .execute();
          const missing = references.filter((id) => !found.some((f) => f.id === id));
          if (missing.length > 0) return { kind: 'PROPERTY_REFERENCE_NOT_FOUND', propertyReferenceIds: missing };
        }

        // §41.5: the Loans after the Transaction lock, in id order (P3-D8). A split write never reverses a Transaction.
        const loanIds = splits.flatMap((s) => (s.loanId === null ? [] : [s.loanId]));
        if (loanIds.length > 0) {
          const refusal = checkLoanSplits(
            { direction: transaction.direction, reversal: false, bookingDate: row.booking_date as BusinessDate },
            splits,
            await lockLoansOf(trx, mreRealmId, loanIds),
          );
          if (refusal !== undefined) return refusal;
        }
        // §47.2: then the security deposits, in id order (P5-D9: Transaction → Loan → SecurityDeposit).
        const depositIds = splits.flatMap((s) => (s.securityDepositId === null ? [] : [s.securityDepositId]));
        if (depositIds.length > 0) {
          const refusal = checkDepositSplits({ direction: transaction.direction, reversal: false }, splits, await lockDepositsOf(trx, mreRealmId, depositIds));
          if (refusal !== undefined) return refusal;
        }
        // §49.3: then the units of its WEG splits (Transaction → PropertyReference, P6-D9) and their memberships.
        const bookingDate = row.booking_date as BusinessDate;
        const wegRefusal = checkWegSplits({ reversal: false, bookingDate }, splits, await unitsWithMembershipOn(trx, mreRealmId, splits, bookingDate));
        if (wegRefusal !== undefined) return wegRefusal;
        // §51: then the statements its settlement splits name (Transaction → PropertyReference → statement).
        const statementIds = splits.flatMap((s) => ((s.wegAnnualStatementId ?? null) === null ? [] : [s.wegAnnualStatementId as string]));
        if (statementIds.length > 0) {
          const refusal = checkStatementSplits({ reversal: false }, splits, await lockStatementsOf(trx, mreRealmId, statementIds));
          if (refusal !== undefined) return refusal;
        }
        // §51A: then the Sonderumlagen its splits name (Transaction → PropertyReference → statement → assessment).
        const assessmentIds = splits.flatMap((s) => ((s.wegSpecialAssessmentId ?? null) === null ? [] : [s.wegSpecialAssessmentId as string]));
        if (assessmentIds.length > 0) {
          const refusal = checkAssessmentSplits({ reversal: false }, splits, await lockAssessmentsOf(trx, mreRealmId, assessmentIds));
          if (refusal !== undefined) return refusal;
        }

        await trx.deleteFrom('transaction_split').where('transaction_id', '=', transaction.id).execute();
        const inserted = await trx
          .insertInto('transaction_split')
          .values(
            splits.map(
              (split, i) =>
                ({
                  transaction_id: transaction.id,
                  mre_realm_id: mreRealmId,
                  position: i + 1,
                  amount: toNumericAmount(split.amount),
                  currency: split.amount.currency,
                  financial_category_id: categoryIds.get(split.financialCategoryCode) as string,
                  property_reference_id: split.propertyReferenceId,
                  loan_id: split.loanId,
                  security_deposit_id: split.securityDepositId,
                  weg_annual_statement_id: split.wegAnnualStatementId ?? null,
                  weg_special_assessment_id: split.wegSpecialAssessmentId ?? null,
                  description: split.description,
                  created_by: actor.actorId,
                }) satisfies EveryColumn<TransactionSplitTable, SplitLeftToTheDatabase>,
            ),
          )
          .returning(['id', 'position'])
          .execute();
        const ids = new Map(inserted.map((r) => [r.position, r.id]));

        const updated = await trx
          .updateTable('ledger_transaction')
          .set((eb) => ({ status: plan.nextStatus, version: eb('version', '+', 1), updated_at: new Date() }))
          .where('id', '=', transaction.id)
          .returning(['status', 'version'])
          .executeTakeFirstOrThrow();
        await writeAudit(trx, { type: 'Transaction', id: transaction.id }, 'SPLITS_REPLACED', actor, {
          previousVersion: transaction.version,
          newVersion: updated.version,
          metadata: {
            previousStatus: transaction.status,
            status: updated.status,
            splits: splits.map((s) => ({
              amount: s.amount.toJSON(),
              financialCategoryCode: s.financialCategoryCode,
              ...(s.propertyReferenceId === null ? {} : { propertyReferenceId: s.propertyReferenceId }),
              ...(s.loanId === null ? {} : { loanId: s.loanId }),
              ...(s.securityDepositId === null ? {} : { securityDepositId: s.securityDepositId }),
              ...((s.wegAnnualStatementId ?? null) === null ? {} : { wegAnnualStatementId: s.wegAnnualStatementId }),
              ...((s.wegSpecialAssessmentId ?? null) === null ? {} : { wegSpecialAssessmentId: s.wegSpecialAssessmentId }),
            })),
          },
        });
        return {
          kind: 'REPLACED',
          transaction: { ...transaction, status: updated.status as TransactionStatus, version: updated.version },
          splits: splits.map((split, i) => ({
            ...split,
            wegAnnualStatementId: split.wegAnnualStatementId ?? null,
            wegSpecialAssessmentId: split.wegSpecialAssessmentId ?? null,
            id: ids.get(i + 1) as string,
            position: i + 1,
          })),
          changed: true,
        };
      });
  }
}

async function currentSplits(trx: Trx<Database>, transactionId: string): Promise<TransactionSplit[]> {
  const rows = await trx
    .selectFrom('transaction_split')
    .innerJoin('financial_category', 'financial_category.id', 'transaction_split.financial_category_id')
    .select([
      'transaction_split.id',
      'transaction_split.position',
      'transaction_split.amount',
      'transaction_split.currency',
      'transaction_split.property_reference_id',
      'transaction_split.loan_id',
      'transaction_split.security_deposit_id',
      'transaction_split.weg_annual_statement_id',
      'transaction_split.weg_special_assessment_id',
      'transaction_split.description',
      'financial_category.code',
    ])
    .where('transaction_split.transaction_id', '=', transactionId)
    .orderBy('transaction_split.position')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    position: r.position,
    amount: fromNumericAmount(r.amount, r.currency),
    financialCategoryCode: r.code,
    propertyReferenceId: r.property_reference_id,
    loanId: r.loan_id,
    securityDepositId: r.security_deposit_id,
    wegAnnualStatementId: r.weg_annual_statement_id,
    wegSpecialAssessmentId: r.weg_special_assessment_id,
    description: r.description,
  }));
}
