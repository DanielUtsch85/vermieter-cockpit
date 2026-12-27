import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import {
  alignOwnerships,
  cancelAcquisition,
  confirmAcquisition,
  createAcquisition,
  getAcquisition,
  listAcquisitionPage,
  listFinancingLoans,
  recordTransferDate,
} from '../../api/acquisitions';
import {
  createAllocation,
  createCost,
  getOwnerAllocation,
  linkPayment,
  listAllocations,
  listCosts,
  listPayableBookings,
  listPayments,
  unlinkPayment,
  voidCost,
} from '../../api/acquisition-costs';
import type { DeClient } from '../../api/client';
import { ifMatchForVersion } from '../../api/client';
import { listParties } from '../../api/loans';
import {
  changeOwnership,
  closeOwnership,
  createOwnership,
  readOwnershipHistory,
  readOwnershipsOn,
  readWholeHistory,
  voidOwnership,
} from '../../api/ownerships';
import { createParty } from '../../api/parties';
import { listPropertyReferences } from '../../api/transactions';
import { dayBefore } from '../../erwerbe/acquisition-draft';
import { readAcquisitionListParams, toAcquisitionApiQuery, toAcquisitionSearch, type AcquisitionListParams } from '../../erwerbe/acquisition-list-params';
import { berlinToday } from '../../financing/figure-params';
import { navigate, navigateAfterSave } from '../../navigation';
import { realmKey } from '../../query';
import { acquisitionPath, AREAS, areaPath, loanPath, newAcquisitionPath, ownershipPath, transactionPath, type AcquisitionTab } from '../../routing';
import { PageTitle } from '../PageTitle';
import { transactionKeys } from '../transactions/TransactionsArea';
import { AcquisitionActions } from './AcquisitionCommands';
import { AcquisitionCreatePage } from './AcquisitionCreate';
import { AcquisitionDetailView, OverviewTab } from './AcquisitionDetail';
import { AcquisitionListView } from './AcquisitionList';
import { OwnershipTab, rowsOf } from './AcquisitionOwnership';
import { AllocationTab } from './AllocationTab';
import { CostsTab } from './CostsTab';
import { refusalNames, type AcquisitionNames } from './names';
import { SplitTab } from './SplitTab';
import type { OwnershipHrefs, RowCommands } from './OwnershipParts';
import { OWNERSHIP_PAGE_SIZE, OwnershipPageView, readOwnershipParams } from './OwnershipPage';

/**
 * The query keys of „Erwerbe“, each starting with the Realm and the session's epoch (ui-guide.md §7.3). After a command
 * every read of the area is stale (the list, the Acquisition, its loans and the ownership of its property).
 */
export const acquisitionKeys = {
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'erwerbe'),
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'erwerbe', 'list', query),
  detail: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'detail', id),
  loans: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'loans', id),
  history: (realmId: string, epoch: number, propertyId: string) => realmKey(realmId, epoch, 'erwerbe', 'history', propertyId),
  historyPage: (realmId: string, epoch: number, propertyId: string, page: number) => realmKey(realmId, epoch, 'erwerbe', 'history-page', propertyId, page),
  day: (realmId: string, epoch: number, propertyId: string, asOf: string) => realmKey(realmId, epoch, 'erwerbe', 'day', propertyId, asOf),
  costs: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'costs', id),
  payments: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'payments', id),
  allocations: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'allocations', id),
  split: (realmId: string, epoch: number, id: string) => realmKey(realmId, epoch, 'erwerbe', 'split', id),
  bookings: (realmId: string, epoch: number, propertyId: string, from: string, to: string) =>
    realmKey(realmId, epoch, 'erwerbe', 'bookings', propertyId, from, to),
};

const area = AREAS.find((candidate) => candidate.id === 'erwerbe');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
  /** A test's own clock (the ownership page's default Stichtag); the browser's otherwise. */
  readonly now?: () => Date;
}

function useNames(props: AreaProps): AcquisitionNames {
  const parties = useQuery({ queryKey: transactionKeys.parties(props.realmId, props.epoch), queryFn: ({ signal }) => listParties(props.client, signal) });
  const references = useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
  });
  return { parties, references };
}

/**
 * „Erwerbe“ (acquisition.md amendment of 2026-12-25, VC-X-128, code PR 1; ui-guide.md §6.12): the list at `…/erwerbe?…`,
 * „Erwerb anlegen“ at `…/erwerbe/neu`, one Acquisition at `…/erwerbe/<id>` with the tabs „Überblick“, „Eigentum“,
 * „Kosten und Zahlungen“ and „Aufteilung“ (code PR 2) and „Verteilung je Eigentümer“ (code PR 3), and the ownership of a
 * property at `…/erwerbe/eigentum/<propertyReferenceId>`. In the menu since code PR 3 (rule 1).
 */
export function AcquisitionsArea(
  props: AreaProps & {
    readonly acquisitionId: string | undefined;
    readonly acquisitionTab: AcquisitionTab;
    readonly newAcquisition: boolean;
    readonly ownershipPropertyId: string | undefined;
    readonly search: string;
  },
) {
  const queryClient = useQueryClient();
  const names = useNames(props);
  const listHref = (params?: AcquisitionListParams) =>
    area === undefined ? '' : areaPath(props.realmId, area, params === undefined ? '' : toAcquisitionSearch(params));
  const settle = () => void queryClient.invalidateQueries({ queryKey: acquisitionKeys.all(props.realmId, props.epoch) });
  if (props.newAcquisition) {
    return (
      <AcquisitionCreatePage
        names={names}
        create={(body, key) => createAcquisition(props.client, body, key)}
        onCreated={(acquisition) => {
          settle();
          navigateAfterSave(acquisitionPath(props.realmId, acquisition.acquisitionId));
        }}
        createParty={(body, key) => createParty(props.client, body, key)}
        onPartyCreated={() => void queryClient.invalidateQueries({ queryKey: transactionKeys.parties(props.realmId, props.epoch) })}
        listHref={listHref()}
        {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
      />
    );
  }
  if (props.ownershipPropertyId !== undefined) {
    return <OwnershipPart key={props.ownershipPropertyId} {...props} propertyReferenceId={props.ownershipPropertyId} names={names} onSettled={settle} />;
  }
  if (props.acquisitionId !== undefined) {
    return <AcquisitionPart key={props.acquisitionId} {...props} acquisitionId={props.acquisitionId} names={names} listHref={listHref()} onSettled={settle} />;
  }
  return <ListPart {...props} params={readAcquisitionListParams(props.search)} names={names} listHref={listHref} />;
}

function ListPart(
  props: AreaProps & {
    readonly params: AcquisitionListParams;
    readonly names: AcquisitionNames;
    readonly listHref: (params?: AcquisitionListParams) => string;
  },
) {
  const query = toAcquisitionApiQuery(props.params);
  const list = useQuery({
    queryKey: acquisitionKeys.list(props.realmId, props.epoch, query),
    queryFn: ({ signal }) => listAcquisitionPage(props.client, query, signal),
  });
  return (
    <>
      <PageTitle title="Erwerbe" />
      <AcquisitionListView
        params={props.params}
        list={list}
        names={props.names}
        listHref={props.listHref}
        newHref={newAcquisitionPath(props.realmId)}
        acquisitionHref={(id) => acquisitionPath(props.realmId, id)}
        onFilter={(next) => navigate(props.listHref(next))}
        onRetry={() => void list.refetch()}
      />
    </>
  );
}

function rowCommands(client: DeClient): RowCommands {
  return {
    close: (row, validUntil) => closeOwnership(client, row.ownershipId, { validUntil }, ifMatchForVersion(row.version)),
    void: (row, reason) => voidOwnership(client, row.ownershipId, { reason }, ifMatchForVersion(row.version)),
  };
}

function AcquisitionPart(
  props: AreaProps & {
    readonly acquisitionId: string;
    readonly acquisitionTab: AcquisitionTab;
    readonly names: AcquisitionNames;
    readonly listHref: string;
    readonly onSettled: () => void;
  },
) {
  const { client, realmId, epoch } = props;
  const read = useQuery({
    queryKey: acquisitionKeys.detail(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => getAcquisition(client, props.acquisitionId, signal),
  });
  const acquisition = read.data?.data;
  const propertyId = acquisition?.propertyReferenceId;
  const transfer = acquisition?.economicTransferDate ?? null;
  const loans = useQuery({
    queryKey: acquisitionKeys.loans(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => listFinancingLoans(client, props.acquisitionId, signal),
    enabled: props.acquisitionTab === 'ueberblick',
  });
  const history = useQuery({
    queryKey: acquisitionKeys.history(realmId, epoch, propertyId ?? ''),
    queryFn: ({ signal }) => readWholeHistory(client, propertyId ?? '', signal),
    enabled: propertyId !== undefined,
  });
  const onEigentum = props.acquisitionTab === 'eigentum' && propertyId !== undefined && transfer !== null;
  const eveDay = transfer === null ? '' : dayBefore(transfer);
  const eve = useQuery({
    queryKey: acquisitionKeys.day(realmId, epoch, propertyId ?? '', eveDay),
    queryFn: ({ signal }) => readOwnershipsOn(client, propertyId ?? '', eveDay, signal),
    enabled: onEigentum,
  });
  const transferDay = useQuery({
    queryKey: acquisitionKeys.day(realmId, epoch, propertyId ?? '', transfer ?? ''),
    queryFn: ({ signal }) => readOwnershipsOn(client, propertyId ?? '', transfer ?? '', signal),
    enabled: onEigentum,
  });
  const onKosten = props.acquisitionTab === 'kosten';
  const costs = useQuery({
    queryKey: acquisitionKeys.costs(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => listCosts(client, props.acquisitionId, signal),
    enabled: onKosten,
  });
  const payments = useQuery({
    queryKey: acquisitionKeys.payments(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => listPayments(client, props.acquisitionId, signal),
    enabled: onKosten,
  });
  const allocations = useQuery({
    queryKey: acquisitionKeys.allocations(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => listAllocations(client, props.acquisitionId, signal),
    enabled: props.acquisitionTab === 'aufteilung',
  });
  const split = useQuery({
    queryKey: acquisitionKeys.split(realmId, epoch, props.acquisitionId),
    queryFn: ({ signal }) => getOwnerAllocation(client, props.acquisitionId, signal),
    enabled: props.acquisitionTab === 'verteilung',
  });
  const rows = history.status === 'success' ? history.data : [];
  const refusal = refusalNames(props.names, rows);
  const hrefs: OwnershipHrefs = {
    ownership: () => ownershipPath(realmId, propertyId ?? ''),
    acquisition: (id) => acquisitionPath(realmId, id),
  };
  const newKey = props.newKey;
  return (
    <AcquisitionDetailView
      read={read}
      names={props.names}
      tab={props.acquisitionTab}
      tabHref={(tab) => acquisitionPath(realmId, props.acquisitionId, tab)}
      listHref={props.listHref}
      onRetry={() => void read.refetch()}
    >
      {({ data: a, etag }) =>
        props.acquisitionTab === 'ueberblick' ? (
          <OverviewTab
            acquisition={a}
            names={props.names}
            loans={loans}
            loanHref={(loanId) => loanPath(realmId, loanId)}
            ownershipHref={hrefs.ownership()}
            onRetryLoans={() => void loans.refetch()}
          >
            {/* §47.3 rule 6: while a draft is open, the Acquisition and the If-Match it started from, not a read in between. */}
            <WithDraftBase value={a} ifMatch={etag}>
              {(base, ifMatchOfBase) => (
                <AcquisitionActions
                  acquisition={base}
                  etag={ifMatchOfBase}
                  rows={rowsOf(rows, a.acquisitionId).filter((row) => row.status === 'VALID')}
                  names={props.names}
                  refusal={refusal}
                  hrefs={hrefs}
                  calls={{
                    transfer: (body, ifMatch, key) => recordTransferDate(client, a.acquisitionId, body, ifMatch, key),
                    align: (body, ifMatch, key) => alignOwnerships(client, a.acquisitionId, body, ifMatch, key),
                    confirm: (ifMatch) => confirmAcquisition(client, a.acquisitionId, ifMatch),
                    cancel: (reason, ifMatch) => cancelAcquisition(client, a.acquisitionId, { reason }, ifMatch),
                  }}
                  onSettled={props.onSettled}
                  newKey={newKey}
                />
              )}
            </WithDraftBase>
          </OverviewTab>
        ) : props.acquisitionTab === 'kosten' ? (
          <CostsTab
            acquisition={a}
            costs={costs}
            payments={payments}
            names={props.names}
            transactionHref={(id) => transactionPath(realmId, id)}
            calls={{
              createCost: (body, key) => createCost(client, a.acquisitionId, body, key),
              voidCost: (cost, reason) => voidCost(client, cost, { reason }, ifMatchForVersion(cost.version)),
              linkPayment: (body, key) => linkPayment(client, a.acquisitionId, body, key),
              unlinkPayment: (payment, reason) => unlinkPayment(client, payment, { reason }, ifMatchForVersion(payment.version)),
              bookingsKey: (range) => acquisitionKeys.bookings(realmId, epoch, a.propertyReferenceId, range.from, range.to),
              bookings: (range, signal) => listPayableBookings(client, a.propertyReferenceId, range, signal),
            }}
            onRetry={() => {
              void costs.refetch();
              void payments.refetch();
            }}
            onSettled={props.onSettled}
            newKey={newKey}
          />
        ) : props.acquisitionTab === 'verteilung' ? (
          <SplitTab
            split={split}
            names={props.names}
            refusal={refusal}
            hrefs={hrefs}
            ownershipTabHref={acquisitionPath(realmId, a.acquisitionId, 'eigentum')}
            onRetry={() => void split.refetch()}
          />
        ) : props.acquisitionTab === 'aufteilung' ? (
          <AllocationTab
            acquisition={a}
            allocations={allocations}
            names={props.names}
            create={(body, key) => createAllocation(client, a.acquisitionId, body, key)}
            onRetry={() => void allocations.refetch()}
            onSettled={props.onSettled}
            newKey={newKey}
          />
        ) : (
          <OwnershipTab
            acquisition={a}
            history={history}
            eve={transfer === null ? undefined : eve}
            transferDay={transfer === null ? undefined : transferDay}
            names={props.names}
            refusal={refusal}
            hrefs={hrefs}
            rowCommands={rowCommands(client)}
            change={(body, key) => changeOwnership(client, a.propertyReferenceId, body, key)}
            onRetry={() => {
              void history.refetch();
              void eve.refetch();
              void transferDay.refetch();
            }}
            onSettled={props.onSettled}
            newKey={newKey}
          />
        )
      }
    </AcquisitionDetailView>
  );
}

function OwnershipPart(
  props: AreaProps & { readonly propertyReferenceId: string; readonly search: string; readonly names: AcquisitionNames; readonly onSettled: () => void },
) {
  const { client, realmId, epoch, propertyReferenceId } = props;
  const today = berlinToday((props.now ?? (() => new Date()))());
  const { stichtag, page } = readOwnershipParams(props.search, today);
  const day = useQuery({
    queryKey: acquisitionKeys.day(realmId, epoch, propertyReferenceId, stichtag),
    queryFn: ({ signal }) => readOwnershipsOn(client, propertyReferenceId, stichtag, signal),
  });
  const history = useQuery({
    queryKey: acquisitionKeys.historyPage(realmId, epoch, propertyReferenceId, page),
    queryFn: ({ signal }) => readOwnershipHistory(client, propertyReferenceId, { page, pageSize: OWNERSHIP_PAGE_SIZE }, signal),
  });
  const rows = [...(day.status === 'success' ? day.data.items : []), ...(history.status === 'success' ? history.data.items : [])];
  return (
    <OwnershipPageView
      propertyReferenceId={propertyReferenceId}
      stichtag={stichtag}
      page={page}
      day={day}
      history={history}
      names={props.names}
      refusal={refusalNames(props.names, rows)}
      hrefs={{ ownership: () => ownershipPath(realmId, propertyReferenceId, stichtag), acquisition: (id) => acquisitionPath(realmId, id) }}
      pageHref={(nextDay, nextPage) => `${ownershipPath(realmId, propertyReferenceId, nextDay)}${nextPage === 1 ? '' : `&seite=${nextPage}`}`}
      create={(body, key) => createOwnership(client, body, key)}
      change={(body, key) => changeOwnership(client, propertyReferenceId, body, key)}
      rowCommands={rowCommands(client)}
      onRetry={() => {
        void day.refetch();
        void history.refetch();
      }}
      onSettled={props.onSettled}
      newKey={props.newKey}
    />
  );
}
