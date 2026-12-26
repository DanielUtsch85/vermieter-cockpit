import type { ReactNode } from 'react';
import type { AcquisitionDto, Read } from '../../api/acquisitions';
import { ApiError } from '../../api/errors';
import type { LoanDto } from '../../api/loans';
import type { PageDto } from '../../api/transactions';
import { formatTimestamp } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { onLinkClick } from '../../navigation';
import { ACQUISITION_TABS, type AcquisitionTab } from '../../routing';
import { Badge } from '../Badge';
import { DataRow, OptionalText, TextList } from '../financing/form-parts';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { acquisitionStatusLabel, dayText, levelText, regimeText } from './acquisition-labels';
import { partiesText, propertyText, type AcquisitionNames } from './names';

const TAB_LABELS: Readonly<Record<AcquisitionTab, string>> = {
  ueberblick: 'Überblick',
  eigentum: 'Eigentum',
  kosten: 'Kosten und Zahlungen',
  aufteilung: 'Aufteilung',
  verteilung: 'Verteilung je Eigentümer',
};

const when = (value: string | null) => (value === null ? 'nicht erfasst' : (formatTimestamp(value) ?? value));

/** A flag of §58N with its level and details (rule 4; edge case 1). */
function flagText(flag: AcquisitionDto['flags'][number]): string {
  if (flag.code === 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER') {
    return `Eigentum ab ${dayText(flag.details.ownershipStart)} liegt vor dem Übergang von Besitz, Nutzen und Lasten am ${dayText(flag.details.economicTransferDate)} (${levelText(flag.level)}).`;
  }
  return `Hinweis ${String(flag.code)} (${levelText(flag.level)})`;
}

/**
 * One Acquisition (acquisition.md amendment of 2026-12-25, VC-X-128 rules 1 and 4): its name, the tabs as links (each its
 * own URL; „Überblick“ and „Eigentum“ of code PR 1, „Kosten und Zahlungen“ and „Aufteilung“ of code PR 2, „Verteilung je Eigentümer“ of code PR 3), and the tab's content. A
 * cancelled Acquisition is read-only throughout (edge case 10).
 */
export function AcquisitionDetailView(props: {
  readonly read: Loadable<Read<AcquisitionDto>>;
  readonly names: AcquisitionNames;
  readonly tab: AcquisitionTab;
  readonly tabHref: (tab: AcquisitionTab) => string;
  readonly listHref: string;
  readonly onRetry: () => void;
  readonly children: (read: Read<AcquisitionDto>) => ReactNode;
}) {
  const { read } = props;
  if (read.status === 'pending') {
    return (
      <>
        <PageTitle title="Erwerb" />
        <LoadingState label="Erwerb wird geladen …" />
      </>
    );
  }
  if (read.status === 'error') {
    return (
      <>
        <PageTitle title="Erwerb" />
        <ReadProblem error={read.error} onRetry={props.onRetry}>
          {read.error instanceof ApiError && read.error.status === 404 && <Link href={props.listHref}>Zur Liste der Erwerbe</Link>}
        </ReadProblem>
      </>
    );
  }
  const a = read.data.data;
  return (
    <>
      <PageTitle title={`Erwerb ${propertyText(props.names, a.propertyReferenceId)} vom ${dayText(a.contractDate)}`} />
      <p>
        <Badge label={acquisitionStatusLabel(a.status)} />
      </p>
      {a.status === 'CANCELLED' && <Notice tone="info">Storniert: Dieser Erwerb ist nur noch lesbar.</Notice>}
      <nav aria-label="Teile des Erwerbs">
        <ul className="flex flex-wrap gap-2">
          {ACQUISITION_TABS.map((tab) => (
            <li key={tab}>
              <a
                href={props.tabHref(tab)}
                aria-current={tab === props.tab ? 'page' : undefined}
                onClick={(event) => onLinkClick(event, props.tabHref(tab))}
                className={`inline-flex min-h-touch items-center rounded-input border px-4 ${tab === props.tab ? 'border-primary bg-info-bg font-semibold text-primary' : 'border-border bg-surface text-text'}`}
              >
                {TAB_LABELS[tab]}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {props.children(read.data)}
    </>
  );
}

/** The tab „Überblick“ (rule 4): the header fields of §27.1, the flags, „Finanziert durch“, and the commands below. */
export function OverviewTab(props: {
  readonly acquisition: AcquisitionDto;
  readonly names: AcquisitionNames;
  readonly loans: Loadable<PageDto<LoanDto>>;
  readonly loanHref: (loanId: string) => string;
  readonly ownershipHref: string;
  readonly onRetryLoans: () => void;
  readonly children: ReactNode;
}) {
  const a = props.acquisition;
  return (
    <>
      <section aria-labelledby="erwerb-kopf" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-kopf" className="text-section font-semibold">
          Angaben zum Erwerb
        </h2>
        <dl className="divide-y divide-border">
          <DataRow label="Objekt">
            <Link href={props.ownershipHref}>{propertyText(props.names, a.propertyReferenceId)}</Link>
          </DataRow>
          <DataRow label="Kaufpreis">{formatMoney(a.purchasePrice) ?? a.purchasePrice.amount}</DataRow>
          <DataRow label="Erworbener Anteil">{a.acquiredShare}</DataRow>
          <DataRow label="Vertrag vom">{dayText(a.contractDate)}</DataRow>
          <DataRow label="Übergang von Besitz, Nutzen und Lasten">
            {dayText(a.economicTransferDate)}
            {a.economicTransferRecordedAt !== null && (
              <span className="ml-2 text-muted">{`nachträglich erfasst am ${when(a.economicTransferRecordedAt)}`}</span>
            )}
            {a.economicTransferSourceReferences !== null && <TextList items={a.economicTransferSourceReferences} label="Quellen des Übergangs" />}
          </DataRow>
          <DataRow label="Eigentum ab">{dayText(a.transferDate)}</DataRow>
          {a.ownershipAlignedAt !== null && (
            <DataRow label="Eigentum angeglichen">
              {when(a.ownershipAlignedAt)}
              <TextList items={a.ownershipAlignmentSourceReferences} label="Quellen des Angleichens" />
            </DataRow>
          )}
          <DataRow label="Eintragung im Grundbuch">{dayText(a.landRegistryTransferDate)}</DataRow>
          <DataRow label="Aufteilung">{regimeText(a.allocationRegime)}</DataRow>
          <DataRow label="Käufer">{partiesText(props.names, a.buyerPartyIds)}</DataRow>
          <DataRow label="Verkäufer">{partiesText(props.names, a.sellerPartyIds)}</DataRow>
          <DataRow label="Quellen">
            <TextList items={a.sourceReferences} label="Quellen" />
          </DataRow>
          <DataRow label="Notizen">
            <OptionalText value={a.notes} />
          </DataRow>
          {a.confirmedAt !== null && <DataRow label="Bestätigt am">{when(a.confirmedAt)}</DataRow>}
          {a.cancelledAt !== null && (
            <DataRow label="Storniert am">
              {when(a.cancelledAt)}
              {a.cancellationReason !== null && <span className="ml-2">{`Grund: „${a.cancellationReason}“`}</span>}
            </DataRow>
          )}
        </dl>
        {a.flags.length > 0 && (
          <ul aria-label="Hinweise" className="flex flex-col gap-2">
            {a.flags.map((flag, i) => (
              <li key={i}>
                <Notice tone={flag.level === 'OPEN' ? 'warning' : 'info'}>{flagText(flag)}</Notice>
              </li>
            ))}
          </ul>
        )}
        {props.children}
      </section>
      <section aria-labelledby="erwerb-darlehen" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-darlehen" className="text-section font-semibold">
          Finanziert durch
        </h2>
        {props.loans.status === 'pending' && <LoadingState label="Darlehen werden geladen …" />}
        {props.loans.status === 'error' && <ReadProblem error={props.loans.error} onRetry={props.onRetryLoans} />}
        {props.loans.status === 'success' &&
          (props.loans.data.items.length === 0 ? (
            <p className="text-muted">Kein Darlehen nennt diesen Erwerb.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {props.loans.data.items.map((loan) => (
                <li key={loan.loanId}>
                  <Link
                    href={props.loanHref(loan.loanId)}
                  >{`Darlehen über ${formatMoney(loan.principalOriginal) ?? loan.principalOriginal.amount} vom ${dayText(loan.startDate)}`}</Link>
                </li>
              ))}
            </ul>
          ))}
      </section>
    </>
  );
}
