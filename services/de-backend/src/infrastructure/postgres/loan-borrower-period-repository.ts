import { sql, type Kysely, type Transaction } from 'kysely';
import {
  historyOf,
  planBorrowerChange,
  planVoidBorrowerChange,
  withPeriodEnds,
  type BorrowerChangeRequest,
  type BorrowerHistory,
  type BorrowerPeriodStatus,
  type CreateBorrowerChangeOutcome,
  type LoanBorrowerPeriod,
  type LoanBorrowerPeriodRepository,
  type LoanBorrowerPeriodView,
  type VoidBorrowerChangeOutcome,
} from '../../domains/financing/index.js';
import { checkVersion, type AuditActor, type BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { type EveryColumn } from './every-column.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { lockLoan, lockParties } from './loan-repository.js';
import type { Database, LoanBorrowerPeriodTable } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'LoanBorrowerPeriod';
const CREATE_SCOPE = 'loan.borrower-change.create';

/** Columns the INSERT leaves to the database: the generated ones and those only a void writes. */
type LeftToTheDatabase = 'id' | 'created_at' | 'updated_at' | 'version' | 'voided_at' | 'void_reason';

/** Thrown inside the transaction to roll back the key claim and every write together. */
class Rejected extends Error {
  constructor(readonly outcome: CreateBorrowerChangeOutcome) {
    super(outcome.kind);
  }
}

/**
 * PostgreSQL implementation of the borrower history (`financing.md` "Amendment of 2027-01-01", rules 1–4; VC-X-149;
 * migration 0101). Writers take the Parties they name `FOR SHARE` in id order, then the Loan row `FOR UPDATE` (the amend's
 * order, §41.1), so a change, a void, the amend and a set append of one Loan serialise on its row.
 */
export class PostgresLoanBorrowerPeriodRepository implements LoanBorrowerPeriodRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(
    loanId: string,
    mreRealmId: string,
    request: BorrowerChangeRequest,
    actor: AuditActor,
    expectedVersions?: readonly number[],
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateBorrowerChangeOutcome> {
    if (!UUID.test(loanId)) return { kind: 'LOAN_NOT_FOUND' };
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<CreateBorrowerChangeOutcome> => {
          const ref = { mreRealmId, scope: CREATE_SCOPE, key: idempotency?.key ?? '' };
          if (idempotency !== undefined) {
            const claim = await claimIdempotencyKey(trx, ref, idempotency.fingerprint);
            if (claim.kind === 'CONFLICT') return { kind: 'IDEMPOTENCY_CONFLICT' };
            if (claim.kind === 'REPLAY') return { kind: 'REPLAYED', period: fromSnapshot(claim.result) };
          }
          const status = await lockParties(trx, request.borrowerPartyIds, mreRealmId);
          const loan = await lockLoan(trx, loanId, mreRealmId);
          if (loan === undefined) throw new Rejected({ kind: 'LOAN_NOT_FOUND' });
          const periods = await periodsOf(trx, loanId);
          const plan = planBorrowerChange(
            loan,
            periods.filter((p) => p.status === 'VALID'),
            request,
          );
          if (plan.kind !== 'APPEND') throw new Rejected(plan);
          for (const partyId of plan.newPartyIds) {
            if (!status.has(partyId)) throw new Rejected({ kind: 'PARTY_NOT_FOUND', partyId });
          }
          for (const partyId of plan.newPartyIds) {
            if (status.get(partyId) !== 'ACTIVE') throw new Rejected({ kind: 'PARTY_INACTIVE', partyId });
          }
          const conflict = checkVersion(loan.version, expectedVersions);
          if (conflict !== undefined) throw new Rejected(conflict);

          const { id } = await trx
            .insertInto('loan_borrower_period')
            .values({
              mre_realm_id: mreRealmId,
              loan_id: loanId,
              status: 'VALID' satisfies BorrowerPeriodStatus,
              valid_from: request.validFrom,
              borrower_party_ids: [...request.borrowerPartyIds],
              reason: request.reason,
              created_by: actor.actorId,
            } satisfies EveryColumn<LoanBorrowerPeriodTable, LeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          // Rule 2: the mirror, version + 1 (the Loan's ETag moves; 0101's deferred check holds it at commit).
          await writeMirror(trx, loanId, request.borrowerPartyIds);
          const created = await viewOf(trx, loanId, id);
          if (idempotency !== undefined) await recordIdempotentResult(trx, ref, id, toSnapshot(created));
          await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CREATED', actor, {
            newVersion: 1,
            metadata: { loanId, validFrom: created.validFrom, borrowerPartyIds: created.borrowerPartyIds, reason: created.reason },
          });
          return { kind: 'CREATED', period: created };
        });
    } catch (error) {
      if (error instanceof Rejected) return error.outcome;
      throw error;
    }
  }

  async void(
    loanId: string,
    borrowerPeriodId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidBorrowerChangeOutcome> {
    if (!UUID.test(loanId) || !UUID.test(borrowerPeriodId)) return { kind: 'NOT_FOUND' };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<VoidBorrowerChangeOutcome> => {
        const loan = await lockLoan(trx, loanId, mreRealmId);
        if (loan === undefined) return { kind: 'NOT_FOUND' };
        const periods = await periodsOf(trx, loanId);
        const current = periods.find((p) => p.id === borrowerPeriodId);
        if (current === undefined) return { kind: 'NOT_FOUND' };
        const plan = planVoidBorrowerChange(loan, current, periods);
        if (plan.kind === 'UNCHANGED')
          return { kind: 'VOIDED', period: withPeriodEnds(periods).find((p) => p.id === borrowerPeriodId) as LoanBorrowerPeriodView, changed: false };
        if (plan.kind !== 'VOID') return plan;
        const conflict = checkVersion(current.version, expectedVersions);
        if (conflict !== undefined) return conflict;
        // After rule 4's refusals, before any write (nach Vollmacht des Projektinhabers, AGENTS.md §33A, 2027-01-02): a
        // borrower the restored list names again must be ACTIVE, as rule 3's change and 0024's `loan_parties` demand. A
        // plain read, no lock: the lock order stays the Loan row alone, and 0024's trigger still guards the write.
        const inactive = await inactiveAmong(
          trx,
          mreRealmId,
          plan.restored.filter((id) => !loan.borrowerPartyIds.includes(id)),
        );
        if (inactive !== undefined) return { kind: 'PARTY_INACTIVE', partyId: inactive };
        await trx
          .updateTable('loan_borrower_period')
          .set({ status: 'VOID' satisfies BorrowerPeriodStatus, voided_at: at, void_reason: reason, version: current.version + 1, updated_at: at })
          .where('id', '=', borrowerPeriodId)
          .execute();
        // Rule 4: the mirror returns to the period before.
        await writeMirror(trx, loanId, plan.restored);
        const voided = await viewOf(trx, loanId, borrowerPeriodId);
        await writeAudit(trx, { type: ENTITY_TYPE, id: borrowerPeriodId }, 'VOIDED', actor, {
          previousVersion: current.version,
          newVersion: voided.version,
          metadata: { loanId, reason },
        });
        return { kind: 'VOIDED', period: voided, changed: true };
      });
  }

  async list(loanId: string, mreRealmId: string): Promise<readonly LoanBorrowerPeriodView[] | undefined> {
    if (!UUID.test(loanId)) return undefined;
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const loan = await trx.selectFrom('loan').select('id').where('id', '=', loanId).where('mre_realm_id', '=', mreRealmId).executeTakeFirst();
        return loan === undefined ? undefined : withPeriodEnds(await periodsOf(trx, loanId));
      });
  }
}

/** The first of the given Parties (in the given order) that is not `ACTIVE` in the Realm, if any. */
async function inactiveAmong(trx: Transaction<Database>, mreRealmId: string, partyIds: readonly string[]): Promise<string | undefined> {
  if (partyIds.length === 0) return undefined;
  const rows = await trx
    .selectFrom('party')
    .select(['id', 'status'])
    .where('id', 'in', [...partyIds])
    .where('mre_realm_id', '=', mreRealmId)
    .execute();
  const status = new Map(rows.map((r) => [r.id, r.status]));
  return partyIds.find((id) => status.get(id) !== 'ACTIVE');
}

/** The Loan's `borrower_party_ids` set to the latest `VALID` period's list, `version` + 1. */
async function writeMirror(trx: Transaction<Database>, loanId: string, borrowerPartyIds: readonly string[]): Promise<void> {
  await trx
    .updateTable('loan')
    .set((eb) => ({ borrower_party_ids: [...borrowerPartyIds], version: eb('version', '+', 1), updated_at: new Date() }))
    .where('id', '=', loanId)
    .execute();
}

/** Every period of the Loan (`VALID` and `VOID`), in `validFrom`, `createdAt`, id order; the caller checked the Realm. */
export async function periodsOf(trx: Transaction<Database> | Kysely<Database>, loanId: string): Promise<LoanBorrowerPeriod[]> {
  const rows = await trx
    .selectFrom('loan_borrower_period')
    .select([
      'id',
      'loan_id',
      'status',
      sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
      'borrower_party_ids',
      'reason',
      'created_at',
      'voided_at',
      'void_reason',
      'version',
    ])
    .where('loan_id', '=', loanId)
    .orderBy('valid_from')
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    loanId: r.loan_id,
    status: r.status as BorrowerPeriodStatus,
    validFrom: r.valid_from as BusinessDate,
    borrowerPartyIds: [...r.borrower_party_ids],
    reason: r.reason,
    createdAt: r.created_at,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
    version: r.version,
  }));
}

/** The periods of the given Loans (`VALID` and `VOID`), keyed by `loanId`, in the caller's snapshot (the export, §58S). */
export async function periodsOfLoans(trx: Transaction<Database>, loanIds: readonly string[]): Promise<Map<string, LoanBorrowerPeriodView[]>> {
  const result = new Map<string, LoanBorrowerPeriodView[]>();
  for (const loanId of [...new Set(loanIds)].sort()) result.set(loanId, withPeriodEnds(await periodsOf(trx, loanId)));
  return result;
}

async function viewOf(trx: Transaction<Database>, loanId: string, id: string): Promise<LoanBorrowerPeriodView> {
  return withPeriodEnds(await periodsOf(trx, loanId)).find((p) => p.id === id) as LoanBorrowerPeriodView;
}

/**
 * The borrowers (§41.1) of the given Loans of the Realm, keyed by `loanId` (a Loan of another Realm is absent): what the
 * tax-year view, the part change, the capitalised items and the end of letting read (VC-X-115 rules 3, 5–7 and 10,
 * VC-X-146, VC-X-148), in the caller's snapshot. VC-X-149 (Amendment of 2027-01-01, rules 6–8): the dated history of
 * each Loan's `VALID` borrower periods; a Loan without a dated change has one period, today's list for every date.
 */
export async function loanBorrowersOf(trx: Transaction<Database>, mreRealmId: string, loanIds: readonly string[]): Promise<Map<string, BorrowerHistory>> {
  if (loanIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('loan_borrower_period as p')
    .innerJoin('loan as l', (join) => join.onRef('l.id', '=', 'p.loan_id').onRef('l.mre_realm_id', '=', 'p.mre_realm_id'))
    .select(['p.loan_id', sql<string>`to_char(p.valid_from, 'YYYY-MM-DD')`.as('valid_from'), 'p.borrower_party_ids'])
    .where('p.loan_id', 'in', [...loanIds])
    .where('l.mre_realm_id', '=', mreRealmId)
    .where('p.status', '=', 'VALID')
    .orderBy('p.loan_id')
    .orderBy('p.valid_from')
    .execute();
  const byLoan = new Map<string, { status: 'VALID'; validFrom: BusinessDate; borrowerPartyIds: string[] }[]>();
  for (const r of rows) {
    byLoan.set(r.loan_id, [
      ...(byLoan.get(r.loan_id) ?? []),
      { status: 'VALID', validFrom: r.valid_from as BusinessDate, borrowerPartyIds: [...r.borrower_party_ids] },
    ]);
  }
  return new Map([...byLoan].map(([loanId, periods]) => [loanId, historyOf(periods)]));
}

/** The created period as JSON for the idempotency store: timestamps ISO. */
interface PeriodSnapshot extends Omit<LoanBorrowerPeriodView, 'createdAt' | 'voidedAt'> {
  readonly createdAt: string;
  readonly voidedAt: string | null;
}

function toSnapshot(period: LoanBorrowerPeriodView): PeriodSnapshot {
  return { ...period, createdAt: period.createdAt.toISOString(), voidedAt: period.voidedAt?.toISOString() ?? null };
}

/** Written by toSnapshot in the same codebase, so its shape is trusted. */
function fromSnapshot(result: unknown): LoanBorrowerPeriodView {
  const s = result as PeriodSnapshot;
  return { ...s, createdAt: new Date(s.createdAt), voidedAt: s.voidedAt === null ? null : new Date(s.voidedAt) };
}
