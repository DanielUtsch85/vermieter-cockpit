import { sql, type Kysely, type Transaction } from 'kysely';
import {
  purchasePartConfirmationText,
  type ConfirmPurchasePartOutcome,
  type MovablePart,
  type PurchasePartConfirmation,
  type PurchasePartConfirmationRepository,
  type WithdrawPurchasePartOutcome,
} from '../../domains/acquisition/index.js';
import { checkVersion } from '../../shared/index.js';
import { sha256Fingerprinter } from '../hashing/index.js';
import { currentClassificationByCost } from './acquisition-cost-classification-repository.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { movablePartsOf } from './land-building-allocation-repository.js';
import { type EveryColumn } from './every-column.js';
import type { AcquisitionPurchasePartConfirmationTable, Database } from './schema.js';

/**
 * PostgreSQL implementation of the purchase-part confirmation (api-design.md §59J amendment of 2026-12-27, VC-X-147,
 * migration 0092). A confirmation is one `READ COMMITTED` transaction as §58E's: the key, the Acquisition row (the lock
 * order of its writers, §27.2), then the current allocation, its parts and the costs' current classifications read
 * under it, the fingerprint over them, the no-op, the row, its AuditRecord and the key. A withdrawal locks the Acquisition
 * row, then the confirmation `FOR UPDATE`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY = 'AcquisitionPurchasePartConfirmation';
const SCOPE = 'acquisition.purchase-part-confirmation.create';

/**
 * Columns the INSERT of a confirmation leaves to the database: the generated ones (`confirmed_at` is the time of the
 * INSERT), and `withdrawn_at`, `withdrawn_by` and `withdraw_reason`, which the withdrawal writes. Every other column
 * must be written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type LeftToTheDatabase = 'id' | 'confirmed_at' | 'version' | 'withdrawn_at' | 'withdrawn_by' | 'withdraw_reason';

/** What a key stores (§15): the outcome and the row's id; a confirmation changes only by its withdrawal, so it is re-read. */
interface Snapshot {
  readonly kind: 'CREATED' | 'UNCHANGED';
  readonly id: string;
  readonly status: PurchasePartConfirmation['status'];
  readonly version: number;
}

class Rejected extends Error {
  constructor(readonly outcome: ConfirmPurchasePartOutcome) {
    super('rejected');
  }
}

/**
 * The current fingerprint of rule 4 over an allocation's movable parts and every `ACTIVE` cost of the Acquisition with
 * its current classification: SHA-256 over the domain's canonical text. The schedule's source and the command share it.
 */
export function purchasePartFingerprint(
  allocationId: string,
  movableParts: readonly MovablePart[],
  costs: readonly { readonly id: string; readonly classification: { readonly id: string; readonly movablePartShare?: 'SHARED' | 'PROPERTY_ONLY' } | null }[],
): string {
  return sha256Fingerprinter.sha256Hex(purchasePartConfirmationText({ allocationId, movableParts, costs }));
}

const COLUMNS = [
  'id',
  'mre_realm_id',
  'acquisition_id',
  'allocation_id',
  'fingerprint',
  'reason',
  'confirmed_at',
  'confirmed_by',
  'status',
  'withdrawn_at',
  'withdrawn_by',
  'withdraw_reason',
  'version',
] as const;

type Row = Pick<Database['acquisition_purchase_part_confirmation'], (typeof COLUMNS)[number]> & { id: string; confirmed_at: Date; version: number };

const toConfirmation = (r: Row): PurchasePartConfirmation => ({
  id: r.id,
  mreRealmId: r.mre_realm_id,
  acquisitionId: r.acquisition_id,
  allocationId: r.allocation_id,
  fingerprint: r.fingerprint,
  reason: r.reason,
  confirmedAt: r.confirmed_at,
  confirmedBy: r.confirmed_by,
  status: r.status as PurchasePartConfirmation['status'],
  withdrawnAt: r.withdrawn_at,
  withdrawnBy: r.withdrawn_by,
  withdrawReason: r.withdraw_reason,
  version: r.version,
});

async function readById(trx: Transaction<Database> | Kysely<Database>, id: string, mreRealmId: string): Promise<PurchasePartConfirmation | undefined> {
  const row = await trx
    .selectFrom('acquisition_purchase_part_confirmation')
    .select(COLUMNS)
    .where('id', '=', id)
    .where('mre_realm_id', '=', mreRealmId)
    .executeTakeFirst();
  return row === undefined ? undefined : toConfirmation(row as Row);
}

export class PostgresPurchasePartConfirmationRepository implements PurchasePartConfirmationRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async confirm(input: Parameters<PurchasePartConfirmationRepository['confirm']>[0]): Promise<ConfirmPurchasePartOutcome> {
    const { acquisitionId, allocationId, mreRealmId, actor, reason, idempotency } = input;
    if (!UUID.test(acquisitionId)) return { kind: 'ACQUISITION_NOT_FOUND' };
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<ConfirmPurchasePartOutcome> => {
          // 1. The key (§15).
          const ref = { mreRealmId, scope: SCOPE, key: idempotency?.key ?? '' };
          if (idempotency !== undefined) {
            const claim = await claimIdempotencyKey(trx, ref, idempotency.fingerprint);
            if (claim.kind === 'CONFLICT') return { kind: 'IDEMPOTENCY_CONFLICT' };
            if (claim.kind === 'REPLAY') {
              const snapshot = claim.result as Snapshot;
              const stored = await readById(trx, snapshot.id, mreRealmId);
              if (stored === undefined) throw new Error(`${ENTITY} ${snapshot.id} of a recorded key vanished`);
              return { kind: snapshot.kind, confirmation: { ...stored, status: snapshot.status, version: snapshot.version }, replayed: true };
            }
          }
          // 2. The Acquisition row (no-op write): serialises with every writer of its allocation and costs.
          const acquisition = await sql`
            UPDATE acquisition SET version = version WHERE id = ${acquisitionId} AND mre_realm_id = ${mreRealmId}
          `.execute(trx);
          if (Number(acquisition.numAffectedRows ?? 0n) === 0) throw new Rejected({ kind: 'ACQUISITION_NOT_FOUND' });
          // 3. The current allocation, then its parts.
          const current = await trx
            .selectFrom('land_building_allocation')
            .select('id')
            .where('acquisition_id', '=', acquisitionId)
            .where('mre_realm_id', '=', mreRealmId)
            .where('superseded_at', 'is', null)
            .executeTakeFirst();
          if (current?.id !== allocationId.toLowerCase()) {
            throw new Rejected({ kind: 'CURRENT_ALLOCATION_CHANGED', currentAllocationId: current?.id ?? null });
          }
          const parts = (await movablePartsOf(trx, [current.id])).get(current.id) ?? [];
          if (parts.length === 0) throw new Rejected({ kind: 'NO_MOVABLE_PARTS', allocationId: current.id });
          // 4. The fingerprint over the parts and the ACTIVE costs' current classifications (rule 4).
          const costs = await trx
            .selectFrom('acquisition_cost')
            .select('id')
            .where('acquisition_id', '=', acquisitionId)
            .where('mre_realm_id', '=', mreRealmId)
            .where('status', '=', 'ACTIVE')
            .orderBy('id')
            .execute();
          const classifications = await currentClassificationByCost(
            trx,
            costs.map((c) => c.id),
          );
          const fingerprint = purchasePartFingerprint(
            current.id,
            parts,
            costs.map((c) => ({ id: c.id, classification: classifications.get(c.id) ?? null })),
          );
          const record = async (kind: Snapshot['kind'], confirmation: PurchasePartConfirmation) => {
            if (idempotency !== undefined) {
              const snapshot: Snapshot = { kind, id: confirmation.id, status: confirmation.status, version: confirmation.version };
              await recordIdempotentResult(trx, ref, confirmation.id, snapshot);
            }
          };
          // 5. The no-op: an ACTIVE confirmation of the same inputs.
          const same = await trx
            .selectFrom('acquisition_purchase_part_confirmation')
            .select('id')
            .where('acquisition_id', '=', acquisitionId)
            .where('mre_realm_id', '=', mreRealmId)
            .where('status', '=', 'ACTIVE')
            .where('fingerprint', '=', fingerprint)
            .executeTakeFirst();
          if (same !== undefined) {
            const active = (await readById(trx, same.id, mreRealmId)) as PurchasePartConfirmation;
            await record('UNCHANGED', active);
            return { kind: 'UNCHANGED', confirmation: active, replayed: false };
          }
          // 6. The row, its AuditRecord, the key.
          const inserted = await trx
            .insertInto('acquisition_purchase_part_confirmation')
            .values({
              mre_realm_id: mreRealmId,
              acquisition_id: acquisitionId,
              allocation_id: current.id,
              fingerprint,
              reason,
              confirmed_by: actor.actorId,
              status: 'ACTIVE',
            } satisfies EveryColumn<AcquisitionPurchasePartConfirmationTable, LeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          const created = (await readById(trx, inserted.id, mreRealmId)) as PurchasePartConfirmation;
          await writeAudit(trx, { type: ENTITY, id: inserted.id }, 'PURCHASE_PART_CONFIRMED', actor, {
            newVersion: 1,
            metadata: {
              acquisitionId,
              allocationId: current.id,
              fingerprint,
              movableParts: parts.map((p) => ({
                depreciationAssetId: p.depreciationAssetId,
                amount: p.amount.toJSON(),
                remainingUsefulLifeMonths: p.remainingUsefulLifeMonths,
              })),
              reason,
            },
          });
          await record('CREATED', created);
          return { kind: 'CREATED', confirmation: created, replayed: false };
        });
    } catch (error) {
      if (error instanceof Rejected) return error.outcome;
      throw error;
    }
  }

  async withdraw(input: Parameters<PurchasePartConfirmationRepository['withdraw']>[0]): Promise<WithdrawPurchasePartOutcome> {
    const { acquisitionId, confirmationId, mreRealmId, actor, reason, expectedVersions } = input;
    if (!UUID.test(acquisitionId) || !UUID.test(confirmationId)) return { kind: 'NOT_FOUND' };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<WithdrawPurchasePartOutcome> => {
        const acquisition = await sql`UPDATE acquisition SET version = version WHERE id = ${acquisitionId} AND mre_realm_id = ${mreRealmId}`.execute(trx);
        if (Number(acquisition.numAffectedRows ?? 0n) === 0) return { kind: 'NOT_FOUND' };
        const locked = await trx
          .selectFrom('acquisition_purchase_part_confirmation')
          .select(['id', 'status', 'version'])
          .where('id', '=', confirmationId)
          .where('acquisition_id', '=', acquisitionId)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        if (locked === undefined) return { kind: 'NOT_FOUND' };
        const read = async () => (await readById(trx, confirmationId, mreRealmId)) as PurchasePartConfirmation;
        // §58E: withdrawing a withdrawn one is a no-op answered with it.
        if (locked.status === 'WITHDRAWN') return { kind: 'WITHDRAWN', confirmation: await read() };
        if (checkVersion(locked.version, expectedVersions) !== undefined) return { kind: 'VERSION_CONFLICT', currentVersion: locked.version };
        await trx
          .updateTable('acquisition_purchase_part_confirmation')
          .set({ status: 'WITHDRAWN', withdrawn_at: new Date(), withdrawn_by: actor.actorId, withdraw_reason: reason, version: locked.version + 1 })
          .where('id', '=', confirmationId)
          .execute();
        await writeAudit(trx, { type: ENTITY, id: confirmationId }, 'PURCHASE_PART_WITHDRAWN', actor, {
          previousVersion: locked.version,
          newVersion: locked.version + 1,
          metadata: { acquisitionId, reason },
        });
        return { kind: 'WITHDRAWN', confirmation: await read() };
      });
  }

  async list(acquisitionId: string, mreRealmId: string): Promise<readonly PurchasePartConfirmation[] | undefined> {
    if (!UUID.test(acquisitionId)) return undefined;
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const acquisition = await trx
          .selectFrom('acquisition')
          .select('id')
          .where('id', '=', acquisitionId)
          .where('mre_realm_id', '=', mreRealmId)
          .executeTakeFirst();
        if (acquisition === undefined) return undefined;
        const rows = await trx
          .selectFrom('acquisition_purchase_part_confirmation')
          .select(COLUMNS)
          .where('acquisition_id', '=', acquisitionId)
          .where('mre_realm_id', '=', mreRealmId)
          .orderBy('confirmed_at', 'desc')
          .orderBy('id', 'desc')
          .execute();
        return rows.map((r) => toConfirmation(r as Row));
      });
  }
}
