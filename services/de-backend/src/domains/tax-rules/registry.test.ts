import { describe, expect, it } from 'vitest';
import { RuleRegistry, ruleKey, type BusinessDate, type RuleVersion } from '../../shared/index.js';
import {
  AFA_BUILDING_LINEAR,
  AFA_MOVABLE_LINEAR,
  DE_AFA_BUILDING_LINEAR_V1,
  DE_AFA_BUILDING_LINEAR_V2,
  DE_AFA_MOVABLE_LINEAR_V1,
  DEPRECIATION_RULE_VERSIONS,
  type BuildingLinearParameters,
  type MovableLinearParameters,
} from '../depreciation/index.js';
import {
  ANSCHAFFUNGSNAHE,
  CASH_TIMING,
  CATEGORY_DEFAULTS,
  DE_CATEGORY_DEFAULTS_V1,
  TAXATION_RULE_VERSIONS,
  WEG_SPENDING,
  type AnschaffungsnaheParameters,
  type CategoryDefaultsParameters,
  type WegSpendingParameters,
} from '../taxation/index.js';
import { TAX_RULES } from './index.js';

/**
 * The registry of the backend (api-design.md §58, §59, §59B, §59E, §58T; P8-D11): the eleven rules of both domains (DE_LAND_BUILDING_ALLOCATION_REGIME since VC-X-123, DE_REDUCED_RENT since VC-X-134), none overlapping, each
 * exported by its own domain; `DE_AFA_BUILDING_LINEAR@2` (today's rule, `@1` until VC-8-02) with its bands and
 * thresholds, and `@1` for 2006–2022 (§59A "The rule versions"), read from `TAX_RULES`.
 */
const day = (value: string) => value as BusinessDate;
const today = day('2026-10-30');

describe('TAX_RULES (§58, §59)', () => {
  it('eleven rules, none overlapping (DE_AFA_MOVABLE_LINEAR since VC-8-03, §59B; DE_CONSTRUCTION_PERIOD_INTEREST since VC-X-36, §59E; DE_LAND_BUILDING_PLAUSIBILITY since VC-X-44, §58T; DE_LAND_BUILDING_ALLOCATION_REGIME since VC-X-123, §58T amendment of 2026-12-23; DE_REDUCED_RENT since VC-X-134, §58ZA)', () => {
    expect(() => new RuleRegistry(TAX_RULES.codes().flatMap((code) => TAX_RULES.versions(code)))).not.toThrow();
    expect(TAX_RULES.codes()).toEqual([
      'DE_82B_DISTRIBUTION',
      AFA_BUILDING_LINEAR,
      AFA_MOVABLE_LINEAR,
      'DE_ANSCHAFFUNGSNAHE',
      CASH_TIMING,
      CATEGORY_DEFAULTS,
      'DE_CONSTRUCTION_PERIOD_INTEREST',
      'DE_LAND_BUILDING_ALLOCATION_REGIME',
      'DE_LAND_BUILDING_PLAUSIBILITY',
      'DE_REDUCED_RENT',
      'DE_WEG_SPENDING',
    ]);
  });

  it("Taxation's seven versions (DE_REDUCED_RENT@1 since VC-X-134) and Depreciation's six (the regime @1 and @2 since VC-X-123), each from its domain's index, make up TAX_RULES: none twice, none left out", () => {
    expect(TAXATION_RULE_VERSIONS.map(ruleKey).sort()).toEqual([
      'DE_82B_DISTRIBUTION@1',
      'DE_ANSCHAFFUNGSNAHE@1',
      'DE_CASH_TIMING@1',
      'DE_CATEGORY_DEFAULTS@1',
      'DE_CONSTRUCTION_PERIOD_INTEREST@1',
      'DE_REDUCED_RENT@1',
      'DE_WEG_SPENDING@1',
    ]);
    expect(DEPRECIATION_RULE_VERSIONS.map(ruleKey)).toEqual([
      'DE_AFA_BUILDING_LINEAR@1',
      'DE_AFA_BUILDING_LINEAR@2',
      'DE_AFA_MOVABLE_LINEAR@1',
      'DE_LAND_BUILDING_PLAUSIBILITY@1',
      'DE_LAND_BUILDING_ALLOCATION_REGIME@1',
      'DE_LAND_BUILDING_ALLOCATION_REGIME@2',
    ]);
    const registered = TAX_RULES.codes().flatMap((code) => TAX_RULES.versions(code));
    expect(registered.map(ruleKey).sort()).toEqual([...TAXATION_RULE_VERSIONS, ...DEPRECIATION_RULE_VERSIONS].map(ruleKey).sort());
    for (const v of [...TAXATION_RULE_VERSIONS, ...DEPRECIATION_RULE_VERSIONS]) expect(TAX_RULES.find(v)).toBe(v);
  });

  it('status on 2026-10-30: every registered version is ACTIVE but DE_AFA_BUILDING_LINEAR@1, SUPERSEDED by @2 (§59A)', () => {
    expect(TAX_RULES.status(DE_CATEGORY_DEFAULTS_V1, today)).toBe('ACTIVE');
    expect(TAX_RULES.status(DE_AFA_BUILDING_LINEAR_V2, today)).toBe('ACTIVE');
    expect(TAX_RULES.status(DE_AFA_BUILDING_LINEAR_V1, today)).toBe('SUPERSEDED');
  });

  it('isRegistered and unregistered: only known ruleCode@version resolve', () => {
    expect(TAX_RULES.isRegistered(CATEGORY_DEFAULTS, 1)).toBe(true);
    expect(TAX_RULES.isRegistered(CATEGORY_DEFAULTS, 2)).toBe(false);
    expect(TAX_RULES.isRegistered(AFA_BUILDING_LINEAR, 1)).toBe(true);
    // #177's counter-check moved from @2 to @3 when VC-8-02 registered @2 (§59A "The rule versions").
    expect(TAX_RULES.isRegistered(AFA_BUILDING_LINEAR, 2)).toBe(true);
    expect(TAX_RULES.isRegistered(AFA_BUILDING_LINEAR, 3)).toBe(false);
    expect(TAX_RULES.isRegistered('DE_UNKNOWN', 1)).toBe(false);
    expect(
      TAX_RULES.unregistered([
        { ruleCode: CATEGORY_DEFAULTS, version: 1 },
        { ruleCode: CATEGORY_DEFAULTS, version: 7 },
        { ruleCode: 'A_RULE', version: 1 },
        { ruleCode: CATEGORY_DEFAULTS, version: 7 },
      ]),
    ).toEqual([
      { ruleCode: 'A_RULE', version: 1 },
      { ruleCode: CATEGORY_DEFAULTS, version: 7 },
    ]);
  });

  it('DE_CATEGORY_DEFAULTS version 1: from 2000-01-01, open, with its legal basis', () => {
    expect(DE_CATEGORY_DEFAULTS_V1).toMatchObject({ ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1, effectiveFrom: '2000-01-01', effectiveTo: null });
    expect(DE_CATEGORY_DEFAULTS_V1.legalBasis).toBe('§ 8, § 9, § 11, § 21 EStG');
    expect(DE_CATEGORY_DEFAULTS_V1.source).toContain('BFH IX R 19/24');
  });

  it('DE_AFA_BUILDING_LINEAR version 2: from 2023-01-01, open, its legal basis and its source', () => {
    const rule = TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version: 2 });
    expect(rule).toMatchObject({ ruleCode: 'DE_AFA_BUILDING_LINEAR', version: 2, effectiveFrom: '2023-01-01', effectiveTo: null });
    expect(rule?.title).toBe('Lineare Gebäude-AfA im Privatvermögen (§ 7 Abs. 4 EStG)');
    expect(rule?.legalBasis).toBe('§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG');
    expect(rule?.source).toContain('docs/germany/depreciation.md');
    expect(rule?.source).toContain('B1–B3');
  });

  it('DE_AFA_BUILDING_LINEAR version 1 (§59A): 2006-01-01 to 2023-01-01, the same title and legal basis, its rates and thresholds verified (Prüfbericht 01.11.2026; owner 2026-11-01)', () => {
    const rule = TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version: 1 }) as RuleVersion<BuildingLinearParameters>;
    expect(rule).toMatchObject({ ruleCode: 'DE_AFA_BUILDING_LINEAR', version: 1, effectiveFrom: '2006-01-01', effectiveTo: '2023-01-01' });
    expect(rule.legalBasis).toBe('§ 7 Abs. 4 S. 1 Nr. 2 und S. 2 EStG');
    expect(rule.source).toContain('JStG 2022');
    expect(rule.parameters.verified).toEqual({ rates: true, shorterUsefulLifeThresholds: true });
    expect(rule.source).toContain('mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: Fragen 1, 2, 4, 10, 11');
    expect(rule.parameters.bands.map((b) => [b.band, b.completedFromYear, b.completedToYear, b.ratePercent, b.shorterUsefulLife.shorterThanYears])).toEqual([
      ['A', 1925, null, '2', 50],
      ['B', null, 1924, '2.5', 40],
    ]);
  });

  it('selection by the tax year (§59A): none before 2006, version 1 for 2006–2022, version 2 from 2023 to 2100', () => {
    for (const year of [2000, 2005]) expect(TAX_RULES.select(AFA_BUILDING_LINEAR, day(`${year}-01-01`))).toBeUndefined();
    expect(TAX_RULES.select(AFA_BUILDING_LINEAR, day('2005-12-31'))).toBeUndefined();
    for (const year of [2006, 2021, 2022]) expect(TAX_RULES.select(AFA_BUILDING_LINEAR, day(`${year}-01-01`))?.version).toBe(1);
    expect(TAX_RULES.select(AFA_BUILDING_LINEAR, day('2022-12-31'))?.version).toBe(1);
    for (const year of [2023, 2026, 2100]) expect(TAX_RULES.select(AFA_BUILDING_LINEAR, day(`${year}-01-01`))?.version).toBe(2);
  });

  it('the schedule parameters are the same in both versions, and the basis excludes what DE_ANSCHAFFUNGSNAHE@1 excludes (§59A)', () => {
    const v1 = DE_AFA_BUILDING_LINEAR_V1.parameters;
    const v2 = DE_AFA_BUILDING_LINEAR_V2.parameters;
    for (const key of [
      'basis',
      'firstYear',
      'end',
      'rounding',
      'shareReduction',
      'methodUnknownFromCompletionYear',
      'shorterUsefulLife',
      // §59B: added to both versions additively, identically.
      'subsequentCostStart',
      'subsequentCostRate',
      'subsequentCostEnd',
      // §59C (VC-X-37): in both versions, identically.
      'methodStatus',
    ] as const)
      expect(v1[key]).toEqual(v2[key]);
    expect(v2.methodUnknownFromCompletionYear).toBe(2018);
    // §59C "The rule": the standard of a purchase DE computes, read from the rule (never a constant); `required` is true.
    expect(v2.methodStatus).toEqual({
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
    });
    expect('degressiveHint' in v2).toBe(false);
    const check = TAX_RULES.find({ ruleCode: ANSCHAFFUNGSNAHE, version: 1 }) as { parameters: AnschaffungsnaheParameters };
    expect([...v2.basis.excludedCostCategories]).toEqual([...check.parameters.excludedCostCategories]);
    // §59D (VC-X-42): the schedule and the check never compute two bases: the classification policy is equal in both
    // rules (v1 equals v2 through `basis` above), and read from them (never a constant).
    expect(v2.basis.costClassification).toEqual(check.parameters.costClassification);
    expect(v2.basis.costClassification).toEqual({
      requiredFor: ['NOTARY', 'LAND_REGISTRY', 'OTHER'],
      basisPurposes: ['OWNERSHIP_TRANSFER'],
      confirmedReviewStates: ['CONFIRMED', 'ADVISOR_CONFIRMED'],
      legalBasis: '§ 255 Abs. 1 HGB i. V. m. § 9b Abs. 1 EStG; Finanzierungskosten keine Anschaffungskosten',
      source: 'Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    });
    expect((TAX_RULES.find({ ruleCode: ANSCHAFFUNGSNAHE, version: 1 }) as { source: string }).source).toContain(
      'changed in place 2026-11-01 by api-design §59D (VC-X-42): costClassification, Prüfbericht 2026-11-01, Fragen 10 und 24 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)',
    );
    // VC-X-56 (§58M Amendment): changed in place; a capitalised cost line and the treatment above 15 %.
    const hausgeld = check.parameters.hausgeldMaintenance;
    expect(hausgeld?.lines).toContainEqual({ taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED' });
    expect(hausgeld?.aboveThreshold).toMatchObject({
      suggestion: 'CAPITALIZED_ITEMIZED_ONLY',
      notItemized: 'NOT_FINAL',
      reversal: 'STATEMENT_PERIOD_FROM_YEAR',
      basis: 'UNIT_SHARE_GROSS_AS_PRINTED',
    });
    expect((TAX_RULES.find({ ruleCode: ANSCHAFFUNGSNAHE, version: 1 }) as { source: string }).source).toContain(
      'VC-X-56 in place: hausgeldMaintenance.lines MAINTENANCE/CAPITALIZED and aboveThreshold',
    );
    // Prüfbericht 01.11.2026, Fragen 4 and 11; mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01.
    expect(v2.end.disposal).toMatchObject({ endMonthCounts: true, verified: true, cutOff: 'BUYER_ECONOMIC_TRANSFER_DATE' });
    expect(v2.end.disposal.legalBasis).toBe(
      'R 7.4 Abs. 8 EStR; Prüfbericht 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: Frage 4, the month of disposal counts in full for the seller',
    );
    expect(v2.shareReduction).toEqual({
      method: 'PRO_RATA_ALL_COMPONENTS',
      verified: true,
      legalBasis:
        'Prüfbericht 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: Frage 11, a partial sale takes the share of each purchase pro rata, never FIFO or LIFO',
    });
  });

  it('the bands are parameters of the rule: they cover every completion year from 1000 to 2100 exactly once', () => {
    const { bands } = (TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version: 2 }) as { parameters: BuildingLinearParameters }).parameters;
    for (let year = 1000; year <= 2100; year++) {
      const holding = bands.filter((b) => (b.completedFromYear ?? -Infinity) <= year && year <= (b.completedToYear ?? Infinity));
      expect(
        holding.map((b) => b.band),
        `year ${year}`,
      ).toHaveLength(1);
    }
    // Both boundaries are year-ends (31.12.1924, 31.12.2022): the completion year decides the band.
    expect(bands.map((b) => [b.band, b.completedFromYear, b.completedToYear, b.ratePercent, b.legalBasis])).toEqual([
      ['A', 2023, null, '3', '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. a EStG'],
      ['B', 1925, 2022, '2', '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. b EStG'],
      ['C', null, 1924, '2.5', '§ 7 Abs. 4 S. 1 Nr. 2 Buchst. c EStG'],
    ]);
  });

  it('the thresholds of the shorter useful life are parameters: 33, 50 and 40 years, each by § 7 Abs. 4 S. 2 EStG, not derived from the rate', () => {
    const { parameters } = TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version: 2 }) as { parameters: BuildingLinearParameters };
    expect(parameters.bands.map((b) => [b.band, b.shorterUsefulLife])).toEqual([
      ['A', { shorterThanYears: 33, legalBasis: '§ 7 Abs. 4 S. 2 EStG' }],
      ['B', { shorterThanYears: 50, legalBasis: '§ 7 Abs. 4 S. 2 EStG' }],
      ['C', { shorterThanYears: 40, legalBasis: '§ 7 Abs. 4 S. 2 EStG' }],
    ]);
    // 100 / 3 is not 33, and 100 / 2.5 is 40 only by coincidence: the statute names the years.
    expect(parameters.shorterUsefulLife).toMatchObject({ legalBasis: '§ 7 Abs. 4 S. 2 EStG', rate: 'RECIPROCAL_OF_YEARS' });
  });

  it('DE_AFA_BUILDING_LINEAR: §59G Parts 1 and 2 (VC-X-41) and §59I (VC-X-102, its amendment VC-X-111) in both versions, identically: the switch at the Stichtag, not before the first open year, the release confirming the three values', () => {
    const of = (version: number) => (TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version }) as { parameters: BuildingLinearParameters }).parameters;
    for (const version of [1, 2]) {
      const { shorterUsefulLife, subsequentCostRate } = of(version);
      expect(shorterUsefulLife).toEqual({
        legalBasis: '§ 7 Abs. 4 S. 2 EStG',
        rate: 'RECIPROCAL_OF_YEARS',
        evidenceDate: 'DOCUMENT_DATE',
        valuationDate: { required: true, missing: 'NOT_COMPUTABLE' },
        fromStart: 'STICHTAG_NOT_AFTER_FIRST_YEAR',
        evidenceBeforeContractYear: 'NOT_COMPUTABLE',
        // Part 2 (Entscheidung des Projektinhabers, 2026-11-02, questions 2, 3, 4, 11).
        fromEvidenceYear: 'RESIDUAL_OVER_REMAINING_LIFE',
        residualValue: 'CARRIED_FORWARD_ROUNDED',
        // §59I amendment (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28, #683): the fixed yearly amount, the remainder last.
        spreadAmounts: 'FIXED_YEARLY_REMAINDER_IN_LAST_YEAR',
        // §59I (Entscheidung des Projektinhabers, 2026-12-15): „keine Januar-Regel“, frühestens im ersten offenen Jahr.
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
          // §59I amendment (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20, open question 3): the release confirms
          // the switch month, each owner's residual value and the last month, in place in both versions.
          confirmedValues: 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST',
        },
        declaredAfaDiffers: 'NOT_COMPUTABLE',
        // §59K (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B5): an entry from the start with closed years.
        fromStartClosedYears: 'LATE_EVIDENCE_RELEASE',
        source: expect.stringContaining('Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01)'),
      });
      expect(shorterUsefulLife.source).toContain('Entscheidung des Projektinhabers vom 2026-12-20 (api-design §59I Nachtrag');
      expect(shorterUsefulLife.source).toContain('Entscheidung des Projektinhabers vom 2026-12-29 (api-design §59K, VC-X-160');
      expect(subsequentCostRate).toEqual({
        rate: 'OWNER_PURCHASE_RATE',
        shorterLife: 'REMAINING_USEFUL_LIFE',
        partsBeforeSwitch: 'RESIDUAL_TO_LAST_MONTH',
        afterRemainingLife: 'NOT_COMPUTABLE',
        legalBasis: expect.stringContaining('R 7.4 Abs. 9 S. 2 EStR; Prüfbericht 2026-11-01, Frage 9'),
      });
      expect(subsequentCostRate).not.toHaveProperty('shorterLifeVerified');
    }
    expect(of(1).shorterUsefulLife).toEqual(of(2).shorterUsefulLife);
    expect(of(1).subsequentCostRate).toEqual(of(2).subsequentCostRate);
  });

  it('DE_AFA_BUILDING_LINEAR: the parameters of §59B in both versions, read from the registry', () => {
    for (const version of [1, 2]) {
      const { parameters } = TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version }) as { parameters: BuildingLinearParameters };
      expect(parameters.basis).toMatchObject({
        capitalizedItemReviewStates: ['USER_CONFIRMED', 'ADVISOR_CONFIRMED'],
        capitalizedItemAmount: 'GROSS_LINE_AMOUNT',
      });
      // §59F (VC-X-38): the year follows the performance. VC-X-110 (E1, E2): work across a year end per year of origin
      // from the evidenced state at 31 December; never before the owner's start, confirmed.
      expect(parameters.subsequentCostStart).toEqual({
        method: 'START_OF_YEAR',
        date: 'PERFORMANCE_UNTIL',
        performanceRequired: true,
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
      });
      expect(parameters.subsequentCostRate).toMatchObject({ rate: 'OWNER_PURCHASE_RATE' });
      expect(parameters.subsequentCostEnd).toEqual({
        method: 'POOLED_BASIS',
        remainingUsefulLife: { allowed: true, computed: false },
        verified: false,
        legalBasis: 'R 7.4 Abs. 9 S. 1–2 EStR (review on #179; VERIFY)',
      });
    }
    expect(DE_AFA_BUILDING_LINEAR_V2.source).toContain('depreciation.md §6 v0.2; verification-checklist B11; phase-8-plan P8-D6');
    // Identical in both versions (§59F "The rules, in place").
    const of = (version: number) => (TAX_RULES.find({ ruleCode: AFA_BUILDING_LINEAR, version }) as { parameters: BuildingLinearParameters }).parameters;
    expect(of(1).subsequentCostStart).toEqual(of(2).subsequentCostStart);
  });

  it('DE_AFA_MOVABLE_LINEAR version 1 (§59B): its fields and parameters; end, rounding and basis.amount equal the building rule’s', () => {
    const rule = TAX_RULES.find({ ruleCode: AFA_MOVABLE_LINEAR, version: 1 }) as RuleVersion<MovableLinearParameters>;
    expect(rule).toBe(DE_AFA_MOVABLE_LINEAR_V1);
    expect(rule).toMatchObject({
      ruleCode: 'DE_AFA_MOVABLE_LINEAR',
      version: 1,
      title: 'Lineare AfA beweglicher Wirtschaftsgüter (§ 7 Abs. 1 EStG)',
      legalBasis: '§ 7 Abs. 1 EStG (S. 4: the first year)',
      effectiveFrom: '2023-01-01',
      effectiveTo: null,
    });
    expect(rule.source).toBe(
      'docs/germany/depreciation.md §5, §6 v0.2 (verified 29.10.2026); verification-checklist B6, B8, B9; phase-8-plan P8-D7; api-design §59B; Prüfbericht 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01: Fragen 4, 10' +
        '; in place 2026-12-19: basis.laterItems.addition (api-design §59H, VC-X-101), Steuerrecherche 2026-12-18, S-C1 und S-C2, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18' +
        '; in place 2026-12-22: purchasePart (api-design §59J, VC-X-114), Steuerrecherche 2026-12-22, S-F1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-22; Entscheidung des Projektinhabers, 2026-12-22' +
        '; in place 2026-12-27: purchasePart.costs and purchasePart.toVerify (api-design §59J Amendment of 2026-12-27, VC-X-147), Steuerrecherche 2026-12-27, S-G4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27',
    );
    // §59J (VC-X-114, decided question 7): the purchase part's rate and start, changed in place before the freeze point.
    expect(rule.parameters.purchasePart).toEqual({
      usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' },
      start: 'BUYER_ECONOMIC_TRANSFER_MONTH',
      costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED',
      toVerify: 'CONFIRMED_PER_ACQUISITION',
    });
    expect(rule.parameters.usefulLife).toEqual({ from: 'ASSET', minYears: 1, maxYears: 99, rate: 'RECIPROCAL_OF_YEARS' });
    expect(rule.parameters.firstYear).toEqual({ startMonthCounts: true, from: 'ACQUIRED_ON', legalBasis: '§ 7 Abs. 1 S. 4 EStG' });
    expect(rule.parameters.basis).toEqual({
      itemReviewStates: ['USER_CONFIRMED', 'ADVISOR_CONFIRMED'],
      amount: 'GROSS_LINE_AMOUNT',
      laterItems: {
        verified: false,
        // §59H (VC-X-101): a later addition marked ADDITION, from January of its year with the residual value.
        addition: {
          method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE',
          from: 'START_OF_ADDITION_YEAR',
          legalBasis: 'R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026',
        },
      },
    });
    expect(rule.parameters.gwgHint).toEqual({
      netThreshold: '800.00',
      legalBasis: '§ 9 Abs. 1 S. 3 Nr. 7 S. 2 i. V. m. § 6 Abs. 2 S. 1–3 EStG',
      sammelposten: false,
    });
    // One end and one rounding for both rules; the same amount and review states as the building's items.
    const building = DE_AFA_BUILDING_LINEAR_V2.parameters;
    expect(rule.parameters.end).toEqual(building.end);
    expect(rule.parameters.end.disposal.verified).toBe(true);
    expect(rule.parameters.rounding).toEqual(building.rounding);
    expect(rule.parameters.basis.amount).toBe(building.basis.capitalizedItemAmount);
    expect(rule.parameters.basis.itemReviewStates).toEqual(building.basis.capitalizedItemReviewStates);
    expect(TAX_RULES.status(rule, today)).toBe('ACTIVE');
    for (const year of [2000, 2022]) expect(TAX_RULES.select(AFA_MOVABLE_LINEAR, day(`${year}-12-31`))).toBeUndefined();
    for (const year of [2023, 2027, 2100]) expect(TAX_RULES.select(AFA_MOVABLE_LINEAR, day(`${year}-01-01`))?.version).toBe(1);
  });

  it('only a classification moves the basis (§59B): no registered default rule gives treatment CAPITALIZED', () => {
    for (const rule of TAX_RULES.versions(CATEGORY_DEFAULTS) as readonly RuleVersion<CategoryDefaultsParameters>[]) {
      const defaults = [...Object.values(rule.parameters.defaults), rule.parameters.unlisted];
      expect(defaults.length).toBeGreaterThan(1);
      for (const d of defaults) expect(d.treatment, ruleKey(rule)).not.toBe('CAPITALIZED');
    }
    for (const rule of TAX_RULES.versions(WEG_SPENDING) as readonly RuleVersion<WegSpendingParameters>[]) {
      expect(rule.parameters.default.treatment, ruleKey(rule)).not.toBe('CAPITALIZED');
    }
  });
});
