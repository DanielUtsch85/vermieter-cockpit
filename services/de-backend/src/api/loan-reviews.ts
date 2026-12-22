import { z } from 'zod';
import { formatShare, type LettingEndedAnswer, type LettingEndedReview } from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { businessDate } from './acquisitions.js';
import { eurCents, signedEurCents } from './cents.js';
import { eurQueryAmount, RESOURCE_ID } from './validation.js';

/**
 * The review `LOAN_LETTING_ENDED_REVIEW` on the Loan and its proposal read (api-design.md §58V "Amendment of
 * 2026-12-22", rules 6 and 7; VC-X-115): the query and the answers.
 */

/** Rule 7's inputs: P required; `usableProceeds` an EUR amount ≥ 0 (absent: no number); `asOf` a business day (default `E`). */
export const proposalQuery = z.object({
  propertyReferenceId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()),
  usableProceeds: eurQueryAmount.optional(),
  asOf: businessDate.optional(),
});

export type ProposalQuery = z.output<typeof proposalQuery>;

/** Rule 6: a review on §41.1's single read; `proposal` is always `null` there (it has no inputs). */
export function toReviewDto(r: LettingEndedReview) {
  return {
    code: r.code,
    propertyReferenceId: r.propertyReferenceId,
    lettingEndedOn: r.lettingEndedOn,
    open: r.open,
    resolvedBySetId: r.resolvedBySetId,
    proposal: null,
  };
}

/** Rule 7: the review with what DE knows, and the proposal of a ratio, `null` when an input is missing. */
export function toProposalDto(loanId: string, a: LettingEndedAnswer) {
  const p = a.proposal;
  return {
    loanId,
    code: a.code,
    propertyReferenceId: a.propertyReferenceId,
    lettingEndedOn: a.lettingEndedOn,
    open: a.open,
    resolvedBySetId: a.resolvedBySetId,
    remainingDebtAtEnd: a.remainingDebtAtEnd === null ? null : signedEurCents(a.remainingDebtAtEnd),
    salePrice: a.salePrice === null ? null : a.salePrice.toJSON(),
    proposal:
      p === null
        ? null
        : {
            asOf: p.asOf,
            usableProceeds: eurCents(p.usableProceeds),
            notRepayableDebt: eurCents(p.notRepayableDebt),
            continuedDebt: signedEurCents(p.continuedDebt),
            ratio: p.ratio === null ? null : formatShare(p.ratio),
          },
  };
}
