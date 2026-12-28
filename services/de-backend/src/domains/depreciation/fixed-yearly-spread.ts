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
 * full sums to `R` exactly. A remainder of the opposite sign to `R` is never shown silently (edge case 4): it throws.
 */
export function fixedYearlyAmounts(valueCents: bigint, months: number, yearFractions: ReadonlyMap<number, Frac>): Map<number, bigint> {
  if (months < 1) throw new Error(`VC-X-150: a spread needs at least one month (got ${months})`);
  const n = BigInt(months);
  const share = (f: Frac) => divideHalfUp(valueCents * f.n, f.d * n);
  const years = [...yearFractions.keys()].sort((a, b) => a - b);
  const held = years.filter((y) => cmp(yearFractions.get(y) as Frac, ZERO) > 0);
  const last = held[held.length - 1];
  const total = share(years.reduce((sum, y) => add(sum, yearFractions.get(y) as Frac), ZERO));
  const amounts = new Map<number, bigint>();
  let shown = 0n;
  for (const year of years) {
    if (year !== last) {
      const amount = share(yearFractions.get(year) as Frac);
      amounts.set(year, amount);
      shown += amount;
      continue;
    }
    const remainder = total - shown;
    if ((valueCents >= 0n && remainder < 0n) || (valueCents < 0n && remainder > 0n)) {
      throw new Error(`VC-X-150: the remainder of the last year ${year} (${remainder} cents) has the opposite sign to the value spread (${valueCents} cents)`);
    }
    amounts.set(year, remainder);
    shown += remainder;
  }
  return amounts;
}
