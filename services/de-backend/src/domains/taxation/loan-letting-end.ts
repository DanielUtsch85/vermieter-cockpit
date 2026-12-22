import { addDays, type BusinessDate } from '../../shared/index.js';
import { largestRemainder } from '../acquisition/index.js';
import { LOAN_LETTING_ENDED_REVIEW, lettingEndedReviews, type LettingEndedReview, type LoanAllocationSetView, type Tenure } from '../financing/index.js';
import { daysIn, type PeriodSegment } from './loan-interest-periods.js';
import { participantsOn, shareOut, type Participant, type ViewOwnership } from './tax-year-shares.js';

/**
 * A Loan after the end of letting in the tax-year view (api-design.md §58V "Amendment of 2026-12-22", rules 6, 9 and 10;
 * VC-X-115; Entscheidung des Projektinhabers, 2026-12-22, questions 2 and 6). The end of letting `E` of a pair (L, P)
 * and its review are Financing's (`lettingEndedReviews`, rule 5), derived here from the view's own snapshot: P's `VALID`
 * Ownerships, the Loan's sets and borrowers. Used by the view and by the part change (§58G), so view and fingerprints
 * agree.
 */

export { LOAN_LETTING_ENDED_REVIEW };

/** What rule 10 reads of a pair (L, P): the Loan's borrowers (§41.1) and P's `VALID` Ownerships with their shares. */
export interface LettingEndContext {
  readonly borrowerPartyIds: readonly string[];
  readonly ownerships: readonly ViewOwnership[];
}

/** An owner's (or `NOT_OWNED`'s) cents of P's part under rule 10, by `ownerKey`. */
export interface OwnerCents {
  readonly ownerKey: string;
  readonly cents: bigint;
}

const tenures = (ownerships: readonly ViewOwnership[]): Tenure[] =>
  ownerships.map((o) => ({ ownerPartyId: o.partyId, validFrom: o.validFrom, validUntil: o.validUntil, status: 'VALID' }));

/** Rule 6: the review of the pair (L, P), or `undefined` without an end of letting (rule 5; self-use derives none). */
export function reviewOfPair(propertyReferenceId: string, sets: readonly LoanAllocationSetView[], context: LettingEndContext): LettingEndedReview | undefined {
  return lettingEndedReviews(context.borrowerPartyIds, sets, new Map([[propertyReferenceId, tenures(context.ownerships)]])).find(
    (r) => r.propertyReferenceId === propertyReferenceId,
  );
}

/**
 * Rule 10 with rule 8: P's cents of a split into the part of the days before `E` and the part of the days from `E`, by
 * the exact day-accrual weights of §58L (`Σ days_k × share_k(P)` on each side of `E`), largest remainder, ties to the
 * days before `E`. `null` when P has no weight from `E` (rule 10 does not apply to the split).
 */
export function splitAtLettingEnd(
  propertyReferenceId: string,
  segments: readonly PeriodSegment[],
  cents: bigint,
  end: BusinessDate,
): { readonly before: bigint; readonly from: bigint } | null {
  // Σ days × n / d on each side, exactly, over a common denominator.
  let before = { numerator: 0n, denominator: 1n };
  let from = { numerator: 0n, denominator: 1n };
  const plus = (sum: typeof before, days: number, share: { numerator: bigint; denominator: bigint }) => ({
    numerator: sum.numerator * share.denominator + BigInt(days) * share.numerator * sum.denominator,
    denominator: sum.denominator * share.denominator,
  });
  for (const s of segments) {
    const share = s.set.allocations.find((a) => a.propertyReferenceId === propertyReferenceId)?.share;
    if (share === undefined) continue;
    if (s.from < end) before = plus(before, daysIn(s.from, s.until < end ? s.until : addDays(end, -1)), share);
    if (s.until >= end) from = plus(from, daysIn(s.from < end ? end : s.from, s.until), share);
  }
  if (from.numerator === 0n) return null;
  if (before.numerator === 0n) return { before: 0n, from: cents };
  // before / (before + from) and from / (before + from), exact; the keys order the tie.
  const b = before.numerator * from.denominator;
  const f = from.numerator * before.denominator;
  const parts = largestRemainder(cents < 0n ? -cents : cents, [
    { key: '0-before', weight: { numerator: b, denominator: b + f } },
    { key: '1-from', weight: { numerator: f, denominator: b + f } },
  ]);
  const sign = cents < 0n ? -1n : 1n;
  return { before: sign * (parts.get('0-before') ?? 0n), from: sign * (parts.get('1-from') ?? 0n) };
}

/**
 * Rule 10: `cents` (signed) of a split whose days from `E` are `split.from` of it: the days before `E` shared out to the
 * owners on the booking date (§58D decision 3, unchanged), the days from `E` to **every** owner of P on `E − 1` by their
 * shares on that day (decided question 6), each by §58C's largest remainder. A side without cents names no participant,
 * so the buyer and `NOT_OWNED` take no part in the days from `E`.
 */
export function receiversOf(
  cents: bigint,
  split: { readonly before: bigint; readonly from: bigint },
  ownerships: readonly ViewOwnership[],
  bookingDate: BusinessDate,
  end: BusinessDate,
): { readonly participants: Participant[]; readonly parts: Map<string, bigint> } {
  const sign = cents < 0n ? -1n : 1n;
  const fromCents = sign * (split.from < 0n ? -split.from : split.from);
  const sides: { cents: bigint; participants: Participant[] }[] = [
    { cents: cents - fromCents, participants: participantsOn(ownerships, bookingDate) },
    { cents: fromCents, participants: participantsOn(ownerships, addDays(end, -1)) },
  ].filter((s) => s.cents !== 0n);
  const participants: Participant[] = [];
  const parts = new Map<string, bigint>();
  for (const side of sides) {
    for (const p of side.participants) if (!participants.some((q) => q.key === p.key)) participants.push(p);
    for (const [key, part] of shareOut(side.cents, side.participants)) parts.set(key, (parts.get(key) ?? 0n) + part);
  }
  return { participants, parts };
}

/** The receivers of P's non-negative part as the part change hashes them (§58G), by `ownerKey`; `undefined` without rule 10. */
export function ownerCentsOf(
  propertyReferenceId: string,
  sets: readonly LoanAllocationSetView[],
  segments: readonly PeriodSegment[],
  cents: bigint,
  bookingDate: BusinessDate,
  context: LettingEndContext | undefined,
): OwnerCents[] | undefined {
  if (context === undefined) return undefined;
  const review = reviewOfPair(propertyReferenceId, sets, context);
  if (review === undefined) return undefined;
  const split = splitAtLettingEnd(propertyReferenceId, segments, cents, review.lettingEndedOn);
  if (split === null) return undefined;
  const { parts } = receiversOf(cents, split, context.ownerships, bookingDate, review.lettingEndedOn);
  return [...parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([ownerKey, part]) => ({ ownerKey, cents: part }));
}
