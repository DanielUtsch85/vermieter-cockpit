import { addDays, type AuditActor, type BusinessDate, type Money } from '../../shared/index.js';

/**
 * A returned rent (api/rent-reconciliation.md §37.15, VC-X-137; Entscheidung des Projektinhabers, 2026-12-27): the hint
 * „Miete zurückgebucht, Zuordnung prüfen“ is computed on read, never stored, and changes nothing else (rule 3, rule 5).
 * Pure: the caller reads the Realm's returns, its matched inflows and the acknowledgements in one snapshot.
 */

/** §37.15 rule 2: how far back an inflow may lie before the return. */
export const RETURN_WINDOW_DAYS = 60;

/** A counted `OUTFLOW` with a split in a rent category (rule 1). */
export interface RentReturn {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  /** The Transaction's total, not its splits (rule 2). */
  readonly amount: Money;
  readonly counterpartyIban: string | null;
}

/** A counted `INFLOW` with its `CONFIRMED` reconciliations (only those; a `RELEASED` one carries no hint). */
export interface MatchedInflow {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  readonly amount: Money;
  readonly counterpartyIban: string | null;
  readonly confirmedReconciliationIds: readonly string[];
}

export interface ReturnHint {
  readonly reconciliationId: string;
  readonly returnTransactionId: string;
  readonly returnBookingDate: BusinessDate;
}

/** `${reconciliationId}/${returnTransactionId}`: the pair an acknowledgement names. */
export const acknowledgementKey = (reconciliationId: string, returnTransactionId: string) => `${reconciliationId}/${returnTransactionId}`;

/** Later first: the booking date, then the larger id (rule 2's „the newest“). */
const isLater = (a: { bookingDate: string; transactionId: string }, b: { bookingDate: string; transactionId: string }) =>
  a.bookingDate > b.bookingDate || (a.bookingDate === b.bookingDate && a.transactionId > b.transactionId);

/**
 * Rule 2: the candidate inflow of a return is the newest of the counted inflows with a `CONFIRMED` reconciliation whose
 * total equals the return's, whose IBAN equals the return's (both not null), booked on or before the return's day and
 * at most 60 days before it. `undefined`: no candidate.
 */
export function candidateOf(ret: RentReturn, inflows: readonly MatchedInflow[]): MatchedInflow | undefined {
  if (ret.counterpartyIban === null) return undefined;
  const earliest = addDays(ret.bookingDate, -RETURN_WINDOW_DAYS);
  let newest: MatchedInflow | undefined;
  for (const inflow of inflows) {
    if (inflow.confirmedReconciliationIds.length === 0) continue;
    if (inflow.counterpartyIban === null || inflow.counterpartyIban !== ret.counterpartyIban) continue;
    if (!inflow.amount.equals(ret.amount)) continue;
    if (inflow.bookingDate > ret.bookingDate || inflow.bookingDate < earliest) continue;
    if (newest === undefined || isLater(inflow, newest)) newest = inflow;
  }
  return newest;
}

/**
 * Rules 2–3 and Frage 1: one hint per `CONFIRMED` reconciliation of each return's candidate, unless the user
 * acknowledged that pair. A reconciliation reached by two returns keeps the newer return's hint. Keyed by
 * reconciliation id.
 */
export function returnHintsOf(
  returns: readonly RentReturn[],
  inflows: readonly MatchedInflow[],
  acknowledged: ReadonlySet<string>,
): ReadonlyMap<string, ReturnHint> {
  const hints = new Map<string, ReturnHint & { readonly at: RentReturn }>();
  for (const ret of returns) {
    const candidate = candidateOf(ret, inflows);
    if (candidate === undefined) continue;
    for (const reconciliationId of candidate.confirmedReconciliationIds) {
      if (acknowledged.has(acknowledgementKey(reconciliationId, ret.transactionId))) continue;
      const before = hints.get(reconciliationId);
      if (before !== undefined && !isLater(ret, before.at)) continue;
      hints.set(reconciliationId, { reconciliationId, returnTransactionId: ret.transactionId, returnBookingDate: ret.bookingDate, at: ret });
    }
  }
  return new Map([...hints].map(([id, { at: _at, ...hint }]) => [id, hint]));
}

export type AcknowledgeReturnOutcome =
  | { readonly kind: 'NOT_FOUND' }
  /** The reconciliation carries no hint for that return now (`current`: the hint it carries, if any). */
  | { readonly kind: 'NO_RETURN_HINT'; readonly current: ReturnHint | null }
  | { readonly kind: 'ACKNOWLEDGED'; readonly changed: boolean };

/** §37.15: the computed hints and the stored acknowledgement (migration 0089). */
export interface RentReturnHints {
  /** Keyed by reconciliation id; only those that carry a hint now. */
  hintsFor(mreRealmId: string, reconciliationIds: readonly string[]): Promise<ReadonlyMap<string, ReturnHint>>;
  acknowledge(mreRealmId: string, reconciliationId: string, returnTransactionId: string, actor: AuditActor): Promise<AcknowledgeReturnOutcome>;
}
