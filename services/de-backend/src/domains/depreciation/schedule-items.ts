import { ownershipStart } from '../acquisition/index.js';
import { centsOf, moneyOfCents, type BusinessDate, type RuleVersion } from '../../shared/index.js';
import { NOT_OWNED_PART, componentIdOf, type CapitalizedItem, type ItemRef, type ItemRole } from './capitalized-item.js';
import { ZERO, add, byText, monthLabel, monthOf, yearOfDate, type Frac } from './exact.js';
import { buildingRuleOn, isRateVerified, movableRuleOn } from './rate.js';
import { AFA_BUILDING_LINEAR, type BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import { AFA_MOVABLE_LINEAR, type MovableLinearParameters } from './rules/de-afa-movable-linear.js';
import type { Flag, ItemComponent } from './schedule-model.js';
import { additionRate, partOf, roundCents, type AdditionScope, type ItemContext, type ItemPart, type ItemWork } from './item-part.js';
import { walkPools } from './item-pools.js';
import { laterItemClassificationStateOf, type LaterItemClassificationState } from './later-item-classification.js';
import { itemPartsOn } from './item-shares.js';
import { splitBasis, yearPlanOf, type YearShare } from './year-parts.js';

/**
 * The capitalised items of the schedule (api-design.md §59B, backlog VC-8-03; P8-D2 (2), P8-D6, P8-D7, P8-D8, B11):
 * one component per item, its parts §58C's per-item parts (the owners on the item's date, `NOT_OWNED` for the rest),
 * each part depreciated month by month in exact fractions and rounded once per year, cumulatively, half-up. On the
 * building an item starts by `subsequentCostStart`, runs at its owner's purchase rate and ends with the owner's
 * **pool** (one basis per ownership tenure, `POOLED_BASIS`) or its own series (`PER_ITEM_SERIES`); both are computed,
 * and the years in which they differ are open. A separate asset's items start in the month of `acquiredOn` and run at
 * `1/usefulLifeYears`. Nothing is stored; a figure that cannot be derived is `null` with a reason, never 0.00.
 */

// The items' parts (issue #191): the response types (`schedule-model.ts`), an owner's part of an item and its tenure
// (`item-part.ts`), the pools and the end (`item-pools.ts`) and the item's component (`item-component.ts`). Every name
// stays importable from here.
export type { ItemComponent, ItemComponentRate, ItemOwner, ItemSourceView } from './schedule-model.js';
export { tenureOf } from './item-part.js';
export type { ItemContext, ItemWork } from './item-part.js';
export { itemComponentOf, itemParticipants, itemYears } from './item-component.js';

// ---------------------------------------------------------------------------------------------------------------------
// The derivation

/**
 * The item components of a schedule (§59B): for the building, `items` are the capitalised items not linked to an
 * `ACTIVE` separate asset; for a separate asset, its linked items (`null` for a link whose source the read did not
 * find). The order is the start month, then `componentId`.
 */
export function deriveItemWorks(
  ctx: ItemContext,
  items: readonly { readonly ref: ItemRef & { readonly role?: ItemRole }; readonly item: CapitalizedItem | null }[],
): ItemWork[] {
  const { asset, registry } = ctx;
  const separate = asset.assetType === 'SEPARATE_ASSET';
  const buildingVersions = registry.versions(AFA_BUILDING_LINEAR) as readonly RuleVersion<BuildingLinearParameters>[];
  const movableVersions = registry.versions(AFA_MOVABLE_LINEAR) as readonly RuleVersion<MovableLinearParameters>[];
  const works: ItemWork[] = [];
  for (const { ref, item } of items) {
    const componentId = componentIdOf(ref);
    const reasons: Flag[] = [];
    const flags: Flag[] = [];
    if (item === null) {
      reasons.push({ code: 'LINKED_ITEM_NOT_CAPITALIZED', details: { counts: false, treatment: null, anschaffungsnaheAcquisitionId: null } });
      works.push(emptyWork(ref, componentId, separate, reasons));
      continue;
    }
    const date = item.date;
    // The parameters: of the version of the item's (resp. the acquisition's) first year, else the latest (§59A item 5).
    let startMonth: number | null;
    let method: ItemComponent['start']['method'];
    let reviewStates: readonly string[];
    let disposal: BuildingLinearParameters['end']['disposal'] | undefined;
    let selected: ItemWork['selected'] = 'PER_ITEM_SERIES';
    let notBeforeOwnerStart = true;
    let startDate: BusinessDate | null = date;
    let startDateSource: ItemWork['startDateSource'] = 'ITEM_DATE';
    let addition: AdditionScope | null = null;
    // §59F amendment (VC-X-110): the years of origin of work across a year end, `null` for every other item.
    let yearShares: readonly YearShare[] | null = null;
    if (separate) {
      const acquiredOn = asset.acquiredOn as BusinessDate;
      startDate = acquiredOn;
      startDateSource = 'ACQUIRED_ON';
      const rule = movableRuleOn(registry, yearOfDate(acquiredOn)) ?? movableVersions[movableVersions.length - 1];
      startMonth = monthOf(acquiredOn) + ((rule?.parameters.firstYear.startMonthCounts ?? true) ? 0 : 1);
      method = 'MONTH_OF_ACQUISITION';
      reviewStates = rule?.parameters.basis.itemReviewStates ?? [];
      disposal = rule?.parameters.end.disposal;
      const supportedFrom = movableVersions[0]?.effectiveFrom ?? null;
      if (supportedFrom === null || acquiredOn < supportedFrom) reasons.push({ code: 'NO_APPLICABLE_RULE', details: { acquiredOn, supportedFrom } });
      // §59H (VC-X-101): an addition in scope runs from January of its year `Y` to the asset's unchanged last month; it
      // replaces LATER_ITEM_TO_VERIFY. Judged on every read (rule 1): a later change of acquiredOn or of the item moves it.
      const scope = ref.role === 'ADDITION' ? additionScopeOf(item, acquiredOn, startMonth, ctx.asset.usefulLifeYears) : undefined;
      if (scope !== undefined && scope.remainingMonths > 0) {
        addition = scope;
        startMonth = scope.year * 12;
        method = 'START_OF_YEAR';
        startDate = item.performance?.until ?? date;
        startDateSource = item.performance === undefined || item.performance === null ? 'ITEM_DATE' : 'PERFORMANCE_UNTIL';
        if (startDateSource === 'ITEM_DATE') flags.push({ code: 'ADDITION_PERFORMANCE_DATE_MISSING', details: { itemId: componentId, date } });
      } else if (scope !== undefined) {
        // Rule 3, S-C4: after exhaustion the addition is computed as before and stays open; whether it starts a new asset
        // is the advisor's question.
        flags.push({ code: 'LATER_ITEM_TO_VERIFY', details: { date, acquiredOn } });
        flags.push({ code: 'ADDITION_AFTER_EXHAUSTION', details: { year: scope.year, lastMonth: monthLabel(scope.lastMonth) } });
      } else if (yearOfDate(date) > yearOfDate(acquiredOn)) {
        // §59H amendment of 2027-01-01 (VC-X-158, rule 3; Entscheidung des Projektinhabers, 2026-12-28, point 7): only
        // here, an item computed as acquisition cost from acquiredOn, does the user's documented classification end the
        // flag; after exhaustion and with `R` not computable it stays (rule 4). No figure moves (rule 5).
        flags.push(laterItemFlag(laterItemClassificationStateOf(ctx.laterItemClassifications ?? [], ref), date, acquiredOn));
      }
    } else {
      // §59F (VC-X-38): the start is the completion of the work (`performance.until`), never the booking date; interest
      // (`exemptTaxCategories`) keeps its booking date. Without a performance the item is not computed in any year (the
      // owner's decisions of 2026-11-02, §59F open questions 9 and 10). VC-X-110 (E1): work across a year end runs per
      // year of origin from the evidenced state at each 31 December, and is not computed without it (rule items 1–5);
      // a partially treated item arrives normalised to its capitalised part (item 13, open question 8, decided 2026-12-20),
      // a split at the transfer date to its stretch from `S` (VC-X-163, decided 2027-01-01).
      const latest = buildingVersions[buildingVersions.length - 1];
      const start0 = (buildingRuleOn(registry, yearOfDate(item.performance?.until ?? date)) ?? latest)?.parameters.subsequentCostStart;
      const exempt = start0 === undefined || start0.exemptTaxCategories.includes(item.taxCategory);
      const performance = item.performance ?? null;
      if (!exempt && start0.performanceRequired && performance === null) {
        reasons.push({ code: 'PERFORMANCE_DATE_MISSING', details: { date, dateSource: item.dateSource, classificationId: item.classificationId } });
        startDate = null;
      } else if (!exempt && performance !== null && yearOfDate(performance.from) !== yearOfDate(performance.until)) {
        const plan = yearPlanOf(performance, item.performanceProgress, start0.spansYearEnd);
        if (plan.kind === 'PARTS') {
          yearShares = plan.years;
          startDate = (plan.years[0] as YearShare).through;
          startDateSource = 'PERFORMANCE_YEAR_END_PROGRESS';
        } else {
          const base = { from: performance.from, until: performance.until, classificationId: item.classificationId };
          const details = plan.kind === 'MISSING' ? { ...base, missingYearEnds: plan.missingYearEnds, estimatedYearEnds: plan.estimatedYearEnds } : base;
          reasons.push({ code: 'PERFORMANCE_SPANS_YEAR_END', details });
          startDate = null;
        }
      } else if (!exempt && performance !== null) {
        startDate = performance.until;
        startDateSource = 'PERFORMANCE_UNTIL';
      }
      const year = yearOfDate(startDate ?? date);
      const rule = buildingRuleOn(registry, year) ?? latest;
      const start = rule?.parameters.subsequentCostStart;
      method = start?.method ?? 'START_OF_YEAR';
      notBeforeOwnerStart = start?.notBeforeOwnerStart.value ?? true;
      startMonth = startDate === null ? null : method === 'START_OF_YEAR' ? year * 12 : monthOf(startDate);
      reviewStates = rule?.parameters.basis.capitalizedItemReviewStates ?? [];
      disposal = rule?.parameters.end.disposal;
      selected = rule?.parameters.subsequentCostEnd.method ?? 'POOLED_BASIS';
      // §59A as decided 2026-10-31: no version before 2006, so an item starting before it is not computed in any year.
      const supportedFrom = buildingVersions[0]?.effectiveFrom ?? null;
      if (startMonth !== null && (supportedFrom === null || startMonth < monthOf(supportedFrom))) {
        reasons.push({ code: 'NO_APPLICABLE_RULE', details: { firstMonth: monthLabel(startMonth), supportedFrom } });
      }
      if (item.anschaffungsnaheAcquisitionId !== null)
        flags.push({ code: 'ANSCHAFFUNGSNAHE_CAPITALIZED', details: { acquisitionId: item.anschaffungsnaheAcquisitionId } });
    }
    const capitalized = item.counts && item.treatment === 'CAPITALIZED' && (!separate || item.anschaffungsnaheAcquisitionId === null);
    // Only a confirmed classification feeds a figure; the states are the rule's parameter, never a constant (§59B).
    if (capitalized && !reviewStates.includes(item.reviewState)) {
      reasons.push({ code: 'ITEM_CLASSIFICATION_NEEDS_REVIEW', details: { reviewState: item.reviewState, classificationId: item.classificationId } });
    }
    if (!capitalized) {
      reasons.push({
        code: 'LINKED_ITEM_NOT_CAPITALIZED',
        details: { counts: item.counts, treatment: item.treatment, anschaffungsnaheAcquisitionId: item.anschaffungsnaheAcquisitionId },
      });
    }
    // The order of §59B's table: ITEM_CLASSIFICATION_NEEDS_REVIEW, LINKED_ITEM_NOT_CAPITALIZED, then NO_APPLICABLE_RULE.
    reasons.sort((a, b) => order(a.code) - order(b.code));
    // §59F: the tax year against the start's year (the performance's on the building; else the item's date, as before);
    // open in every case (VC-X-38 as implemented: the level is per code, never informative by its details).
    const startYear = PERFORMANCE_SOURCES.includes(startDateSource) && startDate !== null ? yearOfDate(startDate) : yearOfDate(date);
    if (startDate !== null && item.taxYear !== startYear) {
      flags.push({ code: 'CAPITALIZED_YEAR_DIFFERS', details: { date, taxYear: item.taxYear, startDate, dateSource: startDateSource } });
    }
    for (const f of item.flags) if (CARRIED_FLAGS.includes(f.code)) flags.push({ code: f.code, details: f.details });
    if (item.lineAmount.isNegative()) flags.push({ code: 'CAPITALIZED_REFUND', details: {} });

    // Without a start the parts still name the owners (on the share date); their months are never read (not computable).
    const partStart = startMonth ?? yearOfDate(date) * 12;
    // §59H rule 2a: an addition in scope belongs to the owners on its decisive date, not on the share date of the item
    // (an owner who left before it has no part of `Z`; one who joined before it has). Shared out by §58C's
    // participants and rounding (`item-shares.ts`), so the parts still sum to the item's amount.
    const shareDate = addition === null ? date : (startDate ?? date);
    const shareParts = shareDate === date ? item.parts : itemPartsOn(ctx.ownerships, item, shareDate);
    // §59F amendment (VC-X-110, items 3 and 4): one part per owner and year of origin, each from January of its year
    // (never before the owner's start, E2), a 0.00 part dropped; every other item one part per owner, as before.
    const yearParts = yearShares;
    const parts: ItemPart[] = (
      yearParts === null
        ? shareParts.map((part) => ({ part, year: null as number | null, basisCents: centsOf(part.amount), month: partStart }))
        : shareParts.flatMap((part) => {
            const amounts = splitBasis(centsOf(part.amount), yearParts);
            return yearParts.flatMap((y, k) => {
              const basisCents = amounts[k] as bigint;
              return basisCents === 0n ? [] : [{ part, year: y.year, basisCents, month: y.year * 12 }];
            });
          })
    ).map(({ part, year: partYear, basisCents, month }) => {
      if (partYear !== null) {
        const p = partOf(ctx, { date: shareDate, separate, startMonth: month, notBeforeOwnerStart, disposal, part: { ...part, basisCents } });
        return { ...p, year: partYear };
      }
      const p = partOf(ctx, { date: shareDate, separate, startMonth: month, notBeforeOwnerStart, disposal, part: { ...part, basisCents } });
      if (addition === null || p.participant === NOT_OWNED_PART)
        return addition === null ? p : { ...p, rate: additionRate(ctx.registry, ctx.asset, addition.lastMonth) };
      // §59H rule 2a (Entscheidung des Projektinhabers, 2026-12-19): an owner whose tenure begins after 1 January of `Y`
      // runs from that month (`partOf` never starts before the tenure), with the open flag on that part only.
      const late = p.tenureFrom !== null && p.tenureFrom > `${addition.year}-01-01`;
      // §59J rule 5: the owner's purchase (its tenure from the addition's year) carries a purchase part of this asset.
      const partAcquisition = late ? purchasePartOfOwner(ctx, p.participant, addition.year) : undefined;
      return {
        ...p,
        rate: additionRate(ctx.registry, ctx.asset, addition.lastMonth),
        ...(late
          ? {
              ownerStartToVerify: {
                code: 'ADDITION_OWNER_START_TO_VERIFY',
                details: {
                  year: addition.year,
                  ownerStart: p.tenureFrom,
                  ownerPartyId: p.participant,
                  ...(partAcquisition === undefined ? {} : { purchasePartAcquisitionId: partAcquisition }),
                },
              },
            }
          : {}),
      };
    });
    // §59F amendment (VC-X-110, items 8 and 9): `notBeforeOwnerStart` is confirmed (E2); SUBSEQUENT_COST_OWNER_START_TO_VERIFY
    // is withdrawn, so a part whose start the owner's tenure moves carries no flag.
    const notOwned = parts.find((p) => p.participant === NOT_OWNED_PART);
    if (notOwned !== undefined && notOwned.basisCents !== 0n) {
      flags.push({
        code: 'CAPITALIZED_ITEM_NOT_OWNED',
        details: { notOwnedBasis: moneyOfCents(notOwned.basisCents, item.lineAmount.currency).toJSON(), date: shareDate },
      });
    }
    // §59G Part 1 (VC-X-41): SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY is withdrawn; a later cost in a shorter-life pool is
    // not computed (`SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`, `REMAINING_USEFUL_LIFE_ENDED`; `item-part.ts`).
    const work: ItemWork = {
      item,
      ref,
      componentId,
      separate,
      startDate,
      startDateSource,
      startMonth,
      method,
      reasons,
      flags,
      parts,
      selected,
      parameters: {
        disposalVerified: disposal?.verified ?? false,
        rateVerified: (y: number, shorter: boolean) => {
          const rule = separate ? undefined : buildingRuleOn(registry, y);
          return rule === undefined || isRateVerified(rule.parameters, shorter);
        },
      },
      computable: ctx.assetReasons.length === 0 && reasons.length === 0,
      addition,
      yearShares,
      amountUsed: yearShares === null ? null : (item.performanceProgress?.amountUsed ?? null),
    };
    works.push(work);
  }

  // §59H rule 3: an owner whose residual value `R` is not computable before `Y` is not computed from `Y` on, and the
  // addition stays open.
  for (const w of works) {
    if (w.addition === null) continue;
    const year = w.addition.year;
    const before = works.filter((o) => o !== w && o.startMonth !== null && o.startMonth < year * 12);
    let open = false;
    for (const p of w.parts) {
      const blocked = before.some(
        (o) =>
          (!o.computable && o.parts.length === 0) ||
          o.parts.some(
            (q) =>
              q.participant === p.participant &&
              (!o.computable ||
                q.partReasons.length > 0 ||
                (q.missingFrom !== null && q.missingFrom.year < year) ||
                (q.stopFrom !== null && q.stopFrom.year < year)),
          ),
      );
      if (!blocked) continue;
      p.stopFrom = { year, reason: { code: 'ADDITION_RESIDUAL_NOT_CALCULABLE', details: { year, ownerPartyId: p.participant } } };
      open = true;
    }
    if (open && w.item !== null) w.flags.push({ code: 'LATER_ITEM_TO_VERIFY', details: { date: w.item.date, acquiredOn: ctx.asset.acquiredOn } });
  }

  // The months: every pool of the building (one per tenure, heirs' and NOT_OWNED's of their own), both readings.
  walkPools(ctx, works);

  // §59H rule 5: the informative flag of an addition in scope, unless rule 3 left it open, with `R` (the other items'
  // residual value on 1 January of `Y`, `null` where not computable), `Z` and `M`.
  for (const w of works) {
    if (w.addition === null || w.item === null || w.flags.some((f) => f.code === 'LATER_ITEM_TO_VERIFY')) continue;
    const { year, remainingMonths } = w.addition;
    const legalBasis = movableRuleOn(registry, year)?.parameters.basis.laterItems.addition.legalBasis ?? null;
    w.flags.push({
      code: 'LATER_ADDITION_RESIDUAL_METHOD',
      details: {
        year,
        residual: residualOn(works, w, year),
        addition: w.item.lineAmount.toJSON(),
        remainingMonths,
        legalBasis,
      },
    });
  }

  // §59F (VC-X-38): SUBSEQUENT_COST_START_TO_VERIFY is withdrawn; VC-X-110: SUBSEQUENT_COST_OWNER_START_TO_VERIFY too (E2).

  // REFUND_EXCEEDS_CAPITALIZED: an owner's item bases up to a refund's date sum to less than zero (§59B "A refund").
  for (const w of works) {
    if (w.item === null || !w.item.lineAmount.isNegative()) continue;
    for (const part of w.parts) {
      const sum = works
        .filter((o) => o.item !== null && o.item.date <= (w.item as CapitalizedItem).date)
        .flatMap((o) => o.parts.filter((p) => p.participant === part.participant))
        .reduce((s, p) => s + p.basisCents, 0n);
      if (sum < 0n) {
        w.flags.push({
          code: 'REFUND_EXCEEDS_CAPITALIZED',
          details: { ownerPartyId: part.participant, basisSum: moneyOfCents(sum, w.item.lineAmount.currency).toJSON(), refundComponentId: w.componentId },
        });
      }
    }
  }
  return works.sort((a, b) => (a.startMonth ?? 0) - (b.startMonth ?? 0) || byText(a.componentId, b.componentId));
}

/**
 * §59H rule 1 (VC-X-101): the year `Y` of a link marked `ADDITION`, on its decisive date (`performance.until`, else the
 * item's date), when `Y` lies after `acquiredOn`'s year; `undefined` otherwise (the item is acquisition cost, as any item
 * of that year). Only a counting, capitalised, positive item is an addition; a refund runs as its own series (§59B).
 */
function additionScopeOf(item: CapitalizedItem, acquiredOn: BusinessDate, startMonth: number, usefulLifeYears: number | null): AdditionScope | undefined {
  if (!item.counts || item.treatment !== 'CAPITALIZED' || item.lineAmount.isNegative() || usefulLifeYears === null) return undefined;
  const year = yearOfDate(item.performance?.until ?? item.date);
  if (year <= yearOfDate(acquiredOn)) return undefined;
  const lastMonth = startMonth + 12 * usefulLifeYears - 1;
  return { year, lastMonth, remainingMonths: lastMonth - year * 12 + 1 };
}

/** §59H: `R`, the residual value on 1 January of `year` of the asset's items computed before it, all owners; `null` if one is not. */
function residualOn(works: readonly ItemWork[], addition: ItemWork, year: number) {
  let total: Frac = ZERO;
  let basis = 0n;
  for (const o of works) {
    if (o === addition || o.startMonth === null || o.startMonth >= year * 12 || o.item === null) continue;
    if (!o.computable || o.parts.some((p) => p.partReasons.length > 0 || (p.stopFrom !== null && p.stopFrom.year < year))) return null;
    for (const p of o.parts) {
      basis += p.basisCents;
      for (const [m, amount] of p.perItem.monthly) if (m < year * 12) total = add(total, amount);
    }
  }
  return moneyOfCents(basis - roundCents(total), addition.item?.lineAmount.currency ?? 'EUR').toJSON();
}

/**
 * §59J rule 5: the id of the owner's `CONFIRMED` Acquisition whose ownership starts in `year` and whose current allocation
 * carries a movable part of this asset; `undefined` without one.
 */
function purchasePartOfOwner(ctx: ItemContext, partyId: string, year: number): string | undefined {
  return ctx.acquisitions.find(
    (a) =>
      a.status === 'CONFIRMED' &&
      yearOfDate(ownershipStart(a)) === year &&
      (a.allocation?.movableParts ?? []).some((m) => m.depreciationAssetId === ctx.asset.id) &&
      ctx.ownerships.some((o) => o.acquisitionId === a.id && o.partyId === partyId),
  )?.id;
}

/**
 * §59H amendment of 2027-01-01 (VC-X-158, rule 3): a matching `ACTIVE` record gives the informative
 * `LATER_ITEM_CLASSIFIED`; records of which none matches keep `LATER_ITEM_TO_VERIFY` open with `CHANGED` and the newest
 * record; without one the flag is exactly as before.
 */
function laterItemFlag(state: LaterItemClassificationState, date: BusinessDate, acquiredOn: BusinessDate): Flag {
  if (state.kind === 'CLASSIFIED') {
    return { code: 'LATER_ITEM_CLASSIFIED', details: { date, acquiredOn, laterItemClassificationId: state.laterItemClassificationId } };
  }
  if (state.kind === 'CHANGED') {
    return {
      code: 'LATER_ITEM_TO_VERIFY',
      details: { date, acquiredOn, classification: 'CHANGED', laterItemClassificationId: state.laterItemClassificationId },
    };
  }
  return { code: 'LATER_ITEM_TO_VERIFY', details: { date, acquiredOn } };
}

/** The order of the item reasons in §59B's table. */
const REASON_ORDER = [
  'ITEM_CLASSIFICATION_NEEDS_REVIEW',
  'LINKED_ITEM_NOT_CAPITALIZED',
  'PERFORMANCE_DATE_MISSING',
  'PERFORMANCE_SPANS_YEAR_END',
  'USEFUL_LIFE_NOT_CONFIRMED',
  'NO_APPLICABLE_RULE',
];
const order = (code: string) => (REASON_ORDER.includes(code) ? REASON_ORDER.indexOf(code) : REASON_ORDER.length);

/** The start date sources taken from the performance (§59F): the completion, or the first point at 31 December (VC-X-110). */
const PERFORMANCE_SOURCES: readonly ItemWork['startDateSource'][] = ['PERFORMANCE_UNTIL', 'PERFORMANCE_YEAR_END_PROGRESS'];

/** The item's own flags carried onto its component (§59B "The date", §58C). */
const CARRIED_FLAGS = ['WITHDRAWAL_DATE_ASSUMED', 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE'];

function emptyWork(ref: ItemRef, componentId: string, separate: boolean, reasons: Flag[]): ItemWork {
  return {
    item: null,
    ref,
    componentId,
    separate,
    startDate: null,
    startDateSource: separate ? 'ACQUIRED_ON' : 'ITEM_DATE',
    startMonth: null,
    method: separate ? 'MONTH_OF_ACQUISITION' : 'START_OF_YEAR',
    reasons,
    flags: [],
    parts: [],
    selected: 'PER_ITEM_SERIES',
    parameters: { disposalVerified: false, rateVerified: () => true },
    computable: false,
    addition: null,
    yearShares: null,
    amountUsed: null,
  };
}
