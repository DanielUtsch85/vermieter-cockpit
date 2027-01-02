import { addDays, type BusinessDate } from '../../shared/index.js';
import { largestRemainder } from '../acquisition/index.js';
import {
  LOAN_LETTING_ENDED_REVIEW,
  borrowersOn,
  lettingEndedReviews,
  type Borrowers,
  type LettingEndedReview,
  type LoanAllocationSetView,
  type Tenure,
} from '../financing/index.js';
import { daysIn, type PeriodSegment } from './loan-interest-periods.js';
import { NOT_OWNED, participantsOn, shareOut, type Fraction, type Participant, type ViewOwnership } from './tax-year-shares.js';

/**
 * A Loan after the end of letting in the tax-year view (api-design.md §58V "Amendment of 2026-12-22", rules 6, 9 and 10;
 * VC-X-115; Entscheidung des Projektinhabers, 2026-12-22, questions 2 and 6). The end of letting `E` of a pair (L, P)
 * and its review are Financing's (`lettingEndedReviews`, rule 5), derived here from the view's own snapshot: P's `VALID`
 * Ownerships, the Loan's sets and borrowers. Used by the view and by the part change (§58G), so view and fingerprints
 * agree.
 */

export { LOAN_LETTING_ENDED_REVIEW };

/**
 * VC-X-146 (§58D Amendment of 2026-12-27, rule 6; Entscheidung des Projektinhabers, 2026-12-27, Abend, question 4): an
 * open item flag on a Loan's interest item when a borrower of the Loan is no owner of P on a share date of the item.
 */
export const LOAN_BORROWER_NOT_OWNER = 'LOAN_BORROWER_NOT_OWNER';

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const fraction = (numerator: bigint, denominator: bigint): Fraction => {
  const g = gcd(numerator, denominator);
  return g === 0n ? { numerator: 0n, denominator: 1n } : { numerator: numerator / g, denominator: denominator / g };
};
const sumOf = (shares: readonly Fraction[]) =>
  shares.reduce<Fraction>((s, f) => fraction(s.numerator * f.denominator + f.numerator * s.denominator, s.denominator * f.denominator), {
    numerator: 0n,
    denominator: 1n,
  });

/**
 * VC-X-146 (§58D Amendment of 2026-12-27, rules 1–4, 6, 7; decided 2026-12-27, Abend): the receivers of a Loan's
 * interest among the participants of one share date. The owners who are among the Loan's borrowers share the owners'
 * part of P by their Ownership shares divided by the sum of theirs (rule 1); owners who are not borrowers receive nothing
 * (rule 2). `NOT_OWNED` keeps the part no Ownership covers (edge case 10), so when every owner is a borrower the
 * participants are returned unchanged (rule 4). Without a borrower among the owners the owners' part goes to `NOT_OWNED`
 * (rule 7, question 4). The receivers keep the participants' order, so the cents' ties go as P7-D7's (rule 3). Also the
 * borrowers who are no owner on the day (rule 6), sorted.
 */
export function borrowerReceivers(
  participants: readonly Participant[],
  borrowerPartyIds: readonly string[],
): { readonly receivers: Participant[]; readonly borrowersNotOwners: string[] } {
  const owners = participants.filter((p) => p.key !== NOT_OWNED);
  const borrowersNotOwners = [...new Set(borrowerPartyIds)].filter((b) => !owners.some((o) => o.key === b)).sort();
  const borrowing = owners.filter((o) => borrowerPartyIds.includes(o.key));
  if (borrowing.length === owners.length) return { receivers: [...participants], borrowersNotOwners };
  const notOwned = participants.find((p) => p.key === NOT_OWNED);
  const ownersShare = sumOf(owners.map((o) => o.share));
  if (borrowing.length === 0) {
    const share = sumOf([ownersShare, ...(notOwned === undefined ? [] : [notOwned.share])]);
    return { receivers: [{ key: NOT_OWNED, ownershipIds: [], share }], borrowersNotOwners };
  }
  const borrowingShare = sumOf(borrowing.map((o) => o.share));
  const receivers: Participant[] = borrowing.map((o) => ({
    ...o,
    share: fraction(
      o.share.numerator * ownersShare.numerator * borrowingShare.denominator,
      o.share.denominator * ownersShare.denominator * borrowingShare.numerator,
    ),
  }));
  if (notOwned !== undefined) receivers.push(notOwned);
  return { receivers, borrowersNotOwners };
}

/**
 * What rule 10 reads of a pair (L, P): the Loan's borrowers (§41.1) and P's `VALID` Ownerships with their shares.
 * VC-X-149: the borrowers as their dated history (each share date reads its own period), or a plain list for every date.
 */
export interface LettingEndContext {
  readonly borrowerPartyIds: Borrowers;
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
 * owners on the booking date, the days from `E` to the owners of P on `E − 1` by their shares on that day, each by §58C's
 * largest remainder. A side without cents names no participant, so the buyer and `NOT_OWNED` take no part in the days
 * from `E`. With `borrowerPartyIds` (VC-X-146, §58D Amendment of 2026-12-27, rules 1 and 5, replacing §58V's decided
 * question 6 and §58D decision 3 for a Loan's interest) each side goes to the borrowers among those owners
 * (`borrowerReceivers`); `participants` stay the sides' owners with their Ownership shares (rule 8's `share`). VC-X-149
 * (rule 6, Entscheidung des Projektinhabers, 2027-01-02): each side takes the borrowers of the period valid on its own
 * share date (the booking date, `E − 1`); no day accrual across a change of borrowers.
 */
export function receiversOf(
  cents: bigint,
  split: { readonly before: bigint; readonly from: bigint },
  ownerships: readonly ViewOwnership[],
  bookingDate: BusinessDate,
  end: BusinessDate,
  borrowerPartyIds?: Borrowers,
  ownsAllocatedElsewhere: (partyId: string, day: BusinessDate) => boolean = () => false,
): { readonly participants: Participant[]; readonly parts: Map<string, bigint>; readonly borrowersNotOwners: string[] } {
  const sign = cents < 0n ? -1n : 1n;
  const fromCents = sign * (split.from < 0n ? -split.from : split.from);
  const sides: { cents: bigint; day: BusinessDate; participants: Participant[] }[] = [
    { cents: cents - fromCents, day: bookingDate, participants: participantsOn(ownerships, bookingDate) },
    { cents: fromCents, day: addDays(end, -1), participants: participantsOn(ownerships, addDays(end, -1)) },
  ].filter((s) => s.cents !== 0n);
  const participants: Participant[] = [];
  const parts = new Map<string, bigint>();
  const notOwners = new Set<string>();
  for (const side of sides) {
    for (const p of side.participants) if (!participants.some((q) => q.key === p.key)) participants.push(p);
    const picked =
      borrowerPartyIds === undefined
        ? { receivers: side.participants, borrowersNotOwners: [] }
        : borrowerReceivers(side.participants, borrowersOn(borrowerPartyIds, side.day));
    // Rule 6 as decided on the code PR (Entscheidung des Projektinhabers, 2026-12-27): only a borrower who owns none of
    // the Loan's allocated PropertyReferences on the share date raises the flag; one owning another of them receives
    // nothing here, without a flag.
    for (const b of picked.borrowersNotOwners) if (!ownsAllocatedElsewhere(b, side.day)) notOwners.add(b);
    for (const [key, part] of shareOut(side.cents, picked.receivers)) parts.set(key, (parts.get(key) ?? 0n) + part);
  }
  return { participants, parts, borrowersNotOwners: [...notOwners].sort() };
}

const sameParts = (a: ReadonlyMap<string, bigint>, b: ReadonlyMap<string, bigint>) => a.size === b.size && [...a].every(([key, cents]) => b.get(key) === cents);

/**
 * The receivers of P's non-negative part as the part change hashes them (§58G), by `ownerKey`: with rule 10's end of
 * letting as before (VC-X-115), and (VC-X-146, §58D Amendment of 2026-12-27, rule 11) wherever the borrowers among the
 * owners make them differ from §58C's booking-date distribution; `undefined` otherwise, so the fingerprints of a Loan
 * whose owners are all borrowers stay as they were.
 */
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
  const split = review === undefined ? null : splitAtLettingEnd(propertyReferenceId, segments, cents, review.lettingEndedOn);
  const sorted = (parts: ReadonlyMap<string, bigint>) =>
    [...parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([ownerKey, part]) => ({ ownerKey, cents: part }));
  if (review === undefined || split === null) {
    const { parts } = receiversOf(cents, { before: cents, from: 0n }, context.ownerships, bookingDate, bookingDate, context.borrowerPartyIds);
    return sameParts(parts, shareOut(cents, participantsOn(context.ownerships, bookingDate))) ? undefined : sorted(parts);
  }
  const { parts } = receiversOf(cents, split, context.ownerships, bookingDate, review.lettingEndedOn, context.borrowerPartyIds);
  return sorted(parts);
}
