import { sql, type Kysely, type Selection, type Transaction } from 'kysely';
import {
  checkAdvisorReasonOnly,
  checkAllocation,
  checkMovableParts,
  type AcquisitionStatus,
  type AllocationComparison,
  type AllocationMethod,
  type AllocationReviewState,
  type CreateAllocationOutcome,
  type LandBuildingAllocation,
  type LandBuildingAllocationRepository,
  type ComparisonMethod,
  type MovablePart,
  type MovablePartAsset,
  type NewAllocation,
} from '../../domains/acquisition/index.js';
import type { AuditActor, BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { fromNumericAmount, toNumericAmount } from './money-column.js';
import { type EveryColumn } from './every-column.js';
import type { Database, LandBuildingAllocationMovablePartTable, LandBuildingAllocationTable } from './schema.js';

/** §58T's comparison columns of 0075, read as text (Money as §31), with the currency; every read of a comparison selects these. */
export const COMPARISON_COLUMNS = [
  'currency',
  'comparison_method',
  sql<string | null>`comparison_land_value::text`.as('comparison_land'),
  sql<string | null>`comparison_building_value::text`.as('comparison_building'),
  'comparison_source_references',
] as const;

/** The row as `COMPARISON_COLUMNS` reads it; derived from the list, so the two cannot drift apart (#629, VC-X-145). */
export type ComparisonRow = Readonly<Selection<Database, 'land_building_allocation', (typeof COMPARISON_COLUMNS)[number]>>;

/** The comparison of a row, or `null` (0075's CHECK: all four columns set or none). */
export function comparisonOf(row: ComparisonRow): AllocationComparison | null {
  if (row.comparison_method === null || row.comparison_land === null || row.comparison_building === null) return null;
  return {
    method: row.comparison_method as ComparisonMethod,
    landValue: fromNumericAmount(row.comparison_land, row.currency),
    buildingValue: fromNumericAmount(row.comparison_building, row.currency),
    sourceReferences: row.comparison_source_references ?? [],
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'LandBuildingAllocation';
const SCOPE = 'acquisition.allocation.create';

/**
 * Columns the INSERT of an allocation leaves to the database: the generated ones (`source_references` has a default but
 * is written), and `superseded_at`, which the next allocation of the Acquisition writes when it supersedes this one.
 * Every other column must be written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type LeftToTheDatabase = 'id' | 'created_at' | 'superseded_at';

/** A movable-part row leaves no column to the database: every one is written. */
type PartLeftToTheDatabase = never;

/** Thrown inside the transaction to roll back the key claim and every write together. */
class Rejected extends Error {
  constructor(readonly outcome: CreateAllocationOutcome) {
    super(outcome.kind);
  }
}

/** PostgreSQL implementation of the allocation port (api-design.md §27.3). */
export class PostgresLandBuildingAllocationRepository implements LandBuildingAllocationRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(
    allocation: NewAllocation,
    actor: AuditActor,
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateAllocationOutcome> {
    if (!UUID.test(allocation.acquisitionId)) return { kind: 'ACQUISITION_NOT_FOUND' };
    try {
      return await this.db
        .transaction()
        .setIsolationLevel('read committed')
        .execute(async (trx): Promise<CreateAllocationOutcome> => {
          const ref = { mreRealmId: allocation.mreRealmId, scope: SCOPE, key: idempotency?.key ?? '' };
          if (idempotency !== undefined) {
            const claim = await claimIdempotencyKey(trx, ref, idempotency.fingerprint);
            if (claim.kind === 'CONFLICT') return { kind: 'IDEMPOTENCY_CONFLICT' };
            if (claim.kind === 'REPLAY') {
              // The recorded answer, with its Acquisition's contract date read now (it never changes; VC-X-123 rule 2).
              const replayed = fromSnapshot(claim.result);
              return { kind: 'REPLAYED', allocation: { ...replayed, contractDate: await contractDateOf(trx, replayed.acquisitionId, allocation.mreRealmId) } };
            }
          }
          // The serialising no-op of §27.2: cancel, confirm, cost and payment writes and other allocations wait here.
          const acquisition = await trx
            .updateTable('acquisition')
            .set((eb) => ({ version: eb.ref('version') }))
            .where('id', '=', allocation.acquisitionId)
            .where('mre_realm_id', '=', allocation.mreRealmId)
            .returning([
              'property_reference_id',
              'status', // §58R rule 1 (with §58N (b), §58Q): the day the Ownerships begin (`ownershipStart`).
              sql<string>`to_char(CASE WHEN confirmed_ownership_start IS NOT NULL THEN confirmed_ownership_start WHEN ownership_aligned_at IS NOT NULL THEN economic_transfer_date WHEN status <> 'CONFIRMED' THEN coalesce(economic_transfer_date, contract_date) WHEN economic_transfer_recorded_at IS NOT NULL THEN contract_date ELSE coalesce(economic_transfer_date, contract_date) END, 'YYYY-MM-DD')`.as(
                'transfer_date',
              ),
            ])
            .executeTakeFirst();
          if (acquisition === undefined) throw new Rejected({ kind: 'ACQUISITION_NOT_FOUND' });
          const advisor = allocation.advisorPartyId;
          if (advisor !== null) {
            // FOR SHARE: a concurrent deactivate waits for this write or is waited for (api-design §19.2 rule 2); any status is allowed here.
            const party = await trx
              .selectFrom('party')
              .select('id')
              .where('id', '=', advisor)
              .where('mre_realm_id', '=', allocation.mreRealmId)
              .forShare()
              .executeTakeFirst();
            if (party === undefined) throw new Rejected({ kind: 'PARTY_NOT_FOUND', partyId: advisor });
          }
          const current = await trx
            .selectFrom('land_building_allocation')
            .select('id')
            .where('acquisition_id', '=', allocation.acquisitionId)
            .where('superseded_at', 'is', null)
            .executeTakeFirst();
          const refusal = checkAllocation(acquisition.status as AcquisitionStatus, current?.id ?? null, allocation.supersedes);
          if (refusal !== undefined) throw new Rejected(refusal);
          // §59J edge case 1 (VC-X-114): each part's asset in the Realm, a separate asset of this PropertyReference, ACTIVE.
          const parts = allocation.movableParts ?? [];
          if (parts.length > 0) {
            const rows = await trx
              .selectFrom('depreciation_asset')
              .select(['id', 'asset_type', 'status', 'property_reference_id'])
              .where('mre_realm_id', '=', allocation.mreRealmId)
              .where(
                'id',
                'in',
                parts.map((p) => p.depreciationAssetId),
              )
              .execute();
            const assets = new Map<string, MovablePartAsset>(
              rows.map((a) => [a.id, { id: a.id, assetType: a.asset_type, status: a.status, propertyReferenceId: a.property_reference_id }]),
            );
            const partRefusal = checkMovableParts(parts, assets, acquisition.property_reference_id);
            if (partRefusal !== undefined) throw new Rejected(partRefusal);
          }
          const effectiveDate = allocation.effectiveDate ?? (acquisition.transfer_date as BusinessDate);
          if (current !== undefined) {
            // §58T rule 3 (decided 2026-11-06): read under the serialising write above, so no other supersede interleaves.
            const superseded = (await allocationsOf(trx, allocation.acquisitionId, current.id))[0];
            if (superseded === undefined) throw new Error(`LandBuildingAllocation ${current.id} vanished`);
            const narrow = checkAdvisorReasonOnly(superseded, { ...allocation, effectiveDate });
            if (narrow !== undefined) throw new Rejected(narrow);
          }

          // The old row first: the partial unique index of the current one cannot be deferred (review on #52).
          if (current !== undefined) {
            await trx
              .updateTable('land_building_allocation')
              .set({ superseded_at: sql<Date>`now()` })
              .where('id', '=', current.id)
              .execute();
          }
          const comparison = allocation.comparison ?? null;
          const { id } = await trx
            .insertInto('land_building_allocation')
            .values({
              mre_realm_id: allocation.mreRealmId,
              acquisition_id: allocation.acquisitionId,
              total_allocable_amount: toNumericAmount(allocation.totalAllocableAmount),
              land_amount: toNumericAmount(allocation.landAmount),
              building_amount: toNumericAmount(allocation.buildingAmount),
              currency: allocation.totalAllocableAmount.currency,
              method: allocation.method,
              review_state: allocation.reviewState,
              effective_date: effectiveDate,
              advisor_party_id: advisor,
              source_references: [...allocation.sourceReferences],
              notes: allocation.notes,
              supersedes_id: current?.id ?? null,
              created_by: actor.actorId,
              comparison_method: comparison?.method ?? null,
              comparison_land_value: comparison === null ? null : toNumericAmount(comparison.landValue),
              comparison_building_value: comparison === null ? null : toNumericAmount(comparison.buildingValue),
              comparison_source_references: comparison === null ? null : [...comparison.sourceReferences],
              deviation_reason: allocation.deviationReason ?? null,
            } satisfies EveryColumn<LandBuildingAllocationTable, LeftToTheDatabase>)
            .returning('id')
            .executeTakeFirstOrThrow();
          if (parts.length > 0) {
            await trx
              .insertInto('land_building_allocation_movable_part')
              .values(
                parts.map(
                  (p, i) =>
                    ({
                      allocation_id: id,
                      mre_realm_id: allocation.mreRealmId,
                      position: i + 1,
                      property_reference_id: acquisition.property_reference_id,
                      depreciation_asset_id: p.depreciationAssetId,
                      amount: toNumericAmount(p.amount),
                      currency: p.amount.currency,
                      remaining_useful_life_months: p.remainingUsefulLifeMonths,
                      remaining_useful_life_basis: p.remainingUsefulLifeBasis,
                    }) satisfies EveryColumn<LandBuildingAllocationMovablePartTable, PartLeftToTheDatabase>,
                ),
              )
              .execute();
          }
          const created = (await allocationsOf(trx, allocation.acquisitionId, id))[0];
          if (created === undefined) throw new Error(`LandBuildingAllocation ${id} vanished`);
          if (idempotency !== undefined) await recordIdempotentResult(trx, ref, id, toSnapshot(created));
          await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CREATED', actor, {
            newVersion: 1,
            metadata: {
              acquisitionId: allocation.acquisitionId,
              totalAllocableAmount: created.totalAllocableAmount.toJSON(),
              landAmount: created.landAmount.toJSON(),
              buildingAmount: created.buildingAmount.toJSON(),
              method: created.method,
              reviewState: created.reviewState,
              effectiveDate: created.effectiveDate,
              supersedes: created.supersedesId,
              // §58T: the comparison and the reason with the split they explain (`null` without).
              comparison: comparisonJson(created.comparison ?? null),
              deviationReason: created.deviationReason ?? null,
              // §59J rule 8: the movable parts with the split (`[]` without).
              movableParts: partsJson(created.movableParts ?? []),
            },
          });
          if (current !== undefined) {
            await writeAudit(trx, { type: ENTITY_TYPE, id: current.id }, 'SUPERSEDED', actor, { newVersion: 1, metadata: { supersededById: id } });
          }
          return { kind: 'CREATED', allocation: created };
        });
    } catch (error) {
      if (error instanceof Rejected) return error.outcome;
      throw error;
    }
  }

  async list(
    acquisitionId: string,
    mreRealmId: string,
  ): Promise<{ readonly current: LandBuildingAllocation | null; readonly items: readonly LandBuildingAllocation[] } | undefined> {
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
        const items = await allocationsOf(trx, acquisitionId);
        return { current: items.find((a) => a.current) ?? null, items };
      });
  }
}

/** The `contractDate` of an Acquisition of the Realm (a recorded allocation names one that exists: the FK). */
async function contractDateOf(trx: Transaction<Database>, acquisitionId: string, mreRealmId: string): Promise<BusinessDate> {
  const row = await trx
    .selectFrom('acquisition')
    .select(sql<string>`to_char(contract_date, 'YYYY-MM-DD')`.as('contract_date'))
    .where('id', '=', acquisitionId)
    .where('mre_realm_id', '=', mreRealmId)
    .executeTakeFirstOrThrow();
  return row.contract_date as BusinessDate;
}

/** The Acquisition's allocations (or the one with `onlyId`), newest first, with the derived successor. */
async function allocationsOf(trx: Transaction<Database>, acquisitionId: string, onlyId?: string): Promise<LandBuildingAllocation[]> {
  let query = trx
    .selectFrom('land_building_allocation as a')
    .select([
      'a.id',
      'a.mre_realm_id',
      'a.acquisition_id',
      sql<string>`a.total_allocable_amount::text`.as('total'),
      sql<string>`a.land_amount::text`.as('land'),
      sql<string>`a.building_amount::text`.as('building'),
      'a.method',
      'a.review_state',
      sql<string>`to_char(a.effective_date, 'YYYY-MM-DD')`.as('effective_date'),
      'a.advisor_party_id',
      'a.source_references',
      'a.notes',
      'a.supersedes_id',
      'a.superseded_at',
      'a.created_at',
      ...COMPARISON_COLUMNS,
      'a.deviation_reason',
      sql<string | null>`(SELECT s.id FROM land_building_allocation s WHERE s.supersedes_id = a.id)`.as('superseded_by_id'),
      // §58T amendment of 2026-12-23 (VC-X-123): the Acquisition's contract date selects the regime (derived, rule 2).
      sql<string>`(SELECT to_char(q.contract_date, 'YYYY-MM-DD') FROM acquisition q WHERE q.id = a.acquisition_id AND q.mre_realm_id = a.mre_realm_id)`.as(
        'contract_date',
      ),
    ])
    .where('a.acquisition_id', '=', acquisitionId);
  if (onlyId !== undefined) query = query.where('a.id', '=', onlyId);
  const rows = await query.orderBy('a.created_at', 'desc').orderBy('a.id', 'desc').execute();
  const partsOf = await movablePartsOf(
    trx,
    rows.map((row) => row.id),
  );
  return rows.map((row) => {
    const total = fromNumericAmount(row.total, row.currency);
    const land = fromNumericAmount(row.land, row.currency);
    const building = fromNumericAmount(row.building, row.currency);
    return {
      id: row.id,
      mreRealmId: row.mre_realm_id,
      acquisitionId: row.acquisition_id,
      totalAllocableAmount: total,
      landAmount: land,
      buildingAmount: building,
      method: row.method as AllocationMethod,
      reviewState: row.review_state as AllocationReviewState,
      effectiveDate: row.effective_date as BusinessDate,
      advisorPartyId: row.advisor_party_id,
      sourceReferences: row.source_references,
      notes: row.notes,
      supersedesId: row.supersedes_id,
      supersededAt: row.superseded_at,
      supersededById: row.superseded_by_id,
      current: row.superseded_at === null,
      createdAt: row.created_at,
      comparison: comparisonOf(row),
      deviationReason: row.deviation_reason,
      movableParts: partsOf.get(row.id) ?? [],
      contractDate: row.contract_date as BusinessDate,
    };
  });
}

/** §59J (VC-X-114): the movable parts of the allocations `ids`, in their order (`position`); an id without parts is absent. */
export async function movablePartsOf(trx: Transaction<Database> | Kysely<Database>, ids: readonly string[]): Promise<Map<string, MovablePart[]>> {
  const result = new Map<string, MovablePart[]>();
  if (ids.length === 0) return result;
  const rows = await trx
    .selectFrom('land_building_allocation_movable_part')
    .select([
      'allocation_id',
      'depreciation_asset_id',
      sql<string>`amount::text`.as('amount'),
      'currency',
      'remaining_useful_life_months',
      'remaining_useful_life_basis',
    ])
    .where('allocation_id', 'in', [...ids])
    .orderBy('allocation_id')
    .orderBy('position')
    .execute();
  for (const row of rows) {
    const list = result.get(row.allocation_id) ?? [];
    list.push({
      depreciationAssetId: row.depreciation_asset_id,
      amount: fromNumericAmount(row.amount, row.currency),
      remainingUsefulLifeMonths: row.remaining_useful_life_months,
      remainingUsefulLifeBasis: row.remaining_useful_life_basis,
    });
    result.set(row.allocation_id, list);
  }
  return result;
}

/** §59J: the movable parts as JSON (Money as `{ amount, currency }`), for the AuditRecord and the idempotency store. */
function partsJson(parts: readonly MovablePart[]) {
  return parts.map((p) => ({
    depreciationAssetId: p.depreciationAssetId,
    amount: p.amount.toJSON(),
    remainingUsefulLifeMonths: p.remainingUsefulLifeMonths,
    remainingUsefulLifeBasis: p.remainingUsefulLifeBasis,
  }));
}

/** A comparison as JSON (Money as `{ amount, currency }`), for the AuditRecord and the idempotency store. */
function comparisonJson(c: AllocationComparison | null) {
  return c === null
    ? null
    : { method: c.method, landValue: c.landValue.toJSON(), buildingValue: c.buildingValue.toJSON(), sourceReferences: [...c.sourceReferences] };
}

/** The created allocation as JSON for the idempotency store: Money as `{ amount, currency }`, timestamps ISO. */
function toSnapshot(a: LandBuildingAllocation): unknown {
  return {
    ...a,
    totalAllocableAmount: a.totalAllocableAmount.toJSON(),
    landAmount: a.landAmount.toJSON(),
    buildingAmount: a.buildingAmount.toJSON(),
    supersededAt: a.supersededAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    comparison: comparisonJson(a.comparison ?? null),
    deviationReason: a.deviationReason ?? null,
    movableParts: partsJson(a.movableParts ?? []),
  };
}

/**
 * Written by toSnapshot in the same codebase, so its shape is trusted. A snapshot stored before §58T has neither
 * `comparison` nor `deviationReason`: both read as `null`, so such a key still replays; one stored before §59J has no
 * `movableParts`: read as `[]`.
 */
function fromSnapshot(result: unknown): LandBuildingAllocation {
  type MoneyJson = { amount: string; currency: string };
  type ComparisonJson = { method: ComparisonMethod; landValue: MoneyJson; buildingValue: MoneyJson; sourceReferences: string[] };
  const s = result as Omit<
    LandBuildingAllocation,
    'totalAllocableAmount' | 'landAmount' | 'buildingAmount' | 'supersededAt' | 'createdAt' | 'comparison' | 'deviationReason' | 'movableParts'
  > & {
    totalAllocableAmount: MoneyJson;
    landAmount: MoneyJson;
    buildingAmount: MoneyJson;
    supersededAt: string | null;
    createdAt: string;
    comparison?: ComparisonJson | null;
    deviationReason?: string | null;
    movableParts?: { depreciationAssetId: string; amount: MoneyJson; remainingUsefulLifeMonths: number; remainingUsefulLifeBasis: string }[];
  };
  const c = s.comparison ?? null;
  return {
    ...s,
    comparison:
      c === null
        ? null
        : {
            method: c.method,
            landValue: fromNumericAmount(c.landValue.amount, c.landValue.currency),
            buildingValue: fromNumericAmount(c.buildingValue.amount, c.buildingValue.currency),
            sourceReferences: c.sourceReferences,
          },
    deviationReason: s.deviationReason ?? null,
    movableParts: (s.movableParts ?? []).map((p) => ({ ...p, amount: fromNumericAmount(p.amount.amount, p.amount.currency) })),
    totalAllocableAmount: fromNumericAmount(s.totalAllocableAmount.amount, s.totalAllocableAmount.currency),
    landAmount: fromNumericAmount(s.landAmount.amount, s.landAmount.currency),
    buildingAmount: fromNumericAmount(s.buildingAmount.amount, s.buildingAmount.currency),
    supersededAt: s.supersededAt === null ? null : new Date(s.supersededAt),
    createdAt: new Date(s.createdAt),
  };
}
