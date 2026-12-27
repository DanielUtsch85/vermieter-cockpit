import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import { useState, type ReactNode } from 'react';
import type { DeClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import {
  confirmReconciliation,
  getMonthTerms,
  getReconciliation,
  getTermCoverage,
  listReconciliations,
  rejectReconciliation,
  releaseReconciliation,
  acknowledgeReturn,
  removeFromMre,
  suggestReconciliations,
  writeBackToMre,
} from '../../api/rent-reconciliations';
import { getTransaction } from '../../api/transactions';
import { currentMonth, readMonthFilters } from '../../rent/month-overview';
import type { MreTenantName } from '../../api/tenant-names';
import { rentListPath, rentMonthPath, type RentTermKey } from '../../routing';
import { rentKeys } from './rent-keys';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { transactionKeys } from '../transactions/TransactionsArea';
import { DecisionActions } from './DecisionActions';
import { MonthOverviewView, type TenantNamesRead } from './MonthOverview';
import { MreActions } from './MreActions';
import { ReconciliationDetailView } from './ReconciliationDetail';
import { ReturnAcknowledgement } from './ReturnHint';
import { readRentListParams, ReconciliationListView, rentListSearch } from './ReconciliationList';
import { SuggestForm } from './SuggestForm';
import { TermCoverageView } from './TermCoverage';
import type { ReadTermDocument } from './RentDocuments';
import type { NoticeSending } from './SendNotice';
import type { MreTenant } from '../../api/tenants';

interface AreaProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
}

/**
 * The area „Mieten“ of a Realm (ui-guide.md §3.1, §6.6; step 6 of §10; renamed from „Mietabgleich“ by api-design.md
 * §37.10, Entscheidung des Projektinhabers, 2026-12-12): the „Monatsübersicht“ of the current month at `…/mieten`
 * (Issue #440, §37.8), every term of another month at `…/mieten/monat/<YYYY-MM>`, suggestions and the list at
 * `…/mieten/abgleich` („Abgleich“), one reconciliation with its separate actions at `…/mieten/<id>`, and the coverage of
 * one MRE rent term at `…/mieten/termin/<mreTenantId>/<mreRentTerm>`. Rendering, a refetch or moving between them never
 * sends a command: every command is a click (§11). The sub-pages give the shell their title („Abgleich“, „Zuordnung“,
 * „Abdeckung eines Termins“, „Monatsübersicht“; Issue #353 des Projektinhabers, 2026-11-12, point 5).
 */
export function RentArea(
  props: AreaProps & {
    readonly reconciliationId: string | undefined;
    readonly rentTerm: RentTermKey | undefined;
    readonly rentMonth?: string | undefined;
    /** „Abgleich“: the list of rent reconciliations (`…/mieten/abgleich`). */
    readonly rentList?: boolean | undefined;
    readonly search: string;
    /** The Realm's name in MRE, for „In MRE öffnen“ on the month overview (§37.9 rule 6). */
    readonly realmName?: string | undefined;
    /**
     * Reads the Tenants' names from MRE's own list in the browser (§37.9 rule 2; `listMreTenantNames` with the session's
     * token). Without it the month overview shows the ids with a notice.
     */
    readonly readTenantNames?: ((signal: AbortSignal) => Promise<readonly MreTenantName[]>) | undefined;
    /** Reads a term's PDF from MRE in the browser (§37.12 rule 3); without it no „Dokumente (PDF)“ is offered. */
    readonly readRentDocument?: ReadTermDocument | undefined;
    /**
     * Reads MRE's list of Tenants in the browser (`listMreTenants`): the send dialog's recipients (§37.12 rule 5).
     * Without it, or without `readRentDocument` (the preview), no „Senden …“ is offered.
     */
    readonly readTenants?: ((signal: AbortSignal) => Promise<readonly MreTenant[]>) | undefined;
    /** The Realm's registered members, MRE's blind copies of a sent notice (§37.12, the owner's decision of 2026-12-16). */
    readonly realmMembers?: number | undefined;
  },
) {
  const listHref = rentListPath(props.realmId);
  if (props.reconciliationId !== undefined) {
    return <ReconciliationPage key={props.reconciliationId} {...props} reconciliationId={props.reconciliationId} listHref={listHref} />;
  }
  if (props.rentTerm !== undefined) {
    return <TermPage key={`${props.rentTerm.mreTenantId}/${props.rentTerm.mreRentTerm}`} {...props} rentTerm={props.rentTerm} listHref={listHref} />;
  }
  if (props.rentList === true) return <RentOverview {...props} listHref={listHref} />;
  const month = props.rentMonth ?? currentMonth(new Date());
  return <MonthPage key={month} {...props} month={month} listHref={listHref} />;
}

function RentOverview(props: AreaProps & { readonly search: string; readonly listHref: string }) {
  const queryClient = useQueryClient();
  const params = readRentListParams(props.search);
  const list = useQuery({
    queryKey: rentKeys.list(props.realmId, props.epoch, params),
    queryFn: ({ signal }) => listReconciliations(props.client, params, signal),
  });
  return (
    <>
      <PageTitle title="Abgleich" />
      <p>
        <Link href={rentMonthPath(props.realmId, currentMonth(new Date()))}>Monatsübersicht</Link>
      </p>
      <SuggestForm
        realmId={props.realmId}
        suggest={(body) => suggestReconciliations(props.client, body)}
        onSuggested={() => void queryClient.invalidateQueries({ queryKey: rentKeys.all(props.realmId, props.epoch) })}
      />
      <ReconciliationListView
        realmId={props.realmId}
        params={params}
        list={list}
        href={(next) => `${props.listHref}${rentListSearch(next)}`}
        onRetry={() => void list.refetch()}
      />
    </>
  );
}

function ReconciliationPage(props: AreaProps & { readonly reconciliationId: string; readonly listHref: string }) {
  const queryClient = useQueryClient();
  const read = useQuery({
    queryKey: rentKeys.detail(props.realmId, props.epoch, props.reconciliationId),
    queryFn: ({ signal }) => getReconciliation(props.client, props.reconciliationId, signal),
  });
  // Shown once read: a later read that fails must not take the drafts away (the actions say themselves when stale).
  const first = read.data;
  const transactionId = first?.reconciliation.transactionId;
  const transaction = useQuery({
    queryKey: transactionKeys.detail(props.realmId, props.epoch, transactionId ?? ''),
    queryFn: ({ signal }) => getTransaction(props.client, transactionId ?? '', signal),
    enabled: transactionId !== undefined,
  });
  const stale = read.status !== 'success' || read.isFetching;
  // A step of „Übertragung an MRE und Aufheben“ succeeded: the answer of the decision above is outdated and goes (Issue
  // #361 des Projektinhabers, 2026-11-16: no „An MRE wurde nichts übertragen“ next to a transfer).
  const [laterStep, setLaterStep] = useState(false);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: rentKeys.all(props.realmId, props.epoch) });
  const reload = () => void read.refetch();
  const id = props.reconciliationId;
  return (
    <>
      <PageTitle title="Zuordnung" />
      {read.status === 'pending' ? (
        <LoadingState label="Zuordnung wird geladen …" />
      ) : read.status === 'error' ? (
        <ReadProblem error={read.error} onRetry={reload}>
          {read.error instanceof ApiError && read.error.status === 404 && <Link href={props.listHref}>Zum Abgleich</Link>}
        </ReadProblem>
      ) : (
        <ReconciliationDetailView realmId={props.realmId} r={read.data.reconciliation} etag={read.data.etag} transaction={transaction} />
      )}
      {first !== undefined && (
        <>
          {/* §37.15 Frage 1: only while the current read carries the hint; the release stays in „MRE und Aufheben“ below. */}
          {read.data?.reconciliation.returnHint != null && (
            <ReturnAcknowledgement
              hint={read.data.reconciliation.returnHint}
              stale={stale}
              acknowledge={(returnTransactionId) => acknowledgeReturn(props.client, id, returnTransactionId)}
              onChanged={invalidate}
            />
          )}
          {/* §47.3 rule 6: while a draft is open, the reconciliation and the If-Match it started from, not a read in between. */}
          <WithDraftBase value={first.reconciliation} ifMatch={first.etag}>
            {(reconciliation, etag, follow) => (
              <DecisionActions
                reconciliation={reconciliation}
                etag={etag}
                stale={stale}
                confirm={(amount, ifMatch) => confirmReconciliation(props.client, id, amount, ifMatch)}
                reject={(reason, ifMatch) => rejectReconciliation(props.client, id, reason, ifMatch)}
                onChanged={invalidate}
                reload={() => {
                  follow();
                  reload();
                }}
                superseded={laterStep}
              />
            )}
          </WithDraftBase>
          <WithDraftBase value={first.reconciliation} ifMatch={first.etag}>
            {(reconciliation, etag, follow) => (
              <MreActions
                realmId={props.realmId}
                reconciliation={reconciliation}
                etag={etag}
                stale={stale}
                writeBack={(ifMatch) => writeBackToMre(props.client, id, ifMatch)}
                release={(reason, ifMatch) => releaseReconciliation(props.client, id, reason, ifMatch)}
                remove={(ifMatch) => removeFromMre(props.client, id, ifMatch)}
                onChanged={() => {
                  setLaterStep(true);
                  invalidate();
                }}
                reload={() => {
                  follow();
                  reload();
                }}
              />
            )}
          </WithDraftBase>
        </>
      )}
    </>
  );
}

function TermPage(
  props: AreaProps & {
    readonly rentTerm: RentTermKey;
    readonly listHref: string;
    readonly readTenantNames?: ((signal: AbortSignal) => Promise<readonly MreTenantName[]>) | undefined;
    readonly readRentDocument?: ReadTermDocument | undefined;
    readonly readTenants?: ((signal: AbortSignal) => Promise<readonly MreTenant[]>) | undefined;
    /** The Realm's registered members, MRE's blind copies of a sent notice (§37.12, the owner's decision of 2026-12-16). */
    readonly realmMembers?: number | undefined;
  },
) {
  const { mreTenantId, mreRentTerm } = props.rentTerm;
  const coverage = useQuery({
    queryKey: rentKeys.term(props.realmId, props.epoch, props.rentTerm),
    queryFn: ({ signal }) => getTermCoverage(props.client, mreTenantId, mreRentTerm, signal),
  });
  // The name for the PDF's file name only (§37.12 rule 3), from the month overview's read of MRE's list; never shown here.
  const { readTenantNames } = props;
  const names = useQuery({
    queryKey: rentKeys.tenantNames(props.realmId, props.epoch),
    queryFn: ({ signal }) => (readTenantNames === undefined ? Promise.reject(new Error('no tenant read')) : readTenantNames(signal)),
    enabled: readTenantNames !== undefined && props.readRentDocument !== undefined,
    retry: false,
  });
  const tenantName = names.data?.find((t) => t.id === mreTenantId)?.name ?? '';
  let body: ReactNode;
  if (coverage.status === 'pending') body = <LoadingState label="Abdeckung wird geladen (DE und MRE) …" />;
  else if (coverage.status === 'error') {
    body = (
      <ReadProblem error={coverage.error} onRetry={() => void coverage.refetch()}>
        {coverage.error instanceof ApiError && coverage.error.status === 503 && (
          <p>
            Die Anmeldeprüfung bei MRE ist nicht erreichbar; deshalb sind auch die Zuordnungen von DE gerade nicht lesbar. Eine Aussage zur Deckung ist so nicht
            möglich.
          </p>
        )}
      </ReadProblem>
    );
  } else {
    body = (
      <TermCoverageView
        realmId={props.realmId}
        coverage={coverage.data}
        readDocument={props.readRentDocument}
        tenantName={tenantName}
        sending={noticeSending(props)}
      />
    );
  }
  return (
    <>
      <PageTitle title="Abdeckung eines Termins" />
      <div>
        <button type="button" className={secondaryButtonClass} disabled={coverage.isFetching} onClick={() => void coverage.refetch()}>
          Abdeckung neu laden
        </button>
      </div>
      {body}
    </>
  );
}

/**
 * „Monatsübersicht“ (Issue #440, api-design.md §37.8, §37.9): one read of the month and one read of the Tenants' names in
 * MRE, never a command. A failed name read never hides the month (§37.9 rule 2).
 */
function MonthPage(
  props: AreaProps & {
    readonly month: string;
    readonly search: string;
    readonly listHref: string;
    readonly realmName?: string | undefined;
    readonly readTenantNames?: ((signal: AbortSignal) => Promise<readonly MreTenantName[]>) | undefined;
    readonly readRentDocument?: ReadTermDocument | undefined;
    readonly readTenants?: ((signal: AbortSignal) => Promise<readonly MreTenant[]>) | undefined;
    /** The Realm's registered members, MRE's blind copies of a sent notice (§37.12, the owner's decision of 2026-12-16). */
    readonly realmMembers?: number | undefined;
  },
) {
  const read = useQuery({
    queryKey: rentKeys.month(props.realmId, props.epoch, props.month),
    queryFn: ({ signal }) => getMonthTerms(props.client, props.month, signal),
  });
  const { readTenantNames } = props;
  const names = useQuery({
    queryKey: rentKeys.tenantNames(props.realmId, props.epoch),
    queryFn: ({ signal }) => (readTenantNames === undefined ? Promise.reject(new Error('no tenant read')) : readTenantNames(signal)),
    enabled: readTenantNames !== undefined,
    retry: false,
  });
  const namesRead: TenantNamesRead =
    readTenantNames === undefined || names.status === 'error'
      ? { status: 'error' }
      : names.status === 'success'
        ? { status: 'success', data: names.data }
        : { status: 'pending' };
  return (
    <>
      <PageTitle title="Monatsübersicht" />
      <p>
        <Link href={props.listHref}>Abgleich</Link>
      </p>
      <MonthOverviewView
        realmId={props.realmId}
        realmName={props.realmName}
        month={props.month}
        search={props.search}
        filters={readMonthFilters(props.search)}
        names={namesRead}
        read={read}
        onRetry={() => void read.refetch()}
        authUnreachable={read.error instanceof ApiError && read.error.status === 503}
        readDocument={props.readRentDocument}
        sending={noticeSending(props)}
      />
    </>
  );
}

/** The send dialog's reads (§37.12 rule 5): both MRE reads in the browser, or no „Senden …“ at all. */
function noticeSending(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly readRentDocument?: ReadTermDocument | undefined;
  readonly readTenants?: ((signal: AbortSignal) => Promise<readonly MreTenant[]>) | undefined;
  readonly realmMembers?: number | undefined;
}): NoticeSending | undefined {
  const { readRentDocument, readTenants } = props;
  if (readRentDocument === undefined || readTenants === undefined) return undefined;
  return { client: props.client, realmId: props.realmId, epoch: props.epoch, readTenants, readDocument: readRentDocument, realmMembers: props.realmMembers };
}
