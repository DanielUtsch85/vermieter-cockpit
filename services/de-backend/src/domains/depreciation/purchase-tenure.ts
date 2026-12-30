import { ownershipStart } from '../acquisition/index.js';
import { addDays, centsOf, divideHalfUp, type BusinessDate, type RuleVersion } from '../../shared/index.js';
import { continuousOwners } from '../ownership/index.js';
import { ONE, ZERO, add, byText, cmp, div, firstDay, frac, lastDayOf, maxDate, mul, show, yearOfDate, yearOfMonth, type Frac } from './exact.js';
import type { BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import type { ScheduleAcquisition, ScheduleInput, ScheduleOwnership } from './schedule-model.js';
import { heldOn, type ClosedSeries, type Part, type Work } from './purchase-work.js';
import { releaseBlockOf } from './release-values.js';
import { heldAtSwitch, residualStopOf } from './residual-value.js';
import { fixedYearlyAmounts } from './fixed-yearly-spread.js';
import { declaredAfaOf } from './shorter-life.js';

/**
 * The owners' tenure in the purchase components (api-design.md §59A, §28.1A; P8-D8, P8-D9): the still-held fraction
 * over all of a Party's components, a reduced share, the end of the tenure with its cut-off (the buyer's transfer
 * date) and the disposal year's months, and `OWNER_WITHOUT_ACQUISITION`. Moved out of `schedule.ts` unchanged
 * (issue #191).
 */

/** A Party's held and covered share from a day on (`OWNER_WITHOUT_ACQUISITION`). */
export type CoverageStep = { date: BusinessDate; held: Frac; covered: Frac };

/** Days on which a held share or a component start can change something, for one Party. */
function eventDays(rows: readonly ScheduleOwnership[], starts: readonly BusinessDate[]): BusinessDate[] {
  const days = new Set<BusinessDate>(starts);
  for (const r of rows) {
    days.add(r.validFrom);
    if (r.validUntil !== null) days.add(addDays(r.validUntil, 1));
  }
  return [...days].sort(byText);
}

/** The cut-off of a disposal on `day` (the first day the Party no longer holds it): a `CONFIRMED` purchase from it on that day. */
function buyerOn(acquisitions: readonly ScheduleAcquisition[], seller: string, day: BusinessDate): ScheduleAcquisition | undefined {
  return acquisitions.find((a) => a.status === 'CONFIRMED' && a.sellerPartyIds.includes(seller) && ownershipStart(a) === day);
}

/** The tenure and the still-held fraction per Party, over all its components at once; the coverage per Party. */
export function walkTenures(parties: readonly string[], works: readonly Work[], rowsOf: (partyId: string) => ScheduleOwnership[]): Map<string, CoverageStep[]> {
  const coverage = new Map<string, { date: BusinessDate; held: Frac; covered: Frac }[]>();
  for (const partyId of parties) {
    const rows = rowsOf(partyId);
    const mine = works.flatMap((w) => w.parts.filter((p) => p.ownerPartyId === partyId).map((p) => ({ w, p })));
    for (const { w, p } of mine) {
      const tenure = continuousOwners(
        rows.map((r) => ({ id: r.id, partyId: r.partyId, validFrom: r.validFrom, validUntil: r.validUntil })),
        w.ownedFrom,
      ).find(() => true);
      p.hasTenure = tenure !== undefined;
      p.tenureEnd = tenure?.validUntil ?? null;
    }
    const f = new Map<Part, Frac>();
    const steps: { date: BusinessDate; held: Frac; covered: Frac }[] = [];
    let heldBefore = ZERO;
    for (const day of eventDays(
      rows,
      mine.map(({ w }) => w.ownedFrom),
    )) {
      const held = heldOn(rows, day);
      for (const { w, p } of mine) if (w.ownedFrom === day && p.hasTenure) f.set(p, ONE);
      const active = mine.filter(({ w, p }) => p.hasTenure && w.ownedFrom <= day && (p.tenureEnd === null || day <= p.tenureEnd));
      const attributed = active.reduce((sum, { p }) => add(sum, mul(cmp(p.acquired, ZERO) > 0 ? p.acquired : ZERO, f.get(p) ?? ZERO)), ZERO);
      if (cmp(held, attributed) < 0 && cmp(attributed, ZERO) > 0) {
        // A share reduced within the tenure: every component the Party holds that day falls pro rata (§28.1A).
        const factor = div(held, attributed);
        const componentIds = active.map(({ w }) => w.componentId);
        for (const { p } of active) {
          const next = mul(f.get(p) ?? ZERO, factor);
          f.set(p, next);
          p.changes.push({ date: day, f: next, from: heldBefore, to: held, split: active.length > 1, componentIds });
        }
      }
      const covered = active.reduce((sum, { p }) => add(sum, mul(cmp(p.acquired, ZERO) > 0 ? p.acquired : ZERO, f.get(p) ?? ZERO)), ZERO);
      steps.push({ date: day, held, covered });
      heldBefore = held;
    }
    coverage.set(partyId, steps);
  }
  return coverage;
}

/** Per owner part: the cut-off, the months and the exact cumulative AfA (§59A "Per owner"). */
export function walkOwnerMonths(
  input: Pick<ScheduleInput, 'acquisitions'>,
  works: readonly Work[],
  latest: RuleVersion<BuildingLinearParameters> | undefined,
): void {
  for (const w of works) {
    const { start, firstMonth } = w;
    if (w.lastMonth === null || start === null || firstMonth === null) continue;
    const parameters = (w.rates.get(w.firstYear) ?? [...w.rates.values()][0])?.rule.parameters ?? latest?.parameters;
    const disposal = parameters?.end.disposal;
    const endMonthCounts = disposal?.endMonthCounts ?? true;
    for (const p of w.parts) {
      if (!p.hasTenure) continue;
      const missing = (day: BusinessDate, buyer: ScheduleAcquisition | undefined) => {
        const year = yearOfDate(addDays(day, -1));
        if (p.missingFrom === null || year < p.missingFrom.year) {
          p.missingFrom = { year, details: { validUntil: addDays(day, -1), buyerAcquisitionId: buyer?.id ?? null } };
        }
      };
      const cutOff = (day: BusinessDate): boolean => {
        const buyer = buyerOn(input.acquisitions, p.ownerPartyId, day);
        if (buyer === undefined || buyer.economicTransferDate === null) {
          missing(day, buyer);
          return false;
        }
        return true;
      };
      if (p.tenureEnd !== null) {
        const after = addDays(p.tenureEnd, 1);
        p.lastDay = p.tenureEnd;
        p.lastDaySource = cutOff(after) ? 'BUYER_ECONOMIC_TRANSFER_DATE' : 'VALID_UNTIL';
      }
      const reductions = p.changes.filter((c) => p.tenureEnd === null || c.date <= p.tenureEnd);
      const reducedWithCutOff = reductions.filter((c) => cutOff(c.date));
      const fractionOn = (day: BusinessDate): Frac => {
        if (day < start || (p.lastDay !== null && day > p.lastDay)) return ZERO;
        let value = ONE;
        for (const c of p.changes) if (c.date <= day) value = c.f;
        return value;
      };
      const fractionAt = (m: number) => (endMonthCounts ? fractionOn(maxDate(firstDay(m), start)) : fractionOn(lastDayOf(m)));
      p.fractionAt = fractionAt;
      // §59G Part 2: a part held in full at the switch spreads its carried-forward residual value; the owner is then
      // judged (release, declared AfA), and a part not released keeps its years before `YE` only.
      const spread =
        w.residual !== null && p.basisCents !== null && heldAtSwitch(fractionAt, w.residual.switchMonth) === 'FULL'
          ? { switchMonth: w.residual.switchMonth, basisCents: p.basisCents }
          : undefined;
      // §59K (VC-X-160): an entry from the start with closed years: the owner's declared AfA through `O − 1` picks the
      // series its closed years show (`1/n` from the start, or the band); the residual at `S` follows from it.
      const declared = w.entry === undefined || w.residual === null ? undefined : declaredAfaOf(w.entry, p.ownerPartyId, w.residual.fromYear);
      p.closedSeries =
        spread !== undefined && w.residual?.fromStart === true
          ? closedSeriesOf(w, fractionAt, spread.basisCents, spread.switchMonth, declared === undefined ? undefined : centsOf(declared.amount))
          : null;
      accumulateMonths(monthsOf(w, p), p, fractionAt, spread);
      const legalBasis = disposal?.legalBasis ?? null;
      const noteDisposal = (lastDay: BusinessDate) => {
        const year = yearOfDate(lastDay);
        p.disposals.set(year, { lastDay, months: p.years.get(year)?.months ?? 0, endMonthCounts, legalBasis });
      };
      if (p.lastDaySource === 'BUYER_ECONOMIC_TRANSFER_DATE' && p.lastDay !== null) noteDisposal(p.lastDay);
      for (const c of reducedWithCutOff) noteDisposal(addDays(c.date, -1));
    }
    // §59I amendment (VC-X-111): the release block needs every part's months, and each owner's reasons need the block.
    w.release = releaseBlockOf(w, parameters?.shorterUsefulLife);
    for (const p of w.parts) if (p.hasTenure) p.residualStop = residualStopOf(w, p, parameters);
  }
}

/** The first day of `year` on which the Party holds more than its components cover (`OWNER_WITHOUT_ACQUISITION`). */
export function uncoveredIn(steps: readonly { date: BusinessDate; held: Frac; covered: Frac }[], year: number) {
  const start = `${year}-01-01` as BusinessDate;
  const end = `${year}-12-31` as BusinessDate;
  const inYear = steps.filter((s, i) => s.date <= end && (s.date >= start || (steps[i + 1]?.date ?? '9999-12-31') > start));
  const gap = inYear.find((s) => cmp(s.held, s.covered) > 0);
  return gap === undefined ? undefined : { from: maxDate(gap.date, start), heldShare: show(gap.held), coveredShare: show(gap.covered) };
}

/**
 * §59K rule 3 (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B3 and the follow-up on question 3): an owner's
 * AfA through `O − 1` under the two permissible series, `round(b_i · C_i(S − 1))` from the walked months weighted by the
 * still-held fraction (the owner's own cumulative, edge case 6), and the series the stored cumulative declared AfA equals
 * to the cent (`null`: neither, or none recorded). The `1/n` series is tried first; the two differ whenever the life is
 * shorter. Shared by the derivation and the recomputation of a recorded version (§60), which reads the stored amount.
 */
export function closedSeriesOf(
  w: Pick<Work, 'firstMonth' | 'monthly' | 'bandMonthly'>,
  fractionAt: (m: number) => Frac,
  basisCents: bigint,
  switchMonth: number,
  declaredCents: bigint | undefined,
): ClosedSeries {
  const through = (monthly: ReadonlyMap<number, Frac>) => {
    let cumulative = ZERO;
    for (let m = w.firstMonth ?? switchMonth; m < switchMonth; m++) cumulative = add(cumulative, mul(fractionAt(m), monthly.get(m) ?? ZERO));
    return basisCents === 0n ? 0n : divideHalfUp(basisCents * cumulative.n, cumulative.d);
  };
  const reciprocalCents = through(w.monthly);
  const bandCents = through(w.bandMonthly ?? w.monthly);
  const matched = declaredCents === undefined ? null : declaredCents === reciprocalCents ? 'RECIPROCAL' : declaredCents === bandCents ? 'BAND' : null;
  return { reciprocalCents, bandCents, matched };
}

/** §59K: the nominal months a part's years follow: the band-rate series for an owner whose declared AfA matched it. */
export const monthsOf = (w: Pick<Work, 'firstMonth' | 'lastMonth' | 'monthly' | 'bandMonthly'>, p: Pick<Part, 'closedSeries'>) => ({
  firstMonth: w.firstMonth,
  lastMonth: w.lastMonth,
  monthly: p.closedSeries?.matched === 'BAND' && w.bandMonthly !== null ? w.bandMonthly : w.monthly,
});

/**
 * A purchase part's months (§59A "Per owner"): the counted months, the last counted month's fraction and the exact
 * cumulative share of the basis per year, from the component's nominal months and the part's still-held fraction.
 * Shared by the derivation and the recomputation of a recorded version (§60).
 */
export function accumulateMonths(
  w: Pick<Work, 'firstMonth' | 'lastMonth' | 'monthly'>,
  p: Pick<Part, 'years'>,
  fractionAt: (m: number) => Frac,
  /**
   * §59G Part 2 (open question 3, decided 2026-11-02): from `S` the owner's carried-forward residual value
   * `R_i = b_i − round(b_i · C_i(S − 1))` (the Restbuchwert shown, no retroactive change by a new rounding) is spread
   * over the months through the component's last month `L`, each weighted by the still-held fraction. §59I amendment
   * (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28, #683): each year shows the fixed amount
   * `round(R_i × Σ f ÷ N)` and the last held year the remainder (`fixedYearlyAmounts`); a year's months share its amount
   * by their fractions, so only the year ends are exact cents.
   */
  spread?: { readonly switchMonth: number; readonly basisCents: bigint },
): void {
  if (w.firstMonth === null || w.lastMonth === null) return;
  const lastMonth = w.lastMonth;
  let cumulative = ZERO;
  // §59I amendment (VC-X-150): from `S` the owner's years show fixed amounts, the remainder in the last held year.
  let plan: { shown: bigint; b: bigint; amounts: Map<number, bigint>; fractions: Map<number, Frac>; before: Map<number, bigint> } | null = null;
  let heldInYear = ZERO;
  for (let m = w.firstMonth; m <= lastMonth; m++) {
    const f = fractionAt(m);
    if (spread !== undefined && m >= spread.switchMonth) {
      if (plan === null) {
        const b = spread.basisCents;
        // `R_i = b_i − round(b_i · C_i(S − 1))`, the Restbuchwert shown (§59G open question 3): the years before keep
        // their own exact cumulative; every year from `year(S)` then rounds to `shown + Σ` the fixed amounts exactly.
        const shown = b === 0n ? 0n : divideHalfUp(b * cumulative.n, cumulative.d);
        const fractions = new Map<number, Frac>();
        for (let k = spread.switchMonth; k <= lastMonth; k++) fractions.set(yearOfMonth(k), add(fractions.get(yearOfMonth(k)) ?? ZERO, fractionAt(k)));
        const amounts = fixedYearlyAmounts(b - shown, lastMonth - spread.switchMonth + 1, fractions);
        const before = new Map<number, bigint>();
        let sum = shown;
        for (const [year, amount] of [...amounts.entries()].sort(([x], [y]) => x - y)) {
          before.set(year, sum);
          sum += amount;
        }
        plan = { shown, b, amounts, fractions, before };
      }
      const year = yearOfMonth(m);
      if (m === spread.switchMonth || yearOfMonth(m - 1) !== year) heldInYear = ZERO;
      heldInYear = add(heldInYear, f);
      const inYear = plan.fractions.get(year) ?? ZERO;
      const amount = plan.amounts.get(year) ?? 0n;
      const partial = cmp(inYear, ZERO) > 0 ? mul(frac(amount, 1n), div(heldInYear, inYear)) : ZERO;
      cumulative = plan.b === 0n ? cumulative : add(frac(plan.before.get(year) ?? plan.shown, plan.b), div(partial, frac(plan.b, 1n)));
    } else {
      cumulative = add(cumulative, mul(f, w.monthly.get(m) ?? ZERO));
    }
    const year = yearOfMonth(m);
    const seen = p.years.get(year) ?? { months: 0, fraction: ZERO, cumulative: ZERO };
    p.years.set(year, cmp(f, ZERO) > 0 ? { months: seen.months + 1, fraction: f, cumulative } : { ...seen, cumulative });
  }
}
