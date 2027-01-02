/**
 * Why a FinancialAccount command or read is refused (VC-X-142, issue #624 step 2, FinancialAccount area): a value, not
 * an error class. The repository produces it, or `application/financial-accounts.ts` for the read; the application
 * passes it on unchanged; only the API's table (`api/error-answers/financial-accounts.ts`) turns a `reason` into an HTTP
 * answer. `details` may carry more than the answer sends; the table decides what goes on the wire.
 *
 * `FinancialAccountNotFoundError` stays a class for the other modules that name an account (bank import, transactions,
 * their amend and correction); this area no longer throws it.
 */
export type FinancialAccountRefusal =
  /** Unknown or of another Realm alike, so existence does not leak. The id as the command got it. */
  | { readonly reason: 'FINANCIAL_ACCOUNT_NOT_FOUND'; readonly details: { readonly financialAccountId: string } }
  /** Same `Idempotency-Key`, different payload (api-design.md §29.1). */
  | { readonly reason: 'IDEMPOTENCY_CONFLICT'; readonly details: Record<string, never> };

/** What a FinancialAccount use case answers: its value, or the refusal. */
export type FinancialAccountResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: FinancialAccountRefusal };

/** A repository outcome's refusal. */
export interface FinancialAccountRefused {
  readonly kind: 'REFUSED';
  readonly refusal: FinancialAccountRefusal;
}

export const accountRefused = (refusal: FinancialAccountRefusal): FinancialAccountRefused => ({ kind: 'REFUSED', refusal });
