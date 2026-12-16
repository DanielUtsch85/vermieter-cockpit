import { sql, type Kysely, type Transaction } from 'kysely';
import type { MreLeaseDrift, MreLeaseDriftCheckOutcome, MreLeaseDriftCheckResult, MreLeaseDriftStore } from '../../domains/rental-contract-reference/index.js';
import type { AuditActor } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { MRE_TENANT_LEASE_ENTITY } from './mre-tenant-lease-amend-store.js';
import type { Database } from './schema.js';

/** The command's scope in the idempotency store (api-design.md §37.13, the drift task). */
export const MRE_LEASE_DRIFT_CHECK_SCOPE = 'mre-tenant-lease.drift-checked';
export const MRE_LEASE_AMEND_DRIFT = 'MRE_LEASE_AMEND_DRIFT';
export const MRE_LEASE_DRIFT_CHECKED = 'MRE_LEASE_DRIFT_CHECKED';

/** A refusal inside the transaction: thrown so the claimed key goes with the rollback (no key left without a result). */
class Rejected extends Error {
  constructor(readonly outcome: MreLeaseDriftCheckOutcome) {
    super(outcome.kind);
  }
}

interface DriftRow {
  readonly id: string;
  readonly entity_id: string;
  readonly occurred_at: Date;
  readonly metadata: { readonly terms?: unknown };
}

const driftOf = (mreRealmId: string, row: DriftRow): MreLeaseDrift => ({
  mreRealmId,
  mreTenantId: row.entity_id,
  auditRecordId: row.id,
  terms: Array.isArray(row.metadata.terms) ? row.metadata.terms.filter((t): t is string => typeof t === 'string') : [],
  driftAt: row.occurred_at.toISOString(),
});

/**
 * The open drifts of a Realm (one Tenant's, when given): per Tenant its newest drift record, open while no checked record
 * of the Tenant is as new or newer (Entscheidung des Projektinhabers, 2026-12-16: „offen ist ein Mieter, dessen jüngster
 * Drift-Record jünger ist als sein jüngster Geprüft-Record“). `audit_record` has no Realm column: the Realm is the
 * `mreRealmId` DE wrote into each record's metadata from the caller's verified Realm. Both reads go through
 * `audit_record_entity_idx` by its `entity_type` prefix; a Realm has few such records.
 */
function openDrifts(db: Kysely<Database> | Transaction<Database>, mreRealmId: string, mreTenantId: string | undefined) {
  const tenant = mreTenantId === undefined ? sql`TRUE` : sql`entity_id = ${mreTenantId}`;
  return sql<DriftRow>`
    WITH drift AS (
      SELECT DISTINCT ON (entity_id) id, entity_id, occurred_at, metadata
      FROM audit_record
      WHERE entity_type = ${MRE_TENANT_LEASE_ENTITY} AND action = ${MRE_LEASE_AMEND_DRIFT}
        AND metadata->>'mreRealmId' = ${mreRealmId} AND ${tenant}
      ORDER BY entity_id, occurred_at DESC, id DESC
    ), checked AS (
      SELECT entity_id, max(occurred_at) AS at
      FROM audit_record
      WHERE entity_type = ${MRE_TENANT_LEASE_ENTITY} AND action = ${MRE_LEASE_DRIFT_CHECKED}
        AND metadata->>'mreRealmId' = ${mreRealmId} AND ${tenant}
      GROUP BY entity_id
    )
    SELECT drift.id, drift.entity_id, drift.occurred_at, drift.metadata
    FROM drift LEFT JOIN checked USING (entity_id)
    WHERE checked.at IS NULL OR drift.occurred_at > checked.at
    ORDER BY drift.occurred_at DESC, drift.id DESC`;
}

/** PostgreSQL side of the drift task (§37.13): the open drifts, and „geprüft“ as an AuditRecord of the same Tenant. */
export class PostgresMreLeaseDriftStore implements MreLeaseDriftStore {
  constructor(private readonly db: Kysely<Database>) {}

  async list(mreRealmId: string, filter: { readonly mreTenantId?: string; readonly page: number; readonly pageSize: number }) {
    const { rows } = await openDrifts(this.db, mreRealmId, filter.mreTenantId).execute(this.db);
    const from = (filter.page - 1) * filter.pageSize;
    return { items: rows.slice(from, from + filter.pageSize).map((row) => driftOf(mreRealmId, row)), total: rows.length };
  }

  /**
   * One READ COMMITTED transaction: the key is claimed, the drift named is looked up among the Tenant's drift records in
   * the Realm, and the checked record is written with the result. A `NOT_FOUND` or `SUPERSEDED` is thrown and rolls the
   * claim back, so the same key asked again is answered afresh, never left without a result (review of #507). Two checks of the same drift with different keys may
   * both write a record; both are true, and the task is closed either way.
   */
  async check(input: {
    readonly mreRealmId: string;
    readonly mreTenantId: string;
    readonly auditRecordId: string;
    readonly key: string;
    readonly fingerprint: string;
    readonly actor: AuditActor;
  }): Promise<MreLeaseDriftCheckOutcome> {
    const ref = { mreRealmId: input.mreRealmId, scope: MRE_LEASE_DRIFT_CHECK_SCOPE, key: input.key };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<MreLeaseDriftCheckOutcome> => {
        const claim = await claimIdempotencyKey(trx, ref, input.fingerprint);
        if (claim.kind === 'CONFLICT') return { kind: 'CONFLICT' };
        if (claim.kind === 'REPLAY') return { kind: 'REPLAY', result: claim.result as MreLeaseDriftCheckResult };

        const named = await trx
          .selectFrom('audit_record')
          .select('id')
          .where('entity_type', '=', MRE_TENANT_LEASE_ENTITY)
          .where('entity_id', '=', input.mreTenantId)
          .where('action', '=', MRE_LEASE_AMEND_DRIFT)
          .where('id', '=', input.auditRecordId)
          .where(sql<boolean>`metadata->>'mreRealmId' = ${input.mreRealmId}`)
          .executeTakeFirst();
        if (named === undefined) throw new Rejected({ kind: 'NOT_FOUND' });

        const { rows } = await openDrifts(trx, input.mreRealmId, input.mreTenantId).execute(trx);
        const open = rows[0];
        if (open !== undefined && open.id !== input.auditRecordId) throw new Rejected({ kind: 'SUPERSEDED', current: driftOf(input.mreRealmId, open) });

        const result: MreLeaseDriftCheckResult = { mreTenantId: input.mreTenantId, checkedAuditRecordId: input.auditRecordId, recorded: open !== undefined };
        if (open !== undefined) {
          await writeAudit(trx, { type: MRE_TENANT_LEASE_ENTITY, id: input.mreTenantId }, MRE_LEASE_DRIFT_CHECKED, input.actor, {
            metadata: { mreRealmId: input.mreRealmId, driftAuditRecordId: input.auditRecordId },
          });
        }
        await recordIdempotentResult(trx, ref, input.mreTenantId, result);
        return { kind: 'CHECKED', result };
      })
      .catch((error: unknown) => {
        if (error instanceof Rejected) return error.outcome;
        throw error;
      });
  }
}
