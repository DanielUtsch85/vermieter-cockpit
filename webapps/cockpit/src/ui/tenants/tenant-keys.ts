import { realmKey } from '../../query';

/** Query keys of „Mieter“; MRE's lists live in the page's memory only (§37.10 rule 8), never in storage. */
export const tenantKeys = {
  list: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-tenants'),
  properties: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-properties'),
  history: (realmId: string, epoch: number, mreTenantId: string) => realmKey(realmId, epoch, 'rent-reconciliations', 'tenant-history', mreTenantId),
};
