import type { BusinessDate, Money, RuleStatus } from '../../shared/index.js';
import type { AllocationComparison, BasisCostClassification, MovablePart, UnclassifiedCost } from '../acquisition/index.js';
import type { DepreciationAsset } from './asset.js';
import type { CapitalizedItem, ItemRef } from './capitalized-item.js';
import type { LaterItemClassificationRead } from './later-item-classification.js';
import type { ReleaseBlockView } from './release-values.js';
import type { BuildingBand } from './rules/de-afa-building-linear.js';
import type { ScheduleVersion } from './version-model.js';

/**
 * The schedule's inputs and its response (api-design.md §59A, §59B): the snapshot read by the repository, the purchase
 * components (`ACQUISITION`) and the item components (`CAPITALIZED_ITEM`), their years and the schedule's years. Types
 * only, besides the range's bounds; moved out of `schedule.ts` and `schedule-items.ts` unchanged (issue #191).
 */

// ---------------------------------------------------------------------------------------------------------------------
// Inputs (read by the repository in one snapshot)

export interface ScheduleCost {
  readonly id: string;
  readonly category: string;
  readonly amount: Money;
  /** §27.2's payment status of the `ACTIVE` cost. */
  readonly paymentStatus: string | null;
  /** §59D: the current classification, `null` without one. */
  readonly classification: BasisCostClassification | null;
}

export interface ScheduleAllocation {
  readonly id: string;
  readonly method: string;
  readonly reviewState: string;
  readonly totalAllocableAmount: Money;
  readonly buildingAmount: Money;
  /** §59J amendment (VC-X-147): the land amount, so a property-only cost goes by `B / (L + B)`; absent: `L + B` = `T`. */
  readonly landAmount?: Money;
  /**
   * §58T (VC-X-44): what the plausibility check reads besides the above; set by the source. Without it (a fixture of
   * before) no plausibility flag is raised. It never enters a figure.
   */
  readonly plausibility?: {
    readonly landAmount: Money;
    readonly effectiveDate: BusinessDate;
    readonly comparison: AllocationComparison | null;
    readonly deviationReason: string | null;
  };
  /** §59J (VC-X-114): the allocation's movable parts; absent (a fixture of before) or empty without any. */
  readonly movableParts?: readonly MovablePart[];
}

/** An Acquisition of the asset's PropertyReference that is not `CANCELLED`, with its `ACTIVE` costs and current allocation. */
export interface ScheduleAcquisition {
  readonly id: string;
  readonly status: string;
  readonly purchasePrice: Money;
  readonly acquiredShare: { readonly numerator: number; readonly denominator: number };
  readonly contractDate: BusinessDate;
  readonly economicTransferDate: BusinessDate | null;
  /**
   * §58N (VC-X-52): set when the date was recorded later (`POST …/economic-transfer-date`); its Ownerships then began on
   * the contract date (`ownershipStart`). Absent or `null` otherwise.
   */
  readonly economicTransferRecordedAt?: Date | null;
  /** §58Q (VC-X-55): set once the Ownerships were aligned to the transfer (`ownershipStart` = `economicTransferDate`). */
  readonly ownershipAlignedAt?: Date | null;
  /** §58R (VC-X-57): the day the confirmation stored (`ownershipStart` = it); absent or `null` otherwise. */
  readonly confirmedOwnershipStart?: BusinessDate | null;
  readonly sellerPartyIds: readonly string[];
  readonly costs: readonly ScheduleCost[];
  readonly allocation: ScheduleAllocation | null;
  /**
   * §59J amendment (VC-X-147, rule 4): the current fingerprint over the purchase parts' inputs and the `ACTIVE`
   * confirmations of this Acquisition; set by the source where the allocation has a movable part. Absent: none.
   */
  readonly purchasePartConfirmation?: {
    readonly currentFingerprint: string;
    readonly active: readonly { readonly id: string; readonly fingerprint: string }[];
  };
}

/** A `VALID` Ownership of the asset's PropertyReference. */
export interface ScheduleOwnership {
  readonly id: string;
  readonly partyId: string;
  readonly share: { readonly numerator: number; readonly denominator: number };
  readonly validFrom: BusinessDate;
  readonly validUntil: BusinessDate | null;
  readonly acquisitionId: string | null;
}

export interface ScheduleInput {
  readonly asset: DepreciationAsset;
  readonly acquisitions: readonly ScheduleAcquisition[];
  readonly ownerships: readonly ScheduleOwnership[];
  /** Today in Europe/Berlin: `computedOn` and the default range only; the figures never depend on it. */
  readonly today: BusinessDate;
  readonly from?: number | undefined;
  readonly to?: number | undefined;
  readonly ownerPartyId: string | null;
  /** §59B: the capitalised items of the PropertyReference (and a separate asset's linked items), from Taxation's derivation. */
  readonly capitalizedItems?: readonly CapitalizedItem[];
  /** §59B: the links of the PropertyReference's `ACTIVE` separate assets (the building excludes their items). */
  readonly links?: readonly AssetLink[];
  /** §59I amendment (VC-X-111): the owners' display names for the release text, Realm-scoped; absent: none known. */
  readonly partyNames?: ReadonlyMap<string, string>;
  /**
   * §59H amendment of 2027-01-01 (VC-X-158, rule 3): per linked item of a separate asset with an `ACTIVE` documented
   * classification, the current fingerprint and those records; absent or `[]`: none. Never an input of a figure.
   */
  readonly laterItemClassifications?: readonly LaterItemClassificationRead[];
}

/** An item linked to an `ACTIVE` separate asset (§59B, migration 0051). */
export interface AssetLink extends ItemRef {
  readonly assetId: string;
}

/** What the snapshot read gives the derivation (§59A "One snapshot"). */
export interface ScheduleRead {
  readonly asset: DepreciationAsset;
  readonly acquisitions: readonly ScheduleAcquisition[];
  readonly ownerships: readonly ScheduleOwnership[];
  readonly capitalizedItems: readonly CapitalizedItem[];
  readonly links: readonly AssetLink[];
  /** Whether `ownerPartyId` names a Party of the caller's Realm; `null` without one. */
  readonly ownerPartyFound: boolean | null;
  /** §59I amendment (VC-X-111): the display names of the owners' Parties, for the release text. */
  readonly partyNames?: ReadonlyMap<string, string>;
  /** §59H amendment of 2027-01-01 (VC-X-158, rule 3): the documented classifications of later items, in the same snapshot. */
  readonly laterItemClassifications?: readonly LaterItemClassificationRead[];
  /** §60: the asset's `CURRENT` recorded version, read in the same snapshot; `null` without one. */
  readonly currentVersion?: ScheduleVersion | null;
  /** §59I amendment (VC-X-155): the PropertyReference's cached display name for the entry sheet; `null` without one. */
  readonly propertyDisplayName?: string | null;
  /**
   * VC-X-45 (A1): the anschaffungsnahe check of each Acquisition of the PropertyReference, as far as the release stage
   * reads it, in the same snapshot; absent where the read does not give them (a purchase is then at least stage 2).
   * Never an input of a figure or a fingerprint.
   */
  readonly purchaseChecks?: readonly PurchaseCheckFacts[];
}

/** What the release stage reads of a purchase's anschaffungsnahe check (§58B; VC-X-45, A1). */
export interface PurchaseCheckFacts {
  readonly acquisitionId: string;
  readonly status: 'NOT_COMPUTABLE' | 'ABOVE_THRESHOLD' | 'NOT_ABOVE_THRESHOLD';
  /** The check's open flag `WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED`. */
  readonly wegHausgeldMaintenanceNotCounted: boolean;
  /**
   * §58M with the decision of 2026-11-05 (question 2 of #269): the first year of the check's window while it is not final
   * for `WEG_STATEMENT_MISSING`; `null` or absent otherwise.
   */
  readonly wegStatementMissingFrom?: number | null;
  /**
   * 236-4: the check's summed sources (its `sources`, §58B, §59F), each with its tax year and its current treatment
   * (`CAPITALIZED` once its proposal is followed).
   */
  readonly summedSources: readonly { readonly taxYear: number; readonly treatment: string | null }[];
}

/** The schedule's inputs in one `REPEATABLE READ READ ONLY` transaction (P8-D14); undefined for an unknown or foreign asset. */
export interface DepreciationScheduleSource {
  read(assetId: string, mreRealmId: string, ownerPartyId: string | null): Promise<ScheduleRead | undefined>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Output

export interface Flag {
  readonly code: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export type CalculationStatus = 'NOT_CALCULABLE' | 'PROVISIONAL' | 'CALCULATED';
export type ScheduleStatus = 'AVAILABLE' | 'PARTIAL' | 'DEPRECIATION_NOT_AVAILABLE';

export interface ComponentBasis {
  readonly amount: Money | null;
  readonly purchasePrice: Money;
  readonly acquisitionCosts: Money;
  /** §59D: by category and purpose (`null` for an excluded category). */
  readonly excludedCosts: readonly { readonly category: string; readonly purpose: string | null; readonly amount: Money }[];
  /** §59D: the costs that are not classified (not in `amount`), and the basis with them (the upper bound). */
  readonly unclassifiedCosts: readonly UnclassifiedCost[];
  readonly amountWithUnclassified: Money | null;
  readonly allocationId: string | null;
  readonly allocationMethod: string | null;
  readonly allocationReviewState: string | null;
  readonly totalAllocableAmount: Money | null;
  readonly buildingAmount: Money | null;
}

export interface ComponentRate {
  readonly kind: 'BAND' | 'SHORTER_USEFUL_LIFE';
  readonly band: BuildingBand;
  readonly ratePercent: string;
  readonly rate: string;
  readonly usefulLifeYears: number | null;
  readonly legalBasis: string;
  /**
   * §59G Part 2: the confirmed shorter life the component applies (`method` `FROM_START` or `FROM_EVIDENCE_YEAR`, its
   * `fromYear` and last month `lastMonth`; `valuationDate` decides them, `evidenceDate` is the document's), `null` without.
   */
  readonly shorterUsefulLife: {
    readonly usefulLifeYears: number;
    readonly valuationDate: BusinessDate | null;
    readonly evidenceDate: BusinessDate;
    readonly method: 'FROM_START' | 'FROM_EVIDENCE_YEAR';
    readonly fromYear: number;
    readonly lastMonth: string | null;
  } | null;
}

export interface ComponentOwner {
  readonly ownerPartyId: string;
  readonly ownershipId: string;
  readonly share: string;
  /** §28.1A: the share held the day before the transfer date, and the increase bought in this component. */
  readonly shareBefore: string;
  readonly acquiredShare: string;
  readonly weight: string;
  readonly basis: Money | null;
  readonly tenure: {
    /** The component's start; `null` while it is unknown (`TRANSFER_DATE_MISSING`). */
    readonly from: BusinessDate | null;
    readonly lastDay: BusinessDate | null;
    readonly lastDaySource: 'BUYER_ECONOMIC_TRANSFER_DATE' | 'VALID_UNTIL' | null;
  };
}

export interface OwnerYear {
  readonly ownerPartyId: string;
  readonly months: number | null;
  readonly fraction: string | null;
  readonly amount: Money | null;
  readonly residualValue: Money | null;
  readonly calculationStatus: CalculationStatus;
  readonly reasons: readonly Flag[];
  readonly flags: readonly Flag[];
}

export interface YearRule {
  readonly ruleCode: string;
  readonly version: number;
  readonly band: BuildingBand | null;
  readonly legalBasis: string | null;
}

export interface ComponentYear {
  readonly year: number;
  readonly rule: YearRule | null;
  /**
   * §59G (purchase components only): the year's rate, `BAND` before a late evidence's switch and `SHORTER_USEFUL_LIFE`
   * from it (or from the start), with the exact share of the basis per full year (`"1/50"`, `"63/2200"`).
   */
  readonly rate?: { readonly kind: 'BAND' | 'SHORTER_USEFUL_LIFE'; readonly annualFraction: string } | null;
  readonly months: number | null;
  readonly amount: Money | null;
  readonly cumulative: Money | null;
  readonly residualValue: Money | null;
  readonly calculationStatus: CalculationStatus;
  readonly reasons: readonly Flag[];
  readonly owners: readonly OwnerYear[];
  /** §59B: the `NOT_OWNED` part's amount of an item component; `null` on a purchase and without one. */
  readonly notOwned: Money | null;
  readonly flags: readonly Flag[];
}

/** §59C: the purchase's method entry as stored (without the evidence), with its derived status and causes. */
export interface ComponentMethod {
  readonly consideration: string;
  readonly method: string;
  readonly specialDepreciation: readonly string[];
  readonly subsidiesReceived: boolean;
  readonly newBuildingByConversion: boolean;
  readonly otherSpecialCase: boolean;
  readonly otherSpecialCaseNote: string | null;
  readonly reviewState: string;
  readonly advisorPartyId: string | null;
  readonly notes: string | null;
  /** `null` only without a rule version to judge it. */
  readonly methodStatus: 'STANDARD' | 'NOT_SUPPORTED' | null;
  readonly causes: readonly string[] | null;
}

export interface ScheduleComponent {
  readonly componentId: string;
  readonly kind: 'ACQUISITION';
  readonly acquisitionId: string;
  readonly acquisitionStatus: string;
  readonly status: 'COMPUTABLE' | 'NOT_COMPUTABLE';
  readonly reasons: readonly Flag[];
  /** §59C: `null` without an entry (the component is then `DEPRECIATION_METHOD_NOT_CONFIRMED`). */
  readonly method: ComponentMethod | null;
  readonly basis: ComponentBasis;
  /** `null` without `economicTransferDate`: the component is not computable (`TRANSFER_DATE_MISSING`, VC-X-33). */
  readonly start: {
    readonly date: BusinessDate;
    readonly dateSource: 'ECONOMIC_TRANSFER_DATE';
    readonly month: string;
    readonly firstYearMonths: number;
  } | null;
  readonly rate: ComponentRate | null;
  readonly end: { readonly lastYear: number; readonly lastMonth: string } | null;
  readonly owners: readonly ComponentOwner[];
  readonly years: readonly ComponentYear[];
  readonly flags: readonly Flag[];
  /** §59I amendment (VC-X-111, rule 1): the three values of a late entry's release with its text; `null` for none. */
  readonly shorterUsefulLifeRelease?: ReleaseBlockView | null;
}

export interface ScheduleYear {
  readonly year: number;
  readonly status: ScheduleStatus;
  readonly calculationStatus: CalculationStatus;
  readonly amount: Money | null;
  readonly residualValue: Money | null;
  readonly owners: readonly { readonly ownerPartyId: string; readonly amount: Money | null }[] | null;
  readonly notOwned: Money | null;
  readonly reasons: readonly Flag[];
  readonly flags: readonly Flag[];
}

export interface DepreciationSchedule {
  readonly assetId: string;
  readonly propertyReferenceId: string;
  readonly assetType: string;
  readonly level: 'PROPERTY' | 'OWNER';
  readonly ownerPartyId: string | null;
  readonly computedOn: BusinessDate;
  readonly range: { readonly from: number; readonly to: number; readonly truncated: boolean };
  readonly status: ScheduleStatus;
  readonly reasons: readonly Flag[];
  /** §59B: the schedule's own flags (`GWG_THRESHOLD_MAY_APPLY` on a separate asset). */
  readonly flags: readonly Flag[];
  readonly asset: {
    readonly status: string;
    readonly buildingCompletionYear?: number | null;
    readonly description?: string | null;
    readonly usefulLifeYears?: number | null;
    readonly acquiredOn?: BusinessDate | null;
    readonly reviewState: string;
  };
  /** The purchase components (§59A), the item components (§59B) and the purchase parts (§59J), in that order. */
  readonly components: readonly AnyComponent[];
  /** §59B: on the building, the items of `ACTIVE` separate assets (by `componentId`); on a separate asset `null`. */
  readonly excludedItems: readonly { readonly componentId: string; readonly separateAssetId: string }[] | null;
  readonly years: readonly ScheduleYear[];
  readonly review: { readonly open: readonly { code: string; count: number }[]; readonly info: readonly { code: string; count: number }[] };
  readonly ruleVersions: readonly {
    readonly ruleCode: string;
    readonly version: number;
    readonly title: string;
    readonly legalBasis: string;
    readonly status: RuleStatus;
    readonly years: readonly number[];
  }[];
}

export const RANGE_MIN_YEAR = 2000;
export const RANGE_MAX_YEAR = 2100;

// ---------------------------------------------------------------------------------------------------------------------
// The item components (§59B)

export interface ItemSourceView extends ItemRef {
  readonly classificationId: string | null;
  readonly reviewState: string | null;
  readonly taxCategory: string | null;
  readonly date: BusinessDate | null;
  readonly dateSource: string | null;
  readonly taxYear: number | null;
  readonly anschaffungsnaheAcquisitionId: string | null;
  /** §59E, additively: the Loan of a Loan interest source with P's part (`null` otherwise), and the record named. */
  readonly loan: { readonly loanId: string; readonly allocationSetId: string; readonly share: string; readonly propertyPart: Money } | null;
  readonly constructionPeriodInterestId: string | null;
  /** §59F (VC-X-38): the period of the work as its classification states it; `null` without one. */
  readonly performance: { readonly from: BusinessDate; readonly until: BusinessDate } | null;
}

export interface ItemComponentRate {
  readonly kind: 'BAND' | 'USEFUL_LIFE';
  readonly band: BuildingBand | null;
  readonly ratePercent: string;
  readonly rate: string;
  readonly usefulLifeYears: number | null;
  readonly legalBasis: string;
}

export interface ItemOwner {
  readonly ownerPartyId: string;
  readonly ownershipIds: readonly string[];
  readonly share: string;
  readonly basis: Money;
  /** `null` while the owner's start is unknown (`TRANSFER_DATE_MISSING`). */
  readonly firstMonth: string | null;
  /** The part's annual rate (`"1/50"`, `"1/30"` with a shorter life), `null` when it is not known. */
  readonly rate: string | null;
  readonly tenure: {
    readonly from: BusinessDate | null;
    readonly lastDay: BusinessDate | null;
    readonly lastDaySource: 'BUYER_ECONOMIC_TRANSFER_DATE' | 'VALID_UNTIL' | null;
  };
}

/** A component of `kind` `CAPITALIZED_ITEM` (§59B "The component"). */
export interface ItemComponent {
  readonly componentId: string;
  readonly kind: 'CAPITALIZED_ITEM';
  readonly source: ItemSourceView;
  readonly status: 'COMPUTABLE' | 'NOT_COMPUTABLE';
  readonly reasons: readonly Flag[];
  readonly basis: { readonly amount: Money | null; readonly netAmount: Money | null; readonly amountUsed: 'GROSS_LINE_AMOUNT' };
  /**
   * §59F amendment (VC-X-110, item 6): work across a year end, one entry per year of origin with a part (`through` the
   * point's day, the last `performance.until`; `share` `cₖ − cₖ₋₁`; `amount` the item's part); absent on every other item.
   */
  readonly yearParts?: readonly { readonly year: number; readonly through: BusinessDate; readonly share: string; readonly amount: Money }[];
  readonly start: {
    readonly date: BusinessDate | null;
    /** `ECONOMIC_TRANSFER_DATE` on a purchase part only (§59J). */
    readonly dateSource: 'PERFORMANCE_UNTIL' | 'PERFORMANCE_YEAR_END_PROGRESS' | 'ITEM_DATE' | 'ACQUIRED_ON' | 'ECONOMIC_TRANSFER_DATE';
    readonly method: 'START_OF_YEAR' | 'MONTH_OF_DATE' | 'MONTH_OF_ACQUISITION';
    readonly month: string | null;
    readonly firstYearMonths: number | null;
  };
  readonly rate: ItemComponentRate | null;
  readonly end: { readonly lastYear: number; readonly lastMonth: string } | null;
  readonly owners: readonly ItemOwner[];
  readonly notOwned: { readonly share: string; readonly basis: Money } | null;
  readonly years: readonly ComponentYear[];
  readonly flags: readonly Flag[];
}

/** Every kind of component of a schedule: a purchase (§59A), an item (§59B), a purchase part (§59J). */
export type AnyComponent = ScheduleComponent | ItemComponent | PurchasePartComponent;

/**
 * §59J (VC-X-114): a buyer's purchase part of a separate asset, beside its items. The years, owners and end as an
 * item's; no source and no `NOT_OWNED` part (only the buyers own it); the basis is the part's share of the price and the
 * costs in the basis; the rate the buyer's remaining useful life in months (each month basis / months).
 */
export interface PurchasePartComponent extends Omit<ItemComponent, 'kind' | 'source' | 'basis' | 'yearParts' | 'rate' | 'notOwned'> {
  readonly kind: 'PURCHASE_PART';
  readonly acquisitionId: string;
  readonly allocationId: string;
  /** `amount`: the part's basis (`null` where it cannot be derived); `allocatedAmount`: the allocation's movable part. */
  readonly basis: { readonly amount: Money | null; readonly allocatedAmount: Money; readonly amountUsed: 'SHARE_OF_PRICE_AND_COSTS_IN_BASIS' };
  readonly rate: {
    readonly kind: 'REMAINING_USEFUL_LIFE';
    readonly ratePercent: string;
    readonly rate: string;
    readonly usefulLifeYears: null;
    readonly legalBasis: string;
  } | null;
  /** The buyer's statement (rule 4), shown as years and months; the asset's own remaining months beside it. */
  readonly remainingUsefulLife: {
    readonly months: number;
    readonly display: { readonly years: number; readonly months: number };
    readonly basis: string;
    readonly assetRemainingMonths: number | null;
  };
  readonly notOwned: null;
}
