import { sql, type Kysely, type Transaction } from 'kysely';
import {
  checkUseStatement,
  type CreateUseStatementOutcome,
  type Forecast,
  type LocalRentBasis,
  type Use,
  type UsePeriod,
  type UseStatement,
  type UseStatementRecord,
  type UseStatementRepository,
  type UseStatementRequest,
  type UseStatementStatus,
  type VoidUseStatementOutcome,
} from '../../domains/taxation/index.js';
import { checkVersion, type Money, type AuditActor, type BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { recordsOf } from './audit-history-reads.js';
import { type EveryColumn } from './every-column.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { fromNumericAmount, toNumericAmount } from './money-column.js';
import type { Database, UseStatementPeriodTable, UseStatementTable } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'UseStatement';
const CREATE_SCOPE = 'use.statement.create';

/** Columns the INSERT of a statement leaves to the database: the generated ones, and those the void writes. */
type StatementLeftToTheDatabase = 'id' | 'created_at' | 'updated_at' | 'version' | 'voided_at' | 'void_reason' | 'created_txid';

/** Thrown inside the transaction to roll back the key claim and every write together. */
class Rejected extends Error {
  constructor(readonly outcome: CreateUseStatementOutcome) {
    super(outcome.kind);
  }
}

const STATEMENT_COLUMNS = ['id', 'property_reference_id', 'tax_year', 'status', 'notes', 'voided_at', 'void_reason', 'created_at', 'version'] as const;

/** PostgreSQL implementation of the use statements (api-design.md §58ZA, migration 0098). */
export class PostgresUseStatementRepository implements UseStatementRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(
    propertyReferenceId: string,
    mreRealmId: string,
    request: UseStatementRequest,
    actor: AuditActor,
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateUseStatementOutcome> {
    if (!UUID.test(propertyReferenceId)) return { kind: 'PROPERTY_REFERENCE_NOT_FOUND' };
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<CreateUseStatementOutcome> => {
          const ref = { mreRealmId, scope: CREATE_SCOPE, key: idempotency?.key ?? '' };
          if (idempotency !== undefined) {
            const claim = await claimIdempotencyKey(trx, ref, idempotency.fingerprint);
            if (claim.kind === 'CONFLICT') return { kind: 'IDEMPOTENCY_CONFLICT' };
            if (claim.kind === 'REPLAY') {
              const [stored] = await statementsOf(trx, mreRealmId, { id: (claim.result as { id: string }).id });
              if (stored === undefined) throw new Error('A use statement of a recorded key vanished');
              return {
                kind: 'REPLAYED',
                statement: { ...stored, ...(claim.result as Pick<UseStatement, 'status' | 'version'>), voidedAt: null, voidReason: null },
              };
            }
          }
          // The PropertyReference first (a no-op write): two creates of one property and year meet here (as 0060's writers).
          const written = await sql`UPDATE property_reference SET version = version WHERE id = ${propertyReferenceId} AND mre_realm_id = ${mreRealmId}`.execute(
            trx,
          );
          if (Number(written.numAffectedRows ?? 0n) === 0) throw new Rejected({ kind: 'PROPERTY_REFERENCE_NOT_FOUND' });
          const refusal = checkUseStatement(request);
          if (refusal !== undefined) throw new Rejected({ kind: 'REFUSED', refusal });
          const existing = await trx
            .selectFrom('use_statement')
            .select('id')
            .where('property_reference_id', '=', propertyReferenceId)
            .where('tax_year', '=', request.year)
            .where('status', '=', 'VALID')
            .executeTakeFirst();
          if (existing !== undefined) throw new Rejected({ kind: 'USE_STATEMENT_EXISTS', statementId: existing.id });
          const { id } = await trx
            .insertInto('use_statement')
            .values({
              mre_realm_id: mreRealmId,
              property_reference_id: propertyReferenceId,
              tax_year: request.year,
              status: 'VALID' satisfies UseStatementStatus,
              notes: request.notes,
              created_by: actor.actorId,
            } satisfies EveryColumn<UseStatementTable, StatementLeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          await trx
            .insertInto('use_statement_period')
            .values(request.periods.map((p, position) => periodRow(id, mreRealmId, position, p)))
            .execute();
          const [created] = await statementsOf(trx, mreRealmId, { id });
          if (created === undefined) throw new Error(`UseStatement ${id} vanished in its own transaction`);
          if (idempotency !== undefined) await recordIdempotentResult(trx, ref, id, { id, status: created.status, version: created.version });
          await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CREATED', actor, {
            newVersion: 1,
            metadata: { propertyReferenceId, taxYear: request.year, periods: created.periods.map(periodJson), notes: created.notes },
          });
          return { kind: 'CREATED', statement: created };
        });
    } catch (error) {
      if (error instanceof Rejected) return error.outcome;
      throw error;
    }
  }

  async void(
    statementId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidUseStatementOutcome> {
    if (!UUID.test(statementId)) return { kind: 'NOT_FOUND' };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<VoidUseStatementOutcome> => {
        // The PropertyReference first, then the statement (the lock order of 0098's writers).
        const owner = await trx
          .selectFrom('use_statement')
          .select('property_reference_id')
          .where('id', '=', statementId)
          .where('mre_realm_id', '=', mreRealmId)
          .executeTakeFirst();
        if (owner === undefined) return { kind: 'NOT_FOUND' };
        await sql`UPDATE property_reference SET version = version WHERE id = ${owner.property_reference_id} AND mre_realm_id = ${mreRealmId}`.execute(trx);
        const locked = await trx.selectFrom('use_statement').select(['status', 'version']).where('id', '=', statementId).forUpdate().executeTakeFirstOrThrow();
        const [current] = await statementsOf(trx, mreRealmId, { id: statementId });
        if (current === undefined) return { kind: 'NOT_FOUND' };
        // Already VOID: a no-op without the version check, the first reason kept (as §41.3's void).
        if (locked.status === 'VOID') return { kind: 'VOIDED', statement: current, changed: false };
        const conflict = checkVersion(locked.version, expectedVersions);
        if (conflict !== undefined) return conflict;
        await trx
          .updateTable('use_statement')
          .set({ status: 'VOID', voided_at: at, void_reason: reason, version: locked.version + 1, updated_at: at })
          .where('id', '=', statementId)
          .execute();
        const [voided] = await statementsOf(trx, mreRealmId, { id: statementId });
        if (voided === undefined) throw new Error(`UseStatement ${statementId} vanished in its own transaction`);
        await writeAudit(trx, { type: ENTITY_TYPE, id: statementId }, 'VOIDED', actor, {
          previousVersion: locked.version,
          newVersion: voided.version,
          metadata: { propertyReferenceId: voided.propertyReferenceId, taxYear: voided.year, reason },
        });
        return { kind: 'VOIDED', statement: voided, changed: true };
      });
  }

  async list(propertyReferenceId: string, mreRealmId: string, year: number): Promise<readonly UseStatement[] | undefined> {
    if (!UUID.test(propertyReferenceId)) return undefined;
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const property = await trx
          .selectFrom('property_reference')
          .select('id')
          .where('id', '=', propertyReferenceId)
          .where('mre_realm_id', '=', mreRealmId)
          .executeTakeFirst();
        if (property === undefined) return undefined;
        return statementsOf(trx, mreRealmId, { propertyReferenceId, year });
      });
  }
}

function periodRow(statementId: string, mreRealmId: string, position: number, p: UsePeriod) {
  return {
    statement_id: statementId,
    mre_realm_id: mreRealmId,
    position,
    period_from: p.from,
    period_until: p.until,
    use: p.use,
    agreed_rent_amount: p.agreedRent === null ? null : toNumericAmount(p.agreedRent),
    agreed_rent_currency: p.agreedRent?.currency ?? null,
    agreed_rent_evidence: p.agreedRentEvidence === null ? null : [...p.agreedRentEvidence],
    local_rent_amount: p.localRent === null ? null : toNumericAmount(p.localRent),
    local_rent_currency: p.localRent?.currency ?? null,
    local_rent_basis: p.localRentBasis,
    local_rent_evidence: p.localRentEvidence === null ? null : [...p.localRentEvidence],
    forecast: p.forecast,
    forecast_evidence: p.forecastEvidence === null ? null : [...p.forecastEvidence],
  } satisfies EveryColumn<UseStatementPeriodTable, never>;
}

/** A period in an AuditRecord's metadata: the request's shape, money as JSON. */
const periodJson = (p: UsePeriod) => ({
  from: p.from,
  until: p.until,
  use: p.use,
  agreedRent: p.agreedRent?.toJSON() ?? null,
  agreedRentEvidence: p.agreedRentEvidence,
  localRent: p.localRent?.toJSON() ?? null,
  localRentBasis: p.localRentBasis,
  localRentEvidence: p.localRentEvidence,
  forecast: p.forecast,
  forecastEvidence: p.forecastEvidence,
});

/**
 * The statements of the Realm selected by id, or by PropertyReference and year (and optionally only `VALID`), by
 * `created_at`, then `id`, each with its periods by `position`; in the caller's transaction.
 */
export async function statementsOf(
  trx: Transaction<Database>,
  mreRealmId: string,
  by:
    | { readonly id: string }
    | { readonly propertyReferenceId: string; readonly year: number; readonly validOnly?: boolean }
    // §58S's export (VC-X-134, decided 2026-12-31): every year and status, by year, creation, id.
    | { readonly propertyReferenceId: string; readonly allYears: true },
): Promise<UseStatement[]> {
  let query = trx.selectFrom('use_statement').select(STATEMENT_COLUMNS).where('mre_realm_id', '=', mreRealmId);
  if ('id' in by) query = query.where('id', '=', by.id);
  else if ('allYears' in by) query = query.where('property_reference_id', '=', by.propertyReferenceId).orderBy('tax_year');
  else {
    query = query.where('property_reference_id', '=', by.propertyReferenceId).where('tax_year', '=', by.year);
    if (by.validOnly === true) query = query.where('status', '=', 'VALID');
  }
  const rows = await query.orderBy('created_at').orderBy('id').execute();
  if (rows.length === 0) return [];
  const periods = await trx
    .selectFrom('use_statement_period')
    .select([
      'statement_id',
      sql<string>`to_char(period_from, 'YYYY-MM-DD')`.as('period_from'),
      sql<string>`to_char(period_until, 'YYYY-MM-DD')`.as('period_until'),
      'use',
      'agreed_rent_amount',
      'agreed_rent_currency',
      'agreed_rent_evidence',
      'local_rent_amount',
      'local_rent_currency',
      'local_rent_basis',
      'local_rent_evidence',
      'forecast',
      'forecast_evidence',
    ])
    .where(
      'statement_id',
      'in',
      rows.map((r) => r.id),
    )
    .orderBy('statement_id')
    .orderBy('position')
    .execute();
  const money = (amount: string | null, currency: string | null): Money | null => (amount === null ? null : fromNumericAmount(amount, currency));
  return rows.map((row) => ({
    id: row.id,
    propertyReferenceId: row.property_reference_id,
    year: row.tax_year,
    status: row.status as UseStatementStatus,
    periods: periods
      .filter((p) => p.statement_id === row.id)
      .map((p): UsePeriod => ({
        from: p.period_from as BusinessDate,
        until: p.period_until as BusinessDate,
        use: p.use as Use,
        agreedRent: money(p.agreed_rent_amount, p.agreed_rent_currency),
        agreedRentEvidence: p.agreed_rent_evidence,
        localRent: money(p.local_rent_amount, p.local_rent_currency),
        localRentBasis: p.local_rent_basis as LocalRentBasis | null,
        localRentEvidence: p.local_rent_evidence,
        forecast: p.forecast as Forecast | null,
        forecastEvidence: p.forecast_evidence,
      })),
    notes: row.notes,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    createdAt: row.created_at,
    version: row.version,
  }));
}

/** The view's read (§58ZA rule 10): the PropertyReference's `VALID` statement of `year`, or `null`, in the caller's snapshot. */
export async function validUseStatementOf(
  trx: Transaction<Database>,
  mreRealmId: string,
  propertyReferenceId: string,
  year: number,
): Promise<UseStatement | null> {
  const [valid] = await statementsOf(trx, mreRealmId, { propertyReferenceId, year, validOnly: true });
  return valid ?? null;
}

/**
 * §58ZA (decided question 11): the `CREATED` and `VOIDED` AuditRecords of the PropertyReference's statements of `year`, the
 * statements selected in the Realm first (`audit_record` has no Realm column), by `audit_record_entity_idx`.
 */
export async function useStatementRecordsOf(
  trx: Transaction<Database>,
  mreRealmId: string,
  propertyReferenceId: string,
  year: number,
): Promise<UseStatementRecord[]> {
  const ids = await trx
    .selectFrom('use_statement')
    .select('id')
    .where('mre_realm_id', '=', mreRealmId)
    .where('property_reference_id', '=', propertyReferenceId)
    .where('tax_year', '=', year)
    .orderBy('id')
    .execute();
  const records = await recordsOf(
    trx,
    ENTITY_TYPE,
    ids.map((r) => r.id),
    ['CREATED', 'VOIDED'],
  );
  return records.map((r) => ({ statementId: r.entity_id, auditRecordId: r.id, action: r.action as 'CREATED' | 'VOIDED', occurredAt: r.occurred_at }));
}
