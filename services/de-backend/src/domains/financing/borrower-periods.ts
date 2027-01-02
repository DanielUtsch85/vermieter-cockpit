import { addDays, type AuditActor, type BusinessDate, type VersionConflict } from '../../shared/index.js';
import type { Loan, LoanFieldError, LoanStatus } from './loan.js';

/**
 * A dated history of a Loan's borrowers (`financing.md` "Amendment of 2027-01-01", VC-X-149; Entscheidung des
 * Projektinhabers, 2027-01-02, questions 1–4 as proposed). Each Loan has an append-only list of borrower periods; the
 * `VALID` ones are gap-free from the Loan's `startDate`, and the Loan's `borrowerPartyIds` mirrors the latest of them
 * (rule 2). Pure functions; the repository reads the rows under the Loan's lock and passes them in.
 */

export const BORROWER_PERIOD_STATUSES = ['VALID', 'VOID'] as const;
export type BorrowerPeriodStatus = (typeof BORROWER_PERIOD_STATUSES)[number];

export interface LoanBorrowerPeriod {
  readonly id: string;
  readonly loanId: string;
  readonly status: BorrowerPeriodStatus;
  readonly validFrom: BusinessDate;
  /** 1–20, in the order given; the lender is never one of them. */
  readonly borrowerPartyIds: readonly string[];
  /** The change's document (rule 3); `null` only on the first period, the Loan's own list from its `startDate`. */
  readonly reason: string | null;
  readonly createdAt: Date;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly version: number;
}

/** A period with its derived end: the day before the next `VALID` period's start, `null` for the latest (and a `VOID` one). */
export interface LoanBorrowerPeriodView extends LoanBorrowerPeriod {
  readonly validUntil: BusinessDate | null;
}

/** Every period in `validFrom`, then `createdAt` order, each `VALID` one with its `validUntil` (rule 4's list). */
export function withPeriodEnds(periods: readonly LoanBorrowerPeriod[]): LoanBorrowerPeriodView[] {
  const sorted = [...periods].sort((a, b) =>
    a.validFrom !== b.validFrom ? (a.validFrom < b.validFrom ? -1 : 1) : a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
  );
  const valid = sorted.filter((p) => p.status === 'VALID');
  return sorted.map((p) => {
    if (p.status !== 'VALID') return { ...p, validUntil: null };
    const next = valid[valid.indexOf(p) + 1];
    return { ...p, validUntil: next === undefined ? null : addDays(next.validFrom, -1) };
  });
}

/** The `VALID` period covering `day`, or `null` before the first period starts (`?asOf=`). */
export function periodOn(periods: readonly LoanBorrowerPeriodView[], day: BusinessDate): LoanBorrowerPeriodView | null {
  return periods.find((p) => p.status === 'VALID' && p.validFrom <= day && (p.validUntil === null || day <= p.validUntil)) ?? null;
}

/**
 * The borrowers of a Loan as the attribution, the end of letting and the capitalised items read them: a plain list (one
 * list for every date, as before VC-X-149 and as a test writes it) or the dated history of its `VALID` periods.
 */
export interface BorrowerHistory {
  /** The `VALID` periods in `validFrom` order; at least one. */
  readonly periods: readonly { readonly validFrom: BusinessDate; readonly borrowerPartyIds: readonly string[] }[];
}
export type Borrowers = readonly string[] | BorrowerHistory;

const isHistory = (borrowers: Borrowers): borrowers is BorrowerHistory => 'periods' in borrowers;

/**
 * The borrowers valid on `day` (rules 6–8): those of the latest `VALID` period starting on or before it. The first
 * period also stands for the days before the Loan's `startDate`, so a Loan without a dated change reads one list for
 * every date, exactly as before.
 */
export function borrowersOn(borrowers: Borrowers, day: BusinessDate): readonly string[] {
  if (!isHistory(borrowers)) return borrowers;
  let current = borrowers.periods[0]?.borrowerPartyIds ?? [];
  for (const p of borrowers.periods) if (p.validFrom <= day) current = p.borrowerPartyIds;
  return current;
}

/** Every borrower of any `VALID` period, in id order (the holdings of VC-X-146 rule 6 as decided on its code PR). */
export function everyBorrowerOf(borrowers: Borrowers): string[] {
  const all = isHistory(borrowers) ? borrowers.periods.flatMap((p) => p.borrowerPartyIds) : borrowers;
  return [...new Set(all)].sort();
}

/**
 * The spans of the history (inclusive, `null` open): the first from the beginning of time, each later one from its
 * `validFrom` to the day before the next. One span for a plain list.
 */
export function borrowerSpans(
  borrowers: Borrowers,
): { readonly from: BusinessDate | null; readonly until: BusinessDate | null; readonly ids: readonly string[] }[] {
  if (!isHistory(borrowers)) return [{ from: null, until: null, ids: borrowers }];
  return borrowers.periods.map((p, i) => {
    const next = borrowers.periods[i + 1];
    return { from: i === 0 ? null : p.validFrom, until: next === undefined ? null : addDays(next.validFrom, -1), ids: p.borrowerPartyIds };
  });
}

/** The history of a Loan's periods (only the `VALID` ones count). */
export function historyOf(periods: readonly Pick<LoanBorrowerPeriod, 'status' | 'validFrom' | 'borrowerPartyIds'>[]): BorrowerHistory {
  return {
    periods: periods
      .filter((p) => p.status === 'VALID')
      .sort((a, b) => (a.validFrom < b.validFrom ? -1 : a.validFrom > b.validFrom ? 1 : 0))
      .map((p) => ({ validFrom: p.validFrom, borrowerPartyIds: p.borrowerPartyIds })),
  };
}

/** The request of rule 3, validated and normalised at the API boundary (1–20 Parties, no duplicates, reason trimmed). */
export interface BorrowerChangeRequest {
  readonly validFrom: BusinessDate;
  readonly borrowerPartyIds: readonly string[];
  readonly reason: string;
}

/** Identity of a change for `Idempotency-Key` replays (§15): the Loan and the normalised body. */
export function borrowerChangeFingerprint(loanId: string, request: BorrowerChangeRequest): string {
  return JSON.stringify([loanId, request.validFrom, request.borrowerPartyIds, request.reason]);
}

export type BorrowerChangeRefusal =
  { readonly kind: 'BORROWER_CHANGE_NOT_APPENDED'; readonly lastValidFrom: BusinessDate } | { readonly kind: 'BORROWERS_UNCHANGED' };

export type BorrowerChangePlan =
  | { readonly kind: 'APPEND'; readonly newPartyIds: readonly string[] }
  | { readonly kind: 'INVALID'; readonly errors: readonly LoanFieldError[] }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | BorrowerChangeRefusal;

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set([...a, ...b]).size === new Set(a).size;

/**
 * Rule 3's checks 1 (the lender, §41.1's `LENDER_IS_BORROWER` at the borrower's position), 3, 4 and 5 in that order;
 * `newPartyIds`: the Parties not in the latest period, in the order given (check 6 is the caller's, under its locks).
 */
export function planBorrowerChange(
  loan: Loan,
  valid: readonly Pick<LoanBorrowerPeriod, 'validFrom' | 'borrowerPartyIds'>[],
  request: BorrowerChangeRequest,
): BorrowerChangePlan {
  const lender = request.borrowerPartyIds.indexOf(loan.lenderPartyId);
  if (lender !== -1) return { kind: 'INVALID', errors: [{ field: `borrowerPartyIds.${lender}`, code: 'LENDER_IS_BORROWER' }] };
  if (loan.status !== 'ACTIVE') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const latest = [...valid].sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1)).at(-1);
  const lastValidFrom = latest?.validFrom ?? loan.startDate;
  // The first period starts on `startDate`, so a day before it is not appended either (no field code of its own).
  if (request.validFrom <= lastValidFrom) return { kind: 'BORROWER_CHANGE_NOT_APPENDED', lastValidFrom };
  const current = latest?.borrowerPartyIds ?? loan.borrowerPartyIds;
  if (sameSet(request.borrowerPartyIds, current)) return { kind: 'BORROWERS_UNCHANGED' };
  return { kind: 'APPEND', newPartyIds: request.borrowerPartyIds.filter((id) => !current.includes(id)) };
}

export type VoidBorrowerChangePlan =
  | { readonly kind: 'VOID'; readonly restored: readonly string[] }
  /** Already void: a 200 no-op whatever the reason or version; the first reason and time stay. */
  | { readonly kind: 'UNCHANGED' }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | { readonly kind: 'BORROWER_CHANGE_NOT_LAST'; readonly laterBorrowerPeriodId: string }
  | { readonly kind: 'FIRST_BORROWER_PERIOD' };

/** Rule 4's order after `404`: already `VOID` → not `ACTIVE` → a later `VALID` period → the first period. */
export function planVoidBorrowerChange(loan: Loan, period: LoanBorrowerPeriod, periods: readonly LoanBorrowerPeriod[]): VoidBorrowerChangePlan {
  if (period.status === 'VOID') return { kind: 'UNCHANGED' };
  if (loan.status !== 'ACTIVE') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const valid = historyOf(periods).periods;
  const later = periods.filter((p) => p.status === 'VALID' && p.validFrom > period.validFrom).sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1))[0];
  if (later !== undefined) return { kind: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: later.id };
  if (period.validFrom === loan.startDate || valid.length <= 1) return { kind: 'FIRST_BORROWER_PERIOD' };
  const before = valid[valid.length - 2] as (typeof valid)[number];
  return { kind: 'VOID', restored: before.borrowerPartyIds };
}

export type CreateBorrowerChangeOutcome =
  | { readonly kind: 'CREATED'; readonly period: LoanBorrowerPeriodView }
  | { readonly kind: 'REPLAYED'; readonly period: LoanBorrowerPeriodView }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'LOAN_NOT_FOUND' }
  | { readonly kind: 'PARTY_NOT_FOUND'; readonly partyId: string }
  | { readonly kind: 'PARTY_INACTIVE'; readonly partyId: string }
  | Exclude<BorrowerChangePlan, { kind: 'APPEND' }>
  | VersionConflict;

export type VoidBorrowerChangeOutcome =
  | { readonly kind: 'VOIDED'; readonly period: LoanBorrowerPeriodView; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | Exclude<VoidBorrowerChangePlan, { kind: 'VOID' | 'UNCHANGED' }>
  | VersionConflict
  /**
   * The list the void restores names a Party that is no longer `ACTIVE` and is not in today's list (nach Vollmacht des
   * Projektinhabers, AGENTS.md §33A, 2027-01-02): refused as rule 3's change naming an inactive Party, before any write.
   */
  | { readonly kind: 'PARTY_INACTIVE'; readonly partyId: string };

/** Persistence port of the history, implemented in infrastructure/postgres. Everything is scoped to the given Realm. */
export interface LoanBorrowerPeriodRepository {
  /**
   * Rule 3 in one READ COMMITTED transaction: claims the key, locks the newly named Parties `FOR SHARE` in id order, then
   * the Loan `FOR UPDATE`, appends the period and writes the mirror (`version` + 1) and an AuditRecord.
   */
  create(
    loanId: string,
    mreRealmId: string,
    request: BorrowerChangeRequest,
    actor: AuditActor,
    expectedVersions?: readonly number[],
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateBorrowerChangeOutcome>;
  /** Rule 4: the Loan `FOR UPDATE`, then the period is voided and the mirror returns to the period before. */
  void(
    loanId: string,
    borrowerPeriodId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidBorrowerChangeOutcome>;
  /** Every period of the Loan with `validUntil`, in one read-only snapshot; `undefined` for an unknown or foreign Loan. */
  list(loanId: string, mreRealmId: string): Promise<readonly LoanBorrowerPeriodView[] | undefined>;
}
