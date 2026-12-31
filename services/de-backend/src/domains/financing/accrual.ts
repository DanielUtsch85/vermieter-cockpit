import type { BusinessDate } from '../../shared/index.js';

/**
 * VC-X-164 rule 3 (api/financing.md §41, amendment of 2026-12-31; Entscheidung des Projektinhabers, 2026-12-31,
 * question 1 (a)): the interest of an interval with special repayments in it, day-exact under the German 30/360 from
 * their value dates. Rates in thousandths of a percent, amounts in cents, as `periodInterest` (terms.ts).
 */

/**
 * The interest of an interval of `months` months with special repayments in it (VC-X-164 rule 3, Entscheidung des
 * Projektinhabers, 2026-12-31, question 1 (a)): day-exact under 30/360, `D = 30 × months` days; each segment of `accrual`
 * bears interest on its balance for its days, `balance` the rest of the interval;
 * `round_half_up((Σ bₖ × dₖ + balance × (D − Σ dₖ)) × rate / 360)` in one rounding. Without segments it is exactly
 * `periodInterest`.
 */
export function accruedInterest(accrual: readonly AccrualSegment[], balance: bigint, rate: bigint, months: number): bigint {
  const total = BigInt(30 * months);
  let used = 0n;
  let weighted = 0n;
  for (const segment of accrual) {
    weighted += segment.balance * BigInt(segment.days);
    used += BigInt(segment.days);
  }
  const numerator = (weighted + balance * (total - used)) * rate;
  const denominator = 36_000_000n; // 100 (percent) × 1000 (thousandths) × 360 (days)
  return (2n * numerator + denominator) / (2n * denominator);
}

/** A part of an interval before a special repayment's value date (VC-X-164 rule 3): its balance for its 30/360 days. */
export interface AccrualSegment {
  /** Cents. */
  readonly balance: bigint;
  readonly days: number;
}

/**
 * The German 30/360 day count from `from` to `to` (VC-X-164 rule 3): each month 30 days, the 31st and the last day of
 * February counted as day 30.
 */
export function days360(from: BusinessDate, to: BusinessDate): number {
  const parts = (date: BusinessDate) => {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number];
    const lastOfFebruary = m === 2 && new Date(Date.UTC(y, 2, 0)).getUTCDate() === d;
    return { y, m, d: lastOfFebruary ? 30 : Math.min(d, 30) };
  };
  const a = parts(from);
  const b = parts(to);
  return (b.y - a.y) * 360 + (b.m - a.m) * 30 + (b.d - a.d);
}
