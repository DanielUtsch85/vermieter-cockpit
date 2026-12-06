import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeClient } from '../../api/client';
import {
  createLoan,
  createLoanAllocation,
  createLoanTerms,
  getLoan,
  listAcquisitions,
  listLoanAllocations,
  listLoans,
  listLoanTerms,
  listParties,
  type LoanRead,
} from '../../api/loans';
import { createParty } from '../../api/parties';
import { listPropertyReferences } from '../../api/transactions';
import { readLoanListParams, toLoanApiQuery, toLoanSearch, type LoanListParams } from '../../financing/loan-list-params';
import { navigate } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, loanPath, newLoanPath, type LoanTab } from '../../routing';
import { transactionKeys } from '../transactions/TransactionsArea';
import { AllocationTab } from './AllocationTab';
import { LoanCreatePage } from './LoanCreate';
import { LoanDetailView, LoanOverview } from './LoanDetail';
import { LoanListView } from './LoanList';
import type { FinancingNames } from './names';
import { TermsTab } from './TermsTab';

/**
 * The query keys of the financing area. Each starts with the Realm and the session's epoch (ui-guide.md §7.3), so an
 * answer of another Realm or an earlier session is never found under the key of this one.
 */
export const financingKeys = {
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'loans'),
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'loans', 'list', query),
  detail: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'detail', loanId),
  terms: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'terms', loanId),
  allocations: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'allocations', loanId),
  parties: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'parties', 'picker'),
  acquisitions: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'acquisitions', 'picker'),
};

const financingArea = AREAS.find((area) => area.id === 'finanzierung');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
}

/**
 * The Finanzierung area of a Realm (Issue #409, step F1; ui-guide.md §6.8): the list at `…/finanzierung?…`,
 * „Darlehen anlegen“ at `…/finanzierung/neu`, one Loan at `…/finanzierung/<loanId>` with its tabs. The Realm's Parties and
 * Acquisitions name the ids on every page.
 */
export function FinancingArea(
  props: AreaProps & {
    readonly loanId: string | undefined;
    readonly loanTab: LoanTab | undefined;
    readonly newLoan: boolean;
    readonly search: string;
  },
) {
  const queryClient = useQueryClient();
  const parties = useQuery({ queryKey: financingKeys.parties(props.realmId, props.epoch), queryFn: ({ signal }) => listParties(props.client, signal) });
  const acquisitions = useQuery({
    queryKey: financingKeys.acquisitions(props.realmId, props.epoch),
    queryFn: ({ signal }) => listAcquisitions(props.client, signal),
  });
  const names: FinancingNames = { parties, acquisitions };
  const listHref = (params?: LoanListParams) =>
    financingArea === undefined ? '' : areaPath(props.realmId, financingArea, params === undefined ? '' : toLoanSearch(params));
  const invalidateLoans = () => void queryClient.invalidateQueries({ queryKey: financingKeys.all(props.realmId, props.epoch) });

  if (props.newLoan) {
    return (
      <LoanCreatePage
        names={names}
        create={(body, key) => createLoan(props.client, body, key)}
        onCreated={invalidateLoans}
        createParty={(body, key) => createParty(props.client, body, key)}
        // Every list of the Realm's Parties is read again (the pickers here and any other reader of them).
        onPartyCreated={() => void queryClient.invalidateQueries({ queryKey: realmKey(props.realmId, props.epoch, 'parties') })}
        onRetryNames={() => void parties.refetch()}
        listHref={listHref()}
        loanHref={(loanId, tab) => loanPath(props.realmId, loanId, tab)}
        {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
      />
    );
  }
  if (props.loanId !== undefined) {
    // One instance per Loan: the drafts of one never carry over to another.
    return <LoanPage key={props.loanId} {...props} loanId={props.loanId} tab={props.loanTab ?? 'ueberblick'} names={names} listHref={listHref()} />;
  }
  return <LoanListPage {...props} names={names} listHref={listHref} />;
}

function LoanListPage(props: AreaProps & { readonly search: string; readonly names: FinancingNames; readonly listHref: (params?: LoanListParams) => string }) {
  const params = readLoanListParams(props.search);
  const query = toLoanApiQuery(params);
  const list = useQuery({ queryKey: financingKeys.list(props.realmId, props.epoch, query), queryFn: ({ signal }) => listLoans(props.client, query, signal) });
  return (
    <LoanListView
      params={params}
      list={list}
      names={props.names}
      listHref={props.listHref}
      newHref={newLoanPath(props.realmId)}
      loanHref={(loanId) => loanPath(props.realmId, loanId)}
      onFilter={(next) => navigate(props.listHref(next))}
      onRetry={() => void list.refetch()}
    />
  );
}

function LoanPage(props: AreaProps & { readonly loanId: string; readonly tab: LoanTab; readonly names: FinancingNames; readonly listHref: string }) {
  const read = useQuery({
    queryKey: financingKeys.detail(props.realmId, props.epoch, props.loanId),
    queryFn: ({ signal }) => getLoan(props.client, props.loanId, signal),
  });
  return (
    <LoanDetailView
      read={read}
      names={props.names}
      tab={props.tab}
      tabHref={(tab) => loanPath(props.realmId, props.loanId, tab)}
      listHref={props.listHref}
      onRetry={() => void read.refetch()}
    >
      {(loaded) =>
        props.tab === 'konditionen' ? (
          <TermsPart {...props} read={loaded} />
        ) : props.tab === 'zuordnung' ? (
          <AllocationPart {...props} read={loaded} />
        ) : (
          <LoanOverview read={loaded} names={props.names} />
        )
      }
    </LoanDetailView>
  );
}

function TermsPart(props: AreaProps & { readonly loanId: string; readonly read: LoanRead }) {
  const queryClient = useQueryClient();
  const key = financingKeys.terms(props.realmId, props.epoch, props.loanId);
  const terms = useQuery({ queryKey: key, queryFn: ({ signal }) => listLoanTerms(props.client, props.loanId, signal) });
  return (
    <TermsTab
      loan={props.read.loan}
      terms={terms}
      onRetry={() => void terms.refetch()}
      create={(body, idempotencyKey) => createLoanTerms(props.client, props.loanId, body, idempotencyKey)}
      onCreated={() => void queryClient.invalidateQueries({ queryKey: key })}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
    />
  );
}

function AllocationPart(props: AreaProps & { readonly loanId: string; readonly read: LoanRead }) {
  const queryClient = useQueryClient();
  const key = financingKeys.allocations(props.realmId, props.epoch, props.loanId);
  const sets = useQuery({ queryKey: key, queryFn: ({ signal }) => listLoanAllocations(props.client, props.loanId, signal) });
  // The linked objects of the Realm, the same list (and key) the Buchungen area names objects with.
  const properties = useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
  });
  return (
    <AllocationTab
      loan={props.read.loan}
      sets={sets}
      properties={properties}
      onRetry={() => {
        void sets.refetch();
        if (properties.isError) void properties.refetch();
      }}
      create={(body, idempotencyKey) => createLoanAllocation(props.client, props.loanId, body, idempotencyKey)}
      onCreated={() => void queryClient.invalidateQueries({ queryKey: key })}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
    />
  );
}
