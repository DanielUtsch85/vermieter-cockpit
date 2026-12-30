import type { Transaction } from 'kysely';
import type { AuditActor } from '../../shared/index.js';
import { type EveryColumn } from './every-column.js';
import type { AuditRecordTable, Database } from './schema.js';

/**
 * Columns an INSERT of an AuditRecord leaves to the database: the generated ones (`id`, `occurred_at`, which a writer may
 * still set, as the audit hold does); and those a later step writes: `contact_erased_at`, `identity_erased_at` (the
 * erasure, VC-X-24 Part 2). Every other column must be written, `previous_version`, `new_version` and `actor_id` included
 * although they are nullable, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
export type AuditRecordLeftToTheDatabase = 'id' | 'occurred_at' | 'contact_erased_at' | 'identity_erased_at';

/**
 * Writes an AuditRecord (data-model.md §57). Always inside the transaction of
 * the change it describes, so a change never exists without its audit trail. An entity DE keeps no version of (an MRE
 * property changed through DE, api-design.md §37.11) has none.
 */
export async function writeAudit(
  trx: Transaction<Database>,
  entity: { readonly type: string; readonly id: string },
  action: string,
  actor: AuditActor,
  details: { previousVersion?: number; newVersion?: number; metadata: Record<string, unknown> },
): Promise<void> {
  await trx
    .insertInto('audit_record')
    .values({
      entity_type: entity.type,
      entity_id: entity.id,
      action,
      actor_type: actor.actorType,
      actor_id: actor.actorId,
      previous_version: details.previousVersion ?? null,
      new_version: details.newVersion ?? null,
      metadata: JSON.stringify(details.metadata),
    } satisfies EveryColumn<AuditRecordTable, AuditRecordLeftToTheDatabase>)
    .execute();
}
