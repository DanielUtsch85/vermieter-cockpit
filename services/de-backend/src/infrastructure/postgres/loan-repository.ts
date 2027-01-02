import { sql, type Kysely, type Selection, type Transaction } from 'kysely';
import {
  planAmend,
  planClose,
  planVoid,
  refused,
  versionRefused,
  type CloseLoanOutcome,
  type CloseRequest,
  type CountedSplit,
  type LoanSplitCategory,
  type AmendLoanOutcome,
  type ClosingReason,
  type CreateLoanOutcome,
  type Loan,
  type LoanChanges,
  type LoanFilter,
  type LoanId,
  type LoanPage,
  type LoanRefusal,
  type LoanRepository,
  type LoanStatus,
  type NewLoan,
  type VoidLoanOutcome,
} from '../../domains/financing/index.js';
import { checkVersion, type AuditActor, type BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { fromNumericAmount, toNumericAmount } from './money-column.js';
import { type EveryColumn } from './every-column.js';
import type { Database, LoanTable } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'Loan';
const CREATE_SCOPE = 'loan.create';

/** Every column, the dates as `YYYY-MM-DD` text and the principal as text (exact). */
const COLUMNS = [
  'id',
  'mre_realm_id',
  'status',
  'lender_party_id',
  'borrower_party_ids',
  sql<string>`principal_original::text`.as('principal_original'),
  'currency',
  sql<string>`to_char(start_date, 'YYYY-MM-DD')`.as('start_date'),
  sql<string | null>`to_char(disbursement_date, 'YYYY-MM-DD')`.as('disbursement_date'),
  sql<string | null>`to_char(maturity_date, 'YYYY-MM-DD')`.as('maturity_date'),
  'contract_number',
  'acquisition_id',
  'source_references',
  'notes',
  'voided_at',
  'void_reason',
  sql<string | null>`to_char(closing_date, 'YYYY-MM-DD')`.as('closing_date'),
  'closing_reason',
  'refinanced_by_loan_id',
  'closing_note',
  'created_at',
  'version',
] as const;

/** The row as `COLUMNS` reads it; derived from the list, so the two cannot drift apart (#629, VC-X-145). */
type LoanRow = Selection<Database, 'loan', (typeof COLUMNS)[number]>;

/**
 * Columns the INSERT of `create` leaves to the database: the generated ones, and those a later step writes (void,
 * close). Every other column must be written, or the typecheck fails (`EveryColumn`).
 */
type LeftToTheDatabase =
  'id' | 'created_at' | 'updated_at' | 'version' | 'voided_at' | 'void_reason' | 'closing_date' | 'closing_reason' | 'refinanced_by_loan_id' | 'closing_note';

/** Column of each amendable field. */
const COLUMN = {
  lenderPartyId: 'lender_party_id',
  borrowerPartyIds: 'borrower_party_ids',
  maturityDate: 'maturity_date',
  contractNumber: 'contract_number',
  sourceReferences: 'source_references',
  notes: 'notes',
} as const;

/** Thrown inside the transaction to roll back the key claim and every write together. */
class Rejected extends Error {
  constructor(readonly refusal: LoanRefusal) {
    super(refusal.reason);
  }
}

/** Unknown, of another Realm or malformed alike, so existence does not leak. */
const notFound = (loanId: string) => refused({ reason: 'LOAN_NOT_FOUND', details: { loanId } });

/** PostgreSQL implementation of the Loan port (api-design.md §41.1). */
export class PostgresLoanRepository implements LoanRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(loan: NewLoan, actor: AuditActor, idempotency?: { readonly key: string; readonly fingerprint: string }): Promise<CreateLoanOutcome> {
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<CreateLoanOutcome> => {
          const keyed =
            idempotency === undefined
              ? undefined
              : { ref: { mreRealmId: loan.mreRealmId, scope: CREATE_SCOPE, key: idempotency.key }, fingerprint: idempotency.fingerprint };
          if (keyed !== undefined) {
            const claim = await claimIdempotencyKey(trx, keyed.ref, keyed.fingerprint);
            if (claim.kind === 'CONFLICT') return refused({ reason: 'IDEMPOTENCY_CONFLICT', details: {} });
            if (claim.kind === 'REPLAY') return { kind: 'REPLAYED', loan: fromSnapshot(claim.result) };
          }
          // Lender, then each borrower, in the order given (§41.1); all locked FOR SHARE in id order first.
          const named = [loan.lenderPartyId, ...loan.borrowerPartyIds];
          const status = await lockParties(trx, named, loan.mreRealmId);
          for (const partyId of named) {
            if (!status.has(partyId)) throw new Rejected({ reason: 'PARTY_NOT_FOUND', details: { partyId } });
          }
          if (loan.acquisitionId !== null) {
            const acquisition = await trx
              .selectFrom('acquisition')
              .select('id')
              .where('id', '=', loan.acquisitionId)
              .where('mre_realm_id', '=', loan.mreRealmId)
              .executeTakeFirst();
            if (acquisition === undefined) throw new Rejected({ reason: 'ACQUISITION_NOT_FOUND', details: { acquisitionId: loan.acquisitionId } });
          }
          for (const partyId of named) {
            if (status.get(partyId) !== 'ACTIVE') throw new Rejected({ reason: 'PARTY_INACTIVE', details: { partyId } });
          }

          const { id } = await trx
            .insertInto('loan')
            .values({
              mre_realm_id: loan.mreRealmId,
              status: 'ACTIVE' satisfies LoanStatus,
              lender_party_id: loan.lenderPartyId,
              borrower_party_ids: [...loan.borrowerPartyIds],
              principal_original: toNumericAmount(loan.principalOriginal),
              currency: loan.principalOriginal.currency,
              start_date: loan.startDate,
              disbursement_date: loan.disbursementDate,
              maturity_date: loan.maturityDate,
              contract_number: loan.contractNumber,
              acquisition_id: loan.acquisitionId,
              source_references: [...loan.sourceReferences],
              notes: loan.notes,
              created_by: actor.actorId,
            } satisfies EveryColumn<LoanTable, LeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          const created = await readOne(trx, id);
          if (keyed !== undefined) await recordIdempotentResult(trx, keyed.ref, id, toSnapshot(created));
          await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CREATED', actor, {
            newVersion: created.version,
            metadata: {
              principalOriginal: created.principalOriginal.toJSON(),
              startDate: created.startDate,
              disbursementDate: created.disbursementDate,
              maturityDate: created.maturityDate,
              lenderPartyId: created.lenderPartyId,
              borrowerPartyIds: created.borrowerPartyIds,
              acquisitionId: created.acquisitionId,
            },
          });
          return { kind: 'CREATED', loan: created };
        });
    } catch (error) {
      if (error instanceof Rejected) return refused(error.refusal);
      throw error;
    }
  }

  async findById(id: string, mreRealmId: string): Promise<Loan | undefined> {
    if (!UUID.test(id)) return undefined;
    const row = await this.db.selectFrom('loan').select(COLUMNS).where('id', '=', id).where('mre_realm_id', '=', mreRealmId).executeTakeFirst();
    return row === undefined ? undefined : toLoan(row);
  }

  async list(mreRealmId: string, filter: LoanFilter, page: { readonly page: number; readonly pageSize: number }): Promise<LoanPage> {
    // Count and page in one snapshot, so `total` and `items` agree.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const filtered = () => {
          let query = trx.selectFrom('loan').where('mre_realm_id', '=', mreRealmId);
          if (filter.status !== undefined) query = query.where('status', '=', filter.status);
          if (filter.acquisitionId !== undefined) query = query.where('acquisition_id', '=', filter.acquisitionId);
          const partyId = filter.partyId;
          if (partyId !== undefined) {
            query = query.where((eb) =>
              // VC-X-149 (rule 9): the lender, or a borrower of any VALID period (the mirror is the latest one).
              eb.or([
                eb('lender_party_id', '=', partyId),
                eb.exists(
                  eb
                    .selectFrom('loan_borrower_period as p')
                    .select('p.id')
                    .whereRef('p.loan_id', '=', 'loan.id')
                    .where('p.status', '=', 'VALID')
                    .where(sql<boolean>`p.borrower_party_ids @> ARRAY[${partyId}]::uuid[]`),
                ),
              ]),
            );
          }
          return query;
        };
        const { n } = await filtered()
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .executeTakeFirstOrThrow();
        const rows = await filtered()
          .select(COLUMNS)
          .orderBy('start_date', 'desc')
          .orderBy('created_at', 'desc')
          .orderBy('id')
          .limit(page.pageSize)
          .offset((page.page - 1) * page.pageSize)
          .execute();
        return { items: rows.map(toLoan), page: page.page, pageSize: page.pageSize, total: Number(n) };
      });
  }

  async amend(id: string, mreRealmId: string, changes: LoanChanges, actor: AuditActor, expectedVersions?: readonly number[]): Promise<AmendLoanOutcome> {
    if (!UUID.test(id)) return notFound(id);
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<AmendLoanOutcome> => {
        // Parties → Loan (§41.1): every Party the changes name, a superset of the newly named ones, FOR SHARE first.
        const named = [...(changes.lenderPartyId === undefined ? [] : [changes.lenderPartyId]), ...(changes.borrowerPartyIds ?? [])];
        const status = await lockParties(trx, named, mreRealmId);
        const row = await trx.selectFrom('loan').select(COLUMNS).where('id', '=', id).where('mre_realm_id', '=', mreRealmId).forUpdate().executeTakeFirst();
        if (row === undefined) return notFound(id);
        const current = toLoan(row);
        const plan = planAmend(current, changes);
        if (plan.kind === 'UNCHANGED') return { kind: 'AMENDED', loan: current, changed: false };
        if (plan.kind !== 'AMEND') return plan;
        // VC-X-149 (edge case 6): a new lender is a borrower of no earlier VALID period either (the latest is the list the
        // amend corrects, rule 5, which planAmend checked); no position in the body names it, so the field is the lender.
        if (plan.changed.includes('lenderPartyId')) {
          const earlier = await trx
            .selectFrom('loan_borrower_period')
            .select('id')
            .where('loan_id', '=', id)
            .where('status', '=', 'VALID')
            .where(sql<boolean>`borrower_party_ids @> ARRAY[${plan.values.lenderPartyId}]::uuid[]`)
            .where(sql<boolean>`valid_from < (SELECT max(valid_from) FROM loan_borrower_period WHERE loan_id = ${id} AND status = 'VALID')`)
            .executeTakeFirst();
          if (earlier !== undefined)
            return refused({ reason: 'LOAN_FIELDS_INVALID', details: { fields: [{ field: 'lenderPartyId', code: 'LENDER_IS_BORROWER' }] } });
        }
        for (const partyId of plan.newPartyIds) {
          if (!status.has(partyId)) return refused({ reason: 'PARTY_NOT_FOUND', details: { partyId } });
        }
        for (const partyId of plan.newPartyIds) {
          if (status.get(partyId) !== 'ACTIVE') return refused({ reason: 'PARTY_INACTIVE', details: { partyId } });
        }
        const conflict = checkVersion(current.version, expectedVersions);
        if (conflict !== undefined) return versionRefused(conflict);
        await trx
          .updateTable('loan')
          .set((eb) => ({
            ...Object.fromEntries(plan.changed.map((field) => [COLUMN[field], toColumn(plan.values[field])])),
            version: eb('version', '+', 1),
            updated_at: new Date(),
          }))
          .where('id', '=', id)
          .execute();
        const amended = await readOne(trx, id);
        await writeAudit(trx, { type: ENTITY_TYPE, id }, 'AMENDED', actor, {
          previousVersion: current.version,
          newVersion: amended.version,
          metadata: { changes: Object.fromEntries(plan.changed.map((field) => [field, { from: current[field], to: amended[field] }])) },
        });
        return { kind: 'AMENDED', loan: amended, changed: true };
      });
  }

  async close(id: string, mreRealmId: string, request: CloseRequest, actor: AuditActor, expectedVersions?: readonly number[]): Promise<CloseLoanOutcome> {
    if (!UUID.test(id)) return notFound(id);
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<CloseLoanOutcome> => {
        // P3-D8: the Loan and the named one in id order, so two closes naming each other cannot deadlock.
        const locked = await lockLoansOf(trx, mreRealmId, [id, ...(request.refinancedByLoanId === null ? [] : [request.refinancedByLoanId])]);
        if (!locked.has(id)) return notFound(id);
        const current = (await readLoanIn(trx, id, mreRealmId)) as Loan;
        const refinancing =
          request.reason === 'REFINANCED' && request.refinancedByLoanId !== null && locked.has(request.refinancedByLoanId)
            ? await readLoanIn(trx, request.refinancedByLoanId, mreRealmId)
            : undefined;
        // Read after the Loan lock and unlocked: a split write takes the Loan row after its Transaction (P3-D8).
        const after = await trx
          .selectFrom('transaction_split as s')
          .innerJoin('ledger_transaction as t', 't.id', 's.transaction_id')
          .select(['s.transaction_id', sql<string>`to_char(t.booking_date, 'YYYY-MM-DD')`.as('booking_date')])
          .where('s.loan_id', '=', id)
          .where(sql<boolean>`t.booking_date > ${request.closingDate}::date`)
          .where('t.status', '<>', 'CORRECTED')
          .where((eb) => eb.or([eb('t.correction_role', 'is', null), eb('t.correction_role', '<>', 'REVERSAL')]))
          .execute();
        const plan = planClose(
          current,
          request,
          refinancing,
          after.map((r) => ({ transactionId: r.transaction_id, bookingDate: r.booking_date as BusinessDate })),
          await countedSplitsOf(trx, id),
        );
        if (plan.kind === 'UNCHANGED') return { kind: 'CLOSED', loan: current, changed: false };
        if (plan.kind !== 'CLOSE') return plan;
        const conflict = checkVersion(current.version, expectedVersions);
        if (conflict !== undefined) return versionRefused(conflict);
        const at = new Date();
        await trx
          .updateTable('loan')
          .set({
            status: 'CLOSED' satisfies LoanStatus,
            closing_date: request.closingDate,
            closing_reason: request.reason,
            refinanced_by_loan_id: request.refinancedByLoanId,
            closing_note: request.closingNote,
            version: plan.next.version,
            updated_at: at,
          })
          .where('id', '=', id)
          .execute();
        const closed = await readOne(trx, id);
        await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CLOSED', actor, {
          previousVersion: current.version,
          newVersion: closed.version,
          metadata: {
            closingDate: request.closingDate,
            reason: request.reason,
            refinancedByLoanId: request.refinancedByLoanId,
            closingNote: request.closingNote,
            settledAmount: signedAmount(plan.settledAmount, closed.principalOriginal.currency),
          },
        });
        return { kind: 'CLOSED', loan: closed, changed: true };
      });
  }

  async void(id: string, mreRealmId: string, reason: string, at: Date, actor: AuditActor, expectedVersions?: readonly number[]): Promise<VoidLoanOutcome> {
    if (!UUID.test(id)) return notFound(id);
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<VoidLoanOutcome> => {
        const row = await trx.selectFrom('loan').select(COLUMNS).where('id', '=', id).where('mre_realm_id', '=', mreRealmId).forUpdate().executeTakeFirst();
        if (row === undefined) return notFound(id);
        const current = toLoan(row);
        // The splits naming the Loan, reversals included, read after the Loan lock and unlocked (P3-D8): a split write
        // takes the Loan row after its Transaction, so it either committed before this lock (and is seen) or waits.
        const splits = await trx.selectFrom('transaction_split').select('transaction_id').distinct().where('loan_id', '=', id).execute();
        // A Loan that took over another is never voided (§41.7, review on #71); a close naming it writes this row.
        const refinanced = await trx.selectFrom('loan').select('id').where('refinanced_by_loan_id', '=', id).where('status', '=', 'CLOSED').execute();
        const plan = planVoid(
          current,
          reason,
          at,
          splits.map((s) => s.transaction_id),
          refinanced.map((l) => l.id),
        );
        if (plan.kind === 'UNCHANGED') return { kind: 'VOIDED', loan: current, changed: false };
        if (plan.kind !== 'VOID') return plan;
        const conflict = checkVersion(current.version, expectedVersions);
        if (conflict !== undefined) return versionRefused(conflict);
        await trx
          .updateTable('loan')
          .set({ status: plan.next.status, voided_at: at, void_reason: reason, version: plan.next.version, updated_at: at })
          .where('id', '=', id)
          .execute();
        const voided = await readOne(trx, id);
        await writeAudit(trx, { type: ENTITY_TYPE, id }, 'VOIDED', actor, {
          previousVersion: current.version,
          newVersion: voided.version,
          metadata: { reason },
        });
        return { kind: 'VOIDED', loan: voided, changed: true };
      });
  }
}

/** Signed cents as `{ amount, currency }` for an AuditRecord. */
function signedAmount(cents: bigint, currency: string): { readonly amount: string; readonly currency: string } {
  const abs = cents < 0n ? -cents : cents;
  return { amount: `${cents < 0n ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`, currency };
}

/** The Parties of the Realm among `ids`, locked `FOR SHARE` in id order, with their status. */
export async function lockParties(trx: Transaction<Database>, ids: readonly string[], mreRealmId: string): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter((id) => UUID.test(id)).sort();
  if (unique.length === 0) return new Map();
  const rows = await trx
    .selectFrom('party')
    .select(['id', 'status'])
    .where('id', 'in', unique)
    .where('mre_realm_id', '=', mreRealmId)
    .orderBy('id')
    .forShare()
    .execute();
  return new Map(rows.map((p) => [p.id, p.status]));
}

/** An amendable value as its column takes it (arrays copied, dates as text). */
function toColumn(value: unknown): unknown {
  return Array.isArray(value) ? [...(value as unknown[])] : value;
}

/** One Loan of the Realm inside the caller's transaction (for writers that locked it first). */
export async function readLoanIn(trx: Transaction<Database>, id: string, mreRealmId: string): Promise<Loan | undefined> {
  if (!UUID.test(id)) return undefined;
  const row = await trx.selectFrom('loan').select(COLUMNS).where('id', '=', id).where('mre_realm_id', '=', mreRealmId).executeTakeFirst();
  return row === undefined ? undefined : toLoan(row);
}

/** The Loan of the Realm, locked `FOR UPDATE` (P3-D8: the Loan row before its terms or allocation sets). */
export async function lockLoan(trx: Transaction<Database>, loanId: string, mreRealmId: string): Promise<Loan | undefined> {
  const row = await trx.selectFrom('loan').select('id').where('id', '=', loanId).where('mre_realm_id', '=', mreRealmId).forUpdate().executeTakeFirst();
  return row === undefined ? undefined : readLoanIn(trx, loanId, mreRealmId);
}

/**
 * The status of each named Loan of the Realm, locked `FOR UPDATE` in id order (§41.5, P3-D8): a split write takes
 * them after its Transaction lock, so two writers with the same Loans never wait on each other crosswise. Unknown,
 * foreign and malformed ids are simply absent.
 */
export async function lockLoansOf(trx: Transaction<Database>, mreRealmId: string, loanIds: readonly string[]): Promise<Map<string, LockedLoan>> {
  const ids = [...new Set(loanIds)].filter((id) => UUID.test(id)).sort();
  if (ids.length === 0) return new Map();
  const rows = await trx
    .selectFrom('loan')
    .select(['id', 'status', sql<string | null>`to_char(closing_date, 'YYYY-MM-DD')`.as('closing_date')])
    .where('id', 'in', ids)
    .where('mre_realm_id', '=', mreRealmId)
    .orderBy('id')
    .forUpdate()
    .execute();
  return new Map(rows.map((r) => [r.id, { status: r.status, closingDate: r.closing_date as BusinessDate | null }]));
}

/** A Loan as a split write checks it (§41.5, §41.7). */
export interface LockedLoan {
  readonly status: string;
  readonly closingDate: BusinessDate | null;
}

/**
 * The splits that count for the Loan (§41.5): with its `loanId`, of a current Transaction (`CONFIRMED` or
 * `RECONCILED`), not a reversal; by booking date, then Transaction and position.
 */
export async function countedSplitsOf(trx: Transaction<Database>, loanId: string): Promise<CountedSplit[]> {
  const rows = await trx
    .selectFrom('transaction_split as s')
    .innerJoin('ledger_transaction as t', 't.id', 's.transaction_id')
    .innerJoin('financial_category as c', 'c.id', 's.financial_category_id')
    .select([
      's.transaction_id',
      sql<string>`to_char(t.booking_date, 'YYYY-MM-DD')`.as('booking_date'),
      sql<string | null>`to_char(t.value_date, 'YYYY-MM-DD')`.as('value_date'),
      'c.code',
      sql<string>`(s.amount * 100)::bigint::text`.as('cents'),
    ])
    .where('s.loan_id', '=', loanId)
    .where('t.status', 'in', ['CONFIRMED', 'RECONCILED'])
    .where((eb) => eb.or([eb('t.correction_role', 'is', null), eb('t.correction_role', '<>', 'REVERSAL')]))
    .orderBy('t.booking_date')
    .orderBy('s.transaction_id')
    .orderBy('s.position')
    .execute();
  return rows.map((r) => ({
    transactionId: r.transaction_id,
    bookingDate: r.booking_date as BusinessDate,
    valueDate: r.value_date as BusinessDate | null,
    category: r.code as LoanSplitCategory,
    amount: BigInt(r.cents),
  }));
}

async function readOne(trx: Transaction<Database>, id: string): Promise<Loan> {
  return toLoan(await trx.selectFrom('loan').select(COLUMNS).where('id', '=', id).executeTakeFirstOrThrow());
}

function toLoan(row: LoanRow): Loan {
  return {
    id: row.id as LoanId,
    mreRealmId: row.mre_realm_id,
    status: row.status as LoanStatus,
    lenderPartyId: row.lender_party_id,
    borrowerPartyIds: row.borrower_party_ids,
    principalOriginal: fromNumericAmount(row.principal_original, row.currency),
    startDate: row.start_date as BusinessDate,
    disbursementDate: row.disbursement_date as BusinessDate | null,
    maturityDate: row.maturity_date as BusinessDate | null,
    contractNumber: row.contract_number,
    acquisitionId: row.acquisition_id,
    sourceReferences: row.source_references,
    notes: row.notes,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    closingDate: row.closing_date as BusinessDate | null,
    closingReason: row.closing_reason as ClosingReason | null,
    refinancedByLoanId: row.refinanced_by_loan_id,
    closingNote: row.closing_note,
    createdAt: row.created_at,
    version: row.version,
  };
}

/** The created Loan as JSON for the idempotency store: Money as `{ amount, currency }`, timestamps ISO. */
interface LoanSnapshot extends Omit<Loan, 'principalOriginal' | 'createdAt' | 'voidedAt'> {
  readonly principalOriginal: { readonly amount: string; readonly currency: string };
  readonly createdAt: string;
  readonly voidedAt: string | null;
}

function toSnapshot(loan: Loan): LoanSnapshot {
  return {
    ...loan,
    principalOriginal: { amount: loan.principalOriginal.amount, currency: loan.principalOriginal.currency },
    createdAt: loan.createdAt.toISOString(),
    voidedAt: loan.voidedAt?.toISOString() ?? null,
  };
}

/** Written by toSnapshot in the same codebase, so its shape is trusted. */
function fromSnapshot(result: unknown): Loan {
  const s = result as LoanSnapshot;
  return {
    ...s,
    id: s.id,
    principalOriginal: fromNumericAmount(s.principalOriginal.amount, s.principalOriginal.currency),
    createdAt: new Date(s.createdAt),
    voidedAt: s.voidedAt === null ? null : new Date(s.voidedAt),
  };
}
