import { realmKey } from '../../query';

/** Query keys of „Mieter“; MRE's lists live in the page's memory only (§37.10 rule 8), never in storage. */
export const tenantKeys = {
  list: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-tenants'),
  properties: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-properties'),
  history: (realmId: string, epoch: number, mreTenantId: string) => realmKey(realmId, epoch, 'rent-reconciliations', 'tenant-history', mreTenantId),
  /** The lease editor's read (§37.13 rule 4): never shared, read fresh each time the editor opens. */
  lease: (realmId: string, epoch: number, mreTenantId: string) => realmKey(realmId, epoch, 'mre-tenant-lease', mreTenantId),
  /** Every read of the open drifts, the overview's count included (`openTaskKeys.leaseDrift`): a change or „geprüft“ invalidates them all. */
  drifts: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'mre-lease-drifts'),
  tenantDrifts: (realmId: string, epoch: number, mreTenantId: string) => realmKey(realmId, epoch, 'mre-lease-drifts', 'tenant', mreTenantId),
};
