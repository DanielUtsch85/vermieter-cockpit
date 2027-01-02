import type { BusinessDate } from '../../shared/index.js';
import { setOn, type Borrowers, type LettingEndedReview, type LoanAllocationSetView } from '../financing/index.js';
import type { TaxMeaning } from './classification.js';
import { LOAN_BORROWER_NOT_OWNER, LOAN_LETTING_ENDED_REVIEW, receiversOf, reviewOfPair, splitAtLettingEnd } from './loan-letting-end.js';
import type { Derived } from './tax-year-items.js';
import type { LoanInterestCase, LoanInterestSplit } from './tax-year-loan-interest.js';
import type { ViewFlag } from './tax-year-response.js';
import { covers, type ViewOwnership } from './tax-year-shares.js';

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
  /**
   * The receivers of an attributed item: rule 10 at the end of letting, and (VC-X-146) the borrowers among the owners
   * with `LOAN_BORROWER_NOT_OWNER`; the item unchanged without borrowers and without an end of letting or days from it.
   */
  readonly withReceivers: (derived: Derived, c: Extract<LoanInterestCase, { kind: 'ATTRIBUTED' }>) => Derived;
}

/**
 * VC-X-146 (§58D Amendment of 2026-12-27, rule 6 as decided on the code PR): a `VALID` Ownership of a borrower of a Loan
 * on a PropertyReference that one of the Loan's sets names, as the view reads it.
 */
export interface BorrowerHolding {
  readonly id: string;
  readonly partyId: string;
  readonly propertyReferenceId: string;
  readonly validFrom: BusinessDate;
  readonly validUntil: BusinessDate | null;
}

/**
 * Each Loan's review for P (rule 6, Financing's `lettingEndedReviews` over P's Ownerships of the snapshot), and what the
 * view does with it. Without `borrowers` (a read that does not carry them) nothing changes.
 */
export function lettingEndInView(
  propertyReferenceId: string,
  cases: readonly LoanInterestCase[],
  sets: ReadonlyMap<string, readonly LoanAllocationSetView[]>,
  borrowers: ReadonlyMap<string, Borrowers> | undefined,
  ownerships: readonly ViewOwnership[],
  borrowerHoldings?: ReadonlyMap<string, readonly BorrowerHolding[]>,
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
  // Rule 6 as decided on the code PR: does a borrower hold a `VALID` Ownership, on the day, of another PropertyReference
  // that the Loan's set of that day names? Without `borrowerHoldings`: never (the rule as written).
  const ownsAllocatedElsewhere =
    (loanId: string) =>
    (partyId: string, day: BusinessDate): boolean => {
      const allocated = setOn(sets.get(loanId) ?? [], day)?.allocations.map((a) => a.propertyReferenceId) ?? [];
      return (borrowerHoldings?.get(loanId) ?? []).some(
        (h) => h.partyId === partyId && h.propertyReferenceId !== propertyReferenceId && allocated.includes(h.propertyReferenceId) && covers(h, day),
      );
    };
  const withReceivers = (derived: Derived, c: Extract<LoanInterestCase, { kind: 'ATTRIBUTED' }>): Derived => {
    const place = derived.placement.place;
    // A part outside the lines and `capitalized` has no receivers. VC-X-146 (§58D Amendment of 2026-12-27, question 5,
    // decided as proposed): a capitalised part follows the borrowers too; rule 10's end of letting stays on a line only.
    if (derived.lineCents === null || derived.folded !== null || (place !== 'LINE' && place !== 'CAPITALIZED')) return derived;
    const borrowerPartyIds = borrowers?.get(c.split.loanId);
    const end = place === 'LINE' ? reviews.get(c.split.loanId)?.lettingEndedOn : undefined;
    const split = end === undefined ? null : splitAtLettingEnd(propertyReferenceId, c.segments, c.propertyCents, end);
    if (split === null && borrowerPartyIds === undefined) return derived;
    const bookingDate = bookingDateOf(c.split);
    const r = receiversOf(
      derived.lineCents,
      split ?? { before: derived.lineCents, from: 0n },
      ownerships,
      bookingDate,
      split === null || end === undefined ? bookingDate : end,
      borrowerPartyIds,
      ownsAllocatedElsewhere(c.split.loanId),
    );
    // Rule 6: an open item flag naming the borrowers who are no owner of P on a share date of the item.
    const flags =
      r.borrowersNotOwners.length === 0
        ? derived.flags
        : [...derived.flags, { code: LOAN_BORROWER_NOT_OWNER, details: { loanId: c.split.loanId, borrowersNotOwners: r.borrowersNotOwners } }];
    return { ...derived, participants: r.participants, parts: r.parts, flags };
  };
  return { flags, whollyOutside, withReceivers };
}
