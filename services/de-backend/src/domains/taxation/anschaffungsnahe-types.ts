import type { BusinessDate, Money, RuleRef } from '../../shared/index.js';
import type { UnclassifiedCost } from '../acquisition/index.js';
import type { MissingStatement, UnjudgedLine } from './anschaffungsnahe-hausgeld.js';
import type { HausgeldAboveLine } from './anschaffungsnahe-hausgeld-above.js';
import type { PreWarningDetails } from './anschaffungsnahe-pre-warning.js';
import type { Performance } from './performance.js';
import type { TreatmentPart } from './treatment-parts.js';
import type { AnschaffungsnaheExclusionReason, AnschaffungsnaheTreatment, Origin, ReviewState, SourceType, TaxCategory, Treatment } from './vocabulary.js';

// The types of the anschaffungsnahe check (§58B, §59F), in a file of their own (the size limit; VC-X-138).

/** A counting source of the Acquisition's PropertyReference with its current meaning (the classification, else the default). */
export interface CheckSource {
  readonly sourceType: SourceType;
  readonly sourceId: string;
  readonly sourcePosition: number | null;
  /** The booking date, the withdrawal's (or assumed) date, the use's date: shown, never the date of the work (§59F). */
  readonly date: BusinessDate;
  /** `BOOKING` for a split, else the WEG source's `dateSource`. */
  readonly dateSource: string;
  readonly taxYear: number;
  readonly taxCategory: TaxCategory;
  readonly treatment: Treatment | null;
  readonly reviewState: ReviewState;
  readonly origin: Origin;
  readonly classificationId: string | null;
  /** The source's gross amount, unsigned. */
  readonly grossAmount: Money;
  readonly direction: 'INFLOW' | 'OUTFLOW';
  readonly netAmount: Money | null;
  readonly annuallyRecurring: boolean;
  readonly anschaffungsnaheAcquisitionId: string | null;
  /**
   * §58B Amendment of 2026-12-27 (VC-X-138 Part 2): the classification's anschaffungsnahe treatment and, with `EXCLUDED`,
   * its reason; absent or `null` as `OPEN`.
   */
  readonly anschaffungsnaheTreatment?: AnschaffungsnaheTreatment | null;
  readonly anschaffungsnaheExclusionReason?: AnschaffungsnaheExclusionReason | null;
  /** §59F (VC-X-38): the current classification's period of performance; `null` without one. */
  readonly performance: Performance | null;
  /** VC-X-38 Part 2: the current classification's partial treatment (on its anschaffungsnahe link); absent or `null` without. */
  readonly treatmentParts?: readonly TreatmentPart[] | null;
  /** The source's own flags carried into the check (an assumed withdrawal date). */
  readonly sourceFlags: readonly { readonly code: string; readonly details: object }[];
  /** §58M (VC-X-27): a cost line's statement period and account; `later` for a statement beyond the read range; VC-X-56: `itemized`. */
  readonly costLine?: { readonly statementPeriod: Range; readonly account: string; readonly later: boolean; readonly itemized: boolean };
}

export interface CheckAcquisition {
  readonly id: string;
  readonly propertyReferenceId: string;
  readonly status: string;
  /**
   * §58K (VC-X-34): the transfer of economic ownership, `economicTransferDate`; `null` without it. Never the contract
   * date: without it the check is `NOT_COMPUTABLE`, `TRANSFER_DATE_MISSING`.
   */
  readonly transferDate: BusinessDate | null;
  /** §58K: shown in the `TRANSFER_DATE_MISSING` flag, and the first year a check without a window is listed in. */
  readonly contractDate: BusinessDate;
  readonly acquiredShare: { readonly numerator: number; readonly denominator: number };
  readonly purchasePrice: Money;
}

export interface CheckAllocation {
  readonly id: string;
  readonly reviewState: string;
  readonly totalAllocableAmount: Money;
  readonly buildingAmount: Money;
  /** §59J amendment (VC-X-147): the land amount, so the building basis takes a property-only cost by `B / (L + B)`. */
  readonly landAmount?: Money;
}

export const NOT_COMPUTABLE_REASONS = [
  // §58K (VC-X-34): no `economicTransferDate`, so no window and no rule version; first, before NO_APPLICABLE_RULE.
  'TRANSFER_DATE_MISSING',
  'NO_APPLICABLE_RULE',
  'ACQUISITION_NOT_CONFIRMED',
  'NO_ALLOCATION',
  'ALLOCATION_NOT_CONFIRMED',
  'NO_BUILDING',
  // §59D: only while the sum lies between 15 % of the two bounds.
  'ACQUISITION_COST_UNCLASSIFIED',
  // §59F: the sum's bounds (by the performance) lie on both sides of 15 %.
  'PERFORMANCE_IN_WINDOW_UNKNOWN',
  // §59F: not above by the upper bound, but an undated source lies outside the search range (sources not complete).
  'SOURCES_OUTSIDE_SEARCH_RANGE',
  // §58B Amendment of 2026-12-26 (VC-X-138): only an unlinked CAPITALIZED source holds the gap open; after the others.
  'CAPITALIZED_NOT_LINKED',
  // VC-X-138 Part 2 (rule 3): a `COUNTS` source the windows of several Acquisitions hold; after CAPITALIZED_NOT_LINKED.
  'COUNTS_SEVERAL_ACQUISITIONS',
] as const;
export type NotComputableReason = (typeof NOT_COMPUTABLE_REASONS)[number];
export type CheckStatus = 'NOT_COMPUTABLE' | 'ABOVE_THRESHOLD' | 'NOT_ABOVE_THRESHOLD';
export type NotFinalReason =
  /** §58K (VC-X-34): no `economicTransferDate`; nothing but the date clears it. */
  | 'TRANSFER_DATE_MISSING'
  | 'GROSS_AMOUNTS'
  | 'UNCLASSIFIED_SOURCES'
  | 'WINDOW_OPEN'
  | 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED'
  /** §58M (M7): a financial year of the read range without its `CONFIRMED` statement, or not ended. */
  | 'WEG_STATEMENT_MISSING'
  /** §58M (M6; VC-X-56 item 5): above, with a summed cost line not capitalised on this check. */
  | 'HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD'
  /** VC-X-56 (item 6, D3): one of those lines is not itemised, so it is never capitalised. */
  | 'HAUSGELD_LINE_NOT_ITEMIZED'
  /** §59F: above, but whether each undated source is anschaffungsnah depends on its dates. */
  | 'PERFORMANCE_IN_WINDOW_UNKNOWN'
  /** §59F: an undated source outside the search range: the sources are not complete. */
  | 'SOURCES_OUTSIDE_SEARCH_RANGE'
  /** §59D: the outcome holds by the bounds, but `threshold` and `percentOfBasis` wait for the costs' classification. */
  | 'ACQUISITION_COSTS_UNCLASSIFIED'
  /** §58B Amendment of 2026-12-26 (VC-X-138): an Erhaltung source `CAPITALIZED` without the link, for every status. */
  | 'CAPITALIZED_NOT_LINKED'
  /** VC-X-138 Part 2 (rule 3): a `COUNTS` source without the link held by several Acquisitions' checks, for every status. */
  | 'COUNTS_SEVERAL_ACQUISITIONS';

export type CheckEntryFlag =
  | { readonly code: 'VAT_NOT_SEPARATED'; readonly details: { readonly acquisitionId: string } }
  | {
      readonly code: 'ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN';
      readonly details: { readonly acquisitionId: string; readonly final: boolean; readonly rule: RuleRef; readonly paidFromHausgeld?: true };
    }
  | { readonly code: 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE'; readonly details: { readonly acquisitionId: string } }
  | { readonly code: string; readonly details: object };

export interface CheckEntry {
  readonly sourceType: SourceType;
  readonly sourceId: string;
  readonly sourcePosition: number | null;
  readonly date: BusinessDate;
  readonly taxYear: number;
  readonly taxCategory: TaxCategory;
  readonly treatment: Treatment | null;
  readonly reviewState: ReviewState;
  readonly origin: Origin;
  readonly classificationId: string | null;
  readonly grossAmount: Money;
  readonly netAmount: Money | null;
  /** `netAmount`, else the gross amount; signed (an `INFLOW`, a refund, negative). */
  readonly amountUsed: Money;
  /** §59F: as stored, or `null`. */
  readonly performance: Performance | null;
  /** §59F: the part performed in the window, as bounds (equal when exact); `null` for `excluded` and `unclassified`. */
  readonly inWindow: { readonly lower: Money; readonly upper: Money } | null;
  readonly suggestedTreatment: 'CAPITALIZED' | null;
  /**
   * Why an `excluded` source is left out, or `CAPITALIZED_NOT_LINKED` (VC-X-138 Part 2: or `COUNTS_SEVERAL_ACQUISITIONS`)
   * in `unlinkedCapitalized`; `null` in the other lists.
   */
  readonly reason: ExcludedReason | UnlinkedReason | null;
  /** VC-X-138 Part 2: on an `excluded` entry with `ANSCHAFFUNGSNAHE_EXCLUDED` only, the stored reason; absent elsewhere. */
  readonly exclusionReason?: AnschaffungsnaheExclusionReason;
  /**
   * §59F (the owner's decision 239-8, 2026-11-02): on an `unclassified` entry only, whether its date lies beyond the
   * search range (within the outer bound); absent in the other lists.
   */
  readonly beyondSearchRange?: boolean;
  /** §58M: on a cost line's entry only, its statement's period and the account as printed. */
  readonly costLine?: { readonly statementPeriod: Range; readonly account: string };
  readonly flags: readonly CheckEntryFlag[];
}

/**
 * `ANNUALLY_RECURRING` (A2); `PERFORMED_OUTSIDE_WINDOW` (§59F): performed wholly outside, whatever its booking date;
 * `ANSCHAFFUNGSNAHE_EXCLUDED` (VC-X-138 Part 2): a person classed it `EXCLUDED`, with its reason.
 */
export type ExcludedReason = 'ANNUALLY_RECURRING' | 'PERFORMED_OUTSIDE_WINDOW' | 'ANSCHAFFUNGSNAHE_EXCLUDED';
export type UnlinkedReason = 'CAPITALIZED_NOT_LINKED' | 'COUNTS_SEVERAL_ACQUISITIONS';

export type CheckFlag =
  | { readonly code: 'NOT_FINAL'; readonly details: { readonly reasons: readonly NotFinalReason[]; readonly note?: string } }
  /** §58M narrows it to the unjudged lines (`lines`); a rule without `hausgeldMaintenance` names the statements only. */
  | {
      readonly code: 'WEG_HAUSGELD_MAINTENANCE_NOT_COUNTED';
      readonly details: { readonly statementIds: readonly string[]; readonly lines?: readonly UnjudgedLine[] };
    }
  | { readonly code: 'WEG_STATEMENT_MISSING'; readonly details: { readonly missing: readonly MissingStatement[] } }
  | { readonly code: 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH'; readonly details: { readonly lines: readonly HausgeldAboveLine[] } }
  | { readonly code: 'PARTIAL_ACQUISITION'; readonly details: { readonly acquiredShare: string } }
  /** §58K (VC-X-34): open; the same code and details as §59A's component reason. */
  | { readonly code: 'TRANSFER_DATE_MISSING'; readonly details: { readonly contractDate: BusinessDate } }
  /** §58Y Part B (VC-X-99 P4): informative, never in `review`. */
  | { readonly code: 'ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD'; readonly details: PreWarningDetails };

export interface CheckBasis {
  readonly allocationId: string;
  readonly allocationReviewState: string;
  readonly purchasePrice: Money;
  /** The `ACTIVE` costs without the excluded categories. */
  readonly acquisitionCosts: Money;
  readonly totalAllocableAmount: Money;
  readonly buildingAmount: Money;
  /** Without the unclassified costs (the lower bound, §59D). */
  readonly basisAmount: Money;
  /** §59D: with the unclassified costs (the upper bound); equal to `basisAmount` without any. */
  readonly basisAmountWithUnclassified: Money;
  readonly unclassifiedCosts: readonly UnclassifiedCost[];
}

export type Range = { readonly from: BusinessDate; readonly until: BusinessDate };

export interface AnschaffungsnaheCheck {
  readonly acquisitionId: string;
  readonly propertyReferenceId: string;
  readonly acquisitionStatus: string;
  /** §58K: `economicTransferDate`, else `null` (the check then has no window). */
  readonly transferDate: BusinessDate | null;
  /** §58K: the view lists a check without a window in every year from this date's year on; not in the check's DTO. */
  readonly contractDate: BusinessDate;
  readonly window: Range | null;
  /** §59F: where undated sources are summed in the upper bound, and how far undated ones are listed at all. */
  readonly searchRange: Range | null;
  readonly outerBound: Range | null;
  readonly acquiredShare: { readonly numerator: number; readonly denominator: number };
  readonly rule: RuleRef | null;
  readonly status: CheckStatus;
  readonly notComputableReason: NotComputableReason | null;
  readonly basis: CheckBasis | null;
  readonly thresholdPercent: number | null;
  /** basis × percent / 100, exact (up to four places), never rounded; `null` when not computable. */
  readonly threshold: string | null;
  /** §59D: the threshold of `basisAmountWithUnclassified`, exact; `null` when equal to `threshold` or not computable. */
  readonly thresholdWithUnclassified: string | null;
  /** §59F: the lower bound of the sum (the parts certainly performed in the window). */
  readonly sum: Money;
  /** sum × acquiredShare, shown rounded half-up to the cent; the comparison uses the exact fraction. */
  readonly attributableAmount: Money;
  /** attributable / basis × 100, rounded half-even to two places (§87), for display only. */
  readonly percentOfBasis: string | null;
  /** §59F: the upper bound (with the undated sources of the search range); equal to the lower when nothing is open. */
  readonly sumUpper: Money;
  readonly attributableAmountUpper: Money;
  readonly percentOfBasisUpper: string | null;
  readonly sources: readonly CheckEntry[];
  readonly excluded: readonly CheckEntry[];
  readonly unclassified: readonly CheckEntry[];
  /** §59F: summed sources without a performance in the search range (in the upper bound only). */
  readonly undetermined: readonly CheckEntry[];
  /** §59F: undated sources beyond the search range, within the outer bound: listed, never summed. */
  readonly outsideSearchRange: readonly CheckEntry[];
  /** §58B Amendment of 2026-12-26 (VC-X-138): `CAPITALIZED` Erhaltung sources without the link, in the upper bound only. */
  readonly unlinkedCapitalized: readonly CheckEntry[];
  readonly affectedYears: readonly number[] | null;
  readonly final: boolean;
  readonly flags: readonly CheckFlag[];
}
