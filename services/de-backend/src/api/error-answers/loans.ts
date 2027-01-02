import type { LoanRefusal } from '../../application/index.js';
import { signedEurCents } from '../cents.js';
import { answer, type ErrorAnswer } from './answer.js';

type DetailsOf<R extends LoanRefusal['reason']> = Extract<LoanRefusal, { reason: R }>['details'];

/**
 * The answers to the Loan commands' and read's refusals (VC-X-142, #624 step 2): the only place in the Loan area with
 * an HTTP status. One row per `LoanRefusal['reason']`, so a reason without a row is a type error. Each row sends
 * exactly today's answer (pinned whole by `loan-refusals.e2e.test.ts`); fields of `details` a row does not name (e.g.
 * `loanId` on `LOAN_NOT_ACTIVE`) stay internal. The Party, Acquisition, idempotency and version texts are those of
 * `party.ts`, `ownership.ts` and `common.ts`, whose classes the other modules still throw.
 */
export const LOAN_REFUSAL_ANSWERS: { readonly [R in LoanRefusal['reason']]: (details: DetailsOf<R>) => ErrorAnswer } = {
  LOAN_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Loan not found.', { loanId: d.loanId }),
  PARTY_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Party not found.', { partyId: d.partyId }),
  ACQUISITION_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Acquisition not found.', { acquisitionId: d.acquisitionId }),
  PARTY_INACTIVE: (d) => answer(422, 'PARTY_INACTIVE', 'A Party named here must be active.', { partyId: d.partyId }),
  IDEMPOTENCY_CONFLICT: () => answer(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
  LOAN_NOT_ACTIVE: (d) => answer(409, 'CONFLICT', `The Loan is ${d.status}.`, { reason: 'LOAN_NOT_ACTIVE', status: d.status }),
  LOAN_FIELDS_INVALID: (d) => answer(400, 'VALIDATION_ERROR', 'Validation failed.', { fields: d.fields }),
  VERSION_CONFLICT: (d) =>
    answer(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', {
      expectedVersions: d.expectedVersions,
      currentVersion: d.currentVersion,
    }),
  LOAN_CLOSED: (d) => answer(409, 'CONFLICT', 'A closed Loan is final.', { reason: 'LOAN_CLOSED', loanId: d.loanId }),
  LOAN_HAS_SPLITS: (d) => answer(409, 'CONFLICT', 'Splits reference the Loan.', { reason: 'LOAN_HAS_SPLITS', transactionIds: d.transactionIds }),
  LOAN_REFINANCES: (d) => answer(409, 'CONFLICT', 'A closed Loan names this one as its refinancing.', { reason: 'LOAN_REFINANCES', loanIds: d.loanIds }),
  CLOSING_BEFORE_DEBT: (d) => answer(422, 'CLOSING_BEFORE_DEBT', 'The closing date is before the debt starts.', { debtFrom: d.debtFrom }),
  REFINANCING_LOAN_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Refinancing Loan not found.', { refinancedByLoanId: d.refinancedByLoanId }),
  REFINANCING_LOAN_NOT_ACTIVE: (d) => answer(422, 'REFINANCING_LOAN_NOT_ACTIVE', 'The refinancing Loan must be ACTIVE.', { status: d.status }),
  SPLITS_AFTER_CLOSING: (d) =>
    answer(409, 'CONFLICT', 'Splits name the Loan after the closing date.', { reason: 'SPLITS_AFTER_CLOSING', transactionIds: d.transactionIds }),
  REMAINING_DEBT_NOT_ZERO: (d) =>
    answer(409, 'CONFLICT', 'The remaining debt on the closing date is not 0.', { reason: 'REMAINING_DEBT_NOT_ZERO', actual: signedEurCents(d.actual) }),
};

/** The HTTP answer to a Loan refusal. */
export function loanRefusalAnswer(refusal: LoanRefusal): ErrorAnswer {
  return (LOAN_REFUSAL_ANSWERS[refusal.reason] as (details: LoanRefusal['details']) => ErrorAnswer)(refusal.details);
}
