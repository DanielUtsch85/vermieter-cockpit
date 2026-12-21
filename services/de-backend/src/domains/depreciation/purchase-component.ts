import { ExactDecimal, RoundingMode, centsOf, divideHalfUp, moneyOfCents, type Money } from '../../shared/index.js';
import { ZERO, cmp, monthLabel, monthOf, show, yearOfDate, yearOfMonth, type Frac } from './exact.js';
import { isRateVerified } from './rate.js';
import type { ComponentRate, ComponentYear, Flag, OwnerYear, ScheduleComponent, YearRule } from './schedule-model.js';
import { flagIsOpen, isOpen, mergeOwnerFlags, sortFlags } from './schedule-review.js';
import type { Part, Work } from './purchase-work.js';

/**
 * A purchase component of §59A's response (api-design.md §59A): its rate, its end, its owners and its years with each
 * owner's year rounded once, cumulatively, half-up (P8-D8), `NOT_CALCULABLE` / `PROVISIONAL` / `CALCULATED` with
 * reasons apart from flags. Moved out of `schedule.ts` unchanged (issue #191).
 */

/** The component of §59A's response, its years limited to the range. */
export function componentOf(
  w: Work,
  parts: readonly Part[],
  range: { readonly from: number; readonly to: number },
  assetReasons: readonly Flag[],
): ScheduleComponent {
  const a = w.acquisition;
  const lastYear = w.computable
    ? Math.max(...w.parts.flatMap((p) => [...p.years.entries()].filter(([, v]) => v.months > 0).map(([y]) => y)), w.firstYear)
    : null;
  const lastMonth =
    w.computable && w.lastMonth !== null
      ? Math.max(...w.parts.flatMap((p) => (p.lastDay === null ? [w.lastMonth as number] : [Math.min(w.lastMonth as number, monthOf(p.lastDay))])))
      : null;
  const rateYear = Math.max(w.firstYear, Math.min(range.to, lastYear ?? range.to));
  const yr = w.rates.get(rateYear) ?? [...w.rates.entries()].filter(([y]) => y <= rateYear).pop()?.[1];
  // §59G Part 2: the shorter life's facts (`rate.shorterUsefulLife`), from its `SHORTER_USEFUL_LIFE` flag; `null` without one.
  const shorterFlag = w.flags.find((f) => f.code === 'SHORTER_USEFUL_LIFE');
  const shorterUsefulLife = shorterFlag === undefined ? null : (shorterFlag.details as ComponentRate['shorterUsefulLife']);
  const rate: ComponentRate | null =
    yr === undefined
      ? null
      : yr.kind === 'SHORTER_USEFUL_LIFE' && w.entry !== undefined
        ? {
            kind: 'SHORTER_USEFUL_LIFE',
            band: yr.band.band,
            // The effective rate of the year (`1/n` from the start; the spread's `12·q` from a late evidence), for display.
            ratePercent: percentOf(yr.annual),
            rate: show(yr.annual),
            usefulLifeYears: w.entry.usefulLifeYears,
            legalBasis: yr.band.shorterUsefulLife.legalBasis,
            shorterUsefulLife,
          }
        : {
            kind: 'BAND',
            band: yr.band.band,
            ratePercent: yr.band.ratePercent,
            rate: show(yr.annual),
            usefulLifeYears: null,
            legalBasis: yr.band.legalBasis,
            shorterUsefulLife,
          };
  // §58T: judged on the flags as raised, so a level by state (`ALLOCATION_DEVIATES_FROM_COMPARISON`) counts as decided.
  const componentOpen = w.flags.some(flagIsOpen);
  const reasonsOfComponent = [...assetReasons, ...w.reasons];

  const ownerYearOf = (p: Part, year: number): OwnerYear => {
    const rateOfThisYear = w.rates.get(year);
    const ruleOfYear = rateOfThisYear?.rule;
    if (!w.computable || p.basisCents === null) {
      return {
        ownerPartyId: p.ownerPartyId,
        months: null,
        fraction: null,
        amount: null,
        residualValue: null,
        calculationStatus: 'NOT_CALCULABLE',
        reasons: reasonsOfComponent,
        flags: [],
      };
    }
    if (p.missingFrom !== null && year >= p.missingFrom.year) {
      return {
        ownerPartyId: p.ownerPartyId,
        months: null,
        fraction: null,
        amount: null,
        residualValue: null,
        calculationStatus: 'NOT_CALCULABLE',
        reasons: [{ code: 'DISPOSAL_DATE_MISSING', details: p.missingFrom.details }],
        flags: [],
      };
    }
    // §59G: from a later evidence's year on, nothing (never 0.00) for the whole component under Part 1's guard, or for
    // this owner under Part 2 (the release, the declared AfA); the earlier years stand.
    const stop = w.shorterLifeFrom ?? p.residualStop;
    if (stop !== null && year >= stop.year) {
      return {
        ownerPartyId: p.ownerPartyId,
        months: null,
        fraction: null,
        amount: null,
        residualValue: null,
        calculationStatus: 'NOT_CALCULABLE',
        reasons: stop.reasons,
        flags: [],
      };
    }
    const b = p.basisCents;
    const rounded = (c: Frac) => divideHalfUp(b * c.n, c.d);
    const now = cumulativeOf(p, year);
    const before = cumulativeOf(p, year - 1);
    const y = p.years.get(year);
    const flags: Flag[] = [];
    if (ruleOfYear !== undefined && !isRateVerified(ruleOfYear.parameters, rateOfThisYear?.kind === 'SHORTER_USEFUL_LIFE')) {
      flags.push({ code: 'HISTORICAL_RULE_TO_VERIFY', details: { ruleCode: ruleOfYear.ruleCode, version: ruleOfYear.version } });
    }
    // §59I (Entscheidung des Projektinhabers, 2026-12-15, question 6): a year between the Stichtag and the first open year
    // is closed by the release; the AfA so far stays, and the residual value from the first open year follows it.
    const closed = w.shorterLife.kind === 'FROM_EVIDENCE_YEAR' && w.shorterLife.shorter ? w.shorterLife.closedYears : null;
    if (closed !== null && year >= closed.from && year <= closed.to) {
      flags.push({
        code: 'SHORTER_LIFE_YEAR_CLOSED',
        details: {
          acquisitionId: w.acquisition.id,
          valuationDate: w.shorterLife.kind === 'FROM_EVIDENCE_YEAR' ? w.shorterLife.entry.evidence.valuationDate : null,
          firstOpenYear: closed.firstOpenYear,
        },
      });
    }
    const disposal = p.disposals.get(year);
    if (disposal !== undefined && ruleOfYear !== undefined && !ruleOfYear.parameters.end.disposal.verified)
      flags.push({ code: 'DISPOSAL_YEAR_TO_VERIFY', details: disposal });
    for (const c of p.changes.filter((c) => yearOfDate(c.date) === year && (p.tenureEnd === null || c.date <= p.tenureEnd))) {
      flags.push({ code: 'OWNER_SHARE_CHANGED', details: { date: c.date, from: show(c.from), to: show(c.to) } });
      // §59A amendment (VC-X-108, decided 2026-12-21): a reduction over several purchases, on each purchase component
      // (not on the owner), informative and regardless of `shareReduction.verified`; the dormant flag below stays.
      if (c.split)
        flags.push({ code: 'SHARE_REDUCTION_SPLIT_BY_CONTRACT', details: { date: c.date, from: show(c.from), to: show(c.to), componentIds: c.componentIds } });
      if (c.split && ruleOfYear !== undefined && !ruleOfYear.parameters.shareReduction.verified)
        flags.push({ code: 'SHARE_REDUCTION_SPLIT_TO_VERIFY', details: { date: c.date, from: show(c.from), to: show(c.to), componentIds: c.componentIds } });
    }
    const open = componentOpen || flags.some((f) => isOpen(f.code));
    return {
      ownerPartyId: p.ownerPartyId,
      months: y?.months ?? 0,
      fraction: y === undefined || y.months === 0 ? null : show(y.fraction),
      amount: moneyOfCents(rounded(now) - rounded(before)),
      residualValue: moneyOfCents(b - rounded(now)),
      calculationStatus: open ? 'PROVISIONAL' : 'CALCULATED',
      reasons: [],
      flags: sortFlags(flags),
    };
  };
  const listedIn = (p: Part, year: number) => {
    if (!w.computable) return true;
    if (!p.hasTenure) return false;
    const end = p.lastDay === null ? (lastYear as number) : Math.min(lastYear as number, yearOfDate(p.lastDay));
    return year >= w.firstYear && year <= end;
  };

  const yearsTo = w.computable ? Math.min(range.to, lastYear as number) : range.to;
  const years: ComponentYear[] = [];
  for (let year = Math.max(range.from, w.firstYear); year <= yearsTo; year++) {
    const owners = parts.filter((p) => listedIn(p, year)).map((p) => ownerYearOf(p, year));
    const yr = w.rates.get(year);
    const rule: YearRule | null = (() => {
      if (yr !== undefined) return { ruleCode: yr.rule.ruleCode, version: yr.rule.version, band: yr.band.band, legalBasis: yr.band.legalBasis };
      return null;
    })();
    const notCalculable = owners.some((o) => o.calculationStatus === 'NOT_CALCULABLE') || !w.computable;
    const sumOf = (values: readonly bigint[]) => moneyOfCents(values.reduce((s, v) => s + v, 0n));
    // The component's cumulative and residual value are over every part, also a part already sold (its residual stays).
    const known =
      w.computable &&
      (w.shorterLifeFrom === null || w.shorterLifeFrom.year > year) &&
      parts.every(
        (p) => p.basisCents !== null && (p.missingFrom === null || p.missingFrom.year > year) && (p.residualStop === null || p.residualStop.year > year),
      );
    const cumulativeCents = known ? parts.map((p) => divideHalfUp((p.basisCents as bigint) * cumulativeOf(p, year).n, cumulativeOf(p, year).d)) : null;
    years.push({
      year,
      rule,
      // §59G: the year's rate (`BAND` before the switch, `SHORTER_USEFUL_LIFE` from it) and its exact annual fraction.
      rate: yr === undefined ? null : { kind: yr.kind, annualFraction: show(yr.annual) },
      months: w.computable ? countMonths(w, year) : null,
      amount: notCalculable ? null : sumOf(owners.map((o) => centsOf(o.amount as Money))),
      cumulative: notCalculable || cumulativeCents === null ? null : sumOf(cumulativeCents),
      residualValue: notCalculable || cumulativeCents === null ? null : sumOf(parts.map((p, i) => (p.basisCents as bigint) - (cumulativeCents[i] as bigint))),
      calculationStatus: notCalculable
        ? 'NOT_CALCULABLE'
        : owners.some((o) => o.calculationStatus === 'PROVISIONAL') || componentOpen
          ? 'PROVISIONAL'
          : 'CALCULATED',
      reasons: notCalculable ? mergeOwnerFlags(owners.map((o) => ({ ownerPartyId: o.ownerPartyId, flags: o.reasons }))) : [],
      owners,
      notOwned: null,
      flags: mergeOwnerFlags(owners.map((o) => ({ ownerPartyId: o.ownerPartyId, flags: o.flags }))),
    });
  }

  return {
    componentId: w.componentId,
    kind: 'ACQUISITION',
    acquisitionId: a.id,
    acquisitionStatus: a.status,
    status: w.computable ? 'COMPUTABLE' : 'NOT_COMPUTABLE',
    reasons: w.reasons,
    method:
      w.method === null
        ? null
        : {
            consideration: w.method.entry.consideration,
            method: w.method.entry.method,
            specialDepreciation: w.method.entry.specialDepreciation,
            subsidiesReceived: w.method.entry.subsidiesReceived,
            newBuildingByConversion: w.method.entry.newBuildingByConversion,
            otherSpecialCase: w.method.entry.otherSpecialCase,
            otherSpecialCaseNote: w.method.entry.otherSpecialCaseNote,
            reviewState: w.method.entry.reviewState,
            advisorPartyId: w.method.entry.advisorPartyId,
            notes: w.method.entry.notes,
            methodStatus: w.method.methodStatus,
            causes: w.method.causes,
          },
    basis: {
      amount: w.cost.basisAmount,
      purchasePrice: w.cost.purchasePrice,
      acquisitionCosts: w.cost.acquisitionCosts,
      excludedCosts: w.cost.excludedCosts,
      unclassifiedCosts: w.cost.unclassifiedCosts,
      amountWithUnclassified: w.cost.basisAmountWithUnclassified,
      allocationId: a.allocation?.id ?? null,
      allocationMethod: a.allocation?.method ?? null,
      allocationReviewState: a.allocation?.reviewState ?? null,
      totalAllocableAmount: a.allocation?.totalAllocableAmount ?? null,
      buildingAmount: a.allocation?.buildingAmount ?? null,
    },
    start:
      w.start === null || w.firstMonth === null
        ? null
        : {
            date: w.start,
            dateSource: 'ECONOMIC_TRANSFER_DATE',
            month: monthLabel(monthOf(w.start)),
            firstYearMonths: yearOfMonth(w.firstMonth) === yearOfDate(w.start) ? 12 - (w.firstMonth % 12) : 0,
          },
    rate,
    // §59G: the end of a component not computed from a later evidence's year (Part 1's guard, or an owner stopped under
    // Part 2) is not known.
    end:
      lastYear === null || lastMonth === null || w.shorterLifeFrom !== null || parts.some((p) => p.residualStop !== null)
        ? null
        : { lastYear, lastMonth: monthLabel(lastMonth) },
    owners: parts.map((p) => ({
      ownerPartyId: p.ownerPartyId,
      ownershipId: p.ownershipId,
      share: show(p.share),
      shareBefore: show(p.shareBefore),
      acquiredShare: show(p.acquired),
      weight: show(p.weight),
      basis: p.basisCents === null ? null : moneyOfCents(p.basisCents),
      tenure: { from: w.start, lastDay: p.lastDay, lastDaySource: p.lastDaySource },
    })),
    years,
    flags: sortFlags(w.flags),
  };
}

/** The exact cumulative share of the basis to the end of `year` (0 before the first year, the last value after). */
function cumulativeOf(p: Part, year: number): Frac {
  let value = ZERO;
  for (const [y, v] of [...p.years.entries()].sort(([x], [z]) => x - z)) if (y <= year) value = v.cumulative;
  return value;
}

function countMonths(w: Work, year: number): number {
  let months = 0;
  for (const m of w.monthly.keys()) if (yearOfMonth(m) === year && cmp(w.monthly.get(m) as Frac, ZERO) > 0) months++;
  return months;
}

/** An exact annual fraction as a percentage, half-even to four places (`1/33` → `3.0303`); for display only. */
function percentOf(annual: Frac): string {
  return ExactDecimal.of(String(annual.n * 100n))
    .dividedBy(ExactDecimal.of(String(annual.d)), 4, RoundingMode.HALF_EVEN)
    .toFixed(4);
}
