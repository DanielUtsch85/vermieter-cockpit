import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ifMatchForVersion, newIdempotencyKey, type DeClient } from '../../api/client';
import {
  createLoan,
  createLoanAllocation,
  createLoanTerms,
  getLoan,
  listAcquisitions,
  listLoanAllocations,
  listLoans,
  listBorrowerPeriods,
  listLoanTerms,
  listParties,
  type LoanAllocationSetDto,
  type LoanRead,
} from '../../api/loans';
import { createBalanceStatement, getLoanPayments, getLoanSchedule, getRemainingDebt, listBalanceStatements } from '../../api/loan-figures';
import {
  amendLoan,
  closeLoan,
  createBorrowerChange,
  voidBalanceStatement,
  voidBorrowerChange,
  voidLoan,
  voidLoanAllocation,
  voidLoanTerms,
} from '../../api/loan-commands';
import { getLettingEndedProposal } from '../../api/loan-reviews';
import { confirmAllocationSet, listTaxConfirmations, withdrawTaxConfirmation } from '../../api/tax-confirmations';
import { createParty } from '../../api/parties';
import { listPropertyReferences } from '../../api/transactions';
import { asOfSearch, readAsOf, readPlanYear, readYear, yearSearch } from '../../financing/figure-params';
import { readLoanListParams, toLoanApiQuery, toLoanSearch, type LoanListParams } from '../../financing/loan-list-params';
import { navigate } from '../../navigation';
import { realmKey } from '../../query';
import { acquisitionPath, AREAS, areaPath, loanPath, newLoanPath, transactionPath, type LoanTab } from '../../routing';
import { transactionKeys } from '../transactions/TransactionsArea';
import { AllocationTab, setAnchor, type AllocationIntent } from './AllocationTab';
import { BorrowerHistory, borrowersSince } from './BorrowerHistory';
import { LettingEndedReviews, type ReviewIntent } from './LettingEndedReviews';
import { LoanCreatePage } from './LoanCreate';
import { LoanActions } from './LoanActions';
import { LoanDetailView, LoanOverview, loanTitle } from './LoanDetail';
import { LoanListView } from './LoanList';
import { partiesOf, type FinancingNames } from './names';
import { PaymentsTab } from './PaymentsTab';
import { PlanTab } from './PlanTab';
import { RemainingDebtSection, type PerPropertyRead } from './RemainingDebt';
import { StatementsTab } from './StatementsTab';
import { needsTaxConfirmation, TaxConfirmation } from './TaxConfirmation';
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
  schedule: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'schedule', loanId),
  /** Every day and both forms of one Loan's remaining debt (a prefix: a new statement makes all of them stale). */
  debtOf: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'debt', loanId),
  debt: (realmId: string, epoch: number, loanId: string, asOf: string | undefined, perProperty: boolean) =>
    realmKey(realmId, epoch, 'loans', 'debt', loanId, asOf ?? 'heute', perProperty),
  payments: (realmId: string, epoch: number, loanId: string, year: string, perProperty: boolean) =>
    realmKey(realmId, epoch, 'loans', 'payments', loanId, year, perProperty),
  statements: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'statements', loanId),
  /** VC-X-149: one Loan's borrower periods. */
  borrowerPeriods: (realmId: string, epoch: number, loanId: string) => realmKey(realmId, epoch, 'loans', 'borrower-periods', loanId),
  /** Step F4, rule 6: the tax confirmations of one allocation set. */
  taxConfirmations: (realmId: string, epoch: number, loanId: string, allocationSetId: string) =>
    realmKey(realmId, epoch, 'loans', 'tax-confirmations', loanId, allocationSetId),
  /** Step F4: the Realm's `ACTIVE` Loans a close may name as successor (its own key: the list page's data is a page). */
  successors: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'loans', 'successors'),
  /** The Buchungen area's key (Issue #420 point 3): one read of the Realm's Parties for both areas. */
  parties: transactionKeys.parties,
  acquisitions: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'acquisitions', 'picker'),
};

const financingArea = AREAS.find((area) => area.id === 'finanzierung');

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** A test's own `Idempotency-Key`s; `crypto.randomUUID` otherwise. */
  readonly newKey?: () => string;
  /** A test's own clock (the default year of „Zahlungen“); the browser's otherwise. */
  readonly now?: () => Date;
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

type LoanPageProps = AreaProps & {
  readonly loanId: string;
  readonly tab: LoanTab;
  readonly search: string;
  readonly names: FinancingNames;
  readonly listHref: string;
};

function LoanPage(props: LoanPageProps) {
  // VC-X-121 rules 1 and 2: what the Überblick hands to the Zuordnung tab, in memory only (never in the URL or stored).
  const [intent, setIntent] = useState<AllocationIntent | undefined>(undefined);
  // Leaving the Zuordnung tab drops the prefill: coming back later opens an empty form, never the old prefill again (review
  // of #584). Adjusted while rendering, as React advises for state that follows a prop.
  const [shownTab, setShownTab] = useState(props.tab);
  if (shownTab !== props.tab) {
    setShownTab(props.tab);
    if (props.tab !== 'zuordnung') setIntent(undefined);
  }
  const prepare = (next: ReviewIntent) => {
    setIntent((current) => ({ intent: next, seq: (current?.seq ?? 0) + 1 }));
    navigate(loanPath(props.realmId, props.loanId, 'zuordnung'));
  };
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
          <AllocationPart {...props} read={loaded} intent={intent} />
        ) : props.tab === 'plan' ? (
          <PlanPart {...props} />
        ) : props.tab === 'zahlungen' ? (
          <PaymentsPart {...props} read={loaded} />
        ) : props.tab === 'bankbestaetigungen' ? (
          <StatementsPart {...props} read={loaded} />
        ) : (
          <>
            <OverviewPart {...props} read={loaded} />
            <BorrowersPart {...props} read={loaded} />
            <ActionsPart {...props} read={loaded} />
            <ReviewsPart {...props} read={loaded} onPrepare={prepare} />
            <DebtPart {...props} read={loaded} />
          </>
        )
      }
    </LoanDetailView>
  );
}

/** Step F4: after a command every read of the Realm's Loans is stale (status, plan, debt, lists). */
const useSettle = (props: AreaProps) => {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: financingKeys.all(props.realmId, props.epoch) });
};

/** „Angaben zum Darlehen“; a closed Loan names its successor by the successor's lender (rule 3). */
function OverviewPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const successorId = props.read.loan.status === 'CLOSED' ? props.read.loan.refinancedByLoanId : null;
  const successor = useQuery({
    queryKey: financingKeys.detail(props.realmId, props.epoch, successorId ?? ''),
    queryFn: ({ signal }) => getLoan(props.client, successorId ?? '', signal),
    enabled: successorId !== null,
  });
  const periods = useQuery({
    queryKey: financingKeys.borrowerPeriods(props.realmId, props.epoch, props.loanId),
    queryFn: ({ signal }) => listBorrowerPeriods(props.client, props.loanId, signal),
  });
  const since = periods.status === 'success' ? borrowersSince(periods.data) : undefined;
  return (
    <LoanOverview
      read={props.read}
      names={props.names}
      {...(since === undefined ? {} : { borrowersSince: since })}
      acquisitionHref={(acquisitionId) => acquisitionPath(props.realmId, acquisitionId)}
      {...(successorId === null
        ? {}
        : {
            successor: {
              href: loanPath(props.realmId, successorId),
              name: successor.status === 'success' ? loanTitle(successor.data.loan, props.names) : `Darlehen ${successorId.slice(0, 8)}`,
            },
          })}
    />
  );
}

/** VC-X-149 (ui-guide.md §6.8, „Darlehensnehmer mit Datum“): the history, „Darlehensnehmer wechseln“ and „Wechsel aufheben“. */
function BorrowersPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const settle = useSettle(props);
  const periods = useQuery({
    queryKey: financingKeys.borrowerPeriods(props.realmId, props.epoch, props.loanId),
    queryFn: ({ signal }) => listBorrowerPeriods(props.client, props.loanId, signal),
  });
  return (
    <BorrowerHistory
      loan={props.read.loan}
      ifMatch={props.read.etag ?? ifMatchForVersion(props.read.loan.version)}
      periods={periods}
      names={props.names}
      onRetry={() => void periods.refetch()}
      create={(body, ifMatch, key) => createBorrowerChange(props.client, props.loanId, body, ifMatch, key)}
      voidChange={(period, reason) => voidBorrowerChange(props.client, props.loanId, period, { reason })}
      newKey={props.newKey ?? newIdempotencyKey}
      onSettled={settle}
    />
  );
}

/** Step F4 (§41 amendment of 2026-12-23, rule 3): „Korrigieren“, „Darlehen abschließen“, „Ungültig setzen“. */
function ActionsPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const settle = useSettle(props);
  const [wantSuccessors, setWantSuccessors] = useState(false);
  const active = props.read.loan.status === 'ACTIVE';
  const successors = useQuery({
    queryKey: financingKeys.successors(props.realmId, props.epoch),
    queryFn: ({ signal }) => listLoans(props.client, { status: 'ACTIVE', page: '1', pageSize: '200' }, signal).then((page) => page.items),
    enabled: active && wantSuccessors,
  });
  return (
    <LoanActions
      loan={props.read.loan}
      etag={props.read.etag}
      names={props.names}
      successors={wantSuccessors ? successors : undefined}
      onNeedSuccessors={() => setWantSuccessors(true)}
      createHref={newLoanPath(props.realmId)}
      hrefs={{ transaction: (id) => transactionPath(props.realmId, id), loan: (id) => loanPath(props.realmId, id) }}
      commands={{
        amend: (body, ifMatch) => amendLoan(props.client, props.loanId, body, ifMatch),
        close: (body, ifMatch) => closeLoan(props.client, props.loanId, body, ifMatch),
        void: (body, ifMatch) => voidLoan(props.client, props.loanId, body, ifMatch),
      }}
      onSettled={settle}
    />
  );
}

function TermsPart(props: AreaProps & { readonly loanId: string; readonly read: LoanRead }) {
  const queryClient = useQueryClient();
  const settle = useSettle(props);
  const key = financingKeys.terms(props.realmId, props.epoch, props.loanId);
  const terms = useQuery({ queryKey: key, queryFn: ({ signal }) => listLoanTerms(props.client, props.loanId, signal) });
  return (
    <TermsTab
      loan={props.read.loan}
      terms={terms}
      onRetry={() => void terms.refetch()}
      create={(body, idempotencyKey) => createLoanTerms(props.client, props.loanId, body, idempotencyKey)}
      onCreated={() => void queryClient.invalidateQueries({ queryKey: key })}
      voidTerms={(period, reason) => voidLoanTerms(props.client, props.loanId, period, { reason })}
      onVoided={settle}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
    />
  );
}

/** VC-X-121 rule 1: the reviews of the single read, above the remaining debt; the object names only when there is one. */
function ReviewsPart(props: AreaProps & { readonly loanId: string; readonly read: LoanRead; readonly onPrepare: (intent: ReviewIntent) => void }) {
  const any = props.read.loan.reviews.length > 0;
  const properties = useQuery({
    queryKey: transactionKeys.properties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listPropertyReferences(props.client, signal),
    enabled: any,
  });
  if (!any) return null;
  return (
    <LettingEndedReviews
      loan={props.read.loan}
      properties={properties}
      setHref={(id) => `${loanPath(props.realmId, props.loanId, 'zuordnung')}#${setAnchor(id)}`}
      read={(inputs) => getLettingEndedProposal(props.client, props.loanId, inputs)}
      onPrepare={props.onPrepare}
    />
  );
}

function AllocationPart(
  props: AreaProps & { readonly loanId: string; readonly read: LoanRead; readonly intent: AllocationIntent | undefined; readonly names: FinancingNames },
) {
  const queryClient = useQueryClient();
  const settle = useSettle(props);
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
      onCreated={() => {
        void queryClient.invalidateQueries({ queryKey: key });
        // A set from the end of letting resolves its review (§58V amendment of 2026-12-22, rule 6): the single read again.
        void queryClient.invalidateQueries({ queryKey: financingKeys.detail(props.realmId, props.epoch, props.loanId) });
      }}
      intent={props.intent}
      voidSet={(set, reason) => voidLoanAllocation(props.client, props.loanId, set, { reason })}
      onVoided={settle}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
      // Rule 6: only a multi-entry `PURCHASE_PRICE` set; for every other set nothing is shown.
      taxConfirmation={(set) => (needsTaxConfirmation(set) ? <TaxConfirmationPart {...props} set={set} /> : null)}
    />
  );
}

/** Step F4, rule 6: the confirmations of one set, read when the set is shown. */
function TaxConfirmationPart(props: AreaProps & { readonly read: LoanRead; readonly names: FinancingNames; readonly set: LoanAllocationSetDto }) {
  const settle = useSettle(props);
  const { loanId } = props.read.loan;
  const { allocationSetId } = props.set;
  const confirmations = useQuery({
    queryKey: financingKeys.taxConfirmations(props.realmId, props.epoch, loanId, allocationSetId),
    queryFn: ({ signal }) => listTaxConfirmations(props.client, loanId, allocationSetId, signal),
  });
  return (
    <TaxConfirmation
      loan={props.read.loan}
      set={props.set}
      confirmations={confirmations}
      onRetry={() => void confirmations.refetch()}
      parties={partiesOf(props.names)}
      confirm={(body, key) => confirmAllocationSet(props.client, loanId, allocationSetId, body, key)}
      withdraw={(confirmation, reason) => withdrawTaxConfirmation(props.client, confirmation, { reason })}
      onSettled={settle}
      newKey={props.newKey ?? newIdempotencyKey}
    />
  );
}

const useProperties = (props: AreaProps) =>
  useQuery({ queryKey: transactionKeys.properties(props.realmId, props.epoch), queryFn: ({ signal }) => listPropertyReferences(props.client, signal) });

/**
 * Whether the Loan has a `VALID` allocation set (§6.8: amounts per property only with an allocation). Which set covers a
 * day is the backend's: a day before every set is answered `LOAN_NOT_ALLOCATED` and explained.
 */
function useAllocated(props: AreaProps & { readonly loanId: string }, enabled: boolean): PerPropertyRead<never> | 'allocated' {
  const sets = useQuery({
    queryKey: financingKeys.allocations(props.realmId, props.epoch, props.loanId),
    queryFn: ({ signal }) => listLoanAllocations(props.client, props.loanId, signal),
    enabled,
  });
  if (sets.status === 'pending') return { kind: 'pending' };
  if (sets.status === 'error') return { kind: 'error', error: sets.error };
  return sets.data.some((set) => set.status === 'VALID') ? 'allocated' : { kind: 'unallocated' };
}

function PlanPart(props: LoanPageProps) {
  const schedule = useQuery({
    queryKey: financingKeys.schedule(props.realmId, props.epoch, props.loanId),
    queryFn: ({ signal }) => getLoanSchedule(props.client, props.loanId, signal),
  });
  const { year, invalid } = readPlanYear(props.search, (props.now ?? (() => new Date()))());
  const yearHref = (next: string) => loanPath(props.realmId, props.loanId, 'plan', yearSearch(next));
  return (
    <PlanTab
      schedule={schedule}
      year={year}
      invalidYear={invalid}
      yearHref={yearHref}
      onChoose={(next) => navigate(yearHref(next))}
      onRetry={() => void schedule.refetch()}
      termsHref={loanPath(props.realmId, props.loanId, 'konditionen')}
      transactionHref={(id) => transactionPath(props.realmId, id)}
    />
  );
}

/** „Restschuld“ under the Loan's data: the day from the URL (`?stichtag=`), the server's today without it. */
function DebtPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const voided = props.read.loan.status === 'VOID';
  const asOf = readAsOf(props.search);
  const allocated = useAllocated(props, !voided);
  const properties = useProperties(props);
  const debt = useQuery({
    queryKey: financingKeys.debt(props.realmId, props.epoch, props.loanId, asOf, false),
    queryFn: ({ signal }) => getRemainingDebt(props.client, props.loanId, { asOf, perProperty: false }, signal),
    enabled: !voided,
  });
  const perProperty = useQuery({
    queryKey: financingKeys.debt(props.realmId, props.epoch, props.loanId, asOf, true),
    queryFn: ({ signal }) => getRemainingDebt(props.client, props.loanId, { asOf, perProperty: true }, signal),
    enabled: !voided && allocated === 'allocated',
  });
  return (
    <RemainingDebtSection
      voided={voided}
      debt={voided ? undefined : debt}
      perProperty={allocated === 'allocated' ? { kind: 'read', value: perProperty } : allocated}
      properties={properties}
      asOf={asOf}
      onChoose={(day) => navigate(loanPath(props.realmId, props.loanId, 'ueberblick', asOfSearch(day)))}
      todayHref={loanPath(props.realmId, props.loanId)}
      allocationHref={loanPath(props.realmId, props.loanId, 'zuordnung')}
      statementsHref={loanPath(props.realmId, props.loanId, 'bankbestaetigungen')}
      transactionHref={(id) => transactionPath(props.realmId, id)}
      onRetry={() => {
        if (debt.isError) void debt.refetch();
        if (perProperty.isError) void perProperty.refetch();
      }}
    />
  );
}

/** „Zahlungen“ of the year in the URL (`?jahr=`), the current year in Berlin without it. */
function PaymentsPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const voided = props.read.loan.status === 'VOID';
  const year = readYear(props.search, (props.now ?? (() => new Date()))());
  const allocated = useAllocated(props, !voided);
  const properties = useProperties(props);
  const payments = useQuery({
    queryKey: financingKeys.payments(props.realmId, props.epoch, props.loanId, year, false),
    queryFn: ({ signal }) => getLoanPayments(props.client, props.loanId, { year, perProperty: false }, signal),
    enabled: !voided,
  });
  const perProperty = useQuery({
    queryKey: financingKeys.payments(props.realmId, props.epoch, props.loanId, year, true),
    queryFn: ({ signal }) => getLoanPayments(props.client, props.loanId, { year, perProperty: true }, signal),
    enabled: !voided && allocated === 'allocated' && payments.isSuccess,
  });
  const yearHref = (next: string) => loanPath(props.realmId, props.loanId, 'zahlungen', yearSearch(next));
  return (
    <PaymentsTab
      voided={voided}
      year={year}
      payments={voided ? undefined : payments}
      perProperty={allocated === 'allocated' ? { kind: 'read', value: perProperty } : allocated}
      properties={properties}
      yearHref={yearHref}
      onChoose={(next) => navigate(yearHref(next))}
      allocationHref={loanPath(props.realmId, props.loanId, 'zuordnung')}
      transactionHref={(id) => transactionPath(props.realmId, id)}
      onRetry={() => {
        if (payments.isError) void payments.refetch();
        if (perProperty.isError) void perProperty.refetch();
      }}
    />
  );
}

function StatementsPart(props: LoanPageProps & { readonly read: LoanRead }) {
  const queryClient = useQueryClient();
  const settle = useSettle(props);
  const voided = props.read.loan.status === 'VOID';
  const key = financingKeys.statements(props.realmId, props.epoch, props.loanId);
  const statements = useQuery({ queryKey: key, queryFn: ({ signal }) => listBalanceStatements(props.client, props.loanId, signal), enabled: !voided });
  return (
    <StatementsTab
      loan={props.read.loan}
      statements={voided ? undefined : statements}
      onRetry={() => void statements.refetch()}
      create={(body, idempotencyKey) => createBalanceStatement(props.client, props.loanId, body, idempotencyKey)}
      onCreated={() => {
        void queryClient.invalidateQueries({ queryKey: key });
        // The latest statement is part of the remaining debt (§41.6).
        void queryClient.invalidateQueries({ queryKey: financingKeys.debtOf(props.realmId, props.epoch, props.loanId) });
      }}
      voidStatement={(statement, reason) => voidBalanceStatement(props.client, props.loanId, statement, { reason })}
      onVoided={settle}
      {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
    />
  );
}
