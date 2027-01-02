/**
 * Application layer: workflows/use-cases orchestrating domains.
 */
export { AccessError, DE_ACCESS_ROLES, assertDeAccess } from './access.js';
export type { AccessErrorCode, PrincipalVerifier, RealmPrincipal } from './access.js';
export { MrePropertyNotFoundError, linkPropertyReference } from './link-property-reference.js';
export type {
  LinkPropertyReference,
  LinkPropertyReferenceDeps,
  LinkPropertyReferenceInput,
  MrePropertyLookup,
  MrePropertySnapshot,
} from './link-property-reference.js';
export type { CachedAddress, LinkOutcome, PropertyReference, PropertyReferenceRefusal, PropertyReferenceResult } from '../domains/property-reference/index.js';
export { EXTERNAL_REFERENCE_STATES, MRE_ADDRESS_KEYS, MRE_OBJECT_ID, MRE_PROPERTY_ETAG, MRE_PROPERTY_TYPES } from '../domains/property-reference/index.js';
export type { MreEditableProperty, MrePropertyAmendResult, MrePropertyAmendStore, MrePropertyAmendment } from '../domains/property-reference/index.js';
export { getPropertyReference, listPropertyReferences } from './property-reference-queries.js';
export type { GetPropertyReference, ListPropertyReferences } from './property-reference-queries.js';
export { PropertyReferenceNotFoundError, refreshPropertyReference } from './refresh-property-reference.js';
export type { RefreshPropertyReference, RefreshPropertyReferenceDeps, RefreshPropertyReferenceInput } from './refresh-property-reference.js';
export { ConcurrentUpdateError, IdempotencyKeyConflictError, MreUnavailableError, StageNotReleasedError, VersionConflictError } from './errors.js';
export {
  FinancialAccountNotFoundError,
  closeFinancialAccount,
  createFinancialAccount,
  getFinancialAccount,
  listFinancialAccounts,
} from './financial-accounts.js';
export type {
  CloseFinancialAccount,
  CloseFinancialAccountInput,
  CreateFinancialAccount,
  CreateFinancialAccountInput,
  CreateFinancialAccountResult,
  GetFinancialAccount,
  ListFinancialAccounts,
} from './financial-accounts.js';
export { ACCOUNT_STATUSES, ACCOUNT_TYPES } from '../domains/ledger/index.js';
export type { AccountType, FinancialAccount, FinancialAccountRefusal, FinancialAccountResult } from '../domains/ledger/index.js';
export {
  CurrencyMismatchError,
  FinancialAccountClosedError,
  InactiveCategoryError,
  SplitsMissingError,
  TransactionNotConfirmableError,
  confirmTransaction,
  createManualTransaction,
} from './transactions.js';
export type {
  ConfirmTransaction,
  ConfirmTransactionResult,
  CreateManualTransaction,
  CreateManualTransactionInput,
  CreateManualTransactionResult,
} from './transactions.js';
export { DIRECTIONS, checkBusinessDate, parseBusinessDate } from '../domains/ledger/index.js';
export type { BusinessDate, Direction, Transaction } from '../domains/ledger/index.js';
export {
  ImportBatchNotFoundError,
  ImportAccountMismatchError,
  ImportFileError,
  ReviewItemNotFoundError,
  ReviewResolutionConflictError,
  UnsupportedAdapterError,
  getImportBatch,
  importBankStatement,
  listImportBatches,
  listReviewItems,
  resolveReviewItem,
} from './bank-import.js';
export type {
  GetImportBatch,
  ImportBankStatement,
  ImportBankStatementDeps,
  ImportBankStatementInput,
  ListImportBatches,
  ListReviewItems,
  ResolveReviewItem,
  ResolveReviewItemResult,
} from './bank-import.js';
export type { ConflictingTransaction, ImportBatch, ReviewItem, ReviewResolution, RowOutcome } from '../domains/ledger/index.js';
export { IMPORT_BATCH_STATUSES } from '../domains/ledger/index.js';
export type { ImportBatchFilter, ImportBatchPage, ImportBatchQueries, ImportBatchSummary } from '../domains/ledger/index.js';
export {
  AssessmentNotActiveError,
  FinancialCategoryNotFoundError,
  InvalidLoanSplitError,
  InvalidSecurityDepositSplitError,
  InvalidWegAssessmentSplitError,
  InvalidWegStatementSplitError,
  NoWegMembershipError,
  SplitSumMismatchError,
  StatementNotCurrentError,
  TransactionFrozenError,
  TransactionNotFoundError,
  WegAssessmentNotFoundError,
  WegStatementNotFoundError,
  getFinancialCategory,
  listFinancialCategories,
  setTransactionSplits,
} from './transaction-splits.js';
export type { GetFinancialCategory, ListFinancialCategories, SetTransactionSplits, SetTransactionSplitsResult } from './transaction-splits.js';
export { CATEGORY_CODE } from '../domains/ledger/index.js';
export type { FinancialCategory, SplitInput, SplitTransaction, TransactionSplit } from '../domains/ledger/index.js';
export {
  CorrectionNoChangeError,
  TransactionAlreadyCorrectedError,
  TransactionNotCorrectableError,
  TransactionRentReconciledError,
  correctTransaction,
  reverseTransaction,
} from './correct-transaction.js';
export type {
  CorrectTransaction,
  CorrectTransactionInput,
  CorrectTransactionResult,
  ReverseTransaction,
  ReverseTransactionInput,
} from './correct-transaction.js';
export type { ReplacementInput } from '../domains/ledger/index.js';
export {
  ImportedFieldsFixedError,
  TransactionNotAmendableError,
  TransactionNotIgnorableError,
  TransactionNotIgnoredError,
  amendTransaction,
  ignoreTransaction,
  restoreTransaction,
} from './amend-transaction.js';
export type { AmendTransaction, IgnoreTransaction, RestoreTransaction } from './amend-transaction.js';
export type { TransactionChanges } from '../domains/ledger/index.js';
export { getTransaction, listPropertyReferenceTransactions, listTransactions } from './read-transactions.js';
export type { GetTransaction, ListPropertyReferenceTransactions, ListTransactions, TransactionListItem, TransactionListPage } from './read-transactions.js';
export {
  ExportTooLargeError,
  PROPERTY_EXPORT_LIMIT,
  TRANSACTION_EXPORT_BATCH_SIZE,
  TRANSACTION_EXPORT_LIMIT,
  exportProperty,
  exportTransactions,
} from './exports.js';
export type {
  ExportProperty,
  ExportTransactions,
  PropertyExport,
  PropertyExportAcquisition,
  PropertyExportLoan,
  PropertyExportReads,
  PropertyExportSnapshots,
} from './exports.js';
export type { TransactionExportHead, TransactionExportSink, TransactionWithSplits } from '../domains/ledger/index.js';
export { PROVENANCES, REVIEWABLE_STATUSES, TRANSACTION_STATUSES } from '../domains/ledger/index.js';
export type { TransactionFilter, TransactionPage, TransactionStatus } from '../domains/ledger/index.js';
export { PartyNotFoundError, amendParty, createParty, deactivateParty, getParty, listParties } from './parties.js';
export type { AmendParty, CreateParty, CreatePartyInput, DeactivateParty, GetParty, ListParties, PartyChange } from './parties.js';
export type { PartyRefusal, PartyResult } from '../domains/party/index.js';
export { ORGANIZATION_FIELDS, PARTY_ROLES, PARTY_STATUSES, PARTY_TYPES, PERSON_FIELDS } from '../domains/party/index.js';
export type { Party, PartyChanges, PartyFilter, PartyPage, PartyRole, PartyStatus, PartyType, PartyUses, PartyWithUses } from '../domains/party/index.js';
export { MreTenantNotFoundError, createExternalReference, endExternalReference, listExternalReferences } from './party-external-references.js';
export type {
  CreateExternalReference,
  CreateExternalReferenceInput,
  EndExternalReference,
  ListExternalReferences,
  MreTenantLookup,
} from './party-external-references.js';
export { EXTERNAL_REFERENCE_STATUSES, MRE_EXTERNAL_ID } from '../domains/party/index.js';
export type {
  ExternalReferencePage,
  ExternalReferenceRefusal,
  ExternalReferenceResult,
  ExternalReferenceStatus,
  PartyExternalReference,
} from '../domains/party/index.js';
export {
  AcquisitionNotDraftError,
  AcquisitionNotFoundError,
  InvalidOwnershipError,
  OverlappingOwnershipError,
  OwnerInactiveError,
  OwnershipNotFoundError,
  OwnershipIncompleteError,
  OwnershipOfConfirmedAcquisitionError,
  OwnershipTotalExceedsOneError,
  PredecessorOfConfirmedAcquisitionError,
  changeOwnership,
  closeOwnership,
  createOwnership,
  getOwnership,
  readPropertyOwnerships,
  voidOwnership,
} from './ownerships.js';
export type {
  ChangeOwnership,
  ChangeOwnershipInput,
  CloseOwnership,
  CreateOwnership,
  CreateOwnershipInput,
  GetOwnership,
  ReadPropertyOwnerships,
  VoidOwnership,
} from './ownerships.js';
export { formatShare, parseShare } from '../domains/ownership/index.js';
export type { ChangeResult, Fraction, Ownership, OwnershipDay, OwnershipPage, Share } from '../domains/ownership/index.js';
export {
  AcquisitionConfirmedError,
  AcquisitionHasValidOwnershipsError,
  ConfirmationBlockedError,
  cancelAcquisition,
  confirmAcquisition,
  createAcquisition,
  getAcquisition,
  listAcquisitions,
  listPropertyAcquisitions,
  recordEconomicTransferDate,
  TransferDateAlreadySetError,
  TransferDateBeforeContractDateError,
} from './acquisitions.js';
export type {
  CancelAcquisition,
  ConfirmAcquisition,
  RecordEconomicTransferDate,
  CreateAcquisition,
  CreateAcquisitionInput,
  GetAcquisition,
  ListAcquisitions,
  ListPropertyAcquisitions,
} from './acquisitions.js';
export { ACQUISITION_STATUSES, ownershipStart } from '../domains/acquisition/index.js';
export type {
  Acquisition,
  AcquisitionFilter,
  AcquisitionPage,
  AcquisitionStatus,
  AlignBlocker,
  AlignOwnershipsInput,
  AlignResult,
  ConfirmationViolation,
} from '../domains/acquisition/index.js';
export {
  OwnershipExtensionBlockedError,
  OwnershipExtensionNotApplicableError,
  OwnershipsAlreadyAlignedError,
  alignOwnershipsToTransfer,
} from './acquisition-align-ownerships.js';
export type { AlignOwnershipsToTransfer } from './acquisition-align-ownerships.js';
export {
  AcquisitionCancelledError,
  AcquisitionCostNotFoundError,
  AcquisitionPaymentNotFoundError,
  CostHasPaymentsError,
  PaymentRefusedError,
  createAcquisitionCost,
  linkAcquisitionPayment,
  listAcquisitionCosts,
  listAcquisitionPayments,
  unlinkAcquisitionPayment,
  voidAcquisitionCost,
} from './acquisition-costs.js';
export type {
  CreateAcquisitionCost,
  LinkAcquisitionPayment,
  ListAcquisitionCosts,
  ListAcquisitionPayments,
  UnlinkAcquisitionPayment,
  VoidAcquisitionCost,
} from './acquisition-costs.js';
export { COST_CATEGORIES, COST_STATUSES } from '../domains/acquisition/index.js';
export type { AcquisitionCost, AcquisitionPayment, LinkRefusal, PurchasePricePayments } from '../domains/acquisition/index.js';
export {
  AcquisitionCostVoidError,
  ClassificationPartsSumMismatchError,
  ClassificationPurposeNotAllowedError,
  CurrentClassificationChangedError,
  createCostClassification,
  listCostClassifications,
} from './acquisition-cost-classifications.js';
export type { CreateCostClassification, ListCostClassifications } from './acquisition-cost-classifications.js';
export { CLASSIFICATION_PURPOSES, CLASSIFICATION_REVIEW_STATES, MAX_CLASSIFICATION_PARTS, MOVABLE_PART_SHARES } from '../domains/acquisition/index.js';
export type { AcquisitionCostClassification } from '../domains/acquisition/index.js';
export {
  ConstructionPeriodInterestDeductibleError,
  ConstructionPeriodInterestMismatchError,
  ConstructionPeriodInterestNotAllowedError,
  InterestCapitalizationExcludedError,
  ConstructionPeriodInterestNotFoundError,
  ConstructionPeriodInterestVoidError,
  amendConstructionPeriodInterest,
  confirmConstructionPeriodInterest,
  constructionPeriodInterestCommands,
  createConstructionPeriodInterest,
  getConstructionPeriodInterest,
  listConstructionPeriodInterest,
  recordFingerprint,
  voidConstructionPeriodInterest,
} from './construction-period-interest.js';
export type {
  AmendConstructionPeriodInterest,
  ConfirmConstructionPeriodInterest,
  CreateConstructionPeriodInterest,
  GetConstructionPeriodInterest,
  ListConstructionPeriodInterest,
  VoidConstructionPeriodInterest,
} from './construction-period-interest.js';
export { CONSTRUCTION_PERIOD_REVIEW_STATES, MAX_CONSTRUCTION_PERIOD_PROPERTIES, MAX_FUNDS_SHARE_DENOMINATOR } from '../domains/taxation/index.js';
export { LOAN_INTEREST_CAPITALIZATION_EXCLUDED, LOAN_INTEREST_CAPITALIZATION_EXCLUDED_MESSAGE } from '../domains/taxation/index.js';
export type { ConstructionPeriodInterest, NamingClassification } from '../domains/taxation/index.js';
export {
  CurrentAllocationChangedError,
  MovablePartAssetRefusedError,
  ReviewStateNotAllowedError,
  allocationFlagsOf,
  allocationRegimeHintsOf,
  allocationRegimeOf,
  createLandBuildingAllocation,
  listLandBuildingAllocations,
} from './land-building-allocations.js';
export type { CreateLandBuildingAllocation, ListLandBuildingAllocations } from './land-building-allocations.js';
export {
  ALLOCATION_METHODS,
  ALLOCATION_REVIEW_STATES,
  COMPARISON_METHODS,
  MAX_COMPARISON_SOURCE_REFERENCES,
  MAX_DEVIATION_REASON_LENGTH,
  MAX_MOVABLE_PARTS,
  MAX_REMAINING_LIFE_BASIS_LENGTH,
  REMAINING_LIFE_MAX_MONTHS,
  REMAINING_LIFE_MIN_MONTHS,
  allocatedSum,
  comparisonDeviation,
  comparisonLandShare,
  shareOf,
} from '../domains/acquisition/index.js';
export type { LandBuildingAllocation, MovablePart } from '../domains/acquisition/index.js';
export { OwnershipBasisIncompleteError, getOwnerAllocation } from './owner-allocation.js';
export type { GetOwnerAllocation } from './owner-allocation.js';
export type { OwnerAllocationPlan, OwnerPart } from '../domains/acquisition/index.js';
export { LoanClosedOnError, LoanNotActiveError, LoanNotFoundError, amendLoan, closeLoan, createLoan, getLoan, listLoans, voidLoan } from './loans.js';
export type { AmendLoan, CloseLoan, CreateLoan, CreateLoanInput, GetLoan, ListLoans, LoanChange, VoidLoan } from './loans.js';
export type { LoanRefusal, LoanResult } from '../domains/financing/index.js';
export {
  DepositCashAfterClosingDateError,
  DepositClosedError,
  DepositExistsError,
  DepositHasSplitsError,
  DepositNotActiveError,
  DepositNotClosedError,
  DepositStillHeldError,
  ExpectedAmountRequiredError,
  HoldingAccountNotFoundError,
  NotASecurityDepositAccountError,
  NothingRetainedError,
  SecurityDepositNotFoundError,
  UnconfirmedDepositCashError,
  amendDeposit,
  closeDeposit,
  createDeposit,
  getDeposit,
  listDeposits,
  reopenDeposit,
  voidDeposit,
} from './security-deposits.js';
export type {
  AmendDeposit,
  CloseDeposit,
  CreateDeposit,
  CreateDepositInput,
  GetDeposit,
  ListDeposits,
  MreTenantDepositReader,
  ReopenDeposit,
  VoidDeposit,
} from './security-deposits.js';
export { DEPOSIT_CLOSING_REASONS, DEPOSIT_STATES, DEPOSIT_STATUSES, retainedAmountOf } from '../domains/security-deposit/index.js';
export type {
  CountedCash,
  DepositChanges,
  DepositClosing,
  DepositClosingReason,
  DepositFigures,
  DepositFilter,
  DepositFlag,
  DepositPage,
  DepositState,
  DepositStatus,
  DepositView,
  SecurityDeposit,
} from '../domains/security-deposit/index.js';
export { CLOSING_REASONS, LOAN_STATUSES, debtFrom, fieldErrors as loanFieldErrors } from '../domains/financing/index.js';
export type { ClosingReason, Loan, LoanChanges, LoanFilter, LoanPage, LoanStatus } from '../domains/financing/index.js';
export {
  LoanTermsNotFoundError,
  NoScheduleError,
  PaymentNotProposableError,
  ProposalTransactionNotFoundError,
  TermsNotLastError,
  TermsRefusedError,
  createLoanTerms,
  getLoanSchedule,
  getPaymentProposal,
  listLoanTerms,
  voidLoanTerms,
} from './loan-terms.js';
export type {
  CreateLoanTerms,
  CreateLoanTermsInput,
  GetLoanSchedule,
  GetPaymentProposal,
  ListLoanTerms,
  LoanScheduleResult,
  PaymentProposalResult,
  VoidLoanTerms,
} from './loan-terms.js';
export { PAYMENT_INTERVALS, REPAYMENT_MODELS, TERMS_STATUSES, formatRate, parseRate } from '../domains/financing/index.js';
export type {
  BookedSplitDeviation,
  SpecialRepaymentRow,
  LoanTermsView,
  NumberedScheduleEntry,
  RebasedOn,
  RepaymentModel,
  Schedule,
  ScheduleSummary,
  TermsStatus,
} from '../domains/financing/index.js';
export {
  LoanBalanceStatementNotFoundError,
  LoanNotAllocatedError,
  StatementAfterClosingError,
  StatementBeforeDebtError,
  createBalanceStatement,
  getLoanPayments,
  getRemainingDebt,
  listBalanceStatements,
  voidBalanceStatement,
} from './loan-debt.js';
export type {
  CreateBalanceStatement,
  CreateBalanceStatementInput,
  GetLoanPayments,
  GetRemainingDebt,
  ListBalanceStatements,
  VoidBalanceStatement,
} from './loan-debt.js';
export { AsOfBeforeLettingEndError, LettingEndedReviewNotFoundError, getLettingEndedProposal, getLoanReviews } from './loan-reviews.js';
export type { GetLettingEndedProposal, GetLoanReviews } from './loan-reviews.js';
export type { LettingEndedAnswer, LettingEndedReview, RatioProposal } from '../domains/financing/index.js';
export { STATEMENT_STATUSES } from '../domains/financing/index.js';
export type {
  PropertyDebt,
  PropertyPayments,
  RemainingDebt,
  RemainingDebtPerProperty,
  StatementStatus,
  StatementView,
  YearPayments,
} from '../domains/financing/index.js';
export {
  BorrowerChangeNotLastError,
  BorrowerChangeRefusedError,
  BorrowerLoanRefusedError,
  FirstBorrowerPeriodError,
  LoanBorrowerPeriodNotFoundError,
  createBorrowerChange,
  getBorrowerPeriodOn,
  listBorrowerChanges,
  voidBorrowerChange,
} from './loan-borrower-changes.js';
export type { CreateBorrowerChange, GetBorrowerPeriodOn, ListBorrowerChanges, VoidBorrowerChange } from './loan-borrower-changes.js';
export type { LoanBorrowerPeriodView } from '../domains/financing/index.js';
export {
  AllocationNotLastError,
  AllocationRefusedError,
  LoanAllocationSetNotFoundError,
  createLoanAllocation,
  getLoanAllocationOn,
  listLoanAllocations,
  listPropertyLoans,
  voidLoanAllocation,
} from './loan-allocations.js';
export type {
  CreateLoanAllocation,
  CreateLoanAllocationInput,
  GetLoanAllocationOn,
  ListLoanAllocations,
  ListPropertyLoans,
  VoidLoanAllocation,
} from './loan-allocations.js';
export { ALLOCATION_BASES, ALLOCATION_STATUSES, LETTING_ENDS, MAX_ALLOCATIONS, sumsToOne } from '../domains/financing/index.js';
export type { AllocationBasis, AllocationStatus, LoanAllocationSetView, PropertyLoan, RequestedAllocation } from '../domains/financing/index.js';
export {
  AboveSuggestionError,
  NotConfirmableError,
  NotRejectableError,
  SuggestionStaleError,
  confirmReconciliation,
  rejectReconciliation,
  suggestReconciliations,
  AlreadyMatchedError,
  MreRentTermNotFoundError,
  NoRentCashError,
  NotReleasableError,
  ReconciliationNotFoundError,
  RentCashExceededError,
  WriteBackInProgressError,
  TransactionNotCountedError,
  TransactionNotInflowError,
  createReconciliation,
  getReconciliation,
  getTermCoverage,
  getTransactionCoverage,
  listReconciliations,
  releaseReconciliation,
} from './rent-reconciliations.js';
export type {
  CreateReconciliation,
  CreateReconciliationInput,
  GetReconciliation,
  GetTermCoverage,
  GetTransactionCoverage,
  MreRentTermReader,
  MreRentTermView,
  ConfirmReconciliation,
  MreMonthReader,
  MreMonthRentView,
  MreTermStateView,
  MreSentNoticeView,
  RejectReconciliation,
  SuggestReconciliations,
  MreStatus,
  TermCoverage,
  TransactionCoverage,
  ListReconciliations,
  MreRentTermLookup,
  ReleaseReconciliation,
} from './rent-reconciliations.js';
export {
  NotRemovableError,
  NotWritableError,
  RemovalTooEarlyError,
  WriteBackFailedError,
  getReconciliationWithPresence,
  removeFromMre,
  writeBackToMre,
} from './rent-write-back.js';
export type {
  GetReconciliationWithPresence,
  MrePresence,
  MreWriteBackTermReader,
  MreWriteBackTermWriter,
  RemoveFromMre,
  WriteBackToMre,
} from './rent-write-back.js';
export { RECONCILIATION_STATUSES, RENT_ALLOCATION_STATES, WRITE_BACK_STATES, isTermKey } from '../domains/rent-reconciliation/index.js';
export type { Coverage, ReconciliationStatus, RentAllocation, RentPaymentReconciliation } from '../domains/rent-reconciliation/index.js';
export { RentNotProposableError, getRentSplitProposal } from './rent-split-proposal.js';
export type {
  GetRentSplitProposal,
  LinkedPropertyReferenceReader,
  MreRentBreakdownReader,
  RentCategoryCode,
  RentSplitProposalView,
} from './rent-split-proposal.js';
export { getTenantTerms, listRentTenants } from './rent-tenant-terms.js';
export type { GetTenantTerms, ListRentTenants, TenantTermItem, TenantTerms } from './rent-tenant-terms.js';
export { compareMonthTerms, getMonthTerms } from './rent-month-terms.js';
export { NoReturnHintError, acknowledgeReturn, getReturnHint } from './rent-return-hints.js';
export type { AcknowledgeReturn, GetReturnHint } from './rent-return-hints.js';
export type { GetMonthTerms, MonthTermItem, MonthTerms } from './rent-month-terms.js';
export { getTenantHistory } from './rent-tenant-history.js';
export type { GetTenantHistory, MreTenantRentsReader, MreTenantRentView, TenantHistory, TenantHistoryItem } from './rent-tenant-history.js';
export type {
  MonthTermReconciliation,
  RentTenantPage,
  RentTenantSummary,
  RentTenantTermQueries,
  TenantTermReconciliation,
} from '../domains/rent-reconciliation/index.js';
export {
  AdministratorInactiveError,
  InvalidMembershipError,
  MembershipHasAssessmentsError,
  MembershipHasPlansError,
  MembershipHasSplitsError,
  MembershipHasStatementsError,
  MembershipNotActiveError,
  OverlappingWegMembershipError,
  WegHasMembershipsError,
  WegHasYearsError,
  WegMembershipNotFoundError,
  WegNotActiveError,
  WegNotFoundError,
  amendMembership,
  amendWeg,
  createMembership,
  createWeg,
  endMembership,
  getMembership,
  getWeg,
  listMemberships,
  listWegs,
  readUnitMemberships,
  voidMembership,
  voidWeg,
} from './wegs.js';
export type {
  AmendMembership,
  AmendWeg,
  CreateMembership,
  CreateMembershipInput,
  CreateWeg,
  CreateWegInput,
  EndMembership,
  GetMembership,
  GetWeg,
  ListMemberships,
  ListWegs,
  ReadUnitMemberships,
  VoidMembership,
  VoidWeg,
} from './wegs.js';
export { MEMBERSHIP_STATUSES, WEG_STATUSES, formatMea, parseMea } from '../domains/weg/index.js';
export type { MembershipChanges, MembershipFilter, Mea, Weg, WegChanges, WegFilter, WegMembership } from '../domains/weg/index.js';
export {
  EconomicPlanNotFoundError,
  EffectiveFromOutsideYearError,
  HausgeldNotProposableError,
  NoEconomicPlanError,
  PlanExistsError,
  PlanOutsideMembershipError,
  createEconomicPlan,
  getEconomicPlan,
  getHausgeldProposal,
  listEconomicPlans,
  voidEconomicPlan,
} from './weg-economic-plans.js';
export type {
  CreateEconomicPlan,
  CreateEconomicPlanInput,
  GetEconomicPlan,
  GetHausgeldProposal,
  HausgeldProposal,
  HausgeldProposalFlag,
  ListEconomicPlans,
  VoidEconomicPlan,
} from './weg-economic-plans.js';
export { COST_GROUPS, PLAN_STATUSES } from '../domains/weg/index.js';
export type { CostGroup, PlanCostLine, PlanFlag, PlanView } from '../domains/weg/index.js';
export {
  AnnualStatementNotFoundError,
  InvalidSupersedesError,
  NothingToSettleError,
  SettlementDirectionMismatchError,
  SettlementNotProposableError,
  StatementNotConfirmedError,
  PeriodOutsideYearError,
  StatementExistsError,
  StatementNotDraftError,
  StatementOutsideMembershipError,
  confirmAnnualStatement,
  createAnnualStatement,
  getAnnualStatement,
  getSettlementProposal,
  getStatementComparison,
  listAnnualStatements,
  replaceAnnualStatement,
  voidAnnualStatement,
} from './weg-annual-statements.js';
export type {
  ConfirmAnnualStatement,
  CreateAnnualStatement,
  CreateAnnualStatementInput,
  GetAnnualStatement,
  GetSettlementProposal,
  GetStatementComparison,
  ListAnnualStatements,
  ReplaceAnnualStatement,
  SettlementProposal,
  SettlementProposalFlag,
  StatementComparison,
  VoidAnnualStatement,
} from './weg-annual-statements.js';
export {
  CLASSIFICATIONS,
  RESERVE_LINE_KINDS,
  RESERVE_SOURCES,
  STATEMENT_STATUSES as ANNUAL_STATEMENT_STATUSES,
  compareQuantities,
  normalizeQuantity,
} from '../domains/weg/index.js';
export type {
  NewStatementCostLine,
  ReserveSection,
  StatementContent,
  StatementFlag as AnnualStatementFlag,
  StatementView as AnnualStatementView,
} from '../domains/weg/index.js';
export {
  AssessmentHasSplitsError,
  AssessmentOutsideMembershipError,
  SpecialAssessmentNotFoundError,
  amendSpecialAssessment,
  createSpecialAssessment,
  getSpecialAssessment,
  listSpecialAssessments,
  replaceAssessmentUses,
  voidSpecialAssessment,
} from './weg-special-assessments.js';
export type {
  AmendSpecialAssessment,
  CreateSpecialAssessment,
  CreateSpecialAssessmentInput,
  GetSpecialAssessment,
  ListSpecialAssessments,
  ReplaceAssessmentUses,
  VoidSpecialAssessment,
} from './weg-special-assessments.js';
export { ASSESSMENT_PURPOSES, ASSESSMENT_STATUSES, instalmentsRefusal } from '../domains/weg/index.js';
export type { AssessmentContent, AssessmentUse, AssessmentView, Instalment } from '../domains/weg/index.js';
export {
  AdvisorConfirmedError,
  AnschaffungsnaheNotApplicableError,
  DistributionNotAllowedError,
  NetAmountExceedsGrossError,
  TaxFieldNotSupportedError,
  WegSourceNotCountedError,
  WegSourcePositionNotFoundError,
  WithdrawalTaxYearOutOfRangeError,
  getAnschaffungsnaheCheck,
  getTaxYearView,
  NotAnOwnerInYearError,
  OwnerPartyNotFoundError,
  TaxYearTooLargeError,
  getUseTaxMeaning,
  getWithdrawalTaxMeaning,
  ClassificationExistsError,
  ClassificationSupersededError,
  DepositNotCountedError,
  NoApplicableTaxRuleError,
  NotCurrentClassificationError,
  RefundYearOutOfRangeError,
  SourceNotCountedError,
  TaxClassificationNotFoundError,
  TaxRuleNotFoundError,
  TaxRuleNotRegisteredError,
  TaxSourceNotFoundError,
  TaxYearOutOfRangeError,
  TreatmentNotAllowedError,
  createTaxClassification,
  getDepositTaxMeaning,
  getTaxClassification,
  getTaxMeaning,
  getTaxRule,
  listTaxClassificationHistory,
  listTaxMeanings,
  listTaxRules,
  reviewTaxClassification,
} from './tax-classifications.js';
export {
  PerformanceEvidenceRequiredError,
  ItemizedEvidenceRequiredError,
  ExclusionEvidenceRequiredError,
  PerformanceNotAllowedError,
  PerformanceOutOfRangeError,
  PerformanceProgressExceedsAmountError,
} from './tax-classification-performance-errors.js';
export type {
  CreateTaxClassification,
  CreateTaxClassificationInput,
  GetAnschaffungsnaheCheck,
  GetTaxYearView,
  GetWegTaxMeaning,
  GetDepositTaxMeaning,
  GetTaxClassification,
  GetTaxMeaning,
  GetTaxRule,
  ListTaxClassificationHistory,
  ListTaxMeanings,
  ListTaxRules,
  ReviewTaxClassification,
  TaxRuleView,
} from './tax-classifications.js';
export {
  ANSCHAFFUNGSNAHE_EXCLUSION_REASONS,
  ANSCHAFFUNGSNAHE_TREATMENTS,
  BEFORE_TRANSFER_CATEGORIES,
  CREATE_REVIEW_STATES,
  DEDUCTIBLE_EXCLUSION_REASONS,
  DEPOSIT_TAX_CATEGORIES,
  ERHALTUNG_TAX_CATEGORIES,
  ORIGINS,
  REVIEW_STATES,
  MEANING_SOURCE_TYPES,
  SOURCE_TYPES,
  TAX_CATEGORIES,
  WEG_SOURCE_TYPES,
  isErhaltungLine,
  TREATMENTS,
  treatmentFits,
  performanceJson,
  treatmentPartsJson,
} from '../domains/taxation/index.js';
export type {
  AnschaffungsnaheCheck,
  Performance,
  CheckEntry,
  Distribution,
  DepositTaxMeaning,
  ReviewStep,
  WegTaxMeaning,
  TaxClassification,
  TaxClassificationRepository,
  TaxListItem,
  TaxMeaning,
  TreatmentPart,
  TaxMeaningFlag,
  TaxCategory,
  AfaItem,
  AfaItemFlag,
  ItemFlag,
  AfaLine,
  TaxYearItem,
  TaxYearLine,
  TaxYearRead,
  TaxYearSection,
  TaxYearTotals,
  TaxYearView,
  Treatment,
} from '../domains/taxation/index.js';
export {
  UseStatementExistsError,
  UseStatementNotFoundError,
  UseStatementRefusedError,
  createUseStatement,
  listUseStatements,
  useStatementFingerprint,
  voidUseStatement,
} from './use-statements.js';
export type { CreateUseStatement, CreateUseStatementInput, ListUseStatements, VoidUseStatement } from './use-statements.js';
export {
  FORECASTS,
  LOCAL_RENT_BASES,
  MAX_USE_EVIDENCE,
  MAX_USE_PERIODS,
  USES,
  USE_STATEMENT_CHANGE_KINDS,
  USE_STATEMENT_STATUSES,
} from '../domains/taxation/index.js';
export type {
  Forecast,
  LocalRentBasis,
  TaxYearUse,
  Use,
  UsePeriod,
  UseStatement,
  UseStatementRefusal,
  UseStatementRepository,
  UseStatementRequest,
} from '../domains/taxation/index.js';
export {
  RentalContractReferenceExistsError,
  RentalContractReferenceNotFoundError,
  RentalContractTenantNotFoundError,
  amendRentalContractReference,
  createRentalContractReference,
  getRentalContractReference,
  listRentalContractReferences,
} from './rental-contract-references.js';
export type {
  AmendRentalContractReference,
  CreateRentalContractReference,
  CreateRentalContractReferenceInput,
  GetRentalContractReference,
  ListRentalContractReferences,
} from './rental-contract-references.js';
export { MAX_EVIDENCE_REFERENCE, MAX_RENT_DUE_DAYS, dueDaysEvidenceRecommended, rentDueDaysError } from '../domains/rental-contract-reference/index.js';
export { LEASE_CHANGES, MRE_LEASE_ETAG, editabilityOf } from '../domains/rental-contract-reference/index.js';
export type { AffectedTerms, LeaseChange, LeaseEditability, MreLeaseAmendResult, MreTenantLease } from '../domains/rental-contract-reference/index.js';
export type { ChangedEntry, RentDueDay, RentalContractReference } from '../domains/rental-contract-reference/index.js';
export {
  AcquisitionNotOfPropertyError,
  AdditionInAcquisitionYearError,
  AssetAdvisorConfirmedError,
  AssetFieldNotAllowedError,
  BuildingAssetExistsError,
  CapitalizedItemNotFoundError,
  CompletionYearMissingError,
  DepreciationAssetNotActiveError,
  DepreciationAssetNotFoundError,
  ItemAnschaffungsnaheError,
  ItemInOtherAssetError,
  ItemNotCapitalizedError,
  ItemNotOfPropertyError,
  NotAnOwnerError,
  ValuationDateAfterEvidenceDateError,
  DeclaredAfaNotApplicableError,
  FirstOpenYearOutOfRangeError,
  ConfirmedReleaseNotAllowedError,
  ReleaseValuesDifferError,
  amendDepreciationAsset,
  confirmDepreciationAsset,
  createDepreciationAsset,
  getDepreciationAsset,
  getDepreciationSchedule,
  listPropertyDepreciationAssets,
  voidDepreciationAsset,
} from './depreciation-assets.js';
export type {
  AmendDepreciationAsset,
  AssetCommandResult,
  ConfirmDepreciationAsset,
  CreateDepreciationAsset,
  CreateDepreciationAssetInput,
  DepreciationAssetView,
  GetDepreciationAsset,
  GetDepreciationSchedule,
  ListPropertyDepreciationAssets,
  VoidDepreciationAsset,
} from './depreciation-assets.js';
export {
  RecordingNotEnabledError,
  ScheduleVersionNotFoundError,
  ScheduleVersionRefusedError,
  ThroughYearInFutureError,
  getScheduleVersion,
  listScheduleVersions,
  recordScheduleVersion,
} from './depreciation-schedule-versions.js';
export type {
  GetScheduleVersion,
  ListScheduleVersions,
  RecordScheduleVersion,
  RecordScheduleVersionDeps,
  ScheduleVersionView,
} from './depreciation-schedule-versions.js';
export { EntrySheetNotApplicableError, ShorterLifeEntryNotFoundError, getEntrySheet } from './depreciation-entry-sheets.js';
export type { EntrySheet, GetEntrySheet } from './depreciation-entry-sheets.js';
export {
  AMEND_REVIEW_STATES,
  ASSET_REVIEW_STATES,
  ASSET_STATUSES,
  ASSET_TYPES,
  COMPLETION_YEAR_MAX,
  COMPLETION_YEAR_MIN,
  CONFIRM_REVIEW_STATES,
  DEPRECIATION_METHODS,
  FINGERPRINT,
  ITEM_ROLES,
  ITEM_SOURCE_TYPES,
  LINKABLE_SOURCE_TYPES,
  MAX_ASSET_ITEMS,
  SCHEDULE_VERSION_STATUSES,
  centsText,
  MAX_ASSET_SOURCE_REFERENCES,
  MAX_SHORTER_USEFUL_LIVES,
  MAX_RELEASE_NOTE_LENGTH,
  MAX_DECLARED_AFA,
  MAX_DECLARED_AFA_REFERENCE_LENGTH,
  CONSIDERATIONS,
  MAX_PURCHASE_METHODS,
  PURCHASE_METHODS,
  SPECIAL_DEPRECIATIONS,
  USEFUL_LIFE_MAX_YEARS,
  USEFUL_LIFE_MIN_YEARS,
  ENTRY_SHEET_FORMAT,
  entrySheetFileName,
} from '../domains/depreciation/index.js';
export type {
  AssetRate,
  AssetStatus,
  ComponentYear,
  DepreciationAsset,
  DepreciationSchedule,
  DepreciationScheduleSource,
  Fingerprinter,
  Flag,
  ItemComponent,
  PurchasePartComponent,
  AnyComponent,
  RecordedSchedule,
  RecordedScheduleYear,
  RecordingStage,
  Reproduction,
  ScheduleVersion,
  ScheduleVersionRepository,
  ScheduleVersionStatus,
  StagedSchedule,
  StagedScheduleYear,
  VersionComponent,
  VersionEntry,
  AmendedItem,
  ItemLink,
  ItemRef,
  OwnerYear,
  ScheduleRead,
  ScheduleComponent,
  ReleaseBlockView,
  ScheduleYear,
  UsefulLifeAmendment,
  PurchaseMethod,
  PurchaseMethodAmendment,
  PurchaseMethodStatus,
} from '../domains/depreciation/index.js';
// VC-X-147 (api-design.md §59J amendment of 2026-12-27): the confirmation of an Acquisition's purchase parts.
export {
  NoMovablePartsError,
  PurchasePartAllocationChangedError,
  PurchasePartConfirmationNotFoundError,
  confirmPurchaseParts,
  listPurchasePartConfirmations,
  withdrawPurchasePartConfirmation,
} from './purchase-part-confirmations.js';
export type { ConfirmPurchaseParts, ListPurchasePartConfirmations, WithdrawPurchasePartConfirmation } from './purchase-part-confirmations.js';
export type { PurchasePartConfirmation } from '../domains/acquisition/index.js';
// VC-X-158 (api-design.md §59H amendment of 2027-01-01): the documented classification of a later item.
export {
  ItemIsAdditionError,
  ItemNotLinkedError,
  LaterItemClassificationNotFoundError,
  NotALaterItemError,
  listLaterItemClassifications,
  recordLaterItemClassification,
  withdrawLaterItemClassification,
} from './later-item-classifications.js';
export type { ListLaterItemClassifications, RecordLaterItemClassification, WithdrawLaterItemClassification } from './later-item-classifications.js';
export { LATER_ITEM_CLASSIFICATIONS, MAX_LATER_ITEM_CLASSIFICATION_REFERENCES } from '../domains/depreciation/index.js';
export type { LaterItemClassification } from '../domains/depreciation/index.js';
// VC-X-28 (api-design.md §58E): acknowledgements and tax confirmations in the tax-year view.
export {
  AttributionChangeAmbiguousError,
  AttributionChangeDiffersError,
  AttributionChangeNotFlaggedError,
  LoanAllocationTaxConfirmationNotFoundError,
  NothingToConfirmError,
  TaxYearAcknowledgementNotFoundError,
  acknowledgeAttributionChange,
  confirmAllocationSet,
  listAcknowledgements,
  listConfirmations,
  withdrawAcknowledgement,
  withdrawConfirmation,
} from './tax-statements.js';
export type {
  AcknowledgeAttributionChange,
  ConfirmAllocationSet,
  ListAcknowledgements,
  ListConfirmations,
  WithdrawAcknowledgement,
  WithdrawConfirmation,
} from './tax-statements.js';
export {
  CHANGE_KINDS,
  OWNERSHIP_EXTENDED_FLAG,
  OWNERSHIP_START_FLAG,
  PARTIAL_SALE_FLAG,
  PART_CHANGE_KINDS,
  TAX_STATEMENT_STATUSES,
} from '../domains/taxation/index.js';
export type {
  AcknowledgedKind,
  LoanAllocationTaxConfirmation,
  PartItem,
  TaxStatementStatus,
  TaxStatementRepository,
  TaxYearAcknowledgement,
} from '../domains/taxation/index.js';
export { MrePropertyChangedError, MreWriteFailedError, amendMreProperty, getMreProperty } from './mre-property-edit.js';
export type { AmendMreProperty, GetMreProperty, MreEditablePropertyReader, MrePropertyWriter } from './mre-property-edit.js';
export { LeaseChangeRefusedError, MreLeaseChangedError, MreLeaseRefusedError, amendMreTenantLease, getMreTenantLease } from './mre-tenant-lease-edit.js';
export { MreLeaseDriftNotFoundError, MreLeaseDriftSupersededError, checkMreLeaseDrift, listMreLeaseDrifts } from './mre-lease-drift.js';
export type { CheckMreLeaseDrift, ListMreLeaseDrifts } from './mre-lease-drift.js';
export type {
  MreLeaseDrift,
  MreLeaseDriftCheckOutcome,
  MreLeaseDriftCheckResult,
  MreLeaseDriftPage,
  MreLeaseDriftStore,
} from '../domains/rental-contract-reference/index.js';
export type {
  AmendMreTenantLease,
  GetMreTenantLease,
  LeaseRead,
  MreLeaseReader,
  MreLeaseState,
  MreLeaseTermsReader,
  MreLeaseWriter,
  TenantTermRecord,
  TenantTermRecords,
} from './mre-tenant-lease-edit.js';
export {
  MreSendFailedError,
  RENT_NOTICE_DOCUMENTS,
  RENT_NOTICE_SEND_SCOPE,
  RentNoticeTermNotFoundError,
  SendInProgressError,
  SendingDisabledError,
  readRentNoticeSending,
  rentNoticeFingerprint,
  sendRentNotice,
} from './mre-rent-notice-send.js';
export type {
  MreNoticeDocumentName,
  MreNoticeSender,
  ReadRentNoticeSending,
  RentNoticeClaim,
  RentNoticeOutcome,
  RentNoticeSendAnswer,
  RentNoticeSendRequest,
  RentNoticeSendResult,
  RentNoticeSendStore,
  SendRentNotice,
} from './mre-rent-notice-send.js';
