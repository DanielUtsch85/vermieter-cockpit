import { centsOf, divideHalfUp, moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import type { AnschaffungsnaheCheck } from './anschaffungsnahe.js';

/**
 * §58Y Part B (VC-X-99 P4; Entscheidung des Projektinhabers, 2026-12-13: „informativ ab 12 % der Vergleichsbasis, mit
 * einem Satz zu § 175 AO; keine Zahl ändert sich“; 2026-12-14, question 4: a constant in the code, not a parameter of
 * `DE_ANSCHAFFUNGSNAHE@1`). The pre-warning decides nothing: it is a check flag, and check flags never enter `review`.
 */
export const ANSCHAFFUNGSNAHE_PRE_WARNING_PERCENT = 12;

export const ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD = 'ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD';

/** VC-X-56 (§58M Amendment item 16; D4 „Text angleichen“, Entscheidung des Projektinhabers, 2026-12-20, question 12). */
export const PRE_WARNING_NOTE =
  'Above 15 % within the window, all maintenance costs of the window, including the share paid from the Hausgeld, become acquisition-related production costs: the deductions of the years already assessed are reversed under § 175 Abs. 1 Satz 1 Nr. 2 AO (rückwirkendes Ereignis), and the AfA of the following years is rebuilt.';

export interface PreWarningDetails {
  readonly acquisitionId: string;
  readonly preWarningPercent: number;
  readonly thresholdPercent: number;
  readonly percentOfBasis: string | null;
  readonly percentOfBasisUpper: string | null;
  readonly remainingToThreshold: Money;
  readonly windowUntil: BusinessDate;
  readonly note: string;
}

export interface PreWarningInput {
  readonly acquisitionId: string;
  readonly status: string;
  readonly notComputableReason: string | null;
  /** The lower bound of the basis in cents; `null` when the check has no basis (`basisAmount` `null`). */
  readonly basisCents: bigint | null;
  readonly sumUpperCents: bigint;
  /** The acquired share `n / d`. */
  readonly n: bigint;
  readonly d: bigint;
  readonly thresholdPercent: number;
  readonly percentOfBasis: string | null;
  readonly percentOfBasisUpper: string | null;
  readonly windowUntil: BusinessDate | null;
}

/**
 * §58Y Part B rules 2 and 3: only with a basis, only while the upper bound is not above 15 % of the lower basis
 * (`NOT_ABOVE_THRESHOLD`, or `NOT_COMPUTABLE` with `SOURCES_OUTSIDE_SEARCH_RANGE` alone), and once the upper bound of
 * the attributable sum reaches 12 % of the lower basis. The remainder is the exact threshold rounded down to the cent
 * minus the upper bound, never below 0.
 */
export function preWarningOf(i: PreWarningInput): PreWarningDetails | null {
  if (i.basisCents === null || i.basisCents <= 0n || i.windowUntil === null) return null;
  const notAbove = i.status === 'NOT_ABOVE_THRESHOLD' || (i.status === 'NOT_COMPUTABLE' && i.notComputableReason === 'SOURCES_OUTSIDE_SEARCH_RANGE');
  if (!notAbove) return null;
  if (i.sumUpperCents * i.n * 100n < i.basisCents * BigInt(ANSCHAFFUNGSNAHE_PRE_WARNING_PERCENT) * i.d) return null;
  // basis × percent / 100, rounded down to the cent (positive operands: BigInt division truncates).
  const thresholdFloor = (i.basisCents * BigInt(i.thresholdPercent)) / 100n;
  const attributableUpper = divideHalfUp(i.sumUpperCents * i.n, i.d);
  const remaining = thresholdFloor - attributableUpper;
  return {
    acquisitionId: i.acquisitionId,
    preWarningPercent: ANSCHAFFUNGSNAHE_PRE_WARNING_PERCENT,
    thresholdPercent: i.thresholdPercent,
    percentOfBasis: i.percentOfBasis,
    percentOfBasisUpper: i.percentOfBasisUpper,
    remainingToThreshold: moneyOfCents(remaining > 0n ? remaining : 0n),
    windowUntil: i.windowUntil,
    note: PRE_WARNING_NOTE,
  };
}

/** The check with its pre-warning appended to `flags` where rule 2 holds; read only from the finished check. */
export function withPreWarning(check: AnschaffungsnaheCheck): AnschaffungsnaheCheck {
  const basisAmount = check.basis?.basisAmount ?? null;
  const details = preWarningOf({
    acquisitionId: check.acquisitionId,
    status: check.status,
    notComputableReason: check.notComputableReason,
    basisCents: basisAmount === null ? null : centsOf(basisAmount),
    sumUpperCents: centsOf(check.sumUpper),
    n: BigInt(check.acquiredShare.numerator),
    d: BigInt(check.acquiredShare.denominator),
    thresholdPercent: check.thresholdPercent ?? 0,
    percentOfBasis: check.percentOfBasis,
    percentOfBasisUpper: check.percentOfBasisUpper,
    windowUntil: check.window?.until ?? null,
  });
  return details === null ? check : { ...check, flags: [...check.flags, { code: ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD, details }] };
}
