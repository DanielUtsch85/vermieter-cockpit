import { describe, expect, it } from 'vitest';
import type { FinancialAccountRefusal } from '../../application/index.js';
import { FINANCIAL_ACCOUNT_REFUSAL_ANSWERS, financialAccountRefusalAnswer } from './financial-accounts.js';

/**
 * VC-X-142 (#624 step 2, FinancialAccount area): the table covers every reason (the mapped type does it at compile time;
 * `SAMPLES` is keyed by the reason too, so a new reason needs a sample here), and each reason keeps its status and code.
 * The whole answers over HTTP are pinned by `financial-account-refusals.e2e.test.ts`.
 */
const A = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const SAMPLES: {
  readonly [K in FinancialAccountRefusal['reason']]: readonly [Extract<FinancialAccountRefusal, { reason: K }>['details'], number, string];
} = {
  FINANCIAL_ACCOUNT_NOT_FOUND: [{ financialAccountId: A }, 404, 'NOT_FOUND'],
  IDEMPOTENCY_CONFLICT: [{}, 409, 'CONFLICT'],
};

describe('FinancialAccount refusal table (api/error-answers/financial-accounts.ts)', () => {
  it('has exactly one row per reason, and the samples cover the same reasons', () => {
    expect(Object.keys(FINANCIAL_ACCOUNT_REFUSAL_ANSWERS).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s → its status and code, no headers', (reason, [details, status, code]) => {
    const answer = financialAccountRefusalAnswer({ reason, details } as FinancialAccountRefusal);
    expect([answer.status, answer.code]).toEqual([status, code]);
    expect(answer.headers).toBeUndefined();
  });

  it('details beyond the wire answer stay internal (owner condition 4)', () => {
    // A field a row does not name is not sent, whatever a producer puts into `details`.
    const withExtra = (refusal: FinancialAccountRefusal) =>
      financialAccountRefusalAnswer({ ...refusal, details: { ...refusal.details, internal: 'x' } } as unknown as FinancialAccountRefusal).details;
    expect(withExtra({ reason: 'FINANCIAL_ACCOUNT_NOT_FOUND', details: { financialAccountId: A } })).toEqual({ financialAccountId: A });
    expect(withExtra({ reason: 'IDEMPOTENCY_CONFLICT', details: {} })).toBeUndefined();
  });
});
