import type { Transaction } from 'kysely';
import { shareReductionsOf, type ShareReductionFact, type ViewOwnership } from '../../domains/taxation/index.js';
import type { Database } from './schema.js';

/**
 * The reads of VC-X-157's flag `DISTRIBUTION_82B_PARTIAL_SALE` (api-design.md §58C Amendment), in the caller's
 * snapshot: every reduction of an owner's share over the PropertyReference's `VALID` Ownerships, with the latest
 * AuditRecord of the Ownership that ended the day before (its `CLOSED` record, or a later one that moved its end). The
 * record is the change §58E Part 2 names; a later record of that Ownership makes an acknowledgement stale. Nothing is
 * written. `audit_record` has no Realm column; the Ownerships are the caller's Realm's, read by id.
 */
export async function shareReductionFactsOf(trx: Transaction<Database>, ownerships: readonly ViewOwnership[]): Promise<ShareReductionFact[]> {
  const reductions = shareReductionsOf(ownerships);
  if (reductions.length === 0) return [];
  const ids = [...new Set(reductions.map((r) => r.closedOwnershipId))].sort();
  const records = await trx
    .selectFrom('audit_record')
    .select(['id', 'entity_id', 'occurred_at'])
    .where('entity_type', '=', 'Ownership')
    .where('entity_id', 'in', ids)
    .orderBy('occurred_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  return reductions.map((r) => {
    const record = records.find((x) => x.entity_id === r.closedOwnershipId);
    return {
      closedOwnershipId: r.closedOwnershipId,
      ownerPartyId: r.ownerPartyId,
      reductionDate: r.reductionDate,
      auditRecordId: record?.id ?? null,
      recordedAt: record?.occurred_at ?? null,
    };
  });
}
