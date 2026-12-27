import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import { useState } from 'react';
import { ifMatchForVersion, type DeClient } from '../../api/client';
import {
  confirmTransaction,
  correctTransaction,
  getTransaction,
  listFinancialAccounts,
  listFinancialCategories,
  listPropertyReferences,
  listTransactions,
  putSplits,
  reverseTransaction,
  type TransactionRead,
} from '../../api/transactions';
import { downloadKassenbuch } from '../../api/exports';
import { listLoanChoices, listParties } from '../../api/loans';
import { getPaymentProposal } from '../../api/loan-figures';
import { listDeposits } from '../../api/security-deposits';
import type { MreTenant } from '../../api/tenants';
import { createReconciliation, getSplitProposal, getTenantTerms, getTransactionRentCoverage, listRentTenants } from '../../api/rent-reconciliations';
import { navigate } from '../../navigation';
import { realmKey } from '../../query';
import { AREAS, areaPath, transactionPath, wegEntryPath, wegPath } from '../../routing';
import { getHausgeldProposal, getSettlementProposal } from '../../api/weg-proposals';
import { membershipSearch } from '../../weg/membership-choice';
import { loadPlans, loadUnitWeg } from '../../weg/unit-weg';
import { hasFilters, readListParams, toApiQuery, toFilterQuery, toSearch, type ListParams } from '../../transactions/list-params';
import { correctable } from '../../transactions/correction-draft';
import { splitsEditable } from '../../transactions/split-draft';
import { rentKeys } from '../rent/rent-keys';
import { tenantKeys } from '../tenants/tenant-keys';
import { SplitProposal } from '../rent/SplitProposal';
import type { RentChoiceSource } from '../rent/TenantTermChoice';
import { TransactionRentSection } from '../rent/TransactionRent';
import { ConfirmAction } from './ConfirmAction';
import { KassenbuchDownload } from './KassenbuchDownload';
import { LoanProposal } from './LoanProposal';
import { CorrectionForm } from './CorrectionForm';
import { ReverseForm } from './ReverseForm';
import type { References } from './references';
import { TransactionDetailView } from './TransactionDetail';
import { TransactionListView } from './TransactionList';
import { SplitEditor } from './SplitEditor';
import { HausgeldProposal, SettlementProposal } from './WegProposals';
import { WegUnitsContext, type WegUnitSource } from './weg-units';

/**
 * The query keys of step 2. Each starts with the Realm and the session's epoch (ui-guide.md §7.3), so an answer of
 * another Realm or an earlier session is never found under the key of this one.
 */
export const transactionKeys = {
  list: (realmId: string, epoch: number, query: Readonly<Record<string, string>>) => realmKey(realmId, epoch, 'transactions', 'list', query),
  detail: (realmId: string, epoch: number, transactionId: string) => realmKey(realmId, epoch, 'transactions', 'detail', transactionId),
  /** Every list and detail of the Realm: what a split change, a confirm or a correction invalidates (§7.3: "Buchung und Listen"). */
  all: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'transactions'),
  accounts: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'financial-accounts', 'picker'),
  properties: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'property-references', 'picker'),
  categories: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'financial-categories'),
  /** The Loans the split editor of an outflow offers (F3); under the financing area's prefix, so its changes reach it. */
  loans: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'loans', 'picker'),
  /**
   * The Realm's Parties, which name a Loan's lender (Issue #420 point 3). One key for both areas: the financing area
   * reads them under this key too (`financingKeys.parties`), so there is one read and one cache of them, not two.
   */
  parties: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'parties', 'picker'),
  /** Every read of the financing area (`financingKeys.all`): a saved or confirmed Loan split changes its figures. */
  financing: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'loans'),
  /**
   * The deposits the split editor offers and the detail names (VC-X-125 rule 6); under the prefix of „Kautionen“
   * (`depositKeys.all`), so a command there reaches it.
   */
  deposits: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'security-deposits', 'picker'),
  /** Every read of „Kautionen“ (`depositKeys.all`): a saved or confirmed deposit split changes its figures. */
  allDeposits: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'security-deposits'),
  /**
   * The WEG of one Wohnung for the split editor and the detail (VC-X-127 rule 11), under the prefix of „WEG“
   * (`wegKeys.all`), so a command there reaches it.
   */
  wegUnit: (realmId: string, epoch: number, propertyReferenceId: string) => realmKey(realmId, epoch, 'wegs', 'unit', propertyReferenceId.toLowerCase()),
  /** Every read of „WEG“: a saved or confirmed WEG split changes a comparison and an assessment's `paid`. */
  allWegs: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'wegs'),
};

/** The deposits a split may name or names: `ACTIVE` and `CLOSED`, the first page of 200 (the pageSize the backend allows at most). */
const DEPOSIT_CHOICES = { status: 'ACTIVE,CLOSED', page: '1', pageSize: '200' } as const;

function useReferences(client: DeClient, realmId: string, epoch: number): References {
  const accounts = useQuery({ queryKey: transactionKeys.accounts(realmId, epoch), queryFn: ({ signal }) => listFinancialAccounts(client, signal) });
  const properties = useQuery({ queryKey: transactionKeys.properties(realmId, epoch), queryFn: ({ signal }) => listPropertyReferences(client, signal) });
  const categories = useQuery({ queryKey: transactionKeys.categories(realmId, epoch), queryFn: ({ signal }) => listFinancialCategories(client, signal) });
  return { accounts, properties, categories };
}

const transactionsArea = AREAS.find((area) => area.id === 'buchungen');
const wegArea = AREAS.find((area) => area.id === 'weg');

/** The WEG of the Wohnungen a booking names (VC-X-127 rule 11), read through the provider of weg-units.tsx. */
function wegUnitSource(client: DeClient, realmId: string, epoch: number): WegUnitSource {
  return {
    key: (id) => transactionKeys.wegUnit(realmId, epoch, id),
    load: (id, signal) => loadUnitWeg(client, id, signal),
    hrefs: {
      area: wegArea === undefined ? '' : areaPath(realmId, wegArea),
      statement: (wegId, membershipId, id) => `${wegEntryPath(realmId, wegId, 'jahresabrechnung', id)}${membershipSearch(membershipId)}`,
      assessment: (wegId, membershipId, id) => `${wegEntryPath(realmId, wegId, 'sonderumlagen', id)}${membershipSearch(membershipId)}`,
      plans: (wegId, membershipId) => `${wegPath(realmId, wegId, 'wirtschaftsplan')}${membershipSearch(membershipId)}`,
      transaction: (id) => transactionPath(realmId, id),
    },
  };
}

/** The Buchungen area of a Realm: the list at `…/buchungen?…`, one Transaction at `…/buchungen/<transactionId>`. */
export function TransactionsArea(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly transactionId: string | undefined;
  readonly search: string;
  /** MRE's Tenant list with the session's token, read in the browser only: it names a deposit (VC-X-125 rule 6). */
  readonly readTenants?: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
}) {
  const references = useReferences(props.client, props.realmId, props.epoch);
  const listHref = transactionsArea === undefined ? '' : areaPath(props.realmId, transactionsArea);
  return props.transactionId === undefined ? (
    <TransactionListPage {...props} references={references} listHref={listHref} />
  ) : (
    // One instance per Transaction: the editor state of one never carries over to another (correction chain, back/forward).
    <TransactionDetailPage key={props.transactionId} {...props} transactionId={props.transactionId} references={references} listHref={listHref} />
  );
}

function TransactionListPage(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly search: string;
  readonly references: References;
  readonly listHref: string;
}) {
  const params = readListParams(props.search);
  const query = toApiQuery(params);
  const list = useQuery({
    queryKey: transactionKeys.list(props.realmId, props.epoch, query),
    queryFn: ({ signal }) => listTransactions(props.client, query, signal),
  });
  const onFilter = (next: ListParams) => navigate(`${props.listHref}${toSearch(next)}`);
  // Issue #441: the Kassenbuch of exactly these filters (every page), offered once the list says how many it holds.
  const filters = toFilterQuery(params);
  const total = list.status === 'success' ? list.data.total : 0;
  const actions =
    total > 0 ? (
      <KassenbuchDownload
        key={JSON.stringify(filters)}
        realmId={props.realmId}
        epoch={props.epoch}
        filtered={hasFilters(params)}
        total={total}
        download={(dialect) => downloadKassenbuch(props.client, filters, dialect)}
      />
    ) : undefined;
  return (
    <TransactionListView
      realmId={props.realmId}
      params={params}
      list={list}
      references={props.references}
      onFilter={onFilter}
      onRetry={() => void list.refetch()}
      actions={actions}
    />
  );
}

function TransactionDetailPage(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly transactionId: string;
  readonly references: References;
  readonly listHref: string;
  readonly readTenants?: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
}) {
  const queryClient = useQueryClient();
  const read = useQuery({
    queryKey: transactionKeys.detail(props.realmId, props.epoch, props.transactionId),
    queryFn: ({ signal }) => getTransaction(props.client, props.transactionId, signal),
  });
  // The editor stays once shown: a later read (after a save or a 412) that is refused, or names a status without
  // splits, must not take the unsaved draft away (ui-guide.md §11); the editor says itself when it cannot save.
  const [editorShown, setEditorShown] = useState(false);
  // Confirmed here: the stored split set is frozen by the user's own decision, so the editor goes (its dialog says so).
  const [confirmedHere, setConfirmedHere] = useState(false);
  // The correction form stays once shown, as the editor does: a draft is not taken away by a later read (§11). „Stornieren“
  // is offered exactly where „Korrigieren“ is (§35.9, `reversible`), so it is shown with it and stays the same way.
  const [correctionShown, setCorrectionShown] = useState(false);
  // The editor's draft differs from the stored split set: „Buchung bestätigen“ waits until it is saved or discarded
  // (Entscheidung des Projektinhabers, 2026-11-11).
  const [draftUnsaved, setDraftUnsaved] = useState(false);
  // A correction or a reversal succeeded here: the answer of „Buchung bestätigen“ (status „Bestätigt“) is outdated and
  // goes (Issue #361 des Projektinhabers, 2026-11-16). The other of the two sections goes at once too, as it is absent
  // after a reload (`correctionShown` is only set by a correctable read); it would only show a greyed-out button
  // (Issue #381, „Nebenbei beobachtet“).
  const [doneHere, setDoneHere] = useState<'corrected' | 'reversed' | undefined>(undefined);
  const first = read.data;
  if (!editorShown && first !== undefined && read.status === 'success' && splitsEditable(first.transaction.status)) setEditorShown(true);
  if (!correctionShown && first !== undefined && read.status === 'success' && correctable(first.transaction)) setCorrectionShown(true);
  // No action on a state that is being read again or whose last read failed (an ETag that may be stale, §7.3).
  const stale = read.status !== 'success' || read.isFetching;
  // Step 6: the Transaction's rent reconciliations (a read, never MRE; api-design.md §37.2).
  const rent = useQuery({
    queryKey: rentKeys.transaction(props.realmId, props.epoch, props.transactionId),
    queryFn: ({ signal }) => getTransactionRentCoverage(props.client, props.transactionId, signal),
  });
  // F3 (Issue #409): the split editor of an outflow offers the Realm's Loans (first page of 200) and the payment proposal.
  // #420: the detail names the Loans its stored splits name, and „Korrigieren“ of an outflow offers them as the editor does;
  // the lender's name comes from the Parties, read only when there is a Loan to name.
  const t = first?.transaction;
  const loanSplits = editorShown && t !== undefined && t.direction === 'OUTFLOW';
  const correctionLoans = correctionShown && t !== undefined && t.direction === 'OUTFLOW';
  const namesLoan = t !== undefined && t.splits.some((split) => split.loanId !== null);
  const loans = useQuery({
    queryKey: transactionKeys.loans(props.realmId, props.epoch),
    queryFn: ({ signal }) => listLoanChoices(props.client, signal),
    enabled: loanSplits || correctionLoans || namesLoan,
  });
  const parties = useQuery({
    queryKey: transactionKeys.parties(props.realmId, props.epoch),
    queryFn: ({ signal }) => listParties(props.client, signal),
    enabled: loans.status === 'success' && loans.data.items.length > 0,
  });
  // VC-X-125 rule 6: the split editor offers the Realm's ACTIVE deposits, by the Tenant's name from MRE; the detail names
  // the deposits its stored splits name. The Tenants are read only when there is a deposit to name.
  const namesDeposit = t !== undefined && t.splits.some((split) => split.securityDepositId !== null);
  const deposits = useQuery({
    queryKey: transactionKeys.deposits(props.realmId, props.epoch),
    queryFn: ({ signal }) => listDeposits(props.client, DEPOSIT_CHOICES, signal),
    enabled: editorShown || namesDeposit,
  });
  const readTenants = props.readTenants;
  const tenants = useQuery({
    queryKey: tenantKeys.list(props.realmId, props.epoch),
    queryFn: ({ signal }) => (readTenants === undefined ? Promise.resolve([]) : readTenants(signal)),
    enabled: readTenants !== undefined && deposits.status === 'success' && deposits.data.items.length > 0,
    retry: false,
  });
  const depositNames = editorShown || namesDeposit ? { deposits, tenants } : {};
  const withLoans: References = {
    ...(loanSplits || correctionLoans || namesLoan ? { ...props.references, loans, parties } : props.references),
    ...depositNames,
  };
  const editorReferences: References = { ...(loanSplits ? withLoans : props.references), ...(editorShown ? { deposits, tenants } : {}) };
  // A confirm or a correction changes what counts as rent cash and as a Loan's payment: both are read again too (§7.3).
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: transactionKeys.all(props.realmId, props.epoch) });
    void queryClient.invalidateQueries({ queryKey: rentKeys.all(props.realmId, props.epoch) });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.financing(props.realmId, props.epoch), refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.allDeposits(props.realmId, props.epoch), refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.allWegs(props.realmId, props.epoch), refetchType: 'none' });
  };
  const wegSource = wegUnitSource(props.client, props.realmId, props.epoch);
  // #364: the Tenant and the term chosen from lists in both rent forms (api-design.md §37.7).
  const choiceSource: RentChoiceSource = {
    tenantsKey: rentKeys.tenants(props.realmId, props.epoch),
    loadTenants: (signal) => listRentTenants(props.client, signal),
    termsKey: (tenant, months) => rentKeys.tenantTerms(props.realmId, props.epoch, tenant, months.from, months.to),
    loadTerms: (tenant, months, signal) => getTenantTerms(props.client, tenant, months, signal),
  };
  const choices = first === undefined ? undefined : { source: choiceSource, bookingDate: first.transaction.bookingDate };
  const reload = async (): Promise<TransactionRead> => {
    const result = await read.refetch();
    if (result.status === 'error' || result.data === undefined) throw result.error ?? new Error('No Transaction read.');
    return result.data;
  };
  return (
    <WegUnitsContext.Provider value={wegSource}>
      <TransactionDetailView realmId={props.realmId} read={read} references={withLoans} listHref={props.listHref} onRetry={() => void read.refetch()} />
      {read.status === 'success' && (
        <TransactionRentSection
          realmId={props.realmId}
          coverage={rent}
          onRetry={() => void rent.refetch()}
          // Step 8: the manual match (api-design.md §37.1); a command of its own, never MRE (Entscheidung des Projektinhabers, 2026-11-11).
          create={(body, key) => createReconciliation(props.client, body, key)}
          onCreated={invalidate}
          {...(choices === undefined ? {} : { choices })}
        />
      )}
      {first !== undefined && (
        <ConfirmAction
          transaction={first.transaction}
          etag={first.etag}
          stale={stale}
          confirm={(ifMatch) => confirmTransaction(props.client, props.transactionId, ifMatch)}
          onConfirmed={() => {
            setConfirmedHere(true);
            invalidate();
          }}
          reload={() => void read.refetch()}
          draftUnsaved={draftUnsaved}
          superseded={doneHere !== undefined}
        />
      )}
      {editorShown && !confirmedHere && first !== undefined && (
        <SplitEditor
          key={props.transactionId}
          transaction={first.transaction}
          etag={first.etag}
          references={editorReferences}
          save={(body, ifMatch) => putSplits(props.client, props.transactionId, body, ifMatch)}
          reload={reload}
          onSaved={invalidate}
          onDraftChange={setDraftUnsaved}
          // Step 8: the rent split proposal fills the draft only; saving stays „Aufteilung speichern“ (§6.6 steps 2 and 3).
          // F3: the payment proposal of a Loan's plan, for an outflow, fills the draft the same way (§6.8, api-design.md §41.5).
          proposal={(slot) => (
            <>
              <SplitProposal
                slot={slot}
                references={props.references}
                load={(term, signal) => getSplitProposal(props.client, props.transactionId, term, signal)}
                queryKey={(term, version) => rentKeys.proposal(props.realmId, props.epoch, props.transactionId, version, term)}
                {...(choices === undefined ? {} : { choices })}
              />
              <LoanProposal
                slot={slot}
                references={editorReferences}
                load={(loanId, signal) => getPaymentProposal(props.client, loanId, props.transactionId, signal)}
              />
              {/* VC-X-127 rule 11: the Hausgeld and settlement proposals fill the draft only, after the Rückfrage. */}
              <HausgeldProposal
                slot={slot}
                references={props.references}
                load={(unit, signal) => getHausgeldProposal(props.client, props.transactionId, unit, signal)}
                loadPlans={(membershipId, signal) => loadPlans(props.client, membershipId, signal)}
              />
              <SettlementProposal
                slot={slot}
                references={props.references}
                load={(statementId, signal) => getSettlementProposal(props.client, props.transactionId, statementId, signal)}
              />
            </>
          )}
        />
      )}
      {correctionShown && doneHere !== 'reversed' && first !== undefined && (
        // §47.3 rule 6: while a draft is open, the booking and the If-Match it started from, not a read in between.
        <WithDraftBase value={first.transaction} ifMatch={first.etag ?? ifMatchForVersion(first.transaction.version)}>
          {(transaction, ifMatch, follow) => (
            <CorrectionForm
              realmId={props.realmId}
              transaction={transaction}
              etag={ifMatch}
              stale={stale}
              references={withLoans}
              correct={(body, sentIfMatch, key) => correctTransaction(props.client, props.transactionId, body, sentIfMatch, key)}
              onCorrected={() => {
                setDoneHere('corrected');
                invalidate();
              }}
              reload={() => {
                follow();
                void read.refetch();
              }}
            />
          )}
        </WithDraftBase>
      )}
      {correctionShown && doneHere !== 'corrected' && first !== undefined && (
        <WithDraftBase value={first.transaction} ifMatch={first.etag ?? ifMatchForVersion(first.transaction.version)}>
          {(transaction, ifMatch, follow) => (
            <ReverseForm
              realmId={props.realmId}
              transaction={transaction}
              etag={ifMatch}
              stale={stale}
              reverse={(body, sentIfMatch, key) => reverseTransaction(props.client, props.transactionId, body, sentIfMatch, key)}
              onReversed={() => {
                setDoneHere('reversed');
                invalidate();
              }}
              reload={() => {
                follow();
                void read.refetch();
              }}
            />
          )}
        </WithDraftBase>
      )}
    </WegUnitsContext.Provider>
  );
}
