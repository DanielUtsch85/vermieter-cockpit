import {
  lettingEndedProposal,
  lettingEndedReviews,
  type LettingEndedAnswer,
  type LettingEndedReview,
  type LoanReviewRepository,
} from '../domains/financing/index.js';
import { centsOf, type BusinessDate, type Money } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { LoanNotFoundError } from './loans.js';

/**
 * The review `LOAN_LETTING_ENDED_REVIEW` on the Loan and its proposal read (api-design.md §58V "Amendment of
 * 2026-12-22", rules 6 and 7; VC-X-115), in the caller's verified Realm. Derived on read; nothing is written.
 */

/** No review for this PropertyReference: L has no end of letting for it (→ 404 NOT_FOUND). */
export class LettingEndedReviewNotFoundError extends Error {
  override readonly name = 'LettingEndedReviewNotFoundError';

  constructor(
    readonly loanId: string,
    readonly propertyReferenceId: string,
  ) {
    super(`Loan ${loanId} has no end of letting for PropertyReference ${propertyReferenceId}`);
  }
}

/** `asOf` before the end of letting `E` (→ 400 with `asOf` `BEFORE_LETTING_END`). */
export class AsOfBeforeLettingEndError extends Error {
  override readonly name = 'AsOfBeforeLettingEndError';

  constructor(readonly lettingEndedOn: BusinessDate) {
    super(`asOf is before the end of letting ${lettingEndedOn}`);
  }
}

type Deps = { readonly repository: LoanReviewRepository };

export type GetLoanReviews = (input: { readonly principal: RealmPrincipal; readonly loanId: string }) => Promise<readonly LettingEndedReview[]>;

/** Rule 6: the reviews of §41.1's single read; an unknown or other-Realm Loan is 404 like the Loan itself. */
export function getLoanReviews(deps: Deps): GetLoanReviews {
  return async ({ principal, loanId }) => {
    const inputs = await deps.repository.reviewInputs(loanId, principal.mreRealmId);
    if (inputs === undefined) throw new LoanNotFoundError(loanId);
    return lettingEndedReviews(inputs.loan.borrowerPartyIds, inputs.sets, inputs.ownerships);
  };
}

export type GetLettingEndedProposal = (input: {
  readonly principal: RealmPrincipal;
  readonly loanId: string;
  readonly propertyReferenceId: string;
  /** EUR, ≥ 0 (the API checks it); absent: the review without a number. */
  readonly usableProceeds?: Money;
  /** Default `E`. */
  readonly asOf?: BusinessDate;
}) => Promise<LettingEndedAnswer>;

/** Rule 7: `GET /loans/{loanId}/reviews/letting-ended` (no write). */
export function getLettingEndedProposal(deps: Deps): GetLettingEndedProposal {
  return async ({ principal, loanId, propertyReferenceId, usableProceeds, asOf }) => {
    const inputs = await deps.repository.proposalInputs(loanId, principal.mreRealmId, propertyReferenceId);
    if (inputs === undefined) throw new LoanNotFoundError(loanId);
    const outcome = lettingEndedProposal(inputs, propertyReferenceId, usableProceeds === undefined ? null : centsOf(usableProceeds), asOf ?? null);
    switch (outcome.kind) {
      case 'ANSWER':
        return outcome.answer;
      case 'NO_REVIEW':
        throw new LettingEndedReviewNotFoundError(loanId, propertyReferenceId);
      case 'AS_OF_BEFORE_LETTING_END':
        throw new AsOfBeforeLettingEndError(outcome.lettingEndedOn);
    }
  };
}
