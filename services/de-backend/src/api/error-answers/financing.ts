import {
  AllocationNotLastError,
  BorrowerChangeNotLastError,
  BorrowerChangeRefusedError,
  BorrowerLoanRefusedError,
  FirstBorrowerPeriodError,
  LoanBorrowerPeriodNotFoundError,
  AllocationRefusedError,
  AsOfBeforeLettingEndError,
  LettingEndedReviewNotFoundError,
  LoanAllocationSetNotFoundError,
  LoanBalanceStatementNotFoundError,
  LoanClosedOnError,
  LoanNotActiveError,
  LoanNotAllocatedError,
  LoanNotFoundError,
  LoanTermsNotFoundError,
  NoScheduleError,
  PaymentNotProposableError,
  ProposalTransactionNotFoundError,
  StatementAfterClosingError,
  StatementBeforeDebtError,
  TermsNotLastError,
  TermsRefusedError,
} from '../../application/index.js';
import { eurCents } from '../cents.js';
import { answer, on, validation } from './answer.js';
import { loanRefusalAnswer } from './loans.js';

/** The answers to the financing module's errors (part of the central table, `../error-answers.ts`). */
export const FINANCING_ANSWERS = [
  on(AllocationNotLastError, (error) =>
    answer(409, 'CONFLICT', 'Only the last set is voided.', { reason: 'ALLOCATION_NOT_LAST', laterAllocationSetId: error.laterAllocationSetId }),
  ),
  on(AllocationRefusedError, (error) => {
    const r = error.refusal;
    const details =
      r.kind === 'ALLOCATION_BEFORE_DEBT'
        ? { debtFrom: r.debtFrom }
        : r.kind === 'ALLOCATION_NOT_APPENDED'
          ? { lastValidFrom: r.lastValidFrom }
          : r.kind === 'LETTING_NOT_ENDED'
            ? // §58V amendment of 2026-12-22, rule 3 (VC-X-115): both null for a first set.
              { propertyReferenceId: r.propertyReferenceId, lettingEndedOn: r.lettingEndedOn }
            : { acquisitionId: r.acquisitionId };
    return answer(422, r.kind, 'The set cannot be appended.', details);
  }),
  // VC-X-149 (Amendment of 2027-01-01, rules 3 and 4): the dated history of a Loan's borrowers.
  on(BorrowerChangeRefusedError, (error) => {
    const r = error.refusal;
    return answer(
      422,
      r.kind,
      'The change of borrowers cannot be appended.',
      r.kind === 'BORROWER_CHANGE_NOT_APPENDED' ? { lastValidFrom: r.lastValidFrom } : undefined,
    );
  }),
  // The Loan refusals of these routes answer from the Loan table (VC-X-142), so each is the Loan's answer.
  on(BorrowerLoanRefusedError, (error) => loanRefusalAnswer(error.refusal)),
  on(BorrowerChangeNotLastError, (error) =>
    answer(409, 'CONFLICT', 'Only the latest change of borrowers is voided.', {
      reason: 'BORROWER_CHANGE_NOT_LAST',
      laterBorrowerPeriodId: error.laterBorrowerPeriodId,
    }),
  ),
  on(FirstBorrowerPeriodError, () =>
    answer(409, 'CONFLICT', 'The borrowers from the start of the Loan are never voided.', { reason: 'FIRST_BORROWER_PERIOD' }),
  ),
  on(LoanBorrowerPeriodNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Borrower period not found.', { borrowerPeriodId: error.borrowerPeriodId })),
  on(LoanAllocationSetNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Allocation set not found.', { allocationSetId: error.allocationSetId })),
  on(LoanBalanceStatementNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Balance statement not found.', { statementId: error.statementId })),
  on(LoanClosedOnError, (error) =>
    answer(409, 'CONFLICT', `The Loan was closed on ${error.closingDate}.`, { reason: 'LOAN_CLOSED', closingDate: error.closingDate }),
  ),
  on(LoanNotActiveError, (error) => answer(409, 'CONFLICT', `The Loan is ${error.status}.`, { reason: 'LOAN_NOT_ACTIVE', status: error.status })),
  on(LoanNotAllocatedError, (error) => answer(409, 'CONFLICT', 'No allocation set covers the day.', { reason: 'LOAN_NOT_ALLOCATED', ...error.details })),
  on(LoanNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Loan not found.', { loanId: error.loanId })),
  // §58V amendment of 2026-12-22, rule 7 (VC-X-115): no end of letting of L for P, so no review to propose on.
  on(LettingEndedReviewNotFoundError, (error) =>
    answer(404, 'NOT_FOUND', 'Review not found.', { loanId: error.loanId, propertyReferenceId: error.propertyReferenceId }),
  ),
  // Rule 7: `asOf` is the day right after the proceeds were used, never before the end of letting.
  on(AsOfBeforeLettingEndError, () => validation([{ field: 'asOf', code: 'BEFORE_LETTING_END' }])),
  on(LoanTermsNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Loan terms not found.', { termsId: error.termsId })),
  on(NoScheduleError, (error) => answer(409, 'CONFLICT', 'The Loan has no planned payment.', { reason: 'NO_SCHEDULE', endReason: error.endReason })),
  on(PaymentNotProposableError, (error) =>
    answer(409, 'CONFLICT', 'Only an unconfirmed OUTFLOW gets a payment proposal.', {
      reason: 'NOT_PROPOSABLE',
      direction: error.direction,
      status: error.status,
    }),
  ),
  on(ProposalTransactionNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Transaction not found.', { transactionId: error.transactionId })),
  on(StatementAfterClosingError, (error) =>
    answer(422, 'STATEMENT_AFTER_CLOSING', 'The statement is after the Loan was closed.', { closingDate: error.closingDate }),
  ),
  on(StatementBeforeDebtError, (error) => answer(422, 'STATEMENT_BEFORE_DEBT', 'The statement is before the debt starts.', { debtFrom: error.debtFrom })),
  on(TermsNotLastError, (error) => answer(409, 'CONFLICT', 'Only the last period is voided.', { reason: 'TERMS_NOT_LAST', laterTermsId: error.laterTermsId })),
  on(TermsRefusedError, (error) => {
    const r = error.refusal;
    const details =
      r.kind === 'TERMS_BEFORE_DEBT'
        ? { debtFrom: r.debtFrom }
        : r.kind === 'TERMS_NOT_APPENDED'
          ? { lastValidFrom: r.lastValidFrom }
          : r.kind === 'PREVIOUS_TERMS_WITHOUT_PAYMENT'
            ? { termsId: r.termsId, firstPaymentDate: r.firstPaymentDate }
            : r.kind === 'PRINCIPAL_AT_START_EXCEEDS_ORIGINAL'
              ? { principalOriginal: r.principalOriginal.toJSON() }
              : r.kind === 'PAYMENT_DOES_NOT_COVER_INTEREST'
                ? { firstInterest: eurCents(r.firstInterest), balance: eurCents(r.balance) }
                : undefined;
    return answer(422, r.kind, 'The period cannot be appended.', details);
  }),
];
