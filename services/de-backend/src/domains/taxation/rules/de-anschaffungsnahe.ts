import type { BusinessDate, RuleVersion } from '../../../shared/index.js';
import type { CostClassificationParameters } from '../../acquisition/index.js';
import type { AnschaffungsnaheExclusionReason, AnschaffungsnaheTreatment, TaxCategory, Treatment } from '../vocabulary.js';

/** The parameters of the anschaffungsnahe check (api-design.md §58B, P7-D6). */
export interface AnschaffungsnaheParameters {
  /** "15 Prozent … übersteigen": exactly the threshold is not above. */
  readonly thresholdPercent: number;
  /** From the transfer date to the same calendar day this many years later, both inclusive. */
  readonly windowYears: number;
  readonly taxCategories: readonly TaxCategory[];
  /** The treatments of Erhaltungsaufwand that are summed. */
  readonly countedTreatments: readonly Treatment[];
  /** Acquisition cost categories left out of the building's acquisition cost (A6). */
  readonly excludedCostCategories: readonly string[];
  /**
   * §59D (VC-X-42): which costs enter the denominator only by a confirmed classification, and which purposes enter;
   * equal to `DE_AFA_BUILDING_LINEAR`'s `basis.costClassification` (a registry test), so both compute one basis.
   */
  readonly costClassification: CostClassificationParameters;
  /**
   * §59F (VC-X-38): the check measures the period of performance on a classification, never the booking date. Undated
   * sources whose own date lies in the search range (`undatedReadBeforeWindowDays` before the window to
   * `undatedReadAfterWindowDays` after it) enter the upper bound only; undated ones beyond it, but within
   * `plausibleYearsFromSourceDate` of the window, are listed (`outsideSearchRange`) and keep the check from being decided
   * by the upper bound. A performance lies within `plausibleYearsFromSourceDate` of its source's date.
   */
  readonly performance: PerformanceParameters;
  /**
   * §58M (VC-X-27): the maintenance paid from the Hausgeld. A `NON_RECOVERABLE` cost line of a `CONFIRMED` WEG annual
   * statement is a source of the check once judged by a classification (`MAINTENANCE`/`DEDUCTIBLE`, or `NOT_RELEVANT`);
   * its amount is the printed `unitShare`, its date the performance. The statements read are those whose period overlaps
   * `statementsFrom` to `statementsUntil` (the read range; the same range names the missing financial years); a later
   * statement's judged line performed in the window is listed (`outsideSearchRange`). Without this parameter the check
   * flags every confirmed statement overlapping the window and reads no line, as before §58M.
   */
  readonly hausgeldMaintenance?: HausgeldMaintenanceParameters;
  /**
   * §58B Amendment of 2026-12-26 (VC-X-138): an Erhaltung source (`taxCategories`) classified `CAPITALIZED` without
   * `anschaffungsnaheAcquisitionId` whose `anschaffungsnaheTreatment` is `OPEN` or absent (VC-X-138 Part 2), not annually
   * recurring. It is placed by its dates as a summed source is, listed in `unlinkedCapitalized`, enters the upper bound
   * only (`sumUpper`, never `sum`), and holds the check `NOT_FINAL` (`CAPITALIZED_NOT_LINKED`) for every status until a
   * person links it to the Acquisition or classes it `COUNTS` or `EXCLUDED`. Without this parameter such a source is
   * skipped, as before.
   */
  readonly unlinkedCapitalized?: 'LISTED_UPPER_BOUND_NOT_FINAL';
  /**
   * §58B Amendment of 2026-12-27 (VC-X-138 Part 2): the classification's `anschaffungsnaheTreatment` read by the check.
   * `COUNTS` (a capitalised Erhaltung source without the link) is summed in the one check whose window holds it, and held
   * open with `COUNTS_SEVERAL_ACQUISITIONS` where several do; `EXCLUDED` (with one of `exclusionReasons`; on a deductible
   * source only `LATER_DAMAGE` or `NOT_BUILDING_WORK`) is in no bound and listed in `excluded` with
   * `ANSCHAFFUNGSNAHE_EXCLUDED`; `OPEN` is `unlinkedCapitalized`'s. Without this parameter `COUNTS` and `EXCLUDED` are
   * not read.
   */
  readonly treatment?: AnschaffungsnaheTreatmentParameters;
}

export interface AnschaffungsnaheTreatmentParameters {
  readonly values: readonly AnschaffungsnaheTreatment[];
  readonly exclusionReasons: readonly AnschaffungsnaheExclusionReason[];
}

export interface HausgeldMaintenanceParameters {
  readonly sourceType: 'WEG_STATEMENT_COST_LINE';
  /** The stored line classifications that must be judged (§ 1 Abs. 2 Nr. 2 BetrKV: Betriebskosten hold no maintenance). */
  readonly judgedLines: readonly ('RECOVERABLE' | 'NON_RECOVERABLE' | 'RESERVE')[];
  readonly lines: readonly { readonly taxCategory: TaxCategory; readonly treatment: Treatment }[];
  readonly amount: 'UNIT_SHARE_AS_PRINTED';
  readonly statementsFrom: 'WINDOW_START' | 'SEARCH_RANGE_START';
  readonly statementsUntil: 'WINDOW_END' | 'SEARCH_RANGE_END' | 'OUTER_BOUND_END';
  readonly laterStatementLinesInWindow: 'OUTSIDE_SEARCH_RANGE';
  readonly dateMeasured: 'PERFORMANCE';
  /**
   * Above 15 % with a summed cost line. `"NO_SUGGESTION_MANUAL_REVIEW"` (VC-X-27, M6): no suggestion on a line, the
   * advisor reviews. The object (VC-X-56, §58M Amendment): an itemised line wholly in the window is suggested
   * `CAPITALIZED`; a line not itemised holds the check `NOT_FINAL`; a capitalised line's gross share leaves the Hausgeld in
   * the year of its statement's `periodFrom` and enters the building's AfA.
   */
  readonly aboveThreshold: 'NO_SUGGESTION_MANUAL_REVIEW' | HausgeldAboveThresholdParameters;
  readonly source: string;
}

/** VC-X-56 (§58M Amendment, D1–D4 of the tax research of 2026-12-18): the capitalisation of a cost line on the check. */
export interface HausgeldAboveThresholdParameters {
  /** Only an itemised line (`itemized: true`) is suggested and may be classified `CAPITALIZED` (D3). */
  readonly suggestion: 'CAPITALIZED_ITEMIZED_ONLY';
  /** A summed line not itemised holds the check open (`HAUSGELD_LINE_NOT_ITEMIZED`). */
  readonly notItemized: 'NOT_FINAL';
  /** The reversal in the tax year of the statement's `periodFrom` (D2, § 11 Abs. 2 EStG). */
  readonly reversal: 'STATEMENT_PERIOD_FROM_YEAR';
  /** The basis is the gross `unitShare` as printed (D3, § 9b Abs. 1 EStG, § 16 Abs. 2 WEG). */
  readonly basis: 'UNIT_SHARE_GROSS_AS_PRINTED';
  readonly legalBasis: string;
  readonly source: string;
}

/** Whether a rule's `hausgeldMaintenance` lets a cost line be capitalised on the check (VC-X-56). */
export const capitalisesCostLines = (
  q: HausgeldMaintenanceParameters | undefined,
): q is HausgeldMaintenanceParameters & { readonly aboveThreshold: HausgeldAboveThresholdParameters } =>
  q !== undefined && typeof q.aboveThreshold === 'object';

export interface PerformanceParameters {
  readonly dateMeasured: 'PERFORMANCE';
  readonly undatedReadBeforeWindowDays: number;
  readonly undatedReadAfterWindowDays: number;
  readonly outsideSearchRange: 'LISTED_NOT_DECIDED';
  readonly plausibleYearsFromSourceDate: number;
  readonly progressEvidenceRequired: boolean;
  readonly estimatedProgress: 'NOT_EVIDENCED';
  readonly straddlingSource: 'SHARE_SHOWN_SPLIT_REQUIRED';
  /**
   * §59F (VC-X-38 Part 2; Entscheidung des Projektinhabers, 2026-11-02, 239-2): the evidenced split of a source straddling
   * the window, recorded on one classification: the part performed in the window `CAPITALIZED` on the check, the rest
   * `DEDUCTIBLE`, the amounts from the evidenced points only (exact, never estimated, never by calendar days). The gross
   * part in the window is the gross amount × the part of the amount used / the amount used, half-up to the cent; the rest
   * is the gross amount less it, so the parts sum to the source's amount. No cash correction. Without this parameter a
   * partial treatment is refused (`PERFORMANCE_REQUIRED`, `STRADDLES_WINDOW`), as before. Only across the window's end
   * (`straddledEdge`): a source begun before the transfer date is refused (`PERFORMANCE_REQUIRED`, `STRADDLES_START`)
   * until the owner and the advisor decide whether work before the transfer is deductible for the buyer at all.
   */
  readonly partialTreatment?: PartialTreatmentParameters;
  readonly legalBasis: string;
  readonly source: string;
}

/**
 * VC-X-156 (§59F Amendment "work across the transfer date"; Entscheidung des Projektinhabers, 2026-12-28, H1–H8, point 8,
 * and 2026-12-29): the four categories a person may record on the part before the transfer. DE computes nothing from
 * them (decided question 1; the computation per category is VC-X-159).
 */
export const BEFORE_TRANSFER_CATEGORIES = ['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST', 'ADVANCE_WERBUNGSKOSTEN'] as const;
export type BeforeTransferCategory = (typeof BEFORE_TRANSFER_CATEGORIES)[number];

export interface PartialTreatmentParameters {
  /**
   * 239-2 and question 14 („bis Fristende“) cover the window's end (`END`); VC-X-156 (point 8, „Teilung am Fristbeginn“)
   * admits the window's start too (`START_AND_END`): the part before the transfer is a part of its own.
   */
  readonly straddledEdge: 'END' | 'START_AND_END';
  readonly windowPart: 'CAPITALIZED';
  readonly rest: 'DEDUCTIBLE';
  readonly amountsFrom: 'EVIDENCED_POINTS';
  readonly grossWindowPart: 'PRO_RATA_HALF_UP';
  readonly cashCorrection: false;
  /** VC-X-156: the part before the transfer has no treatment of DE's and stays open until a person classifies it. */
  readonly beforeTransferPart?: 'OPEN_UNTIL_CLASSIFIED';
  /** VC-X-156: the categories a person may record on that part (decided list, point 8). */
  readonly beforeTransferCategories?: readonly BeforeTransferCategory[];
  readonly source: string;
}

export const ANSCHAFFUNGSNAHE = 'DE_ANSCHAFFUNGSNAHE';

/**
 * Version 1 (§58B): Erhaltungsaufwand within 3 years of the transfer whose net sum exceeds 15 % of the building's
 * acquisition cost is Herstellungskosten (§ 6 Abs. 1 Nr. 1a EStG). From 2004-01-01 (measures begun after 31.12.2003;
 * open question 9), selected by the Acquisition's transfer date. The database repeats the 3-year window literally
 * (0047's `tax_classification_anschaffungsnahe`).
 *
 * Changed in place on 2026-11-01 (§59D open question 3, decided by the owner: the Phase-7 rules are corrected in the
 * same version until the documented go-live of the first productive installation): the parameter `costClassification`
 * (tax review of 2026-11-01, questions 10 and 24). Its hash is pinned in `frozen-rules.test.ts` from then on.
 *
 * Changed in place again for §59F (VC-X-38; the owner's decisions of 2026-11-01 and 2026-11-02): the parameter
 * `performance` (tax review of 2026-11-01, questions 14 and 16). The pinned hash is updated explicitly.
 *
 * Changed in place again for VC-X-38 Part 2 (Entscheidung des Projektinhabers, 2026-11-02, 239-2): the parameter
 * `performance.partialTreatment`, across the window's end only (`straddledEdge`, the owner's review of #252). The pinned
 * hash is updated explicitly.
 *
 * Changed in place again for VC-X-27 (§58M; Entscheidung des Projektinhabers, 2026-11-04, M8): the parameter
 * `hausgeldMaintenance` (tax review of 2026-11-01, question 16). The pinned hash is updated explicitly.
 *
 * Changed in place again for VC-X-56 (§58M Amendment; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20, open
 * question 11): `hausgeldMaintenance.lines` gains `MAINTENANCE`/`CAPITALIZED` and `aboveThreshold` becomes the
 * capitalisation of an itemised line (Steuerrecherche 2026-12-18, D1–D4, mündlich bestätigt durch den Steuerberater, laut
 * Projektinhaber am 2026-12-18). The Phase-7 freeze point is not reached. The pinned hash is updated explicitly.
 *
 * Changed in place again for VC-X-138 (§58B Amendment of 2026-12-26; Entscheidung des Projektinhabers, 2026-12-27,
 * questions 1–5 as proposed): the parameter `unlinkedCapitalized`. The reading that a Standardhebung counts (BFH
 * 14.06.2016, IX R 25/14) is research, not confirmed by a professional (beratungsfragen.md §14). The Phase-7 freeze point
 * is not reached. The pinned hash is updated explicitly.
 *
 * Changed in place again for VC-X-138 Part 2 (§58B Amendment of 2026-12-27; Entscheidung des Projektinhabers,
 * 2026-12-28, questions 1–10, question 2 with its deviation): the parameter `treatment` (Steuerrecherche 2026-12-27, G2c,
 * mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27). The Phase-7 freeze point is not reached.
 * The pinned hash is updated explicitly.
 *
 * Changed in place again for VC-X-156 (§59F Amendment "work across the transfer date"; Entscheidung des Projektinhabers,
 * 2026-12-28, H1–H8, point 8, and 2026-12-29, questions 1–7 as proposed and the code questions): `performance.partialTreatment`
 * admits the window's start (`straddledEdge` `START_AND_END`), with the part before the transfer open until a person
 * classifies it (`beforeTransferPart`, `beforeTransferCategories`); Steuerrecherche 2026-12-28, H4 (mündlich bestätigt
 * durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026). The
 * Phase-7 freeze point is not reached. The pinned hash is updated explicitly.
 */
export const DE_ANSCHAFFUNGSNAHE_V1: RuleVersion<AnschaffungsnaheParameters> = {
  ruleCode: ANSCHAFFUNGSNAHE,
  version: 1,
  title: 'Anschaffungsnahe Herstellungskosten (15 %, 3 Jahre)',
  legalBasis: '§ 6 Abs. 1 Nr. 1a EStG',
  effectiveFrom: '2004-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    thresholdPercent: 15,
    windowYears: 3,
    taxCategories: ['MAINTENANCE', 'WEG_SPENDING'],
    countedTreatments: ['DEDUCTIBLE', 'DISTRIBUTED_82B'],
    excludedCostCategories: ['FINANCING_RELATED'],
    costClassification: {
      requiredFor: ['NOTARY', 'LAND_REGISTRY', 'OTHER'],
      basisPurposes: ['OWNERSHIP_TRANSFER'],
      confirmedReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
      legalBasis: '§ 255 Abs. 1 HGB i. V. m. § 9b Abs. 1 EStG; Finanzierungskosten keine Anschaffungskosten',
      source: 'Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    },
    performance: {
      dateMeasured: 'PERFORMANCE',
      undatedReadBeforeWindowDays: 90,
      undatedReadAfterWindowDays: 365,
      outsideSearchRange: 'LISTED_NOT_DECIDED',
      plausibleYearsFromSourceDate: 3,
      progressEvidenceRequired: true,
      estimatedProgress: 'NOT_EVIDENCED',
      straddlingSource: 'SHARE_SHOWN_SPLIT_REQUIRED',
      partialTreatment: {
        straddledEdge: 'START_AND_END',
        windowPart: 'CAPITALIZED',
        rest: 'DEDUCTIBLE',
        amountsFrom: 'EVIDENCED_POINTS',
        grossWindowPart: 'PRO_RATA_HALF_UP',
        cashCorrection: false,
        beforeTransferPart: 'OPEN_UNTIL_CLASSIFIED',
        beforeTransferCategories: [...BEFORE_TRANSFER_CATEGORIES],
        source:
          'Entscheidung des Projektinhabers, 2026-11-02 (239-2); Prüfbericht 2026-11-01, Frage 14: die bis Fristende erbrachten Leistungen (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
      },
      legalBasis: '§ 6 Abs. 1 Nr. 1a EStG (Durchführung der Maßnahme); BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)',
      source: 'Prüfbericht 2026-11-01, Fragen 14 und 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    },
    hausgeldMaintenance: {
      sourceType: 'WEG_STATEMENT_COST_LINE',
      judgedLines: ['NON_RECOVERABLE'],
      lines: [
        { taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE' },
        { taxCategory: 'NOT_RELEVANT', treatment: 'NOT_RELEVANT' },
        { taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED' },
      ],
      amount: 'UNIT_SHARE_AS_PRINTED',
      statementsFrom: 'WINDOW_START',
      statementsUntil: 'SEARCH_RANGE_END',
      laterStatementLinesInWindow: 'OUTSIDE_SEARCH_RANGE',
      dateMeasured: 'PERFORMANCE',
      aboveThreshold: {
        suggestion: 'CAPITALIZED_ITEMIZED_ONLY',
        notItemized: 'NOT_FINAL',
        reversal: 'STATEMENT_PERIOD_FROM_YEAR',
        basis: 'UNIT_SHARE_GROSS_AS_PRINTED',
        legalBasis:
          '§ 6 Abs. 1 Nr. 1a EStG; § 9b Abs. 1 EStG; § 11 Abs. 2 EStG; § 16 Abs. 2 WEG; R 7.4 Abs. 9 Satz 3 EStR; BMF 26.01.2026, BStBl I S. 272, Rn. 66–68; § 175 Abs. 1 Satz 1 Nr. 2 AO',
        source:
          'Steuerrecherche 2026-12-18, D1–D4 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers, 2026-12-18; api-design §58M Amendment VC-X-56',
      },
      source: 'Prüfbericht 2026-11-01, Frage 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); api-design §58M',
    },
    unlinkedCapitalized: 'LISTED_UPPER_BOUND_NOT_FINAL',
    treatment: {
      values: ['COUNTS', 'EXCLUDED', 'OPEN'],
      exclusionReasons: ['EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'],
    },
  },
  source:
    'docs/germany/taxation.md §6; phase-7-plan P7-D6; api-design §58B (review on #167); verification-checklist A2, A6; changed in place 2026-11-01 by api-design §59D (VC-X-42): costClassification, Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); VC-X-38 in place: Prüfbericht 2026-11-01, Fragen 14, 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decision 2026-11-01, api-design §59F; VC-X-38 Part 2 in place: performance.partialTreatment, Entscheidung des Projektinhabers 2026-11-02 (239-2), api-design §59F; VC-X-27 in place: hausgeldMaintenance, Prüfbericht 2026-11-01, Frage 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidung des Projektinhabers 2026-11-04, api-design §58M; VC-X-56 in place: hausgeldMaintenance.lines MAINTENANCE/CAPITALIZED and aboveThreshold, Steuerrecherche 2026-12-18, D1–D4 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers 2026-12-18 und 2026-12-20, api-design §58M Amendment VC-X-56; VC-X-138 in place: unlinkedCapitalized, Anweisung des Projektinhabers 2026-12-26 (B4) und Entscheidung des Projektinhabers 2026-12-27, api/taxation.md §58B Amendment of 2026-12-26; BFH 14.06.2016, IX R 25/14 (Recherche 2026-12-13, nicht von einer Fachperson bestätigt; beratungsfragen.md §14); VC-X-138 Part 2 in place: treatment, Entscheidung des Projektinhabers 2026-12-28, api/taxation.md §58B Amendment of 2026-12-27; Steuerrecherche 2026-12-27, G2c (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27); VC-X-156 in place: performance.partialTreatment at the window start (straddledEdge START_AND_END, beforeTransferPart, beforeTransferCategories), Entscheidung des Projektinhabers 2026-12-28 (H1–H8, Punkt 8) und 2026-12-29, api/depreciation.md §59F Amendment VC-X-156; Steuerrecherche 2026-12-28, H4 (mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026)',
};
