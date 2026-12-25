import type { ReactNode } from 'react';
import { ApiError } from '../../api/errors';
import type { TransactionRead, TransactionSplitDto } from '../../api/transactions';
import { formatBusinessDate } from '../../format/dates';
import { depositPath, transactionPath } from '../../routing';
import { DateText, MoneyText, TimestampText } from '../format';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { TechnicalDetails, versionText } from '../technical';
import { correctionRoleLabel, directionLabel, provenanceLabel } from './labels';
import { accountName, categoryName, depositName, loanName, propertyName, type References } from './references';
import { StatusBadge } from './TransactionList';
import { assessmentChoices, findChoice, statementChoices } from '../../weg/unit-weg';
import { useUnitWeg, useWegUnits } from './weg-units';

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function TransactionLink({ realmId, id, children }: { readonly realmId: string; readonly id: string; readonly children: ReactNode }) {
  return <Link href={transactionPath(realmId, id)}>{children}</Link>;
}

/** The page's title while the Transaction is not read (yet): the shell shows it as the `h1`. */
const UNREAD_TITLE = 'Buchung';

/**
 * One Transaction (ui-guide.md §6.3, §10 step 2): date, amount and direction, counterparty, purpose, origin, status,
 * account with its name, references of the splits, and the correction chain as the visible history (§6.1: no audit
 * timeline in version 1). Read only: the actions are their own sections below it, shown by the page for the statuses
 * that allow them: „Buchung bestätigen“ (`ConfirmAction`), the split editor of step 3 (`SplitEditor`) and „Korrigieren“
 * (`CorrectionForm`) of step 4, and „Stornieren“ (`ReverseForm`, §35.9). A `404` says "not found or not accessible", never where it might exist.
 * The page's title is „Buchung vom <date>“ (`PageTitle`: the shell's `h1`, with „Buchungen“ in the breadcrumbs; Issue
 * #353 des Projektinhabers, 2026-11-12, point 5); the card of its data and every section below are `h2`.
 */
export function TransactionDetailView(props: {
  readonly realmId: string;
  readonly read: Loadable<TransactionRead>;
  readonly references: References;
  readonly listHref: string;
  readonly onRetry: () => void;
}) {
  const { read } = props;
  if (read.status === 'pending') {
    return (
      <>
        <PageTitle title={UNREAD_TITLE} />
        <LoadingState label="Buchung wird geladen …" />
      </>
    );
  }
  if (read.status === 'error') {
    return (
      <>
        <PageTitle title={UNREAD_TITLE} />
        <ReadProblem error={read.error} onRetry={props.onRetry}>
          {read.error instanceof ApiError && read.error.status === 404 && <Link href={props.listHref}>Zur Buchungsliste</Link>}
        </ReadProblem>
      </>
    );
  }
  const { transaction: t, etag } = read.data;
  const title = `Buchung vom ${formatBusinessDate(t.bookingDate) ?? t.bookingDate}`;
  const references = props.references;
  return (
    <>
      <PageTitle title={title} />
      <section aria-labelledby="buchung" className="rounded-card border border-border bg-surface p-6">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h2 id="buchung" className="text-section font-semibold">
            Angaben zur Buchung
          </h2>
          <StatusBadge code={t.status} />
        </div>
        <dl className="divide-y divide-border">
          <Row label="Betrag">
            <MoneyText money={t.amount} direction={t.direction} /> <span className="text-muted">({directionLabel(t.direction).text})</span>
          </Row>
          <Row label="Buchungsdatum">
            <DateText value={t.bookingDate} />
          </Row>
          <Row label="Wertstellung">
            <DateText value={t.valueDate} />
          </Row>
          <Row label="Gegenpartei">
            {t.counterpartyNameRaw === null && t.counterpartyIbanRaw === null ? (
              <span className="text-muted">Keine Angabe (nur bei Bankimporten vorhanden)</span>
            ) : (
              <>
                {t.counterpartyNameRaw ?? <span className="text-muted">Name nicht angegeben</span>}
                {t.counterpartyIbanRaw !== null && <span className="block font-mono text-label">{t.counterpartyIbanRaw}</span>}
                <span className="block text-label text-muted">Wie in der Bankdatei angegeben</span>
              </>
            )}
          </Row>
          <Row label="Verwendungszweck">{t.description ?? <span className="text-muted">Ohne Verwendungszweck</span>}</Row>
          <Row label="Herkunft">{provenanceLabel(t.provenance).text}</Row>
          <Row label="Konto">
            <IdText name={accountName(references, t.financialAccountId)} id={t.financialAccountId} />
          </Row>
          <Row label="Objekt der Buchung">
            {t.propertyReferenceId === null ? (
              <span className="text-muted">Keines (Objekte können auch an der Aufteilung hängen)</span>
            ) : (
              <IdText name={propertyName(references, t.propertyReferenceId)} id={t.propertyReferenceId} />
            )}
          </Row>
          <Row label="Angelegt">
            <TimestampText value={t.createdAt} />
          </Row>
          <Row label="Bestätigt">
            {t.confirmedAt === null ? (
              <span className="text-muted">Noch nicht bestätigt</span>
            ) : (
              <>
                <TimestampText value={t.confirmedAt} />
                {t.confirmedBy !== null && <span className="text-muted"> von {t.confirmedBy}</span>}
              </>
            )}
          </Row>
        </dl>
        <TechnicalDetails
          entries={[
            ['Buchungs-ID', t.transactionId],
            ['Version', versionText(t.version, etag)],
            ['Konto-ID', t.financialAccountId],
            ...(t.propertyReferenceId === null ? [] : [['Objekt-ID', t.propertyReferenceId] as const]),
          ]}
        />
      </section>
      <CorrectionChain realmId={props.realmId} transaction={t} />
      <Splits realmId={props.realmId} splits={read.data.transaction.splits} references={references} />
    </>
  );
}

/** The correction chain (api-design.md §35.4): original, reversal and replacement, each a link to its own detail. */
function CorrectionChain({ realmId, transaction: t }: { readonly realmId: string; readonly transaction: TransactionRead['transaction'] }) {
  const links: ReactNode[] = [];
  if (t.correctionRole !== null && t.correctionOfTransactionId !== null) {
    links.push(
      <li key="of">
        {`${correctionRoleLabel(t.correctionRole).text} zur `}
        <TransactionLink realmId={realmId} id={t.correctionOfTransactionId}>
          korrigierten Buchung
        </TransactionLink>
      </li>,
    );
  }
  if (t.reversalTransactionId !== null) {
    links.push(
      <li key="reversal">
        <TransactionLink realmId={realmId} id={t.reversalTransactionId}>
          Storno dieser Buchung
        </TransactionLink>
      </li>,
    );
  }
  if (t.replacementTransactionId !== null) {
    links.push(
      <li key="replacement">
        <TransactionLink realmId={realmId} id={t.replacementTransactionId}>
          Ersatzbuchung
        </TransactionLink>
      </li>,
    );
  }
  return (
    <section aria-labelledby="korrektur" className="rounded-card border border-border bg-surface p-6">
      <h2 id="korrektur" className="mb-2 text-section font-semibold">
        Korrekturen
      </h2>
      {links.length === 0 ? <p className="text-muted">Keine Korrektur verknüpft.</p> : <ul className="flex flex-col gap-1">{links}</ul>}
    </section>
  );
}

/** The references a split names (api-design.md §33.2); each id with the name where the client has one. */
function SplitReferences({ realmId, split, references }: { readonly realmId: string; readonly split: TransactionSplitDto; readonly references: References }) {
  const entries: ReactNode[] = [];
  if (split.propertyReferenceId !== null) {
    entries.push(
      <li key="property">
        Objekt: <IdText name={propertyName(references, split.propertyReferenceId)} id={split.propertyReferenceId} />
      </li>,
    );
  }
  // A Loan by its name, the id in the `title` as for account and object (Issue #420 point 1); the same text as the editor.
  if (split.loanId !== null) {
    entries.push(
      <li key="loan">
        Darlehen: <IdText name={loanName(references, split.loanId)} id={split.loanId} />
      </li>,
    );
  }
  // A deposit by its Tenant's name from MRE, linked to it in „Kautionen“ (VC-X-125 rule 6), the id in the `title`.
  if (split.securityDepositId !== null) {
    entries.push(
      <li key="deposit">
        Kaution:{' '}
        <Link href={depositPath(realmId, split.securityDepositId)}>
          <IdText name={depositName(references, split.securityDepositId)} id={split.securityDepositId} />
        </Link>
      </li>,
    );
  }
  // VC-X-127 rule 11: a Jahresabrechnung or Sonderumlage by its name, linked to it in „WEG“, the id in the `title`.
  if (split.wegAnnualStatementId !== null) {
    entries.push(<WegEntryName key="statement" kind="statement" id={split.wegAnnualStatementId} unit={split.propertyReferenceId} />);
  }
  if (split.wegSpecialAssessmentId !== null) {
    entries.push(<WegEntryName key="assessment" kind="assessment" id={split.wegSpecialAssessmentId} unit={split.propertyReferenceId} />);
  }
  return entries.length === 0 ? <span className="text-muted">Kein Bezug</span> : <ul>{entries}</ul>;
}

/** A split's Jahresabrechnung or Sonderumlage: „Jahresabrechnung {Jahr} ({WEG})“ with its link, the id while it is not read. */
function WegEntryName(props: { readonly kind: 'statement' | 'assessment'; readonly id: string; readonly unit: string | null }) {
  const source = useWegUnits();
  const unit = useUnitWeg(props.unit ?? undefined);
  const label = props.kind === 'statement' ? 'Jahresabrechnung' : 'Sonderumlage';
  const choice =
    unit?.status === 'success' ? findChoice(props.kind === 'statement' ? statementChoices(unit.data) : assessmentChoices(unit.data), props.id) : undefined;
  if (choice === undefined || source === undefined) {
    return (
      <li>
        {label}: <IdText id={props.id} />
      </li>
    );
  }
  const href =
    props.kind === 'statement'
      ? source.hrefs.statement(choice.wegId, choice.membershipId, choice.id)
      : source.hrefs.assessment(choice.wegId, choice.membershipId, choice.id);
  return (
    <li>
      <Link href={href}>
        <IdText name={choice.text} id={props.id} />
      </Link>
    </li>
  );
}

/**
 * One cell of the split table. Below `sm` the rows are cards (Issue #352 point 1, ui-guide.md §4.2: the amount must not
 * be lost on a phone): each cell is a line with its column name in front (CSS `content`, so the text of the cell stays
 * what it is) and nothing scrolls sideways; from `sm` on it is the plain table in its frame.
 */
function Cell({ label, className = '', children }: { readonly label: string; readonly className?: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className={`p-2 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)] ${className}`}
    >
      <div className="min-w-0 max-sm:text-right">{children}</div>
    </td>
  );
}

function Splits({
  realmId,
  splits,
  references,
}: {
  readonly realmId: string;
  readonly splits: readonly TransactionSplitDto[];
  readonly references: References;
}) {
  return (
    <section aria-labelledby="aufteilung" className="rounded-card border border-border bg-surface p-6">
      <h2 id="aufteilung" className="mb-2 text-section font-semibold">
        Aufteilung
      </h2>
      {splits.length === 0 ? (
        <p className="text-muted">Noch nicht aufgeteilt.</p>
      ) : (
        <div className="sm:overflow-x-auto">
          <table className="w-full text-left max-sm:block">
            <caption className="sr-only">Aufteilung der Buchung</caption>
            <thead className="border-b border-border text-label text-muted max-sm:sr-only">
              <tr>
                <th scope="col" className="p-2">
                  Position
                </th>
                <th scope="col" className="p-2">
                  Kategorie
                </th>
                <th scope="col" className="min-w-[8rem] p-2 text-right">
                  Betrag
                </th>
                <th scope="col" className="p-2">
                  Bezug
                </th>
                <th scope="col" className="p-2">
                  Beschreibung
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border max-sm:block">
              {splits.map((split) => (
                <tr key={split.splitId} className="max-sm:block max-sm:py-2">
                  <Cell label="Position" className="tabular-nums">
                    {split.position}
                  </Cell>
                  <Cell label="Kategorie">
                    <IdText name={categoryName(references, split.financialCategoryCode)} id={split.financialCategoryCode} missing="Unbekannte Kategorie" />
                  </Cell>
                  <Cell label="Betrag" className="whitespace-nowrap text-right">
                    <MoneyText money={split.amount} />
                  </Cell>
                  <Cell label="Bezug">
                    <SplitReferences realmId={realmId} split={split} references={references} />
                  </Cell>
                  <Cell label="Beschreibung">{split.description ?? <span className="text-muted">Ohne Beschreibung</span>}</Cell>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
