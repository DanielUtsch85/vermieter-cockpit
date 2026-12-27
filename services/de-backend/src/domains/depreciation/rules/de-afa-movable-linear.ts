import type { BusinessDate, RuleVersion } from '../../../shared/index.js';
import { DE_AFA_BUILDING_LINEAR_V2, type BuildingLinearParameters } from './de-afa-building-linear.js';

/** The parameters of the linear AfA of a movable separate asset (api-design.md §59B, P8-D7; § 7 Abs. 1 EStG). */
export interface MovableLinearParameters {
  /** The useful life is the asset's own fact (`usefulLifeYears`, B8); DE has no table of useful lives. */
  readonly usefulLife: { readonly from: 'ASSET'; readonly minYears: number; readonly maxYears: number; readonly rate: 'RECIPROCAL_OF_YEARS' };
  /** § 7 Abs. 1 S. 4 EStG (B6): the month of `acquiredOn` counts in full. */
  readonly firstYear: { readonly startMonthCounts: boolean; readonly from: 'ACQUIRED_ON'; readonly legalBasis: string };
  /**
   * The items: the same review states and amount as the building's (§59B). A later item is open (`LATER_ITEM_TO_VERIFY`,
   * `verified: false`), except an addition in scope of §59H (`role: ADDITION`): the residual value of the other items plus
   * the addition over the remaining months from January of the addition's year, the last month unchanged.
   */
  readonly basis: {
    readonly itemReviewStates: readonly string[];
    readonly amount: 'GROSS_LINE_AMOUNT';
    readonly laterItems: {
      readonly verified: boolean;
      readonly addition: {
        readonly method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE';
        readonly from: 'START_OF_ADDITION_YEAR';
        readonly legalBasis: string;
      };
    };
  };
  /** The same end as the building rule's (§59A): one end and one rounding for both. */
  readonly end: BuildingLinearParameters['end'];
  readonly rounding: BuildingLinearParameters['rounding'];
  /** B9: the GWG of § 6 Abs. 2 EStG is a hint only; the Sammelposten is not modelled. */
  readonly gwgHint: { readonly netThreshold: string; readonly legalBasis: string; readonly sammelposten: boolean };
  /**
   * §59J (VC-X-114): a buyer's purchase part of the asset from the land/building allocation. Its life is the buyer's own
   * statement of the remaining useful life in months (each month basis / months), never the asset's `usefulLifeYears`;
   * it starts in the month of the buyer's `economicTransferDate`.
   */
  readonly purchasePart: {
    readonly usefulLife: { readonly from: 'PURCHASE_PART_STATEMENT'; readonly unit: 'MONTHS' };
    readonly start: 'BUYER_ECONOMIC_TRANSFER_MONTH';
    /**
     * §59J amendment (VC-X-147, G4): only shared costs go by the price quota onto the part; a property-only cost stays on
     * land and building (rule 1 and 2).
     */
    readonly costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED';
    /** §59J amendment (VC-X-147, G4): `PURCHASE_PART_TO_VERIFY` ends per Acquisition by the user's confirmation (rule 4). */
    readonly toVerify: 'CONFIRMED_PER_ACQUISITION';
  };
}

export const AFA_MOVABLE_LINEAR = 'DE_AFA_MOVABLE_LINEAR';

/**
 * Version 1 (§59B, VC-8-03): from 2023-01-01, aligned with `DE_AFA_BUILDING_LINEAR@2`. A separate asset acquired
 * before 2023 is not computed (`NO_APPLICABLE_RULE`, decided 2026-10-31) until a verified earlier version exists.
 * Frozen with VC-8-04, as the building rule.
 */
export const DE_AFA_MOVABLE_LINEAR_V1: RuleVersion<MovableLinearParameters> = {
  ruleCode: AFA_MOVABLE_LINEAR,
  version: 1,
  title: 'Lineare AfA beweglicher Wirtschaftsgüter (§ 7 Abs. 1 EStG)',
  legalBasis: '§ 7 Abs. 1 EStG (S. 4: the first year)',
  effectiveFrom: '2023-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    usefulLife: { from: 'ASSET', minYears: 1, maxYears: 99, rate: 'RECIPROCAL_OF_YEARS' },
    firstYear: { startMonthCounts: true, from: 'ACQUIRED_ON', legalBasis: '§ 7 Abs. 1 S. 4 EStG' },
    basis: {
      itemReviewStates: ['USER_CONFIRMED', 'ADVISOR_CONFIRMED'],
      amount: 'GROSS_LINE_AMOUNT',
      laterItems: {
        verified: false,
        // §59H (VC-X-101; Entscheidung des Projektinhabers, 2026-12-18 on S-C1 and S-C2 of the research of 2026-12-18).
        addition: {
          method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE',
          from: 'START_OF_ADDITION_YEAR',
          legalBasis: 'R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026',
        },
      },
    },
    end: DE_AFA_BUILDING_LINEAR_V2.parameters.end,
    rounding: DE_AFA_BUILDING_LINEAR_V2.parameters.rounding,
    gwgHint: { netThreshold: '800.00', legalBasis: '§ 9 Abs. 1 S. 3 Nr. 7 S. 2 i. V. m. § 6 Abs. 2 S. 1–3 EStG', sammelposten: false },
    // §59J (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22, questions 2 and 7): in place before the freeze point.
    // §59J amendment (VC-X-147, G4; Entscheidung des Projektinhabers, 2026-12-27, Abend, question 4): costs and toVerify
    // in place before the freeze point.
    purchasePart: {
      usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' },
      start: 'BUYER_ECONOMIC_TRANSFER_MONTH',
      costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED',
      toVerify: 'CONFIRMED_PER_ACQUISITION',
    },
  },
  source:
    'docs/germany/depreciation.md §5, §6 v0.2 (verified 29.10.2026); verification-checklist B6, B8, B9; phase-8-plan P8-D7; api-design §59B; Prüfbericht 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: Fragen 4, 10' +
    '; in place 2026-12-19: basis.laterItems.addition (api-design §59H, VC-X-101), Steuerrecherche 2026-12-18, S-C1 und S-C2, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18' +
    '; in place 2026-12-22: purchasePart (api-design §59J, VC-X-114), Steuerrecherche 2026-12-22, S-F1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-22; Entscheidung des Projektinhabers, 2026-12-22' +
    '; in place 2026-12-27: purchasePart.costs and purchasePart.toVerify (api-design §59J Amendment of 2026-12-27, VC-X-147), Steuerrecherche 2026-12-27, S-G4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27',
};
