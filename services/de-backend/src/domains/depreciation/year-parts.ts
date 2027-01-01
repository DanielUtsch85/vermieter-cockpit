import { centsOf, divideHalfUp, type BusinessDate, type Money } from '../../shared/index.js';
import type { PerformanceProgress } from './capitalized-item.js';
import { ONE, ZERO, frac, sub, yearOfDate, type Frac } from './exact.js';
import type { SpansYearEndParameters } from './rules/de-afa-building-linear.js';

/**
 * §59F amendment (VC-X-110, E1): a building item whose work spans a year end, split into one part per year of origin by
 * the evidenced cumulative state on each 31 December (api-design.md §59F "Amendment: work across a year end", rule items
 * 1–5 and 13). DE never estimates a point: a year end without an evidenced point keeps the item not computable.
 */

/** One year of the item: its year, the point's day (`until` for the last), the year's share `cₖ − cₖ₋₁` and `cₖ`. */
export interface YearShare {
  readonly year: number;
  readonly through: BusinessDate;
  readonly share: Frac;
  readonly cumulative: Frac;
}

export type YearPlan =
  /** Item 1: an evidenced point on every 31 December the period spans. */
  | { readonly kind: 'PARTS'; readonly years: readonly YearShare[]; readonly amountUsed: Money }
  /** Item 5: a year end without an evidenced point (an estimated one listed in `estimatedYearEnds` as well). */
  | { readonly kind: 'MISSING'; readonly missingYearEnds: readonly BusinessDate[]; readonly estimatedYearEnds: readonly BusinessDate[] }
  /**
   * Item 13: a partially treated item whose window's end `W` Taxation could not identify (it normalises every other one to
   * its capitalised part, `capitalizedPerformanceOf`; open question 8, decided 2026-12-20), or a split at the transfer
   * date whose `S − 1` or `W` it could not identify (VC-X-163, rule item 2): not computed.
   */
  | { readonly kind: 'PARTIAL' };

/** The 31 December of each year from `from`'s to the one before `until`'s (`D₀ … Dₙ₋₁`). */
export function yearEndsOf(from: BusinessDate, until: BusinessDate, pointDay: SpansYearEndParameters['pointDay']): BusinessDate[] {
  const ends: BusinessDate[] = [];
  for (let y = yearOfDate(from); y < yearOfDate(until); y++) ends.push(`${y}-${pointDay}` as BusinessDate);
  return ends;
}

/** Items 1, 2, 5 and 13: the year shares of a period across a year end, or why there are none. */
export function yearPlanOf(
  performance: { readonly from: BusinessDate; readonly until: BusinessDate },
  progress: PerformanceProgress | null | undefined,
  parameters: SpansYearEndParameters,
): YearPlan {
  if (progress?.partial === true) return { kind: 'PARTIAL' };
  const ends = yearEndsOf(performance.from, performance.until, parameters.pointDay);
  const points = progress?.points ?? [];
  // `NOT_EVIDENCED`: an estimated point is never the state at 31 December (239-1); it is listed as estimated.
  const evidenced = progress === null || progress === undefined || progress.estimated ? [] : points;
  const missing = ends.filter((d) => !evidenced.some((p) => p.through === d));
  if (missing.length > 0 || progress === null || progress === undefined) {
    const estimated = progress?.estimated === true ? missing.filter((d) => points.some((p) => p.through === d)) : [];
    return { kind: 'MISSING', missingYearEnds: missing, estimatedYearEnds: estimated };
  }
  const used = centsOf(progress.amountUsed);
  const years: YearShare[] = [];
  let before = ZERO;
  for (const [k, through] of ends.entries()) {
    const point = evidenced.find((p) => p.through === through) as { readonly amount: Money };
    const cumulative = frac(centsOf(point.amount), used);
    years.push({ year: yearOfDate(performance.from) + k, through, share: sub(cumulative, before), cumulative });
    before = cumulative;
  }
  years.push({ year: yearOfDate(performance.until), through: performance.until, share: sub(ONE, before), cumulative: ONE });
  return { kind: 'PARTS', years, amountUsed: progress.amountUsed };
}

/**
 * Item 3: an owner part's basis `b` per year, `Bₖ = b × cₖ` rounded half-up to the cent and cumulative (`Bₙ = b`), the
 * part of a year `Bₖ − Bₖ₋₁`; a refund (negative `b`) rounded on its absolute value with the sign restored. The parts
 * sum to `b` exactly; a 0.00 part stays in the list (the caller drops it).
 */
export function splitBasis(basisCents: bigint, years: readonly Pick<YearShare, 'cumulative'>[]): bigint[] {
  const sign = basisCents < 0n ? -1n : 1n;
  const b = basisCents * sign;
  const out: bigint[] = [];
  let before = 0n;
  for (const [k, y] of years.entries()) {
    const cumulative = k === years.length - 1 ? b : divideHalfUp(b * y.cumulative.n, y.cumulative.d);
    out.push((cumulative - before) * sign);
    before = cumulative;
  }
  return out;
}
