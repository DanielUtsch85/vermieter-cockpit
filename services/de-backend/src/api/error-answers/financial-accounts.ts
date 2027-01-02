import type { FinancialAccountRefusal } from '../../application/index.js';
import { answer, type ErrorAnswer } from './answer.js';

type DetailsOf<R extends FinancialAccountRefusal['reason']> = Extract<FinancialAccountRefusal, { reason: R }>['details'];

/**
 * The answers to the FinancialAccount commands' and read's refusals (VC-X-142, #624 step 2, FinancialAccount area): the
 * only place of `api/financial-accounts.ts` with an HTTP status. One row per `FinancialAccountRefusal['reason']`, so a
 * reason without a row is a type error. Each row sends exactly today's answer (pinned whole by
 * `financial-account-refusals.e2e.test.ts`); a row names every field it sends, nothing else of `details` goes on the
 * wire. The not-found and idempotency texts are those of `ledger.ts` and `common.ts`, whose classes other modules still
 * throw.
 */
export const FINANCIAL_ACCOUNT_REFUSAL_ANSWERS: {
  readonly [R in FinancialAccountRefusal['reason']]: (details: DetailsOf<R>) => ErrorAnswer;
} = {
  FINANCIAL_ACCOUNT_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'FinancialAccount not found.', { financialAccountId: d.financialAccountId }),
  IDEMPOTENCY_CONFLICT: () => answer(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
};

/** The HTTP answer to a FinancialAccount refusal. */
export function financialAccountRefusalAnswer(refusal: FinancialAccountRefusal): ErrorAnswer {
  return (FINANCIAL_ACCOUNT_REFUSAL_ANSWERS[refusal.reason] as (details: FinancialAccountRefusal['details']) => ErrorAnswer)(refusal.details);
}
