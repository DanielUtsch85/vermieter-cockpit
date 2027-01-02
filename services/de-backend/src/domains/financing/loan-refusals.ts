import type { BusinessDate, VersionConflict } from '../../shared/index.js';
import type { LoanFieldError, LoanStatus } from './loan.js';

/**
 * Why a Loan command or read is refused (VC-X-142, issue #624 step 2): a value, not an error class. The domain plans
 * and the repository produce it; `application/loans.ts` passes it on unchanged; only the API's table
 * (`api/error-answers/loans.ts`) turns a `reason` into an HTTP answer. `details` may carry more than the answer sends
 * (e.g. `loanId` on `LOAN_NOT_ACTIVE`); the table decides what goes on the wire.
 */
export type LoanRefusal =
  | { readonly reason: 'LOAN_NOT_FOUND'; readonly details: { readonly loanId: string } }
  | { readonly reason: 'PARTY_NOT_FOUND'; readonly details: { readonly partyId: string } }
  | { readonly reason: 'ACQUISITION_NOT_FOUND'; readonly details: { readonly acquisitionId: string } }
  | { readonly reason: 'PARTY_INACTIVE'; readonly details: { readonly partyId: string } }
  | { readonly reason: 'IDEMPOTENCY_CONFLICT'; readonly details: Record<string, never> }
  /** `VOID` or `CLOSED`: no amend (a no-op included), no close with other values. */
  | { readonly reason: 'LOAN_NOT_ACTIVE'; readonly details: { readonly loanId: string; readonly status: LoanStatus } }
  /** A rule over the amended Loan's merged fields. */
  | { readonly reason: 'LOAN_FIELDS_INVALID'; readonly details: { readonly fields: readonly LoanFieldError[] } }
  | { readonly reason: 'VERSION_CONFLICT'; readonly details: { readonly expectedVersions: readonly number[]; readonly currentVersion: number } }
  /** A closed Loan is final (void). */
  | { readonly reason: 'LOAN_CLOSED'; readonly details: { readonly loanId: string } }
  /** Splits reference the Loan, reversals included (void; from VC-3-05). */
  | { readonly reason: 'LOAN_HAS_SPLITS'; readonly details: { readonly loanId: string; readonly transactionIds: readonly string[] } }
  /** `CLOSED` Loans name this one as their refinancing (void; §41.7, review on #71). */
  | { readonly reason: 'LOAN_REFINANCES'; readonly details: { readonly loanId: string; readonly loanIds: readonly string[] } }
  | { readonly reason: 'CLOSING_BEFORE_DEBT'; readonly details: { readonly debtFrom: BusinessDate } }
  /** The named refinancing Loan is unknown or of another Realm. */
  | { readonly reason: 'REFINANCING_LOAN_NOT_FOUND'; readonly details: { readonly refinancedByLoanId: string } }
  | { readonly reason: 'REFINANCING_LOAN_NOT_ACTIVE'; readonly details: { readonly status: LoanStatus } }
  /** Splits that could still count lie after the closing date, by booking date, then id. */
  | { readonly reason: 'SPLITS_AFTER_CLOSING'; readonly details: { readonly transactionIds: readonly string[] } }
  /** `REPAID` while the actual remaining debt on the closing date is not 0; `actual`: signed cents. */
  | { readonly reason: 'REMAINING_DEBT_NOT_ZERO'; readonly details: { readonly actual: bigint } };

/** What a Loan use case answers: its value, or the refusal. */
export type LoanResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: LoanRefusal };

/** A plan's or repository outcome's refusal. */
export interface LoanRefused {
  readonly kind: 'REFUSED';
  readonly refusal: LoanRefusal;
}

export const refused = (refusal: LoanRefusal): LoanRefused => ({ kind: 'REFUSED', refusal });

/** `checkVersion`'s conflict as a Loan refusal. */
export const versionRefused = (conflict: VersionConflict): LoanRefused =>
  refused({ reason: 'VERSION_CONFLICT', details: { expectedVersions: conflict.expectedVersions, currentVersion: conflict.currentVersion } });
