import { sql, type Kysely, type Selectable, type Transaction } from 'kysely';
import {
  planRefresh,
  referenceRefused,
  type CachedAddress,
  type ExternalReferenceState,
  type LinkOutcome,
  type MreObservation,
  type NewPropertyReference,
  type PropertyReference,
  type PropertyReferenceFilter,
  type PropertyReferenceId,
  type PropertyReferencePage,
  type PropertyReferenceRepository,
  type RefreshOutcome,
} from '../../domains/property-reference/index.js';
import { ExactDecimal, type AuditActor } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { type EveryColumn } from './every-column.js';
import type { Database, PropertyReferenceTable } from './schema.js';

/** `id` is a PostgreSQL uuid; anything else cannot match and must not reach the query. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Columns the INSERT of `linkOnce` leaves to the database: the generated ones. Every other column must be written, or
 * the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type LeftToTheDatabase = 'id' | 'created_at' | 'updated_at' | 'version';

/** PostgreSQL implementation of the PropertyReference persistence port. */
export class PostgresPropertyReferenceRepository implements PropertyReferenceRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async findByMreIdentity(mreRealmId: string, mrePropertyId: string): Promise<PropertyReference | undefined> {
    const row = await this.db
      .selectFrom('property_reference')
      .selectAll()
      .where('mre_realm_id', '=', mreRealmId)
      .where('mre_property_id', '=', mrePropertyId)
      .executeTakeFirst();
    return row === undefined ? undefined : toDomain(row);
  }

  /**
   * The Realm's PropertyReferences of these MRE properties (MRE property id → PropertyReference id), any
   * `externalReferenceState`, in one short `REPEATABLE READ READ ONLY` read of its own (api-design.md §37.6, #368: after
   * the split proposal's MRE read; the link checked per id, Entscheidung des Projektinhabers, 2026-11-16). An id
   * without a link in the Realm is absent; an empty list reads nothing.
   */
  async findLinkedIds(mreRealmId: string, mrePropertyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (mrePropertyIds.length === 0) return new Map();
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const rows = await trx
          .selectFrom('property_reference')
          .select(['id', 'mre_property_id'])
          .where('mre_realm_id', '=', mreRealmId)
          .where('mre_property_id', 'in', [...mrePropertyIds])
          .execute();
        return new Map(rows.map((r) => [r.mre_property_id, r.id]));
      });
  }

  async findById(id: string, mreRealmId: string): Promise<PropertyReference | undefined> {
    if (!UUID.test(id)) return undefined;
    const row = await this.db.selectFrom('property_reference').selectAll().where('id', '=', id).where('mre_realm_id', '=', mreRealmId).executeTakeFirst();
    return row === undefined ? undefined : toDomain(row);
  }

  async list(mreRealmId: string, filter: PropertyReferenceFilter, page: { readonly page: number; readonly pageSize: number }): Promise<PropertyReferencePage> {
    const filtered = (trx: Kysely<Database>) => {
      let query = trx.selectFrom('property_reference').where('mre_realm_id', '=', mreRealmId);
      if (filter.states !== undefined) query = query.where('external_reference_state', 'in', filter.states);
      return query;
    };
    // Count and page in one snapshot, so `total` and `items` agree.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const { n } = await filtered(trx)
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .executeTakeFirstOrThrow();
        const rows = await filtered(trx)
          .selectAll()
          .orderBy(sql`lower(display_name) asc nulls last`)
          .orderBy('created_at')
          .orderBy('id')
          .limit(page.pageSize)
          .offset((page.page - 1) * page.pageSize)
          .execute();
        return { items: rows.map(toDomain), page: page.page, pageSize: page.pageSize, total: Number(n) };
      });
  }

  async linkOnce(reference: NewPropertyReference, actor: AuditActor): Promise<LinkOutcome> {
    // READ COMMITTED explicitly, never the session default: ON CONFLICT DO NOTHING
    // waits for a concurrent insert of the same key to commit, and only under READ
    // COMMITTED does the SELECT below (a new statement, new snapshot) then see it.
    // Under REPEATABLE READ the insert fails with a serialization error instead.
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const inserted = await trx
          .insertInto('property_reference')
          .values({
            mre_realm_id: reference.mreRealmId,
            mre_property_id: reference.mrePropertyId,
            external_reference_state: 'ACTIVE' satisfies ExternalReferenceState,
            display_name: reference.displayName,
            cached_address: toJson(reference.cachedAddress),
            cached_surface: reference.cachedSurface?.toString() ?? null,
            last_refreshed_at: reference.refreshedAt,
            last_observed_at: reference.refreshedAt,
            created_by: actor.actorId,
          } satisfies EveryColumn<PropertyReferenceTable, LeftToTheDatabase>)
          .onConflict((oc) => oc.columns(['mre_realm_id', 'mre_property_id']).doNothing())
          .returningAll()
          .executeTakeFirst();

        if (inserted !== undefined) {
          await writeAudit(trx, { type: 'PropertyReference', id: inserted.id }, 'LINKED', actor, {
            newVersion: inserted.version,
            metadata: { mreRealmId: inserted.mre_realm_id, mrePropertyId: inserted.mre_property_id },
          });
          return { reference: toDomain(inserted), created: true };
        }

        const existing = await trx
          .selectFrom('property_reference')
          .selectAll()
          .where('mre_realm_id', '=', reference.mreRealmId)
          .where('mre_property_id', '=', reference.mrePropertyId)
          .executeTakeFirstOrThrow();
        return { reference: toDomain(existing), created: false };
      });
  }

  async refresh(id: PropertyReferenceId, mreRealmId: string, observation: MreObservation, actor: AuditActor): Promise<RefreshOutcome> {
    const notFound = referenceRefused({ reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId: id } });
    if (!UUID.test(id)) return notFound;
    // The row lock serializes concurrent refreshes; each plans against the
    // version the previous one committed (READ COMMITTED re-reads it after the wait).
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const row = await trx
          .selectFrom('property_reference')
          .selectAll()
          .where('id', '=', id)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        // Not found: returned, so the transaction commits without having locked or written anything (as before VC-X-142).
        return row === undefined ? notFound : { kind: 'REFRESHED', reference: await applyObservation(trx, row, observation, actor) };
      });
  }
}

/**
 * `planRefresh` applied to a row locked `FOR UPDATE` in `trx`, with the AuditRecord (previous/new version) when the plan
 * has a change; a stale plan writes nothing. Shared by `refresh` and the cache step of an amend in MRE (api-design.md
 * §37.11 question 6), so both apply an observation the same way.
 */
export async function applyObservation(
  trx: Transaction<Database>,
  row: Selectable<PropertyReferenceTable>,
  observation: MreObservation,
  actor: AuditActor,
): Promise<PropertyReference> {
  const current = toDomain(row);
  const id = current.id;
  const { next, stale, change } = planRefresh(current, observation);
  if (stale) return current;
  const updated = await trx
    .updateTable('property_reference')
    .set({
      external_reference_state: next.externalReferenceState,
      display_name: next.displayName,
      cached_address: toJson(next.cachedAddress),
      cached_surface: next.cachedSurface?.toString() ?? null,
      last_refreshed_at: next.lastRefreshedAt,
      last_observed_at: next.lastObservedAt,
      version: next.version,
      ...(change === undefined ? {} : { updated_at: new Date() }),
    })
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirstOrThrow();

  if (change !== undefined) {
    await writeAudit(trx, { type: 'PropertyReference', id }, change.action, actor, {
      previousVersion: current.version,
      newVersion: next.version,
      metadata: {
        fields: change.fields,
        previousState: current.externalReferenceState,
        newState: next.externalReferenceState,
      },
    });
  }
  return toDomain(updated);
}

function toJson(address: CachedAddress | null): string | null {
  return address === null ? null : JSON.stringify(address);
}

function toDomain(row: Selectable<PropertyReferenceTable>): PropertyReference {
  return {
    id: row.id as PropertyReferenceId,
    mreRealmId: row.mre_realm_id,
    mrePropertyId: row.mre_property_id,
    externalReferenceState: row.external_reference_state as ExternalReferenceState,
    displayName: row.display_name,
    cachedAddress: row.cached_address,
    cachedSurface: row.cached_surface === null ? null : ExactDecimal.of(row.cached_surface),
    lastRefreshedAt: row.last_refreshed_at,
    lastObservedAt: row.last_observed_at,
    createdAt: row.created_at,
    version: row.version,
  };
}
