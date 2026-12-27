/**
 * Acquisition domain: the purchase of a share of a PropertyReference (data-model.md §13, api-design.md §27.1).
 * See docs/development/coding-guidelines.md §3.
 */
export { ACQUISITION_STATUSES, buyerIncreases, createFingerprint, ownershipStart, planCancel, planConfirm, structureViolations, sumOf } from './acquisition.js';
export { OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER, ownershipStartFlag, planRecordTransferDate, recordTransferDateFingerprint } from './transfer-date.js';
export type { RecordTransferDateInput, RecordTransferDateOutcome, RecordTransferDatePlan } from './transfer-date.js';
export { alignOwnershipsFingerprint, planAlignOwnerships } from './align-ownerships.js';
export type {
  AlignBlocker,
  AlignOwnership,
  AlignOwnershipsInput,
  AlignOwnershipsOutcome,
  AlignPlan,
  AlignResult,
  AlignStep,
  NotApplicableReason,
} from './align-ownerships.js';
export type {
  AcquiredShare,
  Acquisition,
  AcquisitionData,
  AcquisitionFilter,
  AcquisitionFlag,
  AcquisitionId,
  AcquisitionPage,
  AcquisitionRepository,
  AcquisitionStatus,
  BuyerIncrease,
  CancelAcquisitionOutcome,
  CancelPlan,
  ConfirmAcquisitionOutcome,
  ConfirmationInput,
  ConfirmationOwnership,
  ConfirmationViolation,
  ConfirmPlan,
  ExactFraction,
  CreateAcquisitionOutcome,
  NewAcquisition,
  OwnershipStartFacts,
} from './acquisition.js';
export {
  COST_CATEGORIES,
  COST_STATUSES,
  checkLink,
  costFingerprint,
  isCurrentTransaction,
  notCountingReason,
  paymentFingerprint,
  paymentStatusOf,
  planUnlink,
  planVoidCost,
} from './cost.js';
export type {
  AcquisitionCost,
  AcquisitionCostRepository,
  AcquisitionPayment,
  CostCategory,
  CostData,
  CostFilter,
  CostStatus,
  CreateCostOutcome,
  LinkContext,
  LinkPaymentOutcome,
  LinkRefusal,
  NewAcquisitionCost,
  NewAcquisitionPayment,
  NotCountingReason,
  PaymentData,
  PaymentFilter,
  PaymentStatus,
  PurchasePricePayments,
  UnlinkPaymentOutcome,
  UnlinkPlan,
  VoidCostOutcome,
  VoidCostPlan,
} from './cost.js';
export {
  ALLOCATION_METHODS,
  ALLOCATION_REVIEW_STATES,
  MAX_MOVABLE_PARTS,
  MAX_REMAINING_LIFE_BASIS_LENGTH,
  REMAINING_LIFE_MAX_MONTHS,
  REMAINING_LIFE_MIN_MONTHS,
  allocatedSum,
  allocationFingerprint,
  checkAdvisorReasonOnly,
  checkAllocation,
  checkMovableParts,
  shareOf,
} from './allocation.js';
export type {
  AllocationData,
  AllocationMethod,
  AllocationRefusal,
  AllocationReviewState,
  CreateAllocationOutcome,
  LandBuildingAllocation,
  LandBuildingAllocationRepository,
  MovablePart,
  MovablePartAsset,
  MovablePartAssetReason,
  NewAllocation,
} from './allocation.js';
// §58T amendment of 2026-12-23 (VC-X-123): the allocation regime by the contract date (§ 6f EStG) and its two hints.
export {
  ALLOCATION_CONTRACT_SPLIT_ESTG_6F,
  ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F,
  ALLOCATION_REGIMES,
  LAND_BUILDING_ALLOCATION_REGIME,
  allocationRegimeHints,
  allocationRegimeOn,
  allocationRegimeRuleOn,
} from './allocation-regime.js';
export type { AllocationRegime, AllocationRegimeHint, LandBuildingAllocationRegimeParameters } from './allocation-regime.js';
// §58T (VC-X-44): the plausibility warning on the allocation.
export {
  ALLOCATION_DEVIATES_FROM_COMPARISON,
  ALLOCATION_PLAUSIBILITY_NOT_CHECKED,
  COMPARISON_METHODS,
  DEVIATION_DIRECTIONS,
  LAND_BUILDING_PLAUSIBILITY,
  MAX_COMPARISON_SOURCE_REFERENCES,
  MAX_DEVIATION_REASON_LENGTH,
  comparisonDeviation,
  comparisonLandShare,
  deviationIsOpen,
  plausibilityFlags,
  plausibilityRuleOn,
} from './allocation-plausibility.js';
export type {
  AllocationComparison,
  ComparisonMethod,
  DeviationClosedBy,
  DeviationDirection,
  LandBuildingPlausibilityParameters,
  PlausibilityFlag,
  PlausibilitySubject,
} from './allocation-plausibility.js';
export { fromCents, largestRemainder, planOwnerAllocation, toCents } from './owner-allocation.js';
export type {
  AllocationBasis,
  AllocationMovablePart,
  AllocationTotals,
  OwnerAllocationInput,
  OwnerAllocationPlan,
  OwnerAllocationSource,
  OwnerPart,
} from './owner-allocation.js';
export {
  BUILDING_COST_REASONS,
  MOVABLE_PART_SHARES,
  NO_RULE_COST_CLASSIFICATION,
  buildingAcquisitionCost,
  buildingCostReasonDetails,
  treatCost,
} from './building-cost.js';
export type {
  BasisAcquisition,
  BasisAllocation,
  BasisCost,
  BasisCostClassification,
  BasisCostTreatment,
  BasisPolicy,
  BasisTarget,
  BuildingAcquisitionCost,
  BuildingCostReason,
  CostClassificationParameters,
  MovablePartShare,
  UnclassifiedCost,
} from './building-cost.js';
export {
  CLASSIFICATION_PURPOSES,
  CLASSIFICATION_REVIEW_STATES,
  FINANCING_CATEGORY,
  FINANCING_PURPOSE,
  MAX_CLASSIFICATION_PARTS,
  checkClassification,
  classificationFingerprint,
  partsSum,
} from './cost-classification.js';
export type {
  AcquisitionCostClassification,
  AcquisitionCostClassificationRepository,
  ClassificationData,
  ClassificationPart,
  ClassificationPurpose,
  ClassificationRefusal,
  ClassificationReviewState,
  CreateClassificationOutcome,
  NewCostClassification,
} from './cost-classification.js';
export { confirmationStateOf, purchasePartConfirmationText } from './purchase-part-confirmation.js';
export type {
  ConfirmPurchasePartOutcome,
  PurchasePartConfirmation,
  PurchasePartConfirmationInputs,
  PurchasePartConfirmationRepository,
  PurchasePartConfirmationState,
  WithdrawPurchasePartOutcome,
} from './purchase-part-confirmation.js';
