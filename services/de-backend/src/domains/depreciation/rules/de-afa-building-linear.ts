import type { BusinessDate, RuleVersion } from '../../../shared/index.js';
import type { CostClassificationParameters } from '../../acquisition/index.js';
import type { MethodStatusParameters } from '../purchase-method.js';

export const BUILDING_BANDS = ['A', 'B', 'C'] as const;
export type BuildingBand = (typeof BUILDING_BANDS)[number];

/** One rate band of § 7 Abs. 4 S. 1 Nr. 2 EStG, by the building's completion year (both ends inclusive, `null` open). */
export interface BuildingRateBand {
  readonly band: BuildingBand;
  readonly completedFromYear: number | null;
  readonly completedToYear: number | null;
  /** A §87 decimal string, computed exactly ("3", "2", "2.5"). */
  readonly ratePercent: string;
  readonly legalBasis: string;
  /** § 7 Abs. 4 S. 2 EStG: a useful life is shorter only below this many years, which the statute names per band. */
  readonly shorterUsefulLife: { readonly shorterThanYears: number; readonly legalBasis: string };
}

/**
 * §59F (VC-X-110): a building item whose work spans a year end. `YEAR_END_PROGRESS`: one part per year of origin from
 * the evidenced cumulative state on each 31 December (`pointDay`), an estimated point not evidence, the parts rounded
 * cumulatively half-up per owner part; without the state at a year end not computable.
 */
export interface SpansYearEndParameters {
  readonly method: 'YEAR_END_PROGRESS';
  readonly pointDay: '12-31';
  readonly estimatedPoints: 'NOT_EVIDENCED';
  readonly rounding: 'CUMULATIVE_HALF_UP_PER_OWNER_PART';
  readonly missing: 'NOT_COMPUTABLE';
  readonly legalBasis: string;
  readonly source: string;
}

/** The parameters of the linear building AfA (api-design.md §59, P8-D4; §59A, P8-D2, P8-D5, P8-D8, P8-D9). */
export interface BuildingLinearParameters {
  readonly bands: readonly BuildingRateBand[];
  /** The claimed rate is `1/usefulLifeYears`, and only below the band's `shorterThanYears`; from when: §59G. */
  readonly shorterUsefulLife: ShorterUsefulLifeParameters;
  /**
   * Whether the version may give a figure without the open flag `HISTORICAL_RULE_TO_VERIFY` (§59A, decided 2026-10-31),
   * split by what a confirmation covers: `rates` the bands (their `ratePercent` by the completion year), and
   * `shorterUsefulLifeThresholds` the years of S. 2 (`shorterThanYears`). A year is flagged while `rates` is false, and
   * a year computed with a shorter useful life also while `shorterUsefulLifeThresholds` is false. Neither covers the
   * methods DE does not recognise (§ 7 Abs. 5, 5a, § 7b, §§ 7h/7i): those are judged by `methodStatus` (§59C).
   * The answers are taken in the same version until the first productive enablement (§60, open question 11).
   */
  readonly verified: { readonly rates: boolean; readonly shorterUsefulLifeThresholds: boolean };
  /** The building's acquisition cost (§58B, P8-D2): the same excluded categories as `DE_ANSCHAFFUNGSNAHE@1`. */
  readonly basis: {
    readonly excludedCostCategories: readonly string[];
    readonly allocationReviewStates: readonly string[];
    readonly rounding: 'HALF_UP_CENT';
    /** §59B (P8-D2): the classification states that feed a capitalised item's component; any other is not computed. */
    readonly capitalizedItemReviewStates: readonly string[];
    /**
     * §59B: the item's signed gross `lineAmount` of §58C, never its `netAmount`: non-deductible input VAT belongs to the
     * cost (§ 9b Abs. 1 EStG), within the scope without a VAT option (P8-D13). Prüfbericht 01.11.2026, Frage 10;
     * mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01.
     */
    readonly capitalizedItemAmount: 'GROSS_LINE_AMOUNT';
    /**
     * §59D (VC-X-42): a `NOTARY`, `LAND_REGISTRY` or `OTHER` cost enters only by a confirmed classification, and only its
     * `OWNERSHIP_TRANSFER` parts; equal to `DE_ANSCHAFFUNGSNAHE@1`'s `costClassification` (a registry test).
     * Prüfbericht 01.11.2026, Fragen 10 und 24; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01.
     */
    readonly costClassification: CostClassificationParameters;
  };
  /** § 7 Abs. 1 S. 4 EStG (B6, P8-D5): less 1/12 per full month before the start month, so the start month counts. */
  readonly firstYear: { readonly startMonthCounts: boolean; readonly legalBasis: string };
  /** The end (depreciation.md §7, P8-D9): the remainder in the last month; the year of disposal pro rata by months. */
  readonly end: {
    readonly exhaustion: 'REMAINDER_IN_LAST_MONTH';
    readonly disposal: {
      readonly method: 'PRO_RATA_MONTHS';
      /** The buyer's transfer of economic ownership; without it the year is not computable (`DISPOSAL_DATE_MISSING`). */
      readonly cutOff: 'BUYER_ECONOMIC_TRANSFER_DATE';
      readonly endMonthCounts: boolean;
      readonly verified: boolean;
      readonly legalBasis: string;
    };
  };
  readonly rounding: { readonly unit: 'CENT'; readonly mode: 'HALF_UP'; readonly method: 'CUMULATIVE_PER_OWNER_PART' };
  /**
   * §28.1A, §59A: a share an owner reduces while holding several purchase components falls pro rata across all of them
   * (`PRO_RATA_ALL_COMPONENTS`, never the earliest or latest first). Open (`SHARE_REDUCTION_SPLIT_TO_VERIFY`) while
   * `verified` is false.
   */
  readonly shareReduction: { readonly method: 'PRO_RATA_ALL_COMPONENTS'; readonly verified: boolean; readonly legalBasis: string };
  /**
   * A new building bought in its completion year from this completion year on: § 7b (from 2018) or § 7 Abs. 5a EStG
   * (from 2023) may have been claimed (B4). Since §59C (VC-X-37) only the detail `newBuildingInCompletionYear` of
   * `DEPRECIATION_METHOD_NOT_CONFIRMED`; the withdrawn `DEPRECIATION_METHOD_UNKNOWN` is no longer raised.
   */
  readonly methodUnknownFromCompletionYear: number;
  /**
   * §59C (VC-X-37): a purchase is computed only under a method entry in `confirmedReviewStates` whose facts match
   * `standard` (`STANDARD`); any other is `NOT_SUPPORTED` and never computed. Prüfbericht 01.11.2026, Frage 2.
   */
  readonly methodStatus: MethodStatusParameters;
  /**
   * §59B (P8-D6, B11): from when a later capitalised cost counts. `START_OF_YEAR` (R 7.4 Abs. 9 S. 3 EStR, decided
   * provisionally 2026-10-31, confirmed by Prüfbericht 2026-11-01, Frage 5) or `MONTH_OF_DATE`. `SUBSEQUENT_COST_START_TO_VERIFY`
   * is withdrawn with §59F (VC-X-38).
   */
  readonly subsequentCostStart: {
    readonly method: SubsequentCostStartMethod;
    /**
     * §59F (VC-X-38): the start date is the completion of the work (`performance.until`), never the booking date; an
     * item without it is not computed (`PERFORMANCE_DATE_MISSING`). Interest (`exemptTaxCategories`) keeps its
     * booking date. VC-X-110: work across a year end per `spansYearEnd`.
     */
    readonly date: 'PERFORMANCE_UNTIL';
    readonly performanceRequired: boolean;
    readonly spansYearEnd: SpansYearEndParameters;
    readonly exemptTaxCategories: readonly string[];
    /** The confirmed rule (start of the year in which the costs arise; Prüfbericht Frage 5). */
    readonly verified: boolean;
    readonly legalBasis: string;
    /** Never before the owner's own start: confirmed by E2 of the tax research of 2026-12-18 (VC-X-110). */
    readonly notBeforeOwnerStart: { readonly value: boolean; readonly verified: boolean; readonly source: string; readonly legalBasis: string };
  };
  /**
   * §59B (B11): a later cost runs at the owner's purchase rate. §59G (VC-X-41): in a pool whose governing purchase has
   * an applying shorter useful life, a later cost spreads what is left of it to the purchase's last month
   * (`REMAINING_USEFUL_LIFE`, Part 2; `NOT_COMPUTABLE` is Part 1's `SUBSEQUENT_COST_SHORTER_LIFE_NOT_SUPPORTED`); a part
   * begun before the switch runs at the band's rate until it, then its rest with the purchase to the last month
   * (`partsBeforeSwitch`, open question 8, Entscheidung des Projektinhabers, 2026-11-02); one that starts after the
   * evidenced useful life has ended needs a new evidence (`REMAINING_USEFUL_LIFE_ENDED`).
   */
  readonly subsequentCostRate: {
    readonly rate: 'OWNER_PURCHASE_RATE';
    readonly shorterLife: 'REMAINING_USEFUL_LIFE' | 'NOT_COMPUTABLE';
    readonly partsBeforeSwitch: 'RESIDUAL_TO_LAST_MONTH';
    readonly afterRemainingLife: 'NOT_COMPUTABLE';
    readonly legalBasis: string;
  };
  /**
   * §59B (R 7.4 Abs. 9 S. 1–2 EStR, decided provisionally 2026-10-31): one pooled basis per ownership tenure
   * (`POOLED_BASIS`) or each item part its own series (`PER_ITEM_SERIES`); both are computed, and the years in which
   * they differ are open (`SUBSEQUENT_COST_END_TO_VERIFY`). The remaining useful life of S. 2 is not computed.
   */
  readonly subsequentCostEnd: {
    readonly method: SubsequentCostEndMethod;
    readonly remainingUsefulLife: { readonly allowed: boolean; readonly computed: boolean };
    readonly verified: boolean;
    readonly legalBasis: string;
  };
}

/**
 * §59G (VC-X-41; Prüfbericht 2026-11-01, Frage 8; the owner's decisions of 2026-11-02): from when a confirmed shorter
 * useful life applies. The date judged is the entry's Stichtag (`evidence.valuationDate`), stored apart from the
 * document's date; without it (an entry from before 0056) the component is not computed. A Stichtag in the first year,
 * or between the contract year and the first year, applies from the start; one before the contract year is not the
 * buyer's (not computed); a later one (after the first year) is computed at the band's rate before its year and, from
 * the switch month, spreads the carried-forward residual value over the remaining useful life (Part 2), once released
 * (`lateEvidenceRelease`) and the declared AfA matches the computed one (`declaredAfaDiffers`).
 */
export interface ShorterUsefulLifeParameters {
  readonly legalBasis: string;
  readonly rate: 'RECIPROCAL_OF_YEARS';
  /** `evidence.date` is the document's date, never read as the Stichtag. */
  readonly evidenceDate: 'DOCUMENT_DATE';
  /** `evidence.valuationDate` (the Stichtag) is required on every entry written; an entry without it is not computed. */
  readonly valuationDate: { readonly required: boolean; readonly missing: 'NOT_COMPUTABLE' };
  readonly fromStart: 'STICHTAG_NOT_AFTER_FIRST_YEAR';
  readonly evidenceBeforeContractYear: 'NOT_COMPUTABLE';
  /**
   * A Stichtag after the first year: Part 2 spreads the residual value over the remaining useful life
   * (`RESIDUAL_OVER_REMAINING_LIFE`); `NOT_COMPUTABLE` is Part 1's guard (the years from the Stichtag's year not computed).
   */
  readonly fromEvidenceYear: 'RESIDUAL_OVER_REMAINING_LIFE' | 'NOT_COMPUTABLE';
  /**
   * The residual value spread from the switch: the owner's basis less the AfA so far rounded as shown (§59G open question 3,
   * decided 2026-11-02: „nachvollziehbar fortgeschriebener Restwert“, no retroactive change by a new rounding).
   */
  readonly residualValue: 'CARRIED_FORWARD_ROUNDED';
  /**
   * §59I "Amendment: the yearly amount of the residual spread" (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28,
   * Punkt 3 and #683): from `S` each owner part shows the fixed yearly amount `round(R_i × 12 ÷ N)` (a switch year with
   * `k` months `round(R_i × k ÷ N)`, a reduced share by its weighted months), the remainder in the last held year; the
   * same for a later cost spread to the same `L` (`subsequentCostRate.shorterLife`, #683 question 5). The only value:
   * the cumulative rounding before VC-X-150 is removed from the type (#683 question 4: „Vor dem Einfrieren soll der
   * Regeltyp nur Werte tragen, die produktiv gelten.“). The band years keep their cumulative rounding (`rounding`).
   * VC-X-162 (Entscheidung des Projektinhabers, 2026-12-29, A2): when the half-up amounts would leave the last year a
   * negative remainder, every other year is rounded down to the cent instead, so the remainder is never negative.
   */
  readonly spreadAmounts: 'FIXED_YEARLY_REMAINDER_IN_LAST_YEAR';
  /**
   * The base month of a late evidence: the Stichtag's month (`FROM_VALUATION_MONTH`; §59I rule 3, Entscheidung des
   * Projektinhabers, 2026-12-15: „keine Januar-Regel“); `FROM_JANUARY` (January of the Stichtag's year, the decision of
   * 2026-11-02 that §59I replaces) stays implemented for the test registry of §59G.
   */
  readonly evidenceYearCounts: 'FROM_JANUARY' | 'FROM_VALUATION_MONTH';
  /**
   * §59I (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15): the switch never lies before January of the entry's
   * first open year (`FIRST_OPEN_YEAR`: `S = max(B, January of O)`, `B` the base month); `NONE` switches at `B` (the
   * figures of `FROM_VALUATION_MONTH` before §59I, kept for a test registry).
   */
  readonly switchNotBefore: 'FIRST_OPEN_YEAR' | 'NONE';
  /** §59I rule 4: the last month `L = B + 12·n − 1`, counted from the base month, never from a held-back switch. */
  readonly lastMonthFrom: 'STICHTAG';
  /**
   * §59I rule 2 (open question 3): an entry whose document is dated after the component's first year needs the release of
   * a late evidence even when its Stichtag lies in the first year (`FIRST_YEAR_BY_DOCUMENT_DATE`); `NONE` keeps it
   * `FROM_START` whatever the document's date (before §59I).
   */
  readonly lateDocument: 'FIRST_YEAR_BY_DOCUMENT_DATE' | 'NONE';
  /**
   * The threshold for a late evidence (§59G open question 4; Entscheidung des Projektinhabers, 2026-11-02): the useful life
   * from the component's first year, `(YE − Y1) + n`, below the band's `shorterThanYears` (§ 7 Abs. 4 S. 2 EStG).
   */
  readonly thresholdYears: 'FROM_FIRST_YEAR';
  /**
   * What a late evidence needs to be released (the owner's decision of 2026-11-02, §59G open question 10). `evidence`
   * names what counts as the evidence: the entry's own `evidence.documentReference` only, never the asset's
   * `sourceReferences` (Entscheidung des Projektinhabers, 2026-11-02, 238-3); `NOT_REQUIRED` asks for none.
   * `declaredAfa` (Entscheidung des Projektinhabers, 2026-11-02, open question 11): each owner's cumulative AfA declared
   * per the tax assessments through `year(S) − 1` (§59I rule 6), with its evidence reference (`PER_OWNER_THROUGH_YEAR_BEFORE`).
   */
  readonly lateEvidenceRelease: {
    readonly reviewState: string;
    readonly evidence: 'ENTRY_DOCUMENT_REFERENCE' | 'NOT_REQUIRED';
    readonly releaseNote: boolean;
    readonly declaredAfa: 'PER_OWNER_THROUGH_YEAR_BEFORE' | 'NOT_REQUIRED';
    /**
     * §59I (Entscheidung des Projektinhabers, 2026-12-15, open question 1 with the addition): the entry's first open year
     * (`firstOpenYear`) is mandatory in the release; DE does not check it.
     */
    readonly firstOpenYear: boolean;
    /**
     * §59I "Amendment: the release confirms the three values" (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20,
     * open question 3): the release confirms the switch month, each owner's residual value and the last month as DE
     * computes them (`SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH`): they are sent back, compared and stored, and a later
     * difference ends the release. `NOT_REQUIRED` keeps the release of §59I (a test registry).
     * §59I "Amendment: the release also confirms the forecast for the switch year" (VC-X-154; Entscheidung des
     * Projektinhabers, 2026-12-29, #687 questions 1–5): the release also confirms the forecast for the switch year
     * (`…_SWITCH_YEAR_FORECAST`, `confirmedRelease.switchYearForecast`, stored with the release). The former value
     * `SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH` left the type (question 4: only values that apply productively).
     */
    readonly confirmedValues: 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST' | 'NOT_REQUIRED';
  };
  /** A declared AfA other than the computed one: the owner's years from the Stichtag's year not computed (`DECLARED_AFA_DIFFERS`). */
  readonly declaredAfaDiffers: 'NOT_COMPUTABLE';
  /**
   * §59K (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B1–B5): an entry **from the start** (its Stichtag and
   * its document in or before the component's first year) needs the first open year too (`LATE_EVIDENCE_RELEASE`). With
   * the first year open (`O ≤ Y1`) it stays `FROM_START`, today's series; with earlier years closed (`O > Y1`) it needs
   * the release of a late evidence, its declared AfA per owner through `O − 1` included, which must equal, to the cent,
   * either the `1/n` series from the start or the band-rate series (both permissible, B3); the closed years show the
   * series it matched, and from January of `O` the residual `b_i − declaredAfa_i` is spread to `L = F + 12·n − 1`.
   * `NONE` keeps an entry from the start `FROM_START` whatever its first open year (before §59K, a test registry).
   */
  readonly fromStartClosedYears: 'LATE_EVIDENCE_RELEASE' | 'NONE';
  readonly source: string;
}

export const SUBSEQUENT_COST_START_METHODS = ['START_OF_YEAR', 'MONTH_OF_DATE'] as const;
export type SubsequentCostStartMethod = (typeof SUBSEQUENT_COST_START_METHODS)[number];
export const SUBSEQUENT_COST_END_METHODS = ['POOLED_BASIS', 'PER_ITEM_SERIES'] as const;
export type SubsequentCostEndMethod = (typeof SUBSEQUENT_COST_END_METHODS)[number];

export const AFA_BUILDING_LINEAR = 'DE_AFA_BUILDING_LINEAR';

const SHORTER = '§ 7 Abs. 4 S. 2 EStG';
const TITLE = 'Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG)';
const LEGAL_BASIS = '§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG';

/**
 * The tax review of 01.11.2026 (docs/germany/pruefbericht-2026-11-01.md), taken into these versions in place before
 * the first productive enablement (api-design §60, open question 11; the pinned hashes of `frozen-rules.test.ts`).
 */
const CONFIRMED = 'Prüfbericht 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01';

/** The parameters both versions share (§59A); only the bands and `verified` differ. */
/** §59G (VC-X-41): Prüfbericht Frage 8 and the owner's decisions of 2026-11-02 (Part 1 and Part 2). */
/**
 * The change note of 2026-12-29 at the end of `shorterUsefulLife.source` (VC-X-162; api `depreciation.md` §59I,
 * "Amendment VC-X-162: the fixed yearly amount rounded down when the remainder would be negative"): the meaning of
 * `spreadAmounts` FIXED_YEARLY_REMAINDER_IN_LAST_YEAR changes for a tiny value over many months (the value's name stays).
 */
const SPREAD_FLOOR_NOTE =
  '; in place 2026-12-29: FIXED_YEARLY_REMAINDER_IN_LAST_YEAR rundet den Jahresbetrag ab (floor auf den Cent), wenn der Rest im letzten Jahr sonst negativ würde (Entscheidung des Projektinhabers vom 2026-12-29, A2; api-design §59I Nachtrag VC-X-162)';

/**
 * The decision of 2026-12-29 at the end of `shorterUsefulLife.source` (VC-X-160; api `depreciation.md` §59K): the new
 * parameter `fromStartClosedYears`, taken into @1 and @2 in place before the first enablement.
 */
const FROM_START_CLOSED_YEARS_NOTE =
  '; Entscheidung des Projektinhabers vom 2026-12-29 (api-design §59K, VC-X-160: ein Eintrag mit Nachweis von Anfang an nennt das erste offene Jahr; sind frühere Jahre abgeschlossen, Freigabe wie beim späten Nachweis mit der erklärten AfA je Eigentümer, die auf den Cent der 1/n-Reihe ab Beginn oder der Bandsatz-Reihe entspricht, sonst DECLARED_AFA_DIFFERS; ab dem ersten offenen Jahr Basis minus erklärte AfA mit dem festen Jahresbetrag)';

const SHORTER_LIFE_SOURCE =
  'Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidungen des Projektinhabers vom 2026-11-02 (api-design §59G Teil 1 und Teil 2: Fragen 2, 3, 4, 5, 8, 11); Entscheidung des Projektinhabers vom 2026-12-15 (api-design §59I: Umstellung zum Stichtag, frühestens im ersten offenen Jahr); Entscheidung des Projektinhabers vom 2026-12-20 (api-design §59I Nachtrag: die Freigabe bestätigt Umstellungsmonat, Restwert je Eigentümer und letzten Monat; Steuerrecherche 2026-12-18, S-A1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers vom 2026-12-28 (api-design §59I Nachtrag VC-X-150: fester Jahresbetrag ab dem Umstellungsmonat, Rest im letzten Jahr, auch für nachträgliche Kosten über die Restnutzungsdauer; Steuerrecherche 2026-12-28, H1a und H2a, mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28); Entscheidung des Projektinhabers vom 2026-12-29 (api-design §59I Nachtrag VC-X-154: die Freigabe bestätigt zusätzlich die Prognose für das Wechseljahr; Steuerrecherche 2026-12-28, H1a, mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28)' +
  SPREAD_FLOOR_NOTE +
  FROM_START_CLOSED_YEARS_NOTE;

const COMMON = {
  // §59G Parts 1 and 2 (VC-X-41), taken into both versions in place before the first productive enablement (§60 open
  // question 11; Entscheidung des Projektinhabers, 2026-11-02: Part 2 lands before the first enablement).
  shorterUsefulLife: {
    legalBasis: SHORTER,
    rate: 'RECIPROCAL_OF_YEARS',
    evidenceDate: 'DOCUMENT_DATE',
    valuationDate: { required: true, missing: 'NOT_COMPUTABLE' },
    fromStart: 'STICHTAG_NOT_AFTER_FIRST_YEAR',
    evidenceBeforeContractYear: 'NOT_COMPUTABLE',
    fromEvidenceYear: 'RESIDUAL_OVER_REMAINING_LIFE',
    residualValue: 'CARRIED_FORWARD_ROUNDED',
    // §59I amendment (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28, #683): in place before the first enablement;
    // its meaning amended by VC-X-162 (Entscheidung des Projektinhabers, 2026-12-29, A2: rounded down when the remainder
    // would be negative), the change note at the end of `source`.
    spreadAmounts: 'FIXED_YEARLY_REMAINDER_IN_LAST_YEAR',
    evidenceYearCounts: 'FROM_VALUATION_MONTH',
    switchNotBefore: 'FIRST_OPEN_YEAR',
    lastMonthFrom: 'STICHTAG',
    lateDocument: 'FIRST_YEAR_BY_DOCUMENT_DATE',
    thresholdYears: 'FROM_FIRST_YEAR',
    lateEvidenceRelease: {
      reviewState: 'ADVISOR_CONFIRMED',
      evidence: 'ENTRY_DOCUMENT_REFERENCE',
      releaseNote: true,
      declaredAfa: 'PER_OWNER_THROUGH_YEAR_BEFORE',
      firstOpenYear: true,
      // §59I amendment (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20): in place before the first enablement.
      // §59I amendment (VC-X-154; Entscheidung des Projektinhabers, 2026-12-29, #687): the fourth statement, in place.
      confirmedValues: 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST',
    },
    declaredAfaDiffers: 'NOT_COMPUTABLE',
    // §59K (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B5): in place before the first enablement.
    fromStartClosedYears: 'LATE_EVIDENCE_RELEASE',
    source: SHORTER_LIFE_SOURCE,
  },
  basis: {
    excludedCostCategories: ['FINANCING_RELATED'],
    allocationReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
    rounding: 'HALF_UP_CENT',
    capitalizedItemReviewStates: ['USER_CONFIRMED', 'ADVISOR_CONFIRMED'],
    capitalizedItemAmount: 'GROSS_LINE_AMOUNT',
    // §59D (VC-X-42), taken into both versions in place before the first productive enablement (§60 open question 11).
    costClassification: {
      requiredFor: ['NOTARY', 'LAND_REGISTRY', 'OTHER'],
      basisPurposes: ['OWNERSHIP_TRANSFER'],
      confirmedReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
      legalBasis: '§ 255 Abs. 1 HGB i. V. m. § 9b Abs. 1 EStG; Finanzierungskosten keine Anschaffungskosten',
      source: 'Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    },
  },
  firstYear: { startMonthCounts: true, legalBasis: '§ 7 Abs. 1 S. 4 EStG' },
  end: {
    exhaustion: 'REMAINDER_IN_LAST_MONTH',
    disposal: {
      method: 'PRO_RATA_MONTHS',
      cutOff: 'BUYER_ECONOMIC_TRANSFER_DATE',
      endMonthCounts: true,
      verified: true,
      legalBasis: `R 7.4 Abs. 8 EStR; ${CONFIRMED}: Frage 4, the month of disposal counts in full for the seller`,
    },
  },
  rounding: { unit: 'CENT', mode: 'HALF_UP', method: 'CUMULATIVE_PER_OWNER_PART' },
  shareReduction: {
    method: 'PRO_RATA_ALL_COMPONENTS',
    verified: true,
    legalBasis: `${CONFIRMED}: Frage 11, a partial sale takes the share of each purchase pro rata, never FIFO or LIFO`,
  },
  methodUnknownFromCompletionYear: 2018,
  // §59C (VC-X-37), taken into both versions in place before the first productive enablement (§60 open question 11).
  methodStatus: {
    required: true,
    standard: {
      consideration: ['PAID'],
      methods: ['LINEAR_7_4'],
      specialDepreciation: [],
      subsidiesReceived: false,
      newBuildingByConversion: false,
      otherSpecialCase: false,
    },
    confirmedReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
    legalBasis: '§ 7 Abs. 4 EStG; abgegrenzt: § 7 Abs. 5, 5a, § 7b, §§ 7h, 7i EStG, § 11d EStDV',
    source: 'Prüfbericht 2026-11-01, Frage 2 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
  },
  // §59B (VC-8-03), added to both versions additively: neither is frozen before VC-8-04.
  // §59F (VC-X-38), in place before the first productive enablement (§60 open question 11): the year follows the
  // performance (Prüfbericht 2026-11-01, Frage 5); the confirmed rule documented apart from the open reading.
  subsequentCostStart: {
    method: 'START_OF_YEAR',
    date: 'PERFORMANCE_UNTIL',
    performanceRequired: true,
    // §59F (VC-X-110), in place before the first productive enablement (§60 open question 11): work across a year end
    // per year of origin from the evidenced state at 31 December (E1), never before the owner's start (E2).
    spansYearEnd: {
      method: 'YEAR_END_PROGRESS',
      pointDay: '12-31',
      estimatedPoints: 'NOT_EVIDENCED',
      rounding: 'CUMULATIVE_HALF_UP_PER_OWNER_PART',
      missing: 'NOT_COMPUTABLE',
      legalBasis: 'R 7.4 Abs. 9 Satz 1 und 3 EStR; § 255 Abs. 2 HGB',
      source:
        'Steuerrecherche 2026-12-18, E1 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18',
    },
    exemptTaxCategories: ['LOAN_INTEREST', 'FINANCING_COSTS'],
    verified: true,
    legalBasis: 'R 7.4 Abs. 9 S. 3 EStR; Prüfbericht 2026-11-01, Frage 5 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    notBeforeOwnerStart: {
      value: true,
      verified: true,
      source:
        'Steuerrecherche 2026-12-18, E2 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18',
      legalBasis: '§ 7 Abs. 1 Satz 4, Abs. 4 EStG; R 7.4 Abs. 1–2, Abs. 9 Satz 3 EStR; § 11c Abs. 1 EStDV',
    },
  },
  // §59G (VC-X-41): `shorterLifeVerified` withdrawn with SUBSEQUENT_COST_SHORTER_LIFE_TO_VERIFY (Part 1); the remaining
  // useful life for later costs (Part 2, Prüfbericht Frage 9; Entscheidung des Projektinhabers, 2026-11-02, Frage 8).
  subsequentCostRate: {
    rate: 'OWNER_PURCHASE_RATE',
    shorterLife: 'REMAINING_USEFUL_LIFE',
    partsBeforeSwitch: 'RESIDUAL_TO_LAST_MONTH',
    afterRemainingLife: 'NOT_COMPUTABLE',
    legalBasis:
      'R 7.4 Abs. 9 S. 2 EStR; Prüfbericht 2026-11-01, Frage 9 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidung des Projektinhabers vom 2026-11-02',
  },
  subsequentCostEnd: {
    method: 'POOLED_BASIS',
    remainingUsefulLife: { allowed: true, computed: false },
    verified: false,
    legalBasis: 'R 7.4 Abs. 9 S. 1–2 EStR (review on #179; VERIFY)',
  },
} as const;

const SOURCE_SCHEDULE =
  'depreciation.md §5, §7 v0.2; verification-checklist B5, B6; phase-8-plan P8-D2, P8-D5, P8-D8, P8-D9; api-design §59A; depreciation.md §6 v0.2; verification-checklist B11; phase-8-plan P8-D6';

/**
 * The change note of 2026-12-28 at the end of `@1`'s `source` (VC-X-151; api-design §59A "Amendment of 2026-12-28: `@1`'s
 * shorter useful life confirmed by the advisor"): the ground of `verified.shorterUsefulLifeThresholds` for 2006–2022. No
 * parameter changes.
 */
const H5_NOTE =
  '; in place 2026-12-28: verified.shorterUsefulLifeThresholds bestätigt für 2006–2022 (< 50 / < 40 Jahre, Rechenweg; Steuerrecherche 2026-12-28, H5, mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28; Entscheidung des Projektinhabers, 2026-12-28, Punkt 9)';

/**
 * Version 1 (§59A "The rule versions", decided 2026-10-31): the years 2006–2022, with the lettering of § 7 Abs. 4 S. 1
 * Nr. 2 EStG before the JStG 2022 (Buchst. a 2 % after 31.12.1924, Buchst. b 2.5 % before 1.1.1925) and the thresholds
 * of S. 2 then (50 / 40 years). The text was read in the official consolidated text (Stand 2.7.2012 and 13.2.2022) and
 * BT-Drs. 20/3879, 20/8628 on 31.10.2026 (depreciation.md §3). The rates by the completion year are confirmed
 * (Prüfbericht 01.11.2026, Frage 1; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01):
 * `verified.rates` is true. Frage 8 confirms the thresholds < 33 / < 50 / < 40 in today's lettering. The owner decided on
 * 2026-11-01 that Frage 8 covers @1, since @1 has only the two bands of 50 and 40 years: `verified.shorterUsefulLifeThresholds`
 * is true, and a year computed with a shorter useful life no longer carries `HISTORICAL_RULE_TO_VERIFY`. The tax research
 * of 2026-12-28, H5, confirms it for exactly these years (VC-X-151; mündlich bestätigt durch den Steuerberater zur
 * Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28): (a) the thresholds < 50 / < 40 years
 * held in 2006–2022, < 33 only from 2023; (b) the evidence as today; (c) the way of computing (180,000 € over 30 years from
 * 04/2015: 2015 with 9/12 = 4,500 €, from 2016 6,000 € a year). Entscheidung des Projektinhabers, 2026-12-28, Punkt 9; the
 * change note at the end of `source` records it. Taken in within this version before the first enablement (§60 open
 * question 11), with the pinned hash updated explicitly.
 */
export const DE_AFA_BUILDING_LINEAR_V1: RuleVersion<BuildingLinearParameters> = {
  ruleCode: AFA_BUILDING_LINEAR,
  version: 1,
  title: TITLE,
  legalBasis: LEGAL_BASIS,
  effectiveFrom: '2006-01-01' as BusinessDate,
  effectiveTo: '2023-01-01' as BusinessDate,
  parameters: {
    ...COMMON,
    bands: [
      {
        band: 'A',
        completedFromYear: 1925,
        completedToYear: null,
        ratePercent: '2',
        legalBasis: '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. a EStG a. F.',
        shorterUsefulLife: { shorterThanYears: 50, legalBasis: SHORTER },
      },
      {
        band: 'B',
        completedFromYear: null,
        completedToYear: 1924,
        ratePercent: '2.5',
        legalBasis: '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG a. F.',
        shorterUsefulLife: { shorterThanYears: 40, legalBasis: SHORTER },
      },
    ],
    verified: { rates: true, shorterUsefulLifeThresholds: true },
  },
  source: `api-design §59A (decided 2026-10-31); EStG i. d. F. vor dem JStG 2022 (BGBl. I S. 2294); BT-Drs. 20/3879 S. 88; ${SOURCE_SCHEDULE}; ${CONFIRMED}: Fragen 1, 2, 4, 10, 11, 24${H5_NOTE}`,
};

/**
 * Version 2 (§59; version 1 until VC-8-02 renumbered it, §59A): the rate of a building in private assets by its
 * completion year (3 % / 2 % / 2.5 %, B1–B3), and the thresholds of a shorter actual useful life (33 / 50 / 40 years,
 * B7; read in the official text on 30.10.2026). From 2023-01-01, the first year the 3 % band applies, selected by the
 * tax year computed. Parameters are added additively until VC-8-04 freezes the versions.
 */
export const DE_AFA_BUILDING_LINEAR_V2: RuleVersion<BuildingLinearParameters> = {
  ruleCode: AFA_BUILDING_LINEAR,
  version: 2,
  title: TITLE,
  legalBasis: LEGAL_BASIS,
  effectiveFrom: '2023-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    ...COMMON,
    bands: [
      {
        band: 'A',
        completedFromYear: 2023,
        completedToYear: null,
        ratePercent: '3',
        legalBasis: '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. a EStG',
        shorterUsefulLife: { shorterThanYears: 33, legalBasis: SHORTER },
      },
      {
        band: 'B',
        completedFromYear: 1925,
        completedToYear: 2022,
        ratePercent: '2',
        legalBasis: '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG',
        shorterUsefulLife: { shorterThanYears: 50, legalBasis: SHORTER },
      },
      {
        band: 'C',
        completedFromYear: null,
        completedToYear: 1924,
        ratePercent: '2.5',
        legalBasis: '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. c EStG',
        shorterUsefulLife: { shorterThanYears: 40, legalBasis: SHORTER },
      },
    ],
    // Today's text, read in the official text before VC-8-01 (30.10.2026): no historical version to confirm.
    verified: { rates: true, shorterUsefulLifeThresholds: true },
  },
  source: `docs/germany/depreciation.md §3 v0.2 (verified 29.10.2026); verification-checklist B1–B3, B7; phase-8-plan P8-D4, P8-D11; ${SOURCE_SCHEDULE}; ${CONFIRMED}: Fragen 2, 4, 10, 11, 24`,
};
