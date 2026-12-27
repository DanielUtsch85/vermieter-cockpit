import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { DeClient } from '../../api/client';
import { amendDeposit, closeDeposit, createDeposit, getDeposit, listDeposits, reopenDeposit, voidDeposit, type DepositRead } from '../../api/security-deposits';
import type { MreTenant } from '../../api/tenants';
import { listFinancialAccounts } from '../../api/transactions';
import { readDepositListParams, toDepositApiQuery, toDepositSearch, type DepositListParams } from '../../deposits/deposit-list-params';
import { navigate, navigateAfterSave } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, depositPath, newDepositPath, tenantPath, transactionPath } from '../../routing';
import { PageTitle } from '../PageTitle';
import { LoadingState } from '../states';
import { tenantKeys } from '../tenants/tenant-keys';
import { transactionKeys } from '../transactions/TransactionsArea';
import { DepositActions } from './DepositActions';
import { DepositCreatePage, type TakenTenants } from './DepositCreate';
import { DepositDetailView, DepositReadProblem } from './DepositDetail';
import { DepositListView } from './DepositList';
import { tenantText, type DepositNames } from './names';

/**
 * The query keys of „Kautionen“, each starting with the Realm and the session's epoch (ui-guide.md §7.3). After a command
 * every read of the Realm's deposits is stale (the figures, the list, the „hat bereits eine Kaution“ of the create).
 */
export const depositKeys = {
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'security-deposits'),
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'security-deposits', 'list', query),
  taken: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'security-deposits', 'taken'),
  detail: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'security-deposits', 'detail', id),
  /** The read with `?checkMre=true`: its own key, read only on request (rule 3, mutation 4). */
  comparison: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'security-deposits', 'mre', id),
};

const depositsArea = AREAS.find((area) => area.id === 'kautionen');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** MRE's Tenant list with the session's token, read in the browser only (as in „Mieter“). */
  readonly readTenants: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
}

/**
 * „Kautionen“ (api-design.md §47 amendment of 2026-12-23, VC-X-125; ui-guide.md §6.9): the list at `…/kautionen?…`,
 * „Kaution anlegen“ at `…/kautionen/neu`, one deposit at `…/kautionen/<id>` with its commands. In the menu since its
 * second code PR, with the split editor (decided question 1).
 */
export function DepositsArea(props: AreaProps & { readonly depositId: string | undefined; readonly newDeposit: boolean; readonly search: string }) {
  const queryClient = useQueryClient();
  const tenants = useQuery({ queryKey: tenantKeys.list(props.realmId, props.epoch), queryFn: ({ signal }) => props.readTenants(signal), retry: false });
  const accounts = useQuery({
    queryKey: transactionKeys.accounts(props.realmId, props.epoch),
    queryFn: ({ signal }) => listFinancialAccounts(props.client, signal),
  });
  const names: DepositNames = { tenants, accounts };
  const listHref = (params?: DepositListParams) =>
    depositsArea === undefined ? '' : areaPath(props.realmId, depositsArea, params === undefined ? '' : toDepositSearch(params));
  const settle = () => void queryClient.invalidateQueries({ queryKey: depositKeys.all(props.realmId, props.epoch) });
  const depositHref = (id: string) => depositPath(props.realmId, id);

  if (props.newDeposit) {
    return (
      <CreatePart {...props} names={names} listHref={listHref()} depositHref={depositHref} onCreated={settle} onRetryTenants={() => void tenants.refetch()} />
    );
  }
  if (props.depositId !== undefined) {
    return <DepositPage key={props.depositId} {...props} depositId={props.depositId} names={names} listHref={listHref()} onSettled={settle} />;
  }
  const params = readDepositListParams(props.search);
  return <ListPart {...props} params={params} names={names} listHref={listHref} depositHref={depositHref} />;
}

function ListPart(
  props: AreaProps & {
    readonly params: DepositListParams;
    readonly names: DepositNames;
    readonly listHref: (params?: DepositListParams) => string;
    readonly depositHref: (id: string) => string;
  },
) {
  const query = toDepositApiQuery(props.params);
  const list = useQuery({
    queryKey: depositKeys.list(props.realmId, props.epoch, query),
    queryFn: ({ signal }) => listDeposits(props.client, query, signal),
  });
  return (
    <>
      <PageTitle title="Kautionen" />
      <DepositListView
        params={props.params}
        list={list}
        names={props.names}
        listHref={props.listHref}
        // Edge case 1: without MRE's Tenants nothing can be created.
        newHref={props.names.tenants.status === 'success' ? newDepositPath(props.realmId) : undefined}
        depositHref={props.depositHref}
        onFilter={(next) => navigate(props.listHref(next))}
        onRetry={() => void list.refetch()}
      />
    </>
  );
}

function CreatePart(
  props: AreaProps & {
    readonly search: string;
    readonly names: DepositNames;
    readonly listHref: string;
    readonly depositHref: (id: string) => string;
    readonly onCreated: () => void;
    readonly onRetryTenants: () => void;
  },
) {
  // Rule 4: the Tenants with a deposit that is not VOID (the pageSize the backend allows at most).
  const taken = useQuery({
    queryKey: depositKeys.taken(props.realmId, props.epoch),
    queryFn: ({ signal }) => listDeposits(props.client, { status: 'ACTIVE,CLOSED', page: '1', pageSize: '200' }, signal),
  });
  const takenMap: TakenTenants | undefined =
    taken.status === 'success' ? new Map(taken.data.items.map((d) => [d.mreTenantId, d.securityDepositId])) : taken.status === 'error' ? new Map() : undefined;
  const preselected = new URLSearchParams(props.search).get('mieter') ?? undefined;
  return (
    <DepositCreatePage
      names={props.names}
      taken={takenMap}
      preselected={preselected}
      create={(body, key) => createDeposit(props.client, body, key)}
      onCreated={(deposit) => {
        props.onCreated();
        navigateAfterSave(props.depositHref(deposit.securityDepositId));
      }}
      onRetryTenants={props.onRetryTenants}
      listHref={props.listHref}
      depositHref={props.depositHref}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
    />
  );
}

function DepositPage(
  props: AreaProps & { readonly depositId: string; readonly names: DepositNames; readonly listHref: string; readonly onSettled: () => void },
) {
  const [compare, setCompare] = useState(false);
  const read = useQuery({
    queryKey: depositKeys.detail(props.realmId, props.epoch, props.depositId),
    queryFn: ({ signal }) => getDeposit(props.client, props.depositId, false, signal),
  });
  const comparison = useQuery({
    queryKey: depositKeys.comparison(props.realmId, props.epoch, props.depositId),
    queryFn: ({ signal }) => getDeposit(props.client, props.depositId, true, signal).then((r) => r.deposit),
    enabled: compare,
  });
  if (read.status === 'pending') return <LoadingState label="Kaution wird geladen …" />;
  if (read.status === 'error') return <DepositReadProblem error={read.error} listHref={props.listHref} onRetry={() => void read.refetch()} />;
  const loaded: DepositRead = read.data;
  const { deposit } = loaded;
  const hrefs = { transaction: (id: string) => transactionPath(props.realmId, id) };
  return (
    <>
      <PageTitle title={`Kaution von ${tenantText(props.names, deposit.mreTenantId)}`} />
      <DepositDetailView
        deposit={deposit}
        names={props.names}
        transactionHref={hrefs.transaction}
        tenantHref={tenantPath(props.realmId, deposit.mreTenantId)}
        comparison={compare ? comparison : undefined}
        onCompare={() => (compare ? void comparison.refetch() : setCompare(true))}
      >
        <DepositActions
          deposit={deposit}
          etag={loaded.etag}
          names={props.names}
          hrefs={hrefs}
          commands={{
            amend: (body, ifMatch) => amendDeposit(props.client, deposit.securityDepositId, body, ifMatch),
            close: (body, ifMatch) => closeDeposit(props.client, deposit.securityDepositId, body, ifMatch),
            reopen: (ifMatch) => reopenDeposit(props.client, deposit.securityDepositId, ifMatch),
            void: (body, ifMatch) => voidDeposit(props.client, deposit.securityDepositId, body, ifMatch),
          }}
          onSettled={props.onSettled}
        />
      </DepositDetailView>
    </>
  );
}
