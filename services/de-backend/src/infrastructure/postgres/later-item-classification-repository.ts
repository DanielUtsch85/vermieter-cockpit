import { sql, type Kysely, type Transaction } from 'kysely';
import {
  componentIdOf,
  laterItemClassificationText,
  sameItem,
  type CapitalizedItem,
  type ItemLink,
  type ItemSourceType,
  type LaterItemClassification,
  type LaterItemClassificationRead,
  type LaterItemClassificationInputs,
  type LaterItemClassificationRepository,
  type RecordLaterItemClassificationOutcome,
  type WithdrawLaterItemClassificationOutcome,
} from '../../domains/depreciation/index.js';
import { businessDayOf } from '../../domains/ledger/index.js';
import { checkVersion, type BusinessDate } from '../../shared/index.js';
import { sha256Fingerprinter } from '../hashing/index.js';
import { writeAudit } from './audit.js';
import { capitalizedItemsIn, type CapitalizedSourcesReader } from './capitalized-items.js';
import { readAsset } from './depreciation-asset-reads.js';
import { type EveryColumn } from './every-column.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import type { Database, DepreciationLaterItemClassificationTable } from './schema.js';

/**
 * PostgreSQL implementation of the documented classification of a later item (api-design.md §59H amendment of
 * 2027-01-01, VC-X-158, rule 2; migration 0101). A record is one `READ COMMITTED` transaction as VC-X-147's: the key, the
 * asset's PropertyReference row and the asset `FOR UPDATE` (the lock order of every writer of the asset and its links,
 * §59), then the asset's link and the item read under them, rule 2's refusals, the fingerprint, the no-op, the row, its
 * AuditRecord and the key. A withdrawal takes the same two locks, then the record `FOR UPDATE`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY = 'DepreciationLaterItemClassification';
const SCOPE = 'depreciation.later-item-classification.create';

/**
 * Columns the INSERT of a record leaves to the database: the generated ones (`classified_at` is the time of the INSERT),
 * and `withdrawn_at`, `withdrawn_by` and `withdraw_reason`, which the withdrawal writes. Every other column must be
 * written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type LeftToTheDatabase = 'id' | 'classified_at' | 'version' | 'withdrawn_at' | 'withdrawn_by' | 'withdraw_reason';

/** What a key stores (§15): the outcome and the row's id; a record changes only by its withdrawal, so it is re-read. */
interface Snapshot {
  readonly kind: 'CREATED' | 'UNCHANGED';
  readonly id: string;
  readonly status: LaterItemClassification['status'];
  readonly version: number;
}

class Rejected extends Error {
  constructor(readonly outcome: RecordLaterItemClassificationOutcome) {
    super('rejected');
  }
}

/** Rule 2's fingerprint: SHA-256 over the domain's canonical text. The schedule's source and the command share it. */
export function laterItemFingerprint(inputs: LaterItemClassificationInputs): string {
  return sha256Fingerprinter.sha256Hex(laterItemClassificationText(inputs));
}

const COLUMNS = [
  'id',
  'mre_realm_id',
  'asset_id',
  'source_type',
  'source_id',
  'source_position',
  'classification',
  'reason',
  'source_references',
  'fingerprint',
  'classified_at',
  'classified_by',
  'status',
  'withdrawn_at',
  'withdrawn_by',
  'withdraw_reason',
  'version',
] as const;

type Row = Pick<Database['depreciation_later_item_classification'], (typeof COLUMNS)[number]> & {
  id: string;
  classified_at: Date;
  version: number;
  source_references: string[];
};

const toRecord = (r: Row): LaterItemClassification => ({
  id: r.id,
  mreRealmId: r.mre_realm_id,
  assetId: r.asset_id,
  item: { sourceType: r.source_type as ItemSourceType, sourceId: r.source_id, sourcePosition: r.source_position },
  classification: r.classification as LaterItemClassification['classification'],
  reason: r.reason,
  sourceReferences: r.source_references,
  fingerprint: r.fingerprint,
  classifiedAt: r.classified_at,
  classifiedBy: r.classified_by,
  status: r.status as LaterItemClassification['status'],
  withdrawnAt: r.withdrawn_at,
  withdrawnBy: r.withdrawn_by,
  withdrawReason: r.withdraw_reason,
  version: r.version,
});

async function readById(trx: Transaction<Database> | Kysely<Database>, id: string, mreRealmId: string): Promise<LaterItemClassification | undefined> {
  const row = await trx
    .selectFrom('depreciation_later_item_classification')
    .select(COLUMNS)
    .where('id', '=', id)
    .where('mre_realm_id', '=', mreRealmId)
    .executeTakeFirst();
  return row === undefined ? undefined : toRecord(row as Row);
}

/** The no-op write of the asset's PropertyReference, then the asset `FOR UPDATE`; false for an unknown or foreign asset. */
async function lockAssetOf(trx: Transaction<Database>, assetId: string, mreRealmId: string): Promise<boolean> {
  await trx
    .updateTable('property_reference')
    .set((eb) => ({ version: eb.ref('version') }))
    .where('id', '=', (eb) =>
      eb.selectFrom('depreciation_asset').select('property_reference_id').where('id', '=', assetId).where('mre_realm_id', '=', mreRealmId),
    )
    .execute();
  const locked = await trx
    .selectFrom('depreciation_asset')
    .select('id')
    .where('id', '=', assetId)
    .where('mre_realm_id', '=', mreRealmId)
    .forUpdate()
    .executeTakeFirst();
  return locked !== undefined;
}

export class PostgresLaterItemClassificationRepository implements LaterItemClassificationRepository {
  /** `capitalizedSources` is the tax repository's reader (§59B), passed by the composition root; `now` gives `today`. */
  constructor(
    private readonly db: Kysely<Database>,
    private readonly capitalizedSources: CapitalizedSourcesReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async record(input: Parameters<LaterItemClassificationRepository['record']>[0]): Promise<RecordLaterItemClassificationOutcome> {
    const { assetId, mreRealmId, actor, item, classification, reason, sourceReferences, idempotency } = input;
    if (!UUID.test(assetId)) return { kind: 'ASSET_NOT_FOUND' };
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<RecordLaterItemClassificationOutcome> => {
          // 1. The key (§15).
          const ref = { mreRealmId, scope: SCOPE, key: idempotency?.key ?? '' };
          if (idempotency !== undefined) {
            const claim = await claimIdempotencyKey(trx, ref, idempotency.fingerprint);
            if (claim.kind === 'CONFLICT') return { kind: 'IDEMPOTENCY_CONFLICT' };
            if (claim.kind === 'REPLAY') {
              const snapshot = claim.result as Snapshot;
              const stored = await readById(trx, snapshot.id, mreRealmId);
              if (stored === undefined) throw new Error(`${ENTITY} ${snapshot.id} of a recorded key vanished`);
              return { kind: snapshot.kind, record: { ...stored, status: snapshot.status, version: snapshot.version }, replayed: true };
            }
          }
          // 2. The PropertyReference, then the asset: serialises with every amend, void and link of it (§59).
          if (!(await lockAssetOf(trx, assetId, mreRealmId))) throw new Rejected({ kind: 'ASSET_NOT_FOUND' });
          const asset = await readAsset(trx, assetId, mreRealmId);
          if (asset === undefined) throw new Rejected({ kind: 'ASSET_NOT_FOUND' });
          // 3. Rule 2's refusals: the ACTIVE link of this asset, the item a later one, the link no ADDITION.
          const link = asset.status === 'ACTIVE' && asset.assetType === 'SEPARATE_ASSET' ? asset.items.find((l) => sameItem(l, item)) : undefined;
          if (link === undefined) throw new Rejected({ kind: 'ITEM_NOT_LINKED', item });
          const acquiredOn = asset.acquiredOn;
          const today = businessDayOf(this.now());
          const found = (await capitalizedItemsIn(trx, mreRealmId, asset.propertyReferenceId, today, this.capitalizedSources, [link])).find((i) =>
            sameItem(i, link),
          );
          const date = found?.date ?? null;
          if (found === undefined || acquiredOn === null || Number(found.date.slice(0, 4)) <= Number(acquiredOn.slice(0, 4))) {
            throw new Rejected({ kind: 'NOT_A_LATER_ITEM', item, date, acquiredOn });
          }
          if (link.role === 'ADDITION') throw new Rejected({ kind: 'ITEM_IS_ADDITION', item });
          // 4. The fingerprint over what is classified (rule 2).
          const fingerprint = laterItemFingerprint({ link, item: found, acquiredOn });
          const record = async (kind: Snapshot['kind'], stored: LaterItemClassification) => {
            if (idempotency !== undefined) {
              const snapshot: Snapshot = { kind, id: stored.id, status: stored.status, version: stored.version };
              await recordIdempotentResult(trx, ref, stored.id, snapshot);
            }
          };
          // 5. The no-op: an ACTIVE record of the same item and inputs.
          const same = await trx
            .selectFrom('depreciation_later_item_classification')
            .select('id')
            .where('asset_id', '=', assetId)
            .where('mre_realm_id', '=', mreRealmId)
            .where('source_type', '=', link.sourceType)
            .where('source_id', '=', link.sourceId)
            .where(sql<boolean>`source_position IS NOT DISTINCT FROM ${link.sourcePosition}::integer`)
            .where('status', '=', 'ACTIVE')
            .where('fingerprint', '=', fingerprint)
            .executeTakeFirst();
          if (same !== undefined) {
            const active = (await readById(trx, same.id, mreRealmId)) as LaterItemClassification;
            await record('UNCHANGED', active);
            return { kind: 'UNCHANGED', record: active, replayed: false };
          }
          // 6. The row, its AuditRecord, the key.
          const inserted = await trx
            .insertInto('depreciation_later_item_classification')
            .values({
              mre_realm_id: mreRealmId,
              asset_id: assetId,
              property_reference_id: asset.propertyReferenceId,
              source_type: link.sourceType,
              source_id: link.sourceId,
              source_position: link.sourcePosition,
              classification,
              reason,
              source_references: [...sourceReferences],
              fingerprint,
              classified_by: actor.actorId,
              status: 'ACTIVE',
            } satisfies EveryColumn<DepreciationLaterItemClassificationTable, LeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          const created = (await readById(trx, inserted.id, mreRealmId)) as LaterItemClassification;
          await writeAudit(trx, { type: ENTITY, id: inserted.id }, 'LATER_ITEM_CLASSIFICATION_RECORDED', actor, {
            newVersion: 1,
            metadata: {
              assetId,
              item: componentIdOf(link),
              classification,
              fingerprint,
              date: found.date,
              acquiredOn,
              reason,
              ...(sourceReferences.length === 0 ? {} : { sourceReferences: [...sourceReferences] }),
            },
          });
          await record('CREATED', created);
          return { kind: 'CREATED', record: created, replayed: false };
        });
    } catch (error) {
      if (error instanceof Rejected) return error.outcome;
      throw error;
    }
  }

  async withdraw(input: Parameters<LaterItemClassificationRepository['withdraw']>[0]): Promise<WithdrawLaterItemClassificationOutcome> {
    const { assetId, laterItemClassificationId, mreRealmId, actor, reason, expectedVersions } = input;
    if (!UUID.test(assetId) || !UUID.test(laterItemClassificationId)) return { kind: 'NOT_FOUND' };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<WithdrawLaterItemClassificationOutcome> => {
        if (!(await lockAssetOf(trx, assetId, mreRealmId))) return { kind: 'NOT_FOUND' };
        const locked = await trx
          .selectFrom('depreciation_later_item_classification')
          .select(['id', 'status', 'version'])
          .where('id', '=', laterItemClassificationId)
          .where('asset_id', '=', assetId)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        if (locked === undefined) return { kind: 'NOT_FOUND' };
        const read = async () => (await readById(trx, laterItemClassificationId, mreRealmId)) as LaterItemClassification;
        // As §58E: withdrawing a withdrawn one is a no-op answered with it.
        if (locked.status === 'WITHDRAWN') return { kind: 'WITHDRAWN', record: await read() };
        if (checkVersion(locked.version, expectedVersions) !== undefined) return { kind: 'VERSION_CONFLICT', currentVersion: locked.version };
        await trx
          .updateTable('depreciation_later_item_classification')
          .set({ status: 'WITHDRAWN', withdrawn_at: new Date(), withdrawn_by: actor.actorId, withdraw_reason: reason, version: locked.version + 1 })
          .where('id', '=', laterItemClassificationId)
          .execute();
        await writeAudit(trx, { type: ENTITY, id: laterItemClassificationId }, 'LATER_ITEM_CLASSIFICATION_WITHDRAWN', actor, {
          previousVersion: locked.version,
          newVersion: locked.version + 1,
          metadata: { assetId, reason },
        });
        return { kind: 'WITHDRAWN', record: await read() };
      });
  }

  async list(assetId: string, mreRealmId: string): Promise<readonly LaterItemClassification[] | undefined> {
    if (!UUID.test(assetId)) return undefined;
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const asset = await trx
          .selectFrom('depreciation_asset')
          .select('id')
          .where('id', '=', assetId)
          .where('mre_realm_id', '=', mreRealmId)
          .executeTakeFirst();
        if (asset === undefined) return undefined;
        const rows = await trx
          .selectFrom('depreciation_later_item_classification')
          .select(COLUMNS)
          .where('asset_id', '=', assetId)
          .where('mre_realm_id', '=', mreRealmId)
          .orderBy('classified_at', 'desc')
          .orderBy('id', 'desc')
          .execute();
        return rows.map((r) => toRecord(r as Row));
      });
  }
}

/**
 * The schedule's read (rule 3), in the caller's snapshot: per linked item of the separate asset with an `ACTIVE` record
 * of this asset, the current fingerprint and those records, newest first. A building, or no record: `[]`.
 */
export async function laterItemClassificationsIn(
  trx: Transaction<Database>,
  asset: { readonly id: string; readonly assetType: string; readonly acquiredOn: string | null; readonly items: readonly ItemLink[] },
  mreRealmId: string,
  items: readonly CapitalizedItem[],
): Promise<LaterItemClassificationRead[]> {
  if (asset.assetType !== 'SEPARATE_ASSET' || asset.acquiredOn === null || asset.items.length === 0) return [];
  const rows = await trx
    .selectFrom('depreciation_later_item_classification')
    .select(['id', 'source_type', 'source_id', 'source_position', 'fingerprint'])
    .where('asset_id', '=', asset.id)
    .where('mre_realm_id', '=', mreRealmId)
    .where('status', '=', 'ACTIVE')
    .orderBy('classified_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  const acquiredOn = asset.acquiredOn as BusinessDate;
  return asset.items.flatMap((link) => {
    const active = rows
      .filter((r) => sameItem({ sourceType: r.source_type as ItemSourceType, sourceId: r.source_id, sourcePosition: r.source_position }, link))
      .map((r) => ({ id: r.id, fingerprint: r.fingerprint }));
    const item = items.find((i) => sameItem(i, link));
    if (active.length === 0 || item === undefined) return [];
    return [
      {
        sourceType: link.sourceType,
        sourceId: link.sourceId,
        sourcePosition: link.sourcePosition,
        currentFingerprint: laterItemFingerprint({ link, item, acquiredOn }),
        active,
      },
    ];
  });
}
