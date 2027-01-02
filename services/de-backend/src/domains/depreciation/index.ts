/**
 * Depreciation domain (phase-8-plan.md, api-design.md §59, §59A, §59B): the DepreciationAsset with its facts (a building
 * or a separate asset), the rules `DE_AFA_BUILDING_LINEAR` and `DE_AFA_MOVABLE_LINEAR`, the rate derived from them and
 * the schedule of the purchase and of the capitalised items. It imports `shared/`, and the Acquisition and Ownership
 * domains through their indexes (the basis and the tenure, §59A), never Taxation or `tax-rules/`: the capitalised items
 * arrive as its own input type (`CapitalizedItem`), filled in `infrastructure/`, and the registry as a parameter
 * (P8-D11, §59B). Depreciation writes no cash. See docs/development/coding-guidelines.md §3.
 */
export {
  AMEND_REVIEW_STATES,
  ASSET_REVIEW_STATES,
  ASSET_STATUSES,
  ASSET_TYPES,
  COMPLETION_YEAR_MAX,
  COMPLETION_YEAR_MIN,
  CONFIRM_REVIEW_STATES,
  DEPRECIATION_METHODS,
  MAX_ASSET_ITEMS,
  MAX_ASSET_SOURCE_REFERENCES,
  MAX_SHORTER_USEFUL_LIVES,
  MAX_RELEASE_NOTE_LENGTH,
  MAX_DECLARED_AFA,
  MAX_DECLARED_AFA_REFERENCE_LENGTH,
  declaredPartiesOf,
  declaredAfaRefusal,
  firstOpenYearRefusal,
  type FirstOpenYearRefusal,
  type DeclaredAfaRefusal,
  sortedDeclaredAfa,
  type DeclaredAfa,
  METHOD_OF_TYPE,
  SUPPORTED_ASSET_TYPES,
  USEFUL_LIFE_MAX_YEARS,
  USEFUL_LIFE_MIN_YEARS,
  addedItems,
  additionYearRefusal,
  type AdditionYearRefusal,
  writtenAdditions,
  advisorsOf,
  valuationDateAfterEvidence,
  type ValuationDateRefusal,
  amendFieldsNotAllowed,
  assetFingerprint,
  entryAcquisitionRefusal,
  isConfirmed,
  itemLinkRefusal,
  planAssetAmend,
  planAssetConfirm,
  sortedEntries,
  sortedItems,
  writtenEntries,
  writtenPurchaseMethods,
} from './asset.js';
// The method status of a purchase (api-design.md §59C, VC-X-37).
export {
  CONSIDERATIONS,
  MAX_PURCHASE_METHODS,
  METHOD_CAUSES,
  METHOD_REASONS,
  PURCHASE_METHODS,
  SPECIAL_DEPRECIATIONS,
  canonicalSpecial,
  isMethodReason,
  methodReasonOf,
  methodStatusOf,
} from './purchase-method.js';
export type {
  ChangedPurchaseMethod,
  Consideration,
  MethodCause,
  MethodReason,
  MethodStatus,
  MethodStatusParameters,
  PurchaseMethod,
  PurchaseMethodAmendment,
  PurchaseMethodCode,
  PurchaseMethodFacts,
  SpecialDepreciation,
} from './purchase-method.js';
export type {
  AmendAssetOutcome,
  AmendReviewState,
  AmendedField,
  AssetAmendPlan,
  AmendedItem,
  AssetAmendment,
  AssetRead,
  AssetReviewState,
  AssetStatus,
  AssetType,
  ChangedItem,
  ChangedUsefulLife,
  ConfirmAssetOutcome,
  ConfirmAssetPlan,
  ConfirmReviewState,
  CreateAssetOutcome,
  CreateAssetRefusal,
  DepreciationAsset,
  DepreciationAssetFacts,
  DepreciationAssetId,
  DepreciationAssetRepository,
  DepreciationMethod,
  EntryAcquisition,
  EntryChange,
  FoundItem,
  ItemRefusal,
  NewDepreciationAsset,
  ShorterLifeEvidence,
  ShorterUsefulLife,
  SupportedAssetType,
  UsefulLifeAmendment,
  UsefulLifeEvidence,
  VoidAssetOutcome,
} from './asset.js';
export {
  ASSET_RATE_REASONS,
  USEFUL_LIFE_REASONS,
  bandOf,
  buildingRuleOn,
  deriveRate,
  isShorter,
  movableRuleOn,
  purchaseMethodStatuses,
  rateFraction,
  reciprocalPercent,
} from './rate.js';
export type { AssetRate, AssetRateReason, PurchaseMethodStatus, UsefulLifeRate, UsefulLifeReason } from './rate.js';
export {
  AFA_BUILDING_LINEAR,
  BUILDING_BANDS,
  DE_AFA_BUILDING_LINEAR_V1,
  DE_AFA_BUILDING_LINEAR_V2,
  SUBSEQUENT_COST_END_METHODS,
  SUBSEQUENT_COST_START_METHODS,
} from './rules/de-afa-building-linear.js';
export type {
  BuildingBand,
  BuildingLinearParameters,
  BuildingRateBand,
  SubsequentCostEndMethod,
  SubsequentCostStartMethod,
} from './rules/de-afa-building-linear.js';
export { AFA_MOVABLE_LINEAR, DE_AFA_MOVABLE_LINEAR_V1 } from './rules/de-afa-movable-linear.js';
export type { MovableLinearParameters } from './rules/de-afa-movable-linear.js';
export { ITEM_ROLES, ITEM_SOURCE_TYPES, LINKABLE_SOURCE_TYPES, NOT_OWNED_PART, componentIdOf, isCapitalized, sameItem } from './capitalized-item.js';
export type { CapitalizedItem, CapitalizedItemLoan, CapitalizedItemPart, ItemLink, ItemRef, ItemRole, ItemSourceType } from './capitalized-item.js';
export type { ItemComponent, ItemComponentRate, ItemOwner, ItemSourceView } from './schedule-items.js';
export { DEPRECIATION_RULE_VERSIONS } from './rules/versions.js';
// §58T (VC-X-44): pinned on its own, decides no figure.
export { DE_LAND_BUILDING_PLAUSIBILITY_V1 } from './rules/de-land-building-plausibility.js';
export { DE_LAND_BUILDING_ALLOCATION_REGIME_V1, DE_LAND_BUILDING_ALLOCATION_REGIME_V2 } from './rules/de-land-building-allocation-regime.js';
export { checkConfirmedReleases, namesConfirmedRelease, type ReleaseCheck, type ReleaseVerifier } from './release-check.js';
export {
  germanAmount,
  germanMonth,
  releaseText,
  sameValues,
  type ConfirmedRelease,
  type ReleaseBlockView,
  type ReleaseValue,
  type ReleasedValues,
} from './release-values.js';
export type { EntrySheetRef } from './release-values.js';
export {
  ENTRY_SHEET_FORMAT,
  ENTRY_SHEET_VERSION,
  entrySheetFileName,
  entrySheetOf,
  entrySheetPath,
  withEntrySheets,
  type EntrySheetInput,
  type EntrySheetOutcome,
} from './entry-sheet.js';
export { isListedPurchase } from './listed-purchase.js';
export { INFORMATIVE_CODES, RANGE_MAX_YEAR, flagIsOpen, RANGE_MIN_YEAR, SCHEDULE_CALCULATION_VERSION, deriveSchedule, isOwnerOf } from './schedule.js';
export type { AnyComponent, PurchasePartComponent } from './schedule-model.js';
// §59H amendment of 2027-01-01 (VC-X-158): the documented classification of a later item.
export {
  LATER_ITEM_CLASSIFICATIONS,
  MAX_LATER_ITEM_CLASSIFICATION_REFERENCES,
  MAX_LATER_ITEM_CLASSIFICATION_TEXT,
  laterItemClassificationStateOf,
  laterItemClassificationText,
} from './later-item-classification.js';
export type {
  LaterItemClassification,
  LaterItemClassificationInputs,
  LaterItemClassificationKind,
  LaterItemClassificationRead,
  LaterItemClassificationRepository,
  LaterItemClassificationState,
  RecordLaterItemClassificationOutcome,
  WithdrawLaterItemClassificationOutcome,
} from './later-item-classification.js';
export { PURCHASE_PART_KIND_CODES, purchasePartComponentId } from './purchase-part.js';
export type {
  AssetLink,
  CalculationStatus,
  ComponentBasis,
  ComponentMethod,
  ComponentOwner,
  ComponentRate,
  ComponentYear,
  DepreciationSchedule,
  DepreciationScheduleSource,
  Flag,
  OwnerYear,
  PurchaseCheckFacts,
  ScheduleAcquisition,
  ScheduleAllocation,
  ScheduleComponent,
  ScheduleCost,
  ScheduleInput,
  ScheduleOwnership,
  ScheduleRead,
  ScheduleStatus,
  ScheduleYear,
  YearRule,
} from './schedule.js';
// Recorded schedule versions (api-design.md §60, VC-8-04).
export { FINGERPRINT, canonicalJson, centsText, ruleVersionHash } from './fingerprint.js';
export type { Fingerprinter } from './fingerprint.js';
export { SCHEDULE_VERSION_STATUSES } from './version-model.js';
export type {
  NewScheduleVersion,
  PartRateKind,
  RecordDecision,
  RecordOutcome,
  RecordRead,
  RecordRefusal,
  RecordRequest,
  ScheduleVersion,
  ScheduleVersionRepository,
  ScheduleVersionStatus,
  VersionAcquisitionInputs,
  VersionAssetFacts,
  VersionComponent,
  VersionEntry,
  VersionFlag,
  VersionFraction,
  VersionInputs,
  VersionItemInputs,
  VersionMethodInputs,
  VersionPart,
  VersionRule,
  VersionYear,
} from './version-model.js';
export { entriesOf, resolveScheduleInputs } from './version-inputs.js';
export { computeVersionEntries } from './version-compute.js';
export { inputFingerprint, outputFingerprint, truncateInputs } from './version-fingerprint.js';
export { compareYear, liveSchedule, reproduce } from './version-compare.js';
export type { LiveSchedule, RecordingState, Reproduction, YearComparison } from './version-compare.js';
export { planRecord, recordFingerprint } from './version-record.js';
export { RECORDING_FLAGS, changedDetails, withRecording } from './version-schedule.js';
export type { RecordedSchedule, RecordedScheduleYear } from './version-schedule.js';
// Release stages of recording (VC-X-45): data in a registry of its own, never in `TAX_RULES`.
export {
  DE_RECORDING_STAGES_V1,
  DE_RECORDING_STAGES_V2,
  RECORDING_STAGES,
  RECORDING_STAGES_RULE,
  RECORDING_STAGE_RULES,
  STAGE_CRITERIA,
} from './rules/de-recording-stages.js';
export type { RecordingStage, RecordingStagesParameters, StageCriterion } from './rules/de-recording-stages.js';
export { aboveReleased, stageDetails, stageRuleOn, stageRulesOf, yearStages } from './recording-stage.js';
export type { ComponentStage, StageRule, YearStage } from './recording-stage.js';
export { STAGE_NOT_RELEASED, stagesOf, withStages } from './stage-schedule.js';
export type { StagedSchedule, StagedScheduleYear } from './stage-schedule.js';
