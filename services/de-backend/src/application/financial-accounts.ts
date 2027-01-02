import {
  createFingerprint,
  type AccountType,
  type FinancialAccount,
  type FinancialAccountFilter,
  type FinancialAccountId,
  type FinancialAccountPage,
  type FinancialAccountRepository,
  type FinancialAccountResult,
} from '../domains/ledger/index.js';
import type { CurrencyCode } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';

/**
 * FinancialAccount commands (api-design.md §29, backlog VC-1-03). The account
 * is created in the caller's verified Realm; input arrives validated and
 * normalized from the API boundary.
 *
 * A refusal is a value (VC-X-142, #624 step 2, FinancialAccount area): create,
 * read and close answer a `FinancialAccountResult`, the `FinancialAccountRefusal`
 * exactly as the repository or this file made it; no error class per reason, no
 * HTTP here (`api/error-answers/financial-accounts.ts`).
 */

/**
 * The FinancialAccount is unknown or of another Realm (→ 404). Not thrown by
 * this file any more (it returns `FINANCIAL_ACCOUNT_NOT_FOUND`); kept for the
 * other paths that name an account (bank import, transactions, their amend and
 * correction).
 */
export class FinancialAccountNotFoundError extends Error {
  override readonly name = 'FinancialAccountNotFoundError';

  constructor(readonly financialAccountId: string) {
    super(`FinancialAccount ${financialAccountId} not found`);
  }
}

export interface CreateFinancialAccountInput {
  readonly principal: RealmPrincipal;
  readonly accountType: AccountType;
  readonly displayName: string;
  readonly currency: CurrencyCode;
  /** Normalized IBAN or null. */
  readonly iban: string | null;
  readonly idempotencyKey?: string;
}

export interface CreateFinancialAccountResult {
  readonly account: FinancialAccount;
  /** true when an earlier request with the same key and payload created it. */
  readonly replayed: boolean;
}

export type CreateFinancialAccount = (input: CreateFinancialAccountInput) => Promise<FinancialAccountResult<CreateFinancialAccountResult>>;

export function createFinancialAccount(deps: { readonly repository: FinancialAccountRepository }): CreateFinancialAccount {
  return async ({ principal, idempotencyKey, ...fields }) => {
    const account = { mreRealmId: principal.mreRealmId, ...fields };
    const outcome = await deps.repository.create(
      account,
      { actorType: 'USER', actorId: principal.email },
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: createFingerprint(account) },
    );
    if (outcome.kind === 'REFUSED') return { ok: false, refusal: outcome.refusal };
    return { ok: true, value: { account: outcome.account, replayed: outcome.kind === 'REPLAYED' } };
  };
}

export interface CloseFinancialAccountInput {
  readonly principal: RealmPrincipal;
  readonly financialAccountId: string;
}

export type CloseFinancialAccount = (input: CloseFinancialAccountInput) => Promise<FinancialAccountResult<FinancialAccount>>;

export function closeFinancialAccount(deps: { readonly repository: FinancialAccountRepository; readonly now?: () => Date }): CloseFinancialAccount {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, financialAccountId }) => {
    const outcome = await deps.repository.close(financialAccountId as FinancialAccountId, principal.mreRealmId, now(), {
      actorType: 'USER',
      actorId: principal.email,
    });
    // Unknown and other-Realm accounts look the same, so existence does not leak (the repository's refusal).
    return outcome.kind === 'REFUSED' ? { ok: false, refusal: outcome.refusal } : { ok: true, value: outcome.account };
  };
}

export type GetFinancialAccount = (input: {
  readonly principal: RealmPrincipal;
  readonly financialAccountId: string;
}) => Promise<FinancialAccountResult<FinancialAccount>>;

/** api-design.md §29.3. */
export function getFinancialAccount(deps: { readonly repository: FinancialAccountRepository }): GetFinancialAccount {
  return async ({ principal, financialAccountId }) => {
    const account = await deps.repository.findById(financialAccountId, principal.mreRealmId);
    // Unknown and other-Realm accounts look the same, so existence does not leak.
    if (account === undefined) return { ok: false, refusal: { reason: 'FINANCIAL_ACCOUNT_NOT_FOUND', details: { financialAccountId } } };
    return { ok: true, value: account };
  };
}

export type ListFinancialAccounts = (input: {
  readonly principal: RealmPrincipal;
  readonly filter: FinancialAccountFilter;
  readonly page: { readonly page: number; readonly pageSize: number };
}) => Promise<FinancialAccountPage>;

/** api-design.md §29.3: the caller's Realm only. */
export function listFinancialAccounts(deps: { readonly repository: FinancialAccountRepository }): ListFinancialAccounts {
  return ({ principal, filter, page }) => deps.repository.list(principal.mreRealmId, filter, page);
}
