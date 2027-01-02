import {
  borrowerChangeFingerprint,
  periodOn,
  type BorrowerChangeRefusal,
  type BorrowerChangeRequest,
  type LoanRefusal,
  type LoanBorrowerPeriodRepository,
  type LoanBorrowerPeriodView,
} from '../domains/financing/index.js';
import type { BusinessDate } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, VersionConflictError } from './errors.js';
import { OwnerInactiveError } from './ownerships.js';
import { PartyNotFoundError } from './parties.js';

/**
 * A dated history of a Loan's borrowers (`financing.md` "Amendment of 2027-01-01", rules 3 and 4; VC-X-149), in the
 * caller's verified Realm. Input arrives validated and normalised from the API boundary (1–20 Parties without
 * duplicates, the reason trimmed).
 */

/**
 * A refusal the Loan area already answers (VC-X-142): `LOAN_NOT_FOUND`, `LOAN_NOT_ACTIVE`, `LOAN_FIELDS_INVALID`. The
 * borrower-change routes answer it from the Loan table (`api/error-answers/loans.ts`), so the answer is the Loan's.
 */
export class BorrowerLoanRefusedError extends Error {
  override readonly name = 'BorrowerLoanRefusedError';

  constructor(readonly refusal: LoanRefusal) {
    super(refusal.reason);
  }
}

/** Rule 3, checks 4 and 5 (→ 422 with the refusal's code and details). */
export class BorrowerChangeRefusedError extends Error {
  override readonly name = 'BorrowerChangeRefusedError';

  constructor(readonly refusal: BorrowerChangeRefusal) {
    super(refusal.kind);
  }
}

export class LoanBorrowerPeriodNotFoundError extends Error {
  override readonly name = 'LoanBorrowerPeriodNotFoundError';

  constructor(readonly borrowerPeriodId: string) {
    super(`LoanBorrowerPeriod ${borrowerPeriodId} not found`);
  }
}

/** Only the latest change is voided (→ 409 BORROWER_CHANGE_NOT_LAST). */
export class BorrowerChangeNotLastError extends Error {
  override readonly name = 'BorrowerChangeNotLastError';

  constructor(
    readonly borrowerPeriodId: string,
    readonly laterBorrowerPeriodId: string,
  ) {
    super(`LoanBorrowerPeriod ${borrowerPeriodId} is followed by ${laterBorrowerPeriodId}`);
  }
}

/** The borrowers from the start of the Loan are never voided (→ 409 FIRST_BORROWER_PERIOD). */
export class FirstBorrowerPeriodError extends Error {
  override readonly name = 'FirstBorrowerPeriodError';

  constructor(readonly borrowerPeriodId: string) {
    super(`LoanBorrowerPeriod ${borrowerPeriodId} is the first period of its Loan`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

export type CreateBorrowerChange = (
  input: BorrowerChangeRequest & {
    readonly principal: RealmPrincipal;
    readonly loanId: string;
    readonly expectedVersions?: readonly number[];
    readonly idempotencyKey?: string;
  },
) => Promise<{ readonly period: LoanBorrowerPeriodView; readonly replayed: boolean }>;

export function createBorrowerChange(deps: { readonly repository: LoanBorrowerPeriodRepository }): CreateBorrowerChange {
  return async ({ principal, loanId, expectedVersions, idempotencyKey, ...request }) => {
    const outcome = await deps.repository.create(
      loanId,
      principal.mreRealmId,
      request,
      actorOf(principal),
      expectedVersions,
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: borrowerChangeFingerprint(loanId, request) },
    );
    switch (outcome.kind) {
      case 'CREATED':
        return { period: outcome.period, replayed: false };
      case 'REPLAYED':
        return { period: outcome.period, replayed: true };
      case 'IDEMPOTENCY_CONFLICT':
        throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
      case 'LOAN_NOT_FOUND':
        throw new BorrowerLoanRefusedError({ reason: 'LOAN_NOT_FOUND', details: { loanId } });
      case 'INVALID':
        throw new BorrowerLoanRefusedError({ reason: 'LOAN_FIELDS_INVALID', details: { fields: outcome.errors } });
      case 'LOAN_NOT_ACTIVE':
        throw new BorrowerLoanRefusedError({ reason: 'LOAN_NOT_ACTIVE', details: { loanId, status: outcome.status } });
      case 'PARTY_NOT_FOUND':
        throw new PartyNotFoundError(outcome.partyId);
      case 'PARTY_INACTIVE':
        throw new OwnerInactiveError(outcome.partyId);
      case 'VERSION_CONFLICT':
        throw new VersionConflictError(outcome.expectedVersions, outcome.currentVersion);
      default:
        throw new BorrowerChangeRefusedError(outcome);
    }
  };
}

export type VoidBorrowerChange = (input: {
  readonly principal: RealmPrincipal;
  readonly loanId: string;
  readonly borrowerPeriodId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<{ readonly period: LoanBorrowerPeriodView; readonly changed: boolean }>;

export function voidBorrowerChange(deps: { readonly repository: LoanBorrowerPeriodRepository; readonly now?: () => Date }): VoidBorrowerChange {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, loanId, borrowerPeriodId, reason, expectedVersions }) => {
    const outcome = await deps.repository.void(loanId, borrowerPeriodId, principal.mreRealmId, reason, now(), actorOf(principal), expectedVersions);
    switch (outcome.kind) {
      case 'VOIDED':
        return { period: outcome.period, changed: outcome.changed };
      case 'NOT_FOUND':
        throw new LoanBorrowerPeriodNotFoundError(borrowerPeriodId);
      case 'LOAN_NOT_ACTIVE':
        throw new BorrowerLoanRefusedError({ reason: 'LOAN_NOT_ACTIVE', details: { loanId, status: outcome.status } });
      case 'BORROWER_CHANGE_NOT_LAST':
        throw new BorrowerChangeNotLastError(borrowerPeriodId, outcome.laterBorrowerPeriodId);
      case 'FIRST_BORROWER_PERIOD':
        throw new FirstBorrowerPeriodError(borrowerPeriodId);
      // As rule 3's change naming an inactive Party: the same answer (nach Vollmacht des Projektinhabers, 2027-01-02).
      case 'PARTY_INACTIVE':
        throw new OwnerInactiveError(outcome.partyId);
      case 'VERSION_CONFLICT':
        throw new VersionConflictError(outcome.expectedVersions, outcome.currentVersion);
    }
  };
}

export type ListBorrowerChanges = (input: { readonly principal: RealmPrincipal; readonly loanId: string }) => Promise<readonly LoanBorrowerPeriodView[]>;

/** Rule 4's read: every period, `VOID` included, in `validFrom`, then `createdAt` order, with `validUntil`. */
export function listBorrowerChanges(deps: { readonly repository: LoanBorrowerPeriodRepository }): ListBorrowerChanges {
  return async ({ principal, loanId }) => {
    const periods = await deps.repository.list(loanId, principal.mreRealmId);
    if (periods === undefined) throw new BorrowerLoanRefusedError({ reason: 'LOAN_NOT_FOUND', details: { loanId } });
    return periods;
  };
}

/** `?asOf=d`: the `VALID` period covering `d`, or `null` before the Loan's `startDate`. */
export type GetBorrowerPeriodOn = (input: {
  readonly principal: RealmPrincipal;
  readonly loanId: string;
  readonly asOf: BusinessDate;
}) => Promise<LoanBorrowerPeriodView | null>;

export function getBorrowerPeriodOn(deps: { readonly repository: LoanBorrowerPeriodRepository }): GetBorrowerPeriodOn {
  return async ({ principal, loanId, asOf }) => {
    const periods = await deps.repository.list(loanId, principal.mreRealmId);
    if (periods === undefined) throw new BorrowerLoanRefusedError({ reason: 'LOAN_NOT_FOUND', details: { loanId } });
    return periodOn(periods, asOf);
  };
}
