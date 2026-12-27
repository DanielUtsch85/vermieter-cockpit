import {
  NO_RULE_COST_CLASSIFICATION,
  buildingAcquisitionCost,
  buildingCostReasonDetails,
  confirmationStateOf,
  largestRemainder,
  ownershipStart,
} from '../acquisition/index.js';
import { ExactDecimal, RoundingMode, addDays, centsOf, moneyOfCents, type Money, type RuleVersion } from '../../shared/index.js';
import { ONE, ZERO, add, byText, cmp, div, frac, monthLabel, monthOf, ofShare, sub, yearOfDate, type Frac } from './exact.js';
import { itemComponentOf } from './item-component.js';
import { partOf, type ItemContext, type ItemWork, type PartRate } from './item-part.js';
import { heldOn } from './purchase-work.js';
import { buildingRuleOn, movableRuleOn } from './rate.js';
import { AFA_BUILDING_LINEAR, type BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import { AFA_MOVABLE_LINEAR, type MovableLinearParameters } from './rules/de-afa-movable-linear.js';
import type { Flag, PurchasePartComponent, ScheduleAcquisition } from './schedule-model.js';

/**
 * §59J (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22): the buyer's purchase part of a separate asset. A
 * `CONFIRMED` Acquisition whose current land/building allocation carries a movable part for the asset gives it one
 * component of its own, derived on every read and never stored as an item:
 *
 * - basis = (price + the costs in the basis) × `amount` / `totalAllocableAmount`, rounded half-up once: the building's
 *   formula (`buildingAcquisitionCost`) with the part's amount in the building's place, under the policy of the building
 *   rule of the start year (rule 3, decided question 3);
 * - owners: the Acquisition's buyers by acquired share (§28.1A: the increase over the day before, / `acquiredShare`),
 *   split by largest remainder, each while they hold the share (P8-D8, decided question 4);
 * - start: the month of the buyer's `economicTransferDate` (`purchasePart.start`); without one not computed
 *   (`TRANSFER_DATE_MISSING`, as §59A's purchase);
 * - rate: each month basis / `remainingUsefulLifeMonths` (`purchasePart.usefulLife`, decided question 2): the part takes
 *   `1/(L − m + 1)` of what is left from its first month to its last `L`, so every month is exactly `1/R` and the part
 *   ends in `L` to the cent; a year is the sum of its months, rounded once, cumulatively (§59B).
 *
 * It sits in the asset's schedule beside its items; a separate asset with a purchase part and no items is computable
 * (edge case 5).
 */

export interface PurchasePartScope {
  readonly acquisitionId: string;
  readonly allocationId: string;
  readonly allocationReviewState: string;
  readonly amount: Money;
  readonly totalAllocableAmount: Money;
  readonly purchasePrice: Money;
  readonly remainingUsefulLifeMonths: number;
  readonly remainingUsefulLifeBasis: string;
  /** The asset's own months from the part's first month through its last, `null` where the asset's end is unknown. */
  readonly assetRemainingMonths: number | null;
  /** The part's last month `L` (the first month + R − 1), `null` without a start. */
  readonly lastMonth: number | null;
  /** §60B (VC-X-119): the part's row on the allocation (`position` 1–10, migration 0086), so a version names it. */
  readonly positionOnAllocation: number;
  /**
   * §60B rule 2, decided question 2: the costs as the part's basis treated them (the building's formula), ids and totals
   * in cents, and the classifications that decided; inputs of the part as on a purchase.
   */
  readonly costs: {
    readonly countedCostIds: readonly string[];
    readonly countedCostsTotal: bigint;
    readonly excludedCostIds: readonly string[];
    readonly excludedCostsTotal: bigint;
    readonly costClassificationIds: readonly string[];
  };
  /** §60B rule 9: the building rule of the start year whose cost policy the basis took, `undefined` without one. */
  readonly buildingRule: RuleVersion<BuildingLinearParameters> | undefined;
}

/**
 * §59J's flags on a purchase part: open `PURCHASE_PART_ASSET_VOID`; informative `PURCHASE_PART_LIFE_EXCEEDS_ASSET`;
 * `PURCHASE_PART_TO_VERIFY` open, informative while confirmed (VC-X-147, `schedule-review.ts`).
 */
export const PURCHASE_PART_KIND_CODES = ['PURCHASE_PART_TO_VERIFY', 'PURCHASE_PART_LIFE_EXCEEDS_ASSET', 'PURCHASE_PART_ASSET_VOID'] as const;

/** `PURCHASE_PART:<acquisitionId>`: one component per Acquisition and asset (each asset at most once per allocation). */
export const purchasePartComponentId = (acquisitionId: string) => `PURCHASE_PART:${acquisitionId}`;

/** The part's rate: `1/(L − m + 1)` of what is left in each month up to `L`, i.e. exactly `1/R` a month; `12/R` a year. */
export function remainingLifeRate(ctx: ItemContext, months: number, lastMonth: number): PartRate {
  return {
    kind: 'USEFUL_LIFE',
    usefulLifeYears: null,
    annualOf: (y) => (movableRuleOn(ctx.registry, y) === undefined ? undefined : frac(12n, BigInt(months))),
    stepOf: (m, used) => (m > lastMonth ? ZERO : div(sub(ONE, used), frac(BigInt(lastMonth - m + 1), 1n))),
  };
}

/** `12/R` as a percentage, four places, half-even (as `reciprocalPercent`). */
export const remainingLifePercent = (months: number) =>
  ExactDecimal.of('1200')
    .dividedBy(ExactDecimal.of(String(months)), 4, RoundingMode.HALF_EVEN)
    .toFixed(4);

/** The purchase parts of the asset in `ctx`, in the order of their Acquisitions' ownership start, then id. */
export function purchasePartWorks(ctx: ItemContext, acquisitions: readonly ScheduleAcquisition[]): ItemWork[] {
  const { asset, registry } = ctx;
  const listed = acquisitions
    .filter((a) => a.status === 'CONFIRMED')
    .flatMap((a) => {
      const index = a.allocation?.movableParts?.findIndex((p) => p.depreciationAssetId === asset.id) ?? -1;
      const part = a.allocation?.movableParts?.[index];
      // The parts are read in their `position` order, 1 … n (land-building-allocation-repository.ts).
      return part === undefined || a.allocation === null ? [] : [{ a, allocation: a.allocation, part, position: index + 1, ownedFrom: ownershipStart(a) }];
    })
    .sort((x, y) => byText(x.ownedFrom, y.ownedFrom) || byText(x.a.id, y.a.id));
  const movableVersions = registry.versions(AFA_MOVABLE_LINEAR) as readonly RuleVersion<MovableLinearParameters>[];
  const buildingVersions = registry.versions(AFA_BUILDING_LINEAR) as readonly RuleVersion<BuildingLinearParameters>[];
  return listed.map(({ a, allocation, part, position, ownedFrom }) => {
    const componentId = purchasePartComponentId(a.id);
    const reasons: Flag[] = [];
    const flags: Flag[] = [];
    const start = a.economicTransferDate;
    const startYear = start === null ? yearOfDate(ownedFrom) : yearOfDate(start);
    const movable = movableRuleOn(registry, startYear) ?? movableVersions[movableVersions.length - 1];
    const buildingRule = buildingRuleOn(registry, startYear) ?? buildingVersions[buildingVersions.length - 1];
    const building = buildingRule?.parameters;
    const startMonth = start === null ? null : monthOf(start) + ((movable?.parameters.firstYear.startMonthCounts ?? true) ? 0 : 1);
    if (start === null) reasons.push({ code: 'TRANSFER_DATE_MISSING', details: { acquisitionId: a.id, contractDate: a.contractDate } });
    const supportedFrom = movableVersions[0]?.effectiveFrom ?? null;
    if (start !== null && (supportedFrom === null || start < supportedFrom || movable?.parameters.purchasePart === undefined)) {
      reasons.push({ code: 'NO_APPLICABLE_RULE', details: { firstMonth: startMonth === null ? null : monthLabel(startMonth), supportedFrom } });
    }
    // Rule 3: the building's formula with the part's amount in the building's place (the costs shared in proportion);
    // §59J amendment (VC-X-147, rule 2): only the shared costs, `(P + S) × Kᵢ / T`.
    const cost = buildingAcquisitionCost(
      { acquisition: a, costs: a.costs, allocation: { ...allocation, buildingAmount: part.amount }, target: 'MOVABLE_PART' },
      {
        excludedCostCategories: building?.basis.excludedCostCategories ?? [],
        confirmedAllocationReviewStates: building?.basis.allocationReviewStates ?? [],
        costClassification: building?.basis.costClassification ?? NO_RULE_COST_CLASSIFICATION,
      },
    );
    if (cost.reason !== null) reasons.push({ code: cost.reason, details: buildingCostReasonDetails(cost) });

    // The buyers by acquired share (§28.1A), the Ownership of the purchase row each (the earliest carrying the id).
    const byParty = new Map<string, (typeof ctx.ownerships)[number]>();
    for (const o of ctx.ownerships.filter((x) => x.acquisitionId === a.id).sort((x, y) => byText(x.validFrom, y.validFrom) || byText(x.id, y.id))) {
      if (!byParty.has(o.partyId)) byParty.set(o.partyId, o);
    }
    const acquiredShare = ofShare(a.acquiredShare);
    const buyers = [...byParty.values()]
      .sort((x, y) => byText(x.partyId, y.partyId))
      .map((o) => {
        const rows = ctx.ownerships.filter((r) => r.partyId === o.partyId);
        const acquired: Frac = sub(heldOn(rows, ownedFrom), heldOn(rows, addDays(ownedFrom, -1)));
        return { o, weight: cmp(acquiredShare, ZERO) === 0 ? ZERO : div(acquired, acquiredShare) };
      });
    const weightsValid =
      buyers.length > 0 &&
      buyers.every((b) => cmp(b.weight, ZERO) > 0) &&
      cmp(
        buyers.reduce((s, b) => add(s, b.weight), ZERO),
        ONE,
      ) === 0;
    if (!weightsValid) reasons.push({ code: 'PURCHASE_PART_OWNERS_UNKNOWN', details: { acquisitionId: a.id } });
    const basisCents = cost.basisAmount === null ? 0n : centsOf(cost.basisAmount);
    const split = weightsValid
      ? largestRemainder(
          basisCents,
          buyers.map((b) => ({ key: b.o.partyId, weight: { numerator: b.weight.n, denominator: b.weight.d } })),
        )
      : new Map<string, bigint>();

    const months = part.remainingUsefulLifeMonths;
    const lastMonth = startMonth === null ? null : startMonth + months - 1;
    // The asset's own end (its items' `L`, §59H): shown beside the statement, never in its place (rule 4).
    const assetStart = asset.acquiredOn === null ? null : monthOf(asset.acquiredOn) + ((movable?.parameters.firstYear.startMonthCounts ?? true) ? 0 : 1);
    const assetLast = assetStart === null || asset.usefulLifeYears === null ? null : assetStart + 12 * asset.usefulLifeYears - 1;
    const assetRemainingMonths = assetLast === null || startMonth === null ? null : Math.max(0, assetLast - startMonth + 1);

    const parts = buyers.map(({ o }) => {
      const p = partOf(ctx, {
        date: ownedFrom,
        separate: true,
        startMonth: startMonth ?? monthOf(ownedFrom),
        notBeforeOwnerStart: true,
        disposal: movable?.parameters.end.disposal,
        part: {
          participant: o.partyId,
          ownershipIds: [o.id],
          share: { numerator: BigInt(o.share.numerator), denominator: BigInt(o.share.denominator) },
          amount: moneyOfCents(split.get(o.partyId) ?? 0n),
          basisCents: split.get(o.partyId) ?? 0n,
        },
      });
      // A pool of its own: the part never shares a series with the asset's items (§59B: a separate asset is never pooled).
      return { ...p, rate: lastMonth === null ? null : remainingLifeRate(ctx, months, lastMonth), poolKey: `${o.partyId}|${componentId}` };
    });

    // Rule 6, as amended on 2026-12-27 (VC-X-147, rule 4): informative on every year while an ACTIVE confirmation of this
    // Acquisition matches the current inputs (`confirmation: CONFIRMED`); open otherwise, `CHANGED` where one no longer does.
    const confirmed =
      a.purchasePartConfirmation === undefined
        ? { kind: 'NONE' as const }
        : confirmationStateOf(a.purchasePartConfirmation.currentFingerprint, a.purchasePartConfirmation.active);
    flags.push({
      code: 'PURCHASE_PART_TO_VERIFY',
      details: {
        acquisitionId: a.id,
        remainingUsefulLifeMonths: months,
        ...(confirmed.kind === 'CONFIRMED' ? { confirmation: 'CONFIRMED', confirmationId: confirmed.confirmationId } : {}),
        ...(confirmed.kind === 'CHANGED' ? { confirmation: 'CHANGED' } : {}),
      },
    });
    // Rule 4: a statement longer than the asset's own remaining months (months compared with months), informative.
    if (assetRemainingMonths !== null && assetLast !== null && months > assetRemainingMonths) {
      flags.push({
        code: 'PURCHASE_PART_LIFE_EXCEEDS_ASSET',
        details: { acquisitionId: a.id, remainingUsefulLifeMonths: months, assetRemainingMonths, assetLastMonth: monthLabel(assetLast) },
      });
    }
    // Edge case 2: the asset voided later keeps the part as history; the building keeps its reduction. Open.
    if (asset.status === 'VOID') flags.push({ code: 'PURCHASE_PART_ASSET_VOID', details: { acquisitionId: a.id, assetId: asset.id } });

    const scope: PurchasePartScope = {
      acquisitionId: a.id,
      allocationId: allocation.id,
      allocationReviewState: allocation.reviewState,
      amount: part.amount,
      totalAllocableAmount: allocation.totalAllocableAmount,
      purchasePrice: a.purchasePrice,
      remainingUsefulLifeMonths: months,
      remainingUsefulLifeBasis: part.remainingUsefulLifeBasis,
      assetRemainingMonths,
      lastMonth,
      positionOnAllocation: position,
      costs: costInputs(cost.costs),
      buildingRule,
    };
    const work: ItemWork = {
      item: null,
      ref: { sourceType: 'TRANSACTION_SPLIT', sourceId: a.id, sourcePosition: null },
      componentId,
      separate: true,
      startDate: start,
      startDateSource: 'ECONOMIC_TRANSFER_DATE',
      startMonth,
      method: 'MONTH_OF_ACQUISITION',
      reasons,
      flags,
      parts,
      selected: 'PER_ITEM_SERIES',
      parameters: { disposalVerified: movable?.parameters.end.disposal.verified ?? false, rateVerified: () => true },
      computable: ctx.assetReasons.length === 0 && reasons.length === 0,
      addition: null,
      yearShares: null,
      amountUsed: null,
      purchasePart: { ...scope, basis: cost.basisAmount },
    };
    return work;
  });
}

/** §60B rule 2: the costs as a basis treated them, as on a purchase (`version-inputs.ts`): ids sorted, totals in cents. */
function costInputs(treated: ReturnType<typeof buildingAcquisitionCost>['costs']): PurchasePartScope['costs'] {
  // §59J amendment (VC-X-147): a property-only cost is in no part's basis; its classification still names it below.
  const counted = treated.filter((c) => c.inBasis.isPositive() && c.movablePartShare === 'SHARED');
  const excluded = treated.filter((c) => c.excluded.isPositive());
  const sum = (amounts: readonly Money[]) => amounts.reduce((s, m) => s + centsOf(m), 0n);
  return {
    countedCostIds: counted.map((c) => c.costId).sort(byText),
    countedCostsTotal: sum(counted.map((c) => c.inBasis)),
    excludedCostIds: excluded.map((c) => c.costId).sort(byText),
    excludedCostsTotal: sum(excluded.map((c) => c.excluded)),
    costClassificationIds: treated
      .filter((c) => !c.unclassified && c.classificationId !== null)
      .map((c) => c.classificationId as string)
      .sort(byText),
  };
}

/** The component of a purchase part (§59J rule 3): an item's years, owners and end, with the part's own basis and rate. */
export function purchasePartComponentOf(
  w: ItemWork,
  ctx: ItemContext,
  range: { readonly from: number; readonly to: number },
  ownerPartyId: string | null,
): PurchasePartComponent {
  const scope = w.purchasePart as NonNullable<ItemWork['purchasePart']>;
  const {
    kind: _kind,
    source: _source,
    basis: _basis,
    yearParts: _yearParts,
    rate: _rate,
    notOwned: _notOwned,
    ...rest
  } = itemComponentOf(w, ctx, range, ownerPartyId);
  const months = scope.remainingUsefulLifeMonths;
  return {
    ...rest,
    kind: 'PURCHASE_PART',
    acquisitionId: scope.acquisitionId,
    allocationId: scope.allocationId,
    basis: { amount: scope.basis, allocatedAmount: scope.amount, amountUsed: 'SHARE_OF_PRICE_AND_COSTS_IN_BASIS' },
    rate: {
      kind: 'REMAINING_USEFUL_LIFE',
      ratePercent: remainingLifePercent(months),
      rate: `12/${months}`,
      usefulLifeYears: null,
      legalBasis: '§ 7 Abs. 1 EStG',
    },
    remainingUsefulLife: {
      months,
      display: { years: Math.floor(months / 12), months: months % 12 },
      basis: scope.remainingUsefulLifeBasis,
      assetRemainingMonths: scope.assetRemainingMonths,
    },
    notOwned: null,
  };
}
