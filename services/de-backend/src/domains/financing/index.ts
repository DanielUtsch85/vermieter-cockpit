/**
 * Financing domain: loans, planned vs actual, LoanAllocation (phase-3-plan.md, api-design.md §41).
 * See docs/development/coding-guidelines.md §3.
 */
export { AMENDABLE_FIELDS, CLOSING_REASONS, LOAN_STATUSES, createFingerprint, debtFrom, fieldErrors, planAmend, planVoid } from './loan.js';
export type {
  AmendableField,
  AmendLoanOutcome,
  AmendPlan,
  ClosingReason,
  CreateLoanOutcome,
  Loan,
  LoanAmendable,
  LoanChanges,
  LoanData,
  LoanFieldError,
  LoanFilter,
  LoanId,
  LoanPage,
  LoanRepository,
  LoanStatus,
  NewLoan,
  VoidLoanOutcome,
  VoidPlan,
} from './loan.js';
export {
  MAX_PAYMENTS,
  PAYMENT_INTERVALS,
  REPAYMENT_MODELS,
  SCHEDULE_END_REASONS,
  TERMS_STATUSES,
  checkAppend,
  closedSchedule,
  deriveSchedule,
  firstIntervalOf,
  formatRate,
  loanPlan,
  loanSchedule,
  monthlyInterest,
  parseRate,
  periodInterest,
  planOf,
  planVoidTerms,
  plannedBalanceOn,
  scheduleOf,
  scheduleWindow,
  termsFingerprint,
  toCents,
  withValidUntil,
} from './terms.js';
export type {
  AppendRefusal,
  AppliedRestart,
  CreateTermsOutcome,
  PaymentIntervalMonths,
  PlanRestart,
  WalkedPlan,
  LoanTerms,
  LoanTermsData,
  LoanTermsId,
  LoanTermsRepository,
  LoanTermsView,
  RateMilli,
  NumberedScheduleEntry,
  RepaymentModel,
  Schedule,
  ScheduleEndReason,
  ScheduleEntry,
  SchedulePeriod,
  ScheduleSummary,
  TermsStatus,
  VoidTermsOutcome,
  VoidTermsPlan,
} from './terms.js';
export {
  ALLOCATION_BASES,
  ALLOCATION_STATUSES,
  LETTING_ENDS,
  MAX_ALLOCATIONS,
  allocationFingerprint,
  checkAppendAllocation,
  isWhollyOutsideLetting,
  planVoidAllocation,
  propertyLoansOf,
  selectPropertyLoans,
  setOn,
  setShares,
  sharesFromPrices,
  sumsToOne,
} from './allocation.js';
export type {
  Allocation,
  AllocationAppendRefusal,
  AllocationBasis,
  AllocationRequest,
  AllocationStatus,
  CreateAllocationOutcome,
  LoanAllocationRepository,
  LoanAllocationSet,
  LoanAllocationSetId,
  LoanAllocationSetView,
  LettingEnd,
  LettingNotEnded,
  OutsideLetting,
  PropertyLoan,
  RequestedAllocation,
  VoidAllocationOutcome,
  VoidAllocationPlan,
} from './allocation.js';
export { borrowerHoldsOn, checkLettingEnded, lettingEndedOn, lettingEndsOf } from './letting-end.js';
export type { Tenure } from './letting-end.js';
export { LOAN_LETTING_ENDED_REVIEW, lettingEndedProposal, lettingEndedReviews, propertiesNamedBy, proposeRatio } from './letting-ended-review.js';
export type {
  LettingEndedAnswer,
  LettingEndedInputs,
  LettingEndedOutcome,
  LettingEndedReview,
  LoanReviewRepository,
  RatioProposal,
  SaleFacts,
} from './letting-ended-review.js';
export { nearestEntry, proposePayment } from './payment-proposal.js';
export type { PaymentProposal, ProposalFlag, ProposalSource, ProposalTransaction } from './payment-proposal.js';
export { BBBANK_LOAN_DEBIT, LOAN_PURPOSE_FORMATS, germanAmountCents, readPurpose } from './purpose-formats.js';
export type { PurposeFormat, PurposeReading } from './purpose-formats.js';
export { rebasedOnDay, reconciledPlan } from './rebase.js';
export type { BookedSplitDeviation, PaymentKind, RebasedOn, ReconciledPlan, SpecialRepaymentFlag, SpecialRepaymentRow } from './rebase.js';
export {
  STATEMENT_STATUSES,
  actualOn,
  checkStatement,
  compareStatement,
  debtOn,
  OUTSIDE_LETTING_KEY,
  debtOfSet,
  debtPerProperty,
  distribute,
  distributeSet,
  latestStatementOn,
  paymentsInYear,
  planVoidStatement,
  principalPaidOn,
  remainingDebt,
  statementFingerprint,
  statementViews,
} from './debt.js';
export type {
  Closing,
  CountedSplit,
  CreateStatementOutcome,
  DebtInputs,
  DebtOnDay,
  LoanBalanceStatement,
  LoanBalanceStatementId,
  LoanDebtRepository,
  LoanSplitCategory,
  OutsideLettingDebt,
  OutsideLettingPayments,
  PropertyDebt,
  PropertyPayments,
  RemainingDebt,
  RemainingDebtOutcome,
  RemainingDebtPerProperty,
  StatementData,
  StatementRefusal,
  StatementStatus,
  StatementView,
  VoidStatementOutcome,
  VoidStatementPlan,
  YearPayments,
  YearTransaction,
  PaymentsByKind,
  YearPaymentsOutcome,
} from './debt.js';
export { planClose } from './close.js';
export { refused, versionRefused } from './loan-refusals.js';
export type { LoanRefusal, LoanRefused, LoanResult } from './loan-refusals.js';
export type { CloseLoanOutcome, ClosePlan, CloseRequest, SplitAfterClosing } from './close.js';
export { INSTALMENT_STATUSES, instalmentsInYear } from './instalments.js';
export type { AmbiguousInstalment, InstalmentStatus, Instalments } from './instalments.js';
