import type { ReactNode } from 'react';
import { ApiError } from '../../api/errors';
import type { LoanDto, LoanRead } from '../../api/loans';
import { onLinkClick } from '../../navigation';
import type { LoanTab } from '../../routing';
import { Badge } from '../Badge';
import { formatBusinessDate } from '../../format/dates';
import { DateText, MoneyText, TimestampText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
import { TechnicalDetails, versionText } from '../technical';
import { closingReasonText, loanStatusLabel } from './financing-labels';
import { DataRow, NO_ENTRY, OptionalText, TextList } from '../forms/form-parts';
import { acquisitionName, partyName, type FinancingNames } from './names';

/** The tabs in the order of ui-guide.md §6.8 (steps F1 and F2 of Issue #409); each tab is its own URL. */
const TABS: readonly (readonly [tab: LoanTab, label: string])[] = [
  ['ueberblick', 'Überblick'],
  ['konditionen', 'Konditionen'],
  ['plan', 'Plan'],
  ['zahlungen', 'Zahlungen'],
  ['zuordnung', 'Zuordnung'],
  ['bankbestaetigungen', 'Bankbestätigungen'],
];

/** The page's title while the Loan is not read (yet). */
const UNREAD_TITLE = 'Darlehen';

/** „Darlehen bei <Kreditgeber>“: the lender names the Loan; its id stays in „Technische Angaben“. */
export function loanTitle(loan: LoanDto, names: FinancingNames): string {
  const lender = partyName(names, loan.lenderPartyId);
  return lender === undefined ? UNREAD_TITLE : `Darlehen bei ${lender}`;
}

/**
 * One Loan (ui-guide.md §6.8; Issue #409, steps F1 and F2): the title names the lender, the tabs are links (each tab has its own
 * URL, so a tab is reproducible and Back works), and the tab shown is the page's content. A `404` says "not found or
 * not accessible", never where it might exist. The tab's content is passed by the page (`children`).
 */
export function LoanDetailView(props: {
  readonly read: Loadable<LoanRead>;
  readonly names: FinancingNames;
  readonly tab: LoanTab;
  readonly tabHref: (tab: LoanTab) => string;
  readonly listHref: string;
  readonly onRetry: () => void;
  readonly children: (read: LoanRead) => ReactNode;
}) {
  const { read } = props;
  if (read.status === 'pending') {
    return (
      <>
        <PageTitle title={UNREAD_TITLE} />
        <LoadingState label="Darlehen wird geladen …" />
      </>
    );
  }
  if (read.status === 'error') {
    return (
      <>
        <PageTitle title={UNREAD_TITLE} />
        <ReadProblem error={read.error} onRetry={props.onRetry}>
          {read.error instanceof ApiError && read.error.status === 404 && <Link href={props.listHref}>Zur Darlehensliste</Link>}
        </ReadProblem>
      </>
    );
  }
  return (
    <>
      <PageTitle title={loanTitle(read.data.loan, props.names)} />
      <nav aria-label="Teile des Darlehens">
        <ul className="flex flex-wrap gap-2">
          {TABS.map(([tab, label]) => (
            <li key={tab}>
              <a
                href={props.tabHref(tab)}
                aria-current={tab === props.tab ? 'page' : undefined}
                onClick={(event) => onLinkClick(event, props.tabHref(tab))}
                className={`inline-flex min-h-touch items-center rounded-input border px-4 ${tab === props.tab ? 'border-primary bg-info-bg font-semibold text-primary' : 'border-border bg-surface text-text'}`}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {props.children(read.data)}
    </>
  );
}

/** The tab „Überblick“: the contract as stored, its status, and the technical details collapsed at the end. */
export function LoanOverview({
  read,
  names,
  successor,
  acquisitionHref,
  borrowersSince,
}: {
  readonly read: LoanRead;
  readonly names: FinancingNames;
  /** A closed Loan's successor (step F4, rule 3): a link with its name, not the id. */
  readonly successor?: { readonly href: string; readonly name: string };
  /** The financed Acquisition's „Überblick“ in „Erwerbe“ (VC-X-128 rule 14). */
  readonly acquisitionHref?: (acquisitionId: string) => string;
  /** VC-X-149: the start of the latest borrower period when it is not the first: „Darlehensnehmer (ab {Datum})“. */
  readonly borrowersSince?: string;
}) {
  const { loan, etag } = read;
  return (
    <section aria-labelledby="darlehen-angaben" className="rounded-card border border-border bg-surface p-6">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 id="darlehen-angaben" className="text-section font-semibold">
          Angaben zum Darlehen
        </h2>
        <Badge label={loanStatusLabel(loan.status)} />
      </div>
      <dl className="divide-y divide-border">
        <DataRow label="Kreditgeber">
          <IdText name={partyName(names, loan.lenderPartyId)} id={loan.lenderPartyId} />
        </DataRow>
        <DataRow label={borrowersSince === undefined ? 'Darlehensnehmer' : `Darlehensnehmer (ab ${formatBusinessDate(borrowersSince) ?? borrowersSince})`}>
          <ul aria-label="Darlehensnehmer" className="flex flex-col gap-1">
            {loan.borrowerPartyIds.map((id) => (
              <li key={id}>
                <IdText name={partyName(names, id)} id={id} />
              </li>
            ))}
          </ul>
        </DataRow>
        <DataRow label="Ursprungsbetrag">
          <MoneyText money={loan.principalOriginal} />
        </DataRow>
        <DataRow label="Vertragsdatum">
          <DateText value={loan.startDate} />
        </DataRow>
        <DataRow label="Auszahlung">
          <DateText value={loan.disbursementDate} missing={NO_ENTRY} />
        </DataRow>
        <DataRow label="Geschuldet ab">
          <DateText value={loan.debtFrom} />
          <span className="block text-label text-muted">Die Auszahlung, ohne sie das Vertragsdatum.</span>
        </DataRow>
        <DataRow label="Fälligkeit">
          <DateText value={loan.maturityDate} missing={NO_ENTRY} />
        </DataRow>
        <DataRow label="Vertragsnummer">
          <OptionalText value={loan.contractNumber} />
        </DataRow>
        <DataRow label="Finanzierter Erwerb">
          {loan.acquisitionId === null ? (
            <span className="text-muted">{NO_ENTRY}</span>
          ) : (
            <>
              <IdText name={acquisitionName(names, loan.acquisitionId)} id={loan.acquisitionId} />
              {acquisitionHref !== undefined && (
                <span className="ml-2">
                  <Link href={acquisitionHref(loan.acquisitionId)}>Erwerb öffnen</Link>
                </span>
              )}
            </>
          )}
        </DataRow>
        <DataRow label="Nachweise">
          <TextList items={loan.sourceReferences} label="Nachweise" />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={loan.notes} />
        </DataRow>
        {loan.status === 'VOID' && (
          <DataRow label="Ungültig gesetzt">
            <TimestampText value={loan.voidedAt} />
            <span className="block">
              Grund: <OptionalText value={loan.voidReason} expected />
            </span>
          </DataRow>
        )}
        {loan.status === 'CLOSED' && (
          <DataRow label="Abgeschlossen">
            <DateText value={loan.closingDate} />
            <span className="block">{loan.closingReason === null ? 'Grund nicht verfügbar' : closingReasonText(loan.closingReason)}</span>
            {loan.closingNote !== null && <span className="block">{loan.closingNote}</span>}
          </DataRow>
        )}
        {successor !== undefined && (
          <DataRow label="Nachfolgedarlehen">
            <Link href={successor.href}>{successor.name}</Link>
          </DataRow>
        )}
        <DataRow label="Angelegt">
          <TimestampText value={loan.createdAt} />
        </DataRow>
      </dl>
      <TechnicalDetails
        entries={[
          ['Darlehens-ID', loan.loanId],
          ['Version', versionText(loan.version, etag)],
          ['Kreditgeber-ID', loan.lenderPartyId],
          ['Darlehensnehmer-IDs', loan.borrowerPartyIds.join(', ')],
          ...(loan.acquisitionId === null ? [] : [['Erwerbs-ID', loan.acquisitionId] as const]),
          ...(loan.refinancedByLoanId === null || successor !== undefined ? [] : [['Nachfolgedarlehen-ID', loan.refinancedByLoanId] as const]),
        ]}
      />
    </section>
  );
}
