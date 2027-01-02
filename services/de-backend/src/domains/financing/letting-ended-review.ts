import { addDays, type BusinessDate, type Money } from '../../shared/index.js';
import { gcd, type Fraction } from '../ownership/index.js';
import type { LoanAllocationSetView } from './allocation.js';
import { borrowersOn, type Borrowers } from './borrower-periods.js';
import { remainingDebt, type DebtInputs } from './debt.js';
import { lettingEndedOn, type Tenure } from './letting-end.js';
import type { Loan } from './loan.js';

/**
 * The review `LOAN_LETTING_ENDED_REVIEW` and its proposal of a ratio (api-design.md §58V "Amendment of 2026-12-22",
 * rules 6 and 7; VC-X-115; Entscheidung des Projektinhabers, 2026-12-22, questions 1, 2 and 5). Derived on read, never
 * stored: no table, no AuditRecord. Pure functions; the repository reads the rows in one snapshot and passes them in.
 * Slice C (the open year flag of the tax-year view) derives the same reviews from `lettingEndedReviews`.
 */

export const LOAN_LETTING_ENDED_REVIEW = 'LOAN_LETTING_ENDED_REVIEW';

/** One review of a pair (L, P) with an end of letting `E` (rule 6). */
export interface LettingEndedReview {
  readonly code: typeof LOAN_LETTING_ENDED_REVIEW;
  readonly propertyReferenceId: string;
  /** `E` of rule 5. */
  readonly lettingEndedOn: BusinessDate;
  /** Open until a `VALID` set of L has `validFrom = E` exactly (decided question 2). */
  readonly open: boolean;
  /** That set's id while it is `VALID`; `null` while open (a voided set reopens the review). */
  readonly resolvedBySetId: string | null;
}

/** The PropertyReferences named by a `VALID` set of the Loan (the candidates of rule 6), in id order. */
export function propertiesNamedBy(sets: readonly LoanAllocationSetView[]): string[] {
  return [...new Set(sets.filter((s) => s.status === 'VALID').flatMap((s) => s.allocations.map((a) => a.propertyReferenceId)))].sort();
}

/**
 * Rule 6: for each P named by a `VALID` set of L with an end of letting `E` (rule 5, `lettingEndedOn`), the review,
 * resolved by the `VALID` set with `validFrom = E` (a set from `E + 1` resolves nothing). Ordered by `lettingEndedOn`, then
 * `propertyReferenceId`; empty without an end of letting. Self-use derives no `E`, so no review.
 *
 * @param borrowers the Loan's borrowers (§41.1): VC-X-149, the dated history (each day scanned with its own period), or
 *   a plain list for every date
 * @param sets every set of L with its derived `validUntil` (`withValidUntil`; `VOID` sets are ignored)
 * @param ownerships the Ownerships of each P (any status; only `VALID` ones count), keyed by `propertyReferenceId`; a P
 *   missing from the map has none
 */
export function lettingEndedReviews(
  borrowers: Borrowers,
  sets: readonly LoanAllocationSetView[],
  ownerships: ReadonlyMap<string, readonly Tenure[]>,
): LettingEndedReview[] {
  const reviews: LettingEndedReview[] = [];
  for (const propertyReferenceId of propertiesNamedBy(sets)) {
    const end = lettingEndedOn(borrowers, ownerships.get(propertyReferenceId) ?? [], propertyReferenceId, sets);
    if (end === null) continue;
    const resolving = sets.find((s) => s.status === 'VALID' && s.validFrom === end);
    reviews.push({
      code: LOAN_LETTING_ENDED_REVIEW,
      propertyReferenceId,
      lettingEndedOn: end,
      open: resolving === undefined,
      resolvedBySetId: resolving?.id ?? null,
    });
  }
  return reviews.sort((a, b) =>
    a.lettingEndedOn !== b.lettingEndedOn ? (a.lettingEndedOn < b.lettingEndedOn ? -1 : 1) : a.propertyReferenceId < b.propertyReferenceId ? -1 : 1,
  );
}

/** A `CONFIRMED` Acquisition of P as the proposal reads it: its price, sellers and transfer day. */
export interface SaleFacts {
  readonly purchasePrice: Money;
  readonly sellerPartyIds: readonly string[];
  /** `economicTransferDate ?? contractDate` (P2-D6). */
  readonly transferDate: BusinessDate;
}

/** The inputs of the proposal read, from one snapshot. */
export interface LettingEndedInputs {
  readonly loan: Loan;
  /** VC-X-149: the Loan's dated borrowers; absent: the Loan's `borrowerPartyIds` for every date. */
  readonly borrowers?: Borrowers;
  readonly debt: DebtInputs;
  /** The Ownerships of the PropertyReferences named by a `VALID` set of L, keyed by `propertyReferenceId`. */
  readonly ownerships: ReadonlyMap<string, readonly Tenure[]>;
  /** The `CONFIRMED` Acquisitions of the asked P. */
  readonly sales: readonly SaleFacts[];
}

/** Rule 7's figures, in cents; `ratio` reduced, at most `1/1`, `null` when fully repayable or nothing bears interest. */
export interface RatioProposal {
  readonly asOf: BusinessDate;
  readonly usableProceeds: bigint;
  readonly notRepayableDebt: bigint;
  readonly continuedDebt: bigint;
  readonly ratio: Fraction | null;
}

export interface LettingEndedAnswer extends LettingEndedReview {
  /** §41.6's `actual` on `E − 1`, signed cents; `null` where §41.6 answers none (a `VOID` Loan). */
  readonly remainingDebtAtEnd: bigint | null;
  /** The summed price of the buyers' `CONFIRMED` Acquisitions transferred on `E` from a borrower; for information only. */
  readonly salePrice: Money | null;
  /** `null` when any input is missing (decided: the review without a number). */
  readonly proposal: RatioProposal | null;
}

export type LettingEndedOutcome =
  | { readonly kind: 'ANSWER'; readonly answer: LettingEndedAnswer }
  | { readonly kind: 'NO_REVIEW' }
  | { readonly kind: 'AS_OF_BEFORE_LETTING_END'; readonly lettingEndedOn: BusinessDate };

/** §41.6's `actual` on `day` (signed cents), or `null` where §41.6 answers none. */
function actualRemainingDebt(debt: DebtInputs, day: BusinessDate): bigint | null {
  const outcome = remainingDebt(debt, day, false);
  return outcome.kind === 'LOAN_LEVEL' ? outcome.debt.actual : null;
}

/**
 * Rule 7: `notRepayableDebt = max(0, remainingDebtAtEnd − usableProceeds)`; `ratio = notRepayableDebt / continuedDebt`,
 * at most `1/1`, exact and reduced; `null` when `notRepayableDebt` is 0 (fully repayable) or `continuedDebt` is not
 * above 0 (nothing bears interest; a negative actual debt is more paid than lent).
 */
export function proposeRatio(remainingDebtAtEnd: bigint, usableProceeds: bigint, continuedDebt: bigint): Pick<RatioProposal, 'notRepayableDebt' | 'ratio'> {
  const difference = remainingDebtAtEnd - usableProceeds;
  const notRepayableDebt = difference > 0n ? difference : 0n;
  if (notRepayableDebt === 0n || continuedDebt <= 0n) return { notRepayableDebt, ratio: null };
  if (notRepayableDebt >= continuedDebt) return { notRepayableDebt, ratio: { numerator: 1n, denominator: 1n } };
  const divisor = gcd(notRepayableDebt, continuedDebt);
  return { notRepayableDebt, ratio: { numerator: notRepayableDebt / divisor, denominator: continuedDebt / divisor } };
}

/**
 * The proposal read of rule 7 for the pair (L, P): the review, §41.6's `actual` on `E − 1`, the sale price beside it,
 * and with `usableProceeds` (cents, ≥ 0) the ratio on `asOf` (default `E`, never a later day: the 3/17 trap). `asOf`
 * before `E` is refused; a P without an end of letting for L has no review.
 */
export function lettingEndedProposal(
  inputs: LettingEndedInputs,
  propertyReferenceId: string,
  usableProceeds: bigint | null,
  asOf: BusinessDate | null,
): LettingEndedOutcome {
  const review = lettingEndedReviews(inputs.borrowers ?? inputs.loan.borrowerPartyIds, inputs.debt.sets, inputs.ownerships).find(
    (r) => r.propertyReferenceId === propertyReferenceId,
  );
  if (review === undefined) return { kind: 'NO_REVIEW' };
  const end = review.lettingEndedOn;
  if (asOf !== null && asOf < end) return { kind: 'AS_OF_BEFORE_LETTING_END', lettingEndedOn: end };
  const day = asOf ?? end;
  const remainingDebtAtEnd = actualRemainingDebt(inputs.debt, addDays(end, -1));
  const continuedDebt = actualRemainingDebt(inputs.debt, day);
  const proposal =
    usableProceeds === null || remainingDebtAtEnd === null || continuedDebt === null
      ? null
      : { asOf: day, usableProceeds, continuedDebt, ...proposeRatio(remainingDebtAtEnd, usableProceeds, continuedDebt) };
  return { kind: 'ANSWER', answer: { ...review, remainingDebtAtEnd, salePrice: salePriceOf(inputs, end), proposal } };
}

/**
 * "The buyer's `CONFIRMED` Acquisition" (rule 7): the `CONFIRMED` Acquisitions of P whose transfer day is `E` (the day
 * whose eve ended the borrowers' tenure) and whose sellers include a borrower of L; their prices summed (a borrower's
 * share sold to several buyers on one day), `null` without one. VC-X-149 (rule 7): the borrowers of the period valid on
 * `E − 1`.
 */
function salePriceOf(inputs: LettingEndedInputs, end: BusinessDate): Money | null {
  const borrowers = new Set(borrowersOn(inputs.borrowers ?? inputs.loan.borrowerPartyIds, addDays(end, -1)));
  const sales = inputs.sales.filter((s) => s.transferDate === end && s.sellerPartyIds.some((p) => borrowers.has(p)));
  return sales.reduce<Money | null>((sum, s) => (sum === null ? s.purchasePrice : sum.add(s.purchasePrice)), null);
}

/** The port the review reads use (one read-only snapshot each). */
export interface LoanReviewRepository {
  /** The Loan, its sets and the Ownerships of every P a `VALID` set names; `undefined` for an unknown or other-Realm Loan. */
  reviewInputs(
    loanId: string,
    mreRealmId: string,
  ): Promise<
    | {
        readonly loan: Loan;
        /** VC-X-149: the Loan's dated borrowers, from the same snapshot. */
        readonly borrowers: Borrowers;
        readonly sets: readonly LoanAllocationSetView[];
        readonly ownerships: ReadonlyMap<string, readonly Tenure[]>;
      }
    | undefined
  >;
  /** Everything `lettingEndedProposal` reads for P; `undefined` for an unknown or other-Realm Loan. */
  proposalInputs(loanId: string, mreRealmId: string, propertyReferenceId: string): Promise<LettingEndedInputs | undefined>;
}
