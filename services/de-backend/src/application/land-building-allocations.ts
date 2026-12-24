import {
  allocationFingerprint,
  allocationRegimeHints,
  allocationRegimeOn,
  plausibilityFlags,
  type AllocationData,
  type AllocationRegime,
  type AllocationRegimeHint,
  type PlausibilityFlag,
  type LandBuildingAllocation,
  type LandBuildingAllocationRepository,
} from '../domains/acquisition/index.js';
import { TAX_RULES } from '../domains/tax-rules/index.js';
import type { BusinessDate, RuleRegistry } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { AcquisitionCancelledError } from './acquisition-costs.js';
import { DepreciationAssetNotFoundError } from './depreciation-assets.js';
import { IdempotencyKeyConflictError } from './errors.js';
import { AcquisitionNotFoundError } from './ownerships.js';
import { PartyNotFoundError } from './parties.js';

/**
 * Land/building allocation (api-design.md §27.3, backlog VC-2-08), in the caller's verified Realm. Input arrives
 * validated from the API boundary (total > 0, parts ≥ 0, land + building = total exactly).
 */

/** `supersedes` does not name the current allocation (→ 409 CURRENT_ALLOCATION_CHANGED). */
export class CurrentAllocationChangedError extends Error {
  override readonly name = 'CurrentAllocationChangedError';

  constructor(readonly currentAllocationId: string | null) {
    super(`The current allocation is ${currentAllocationId ?? 'none'}`);
  }
}

/**
 * §58T rule 3 (VC-X-44; Entscheidung des Projektinhabers, 2026-11-06): `ADVISOR_CONFIRMED` sent over an
 * `ADVISOR_CONFIRMED` row that the new one differs from only in the reason (→ 422 REVIEW_STATE_NOT_ALLOWED at
 * `reviewState`). Nothing is written and nothing is downgraded.
 */
export class ReviewStateNotAllowedError extends Error {
  override readonly name = 'ReviewStateNotAllowedError';

  constructor(readonly supersededAllocationId: string) {
    super(`ADVISOR_CONFIRMED is not allowed for a reason-only supersede of ${supersededAllocationId}`);
  }
}

/**
 * §59J edge case 1 (VC-X-114): a movable part names a building asset (`ASSET_NOT_SEPARATE`), an asset of another
 * PropertyReference (`ASSET_OTHER_PROPERTY`) or a `VOID` asset (`ASSET_VOID`) (→ 422 at the part's `depreciationAssetId`).
 */
export class MovablePartAssetRefusedError extends Error {
  override readonly name = 'MovablePartAssetRefusedError';

  constructor(
    readonly reason: 'ASSET_NOT_SEPARATE' | 'ASSET_OTHER_PROPERTY' | 'ASSET_VOID',
    readonly position: number,
    readonly depreciationAssetId: string,
  ) {
    super(`movableParts[${position}]: ${reason}`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

export type CreateLandBuildingAllocation = (
  input: AllocationData & { readonly principal: RealmPrincipal; readonly acquisitionId: string; readonly idempotencyKey?: string },
) => Promise<{ readonly allocation: LandBuildingAllocation; readonly replayed: boolean }>;

export function createLandBuildingAllocation(deps: { readonly repository: LandBuildingAllocationRepository }): CreateLandBuildingAllocation {
  return async ({ principal, acquisitionId, idempotencyKey, ...fields }) => {
    const allocation = { mreRealmId: principal.mreRealmId, acquisitionId, ...fields };
    const outcome = await deps.repository.create(
      allocation,
      actorOf(principal),
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: allocationFingerprint(allocation) },
    );
    switch (outcome.kind) {
      case 'CREATED':
        return { allocation: outcome.allocation, replayed: false };
      case 'REPLAYED':
        return { allocation: outcome.allocation, replayed: true };
      case 'IDEMPOTENCY_CONFLICT':
        throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
      case 'ACQUISITION_NOT_FOUND':
        throw new AcquisitionNotFoundError(acquisitionId);
      case 'PARTY_NOT_FOUND':
        throw new PartyNotFoundError(outcome.partyId);
      case 'ACQUISITION_CANCELLED':
        throw new AcquisitionCancelledError(acquisitionId);
      case 'CURRENT_ALLOCATION_CHANGED':
        throw new CurrentAllocationChangedError(outcome.currentAllocationId);
      case 'REVIEW_STATE_NOT_ALLOWED':
        throw new ReviewStateNotAllowedError(outcome.supersededAllocationId);
      case 'MOVABLE_PART_ASSET':
        if (outcome.reason === 'NOT_FOUND') throw new DepreciationAssetNotFoundError(outcome.depreciationAssetId);
        throw new MovablePartAssetRefusedError(outcome.reason, outcome.position, outcome.depreciationAssetId);
    }
  };
}

export type ListLandBuildingAllocations = (input: {
  readonly principal: RealmPrincipal;
  readonly acquisitionId: string;
}) => Promise<{ readonly current: LandBuildingAllocation | null; readonly items: readonly LandBuildingAllocation[] }>;

export function listLandBuildingAllocations(deps: { readonly repository: LandBuildingAllocationRepository }): ListLandBuildingAllocations {
  return async ({ principal, acquisitionId }) => {
    const result = await deps.repository.list(acquisitionId, principal.mreRealmId);
    if (result === undefined) throw new AcquisitionNotFoundError(acquisitionId);
    return result;
  };
}

/**
 * §58T (VC-X-44): the allocation's plausibility flags, derived on read and never stored; each allocation by its own data
 * and the version of `DE_LAND_BUILDING_PLAUSIBILITY` on its own `effectiveDate` (default registry `TAX_RULES`).
 */
export function allocationFlagsOf(a: LandBuildingAllocation, registry: RuleRegistry = TAX_RULES): PlausibilityFlag[] {
  return plausibilityFlags({ ...a, comparison: a.comparison ?? null, deviationReason: a.deviationReason ?? null }, registry);
}

/**
 * §58T amendment of 2026-12-23 (VC-X-123, rule 2): the allocation regime of an Acquisition by its `contractDate`
 * (`DE_LAND_BUILDING_ALLOCATION_REGIME`), derived on read and never stored; also for a `CANCELLED` one.
 */
export function allocationRegimeOf(contractDate: BusinessDate, registry: RuleRegistry = TAX_RULES): AllocationRegime {
  return allocationRegimeOn(registry, contractDate);
}

/**
 * Rules 3 and 4: the two § 6f hints of one allocation, by its own data and its Acquisition's `contractDate`. Called only
 * by §27.3's allocation DTO (and so by `export.json`), never through `allocationFlagsOf`: that list also reaches §59A's
 * component, where an unknown code counts as open.
 */
export function allocationRegimeHintsOf(a: LandBuildingAllocation, registry: RuleRegistry = TAX_RULES): AllocationRegimeHint[] {
  return allocationRegimeHints({ ...a, comparison: a.comparison ?? null, deviationReason: a.deviationReason ?? null }, a.contractDate, registry);
}
