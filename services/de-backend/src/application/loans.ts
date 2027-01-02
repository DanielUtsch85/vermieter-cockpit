import {
  createFingerprint,
  type CloseRequest,
  type LoanRefused,
  type LoanResult,
  type Loan,
  type LoanChanges,
  type LoanData,
  type LoanFilter,
  type LoanPage,
  type LoanRepository,
  type LoanStatus,
} from '../domains/financing/index.js';
import type { BusinessDate } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';

/**
 * Loan commands and reads (api-design.md §41.1, backlog VC-3-01), in the caller's verified Realm. Input arrives
 * validated and normalized from the API boundary (principal > 0, texts trimmed, the cross-field rules checked).
 *
 * A refusal is a value (VC-X-142, #624 step 2): each command answers a `LoanResult`, the `LoanRefusal` exactly as the
 * domain plan or the repository made it; no error class per reason, no HTTP here (`api/error-answers/loans.ts`).
 */

/** The Loan is unknown or of another Realm (→ 404). Not thrown by this file's commands; kept for the other Loan paths. */
export class LoanNotFoundError extends Error {
  override readonly name = 'LoanNotFoundError';

  constructor(readonly loanId: string) {
    super(`Loan ${loanId} not found`);
  }
}

/**
 * `VOID` or `CLOSED` (→ 409 LOAN_NOT_ACTIVE). Not thrown by this file's commands any more (they return a
 * `LoanRefusal`); kept for the terms, allocations, debt and split paths.
 */
export class LoanNotActiveError extends Error {
  override readonly name = 'LoanNotActiveError';

  constructor(
    readonly loanId: string,
    readonly status: LoanStatus,
  ) {
    super(`Loan ${loanId} is ${status}`);
  }
}

/** A split or a booking date after a `CLOSED` Loan's closing date (→ 409 LOAN_CLOSED; §41.7). */
export class LoanClosedOnError extends Error {
  override readonly name = 'LoanClosedOnError';

  constructor(
    readonly loanId: string,
    readonly closingDate: BusinessDate,
  ) {
    super(`Loan ${loanId} was closed on ${closingDate}`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

/** A repository outcome as the command's result: the refusal unchanged, or `value` of the written outcome. */
function resultOf<O extends { readonly kind: string }, T>(outcome: O | LoanRefused, value: (outcome: O) => T): LoanResult<T> {
  return outcome.kind === 'REFUSED' ? { ok: false, refusal: (outcome as LoanRefused).refusal } : { ok: true, value: value(outcome as O) };
}

export interface CreateLoanInput extends LoanData {
  readonly principal: RealmPrincipal;
  readonly idempotencyKey?: string;
}

export type CreateLoan = (input: CreateLoanInput) => Promise<LoanResult<{ readonly loan: Loan; readonly replayed: boolean }>>;

export function createLoan(deps: { readonly repository: LoanRepository }): CreateLoan {
  return async ({ principal, idempotencyKey, ...fields }) => {
    const loan = { mreRealmId: principal.mreRealmId, ...fields };
    const outcome = await deps.repository.create(
      loan,
      actorOf(principal),
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: createFingerprint(loan) },
    );
    return resultOf(outcome, (written) => ({ loan: written.loan, replayed: written.kind === 'REPLAYED' }));
  };
}

export type GetLoan = (input: { readonly principal: RealmPrincipal; readonly loanId: string }) => Promise<LoanResult<Loan>>;

export function getLoan(deps: { readonly repository: LoanRepository }): GetLoan {
  return async ({ principal, loanId }) => {
    const loan = await deps.repository.findById(loanId, principal.mreRealmId);
    // Unknown and other-Realm Loans look the same, so existence does not leak.
    if (loan === undefined) return { ok: false, refusal: { reason: 'LOAN_NOT_FOUND', details: { loanId } } };
    return { ok: true, value: loan };
  };
}

export type ListLoans = (input: {
  readonly principal: RealmPrincipal;
  readonly filter: LoanFilter;
  readonly page: { readonly page: number; readonly pageSize: number };
}) => Promise<LoanPage>;

export function listLoans(deps: { readonly repository: LoanRepository }): ListLoans {
  return ({ principal, filter, page }) => deps.repository.list(principal.mreRealmId, filter, page);
}

/** The written (or unchanged) Loan of amend, void and close. */
export type LoanChange = LoanResult<{ readonly loan: Loan; readonly changed: boolean }>;

export type AmendLoan = (input: {
  readonly principal: RealmPrincipal;
  readonly loanId: string;
  readonly changes: LoanChanges;
  readonly expectedVersions?: readonly number[];
}) => Promise<LoanChange>;

export function amendLoan(deps: { readonly repository: LoanRepository }): AmendLoan {
  return async ({ principal, loanId, changes, expectedVersions }) => {
    const outcome = await deps.repository.amend(loanId, principal.mreRealmId, changes, actorOf(principal), expectedVersions);
    return resultOf(outcome, ({ loan, changed }) => ({ loan, changed }));
  };
}

export type VoidLoan = (input: {
  readonly principal: RealmPrincipal;
  readonly loanId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<LoanChange>;

export function voidLoan(deps: { readonly repository: LoanRepository; readonly now?: () => Date }): VoidLoan {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, loanId, reason, expectedVersions }) => {
    const outcome = await deps.repository.void(loanId, principal.mreRealmId, reason, now(), actorOf(principal), expectedVersions);
    return resultOf(outcome, ({ loan, changed }) => ({ loan, changed }));
  };
}

export type CloseLoan = (
  input: CloseRequest & { readonly principal: RealmPrincipal; readonly loanId: string; readonly expectedVersions?: readonly number[] },
) => Promise<LoanChange>;

/** §41.7's close; a repeat with the same values is a no-op. */
export function closeLoan(deps: { readonly repository: LoanRepository }): CloseLoan {
  return async ({ principal, loanId, expectedVersions, ...request }) => {
    const outcome = await deps.repository.close(loanId, principal.mreRealmId, request, actorOf(principal), expectedVersions);
    return resultOf(outcome, ({ loan, changed }) => ({ loan, changed }));
  };
}
