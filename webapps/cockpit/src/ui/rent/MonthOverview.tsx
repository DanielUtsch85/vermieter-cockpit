import type { MonthTermsDto } from '../../api/rent-reconciliations';
import { monthName, openCounter, stepMonth } from '../../rent/month-overview';
import { rentMonthPath, rentTermPath } from '../../routing';
import { MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
import { coverageShortText } from './rent-labels';
import { TermDate } from './RentParts';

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
 * The rows in the route's order (open terms first, decision 5; never re-sorted here): the term's date and its coverage,
 * Soll laut MRE, bestätigt zugeordnet and offen next to each other, the MRE Tenant id and the term key on one small line
 * (no name, ui-guide.md §6.6), and „Termin öffnen“ to the existing coverage of the term.
 */
function Rows({ realmId, answer }: { readonly realmId: string; readonly answer: MonthTermsDto }) {
  return (
    <ul aria-label={`Miettermine ${monthName(answer.month)}`} className="flex flex-col divide-y divide-border">
      {answer.items.map((i) => (
        <li key={`${i.mreTenantId}/${i.mreRentTerm}`} className="flex flex-col gap-1 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold">
              <TermDate term={i.mreRentTerm} />
            </span>
            <span>{coverageShortText(i.coverage)}</span>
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
          <p className="text-label text-muted">
            {'Mieter in MRE '}
            <IdText id={i.mreTenantId} />
            {' · Terminschlüssel '}
            <IdText id={i.mreRentTerm} />
            {i.reconciliationCount === 0 && ' · ohne Zuordnung'}
            {i.inMre === false && ' · In MRE für diesen Monat nicht geliefert'}
          </p>
          <div>
            <Link href={rentTermPath(realmId, i)}>Termin öffnen</Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * „Monatsübersicht“ of the Mietabgleich (Issue #440; api-design.md §37.8; Entscheidung des Projektinhabers, 2026-12-10):
 * every rent term of one month, read once (`GET /rent-reconciliations/months/{month}`), never a command. The month is in
 * the URL; „Vorheriger Monat“ and „Nächster Monat“ are links. The counter „n von m Terminen offen“ only when MRE
 * answered (decision 6); under `UNAVAILABLE` a notice and DE's matched terms with their Soll and open amount unknown
 * (decision 3). No sums.
 */
export function MonthOverviewView(props: {
  readonly realmId: string;
  readonly month: string;
  readonly read: Loadable<MonthTermsDto>;
  readonly onRetry: () => void;
  readonly authUnreachable: boolean;
}) {
  const { read } = props;
  const name = monthName(props.month);
  return (
    <>
      <nav aria-label="Monat wählen" className="flex flex-wrap items-center gap-4">
        <Link href={rentMonthPath(props.realmId, stepMonth(props.month, -1))}>Vorheriger Monat</Link>
        <p className="font-semibold">{name}</p>
        <Link href={rentMonthPath(props.realmId, stepMonth(props.month, 1))}>Nächster Monat</Link>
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
          <MonthBody realmId={props.realmId} answer={read.data} />
        )}
      </section>
    </>
  );
}

function MonthBody({ realmId, answer }: { readonly realmId: string; readonly answer: MonthTermsDto }) {
  const counter = openCounter(answer);
  const available = answer.mreStatus === 'AVAILABLE';
  return (
    <>
      {!available && (
        <p className="mb-3">
          MRE war nicht erreichbar oder antwortete unerwartet. Sollbeträge und offene Beträge sind unbekannt; gezeigt sind nur die Termine mit einer Zuordnung
          in DE.
        </p>
      )}
      {counter !== undefined && <p className="mb-3 font-semibold">{counter}</p>}
      {answer.items.length === 0 ? (
        <p className="text-muted">
          {available ? 'MRE führt für diesen Monat keinen Miettermin, und DE hat keine Zuordnung dazu.' : 'Keine Zuordnung in DE für diesen Monat.'}
        </p>
      ) : (
        <Rows realmId={realmId} answer={answer} />
      )}
    </>
  );
}
