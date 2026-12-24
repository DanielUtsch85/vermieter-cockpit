import { describe, expect, it } from 'vitest';
import { TAX_RULES } from '../tax-rules/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { ALLOCATION_METHODS } from './allocation.js';
import { plausibilityFlags, type AllocationComparison, type ComparisonMethod, type PlausibilitySubject } from './allocation-plausibility.js';
import { allocationRegimeHints, allocationRegimeOn, allocationRegimeRuleOn } from './allocation-regime.js';

/**
 * § 6f EStG (api-design §58T, amendment of 2026-12-23, VC-X-123; Entscheidung des Projektinhabers, 2026-12-23): the
 * regime by the contract date on both sides of § 52 Abs. 14b's boundary, hint (a) per method, hint (b) at exactly t and
 * just below in both directions, without a building part, for another comparison method and beside a closed §58T
 * warning. Synthetic figures.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const date = (d: string) => d as BusinessDate;
const comparison = (land: string, building: string, method: ComparisonMethod = 'BMF_TOOL'): AllocationComparison => ({
  method,
  landValue: eur(land),
  buildingValue: eur(building),
  sourceReferences: ['BMF-Arbeitshilfe, Ausdruck 2027-01-10 (synthetisch)'],
});
/** 400,000.00 = 40,000.00 + 360,000.00 (land share 0.10), a contract split, on 2027-01-15. */
const subject = (over: Partial<PlausibilitySubject> = {}): PlausibilitySubject => ({
  id: 'A1',
  method: 'PURCHASE_CONTRACT',
  reviewState: 'UNREVIEWED',
  effectiveDate: date('2027-01-15'),
  totalAllocableAmount: eur('400000.00'),
  landAmount: eur('40000.00'),
  buildingAmount: eur('360000.00'),
  comparison: null,
  deviationReason: null,
  ...over,
});
const ESTG_6F = date('2026-12-23');
const BFH = date('2026-12-22');
const REGIME_RULE = { ruleCode: 'DE_LAND_BUILDING_ALLOCATION_REGIME', version: 2 };
const hintsOf = (a: PlausibilitySubject, contractDate: BusinessDate = ESTG_6F) => allocationRegimeHints(a, contractDate, TAX_RULES);
const codesOf = (a: PlausibilitySubject, contractDate: BusinessDate = ESTG_6F) => hintsOf(a, contractDate).map((h) => h.code);
/** The Arbeitshilfe at a land share of exactly 0.20: +0.10 against the allocation's 0.10, exactly t. */
const AT_T = comparison('80000.00', '320000.00');

describe('the allocation regime by the contract date (§ 52 Abs. 14b EStG)', () => {
  it('a contract on 2026-12-22 is BFH_CASE_LAW (@1), one on 2026-12-23 ESTG_6F (@2)', () => {
    expect(allocationRegimeOn(TAX_RULES, BFH)).toBe('BFH_CASE_LAW');
    expect(allocationRegimeRuleOn(TAX_RULES, BFH).version).toBe(1);
    expect(allocationRegimeOn(TAX_RULES, ESTG_6F)).toBe('ESTG_6F');
    expect(allocationRegimeRuleOn(TAX_RULES, ESTG_6F).version).toBe(2);
  });

  it('1900-01-01, the first business date, is BFH_CASE_LAW; a far future contract is ESTG_6F', () => {
    expect(allocationRegimeOn(TAX_RULES, date('1900-01-01'))).toBe('BFH_CASE_LAW');
    expect(allocationRegimeOn(TAX_RULES, date('2099-12-31'))).toBe('ESTG_6F');
  });
});

describe('hint (a) ALLOCATION_CONTRACT_SPLIT_ESTG_6F', () => {
  it('under ESTG_6F a PURCHASE_CONTRACT split carries it, informative, with the regime rule in its details', () => {
    expect(hintsOf(subject())).toEqual([
      { code: 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F', level: 'INFORMATIVE', details: { allocationId: 'A1', contractDate: '2026-12-23', rule: REGIME_RULE } },
    ]);
  });

  it.each(ALLOCATION_METHODS.filter((m) => m !== 'PURCHASE_CONTRACT'))('a %s split carries no (a)', (method) => {
    expect(codesOf(subject({ method }))).toEqual([]);
  });

  it('under BFH_CASE_LAW neither hint appears, also with a conspicuous Arbeitshilfe comparison', () => {
    expect(hintsOf(subject({ comparison: AT_T }), BFH)).toEqual([]);
  });
});

describe('hint (b) ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F', () => {
  it('at exactly t (LAND_SHARE_LOWER): (b) beside (a), with deviation, threshold and direction as §58T shows them', () => {
    expect(hintsOf(subject({ comparison: AT_T }))).toEqual([
      { code: 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F', level: 'INFORMATIVE', details: { allocationId: 'A1', contractDate: '2026-12-23', rule: REGIME_RULE } },
      {
        code: 'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F',
        level: 'INFORMATIVE',
        details: {
          allocationId: 'A1',
          contractDate: '2026-12-23',
          comparisonMethod: 'BMF_TOOL',
          deviation: '0.1000',
          threshold: '0.10',
          direction: 'LAND_SHARE_LOWER',
          rule: REGIME_RULE,
        },
      },
    ]);
  });

  it('one cent below t (LAND_SHARE_LOWER): no (b)', () => {
    expect(codesOf(subject({ comparison: comparison('79999.99', '320000.01') }))).toEqual(['ALLOCATION_CONTRACT_SPLIT_ESTG_6F']);
  });

  it('at exactly t and one cent below in the other direction (LAND_SHARE_HIGHER)', () => {
    const higher = { landAmount: eur('120000.00'), buildingAmount: eur('280000.00'), method: 'APPRAISAL' } as const;
    const at = hintsOf(subject({ ...higher, comparison: AT_T }));
    expect(at.map((h) => h.code)).toEqual(['ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F']);
    expect(at[0]?.details).toMatchObject({ deviation: '-0.1000', direction: 'LAND_SHARE_HIGHER' });
    expect(codesOf(subject({ ...higher, comparison: comparison('80000.01', '319999.99') }))).toEqual([]);
  });

  it('edge case 3: an APPRAISAL split with a conspicuous Arbeitshilfe comparison carries (b) without (a)', () => {
    expect(codesOf(subject({ method: 'APPRAISAL', comparison: comparison('120000.00', '280000.00') }))).toEqual([
      'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F',
    ]);
  });

  it.each(['APPRAISAL', 'MARKET_VALUE', 'OTHER'] as const)('edge case 4: a %s comparison deviating by ≥ t carries no (b)', (method) => {
    const a = subject({ method: 'BMF_TOOL', comparison: comparison('120000.00', '280000.00', method) });
    expect(codesOf(a)).toEqual([]);
    // §58T's own flag stays as it is.
    expect(plausibilityFlags(a, TAX_RULES).map((f) => f.code)).toEqual(['ALLOCATION_DEVIATES_FROM_COMPARISON']);
  });

  it('edge case 5: buildingAmount 0 carries no (b), but (a) for a contract split', () => {
    const a = subject({ landAmount: eur('400000.00'), buildingAmount: eur('0.00'), comparison: AT_T });
    expect(codesOf(a)).toEqual(['ALLOCATION_CONTRACT_SPLIT_ESTG_6F']);
  });

  it('(b) whatever closed §58T warning: by ADVISOR_CONFIRMED and by a deviation reason, (b) stays', () => {
    for (const over of [{ reviewState: 'ADVISOR_CONFIRMED' }, { deviationReason: 'Gutachten liegt vor (synthetisch)' }] as const) {
      const a = subject({ method: 'BMF_TOOL', comparison: AT_T, ...over });
      const warning = plausibilityFlags(a, TAX_RULES).find((f) => f.code === 'ALLOCATION_DEVIATES_FROM_COMPARISON');
      expect(warning?.level).toBe('INFORMATIVE');
      expect(codesOf(a)).toEqual(['ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F']);
    }
  });

  it('edge case 7: with movable parts the base is land + building, as §58T (the total with the kitchen is not read)', () => {
    const a = subject({ totalAllocableAmount: eur('410000.00'), comparison: AT_T });
    expect(codesOf(a)).toContain('ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F');
  });

  it('every hint is INFORMATIVE, and none is among the §58T flags (rule 4)', () => {
    const a = subject({ comparison: AT_T });
    expect(hintsOf(a).every((h) => h.level === 'INFORMATIVE')).toBe(true);
    expect(plausibilityFlags(a, TAX_RULES).map((f) => f.code)).toEqual(['ALLOCATION_DEVIATES_FROM_COMPARISON']);
  });
});
