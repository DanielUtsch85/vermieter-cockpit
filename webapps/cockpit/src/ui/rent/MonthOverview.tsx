import { useState } from 'react';
import type { MonthTermsDto } from '../../api/rent-reconciliations';
import type { MreTenantName } from '../../api/tenant-names';
import {
  COVERAGE_FILTERS,
  MRE_FILTERS,
  filterMonthItems,
  monthFilterSearch,
  monthName,
  mreMonthPagePath,
  mreStateText,
  openCounter,
  stepMonth,
  tenantLabels,
  type MonthFilters,
  type TenantLabel,
} from '../../rent/month-overview';
import { rentMonthPath, rentTermPath, tenantPath } from '../../routing';
import { MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { coverageShortText } from './rent-labels';
import { TermDate } from './RentParts';
import { SentNotices, TermDocuments, type ReadTermDocument } from './RentDocuments';
import { SendNotice, type NoticeSending } from './SendNotice';
import { MonthReturnHints } from './ReturnHint';

type Item = MonthTermsDto['items'][number];

/** „Offen“: the signed open amount; a negative one is „Überzahlt“ with its amount (decision 2), `null` unknown, never paid. */
function OpenText({ item }: { readonly item: Item }) {
  const open = item.openAmount;
  if (open === null)
    return (
      <>
        {'Offen: '}
        <span className="text-muted">unbekannt</span>
      </>
    );
  if (open.amount.startsWith('-'))
    return (
      <>
        {'Überzahlt: '}
        <MoneyText money={{ ...open, amount: open.amount.slice(1) }} />
      </>
    );
  return (
    <>
      {'Offen: '}
      <MoneyText money={open} />
    </>
  );
}

/**
 * „Stand laut MRE“ (§37.9 rule 3): MRE's own state with „gezahlt x von y“ (MRE's settlement of its „Rent due“, the
 * carried balance included); „–“ when MRE has no state for the row (a DE-only term, edge case 4). A field of its own,
 * never combined with the coverage into one verdict (Entscheidung des Projektinhabers, 2026-12-11, point 3).
 */
function MreStateText({ mre }: { readonly mre: Item['mre'] }) {
  if (mre === null) return <>–</>;
  return (
    <>
      {mreStateText(mre.state)}
      {', gezahlt '}
      <MoneyText money={mre.payment} />
      {' von '}
      <MoneyText money={mre.totalAmount} />
    </>
  );
}

/**
 * The Tenant of a row: the name from MRE with the first property and „+n“ (§37.9 rule 2, edge case 7), the id as
 * `IdText` next to it when another Tenant has the same name (edge case 6); nothing when no name is known (edge case 5,
 * or the read failed): the id on the row's small line is then the label.
 */
function TenantText({ realmId, id, label }: { readonly realmId: string; readonly id: string; readonly label: TenantLabel | undefined }) {
  // Without a name the id stays on the small line below, as before §37.9.
  if (label === undefined) return null;
  return (
    <>
      {/* §37.10 rule 7 (decision 10): the name opens the Tenant's detail; the path carries the MRE id only. */}
      <span className="font-semibold">
        <Link href={tenantPath(realmId, id)}>{label.name}</Link>
      </span>
      {label.sameName && (
        <>
          {' '}
          <IdText id={id} />
        </>
      )}
      {label.property !== null && ` · ${label.property}${label.moreProperties > 0 ? ` +${label.moreProperties}` : ''}`}
    </>
  );
}

/**
 * The rows in the route's order (open terms first, decision 5; never re-sorted here): the Tenant, the term's date,
 * Soll laut MRE, bestätigt zugeordnet and offen next to each other, then „Deckung (Bankabgleich)“ and „Stand laut
 * MRE“ as two separate labelled values, one below the other, the MRE Tenant id and the term key on one small line, and „Termin öffnen“.
 */
function Rows(props: {
  readonly realmId: string;
  readonly month: string;
  readonly items: readonly Item[];
  readonly labels: ReadonlyMap<string, TenantLabel>;
  readonly readDocument: ReadTermDocument | undefined;
  readonly sending: NoticeSending | undefined;
}) {
  return (
    <ul aria-label={`Miettermine ${monthName(props.month)}`} className="flex flex-col divide-y divide-border">
      {props.items.map((i) => (
        <li key={`${i.mreTenantId}/${i.mreRentTerm}`} className="flex flex-col gap-1 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <TenantText realmId={props.realmId} id={i.mreTenantId} label={props.labels.get(i.mreTenantId)} />
            </span>
            <span className="font-semibold">
              <TermDate term={i.mreRentTerm} />
            </span>
          </div>
          <p className="flex flex-wrap gap-x-4">
            <span>
              {'Soll laut MRE: '}
              <MoneyText money={i.amountDue} missing="unbekannt" />
            </span>
            <span>
              {'Bestätigt zugeordnet: '}
              <MoneyText money={i.matchedTotal} />
            </span>
            <span>
              <OpenText item={i} />
            </span>
          </p>
          {/* Two values of their own, one below the other, each under its own label; never one combined text (§37.9 rule 3). */}
          <div className="flex flex-col">
            <p data-field="deckung">
              {'Deckung (Bankabgleich): '}
              {coverageShortText(i.coverage)}
            </p>
            <p data-field="mre-stand">
              {'Stand laut MRE: '}
              <MreStateText mre={i.mre} />
            </p>
            {/* §37.12 rule 2: the notices MRE recorded as sent, beside MRE's state; nothing when MRE gave no state. */}
            <SentNotices notices={i.notices} />
          </div>
          {/* §37.15 Frage 5: on the term, with „Zuordnung ansehen“ and „Rückbuchung ansehen“; coverage stays as it is. */}
          <MonthReturnHints realmId={props.realmId} hints={i.returnHints} />
          <p className="text-label text-muted">
            {'Mieter in MRE '}
            <IdText id={i.mreTenantId} />
            {' · Terminschlüssel '}
            <IdText id={i.mreRentTerm} />
            {i.reconciliationCount === 0 && ' · ohne Zuordnung'}
            {i.inMre === false && ' · In MRE für diesen Monat nicht geliefert'}
          </p>
          <div>
            <Link href={rentTermPath(props.realmId, i)}>Termin öffnen</Link>
          </div>
          {/* §37.12 rule 3: the PDFs only for a term MRE listed; the name only for the file name, as the browser has it. */}
          {i.inMre === true && (
            <TermDocuments
              read={props.readDocument}
              mreTenantId={i.mreTenantId}
              term={i.mreRentTerm}
              tenantName={props.labels.get(i.mreTenantId)?.name ?? ''}
            />
          )}
          {/* §37.12 rule 5: „Senden …“ only for a term MRE listed, only with the DE backend's switch on. */}
          {i.inMre === true && (
            <SendNotice
              sending={props.sending}
              mreTenantId={i.mreTenantId}
              term={i.mreRentTerm}
              tenantName={props.labels.get(i.mreTenantId)?.name ?? ''}
              notices={i.notices}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** The month's sums as the backend answers them (§37.9 rule 4); the browser sums nothing (ui-guide.md §5.2). */
function TotalsLine({ totals }: { readonly totals: NonNullable<MonthTermsDto['totals']> }) {
  return (
    <p className="mb-3 flex flex-wrap gap-x-4" aria-label="Summen des Monats">
      <span>
        {'Soll laut MRE: '}
        <MoneyText money={totals.amountDue} />
      </span>
      <span>
        {'bestätigt zugeordnet auf Termine laut MRE: '}
        <MoneyText money={totals.matchedTotal} />
      </span>
      <span>
        {'offen: '}
        <MoneyText money={totals.openAmount} />
      </span>
      <span>
        {'überzahlt: '}
        <MoneyText money={totals.overpaidAmount} />
      </span>
    </p>
  );
}

/** One group of filter links; the active one is marked, „alle“ removes the filter. */
function FilterLinks<K extends keyof MonthFilters>(props: {
  readonly label: string;
  readonly name: K;
  readonly options: readonly (readonly [NonNullable<MonthFilters[K]>, string])[];
  readonly filters: MonthFilters;
  readonly href: (filters: MonthFilters) => string;
}) {
  const choices: readonly (readonly [MonthFilters[K], string])[] = [[undefined, 'alle'], ...props.options];
  return (
    <p className="flex flex-wrap items-center gap-x-3">
      <span>{`${props.label}:`}</span>
      {choices.map(([code, text]) =>
        props.filters[props.name] === code ? (
          <span key={text} aria-current="true" className="font-semibold">
            {text}
          </span>
        ) : (
          <Link key={text} href={props.href({ ...props.filters, [props.name]: code })}>
            {text}
          </Link>
        ),
      )}
    </p>
  );
}

/** The state of the Tenant names' read in MRE (§37.9 rule 2). */
export type TenantNamesRead =
  { readonly status: 'pending' } | { readonly status: 'error' } | { readonly status: 'success'; readonly data: readonly MreTenantName[] };

/**
 * „Monatsübersicht“ of the area „Mieten“ (Issue #440; api-design.md §37.8, §37.9 VC-X-94; Entscheidungen des
 * Projektinhabers, 2026-12-10 and 2026-12-11): every rent term of one month, read once (`GET
 * /rent-reconciliations/months/{month}`), never a command. The month and the filters are in the URL; the name search is
 * not. The counter „n von m Terminen offen“ and the month's sums only when MRE answered; under `UNAVAILABLE` a notice and
 * DE's matched terms with their Soll and open amount unknown. The Tenants' names come from MRE's own list in the browser.
 */
export function MonthOverviewView(props: {
  readonly realmId: string;
  readonly realmName: string | undefined;
  readonly month: string;
  readonly search: string;
  readonly filters: MonthFilters;
  readonly read: Loadable<MonthTermsDto>;
  readonly names: TenantNamesRead;
  readonly onRetry: () => void;
  readonly authUnreachable: boolean;
  /** Reads a term's PDF from MRE in the browser (§37.12 rule 3); without it no „Dokumente (PDF)“ is offered. */
  readonly readDocument?: ReadTermDocument | undefined;
  /** Sending a notice (§37.12 rule 5); without it no „Senden …“ is offered. */
  readonly sending?: NoticeSending | undefined;
}) {
  const { read } = props;
  const name = monthName(props.month);
  const query = monthFilterSearch(props.filters);
  return (
    <>
      <nav aria-label="Monat wählen" className="flex flex-wrap items-center gap-4">
        <Link href={`${rentMonthPath(props.realmId, stepMonth(props.month, -1))}${query}`}>Vorheriger Monat</Link>
        <p className="font-semibold">{name}</p>
        <Link href={`${rentMonthPath(props.realmId, stepMonth(props.month, 1))}${query}`}>Nächster Monat</Link>
        <Link href={mreMonthPagePath(props.realmName, props.month)} title="Öffnet in einem neuen Tab" newTab>
          In MRE öffnen
        </Link>
      </nav>
      <section aria-labelledby="monat-termine" className="rounded-card border border-border bg-surface p-6">
        <h2 id="monat-termine" className="mb-2 text-section font-semibold">
          {`Miettermine ${name}`}
        </h2>
        {read.status === 'pending' ? (
          <LoadingState label="Monatsübersicht wird geladen (DE und MRE) …" />
        ) : read.status === 'error' ? (
          <ReadProblem error={read.error} onRetry={props.onRetry}>
            {props.authUnreachable && <p>Die Anmeldeprüfung bei MRE ist nicht erreichbar; deshalb sind auch die Zuordnungen von DE gerade nicht lesbar.</p>}
          </ReadProblem>
        ) : (
          <MonthBody {...props} answer={read.data} />
        )}
      </section>
    </>
  );
}

function MonthBody(props: {
  readonly realmId: string;
  readonly month: string;
  readonly filters: MonthFilters;
  readonly names: TenantNamesRead;
  readonly answer: MonthTermsDto;
  readonly readDocument?: ReadTermDocument | undefined;
  readonly sending?: NoticeSending | undefined;
}) {
  const { answer } = props;
  // The search text lives in this component's state only: never in the URL, in storage or in a request (§37.9 rule 5).
  const [searchText, setSearchText] = useState('');
  const counter = openCounter(answer);
  const available = answer.mreStatus === 'AVAILABLE';
  const labels = props.names.status === 'success' ? tenantLabels(props.names.data) : new Map<string, TenantLabel>();
  const shown = filterMonthItems(answer.items, props.filters, searchText, (id) => labels.get(id)?.name);
  const filterHref = (filters: MonthFilters) => `${rentMonthPath(props.realmId, props.month)}${monthFilterSearch(filters)}`;
  const filtered = props.filters.deckung !== undefined || props.filters.mre !== undefined || searchText.trim() !== '';
  return (
    <>
      {!available && (
        <p className="mb-3">
          MRE war nicht erreichbar oder antwortete unerwartet. Sollbeträge und offene Beträge sind unbekannt; gezeigt sind nur die Termine mit einer Zuordnung
          in DE.
        </p>
      )}
      {props.names.status === 'error' && (
        <div className="mb-3">
          <Notice tone="info">
            Die Mieternamen aus MRE sind gerade nicht lesbar; gezeigt sind die IDs der Mieter. Die Beträge sind davon nicht betroffen.
          </Notice>
        </div>
      )}
      {counter !== undefined && <p className="mb-1 font-semibold">{counter}</p>}
      {available && answer.totals !== null && <TotalsLine totals={answer.totals} />}
      {answer.items.length === 0 ? (
        <p className="text-muted">
          {available ? 'MRE führt für diesen Monat keinen Miettermin, und DE hat keine Zuordnung dazu.' : 'Keine Zuordnung in DE für diesen Monat.'}
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-1" role="group" aria-label="Filter">
            <FilterLinks label="Deckung (Bankabgleich)" name="deckung" options={COVERAGE_FILTERS} filters={props.filters} href={filterHref} />
            {available && <FilterLinks label="Stand laut MRE" name="mre" options={MRE_FILTERS} filters={props.filters} href={filterHref} />}
            {props.names.status === 'success' && (
              <label className="flex flex-wrap items-center gap-x-3">
                <span>Suche nach Name:</span>
                <input
                  type="search"
                  className="rounded-card border border-border px-2 py-1"
                  value={searchText}
                  autoComplete="off"
                  onChange={(event) => setSearchText(event.target.value)}
                />
              </label>
            )}
          </div>
          {filtered && <p className="mb-2 text-muted">{`${shown.length} von ${answer.items.length} Terminen angezeigt`}</p>}
          {shown.length === 0 ? (
            <p className="text-muted">Kein Termin passt zum Filter.</p>
          ) : (
            <Rows realmId={props.realmId} month={props.month} items={shown} labels={labels} readDocument={props.readDocument} sending={props.sending} />
          )}
          {available && (
            <p className="mt-3 text-label text-muted">
              „Stand laut MRE“ rechnet den übertragenen Saldo und in MRE erfasste Zahlungen ein; „Deckung (Bankabgleich)“ zählt nur bestätigte Zuordnungen von
              Kontobewegungen. Beide können sich deshalb unterscheiden.
            </p>
          )}
        </>
      )}
    </>
  );
}
