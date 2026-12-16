import { sql, type Kysely } from 'kysely';
import type { MreLeaseAmendKey, MreLeaseAmendRecord, MreLeaseAmendResult, MreLeaseAmendStore } from '../../domains/rental-contract-reference/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, peekIdempotencyKey, recordIdempotentResult, type IdempotencyKeyRef } from './idempotency.js';
import type { Database } from './schema.js';

/** The command's scope in the idempotency store (api-design.md §37.13 rule 7). */
export const MRE_LEASE_AMEND_SCOPE = 'mre-tenant-lease.amend';

/** The AuditRecord's entity type for a lease changed through DE (§37.13 rule 7 step 10). */
export const MRE_TENANT_LEASE_ENTITY = 'MreTenantLease';

const refOf = (mreRealmId: string, key: string): IdempotencyKeyRef => ({ mreRealmId, scope: MRE_LEASE_AMEND_SCOPE, key });

/**
 * PostgreSQL side of `POST /mre-tenants/{id}/lease/amend` (§37.13), as §37.11's store: no claim before the MRE call and
 * no transaction during it. The record step claims the key and writes the result and the AuditRecords in one
 * transaction. Neither the result nor an AuditRecord holds a name (rule 3); the AuditRecords hold no amount either
 * (question 9).
 */
export class PostgresMreLeaseAmendStore implements MreLeaseAmendStore {
  constructor(private readonly db: Kysely<Database>) {}

  async peek(mreRealmId: string, key: string, fingerprint: string): Promise<MreLeaseAmendKey | undefined> {
    const seen = await this.db
      .transaction()
      .setIsolationLevel('read committed')
      .setAccessMode('read only')
      .execute((trx) => peekIdempotencyKey(trx, refOf(mreRealmId, key), fingerprint));
    if (seen === undefined) return undefined;
    return seen.kind === 'CONFLICT' ? seen : { kind: 'REPLAY', result: seen.result as MreLeaseAmendResult };
  }

  async record(record: MreLeaseAmendRecord): Promise<{ readonly kind: 'RECORDED' } | MreLeaseAmendKey> {
    const ref = refOf(record.mreRealmId, record.key);
    // READ COMMITTED explicitly (idempotency.ts): a concurrent claim of the key waits, then sees the winner's row.
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const claim = await claimIdempotencyKey(trx, ref, record.fingerprint);
        if (claim.kind === 'CONFLICT') return claim;
        if (claim.kind === 'REPLAY') return { kind: 'REPLAY', result: claim.result as MreLeaseAmendResult };

        const mreTenantId = record.result.lease.mreTenantId;
        const entity = { type: MRE_TENANT_LEASE_ENTITY, id: mreTenantId };
        await recordIdempotentResult(trx, ref, mreTenantId, record.result);
        if (record.change !== undefined) {
          await writeAudit(trx, entity, 'AMENDED_IN_MRE', record.actor, {
            metadata: {
              mreRealmId: record.mreRealmId,
              kind: record.change.kind,
              effectiveMonth: record.change.effectiveMonth,
              dates: record.change.dates,
              dueChanged: record.change.dueChanged,
            },
          });
        }
        if (record.drift !== undefined && record.drift.terms.length > 0) {
          await writeAudit(trx, entity, 'MRE_LEASE_AMEND_DRIFT', record.actor, {
            metadata: { mreRealmId: record.mreRealmId, terms: record.drift.terms },
          });
        }
        return { kind: 'RECORDED' } as const;
      });
  }
}

/**
 * DE's records of one Tenant's terms for §37.13 rule 5 (`TERMS_AFTER_END`, `WRITE_BACK_IN_PROGRESS`) and
 * `affectedTerms`: the term, the status and the write-back state, and whether a write-back holds its lease now (by the
 * database clock, as `holdsLease` in the write-back store). Realm-scoped; ids and states only.
 */
export async function tenantTermRecords(
  db: Kysely<Database>,
  mreRealmId: string,
  mreTenantId: string,
): Promise<{ readonly mreRentTerm: string; readonly status: string; readonly mreWriteBackState: string; readonly writeBackRunning: boolean }[]> {
  const rows = await db
    .selectFrom('rent_payment_reconciliation')
    .select([
      'mre_rent_term',
      'status',
      'mre_write_back_state',
      sql<boolean>`(mre_write_back_state IN ('PENDING', 'REMOVING') AND mre_write_back_lease_until IS NOT NULL AND mre_write_back_lease_until > now())`.as(
        'running',
      ),
    ])
    .where('mre_realm_id', '=', mreRealmId)
    .where('mre_tenant_id', '=', mreTenantId)
    .orderBy('id')
    .execute();
  return rows.map((r) => ({ mreRentTerm: r.mre_rent_term, status: r.status, mreWriteBackState: r.mre_write_back_state, writeBackRunning: r.running }));
}
