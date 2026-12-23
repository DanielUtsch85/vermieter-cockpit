import type { FinancialAccountDto, PageDto } from '../../api/transactions';
import type { MreTenant } from '../../api/tenants';
import type { Loadable } from '../RealmChoice';

/**
 * What names a deposit's ids in „Kautionen“ (VC-X-125 rules 2–4): the Tenants from MRE, read in the browser (DE stores no
 * tenant names, as in the area „Mieter“), and the Realm's accounts (the Kautionskonto). Each is read once per page.
 */
export interface DepositNames {
  readonly tenants: Loadable<readonly MreTenant[]>;
  readonly accounts: Loadable<PageDto<FinancialAccountDto>>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The Tenant's name from MRE; undefined while MRE cannot be read or has no such Tenant (edge case 1). */
export function tenantName(names: DepositNames, mreTenantId: string): string | undefined {
  if (names.tenants.status !== 'success') return undefined;
  const tenant = names.tenants.data.find((t) => t.id === mreTenantId);
  return tenant === undefined || tenant.name === '' ? undefined : tenant.name;
}

/** „{Name}“, or „Mieter {id}“ where MRE names none (rule 2). */
export const tenantText = (names: DepositNames, mreTenantId: string): string => tenantName(names, mreTenantId) ?? `Mieter ${mreTenantId}`;

/** The account's display name; undefined while the accounts are not read or the id is unknown. */
export function accountName(names: DepositNames, financialAccountId: string): string | undefined {
  if (names.accounts.status !== 'success') return undefined;
  return names.accounts.data.items.find((a) => same(a.financialAccountId, financialAccountId))?.displayName;
}

/** The Realm's Kautionskonten (rule 4: only `SECURITY_DEPOSIT` accounts are offered), open ones and the given one. */
export function depositAccounts(names: DepositNames, keep?: string | null): readonly FinancialAccountDto[] {
  if (names.accounts.status !== 'success') return [];
  return names.accounts.data.items.filter(
    (a) => a.accountType === 'SECURITY_DEPOSIT' && (a.status === 'OPEN' || (keep !== undefined && keep !== null && same(a.financialAccountId, keep))),
  );
}
