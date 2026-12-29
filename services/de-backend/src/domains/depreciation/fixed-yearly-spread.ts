import { divideHalfUp } from '../../shared/index.js';
import { ZERO, add, cmp, type Frac } from './exact.js';

/**
 * §59I "Amendment: the yearly amount of the residual spread" (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28,
 * Punkt 3 and #683): the yearly amounts of a value `R` (an owner part's carried-forward residual value `R_i`, or a later
 * cost's part `K_i` over the remaining useful life, rule 8) spread over `N` months through `L`.
 *
 * `yearFractions` holds per year the sum of the months' held fractions `Σ f(m)` from the spread's first month through
 * `L` (12 for a full year held in full). A year shows `round(R × Σ f ÷ N)`, half-up to the cent (rules 1 and 3); the
 * last year with a held month takes the remainder to `round(R × Σ_all f ÷ N)` (rules 2, 4 and 5), so a part held in
 * full sums to `R` exactly.
 *
 * VC-X-162 (Entscheidung des Projektinhabers, 2026-12-29, A2): when the half-up amounts would leave the last year a
 * remainder of the opposite sign to `R` (a tiny `R` over many months, e.g. 0.39 over 282 months), every year other than the
 * last shows `R × Σ f ÷ N` rounded toward zero to the cent instead („A = floor auf den Cent“). The sum of those amounts never
 * exceeds the total in magnitude, so the remainder of the last year then never has the opposite sign; there is no error
 * path. The guard below only states that invariant.
 */
export function fixedYearlyAmounts(valueCents: bigint, months: number, yearFractions: ReadonlyMap<number, Frac>): Map<number, bigint> {
  if (months < 1) throw new Error(`VC-X-150: a spread needs at least one month (got ${months})`);
  const n = BigInt(months);
  const years = [...yearFractions.keys()].sort((a, b) => a - b);
  const held = years.filter((y) => cmp(yearFractions.get(y) as Frac, ZERO) > 0);
  const last = held[held.length - 1];
  const all = years.reduce((sum, y) => add(sum, yearFractions.get(y) as Frac), ZERO);
  const total = divideHalfUp(valueCents * all.n, all.d * n);
  const halfUp = spread(years, last, total, (f) => divideHalfUp(valueCents * f.n, f.d * n), yearFractions);
  const amounts = oppositeSign(valueCents, halfUp.remainder) ? spread(years, last, total, (f) => (valueCents * f.n) / (f.d * n), yearFractions) : halfUp;
  if (oppositeSign(valueCents, amounts.remainder)) {
    throw new Error(`VC-X-162: the remainder of the last year (${amounts.remainder} cents) has the opposite sign to the value spread (${valueCents} cents)`);
  }
  return amounts.amounts;
}

const oppositeSign = (value: bigint, remainder: bigint) => (value >= 0n && remainder < 0n) || (value < 0n && remainder > 0n);

/** Every year but `last` shows `share(Σ f)`; `last` takes the remainder to `total` (`bigint` division truncates toward zero). */
function spread(
  years: readonly number[],
  last: number | undefined,
  total: bigint,
  share: (f: Frac) => bigint,
  yearFractions: ReadonlyMap<number, Frac>,
): { amounts: Map<number, bigint>; remainder: bigint } {
  const amounts = new Map<number, bigint>();
  let shown = 0n;
  let remainder = 0n;
  for (const year of years) {
    if (year !== last) {
      const amount = share(yearFractions.get(year) as Frac);
      amounts.set(year, amount);
      shown += amount;
      continue;
    }
    remainder = total - shown;
    amounts.set(year, remainder);
    shown += remainder;
  }
  return { amounts, remainder };
}
