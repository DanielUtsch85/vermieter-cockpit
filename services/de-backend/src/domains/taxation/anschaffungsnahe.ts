import {
  addDays,
  addMonths,
  centsOf,
  decimalOf,
  divideHalfEven,
  divideHalfUp,
  moneyOfCents,
  type BusinessDate,
  type RuleRegistry,
  type RuleVersion,
} from '../../shared/index.js';
import { NO_RULE_COST_CLASSIFICATION, buildingAcquisitionCost, type BasisCost } from '../acquisition/index.js';
import { NO_HAUSGELD, mergeCostLines, readHausgeld, readRangeOf, type HausgeldInput } from './anschaffungsnahe-hausgeld.js';
import { costLineSuggested, hausgeldAboveLines } from './anschaffungsnahe-hausgeld-above.js';
import { withPreWarning } from './anschaffungsnahe-pre-warning.js';
import { partInWindow, performedOutside } from './performance.js';
import { ANSCHAFFUNGSNAHE, type AnschaffungsnaheParameters } from './rules/de-anschaffungsnahe.js';

/**
 * The anschaffungsnahe check per Acquisition (api-design.md §58B, P7-D6, § 6 Abs. 1 Nr. 1a EStG, checklist A2): the
 * Erhaltungsaufwand of the 3 years after the transfer, net where known, against 15 % of the building's acquisition
 * cost. Derived on read, never stored; it suggests `CAPITALIZED` and never changes a classification or the
 * Acquisition. Exact in cents: the one rounding is the building's acquisition cost; the comparison is on fractions.
 * §59F (VC-X-38): it measures the period of performance, never the booking date, and decides by lower and upper bounds.
 */

export { NOT_COMPUTABLE_REASONS } from './anschaffungsnahe-types.js';
export type {
  AnschaffungsnaheCheck,
  CheckAcquisition,
  CheckAllocation,
  CheckBasis,
  CheckEntry,
  CheckEntryFlag,
  CheckFlag,
  CheckSource,
  CheckStatus,
  ExcludedReason,
  NotComputableReason,
  NotFinalReason,
  UnlinkedReason,
} from './anschaffungsnahe-types.js';
import type {
  AnschaffungsnaheCheck,
  CheckAcquisition,
  CheckAllocation,
  CheckBasis,
  CheckEntry,
  CheckEntryFlag,
  CheckFlag,
  CheckSource,
  CheckStatus,
  ExcludedReason,
  NotComputableReason,
  NotFinalReason,
  Range,
  UnlinkedReason,
} from './anschaffungsnahe-types.js';

/** The rule applicable on the transfer date, typed. */
export function anschaffungsnaheRuleOn(registry: RuleRegistry, transferDate: BusinessDate): RuleVersion<AnschaffungsnaheParameters> | undefined {
  return registry.select(ANSCHAFFUNGSNAHE, transferDate) as RuleVersion<AnschaffungsnaheParameters> | undefined;
}

/**
 * The window (§ 108 AO with §§ 187 Abs. 1, 188 Abs. 2 BGB): from the transfer date to the same calendar day
 * `windowYears` later, both inclusive; a window from 29 February ends on 28 February (§ 188 Abs. 3 BGB).
 */
export function anschaffungsnaheWindow(transferDate: BusinessDate, windowYears: number): Range {
  return { from: transferDate, until: addMonths(transferDate, windowYears * 12) };
}

/** §59F: the search range of the undated sources and the outer bound of the listed ones, from the rule's parameters. */
export function searchRangesOf(window: Range, p: AnschaffungsnaheParameters): { readonly searchRange: Range; readonly outerBound: Range } {
  const q = p.performance;
  return {
    searchRange: { from: addDays(window.from, -q.undatedReadBeforeWindowDays), until: addDays(window.until, q.undatedReadAfterWindowDays) },
    outerBound: { from: addMonths(window.from, -12 * q.plausibleYearsFromSourceDate), until: addMonths(window.until, 12 * q.plausibleYearsFromSourceDate) },
  };
}

const NOTE_GROSS = 'Summed at gross amounts where no netAmount is given: the gross amount reaches the threshold sooner than the net one would.';
const within = (range: Range | null, date: BusinessDate) => range !== null && date >= range.from && date <= range.until;
/** An undated source in the upper bound only; a refund (negative) in the lower bound only (§59F). */
const undatedBounds = (cents: bigint) => ({ lower: cents < 0n ? cents : 0n, upper: cents < 0n ? 0n : cents });

/**
 * §59F: whether a check with this window and search range holds the source by its dates, as a summed source is placed:
 * performed (in part) in the window, or undated with its own date in the search range.
 */
const holds = (s: CheckSource, window: Range | null, searchRange: Range | null) =>
  window !== null && (s.performance === null ? within(searchRange, s.date) : !performedOutside(s.performance, window));

/** VC-X-138 Part 2 (rule 3): whether another Acquisition's check holds the source (its window by its rule, as below). */
function heldByAcquisition(s: CheckSource, a: CheckAcquisition, registry: RuleRegistry): boolean {
  const rule = a.transferDate === null ? undefined : anschaffungsnaheRuleOn(registry, a.transferDate);
  if (rule === undefined || a.transferDate === null) return false;
  const window = anschaffungsnaheWindow(a.transferDate, rule.parameters.windowYears);
  return holds(s, window, searchRangesOf(window, rule.parameters).searchRange);
}

/** A summed source with its part in the window, in cents (`lower` ≤ `upper`). */
interface Placed {
  readonly s: CheckSource;
  readonly lower: bigint;
  readonly upper: bigint;
}

/**
 * The check (§58B, §59F). `sources` are the counting sources of the PropertyReference in the order of the per-property
 * list. A source with a performance counts by the part performed in the window (bounds, never estimated), whatever its
 * booking date; one without counts in the upper bound only while its own date lies in the search range, and is listed
 * (`outsideSearchRange`) within the outer bound. §58M: with the rule's `hausgeldMaintenance` the judged maintenance lines
 * of `hausgeld`'s statements are sources too, an unjudged line or a missing statement holds the result open; without it,
 * a `CONFIRMED` statement (`statements`) whose period overlaps the window makes the result `NOT_FINAL`, as before.
 */
export function checkAnschaffungsnahe(
  input: {
    readonly acquisition: CheckAcquisition;
    readonly costs: readonly BasisCost[];
    readonly allocation: CheckAllocation | null;
    readonly sources: readonly CheckSource[];
    readonly statements: readonly { readonly id: string; readonly periodFrom: BusinessDate; readonly periodUntil: BusinessDate }[];
    /** §58M: the confirmed statements with their cost lines and the memberships; read only with `hausgeldMaintenance`. */
    readonly hausgeld?: HausgeldInput;
    readonly today: BusinessDate;
    /**
     * VC-X-138 Part 2 (rule 3): the other Acquisitions of the PropertyReference, so a `COUNTS` source without the link is
     * summed only when exactly one check holds it („only once“). Absent: none.
     */
    readonly otherAcquisitions?: readonly CheckAcquisition[];
  },
  registry: RuleRegistry,
): AnschaffungsnaheCheck {
  const { acquisition } = input;
  // §58K (VC-X-34): no rule, window or source from the contract date; without the transfer date the check reads nothing.
  const transfer = acquisition.transferDate;
  const rule = transfer === null ? undefined : anschaffungsnaheRuleOn(registry, transfer);
  const share = acquisition.acquiredShare;
  const n = BigInt(share.numerator);
  const d = BigInt(share.denominator);
  const p = rule?.parameters;
  const window = p === undefined || transfer === null ? null : anschaffungsnaheWindow(transfer, p.windowYears);
  const ranges = window === null || p === undefined ? null : searchRangesOf(window, p);
  const searchRange = ranges?.searchRange ?? null;
  const outerBound = ranges?.outerBound ?? null;
  const q = p?.hausgeldMaintenance;
  const hausgeld =
    window === null || ranges === null || q === undefined
      ? null
      : readHausgeld(input.hausgeld ?? NO_HAUSGELD, window, readRangeOf(window, ranges, q), ranges.outerBound, q, input.today);
  const erhaltung = (s: CheckSource) => p !== undefined && p.taxCategories.includes(s.taxCategory);
  const summedSource = (s: CheckSource) =>
    erhaltung(s) &&
    !s.annuallyRecurring &&
    s.treatment !== null &&
    ((p?.countedTreatments ?? []).includes(s.treatment) || (s.treatment === 'CAPITALIZED' && s.anschaffungsnaheAcquisitionId === acquisition.id));
  // §58B Amendment of 2026-12-26 (VC-X-138): `CAPITALIZED` without the link, by the rule's parameter; Part 2: only while its
  // anschaffungsnahe treatment is `OPEN` or absent.
  const value = (s: CheckSource) => s.anschaffungsnaheTreatment ?? 'OPEN';
  const unlinkedSource = (s: CheckSource) =>
    p?.unlinkedCapitalized === 'LISTED_UPPER_BOUND_NOT_FINAL' &&
    erhaltung(s) &&
    !s.annuallyRecurring &&
    s.treatment === 'CAPITALIZED' &&
    s.anschaffungsnaheAcquisitionId === null &&
    value(s) === 'OPEN';
  // VC-X-138 Part 2 (rule 3), by the rule's parameter `treatment`: `EXCLUDED` (a capitalised source without the link, or a
  // deductible one) is in no bound; `COUNTS` (a capitalised source without the link) is summed where exactly one check holds it.
  const treated = (s: CheckSource, v: 'COUNTS' | 'EXCLUDED') =>
    p?.treatment !== undefined && erhaltung(s) && !s.annuallyRecurring && s.anschaffungsnaheAcquisitionId === null && value(s) === v;
  const others = input.otherAcquisitions ?? [];
  const used = (s: CheckSource) => {
    const cents = centsOf(s.netAmount ?? s.grossAmount);
    return s.direction === 'INFLOW' ? -cents : cents;
  };

  // §59F: sort the sources. Never the booking date as the date of the work; no relevant source dropped by its date.
  const summed: Placed[] = [];
  const undetermined: Placed[] = [];
  const outside: CheckSource[] = [];
  const performedOut: CheckSource[] = [];
  const recurring: CheckSource[] = [];
  // VC-X-138 Part 2: listed in `excluded` with `ANSCHAFFUNGSNAHE_EXCLUDED`, in no bound.
  const excludedByTreatment: CheckSource[] = [];
  const unclassified: { readonly s: CheckSource; readonly beyond: boolean }[] = [];
  // VC-X-138: in the upper bound only (a refund in the lower bound only); `bounds` null when listed beyond the search range.
  const unlinked: { readonly s: CheckSource; readonly bounds: Placed | null; readonly reason: UnlinkedReason }[] = [];
  const upperOnly = (s: CheckSource, b: { readonly lower: bigint; readonly upper: bigint }): Placed => ({
    s,
    lower: b.lower < 0n ? b.lower : 0n,
    upper: b.upper > 0n ? b.upper : 0n,
  });
  for (const s of window === null ? [] : mergeCostLines(input.sources, hausgeld?.sources ?? [])) {
    const w = window as Range;
    const overlaps = s.performance !== null && !performedOutside(s.performance, w);
    const undatedNear = s.performance === null && within(searchRange, s.date);
    if (s.costLine !== undefined) {
      // VC-X-56: a line capitalised on another Acquisition's check is that check's ("only once", §58B).
      if (s.treatment === 'CAPITALIZED' && s.anschaffungsnaheAcquisitionId !== acquisition.id) continue;
      // §58M: a statement read overlaps the search range, so its undated line is undetermined, never outside; a later
      // statement's line (performed in the window) is listed, never summed (M3).
      if (s.costLine.later) outside.push(s);
      else if (s.annuallyRecurring) recurring.push(s);
      else if (s.performance === null) undetermined.push({ s, ...undatedBounds(used(s)) });
      else if (overlaps) summed.push({ s, ...partInWindow(s.performance, used(s), w) });
      else performedOut.push(s);
    } else if (s.taxCategory === 'UNCLASSIFIED') {
      // §59F (the owner's decision 239-8, 2026-11-02): beyond the search range but within the outer bound it is listed
      // too, marked, and keeps the check open (`UNCLASSIFIED_SOURCES`); it never makes the check NOT_COMPUTABLE.
      if (within(searchRange, s.date)) unclassified.push({ s, beyond: false });
      else if (within(outerBound, s.date)) unclassified.push({ s, beyond: true });
    } else if (erhaltung(s) && s.annuallyRecurring) {
      if (overlaps || undatedNear) recurring.push(s);
    } else if (treated(s, 'EXCLUDED')) {
      // VC-X-138 Part 2: where a check would hold it, listed with its reason; performed outside as a summed source is.
      if (overlaps || undatedNear) excludedByTreatment.push(s);
      else if (s.performance !== null && within(searchRange, s.date)) performedOut.push(s);
    } else if (treated(s, 'COUNTS') && holds(s, w, searchRange) && others.some((a) => heldByAcquisition(s, a, registry))) {
      // VC-X-138 Part 2 (rule 3): held by several checks, summed in none („only once“); open as an unlinked source is.
      const bounds = s.performance === null ? undatedBounds(used(s)) : partInWindow(s.performance, used(s), w);
      unlinked.push({ s, bounds: upperOnly(s, bounds), reason: 'COUNTS_SEVERAL_ACQUISITIONS' });
    } else if (treated(s, 'COUNTS') && !holds(s, w, searchRange) && others.some((a) => heldByAcquisition(s, a, registry))) {
      // Another Acquisition's check alone holds it: that check's, as a source linked there.
      continue;
    } else if (unlinkedSource(s)) {
      // VC-X-138 rule 1: placed by its dates as a summed source is.
      const reason = 'CAPITALIZED_NOT_LINKED';
      if (s.performance !== null) {
        if (overlaps) unlinked.push({ s, bounds: upperOnly(s, partInWindow(s.performance, used(s), w)), reason });
        else if (within(searchRange, s.date)) performedOut.push(s);
      } else if (undatedNear) unlinked.push({ s, bounds: upperOnly(s, undatedBounds(used(s))), reason });
      else if (within(outerBound, s.date)) unlinked.push({ s, bounds: null, reason });
    } else if (!summedSource(s) && !treated(s, 'COUNTS')) {
      continue;
    } else if (s.performance !== null) {
      if (overlaps) summed.push({ s, ...partInWindow(s.performance, used(s), w) });
      else if (within(searchRange, s.date)) performedOut.push(s);
    } else if (undatedNear) {
      undetermined.push({ s, ...undatedBounds(used(s)) });
    } else if (within(outerBound, s.date)) {
      outside.push(s);
    }
  }
  const placed = [...summed, ...undetermined];
  const ownSumCents = placed.reduce((total, x) => total + x.lower, 0n);
  const ownSumUpperCents = placed.reduce((total, x) => total + x.upper, 0n);
  const unlinkedBounds = unlinked.flatMap((u) => (u.bounds === null ? [] : [u.bounds]));
  const sumCents = unlinkedBounds.reduce((total, x) => total + x.lower, ownSumCents);
  const sumUpperCents = unlinkedBounds.reduce((total, x) => total + x.upper, ownSumUpperCents);

  // The building's acquisition cost: the allocation's ratio applied to price + costs (open question 5), rounded once. One
  // function with the AfA schedule (§59A), in the Acquisition domain; the check keeps its own NO_APPLICABLE_RULE in front.
  // §59D: which costs enter is the rule's `costClassification`; without a rule nothing is decided by a classification.
  const cost = buildingAcquisitionCost(
    { acquisition, costs: input.costs, allocation: input.allocation },
    {
      excludedCostCategories: p?.excludedCostCategories ?? ['FINANCING_RELATED'],
      confirmedAllocationReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
      costClassification: p?.costClassification ?? NO_RULE_COST_CLASSIFICATION,
    },
  );
  const basisCents = cost.basisAmount === null ? 0n : centsOf(cost.basisAmount);
  const upperCents = cost.basisAmountWithUnclassified === null ? basisCents : centsOf(cost.basisAmountWithUnclassified);
  const basis: CheckBasis | null =
    cost.allocation === null || cost.basisAmount === null
      ? null
      : {
          allocationId: cost.allocation.id,
          allocationReviewState: cost.allocation.reviewState,
          purchasePrice: cost.purchasePrice,
          acquisitionCosts: cost.acquisitionCosts,
          totalAllocableAmount: cost.allocation.totalAllocableAmount,
          buildingAmount: cost.allocation.buildingAmount,
          basisAmount: cost.basisAmount,
          basisAmountWithUnclassified: cost.basisAmountWithUnclassified ?? cost.basisAmount,
          unclassifiedCosts: cost.unclassifiedCosts,
        };

  const percent = BigInt(p?.thresholdPercent ?? 0);
  // Above: sum × n / d > basis × percent / 100, in cents and without a division (§58B).
  const aboveOf = (sum: bigint, basisOf: bigint) => sum * n * 100n > basisOf * percent * d;
  // §59D and §59F: only the bounds decide. The sum's lower bound above 15 % of the basis's upper bound is above whatever
  // the dates and the classification; the sum's upper bound not above 15 % of the basis's lower bound is not above (and
  // final only with complete sources); in between the check is not computable. Never decided on a guess.
  const costOpen = cost.reason === 'ACQUISITION_COST_UNCLASSIFIED';
  // The dates of the summed sources only: an unlinked source is open by its classification, never by its dates (VC-X-138).
  const datesOpen = ownSumCents !== ownSumUpperCents;
  const basisLeavesOpen = (sum: bigint) => aboveOf(sum, basisCents) && !aboveOf(sum, upperCents);
  const byBounds = (lower: bigint, upper: bigint): NotComputableReason | null => {
    if (aboveOf(lower, upperCents)) return null;
    if (!aboveOf(upper, basisCents)) return outside.length > 0 ? 'SOURCES_OUTSIDE_SEARCH_RANGE' : null;
    return costOpen && (lower === upper || basisLeavesOpen(lower) || basisLeavesOpen(upper))
      ? 'ACQUISITION_COST_UNCLASSIFIED'
      : 'PERFORMANCE_IN_WINDOW_UNKNOWN';
  };
  let notComputableReason: NotComputableReason | null;
  if (transfer === null) notComputableReason = 'TRANSFER_DATE_MISSING';
  else if (rule === undefined) notComputableReason = 'NO_APPLICABLE_RULE';
  else if (cost.reason !== null && !costOpen) notComputableReason = cost.reason;
  else {
    const reason = byBounds(sumCents, sumUpperCents);
    // VC-X-138 rule 3: in between only by the unlinked sources (the summed ones decide alone) → CAPITALIZED_NOT_LINKED;
    // else the existing reason keeps its place.
    // Part 2: `COUNTS_SEVERAL_ACQUISITIONS` only when no unlinked source of the first kind is listed (it follows in the order).
    const open = unlinked.some((u) => u.reason === 'CAPITALIZED_NOT_LINKED') ? 'CAPITALIZED_NOT_LINKED' : 'COUNTS_SEVERAL_ACQUISITIONS';
    notComputableReason = reason === 'PERFORMANCE_IN_WINDOW_UNKNOWN' && unlinked.length > 0 ? (byBounds(ownSumCents, ownSumUpperCents) ?? open) : reason;
  }
  const above = notComputableReason === null && aboveOf(sumCents, upperCents);
  const status: CheckStatus = notComputableReason !== null ? 'NOT_COMPUTABLE' : above ? 'ABOVE_THRESHOLD' : 'NOT_ABOVE_THRESHOLD';

  // §58M narrows the flag to the unjudged lines; a rule without `hausgeldMaintenance` flags every overlapping statement.
  const statementIds =
    window === null
      ? []
      : hausgeld !== null
        ? [...new Set(hausgeld.unjudged.map((l) => l.statementId))].sort()
        : input.statements
            .filter((s) => s.periodFrom <= window.until && s.periodUntil >= window.from)
            .map((s) => s.id)
            .sort();
  const missing = hausgeld?.missing ?? [];
  // §58M (M6), VC-X-56 item 5: above, the summed cost lines not capitalised on this check hold it open.
  const hausgeldAbove = status === 'ABOVE_THRESHOLD' && window !== null ? hausgeldAboveLines(summed, acquisition.id, window, q) : [];
  const reasons: NotFinalReason[] = transfer === null ? ['TRANSFER_DATE_MISSING'] : [];
  if (placed.some((x) => x.s.netAmount === null)) reasons.push('GROSS_AMOUNTS');
  if (unclassified.length > 0) reasons.push('UNCLASSIFIED_SOURCES');
  if (window !== null && input.today <= window.until) reasons.push('WINDOW_OPEN');
  if (statementIds.length > 0) reasons.push('WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED');
  if (missing.length > 0) reasons.push('WEG_STATEMENT_MISSING');
  if (hausgeldAbove.length > 0) reasons.push('HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD');
  if (hausgeldAbove.some((l) => l.cause === 'NOT_ITEMIZED')) reasons.push('HAUSGELD_LINE_NOT_ITEMIZED');
  // §59F (the owner's decision of 2026-11-02, open question 7): undated sources in the search range hold open an outcome
  // above (or one not decided), never one not above by the upper bound; sources outside it hold open every outcome.
  if (datesOpen && status !== 'NOT_ABOVE_THRESHOLD') reasons.push('PERFORMANCE_IN_WINDOW_UNKNOWN');
  if (outside.length > 0) reasons.push('SOURCES_OUTSIDE_SEARCH_RANGE');
  if (cost.unclassifiedCosts.length > 0) reasons.push('ACQUISITION_COSTS_UNCLASSIFIED');
  // VC-X-138 rule 5: for every status, until each is linked or marked as an extension.
  if (unlinked.some((u) => u.reason === 'CAPITALIZED_NOT_LINKED')) reasons.push('CAPITALIZED_NOT_LINKED');
  // VC-X-138 Part 2 (rule 3): for every status, until the source is linked to one Acquisition.
  if (unlinked.some((u) => u.reason === 'COUNTS_SEVERAL_ACQUISITIONS')) reasons.push('COUNTS_SEVERAL_ACQUISITIONS');
  const final = reasons.length === 0;
  const ruleRef = rule === undefined ? null : { ruleCode: rule.ruleCode, version: rule.version };
  const w = window ?? { from: acquisition.contractDate, until: acquisition.contractDate };
  const whollyIn = (s: CheckSource) => s.performance !== null && s.performance.from >= w.from && s.performance.until <= w.until;

  const entry = (
    s: CheckSource,
    list: 'SUMMED' | 'UNDETERMINED' | 'OUTSIDE' | 'UNLINKED' | 'OTHER',
    bounds: Placed | null,
    reason: ExcludedReason | UnlinkedReason | null = null,
  ): CheckEntry => {
    const flags: CheckEntryFlag[] = [...s.sourceFlags];
    const exclusionReason = s.anschaffungsnaheExclusionReason ?? null;
    const counted = list === 'SUMMED' || list === 'UNDETERMINED';
    const inWindow = bounds === null ? null : { lower: moneyOfCents(bounds.lower), upper: moneyOfCents(bounds.upper) };
    if (counted && s.netAmount === null) flags.push({ code: 'VAT_NOT_SEPARATED', details: { acquisitionId: acquisition.id } });
    if (list === 'UNDETERMINED' || ((list === 'OUTSIDE' || list === 'UNLINKED') && s.performance === null)) {
      flags.push({ code: 'PERFORMANCE_DATE_MISSING', details: { date: s.date, dateSource: s.dateSource } });
    }
    const straddles = list === 'SUMMED' && !whollyIn(s);
    if (straddles && s.performance !== null && inWindow !== null) {
      const bound = { lower: inWindow.lower.toJSON(), upper: inWindow.upper.toJSON() };
      if (s.performance.from < w.from) flags.push({ code: 'PERFORMANCE_STRADDLES_WINDOW', details: { edge: 'START', ...bound } });
      if (s.performance.until > w.until) flags.push({ code: 'PERFORMANCE_STRADDLES_WINDOW', details: { edge: 'END', ...bound } });
    }
    if (s.performance?.progressEstimated === true) flags.push({ code: 'PERFORMANCE_PROGRESS_ESTIMATED', details: {} });
    if (list === 'SUMMED' && status === 'ABOVE_THRESHOLD' && ruleRef !== null) {
      // §59F (the owner's decision of 2026-11-02, open question 8): a straddling source is never suggested as a whole.
      // VC-X-38 Part 2 (239-2): a partial treatment on this check is the evidenced split, so none is required any more.
      const details = { acquisitionId: acquisition.id, final, rule: ruleRef };
      // §58M (M6): a cost line keeps `paidFromHausgeld`; VC-X-56: suggested only when itemised and wholly in the window.
      const split = (s.treatmentParts ?? null) !== null && s.treatment === 'CAPITALIZED' && s.anschaffungsnaheAcquisitionId === acquisition.id;
      if (s.costLine !== undefined) flags.push({ code: 'ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN', details: { ...details, paidFromHausgeld: true } });
      else
        flags.push({
          code: 'ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN',
          details:
            straddles && inWindow !== null
              ? { ...details, inWindow: { lower: inWindow.lower.toJSON(), upper: inWindow.upper.toJSON() }, splitRequired: !split }
              : details,
        });
    }
    if (counted && status === 'NOT_ABOVE_THRESHOLD' && s.treatment === 'CAPITALIZED' && s.anschaffungsnaheAcquisitionId === acquisition.id) {
      flags.push({ code: 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE', details: { acquisitionId: acquisition.id } });
    }
    return {
      sourceType: s.sourceType,
      sourceId: s.sourceId,
      sourcePosition: s.sourcePosition,
      date: s.date,
      taxYear: s.taxYear,
      taxCategory: s.taxCategory,
      treatment: s.treatment,
      reviewState: s.reviewState,
      origin: s.origin,
      classificationId: s.classificationId,
      grossAmount: s.grossAmount,
      netAmount: s.netAmount,
      amountUsed: moneyOfCents(used(s)),
      performance: s.performance,
      inWindow,
      suggestedTreatment:
        list === 'SUMMED' && !straddles && status === 'ABOVE_THRESHOLD' && (s.costLine === undefined || costLineSuggested(s, w, q)) ? 'CAPITALIZED' : null,
      reason,
      ...(reason === 'ANSCHAFFUNGSNAHE_EXCLUDED' && exclusionReason !== null ? { exclusionReason } : {}),
      ...(s.costLine === undefined ? {} : { costLine: { statementPeriod: s.costLine.statementPeriod, account: s.costLine.account } }),
      flags,
    };
  };

  const flags: CheckFlag[] = [];
  if (!final) flags.push({ code: 'NOT_FINAL', details: reasons.includes('GROSS_AMOUNTS') ? { reasons, note: NOTE_GROSS } : { reasons } });
  if (statementIds.length > 0) {
    flags.push({ code: 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED', details: hausgeld === null ? { statementIds } : { statementIds, lines: hausgeld.unjudged } });
  }
  if (missing.length > 0) flags.push({ code: 'WEG_STATEMENT_MISSING', details: { missing } });
  if (hausgeldAbove.length > 0) flags.push({ code: 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH', details: { lines: hausgeldAbove } });
  if (transfer === null) flags.push({ code: 'TRANSFER_DATE_MISSING', details: { contractDate: acquisition.contractDate } });
  if (n < d) flags.push({ code: 'PARTIAL_ACQUISITION', details: { acquiredShare: `${share.numerator}/${share.denominator}` } });
  const computable = status !== 'NOT_COMPUTABLE';
  const percentOf = (sum: bigint) => (computable && basisCents > 0n ? decimalOf(divideHalfEven(sum * n * 10_000n, d * basisCents), 2) : null);
  const sources = summed.map((x) => entry(x.s, 'SUMMED', x));
  // §58Y Part B: the informative pre-warning, read from the finished check.
  return withPreWarning({
    acquisitionId: acquisition.id,
    propertyReferenceId: acquisition.propertyReferenceId,
    acquisitionStatus: acquisition.status,
    transferDate: transfer,
    contractDate: acquisition.contractDate,
    window,
    searchRange,
    outerBound,
    acquiredShare: share,
    rule: ruleRef,
    status,
    notComputableReason,
    basis,
    thresholdPercent: p?.thresholdPercent ?? null,
    // basis × percent / 100 in ten-thousandths of a euro: exact, never rounded.
    threshold: computable ? trimDecimal(decimalOf(basisCents * percent, 4)) : null,
    thresholdWithUnclassified: computable && upperCents !== basisCents ? trimDecimal(decimalOf(upperCents * percent, 4)) : null,
    sum: moneyOfCents(sumCents),
    attributableAmount: moneyOfCents(divideHalfUp(sumCents * n, d)),
    percentOfBasis: percentOf(sumCents),
    sumUpper: moneyOfCents(sumUpperCents),
    attributableAmountUpper: moneyOfCents(divideHalfUp(sumUpperCents * n, d)),
    percentOfBasisUpper: percentOf(sumUpperCents),
    sources,
    excluded: [
      ...recurring.map((s) => entry(s, 'OTHER', null, 'ANNUALLY_RECURRING')),
      ...performedOut.map((s) => entry(s, 'OTHER', null, 'PERFORMED_OUTSIDE_WINDOW')),
      ...excludedByTreatment.map((s) => entry(s, 'OTHER', null, 'ANSCHAFFUNGSNAHE_EXCLUDED')),
    ],
    unclassified: unclassified.map((u) => ({ ...entry(u.s, 'OTHER', null), beyondSearchRange: u.beyond })),
    undetermined: undetermined.map((x) => entry(x.s, 'UNDETERMINED', x)),
    outsideSearchRange: outside.map((s) => entry(s, 'OUTSIDE', null)),
    unlinkedCapitalized: unlinked.map((u) => entry(u.s, 'UNLINKED', u.bounds, u.reason)),
    affectedYears:
      status === 'ABOVE_THRESHOLD'
        ? [...new Set(sources.filter((e) => e.suggestedTreatment !== null).map((e) => e.taxYear))].sort((a, b) => a - b)
        : computable
          ? []
          : null,
    final,
    flags,
  });
}

/** Trailing zeros beyond the cents dropped: `"29700.0000"` → `"29700.00"`, `"0.1250"` → `"0.125"`. */
function trimDecimal(value: string): string {
  const [whole, fraction = ''] = value.split('.') as [string, string?];
  const kept = fraction.replace(/0+$/, '').padEnd(2, '0');
  return `${whole}.${kept}`;
}

// The meaning flags a source takes from the checks (§58B, §59F), in a file of its own (the size limit).
export { checkFlagsOf } from './anschaffungsnahe-flags.js';
