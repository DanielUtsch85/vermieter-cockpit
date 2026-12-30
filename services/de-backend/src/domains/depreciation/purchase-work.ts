import { addDays, centsOf, type BusinessDate, type RuleRegistry, type RuleVersion } from '../../shared/index.js';
import {
  NO_RULE_COST_CLASSIFICATION,
  buildingAcquisitionCost,
  buildingCostReasonDetails,
  largestRemainder,
  plausibilityFlags,
  type BuildingAcquisitionCost,
} from '../acquisition/index.js';
import { isConfirmed, type DepreciationAsset, type ShorterUsefulLife } from './asset.js';
import {
  ONE,
  ZERO,
  add,
  byText,
  cmp,
  div,
  frac,
  minF,
  monthOf,
  mul,
  ofShare,
  rateOfYear,
  show,
  sub,
  yearOfDate,
  yearOfMonth,
  monthLabel,
  type Frac,
  type RateEntry,
  type YearRate,
} from './exact.js';
import { methodReasonOf, methodStatusOf, type MethodStatus, type PurchaseMethod } from './purchase-method.js';
import { bandOf, buildingRuleOn } from './rate.js';
import type { BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import { RANGE_MAX_YEAR, type Flag, type ScheduleAcquisition, type ScheduleOwnership } from './schedule-model.js';
import type { ReleaseBlock } from './release-values.js';
import { shorterLifeCaseOf, shorterLifeFlag, type ShorterLifeCase } from './shorter-life.js';

/**
 * A purchase component of the schedule under derivation (api-design.md §59A): its start and first year (never the
 * contract date, VC-X-33), the rule version of its start (`DE_AFA_BUILDING_LINEAR` @1/@2 by year), its basis, its owner
 * parts with the share bought (§28.1A), its reasons and flags, and its nominal months. Moved out of `schedule.ts`
 * unchanged (issue #191).
 */

/** A buyer's part of a purchase component (internal; `schedule-items.ts` pools item parts with it, §59B). */
export interface Part {
  readonly ownerPartyId: string;
  readonly ownershipId: string;
  readonly share: Frac;
  readonly shareBefore: Frac;
  readonly acquired: Frac;
  readonly weight: Frac;
  basisCents: bigint | null;
  tenureEnd: BusinessDate | null;
  hasTenure: boolean;
  lastDay: BusinessDate | null;
  lastDaySource: 'BUYER_ECONOMIC_TRANSFER_DATE' | 'VALID_UNTIL' | null;
  /** The running fraction's changes after the start (§59A, §28.1A): `{ date, f }` ascending. */
  changes: { date: BusinessDate; f: Frac; from: Frac; to: Frac; split: boolean; componentIds: string[] }[];
  /** First year not computable for want of the buyer's transfer date, with its details. */
  missingFrom: { year: number; details: Record<string, unknown> } | null;
  /** Per year: counted months, the last counted month's fraction, the exact cumulative share of the basis. */
  years: Map<number, { months: number; fraction: Frac; cumulative: Frac }>;
  /** Disposal months (the tenure's end or a reduction) with a cut-off: year → details. */
  disposals: Map<number, Record<string, unknown>>;
  /** The still-held fraction of a month (§59A, `endMonthCounts`), set once the part's months are walked. */
  fractionAt: ((m: number) => Frac) | null;
  /**
   * §59G Part 2: the owner's years from the evidence's year are not computed, with the owner's reasons (the release or
   * the declared AfA missing, the declared AfA differing, a share reduced before the switch); `null` otherwise.
   */
  residualStop: { readonly year: number; readonly reasons: readonly Flag[] } | null;
  /**
   * §59K (VC-X-160): for an entry from the start that switches, the owner's AfA through `O − 1` under both permissible
   * series (`round(b_i · C_i(O − 1))`, the `1/n` series from the start and the band-rate series) and the one the owner's
   * declared AfA matched (`null`: none matched or none recorded; the closed years then show the `1/n` series). Set once
   * the part's months are walked; `null` for every other part.
   */
  closedSeries?: ClosedSeries | null;
}

/** §59K: an owner's AfA through `O − 1` under the two permissible series, and the series the declared AfA matched. */
export interface ClosedSeries {
  readonly reciprocalCents: bigint;
  readonly bandCents: bigint;
  readonly matched: 'RECIPROCAL' | 'BAND' | null;
}

/** §59G Part 2: a late evidence whose residual value is spread from the switch month `S` through the last month `L`. */
export interface ResidualPlan {
  readonly switchMonth: number;
  readonly lastMonth: number;
  /** The year of `S` (§59I: the Stichtag's year, or the first open year when the switch is held back to it). */
  readonly fromYear: number;
  readonly usefulLifeYears: number;
  /**
   * §59K (VC-X-160): an entry from the start with earlier years closed: the component's months before `S` run at `1/n`
   * from `F` (`Work.monthly`), the band-rate series beside them (`Work.bandMonthly`), and a later cost runs as for
   * `FROM_START` (edge case 8).
   */
  readonly fromStart: boolean;
}

/** A purchase component under derivation (internal; read by `schedule-items.ts`). */
export interface Work {
  readonly acquisition: ScheduleAcquisition;
  readonly componentId: string;
  /** The AfA's start: `economicTransferDate`, never the contract date; `null` without it (`TRANSFER_DATE_MISSING`). */
  readonly start: BusinessDate | null;
  /**
   * The day the buyers' Ownerships carrying the Acquisition begin (§27.1's `transferDate`, P2-D6): the tenure, the share
   * bought (§28.1A) and the coverage are read there. Equal to `start` whenever that is known.
   */
  readonly ownedFrom: BusinessDate;
  readonly firstMonth: number | null;
  /** The first year (without a start, the contract's: `economicTransferDate` is never before `contractDate`, §27.1). */
  readonly firstYear: number;
  readonly cost: BuildingAcquisitionCost;
  readonly reasons: Flag[];
  readonly flags: Flag[];
  readonly entry: ShorterUsefulLife | undefined;
  /**
   * §59G Part 1: the entry as every rate of the component reads it (`rateOfYear` here, in the item parts and in the
   * pools): the entry when it applies from the start, else `undefined` (the band's rate).
   */
  readonly rateEntry: RateEntry | undefined;
  /** §59G: from when the entry applies, judged on its valuation date. */
  readonly shorterLife: ShorterLifeCase;
  /**
   * §59G Part 1's guard (the rule's `fromEvidenceYear: NOT_COMPUTABLE`): every owner's year from this year on is not
   * computed. `null` under Part 2, whose owners stop one by one (`Part.residualStop`).
   */
  readonly shorterLifeFrom: { readonly year: number; readonly reasons: readonly Flag[] } | null;
  /** §59G Part 2: the switch of a late evidence that is shorter, under `RESIDUAL_OVER_REMAINING_LIFE`; `null` otherwise. */
  readonly residual: ResidualPlan | null;
  /** §59C: the purchase's method entry with its derived status (the rule of the start, else the latest); `null` without one. */
  readonly method: { readonly entry: PurchaseMethod; readonly methodStatus: MethodStatus | null; readonly causes: readonly string[] | null } | null;
  readonly parts: Part[];
  computable: boolean;
  /** §59I amendment (VC-X-111): the release block of a late entry, set once the parts' months are walked; `null` otherwise. */
  release: ReleaseBlock | null;
  /** month index → the nominal share of the basis depreciated in it (capped), from the first month to the last. */
  readonly monthly: Map<number, Frac>;
  /**
   * §59K (VC-X-160): for an entry from the start that switches (`residual.fromStart`), the band-rate series' nominal
   * months beside `monthly` (the `1/n` series): before `S` at the band's rate, from `S` the same spread; `null` otherwise.
   */
  readonly bandMonthly: Map<number, Frac> | null;
  lastMonth: number | null;
  /** year → the rate of the year, when known. */
  readonly rates: Map<number, YearRate>;
}

export const heldOn = (rows: readonly ScheduleOwnership[], day: BusinessDate) =>
  rows.filter((r) => r.validFrom <= day && (r.validUntil === null || r.validUntil >= day)).reduce((sum, r) => add(sum, ofShare(r.share)), ZERO);

/** What every purchase component of one derivation reads (`deriveSchedule`'s inputs and the asset's reasons). */
export interface PurchaseContext {
  readonly registry: RuleRegistry;
  readonly asset: DepreciationAsset;
  readonly latest: RuleVersion<BuildingLinearParameters> | undefined;
  readonly supportedFrom: BusinessDate | null;
  readonly assetReasons: readonly Flag[];
  readonly carrying: (id: string) => ScheduleOwnership[];
  readonly rowsOf: (partyId: string) => ScheduleOwnership[];
}

/** One listed Acquisition as a purchase component (§59A): the start, the basis, the owner parts, the months. */
export function purchaseWorkOf(ctx: PurchaseContext, a: ScheduleAcquisition, ownedFrom: BusinessDate): Work {
  const { registry, asset, latest, supportedFrom, assetReasons, carrying, rowsOf } = ctx;
  // §59A open question 6, decided 2026-10-31: without `economicTransferDate` there is no start, never the contract date.
  const start = a.economicTransferDate;
  const startYear = start === null ? null : yearOfDate(start);
  const ruleAtStart = (startYear === null ? undefined : buildingRuleOn(registry, startYear)) ?? latest;
  const firstYearRule = ruleAtStart?.parameters;
  const startMonthCounts = firstYearRule?.firstYear.startMonthCounts ?? true;
  const firstMonth = start === null ? null : monthOf(start) + (startMonthCounts ? 0 : 1);
  const cost = buildingAcquisitionCost(
    { acquisition: a, costs: a.costs, allocation: a.allocation },
    {
      excludedCostCategories: firstYearRule?.basis.excludedCostCategories ?? [],
      confirmedAllocationReviewStates: firstYearRule?.basis.allocationReviewStates ?? [],
      // §59D: the rule of the start decides which costs need a classification; without one, every cost does.
      costClassification: firstYearRule?.basis.costClassification ?? NO_RULE_COST_CLASSIFICATION,
    },
  );
  // The owner parts: the Ownerships carrying the id, one per Party (the purchase row, the earliest).
  const acquiredShare = ofShare(a.acquiredShare);
  const dayBefore = addDays(ownedFrom, -1);
  const byParty = new Map<string, ScheduleOwnership>();
  for (const o of [...carrying(a.id)].sort((x, y) => byText(x.validFrom, y.validFrom) || byText(x.id, y.id))) {
    if (!byParty.has(o.partyId)) byParty.set(o.partyId, o);
  }
  const parts: Part[] = [...byParty.values()]
    .sort((x, y) => byText(x.partyId, y.partyId))
    .map((o) => {
      const rows = rowsOf(o.partyId);
      // §28.1A: the share bought is the increase over the day before the transfer date.
      const shareBefore = heldOn(rows, dayBefore);
      const acquired = sub(heldOn(rows, ownedFrom), shareBefore);
      return {
        ownerPartyId: o.partyId,
        ownershipId: o.id,
        share: ofShare(o.share),
        shareBefore,
        acquired,
        weight: div(acquired, acquiredShare),
        basisCents: null,
        tenureEnd: null,
        hasTenure: false,
        lastDay: null,
        lastDaySource: null,
        changes: [],
        missingFrom: null,
        years: new Map(),
        disposals: new Map(),
        fractionAt: null,
        residualStop: null,
      };
    });

  const reasons: Flag[] = [];
  if (cost.reason !== null) reasons.push({ code: cost.reason, details: buildingCostReasonDetails(cost) });
  const entry = asset.shorterUsefulLives.find((e) => e.acquisitionId === a.id);
  if (entry !== undefined && !isConfirmed(entry.reviewState)) {
    reasons.push({ code: 'USEFUL_LIFE_NOT_CONFIRMED', details: { usefulLifeYears: entry.usefulLifeYears, reviewState: entry.reviewState } });
  }
  const completionYear = asset.buildingCompletionYear;
  // §59G Part 1: the case of the entry, on its valuation date; read from the version of the first year, else the latest.
  const shorterLife = shorterLifeCaseOf({
    entry,
    contractDate: a.contractDate,
    firstMonth,
    parameters: firstYearRule?.shorterUsefulLife,
    thresholdOf: (year) => {
      const rule = buildingRuleOn(registry, year) ?? latest;
      const band = rule === undefined || completionYear === null ? undefined : bandOf(rule.parameters, completionYear);
      return band?.shorterUsefulLife.shorterThanYears ?? null;
    },
  });
  if (shorterLife.kind === 'BLOCKED') reasons.push(shorterLife.reason);
  // §59K (VC-X-160): an entry from the start held back to its first open year runs at `1/n` from the start before `S`,
  // as `FROM_START` does (the series the evidence from the start says; per owner the band, if the declared AfA matches it).
  const rateEntry =
    shorterLife.kind === 'FROM_START' || (shorterLife.kind === 'FROM_EVIDENCE_YEAR' && shorterLife.fromStart && shorterLife.shorter)
      ? shorterLife.entry
      : undefined;
  // §59G Part 2: a late evidence that is shorter switches to the residual value at `S` (the rule's `fromEvidenceYear`).
  const residual: ResidualPlan | null =
    shorterLife.kind === 'FROM_EVIDENCE_YEAR' &&
    shorterLife.shorter &&
    !shorterLife.endedBeforeOpenYear &&
    shorterLife.fromEvidenceYear === 'RESIDUAL_OVER_REMAINING_LIFE'
      ? {
          switchMonth: shorterLife.switchMonth,
          lastMonth: shorterLife.lastMonth,
          fromYear: shorterLife.fromYear,
          usefulLifeYears: shorterLife.entry.usefulLifeYears,
          fromStart: shorterLife.fromStart,
        }
      : null;
  if (start === null) reasons.push({ code: 'TRANSFER_DATE_MISSING', details: { contractDate: a.contractDate } });
  const historical = supportedFrom === null || (start !== null && start < supportedFrom) || a.contractDate < supportedFrom;
  if (historical) reasons.push({ code: 'HISTORICAL_RULE_NOT_SUPPORTED', details: { contractDate: a.contractDate, startDate: start, supportedFrom } });
  // §59C (VC-X-37): no confirmed STANDARD method entry, no figure; evaluated for every listed component, a DRAFT and one
  // without a start included. The rule's `methodStatus` of the start year, else the latest. `newBuildingInCompletionYear`
  // is the case of the withdrawn DEPRECIATION_METHOD_UNKNOWN (it needs the start year).
  const methodFrom = startYear === null ? undefined : buildingRuleOn(registry, startYear)?.parameters.methodUnknownFromCompletionYear;
  const newBuildingInCompletionYear = completionYear !== null && methodFrom !== undefined && startYear === completionYear && completionYear >= methodFrom;
  const methodEntry = asset.purchaseMethods.find((e) => e.acquisitionId === a.id);
  const methodParameters = firstYearRule?.methodStatus;
  const methodReason = methodReasonOf(a.id, methodEntry, methodParameters, newBuildingInCompletionYear);
  if (methodReason !== null) reasons.push(methodReason);
  const methodView = methodEntry === undefined ? null : methodParameters === undefined ? null : methodStatusOf(methodEntry, methodParameters);

  // The nominal months (§59A "The arithmetic"): rate_j / 12 each, capped so the whole never exceeds the basis.
  const supportedYear = supportedFrom === null ? RANGE_MAX_YEAR + 1 : yearOfDate(supportedFrom);
  const { monthly, rates, yearsWithoutRule, lastMonth } =
    completionYear !== null && firstMonth !== null && startYear !== null
      ? nominalMonths(registry, { firstMonth, startYear, completionYear, entry: rateEntry, supportedYear, residual })
      : { monthly: new Map<number, Frac>(), rates: new Map<number, YearRate>(), yearsWithoutRule: [] as number[], lastMonth: null };
  // §59K: the band-rate series beside it, for the owners' comparison and an owner whose declared AfA matches it.
  const bandMonthly =
    residual?.fromStart === true && completionYear !== null && firstMonth !== null && startYear !== null
      ? nominalMonths(registry, { firstMonth, startYear, completionYear, entry: undefined, supportedYear, residual }).monthly
      : null;
  if (yearsWithoutRule.length > 0 && !historical) reasons.push({ code: 'NO_APPLICABLE_RULE', details: { yearsWithoutRule } });

  const flags: Flag[] = [];
  const rateList = [...rates.values()];
  if (rateList.some((r) => r.notShorter) && entry !== undefined) {
    flags.push({
      code: 'USEFUL_LIFE_NOT_SHORTER',
      details: {
        usefulLifeYears: entry.usefulLifeYears,
        shorterThanYears: rateList.find((r) => r.notShorter)?.band.shorterUsefulLife.shorterThanYears ?? null,
        // §59G: from the start, the useful life from the first year is `n` itself.
        yearsFromFirstYear: entry.usefulLifeYears,
      },
    });
  }
  if (rateList.some((r) => r.kind === 'SHORTER_USEFUL_LIFE') && shorterLife.kind === 'FROM_START') flags.push(shorterLifeFlag(shorterLife, lastMonth));
  // §59G: a later evidence: the band's rate before its year. Under Part 2 (`RESIDUAL_OVER_REMAINING_LIFE`) the residual
  // value from `S` (`residual`, the owners judged one by one in `residual-value.ts`); under Part 1's NOT_COMPUTABLE
  // nothing from its year. Not shorter from the first year (open question 4): the band in every year, no release check.
  let shorterLifeFrom: Work['shorterLifeFrom'] = null;
  if (shorterLife.kind === 'FROM_EVIDENCE_YEAR' && !shorterLife.shorter) {
    flags.push({
      code: 'USEFUL_LIFE_NOT_SHORTER',
      details: {
        usefulLifeYears: shorterLife.entry.usefulLifeYears,
        shorterThanYears: shorterLife.shorterThanYears,
        yearsFromFirstYear: shorterLife.yearsFromFirstYear,
      },
    });
  } else if (shorterLife.kind === 'FROM_EVIDENCE_YEAR' && residual !== null) {
    flags.push(shorterLifeFlag(shorterLife, shorterLife.lastMonth));
  } else if (shorterLife.kind === 'FROM_EVIDENCE_YEAR' && shorterLife.endedBeforeOpenYear) {
    // §59I edge case 5: the remaining life ended before the first open year; nothing from it, never the band, never all at once.
    flags.push(shorterLifeFlag(shorterLife, shorterLife.lastMonth));
    const e = shorterLife.entry;
    shorterLifeFrom = {
      year: shorterLife.fromYear,
      reasons: [
        {
          code: 'SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR',
          details: {
            acquisitionId: a.id,
            valuationDate: e.evidence.valuationDate,
            firstOpenYear: e.firstOpenYear,
            lastMonth: monthLabel(shorterLife.lastMonth),
          },
        },
      ],
    };
  } else if (shorterLife.kind === 'FROM_EVIDENCE_YEAR') {
    flags.push(shorterLifeFlag(shorterLife, shorterLife.lastMonth));
    const { entry: e, firstYear, fromYear } = shorterLife;
    shorterLifeFrom = {
      year: fromYear,
      reasons: [
        {
          code: 'SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED',
          details: { acquisitionId: a.id, evidenceDate: e.evidence.date, valuationDate: e.evidence.valuationDate, firstYear, fromYear },
        },
        // The owner's decision of 2026-11-02 (§59G open question 10): shown already, so the release can be completed.
        ...(shorterLife.releaseMissing.length === 0
          ? []
          : [{ code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: { acquisitionId: a.id, missing: [...shorterLife.releaseMissing] } }]),
      ],
    };
  }
  // §58N (Entscheidung des Projektinhabers, 2026-11-04, Fragen 1 und 5): the Ownerships began before the recorded
  // transfer; nobody gets AfA between the two. `OPEN` when a seller holds a part of another purchase component.
  if (start !== null && ownedFrom < start) {
    const sellerHasAfaComponent = a.sellerPartyIds.some((s) => rowsOf(s).some((r) => r.acquisitionId !== null && r.acquisitionId !== a.id));
    flags.push({
      code: 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
      details: { acquisitionId: a.id, ownershipStart: ownedFrom, economicTransferDate: start, level: sellerHasAfaComponent ? 'OPEN' : 'INFORMATIVE' },
    });
  }
  // §58T (VC-X-44): the current allocation's plausibility flags as raised, their level in the details; never a figure.
  const allocation = a.allocation;
  if (allocation?.plausibility !== undefined) {
    for (const f of plausibilityFlags({ ...allocation, ...allocation.plausibility }, registry)) flags.push({ code: f.code, details: f.details });
  }
  const unpaid = a.costs.filter((c) => c.paymentStatus !== 'PAID').map((c) => c.id);
  if (unpaid.length > 0) flags.push({ code: 'ACQUISITION_COST_UNPAID', details: { costIds: [...unpaid].sort(byText) } });

  // BUYER_ALREADY_OWNER (§28.1A): only a CONFIRMED one whose increases do not make up `acquiredShare` (legacy).
  if (a.status === 'CONFIRMED') {
    const actual = parts.reduce((sum, p) => add(sum, p.acquired), ZERO);
    if (parts.some((p) => cmp(p.acquired, ZERO) <= 0) || cmp(actual, acquiredShare) !== 0) {
      const holders = parts.filter((p) => cmp(p.shareBefore, ZERO) > 0).map((p) => p.ownerPartyId);
      reasons.push({
        code: 'BUYER_ALREADY_OWNER',
        details: { ownerPartyIds: holders.length > 0 ? holders : parts.map((p) => p.ownerPartyId), expected: show(acquiredShare), actual: show(actual) },
      });
    }
  }

  // The owners' bases: largest remainder by weight, ties by ownerPartyId (§27.4); only for weights that make up 1.
  const weightsValid =
    parts.length > 0 &&
    parts.every((p) => cmp(p.weight, ZERO) > 0) &&
    cmp(
      parts.reduce((s, p) => add(s, p.weight), ZERO),
      ONE,
    ) === 0;
  if (cost.basisAmount !== null && weightsValid) {
    const basisCents = centsOf(cost.basisAmount);
    const split = largestRemainder(
      basisCents,
      parts.map((p) => ({ key: p.ownerPartyId, weight: { numerator: p.weight.n, denominator: p.weight.d } })),
    );
    for (const p of parts) p.basisCents = split.get(p.ownerPartyId) ?? 0n;
  }
  return {
    acquisition: a,
    componentId: `ACQUISITION:${a.id}`,
    start,
    ownedFrom,
    firstMonth,
    firstYear: firstMonth === null ? yearOfDate(a.contractDate) : yearOfMonth(firstMonth),
    cost,
    reasons,
    flags,
    entry,
    rateEntry,
    shorterLife,
    shorterLifeFrom,
    residual,
    method: methodEntry === undefined ? null : { entry: methodEntry, methodStatus: methodView?.methodStatus ?? null, causes: methodView?.causes ?? null },
    parts,
    release: null,
    computable: assetReasons.length === 0 && reasons.length === 0 && lastMonth !== null && parts.length > 0 && parts.every((p) => p.basisCents !== null),
    monthly,
    bandMonthly,
    lastMonth,
    rates,
  };
}

/**
 * The nominal months of a purchase component (§59A "The arithmetic"): from its first counted month, rate_j / 12 each,
 * capped so the whole never exceeds the basis; the rate of each year with it. Shared by the derivation and the
 * recomputation of a recorded version from its stored inputs (§60), so both run the very same arithmetic.
 */
export function nominalMonths(
  registry: RuleRegistry,
  c: {
    readonly firstMonth: number;
    readonly startYear: number;
    readonly completionYear: number;
    readonly entry: RateEntry | undefined;
    readonly supportedYear: number;
    /** §59G Part 2: from `S` the rest `1 − U` in equal steps through `L`, at the year's rule and band. */
    readonly residual?: { readonly switchMonth: number; readonly lastMonth: number } | null | undefined;
  },
): { monthly: Map<number, Frac>; rates: Map<number, YearRate>; yearsWithoutRule: number[]; lastMonth: number | null } {
  const monthly = new Map<number, Frac>();
  const rates = new Map<number, YearRate>();
  const yearsWithoutRule: number[] = [];
  let lastMonth: number | null = null;
  let done = ZERO;
  // At most 99 years (1/99 is the smallest rate), so a century bounds the walk, past 2100 too (`range.truncated`).
  const residual = c.residual ?? null;
  let spread: Frac | null = null;
  for (let m = c.firstMonth; cmp(done, ONE) < 0 && yearOfMonth(m) <= c.startYear + 100; m++) {
    const year = yearOfMonth(m);
    if (residual !== null && m > residual.lastMonth) break;
    const switched = residual !== null && m >= residual.switchMonth;
    if (switched && spread === null) {
      // §59G Part 2: `U` is the consumed fraction at `S − 1`; each month from `S` takes `(1 − U) / (L − S + 1)`, and a
      // year `12·` that (`annualFraction`, e.g. 63/2200 in §59G's example).
      spread = div(sub(ONE, done), frac(BigInt(residual.lastMonth - residual.switchMonth + 1), 1n));
      rates.delete(year);
    }
    let rate = rates.get(year);
    if (rate === undefined && !rates.has(year)) {
      const band = rateOfYear(registry, year, c.completionYear, switched ? undefined : c.entry);
      const found = band !== undefined && spread !== null ? { ...band, kind: 'SHORTER_USEFUL_LIFE' as const, annual: mul(spread, frac(12n, 1n)) } : band;
      if (found !== undefined) rates.set(year, found);
      rate = found;
      if (found === undefined && year >= c.supportedYear && !yearsWithoutRule.includes(year)) yearsWithoutRule.push(year);
    }
    if (rate === undefined) continue;
    const q = spread !== null ? minF(spread, sub(ONE, done)) : minF(div(rate.annual, frac(12n, 1n)), sub(ONE, done));
    monthly.set(m, q);
    done = add(done, q);
    lastMonth = m;
  }
  return { monthly, rates, yearsWithoutRule, lastMonth };
}
