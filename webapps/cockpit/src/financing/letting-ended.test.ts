import { describe, expect, it } from 'vitest';
import { PROPERTY } from '../transactions/fixtures.test-support';
import { allocationSet, LETTING_END, lettingEndedProposal, PROPERTY_2 } from './fixtures.test-support';
import { complement, prefillFrom, proposed, ratioPercent, setBefore } from './letting-ended';
import { checkAllocation, EMPTY_ALLOCATION_FORM } from './loan-draft';

/**
 * VC-X-121 rules 2 and 3 as pure functions (api-design.md financing amendment of 2026-12-23): the ratio shown, the prefill
 * of decided question 3, and the body of a set wholly outside letting (decided question 4). The section's example with
 * synthetic figures: Case A `1/1`, Case B `1/6`, Case C fully repayable.
 */

const alone = allocationSet({ allocations: [{ propertyReferenceId: PROPERTY, share: '1/1', acquisitionId: null }] });
const money = (amount: string) => ({ amount, currency: 'EUR' });
const caseA = lettingEndedProposal({
  proposal: { asOf: LETTING_END, usableProceeds: money('150000.00'), notRepayableDebt: money('30000.00'), continuedDebt: money('30000.00'), ratio: '1/1' },
});
const caseB = lettingEndedProposal();
const caseC = lettingEndedProposal({
  proposal: { asOf: LETTING_END, usableProceeds: money('200000.00'), notRepayableDebt: money('0.00'), continuedDebt: money('180000.00'), ratio: null },
});

describe('the ratio as shown (rule 2)', () => {
  it('a fraction with its percentage to two places, half up; the complement exactly', () => {
    expect(ratioPercent('1/6')).toBe('16,67 %');
    expect(ratioPercent('1/1')).toBe('100,00 %');
    expect(ratioPercent('1/8')).toBe('12,50 %');
    expect(ratioPercent('2/3')).toBe('66,67 %');
    expect(ratioPercent('x')).toBeUndefined();
    expect(complement('1/6')).toBe('5/6');
    expect(complement('1/1')).toBeUndefined();
  });

  it('what is proposed: a ratio, fully repayable, or nothing', () => {
    expect(proposed(caseB)).toEqual({ kind: 'RATIO', ratio: '1/6' });
    expect(proposed(caseC)).toEqual({ kind: 'FULLY_REPAYABLE' });
    expect(proposed(lettingEndedProposal({ proposal: null }))).toEqual({ kind: 'NONE' });
  });
});

describe('the prefill of the set (decided question 3)', () => {
  it('Case B → the object 1/6, outside 5/6; Case A → 1/1; Case C → wholly outside; always from the end of letting', () => {
    expect(prefillFrom(caseB, [alone])).toEqual({
      form: { ...EMPTY_ALLOCATION_FORM, validFrom: LETTING_END, rows: [{ propertyReferenceId: PROPERTY, share: '1/6' }], outsideLetting: '5/6' },
      ready: true,
    });
    expect(prefillFrom(caseA, [alone]).form).toMatchObject({ rows: [{ propertyReferenceId: PROPERTY, share: '1/1' }], outsideLetting: '' });
    expect(prefillFrom(caseC, [alone])).toEqual({ form: { ...EMPTY_ALLOCATION_FORM, validFrom: LETTING_END, mode: 'WHOLLY_OUTSIDE' }, ready: true });
  });

  it('only when the set before the end names this object alone and nothing outside letting; otherwise the date only', () => {
    const dateOnly = { form: { ...EMPTY_ALLOCATION_FORM, validFrom: LETTING_END }, ready: false };
    expect(prefillFrom(caseB, [allocationSet()])).toEqual(dateOnly);
    expect(prefillFrom(caseB, [{ ...alone, outsideLetting: { share: '1/5' }, useEvidence: ['x'] }])).toEqual(dateOnly);
    expect(prefillFrom(caseB, [{ ...alone, allocations: [{ propertyReferenceId: PROPERTY_2, share: '1/1', acquisitionId: null }] }])).toEqual(dateOnly);
    expect(prefillFrom(caseC, [allocationSet()])).toEqual(dateOnly);
    expect(prefillFrom(caseB, [])).toEqual(dateOnly);
    expect(prefillFrom(lettingEndedProposal({ proposal: null }), [alone])).toEqual(dateOnly);
  });

  it('the set before the end is the last VALID one that begins before it', () => {
    const later = { ...allocationSet(), allocationSetId: 'later', validFrom: '2027-01-01' };
    const voided = { ...alone, allocationSetId: 'void', validFrom: '2027-06-01', status: 'VOID' as const };
    const fromEnd = { ...alone, allocationSetId: 'end', validFrom: LETTING_END };
    expect(setBefore([alone, later, voided, fromEnd], LETTING_END)?.allocationSetId).toBe('later');
    expect(prefillFrom(caseB, [later, alone]).ready).toBe(false);
  });
});

describe('a set wholly outside letting (decided question 4)', () => {
  const whole = { ...EMPTY_ALLOCATION_FORM, mode: 'WHOLLY_OUTSIDE' as const, validFrom: LETTING_END, useEvidence: 'Notarvertrag (synthetisch)\n' };

  it('exactly wholeOutsideBody: no rows, 1/1 outside, the evidence; lettingEnd only with „Selbstnutzung“', () => {
    expect(checkAllocation(whole)).toEqual({
      ok: true,
      body: { validFrom: LETTING_END, basis: 'MANUAL', allocations: [], outsideLetting: { share: '1/1' }, useEvidence: ['Notarvertrag (synthetisch)'] },
    });
    expect(checkAllocation({ ...whole, selfUse: true, notes: ' Hinweis ' })).toEqual({
      ok: true,
      body: {
        validFrom: LETTING_END,
        basis: 'MANUAL',
        allocations: [],
        outsideLetting: { share: '1/1' },
        useEvidence: ['Notarvertrag (synthetisch)'],
        lettingEnd: 'SELF_USE',
        notes: 'Hinweis',
      },
    });
  });

  it('the rows and the outside share of the other choice are not sent; the evidence is required', () => {
    const typed = { ...whole, rows: [{ propertyReferenceId: PROPERTY, share: '1/2' }], outsideLetting: '1/2' };
    expect(checkAllocation(typed)).toMatchObject({ ok: true, body: { allocations: [], outsideLetting: { share: '1/1' } } });
    expect(checkAllocation({ ...whole, useEvidence: ' ' })).toEqual({ ok: false, problems: ['EVIDENCE_MISSING'] });
    expect(checkAllocation({ ...whole, validFrom: '' })).toEqual({ ok: false, problems: ['VALID_FROM_MISSING'] });
    // The other choice keeps §41.3's body; „Selbstnutzung“ there sends nothing.
    expect(checkAllocation({ ...typed, mode: 'ROWS', selfUse: true, useEvidence: 'x' })).toEqual({
      ok: true,
      body: {
        validFrom: LETTING_END,
        basis: 'MANUAL',
        allocations: [{ propertyReferenceId: PROPERTY, share: '1/2' }],
        outsideLetting: { share: '1/2' },
        useEvidence: ['x'],
      },
    });
  });
});
