import { describe, expect, it } from 'vitest';
import { PROPERTY } from '../transactions/fixtures.test-support';
import { BANK, KAI, NORA } from './fixtures.test-support';
import {
  checkAllocation,
  checkLoan,
  checkTerms,
  EMPTY_ALLOCATION_FORM,
  EMPTY_LOAN_FORM,
  EMPTY_TERMS_FORM,
  lines,
  parseRateInput,
  parseShareInput,
  type LoanForm,
  type TermsForm,
} from './loan-draft';
import { DEFAULT_LOAN_PAGE_SIZE, loanParamsFromForm, readLoanListParams, toLoanApiQuery, toLoanSearch, withLoanPage } from './loan-list-params';

/**
 * The forms of step F1 (Issue #409) as pure functions: only what a form can know is checked, amounts become the API's
 * decimal strings, rates and shares stay strings; no float and no sum (ui-guide.md §5.2). Synthetic values only.
 */

const LOAN_FORM: LoanForm = {
  ...EMPTY_LOAN_FORM,
  lenderPartyId: BANK,
  borrowerPartyIds: [NORA, KAI],
  principal: '250.000,00',
  startDate: '2026-01-15',
};

describe('checkLoan (api-design.md §41.1)', () => {
  it('the minimal form is the minimal body: optional fields left empty are not sent at all', () => {
    expect(checkLoan(LOAN_FORM)).toEqual({
      ok: true,
      body: { lenderPartyId: BANK, borrowerPartyIds: [NORA, KAI], principalOriginal: { amount: '250000.00', currency: 'EUR' }, startDate: '2026-01-15' },
    });
  });

  it('every optional field is trimmed and sent when given; Nachweise are one per non-empty line', () => {
    const result = checkLoan({
      ...LOAN_FORM,
      principal: ' 1234,5 ',
      disbursementDate: '2026-02-01',
      maturityDate: '2046-01-31',
      contractNumber: '  TB-1  ',
      acquisitionId: KAI,
      sourceReferences: ' Vertrag A \n\n  Vertrag B',
      notes: ' Notiz ',
    });
    expect(result).toEqual({
      ok: true,
      body: {
        lenderPartyId: BANK,
        borrowerPartyIds: [NORA, KAI],
        principalOriginal: { amount: '1234.50', currency: 'EUR' },
        startDate: '2026-01-15',
        disbursementDate: '2026-02-01',
        maturityDate: '2046-01-31',
        contractNumber: 'TB-1',
        acquisitionId: KAI,
        sourceReferences: ['Vertrag A', 'Vertrag B'],
        notes: 'Notiz',
      },
    });
  });

  it('what the form can know is a problem; the date order is left to the server', () => {
    expect(checkLoan(EMPTY_LOAN_FORM)).toEqual({ ok: false, problems: ['LENDER_MISSING', 'BORROWER_MISSING', 'PRINCIPAL_MISSING', 'START_DATE_MISSING'] });
    expect(checkLoan({ ...LOAN_FORM, borrowerPartyIds: [BANK] })).toEqual({ ok: false, problems: ['LENDER_IS_BORROWER'] });
    expect(checkLoan({ ...LOAN_FORM, principal: '1.234' })).toEqual({ ok: false, problems: ['PRINCIPAL_INVALID'] });
    expect(checkLoan({ ...LOAN_FORM, principal: '0,00' })).toEqual({ ok: false, problems: ['PRINCIPAL_NOT_POSITIVE'] });
    expect(checkLoan({ ...LOAN_FORM, principal: '-5' })).toEqual({ ok: false, problems: ['PRINCIPAL_INVALID'] });
    expect(checkLoan({ ...LOAN_FORM, disbursementDate: '1.2.2026', maturityDate: 'x' })).toEqual({
      ok: false,
      problems: ['DISBURSEMENT_DATE_INVALID', 'MATURITY_DATE_INVALID'],
    });
    expect(checkLoan({ ...LOAN_FORM, disbursementDate: '2025-01-01' }).ok).toBe(true);
  });

  it('the limits: 20 borrowers, 100 characters of contract number, 10 Nachweise of 500, 2000 of notes', () => {
    const ids = Array.from({ length: 21 }, (_, i) => `id-${i}`);
    expect(checkLoan({ ...LOAN_FORM, borrowerPartyIds: ids })).toEqual({ ok: false, problems: ['TOO_MANY_BORROWERS'] });
    expect(checkLoan({ ...LOAN_FORM, borrowerPartyIds: ids.slice(1) }).ok).toBe(true);
    expect(checkLoan({ ...LOAN_FORM, contractNumber: 'x'.repeat(101) })).toEqual({ ok: false, problems: ['CONTRACT_NUMBER_TOO_LONG'] });
    expect(checkLoan({ ...LOAN_FORM, contractNumber: 'x'.repeat(100) }).ok).toBe(true);
    expect(checkLoan({ ...LOAN_FORM, sourceReferences: Array.from({ length: 11 }, (_, i) => `N${i}`).join('\n') })).toEqual({
      ok: false,
      problems: ['TOO_MANY_REFERENCES'],
    });
    expect(checkLoan({ ...LOAN_FORM, sourceReferences: 'x'.repeat(501) })).toEqual({ ok: false, problems: ['REFERENCE_TOO_LONG'] });
    expect(checkLoan({ ...LOAN_FORM, notes: 'x'.repeat(2001) })).toEqual({ ok: false, problems: ['NOTES_TOO_LONG'] });
    expect(checkLoan({ ...LOAN_FORM, notes: 'x'.repeat(2000) }).ok).toBe(true);
  });

  it('18 integer digits stay exact (no float); 19 are too large', () => {
    const result = checkLoan({ ...LOAN_FORM, principal: '999999999999999999,99' });
    expect(result.ok && result.body.principalOriginal.amount).toBe('999999999999999999.99');
    expect(checkLoan({ ...LOAN_FORM, principal: '1000000000000000000' })).toEqual({ ok: false, problems: ['PRINCIPAL_INVALID'] });
  });
});

const TERMS_FORM: TermsForm = {
  ...EMPTY_TERMS_FORM,
  validFrom: '2026-02-01',
  interestRate: '3,45',
  scheduledPayment: '1.135,42',
  firstPaymentDate: '2026-02-28',
};

describe('checkTerms (api-design.md §41.2)', () => {
  it('an annuity: rate as a decimal string, the payment as money, the interval as a JSON integer', () => {
    expect(checkTerms(TERMS_FORM, false)).toEqual({
      ok: true,
      body: {
        validFrom: '2026-02-01',
        interestRate: '3.45',
        repaymentModel: 'ANNUITY',
        scheduledPayment: { amount: '1135.42', currency: 'EUR' },
        firstPaymentDate: '2026-02-28',
        paymentIntervalMonths: 1,
      },
    });
  });

  it('interest only sends no payment, whatever is typed; a quarterly interval is 3', () => {
    const result = checkTerms({ ...TERMS_FORM, repaymentModel: 'INTEREST_ONLY', scheduledPayment: 'x', paymentIntervalMonths: 3 }, false);
    expect(result.ok && result.body).toEqual({
      validFrom: '2026-02-01',
      interestRate: '3.45',
      repaymentModel: 'INTEREST_ONLY',
      firstPaymentDate: '2026-02-28',
      paymentIntervalMonths: 3,
    });
  });

  it('principalAtStart only for a follow-up period; the optional fields when given', () => {
    const form = {
      ...TERMS_FORM,
      principalAtStart: '180.000,00',
      fixedRateUntil: '2036-01-31',
      initialRepaymentRate: '2',
      specialRepaymentLimit: '0',
      notes: ' n ',
    };
    expect(checkTerms(form, false).ok && (checkTerms(form, false) as { body: Record<string, unknown> }).body['principalAtStart']).toBeUndefined();
    const followUp = checkTerms(form, true);
    expect(followUp.ok && followUp.body).toMatchObject({
      principalAtStart: { amount: '180000.00', currency: 'EUR' },
      fixedRateUntil: '2036-01-31',
      initialRepaymentRate: '2',
      specialRepaymentLimit: { amount: '0.00', currency: 'EUR' },
      notes: 'n',
    });
    expect(checkTerms({ ...form, principalAtStart: '0' }, true)).toEqual({ ok: false, problems: ['PRINCIPAL_AT_START_NOT_POSITIVE'] });
  });

  it('the problems the form can know', () => {
    expect(checkTerms(EMPTY_TERMS_FORM, false)).toEqual({
      ok: false,
      problems: ['VALID_FROM_MISSING', 'RATE_MISSING', 'PAYMENT_MISSING', 'FIRST_PAYMENT_MISSING'],
    });
    expect(checkTerms({ ...TERMS_FORM, interestRate: '3,4567' }, false)).toEqual({ ok: false, problems: ['RATE_TOO_MANY_DECIMALS'] });
    expect(checkTerms({ ...TERMS_FORM, interestRate: '100' }, false)).toEqual({ ok: false, problems: ['RATE_OUT_OF_RANGE'] });
    expect(checkTerms({ ...TERMS_FORM, interestRate: '3,4 %' }, false)).toEqual({ ok: false, problems: ['RATE_INVALID'] });
    expect(checkTerms({ ...TERMS_FORM, scheduledPayment: '0' }, false)).toEqual({ ok: false, problems: ['PAYMENT_NOT_POSITIVE'] });
    expect(checkTerms({ ...TERMS_FORM, initialRepaymentRate: 'zwei', specialRepaymentLimit: '1.0' }, false)).toEqual({
      ok: false,
      problems: ['INITIAL_RATE_INVALID', 'SPECIAL_LIMIT_INVALID'],
    });
  });
});

describe('parseRateInput: a rate as typed to the API string, pure string work', () => {
  it.each([
    ['3,45', '3.45'],
    ['3.45', '3.45'],
    ['0', '0'],
    ['07,5', '7.5'],
    ['99,999', '99.999'],
    [' 4 ', '4'],
  ])('%s is %s', (input, rate) => {
    expect(parseRateInput(input)).toEqual({ ok: true, rate });
  });

  it.each([
    ['', 'INVALID'],
    ['3,', 'INVALID'],
    ['-1', 'INVALID'],
    ['1e2', 'INVALID'],
    ['3,4567', 'DECIMALS'],
    ['100', 'RANGE'],
  ])('%s is refused (%s)', (input, problem) => {
    expect(parseRateInput(input)).toEqual({ ok: false, problem });
  });
});

describe('checkAllocation (api-design.md §41.3, §58V)', () => {
  const FORM = { ...EMPTY_ALLOCATION_FORM, validFrom: '2026-02-01', rows: [{ propertyReferenceId: PROPERTY, share: ' 1 / 1 ' }] };

  it('a MANUAL set: shares as typed without spaces, never reduced or summed in the browser', () => {
    expect(checkAllocation(FORM)).toEqual({
      ok: true,
      body: { validFrom: '2026-02-01', basis: 'MANUAL', allocations: [{ propertyReferenceId: PROPERTY, share: '1/1' }] },
    });
    const unsummed = checkAllocation({
      ...FORM,
      rows: [
        { propertyReferenceId: PROPERTY, share: '2/4' },
        { propertyReferenceId: KAI, share: '2/3' },
      ],
    });
    expect(unsummed.ok && unsummed.body.allocations).toEqual([
      { propertyReferenceId: PROPERTY, share: '2/4' },
      { propertyReferenceId: KAI, share: '2/3' },
    ]);
  });

  it('a part outside letting needs its evidence; evidence alone is allowed', () => {
    expect(checkAllocation({ ...FORM, outsideLetting: '1/5' })).toEqual({ ok: false, problems: ['EVIDENCE_MISSING'] });
    const both = checkAllocation({ ...FORM, outsideLetting: '1/5', useEvidence: 'Beleg A\nBeleg B', notes: 'x' });
    expect(both.ok && both.body).toMatchObject({ outsideLetting: { share: '1/5' }, useEvidence: ['Beleg A', 'Beleg B'], notes: 'x' });
    const evidence = checkAllocation({ ...FORM, useEvidence: 'Beleg' });
    expect(evidence.ok && evidence.body).toMatchObject({ useEvidence: ['Beleg'] });
    expect(evidence.ok && evidence.body).not.toHaveProperty('outsideLetting');
  });

  it('the problems the form can know', () => {
    expect(checkAllocation(EMPTY_ALLOCATION_FORM)).toEqual({ ok: false, problems: ['VALID_FROM_MISSING', 'ROW_PROPERTY_MISSING', 'ROW_SHARE_INVALID'] });
    expect(checkAllocation({ ...FORM, outsideLetting: '0,2' })).toEqual({ ok: false, problems: ['OUTSIDE_SHARE_INVALID', 'EVIDENCE_MISSING'] });
    const many = Array.from({ length: 51 }, () => ({ propertyReferenceId: PROPERTY, share: '1/51' }));
    expect(checkAllocation({ ...FORM, rows: many })).toEqual({ ok: false, problems: ['TOO_MANY_ROWS'] });
  });

  it.each([['1/2'], ['3 / 10'], ['10000/10000'], ['123456789/123456789']])('%s is a share', (input) => {
    expect(parseShareInput(input)).toBe(input.replace(/\s/g, ''));
  });

  it.each([['0/1'], ['1/0'], ['0,5'], ['1/2/3'], ['-1/2'], ['1/'], ['1234567890/1']])('%s is no share', (input) => {
    expect(parseShareInput(input)).toBeUndefined();
  });

  it('lines drops empty ones and trims', () => {
    expect(lines(' a \n\n b\r\n')).toEqual(['a', 'b']);
  });
});

describe('the Loan list in the URL (ui-guide.md §3.2; api-design.md §41.1)', () => {
  it('only the supported names are read and sent, the first of each; defaults stay out of the URL', () => {
    const params = readLoanListParams(`?status=ACTIVE&status=VOID&partyId=${BANK}&q=Bank&page=2&acquisitionId=`);
    expect(params).toEqual({ filters: { status: 'ACTIVE', partyId: BANK }, page: '2', pageSize: DEFAULT_LOAN_PAGE_SIZE });
    expect(toLoanApiQuery(params)).toEqual({ status: 'ACTIVE', partyId: BANK, page: '2', pageSize: '50' });
    expect(toLoanSearch(params)).toBe(`?status=ACTIVE&partyId=${BANK}&page=2`);
    expect(toLoanSearch(withLoanPage(params, 1))).toBe(`?status=ACTIVE&partyId=${BANK}`);
    expect(toLoanSearch(readLoanListParams(''))).toBe('');
  });

  it('a submitted filter starts on page 1 and keeps the page size', () => {
    expect(
      loanParamsFromForm(
        [
          ['status', 'VOID'],
          ['partyId', ''],
          ['page', '4'],
        ],
        '100',
      ),
    ).toEqual({ filters: { status: 'VOID' }, page: '1', pageSize: '100' });
  });
});
