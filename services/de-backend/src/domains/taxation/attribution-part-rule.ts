import { centsOf, moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import { withValidUntil, type LoanAllocationSet } from '../financing/index.js';
import { distributeOverPeriod, type InterestPeriod } from './loan-interest-periods.js';
import { ownerCentsOf, type LettingEndContext, type OwnerCents } from './loan-letting-end.js';

/**
 * P's state and part of an item on one side of a part change (api-design.md §58G's table), and when it moved; shared by
 * the allocation sets (§58G), the deposit's PropertyReference (§58H Part 2, `attribution-deposits.ts`) and the split
 * corrections (§58I Part 2, `attribution-corrections.ts`).
 */

export const PART_STATES = ['ATTRIBUTED', 'NOT_ATTRIBUTED', 'NONE'] as const;
export type PartState = (typeof PART_STATES)[number];

export interface Part {
  readonly state: PartState;
  readonly part: Money | null;
  /**
   * §58V amendment of 2026-12-22, rule 10 (VC-X-115): the owners' cents of an attributed part of a pair (L, P) with an end
   * of letting whose split has days from it; absent otherwise. Hashed into the part change's fingerprint only.
   */
  readonly receivers?: readonly OwnerCents[];
}

/**
 * P's part of a split under the Loan's `VALID` sets of one side (§58G's table, §58D's three cases, §58L): the view's own
 * `distributeOverPeriod` over the split's interest period (or its booking date without one, rule 8), `validUntil`
 * derived over these sets, P's part by one `distribute` over the weights; a covered split without a weight of P is
 * `NONE`; with a day without a usable set `NOT_ATTRIBUTED` while a set of the side names P, else `NONE`. With `lettingEnd`
 * (VC-X-115), an attributed part carries rule 10's receivers where the side's sets give the pair an end of letting.
 */
export function partOn(
  propertyReferenceId: string,
  valid: readonly LoanAllocationSet[],
  candidate: { readonly bookingDate: BusinessDate; readonly amount: Money; readonly period: InterestPeriod | null },
  lettingEnd?: LettingEndContext,
): Part {
  const sets = withValidUntil(valid.map((s) => ({ ...s, status: 'VALID' as const })));
  const d = distributeOverPeriod(sets, centsOf(candidate.amount), candidate.period, candidate.bookingDate);
  if (d.kind === 'COVERED') {
    const weight = d.weights.find((w) => w.propertyReferenceId === propertyReferenceId);
    if (weight === undefined) return { state: 'NONE', part: null };
    const receivers = ownerCentsOf(propertyReferenceId, sets, d.segments, weight.cents, candidate.bookingDate, lettingEnd);
    return { state: 'ATTRIBUTED', part: moneyOfCents(weight.cents, candidate.amount.currency), ...(receivers === undefined ? {} : { receivers }) };
  }
  return sets.some((s) => s.allocations.some((a) => a.propertyReferenceId === propertyReferenceId))
    ? { state: 'NOT_ATTRIBUTED', part: null }
    : { state: 'NONE', part: null };
}

/** The receivers of both sides as a part item carries them (VC-X-115), only where one side has them. */
export const receiversOfSides = (before: Part, after: Part) =>
  before.receivers === undefined && after.receivers === undefined ? {} : { receivers: { before: before.receivers ?? null, after: after.receivers ?? null } };

/**
 * Whether P's part moved: the states differ (not between `NOT_ATTRIBUTED` and `NONE`), or both attributed with other
 * amounts, or (VC-X-115, rule 10) both attributed with the same amount but other receivers: a shift between owners alone
 * moves the owners' figures, so the year shows as changed (decided question 6). A side without receivers shares out to
 * the owners on the booking date, so a side with them differs from it.
 */
export function partMoved(before: Part, after: Part): boolean {
  if (before.state !== after.state) return before.state === 'ATTRIBUTED' || after.state === 'ATTRIBUTED';
  if (before.state !== 'ATTRIBUTED') return false;
  return centsOf(before.part as Money) !== centsOf(after.part as Money) || !sameReceivers(before.receivers, after.receivers);
}

function sameReceivers(a: readonly OwnerCents[] | undefined, b: readonly OwnerCents[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((r, i) => r.ownerKey === b[i]?.ownerKey && r.cents === b[i]?.cents);
}
