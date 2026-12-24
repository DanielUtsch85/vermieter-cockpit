import { RoundingMode, type AuditActor, type BusinessDate, type Money } from '../../shared/index.js';
import type { AcquisitionStatus } from './acquisition.js';
import type { AllocationComparison } from './allocation-plausibility.js';

/**
 * Land/building allocation (data-model.md §15, api-design.md §27.3, phase-2-plan P2-D9): recorded as entered, never
 * computed from price and costs; `land + building = total` exactly; a correction is a new allocation that supersedes
 * the current one, which keeps its data. At most one is current per Acquisition.
 */

export const ALLOCATION_METHODS = ['PURCHASE_CONTRACT', 'BMF_TOOL', 'APPRAISAL', 'ADVISOR', 'OTHER'] as const;
export type AllocationMethod = (typeof ALLOCATION_METHODS)[number];

/** data-model §6.7 without `SUGGESTED`, which is reserved for machine suggestions. */
export const ALLOCATION_REVIEW_STATES = ['UNREVIEWED', 'NEEDS_REVIEW', 'CONFIRMED', 'ADVISOR_CONFIRMED'] as const;
export type AllocationReviewState = (typeof ALLOCATION_REVIEW_STATES)[number];

/** §59J (VC-X-114): at most this many movable parts per allocation. */
export const MAX_MOVABLE_PARTS = 10;
/** §59J rule 4 (decided question 2, 2026-12-22): the remaining useful life in whole months. */
export const REMAINING_LIFE_MIN_MONTHS = 1;
export const REMAINING_LIFE_MAX_MONTHS = 1188;
export const MAX_REMAINING_LIFE_BASIS_LENGTH = 500;

/**
 * §59J rule 1 (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22): a share K of the price assigned to the buyers'
 * part of an existing separate asset, with the remaining useful life (whole months) and where that estimate comes from.
 */
export interface MovablePart {
  readonly depreciationAssetId: string;
  readonly amount: Money;
  readonly remainingUsefulLifeMonths: number;
  readonly remainingUsefulLifeBasis: string;
}

export interface AllocationData {
  readonly totalAllocableAmount: Money;
  readonly landAmount: Money;
  readonly buildingAmount: Money;
  readonly method: AllocationMethod;
  readonly reviewState: AllocationReviewState;
  /** `null`: the Acquisition's transfer date (P2-D6), resolved when stored. */
  readonly effectiveDate: BusinessDate | null;
  readonly advisorPartyId: string | null;
  readonly sourceReferences: readonly string[];
  readonly notes: string | null;
  /** The current allocation this one replaces; `null` for the first. */
  readonly supersedes: string | null;
  /** §58T (VC-X-44): the values by another method with their sources; absent or `null` without one. */
  readonly comparison?: AllocationComparison | null;
  /** §58T: why the split deviates from the comparison (only with a comparison); absent or `null` without one. */
  readonly deviationReason?: string | null;
  /** §59J: the movable parts in the order given; absent or empty without any (then today's allocation, byte for byte). */
  readonly movableParts?: readonly MovablePart[];
}

export interface NewAllocation extends AllocationData {
  readonly mreRealmId: string;
  readonly acquisitionId: string;
}

export interface LandBuildingAllocation extends Omit<AllocationData, 'effectiveDate' | 'supersedes'> {
  readonly id: string;
  readonly mreRealmId: string;
  readonly acquisitionId: string;
  readonly effectiveDate: BusinessDate;
  readonly supersedesId: string | null;
  readonly supersededAt: Date | null;
  /** Derived: the allocation whose `supersedesId` names this one (no stored back-pointer, review on #52). */
  readonly supersededById: string | null;
  readonly current: boolean;
  readonly createdAt: Date;
  /**
   * Derived: the `contractDate` of the allocation's Acquisition, read with it (§58T amendment of 2026-12-23, VC-X-123,
   * rule 2). It selects the regime and never changes, since `contractDate` never does.
   */
  readonly contractDate: BusinessDate;
}

/** `part / total` as a §87 decimal string, rounded half-even to four places; for display only. */
export function shareOf(part: Money, total: Money): string {
  return part.toExactDecimal().dividedBy(total.toExactDecimal(), 4, RoundingMode.HALF_EVEN).toFixed(4);
}

export type AllocationRefusal =
  | { readonly kind: 'ACQUISITION_CANCELLED' }
  /** `supersedes` does not name the current allocation (→ 409 CURRENT_ALLOCATION_CHANGED). */
  | { readonly kind: 'CURRENT_ALLOCATION_CHANGED'; readonly currentAllocationId: string | null }
  /** §58T rule 3 (decided 2026-11-06): an advisor's confirmation repeated for a reason only (→ 422 at `reviewState`). */
  | { readonly kind: 'REVIEW_STATE_NOT_ALLOWED'; readonly supersededAllocationId: string }
  /** §59J edge case 1 (VC-X-114): a movable part's asset; `NOT_FOUND` is a 404, the others a 422 at the part's asset. */
  | { readonly kind: 'MOVABLE_PART_ASSET'; readonly reason: MovablePartAssetReason; readonly position: number; readonly depreciationAssetId: string };

/** §59J edge case 1: why a movable part's asset is refused. */
export type MovablePartAssetReason = 'NOT_FOUND' | 'ASSET_NOT_SEPARATE' | 'ASSET_OTHER_PROPERTY' | 'ASSET_VOID';

/** The asset a movable part names, as the repository reads it in the allocation's Realm. */
export interface MovablePartAsset {
  readonly id: string;
  readonly assetType: string;
  readonly status: string;
  readonly propertyReferenceId: string;
}

/**
 * §59J edge case 1: the first movable part whose asset is unknown in the Realm (404), not a separate asset, of another
 * PropertyReference, or `VOID` (422, in this order); `undefined` when every asset may take a part.
 */
export function checkMovableParts(
  parts: readonly MovablePart[],
  assets: ReadonlyMap<string, MovablePartAsset>,
  propertyReferenceId: string,
): AllocationRefusal | undefined {
  for (const [position, part] of parts.entries()) {
    const asset = assets.get(part.depreciationAssetId);
    const reason: MovablePartAssetReason | null =
      asset === undefined
        ? 'NOT_FOUND'
        : asset.assetType !== 'SEPARATE_ASSET'
          ? 'ASSET_NOT_SEPARATE'
          : asset.propertyReferenceId !== propertyReferenceId
            ? 'ASSET_OTHER_PROPERTY'
            : asset.status !== 'ACTIVE'
              ? 'ASSET_VOID'
              : null;
    if (reason !== null) return { kind: 'MOVABLE_PART_ASSET', reason, position, depreciationAssetId: part.depreciationAssetId };
  }
  return undefined;
}

/** The checks of §27.3 after the 404s; `undefined` = the allocation may be written. */
export function checkAllocation(acquisitionStatus: AcquisitionStatus, currentId: string | null, supersedes: string | null): AllocationRefusal | undefined {
  if (acquisitionStatus === 'CANCELLED') return { kind: 'ACQUISITION_CANCELLED' };
  if (supersedes !== currentId) return { kind: 'CURRENT_ALLOCATION_CHANGED', currentAllocationId: currentId };
  return undefined;
}

const sameComparison = (a: AllocationComparison | null, b: AllocationComparison | null): boolean =>
  a === null || b === null
    ? a === b
    : a.method === b.method &&
      a.landValue.equals(b.landValue) &&
      a.buildingValue.equals(b.buildingValue) &&
      a.sourceReferences.length === b.sourceReferences.length &&
      a.sourceReferences.every((reference, i) => reference === b.sourceReferences[i]);

/** §59J: the movable parts are part of the split; a changed part is a genuine re-confirmation. */
const sameParts = (a: readonly MovablePart[], b: readonly MovablePart[]): boolean =>
  a.length === b.length &&
  a.every((p, i) => {
    const q = b[i] as MovablePart;
    return (
      p.depreciationAssetId === q.depreciationAssetId &&
      p.amount.equals(q.amount) &&
      p.remainingUsefulLifeMonths === q.remainingUsefulLifeMonths &&
      p.remainingUsefulLifeBasis === q.remainingUsefulLifeBasis
    );
  });

/** `land + building + Σ movable parts`: the sum rule of §27.3 with §59J (equal to `total` exactly). */
export function allocatedSum(a: Pick<AllocationData, 'landAmount' | 'buildingAmount' | 'movableParts'>): Money {
  return (a.movableParts ?? []).reduce((sum, p) => sum.add(p.amount), a.landAmount.add(a.buildingAmount));
}

/**
 * §58T rule 3 (VC-X-44; Entscheidung des Projektinhabers, 2026-11-06): a supersede that sends `ADVISOR_CONFIRMED` over an
 * `ADVISOR_CONFIRMED` row and differs from it only in the reason is refused, never downgraded. "Only in the reason": the
 * amounts (total, land, building, with the currency), `method`, the comparison (method, both values, its sources in
 * order) and the resolved `effectiveDate` all equal, and a reason sent that the superseded row does not carry. Not
 * compared, as the decision names them not: `advisorPartyId`, `sourceReferences` and `notes` (changing them is no new
 * confirmation of the split). Changed amounts or a changed comparison are a genuine re-confirmation (`undefined`).
 */
export function checkAdvisorReasonOnly(
  superseded: LandBuildingAllocation,
  next: Omit<AllocationData, 'effectiveDate'> & { readonly effectiveDate: BusinessDate },
): AllocationRefusal | undefined {
  if (next.reviewState !== 'ADVISOR_CONFIRMED' || superseded.reviewState !== 'ADVISOR_CONFIRMED') return undefined;
  const reason = next.deviationReason ?? null;
  if (reason === null || reason === (superseded.deviationReason ?? null)) return undefined;
  const same =
    next.totalAllocableAmount.equals(superseded.totalAllocableAmount) &&
    next.landAmount.equals(superseded.landAmount) &&
    next.buildingAmount.equals(superseded.buildingAmount) &&
    next.method === superseded.method &&
    next.effectiveDate === superseded.effectiveDate &&
    sameParts(next.movableParts ?? [], superseded.movableParts ?? []) &&
    sameComparison(next.comparison ?? null, superseded.comparison ?? null);
  return same ? { kind: 'REVIEW_STATE_NOT_ALLOWED', supersededAllocationId: superseded.id } : undefined;
}

/**
 * Identity of a create for `Idempotency-Key` replays: the Acquisition and the normalized payload. §58T's `comparison`
 * and `deviationReason` are appended only when present, so a body without them keeps the fingerprint of before; §59J's
 * `movableParts` only when not empty, so an absent and an empty list keep it too.
 */
export function allocationFingerprint(a: NewAllocation): string {
  const comparison = a.comparison ?? null;
  const deviationReason = a.deviationReason ?? null;
  const parts = a.movableParts ?? [];
  return JSON.stringify([
    a.acquisitionId,
    a.totalAllocableAmount.amount,
    a.landAmount.amount,
    a.buildingAmount.amount,
    a.totalAllocableAmount.currency,
    a.method,
    a.reviewState,
    a.effectiveDate,
    a.advisorPartyId,
    a.sourceReferences,
    a.notes,
    a.supersedes,
    ...(comparison === null
      ? []
      : [
          {
            comparison: [
              comparison.method,
              comparison.landValue.amount,
              comparison.buildingValue.amount,
              comparison.landValue.currency,
              comparison.sourceReferences,
            ],
          },
        ]),
    ...(deviationReason === null ? [] : [{ deviationReason }]),
    ...(parts.length === 0
      ? []
      : [
          {
            movableParts: parts.map((p) => [
              p.depreciationAssetId,
              p.amount.amount,
              p.amount.currency,
              p.remainingUsefulLifeMonths,
              p.remainingUsefulLifeBasis,
            ]),
          },
        ]),
  ]);
}

export type CreateAllocationOutcome =
  | { readonly kind: 'CREATED'; readonly allocation: LandBuildingAllocation }
  | { readonly kind: 'REPLAYED'; readonly allocation: LandBuildingAllocation }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'ACQUISITION_NOT_FOUND' }
  | { readonly kind: 'PARTY_NOT_FOUND'; readonly partyId: string }
  | AllocationRefusal;

/** Persistence port, implemented in infrastructure/postgres; scoped to the Realm. */
export interface LandBuildingAllocationRepository {
  /**
   * One READ COMMITTED transaction: claims the key, writes the Acquisition row (the serialising no-op of §27.2), reads
   * the current allocation, checks, sets the old one's `supersededAt`, inserts the new one, writes the AuditRecords.
   */
  create(allocation: NewAllocation, actor: AuditActor, idempotency?: { readonly key: string; readonly fingerprint: string }): Promise<CreateAllocationOutcome>;
  /** The current allocation and the history, newest first, in one snapshot; `undefined` for an unknown Acquisition. */
  list(
    acquisitionId: string,
    mreRealmId: string,
  ): Promise<{ readonly current: LandBuildingAllocation | null; readonly items: readonly LandBuildingAllocation[] } | undefined>;
}
