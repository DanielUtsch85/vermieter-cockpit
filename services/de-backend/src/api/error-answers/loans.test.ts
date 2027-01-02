import { describe, expect, it } from 'vitest';
import type { LoanRefusal } from '../../application/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { LOAN_REFUSAL_ANSWERS, loanRefusalAnswer } from './loans.js';

/**
 * VC-X-142 (#624 step 2): the table covers every reason (the mapped type does it at compile time; `SAMPLES` is keyed by
 * the reason too, so a new reason needs a sample here), and each reason keeps its status and code. The whole answers
 * over HTTP are pinned by `loan-refusals.e2e.test.ts`.
 */
const L = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const SAMPLES: { readonly [R in LoanRefusal['reason']]: readonly [Extract<LoanRefusal, { reason: R }>['details'], number, string] } = {
  LOAN_NOT_FOUND: [{ loanId: L }, 404, 'NOT_FOUND'],
  PARTY_NOT_FOUND: [{ partyId: L }, 404, 'NOT_FOUND'],
  ACQUISITION_NOT_FOUND: [{ acquisitionId: L }, 404, 'NOT_FOUND'],
  PARTY_INACTIVE: [{ partyId: L }, 422, 'PARTY_INACTIVE'],
  IDEMPOTENCY_CONFLICT: [{}, 409, 'CONFLICT'],
  LOAN_NOT_ACTIVE: [{ loanId: L, status: 'VOID' }, 409, 'CONFLICT'],
  LOAN_FIELDS_INVALID: [{ fields: [{ field: 'maturityDate', code: 'NOT_AFTER_DISBURSEMENT' }] }, 400, 'VALIDATION_ERROR'],
  VERSION_CONFLICT: [{ expectedVersions: [1], currentVersion: 2 }, 412, 'VERSION_CONFLICT'],
  LOAN_CLOSED: [{ loanId: L }, 409, 'CONFLICT'],
  LOAN_HAS_SPLITS: [{ loanId: L, transactionIds: ['t'] }, 409, 'CONFLICT'],
  LOAN_REFINANCES: [{ loanId: L, loanIds: ['l'] }, 409, 'CONFLICT'],
  CLOSING_BEFORE_DEBT: [{ debtFrom: '2027-01-01' as BusinessDate }, 422, 'CLOSING_BEFORE_DEBT'],
  REFINANCING_LOAN_NOT_FOUND: [{ refinancedByLoanId: L }, 404, 'NOT_FOUND'],
  REFINANCING_LOAN_NOT_ACTIVE: [{ status: 'CLOSED' }, 422, 'REFINANCING_LOAN_NOT_ACTIVE'],
  SPLITS_AFTER_CLOSING: [{ transactionIds: ['t'] }, 409, 'CONFLICT'],
  REMAINING_DEBT_NOT_ZERO: [{ actual: -1n }, 409, 'CONFLICT'],
};

describe('Loan refusal table (api/error-answers/loans.ts)', () => {
  it('has exactly one row per reason, and the samples cover the same reasons', () => {
    expect(Object.keys(LOAN_REFUSAL_ANSWERS).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s → its status and code', (reason, [details, status, code]) => {
    const answer = loanRefusalAnswer({ reason, details } as LoanRefusal);
    expect([answer.status, answer.code]).toEqual([status, code]);
    expect(answer.headers).toBeUndefined();
  });

  it('details beyond the wire answer stay internal (owner condition 4)', () => {
    expect(loanRefusalAnswer({ reason: 'LOAN_NOT_ACTIVE', details: { loanId: L, status: 'CLOSED' } }).details).toEqual({
      reason: 'LOAN_NOT_ACTIVE',
      status: 'CLOSED',
    });
    expect(loanRefusalAnswer({ reason: 'LOAN_HAS_SPLITS', details: { loanId: L, transactionIds: ['t'] } }).details).toEqual({
      reason: 'LOAN_HAS_SPLITS',
      transactionIds: ['t'],
    });
    expect(loanRefusalAnswer({ reason: 'LOAN_REFINANCES', details: { loanId: L, loanIds: ['l'] } }).details).toEqual({
      reason: 'LOAN_REFINANCES',
      loanIds: ['l'],
    });
    expect(loanRefusalAnswer({ reason: 'IDEMPOTENCY_CONFLICT', details: {} })).not.toHaveProperty('details');
  });
});
