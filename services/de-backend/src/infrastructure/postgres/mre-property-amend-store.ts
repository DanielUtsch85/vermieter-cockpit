import type { Kysely } from 'kysely';
import type { MrePropertyAmendKey, MrePropertyAmendRecord, MrePropertyAmendResult, MrePropertyAmendStore } from '../../domains/property-reference/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, peekIdempotencyKey, recordIdempotentResult, type IdempotencyKeyRef } from './idempotency.js';
import { applyObservation } from './property-reference-repository.js';
import type { Database } from './schema.js';

/** The command's scope in the idempotency store (api-design.md §37.11 rule 5). */
export const MRE_PROPERTY_AMEND_SCOPE = 'mre-property.amend';

const refOf = (mreRealmId: string, key: string): IdempotencyKeyRef => ({ mreRealmId, scope: MRE_PROPERTY_AMEND_SCOPE, key });

/**
 * PostgreSQL side of `POST /mre-properties/{id}/amend` (§37.11): no claim before the MRE call, and no transaction during
 * it. The key is peeked before the call and claimed only in the record step, with the result, the AuditRecord and the
 * cache step of the linked PropertyReference in the same transaction (question 6).
 */
export class PostgresMrePropertyAmendStore implements MrePropertyAmendStore {
  constructor(private readonly db: Kysely<Database>) {}

  async peek(mreRealmId: string, key: string, fingerprint: string): Promise<MrePropertyAmendKey | undefined> {
    const seen = await this.db
      .transaction()
      .setIsolationLevel('read committed')
      .setAccessMode('read only')
      .execute((trx) => peekIdempotencyKey(trx, refOf(mreRealmId, key), fingerprint));
    if (seen === undefined) return undefined;
    return seen.kind === 'CONFLICT' ? seen : { kind: 'REPLAY', result: seen.result as MrePropertyAmendResult };
  }

  async record(record: MrePropertyAmendRecord): Promise<{ readonly kind: 'RECORDED' } | MrePropertyAmendKey> {
    const ref = refOf(record.mreRealmId, record.key);
    // READ COMMITTED explicitly (idempotency.ts): a concurrent claim of the key waits, then sees the winner's row.
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const claim = await claimIdempotencyKey(trx, ref, record.fingerprint);
        if (claim.kind === 'CONFLICT') return claim;
        if (claim.kind === 'REPLAY') return { kind: 'REPLAY', result: claim.result as MrePropertyAmendResult };

        const mrePropertyId = record.result.state.mrePropertyId;
        await recordIdempotentResult(trx, ref, mrePropertyId, record.result);
        if (record.change !== undefined) {
          // Field names and the type only (question 8): no name, description or address reaches the AuditRecord.
          await writeAudit(trx, { type: 'MreProperty', id: mrePropertyId }, 'AMENDED_IN_MRE', record.actor, {
            metadata: {
              mreRealmId: record.mreRealmId,
              fields: record.change.fields,
              typeBefore: record.change.typeBefore,
              typeAfter: record.change.typeAfter,
            },
          });
        }
        // Question 6: the linked reference's cache from the state after the write, as `refresh` applies it.
        const linked = await trx
          .selectFrom('property_reference')
          .selectAll()
          .where('mre_realm_id', '=', record.mreRealmId)
          .where('mre_property_id', '=', mrePropertyId)
          .forUpdate()
          .executeTakeFirst();
        if (linked !== undefined) await applyObservation(trx, linked, record.observation, record.actor);
        return { kind: 'RECORDED' } as const;
      });
  }
}
