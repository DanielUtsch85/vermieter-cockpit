import { describe, expect, it } from 'vitest';
import { RuleRegistry } from '../../shared/index.js';
import { TAX_RULES, day, eur, performed } from './anschaffungsnahe-hausgeld.test-support.js';
import { costLineNotCounted, planCostLineClassification, type CostLineFacts } from './cost-line-classification.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';

/**
 * §58M (VC-X-27; Entscheidung des Projektinhabers, 2026-11-04, M1, M2, M8): the create's checks of a cost line's
 * classification after the line was found, in §58B's order. Synthetic figures.
 */
const facts: CostLineFacts = {
  statementId: 'st-2027',
  status: 'CONFIRMED',
  supersededBy: null,
  periodFrom: day('2027-01-01'),
  periodUntil: day('2027-12-31'),
  propertyReferenceId: 'pr-p',
  position: 3,
  account: 'Instandsetzung Fassade',
  classification: 'NON_RECOVERABLE',
  unitShare: eur('2000.00'),
};
const maintenance = { taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', supersedes: null } as const;
const plan = (
  f: Partial<CostLineFacts> = {},
  r: Partial<Parameters<typeof planCostLineClassification>[2]> = {},
  registry = TAX_RULES,
  currentId: string | null = null,
) => planCostLineClassification({ ...facts, ...f }, currentId, { ...maintenance, ...r }, registry);

describe('the classification of a cost line (§58M): the checks in order', () => {
  it('a NON_RECOVERABLE line of a CONFIRMED statement classifies under DE_ANSCHAFFUNGSNAHE@1, storing its unit share', () => {
    expect(plan()).toEqual({
      kind: 'CLASSIFY',
      rule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
      treatmentRule: null,
      costLine: { unitShare: eur('2000.00'), itemized: false },
    });
    expect(plan({}, { taxCategory: 'NOT_RELEVANT', treatment: 'NOT_RELEVANT' })).toMatchObject({ kind: 'CLASSIFY' });
  });

  it('the line before the statement: RECOVERABLE, RESERVE and 0.00 not counted, then SUPERSEDED, DRAFT and VOID', () => {
    const reason = (f: Partial<CostLineFacts>) => (plan(f) as { reason?: string }).reason;
    expect(reason({ classification: 'RECOVERABLE', status: 'DRAFT' })).toBe('COST_LINE_NOT_NON_RECOVERABLE');
    expect(reason({ classification: 'RESERVE' })).toBe('COST_LINE_NOT_NON_RECOVERABLE');
    expect(reason({ unitShare: eur('0.00') })).toBe('COST_LINE_NOT_NON_RECOVERABLE');
    expect(plan({ status: 'SUPERSEDED', supersededBy: 'st-2027b' })).toEqual({
      kind: 'WEG_SOURCE_NOT_COUNTED',
      sourceType: 'WEG_STATEMENT_COST_LINE',
      reason: 'STATEMENT_SUPERSEDED',
      details: { supersededBy: 'st-2027b' },
    });
    expect(reason({ status: 'DRAFT' })).toBe('STATEMENT_NOT_CONFIRMED');
    expect(reason({ status: 'VOID' })).toBe('STATEMENT_NOT_CONFIRMED');
    expect(costLineNotCounted(facts)).toBeNull();
  });

  it('NO_APPLICABLE_RULE before 2004 and without hausgeldMaintenance; then the line and treatment of the rule', () => {
    expect(plan({ periodFrom: day('2003-01-01'), periodUntil: day('2003-12-31') })).toEqual({
      kind: 'NO_APPLICABLE_RULE',
      ruleCode: 'DE_ANSCHAFFUNGSNAHE',
      date: '2003-12-31',
    });
    const without = TAXATION_RULE_VERSIONS.map((v) =>
      v.ruleCode === 'DE_ANSCHAFFUNGSNAHE' ? { ...v, parameters: { ...(v.parameters as object), hausgeldMaintenance: undefined } } : v,
    );
    expect(plan({}, {}, new RuleRegistry(without))).toMatchObject({ kind: 'NO_APPLICABLE_RULE' });
    expect(plan({}, { taxCategory: 'WEG_SPENDING' })).toEqual({
      kind: 'TREATMENT_NOT_ALLOWED',
      categoryType: null,
      sourceType: 'WEG_STATEMENT_COST_LINE',
      // VC-X-56: the rule's lines hold MAINTENANCE/CAPITALIZED.
      allowed: ['DEDUCTIBLE', 'NOT_RELEVANT', 'CAPITALIZED'],
      taxCategories: ['MAINTENANCE', 'NOT_RELEVANT'],
    });
    expect(plan({}, { treatment: 'DISTRIBUTED_82B' })).toMatchObject({ kind: 'TREATMENT_NOT_ALLOWED' });
  });

  it('the net amount against the unit share (a credit by its absolute value), the performance around periodUntil, supersedes', () => {
    expect(plan({}, { netAmount: eur('2000.01') })).toMatchObject({ kind: 'NET_AMOUNT_EXCEEDS_GROSS' });
    expect(plan({ unitShare: eur('-500.00') }, { netAmount: eur('500.00') })).toMatchObject({ kind: 'CLASSIFY', costLine: { unitShare: eur('-500.00') } });
    expect(plan({ unitShare: eur('-500.00') }, { netAmount: eur('500.01') })).toMatchObject({ kind: 'NET_AMOUNT_EXCEEDS_GROSS' });
    expect(plan({}, { performance: performed('2030-12-31', '2031-01-01') })).toMatchObject({
      kind: 'PERFORMANCE_OUT_OF_RANGE',
      sourceDate: '2027-12-31',
      allowedUntil: '2030-12-31',
    });
    expect(plan({}, { performance: performed('2030-12-01', '2030-12-31') })).toMatchObject({ kind: 'CLASSIFY' });
    expect(plan({}, { performance: performed('2027-06-01', '2027-07-15', [['2027-06-30', '900.00']]) })).toEqual({ kind: 'PERFORMANCE_EVIDENCE_REQUIRED' });
    expect(plan({}, {}, TAX_RULES, 'c-1')).toEqual({ kind: 'CLASSIFICATION_EXISTS', currentClassificationId: 'c-1' });
  });
});

describe('VC-X-56 (§58M Amendment, item 3): MAINTENANCE/CAPITALIZED on the check, itemised, in the order of §58B', () => {
  const acq = { id: 'acq-q', propertyReferenceId: 'pr-p', status: 'CONFIRMED', transferDate: day('2026-03-15') };
  const capitalise = {
    treatment: 'CAPITALIZED',
    anschaffungsnaheAcquisitionId: 'acq-q',
    itemized: true,
    sourceReferences: ['Rechnung der Verwaltung'],
    performance: performed('2027-06-01', '2027-07-15'),
  } as const;
  const planWith = (f: Partial<CostLineFacts>, r: Partial<Parameters<typeof planCostLineClassification>[2]>, a: typeof acq | null = acq) =>
    planCostLineClassification({ ...facts, ...f }, null, { ...maintenance, ...r }, TAX_RULES, a);

  it('itemised with evidence and the link: CLASSIFY under the rule, treatmentRule DE_ANSCHAFFUNGSNAHE@1, itemized stored', () => {
    expect(planWith({}, capitalise)).toEqual({
      kind: 'CLASSIFY',
      rule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
      treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
      costLine: { unitShare: eur('2000.00'), itemized: true },
    });
    expect(planWith({}, { ...capitalise, performance: null })).toMatchObject({ kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE', reason: 'PERFORMANCE_REQUIRED' });
    // A deductible line may be itemised as well (the fact, no treatment).
    expect(planWith({}, { itemized: true, sourceReferences: ['Rechnung'] })).toMatchObject({
      kind: 'CLASSIFY',
      treatmentRule: null,
      costLine: { itemized: true },
    });
  });

  it('CAPITALIZED without the link is not the rule’s line (TREATMENT_NOT_ALLOWED); the line and treatment before the evidence', () => {
    expect(planWith({}, { ...capitalise, anschaffungsnaheAcquisitionId: null })).toMatchObject({ kind: 'TREATMENT_NOT_ALLOWED' });
    expect(planWith({}, { taxCategory: 'WEG_SPENDING', itemized: true, sourceReferences: [] })).toMatchObject({ kind: 'TREATMENT_NOT_ALLOWED' });
  });

  it('ITEMIZED_EVIDENCE_REQUIRED after the treatment and before the net amount', () => {
    expect(planWith({}, { ...capitalise, sourceReferences: [], netAmount: eur('2000.01') })).toEqual({ kind: 'ITEMIZED_EVIDENCE_REQUIRED' });
    expect(planWith({}, { itemized: true, sourceReferences: [] })).toEqual({ kind: 'ITEMIZED_EVIDENCE_REQUIRED' });
    expect(planWith({}, { ...capitalise, netAmount: eur('2000.01') })).toMatchObject({ kind: 'NET_AMOUNT_EXCEEDS_GROSS' });
  });

  it('not itemised: HAUSGELD_LINE_NOT_ITEMIZED after every reason a split has (another property first)', () => {
    expect(planWith({}, { ...capitalise, itemized: false })).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'HAUSGELD_LINE_NOT_ITEMIZED',
      acquisitionId: 'acq-q',
    });
    const elsewhere = planWith({}, { ...capitalise, itemized: false }, { ...acq, propertyReferenceId: 'pr-other' });
    expect(elsewhere).toMatchObject({ kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE' });
    expect((elsewhere as { reason: string }).reason).not.toBe('HAUSGELD_LINE_NOT_ITEMIZED');
  });

  it('a line across the window’s end with partialTreatment: the parts of VC-X-38 Part 2 (open question 5)', () => {
    const across = planWith(
      { statementId: 'st-2029', periodFrom: day('2029-01-01'), periodUntil: day('2029-12-31'), unitShare: eur('3000.00') },
      { ...capitalise, partialTreatment: true, performance: performed('2029-02-15', '2029-04-14', [['2029-03-15', '1500.00']]) },
    );
    expect(across).toMatchObject({ kind: 'CLASSIFY', treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 } });
    const parts = (across as { treatmentParts?: { treatment: string; amount: unknown }[] }).treatmentParts;
    expect(parts?.map((p) => [p.treatment, p.amount])).toEqual([
      ['CAPITALIZED', eur('1500.00')],
      ['DEDUCTIBLE', eur('1500.00')],
    ]);
  });
});
