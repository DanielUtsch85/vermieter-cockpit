import { useQuery } from '@tanstack/react-query';
import type { DeClient } from '../../api/client';
import { listDeposits } from '../../api/security-deposits';
import { realmKey } from '../../query';
import { AREAS, areaPath, newDepositPath } from '../../routing';
import { Link } from '../Link';

const depositsArea = AREAS.find((area) => area.id === 'kautionen');

/**
 * The query key of a Tenant's deposits as „Mieter“ reads them; under the prefix of „Kautionen“ (`depositKeys.all`), so a
 * command there reaches it.
 */
export const tenantDepositKey = (realmId: string, epoch: number, mreTenantId: string) => realmKey(realmId, epoch, 'security-deposits', 'tenant', mreTenantId);

/**
 * The way from a Tenant in „Mieter“ to the Tenant's deposit (api-design.md §47 amendment of 2026-12-23, rule 3's last
 * point and edge case 5): „Kaution in DE“ to the deposits of the Tenant (`?mreTenantId=`) where one that is not `VOID`
 * exists; „Kaution in DE anlegen“ (to `/kautionen/neu?mieter={id}`) where none exists but MRE names a deposit. Nothing
 * where neither; a short note where DE cannot be read (the deposit of MRE stays shown).
 */
export function TenantDeposit(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly mreTenantId: string;
  readonly mreNamesDeposit: boolean;
}) {
  const deposits = useQuery({
    queryKey: tenantDepositKey(props.realmId, props.epoch, props.mreTenantId),
    queryFn: ({ signal }) => listDeposits(props.client, { mreTenantId: props.mreTenantId, status: 'ACTIVE,CLOSED', page: '1', pageSize: '20' }, signal),
  });
  if (depositsArea === undefined || deposits.status === 'pending') return null;
  if (deposits.status === 'error') return <span className="block text-label text-muted">Die Kaution in DE ist gerade nicht lesbar.</span>;
  const held = deposits.data.items.some((d) => d.mreTenantId === props.mreTenantId);
  if (held) {
    return (
      <span className="block">
        <Link href={`${areaPath(props.realmId, depositsArea)}?mreTenantId=${encodeURIComponent(props.mreTenantId)}`}>Kaution in DE</Link>
      </span>
    );
  }
  if (!props.mreNamesDeposit) return null;
  return (
    <span className="block">
      <Link href={newDepositPath(props.realmId, props.mreTenantId)}>Kaution in DE anlegen</Link>
    </span>
  );
}
