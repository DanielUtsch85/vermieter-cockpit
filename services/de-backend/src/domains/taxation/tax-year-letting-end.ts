import type { BusinessDate } from '../../shared/index.js';
import type { LettingEndedReview, LoanAllocationSetView } from '../financing/index.js';
import type { TaxMeaning } from './classification.js';
import { LOAN_LETTING_ENDED_REVIEW, receiversOf, reviewOfPair, splitAtLettingEnd } from './loan-letting-end.js';
import type { Derived } from './tax-year-items.js';
import type { LoanInterestCase, LoanInterestSplit } from './tax-year-loan-interest.js';
import type { ViewFlag } from './tax-year-response.js';
import type { ViewOwnership } from './tax-year-shares.js';

/**
 * The tax-year view of P after the end of letting of a Loan (api-design.md §58V "Amendment of 2026-12-22", rules 6, 9
 * and 10; VC-X-115): the open year flag `LOAN_LETTING_ENDED_REVIEW`, the splits wholly outside letting from `E` for
 * `LOAN_INTEREST_OUTSIDE_LETTING`, and the receivers of P's part of the days from `E`. Only the pairs (L, P) of the
 * view's own P, so the other PropertyReferences of a set see nothing of P's sale (decided question 2).
 */

const bookingDateOf = (split: LoanInterestSplit): BusinessDate => (split.item as TaxMeaning).bookingDate;
/** The last day a split pays for: its period's end, or its booking date without one (§58L rule 8). */
const lastDayOf = (split: LoanInterestSplit): BusinessDate => split.period?.until ?? bookingDateOf(split);

export interface LettingEndInView {
  /** The open year flags, one per Loan with an open review and a split of the year reaching `E`, by `loanId`. */
  readonly flags: readonly ViewFlag[];
  /** Rule 9: the splits `ELSEWHERE` in P's view that lie wholly under sets wholly outside letting from `E`. */
  readonly whollyOutside: readonly LoanInterestSplit[];
  /** Rule 10 on an attributed item; the item unchanged without an end of letting or days from it. */
  readonly withReceivers: (derived: Derived, c: Extract<LoanInterestCase, { kind: 'ATTRIBUTED' }>) => Derived;
}

/**
 * Each Loan's review for P (rule 6, Financing's `lettingEndedReviews` over P's Ownerships of the snapshot), and what the
 * view does with it. Without `borrowers` (a read that does not carry them) nothing changes.
 */
export function lettingEndInView(
  propertyReferenceId: string,
  cases: readonly LoanInterestCase[],
  sets: ReadonlyMap<string, readonly LoanAllocationSetView[]>,
  borrowers: ReadonlyMap<string, readonly string[]> | undefined,
  ownerships: readonly ViewOwnership[],
): LettingEndInView {
  const reviews = new Map<string, LettingEndedReview>();
  for (const [loanId, loanSets] of sets) {
    const borrowerPartyIds = borrowers?.get(loanId);
    if (borrowerPartyIds === undefined) continue;
    const review = reviewOfPair(propertyReferenceId, loanSets, { borrowerPartyIds, ownerships });
    if (review !== undefined) reviews.set(loanId, review);
  }
  const flags: ViewFlag[] = [...reviews]
    .filter(([, r]) => r.open)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([loanId, r]) => {
      const splitIds = cases
        .filter((c) => c.split.loanId === loanId && lastDayOf(c.split) >= r.lettingEndedOn)
        .map((c) => c.split.item.sourceId)
        .sort();
      return splitIds.length === 0 ? [] : [{ code: LOAN_LETTING_ENDED_REVIEW, details: { loanId, lettingEndedOn: r.lettingEndedOn, splitIds } }];
    });
  const whollyOutside = cases.flatMap((c) => {
    const end = reviews.get(c.split.loanId)?.lettingEndedOn;
    if (c.kind !== 'ELSEWHERE' || end === undefined || c.segments === undefined || c.segments.length === 0) return [];
    return c.segments.every((s) => s.set.allocations.length === 0 && s.set.validFrom >= end) ? [c.split] : [];
  });
  const withReceivers = (derived: Derived, c: Extract<LoanInterestCase, { kind: 'ATTRIBUTED' }>): Derived => {
    const end = reviews.get(c.split.loanId)?.lettingEndedOn;
    // On a line only: a capitalised part stays §59E's (its owners are the AfA component's), a part outside the lines has none.
    if (end === undefined || derived.lineCents === null || derived.folded !== null || derived.placement.place !== 'LINE') return derived;
    const split = splitAtLettingEnd(propertyReferenceId, c.segments, c.propertyCents, end);
    if (split === null) return derived;
    return { ...derived, ...receiversOf(derived.lineCents, split, ownerships, bookingDateOf(c.split), end) };
  };
  return { flags, whollyOutside, withReceivers };
}
