import { addDays, type BusinessDate } from '../../shared/index.js';
import { setOn, type LoanAllocationSet, type LoanAllocationSetView } from './allocation.js';
import { borrowerSpans, type Borrowers } from './borrower-periods.js';

/**
 * The end of letting of a Loan's PropertyReference (api-design.md §58V "Amendment of 2026-12-22", rule 5; VC-X-115;
 * Entscheidung des Projektinhabers, 2026-12-22, questions 3 and 4). A fact derived from §26's Ownerships, never stored.
 * Pure functions: the repository reads the rows under rule 11's locks and passes them in, and the review and the
 * receivers of slices B and C derive the same day from the same functions.
 */

/** The part of an Ownership the derivation reads: who held P, from when to when (inclusive), and whether it counts. */
export interface Tenure {
  readonly ownerPartyId: string;
  readonly validFrom: BusinessDate;
  readonly validUntil: BusinessDate | null;
  readonly status: string;
}

/**
 * The merged days on which at least one borrower holds a `VALID` Ownership of P (any share), in order. VC-X-149 (rule 7,
 * Entscheidung des Projektinhabers, 2027-01-02): a day counts as held when a borrower **of the period valid on that
 * day** holds P on it; with a plain list (one period for every date) as before.
 */
function borrowerTenures(borrowers: Borrowers, ownershipsOfP: readonly Tenure[]): { from: BusinessDate; until: BusinessDate | null }[] {
  const held = borrowerSpans(borrowers)
    .flatMap((span) =>
      ownershipsOfP
        .filter((o) => o.status === 'VALID' && span.ids.includes(o.ownerPartyId))
        .map((o) => ({
          from: span.from !== null && span.from > o.validFrom ? span.from : o.validFrom,
          until: span.until === null ? o.validUntil : o.validUntil === null || o.validUntil > span.until ? span.until : o.validUntil,
        })),
    )
    .filter((t) => t.until === null || t.from <= t.until)
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const merged: { from: BusinessDate; until: BusinessDate | null }[] = [];
  for (const t of held) {
    const last = merged.at(-1);
    // Overlapping or adjacent (the next starts on the day after the last ends): one tenure, no end of letting between.
    if (last !== undefined && (last.until === null || t.from <= addDays(last.until, 1))) {
      if (last.until !== null && (t.until === null || t.until > last.until)) last.until = t.until;
    } else merged.push({ ...t });
  }
  return merged;
}

/**
 * Every day `E` on which no borrower of L holds a `VALID` Ownership of P, following a day on which at least one did
 * (rule 5), in order. A borrower who keeps any share keeps P let (a partial sale is no end, question 3); a Party that
 * is no borrower never makes or ends a tenure (a non-borrower selling gives no end). When `sets` is given (the Loan's
 * sets with `validUntil`), only the days whose `E − 1` is covered by a `VALID` set naming P count, as rule 5 requires.
 */
export function lettingEndsOf(
  borrowers: Borrowers,
  ownershipsOfP: readonly Tenure[],
  propertyReferenceId: string,
  sets?: readonly LoanAllocationSetView[],
): BusinessDate[] {
  return borrowerTenures(borrowers, ownershipsOfP)
    .flatMap((t) => (t.until === null ? [] : [addDays(t.until, 1)]))
    .filter((end) => sets === undefined || namesOn(sets, addDays(end, -1), propertyReferenceId));
}

/**
 * `lettingEndedOn(L, P)` of rule 5: the first day `E` of `lettingEndsOf`, or `null` when DE knows no end (the borrowers
 * still hold P, never held it, or no `VALID` set of L covering `E − 1` names P). Used by the review (slice B) and the
 * receivers of rule 10 (slice C).
 */
export function lettingEndedOn(
  borrowers: Borrowers,
  ownershipsOfP: readonly Tenure[],
  propertyReferenceId: string,
  sets?: readonly LoanAllocationSetView[],
): BusinessDate | null {
  return lettingEndsOf(borrowers, ownershipsOfP, propertyReferenceId, sets)[0] ?? null;
}

/** Whether a borrower of L holds a `VALID` Ownership of P on `day` (any share). */
export function borrowerHoldsOn(borrowers: Borrowers, ownershipsOfP: readonly Tenure[], day: BusinessDate): boolean {
  return borrowerTenures(borrowers, ownershipsOfP).some((t) => t.from <= day && (t.until === null || day <= t.until));
}

/**
 * Rule 3's condition for one PropertyReference P named by the set a set wholly outside letting follows: its `validFrom`
 * is not before an end of letting `E` of P after which no borrower held P again up to `validFrom`. Returns `undefined`
 * when the set may be appended, else the refusal's `lettingEndedOn`: the first end after `validFrom` (the day from which
 * such a set would be accepted, the borrowers' tenure as recorded today), or `null` where DE knows no such end.
 */
export function checkLettingEnded(
  borrowers: Borrowers,
  ownershipsOfP: readonly Tenure[],
  propertyReferenceId: string,
  sets: readonly LoanAllocationSetView[],
  validFrom: BusinessDate,
): { readonly lettingEndedOn: BusinessDate | null } | undefined {
  const ends = lettingEndsOf(borrowers, ownershipsOfP, propertyReferenceId, sets);
  // A borrower who holds P again on validFrom (a tenure started after an earlier end) keeps P let on that day.
  if (ends.some((end) => end <= validFrom) && !borrowerHoldsOn(borrowers, ownershipsOfP, validFrom)) return undefined;
  return { lettingEndedOn: ends.find((end) => end > validFrom) ?? null };
}

function namesOn(sets: readonly LoanAllocationSetView[], day: BusinessDate, propertyReferenceId: string): boolean {
  const set: LoanAllocationSet | null = setOn(sets, day);
  return set !== null && set.allocations.some((a) => a.propertyReferenceId === propertyReferenceId);
}
