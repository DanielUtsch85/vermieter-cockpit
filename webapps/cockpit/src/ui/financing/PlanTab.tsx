import type { LoanScheduleDto, LoanScheduleEntryDto } from '../../api/loan-figures';
import { formatBusinessDate } from '../../format/dates';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { entriesInYear, neighbourYear } from '../../financing/figure-params';
import { endReasonText, PLAN_SOURCE } from './figure-labels';
import { amountCellClass, FigureCell, FigureTable, figureRowClass, FlagList, SourceNote } from './figure-parts';
import { DataRow } from './form-parts';

const day = (value: string) => formatBusinessDate(value) ?? value;

/**
 * The tab „Plan“ (ui-guide.md §6.8; api-design.md §41.4): the plan exactly as `/schedule` derives it from the Loan's
 * `VALID` periods and re-anchors it on the booked payments (`rebasedOn`). Nothing of it is computed here: no entry, no
 * total, no balance (§6.8 „Kein lokal berechneter Tilgungsplan als Wahrheit“; §5.2 no sums in the browser). Every flag of
 * an entry is shown in full (§7.4).
 */
export function PlanTab(props: {
  readonly schedule: Loadable<LoanScheduleDto>;
  /** The year whose entries are listed (`?jahr=`); summary and rebasing always cover the whole plan. */
  readonly year: string;
  /** A `jahr` of the URL that is no year: named, and the current year is shown instead. */
  readonly invalidYear: string | undefined;
  readonly yearHref: (year: string) => string;
  readonly onRetry: () => void;
  readonly termsHref: string;
  readonly transactionHref: (transactionId: string) => string;
}) {
  const { schedule } = props;
  return (
    <section aria-labelledby="plan" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <div>
        <h2 id="plan" className="text-section font-semibold">
          Tilgungsplan
        </h2>
        <SourceNote>{PLAN_SOURCE}</SourceNote>
      </div>
      <p className="text-muted">
        Ein Plan aus den gültigen Konditionen, kein Bankauszug: die Zinsen gelten je volles Zahlungsintervall, die Bank kann um Cent abweichen. Maßgeblich sind
        die bestätigten Buchungen.
      </p>
      {schedule.status === 'pending' ? (
        <LoadingState label="Plan wird geladen …" />
      ) : schedule.status === 'error' ? (
        <ReadProblem error={schedule.error} onRetry={props.onRetry} />
      ) : (
        <PlanView {...props} plan={schedule.data} />
      )}
    </section>
  );
}

function PlanView(props: Parameters<typeof PlanTab>[0] & { readonly plan: LoanScheduleDto }) {
  const { plan, termsHref, transactionHref } = props;
  const { summary, rebasedOn } = plan;
  return (
    <>
      <dl aria-label="Zusammenfassung des Plans" className="divide-y divide-border">
        <DataRow label="Planende">{endReasonText(summary.endReason)}</DataRow>
        <DataRow label="Zahlungen im Plan">{String(summary.payments)}</DataRow>
        <DataRow label="Erste Zahlung">
          <DateText value={summary.firstPaymentDate} />
        </DataRow>
        <DataRow label="Letzte Zahlung">
          <DateText value={summary.lastPaymentDate} />
        </DataRow>
        <DataRow label="Zinsen im ganzen Plan">
          <MoneyText money={summary.totalInterest} />
        </DataRow>
        <DataRow label="Tilgung im ganzen Plan">
          <MoneyText money={summary.totalPrincipal} />
        </DataRow>
        <DataRow label="Restschuld am Planende">
          <MoneyText money={summary.balanceDue} />
        </DataRow>
        <DataRow label="Restschuld nach Zinsbindung">
          <FixedRateEnd value={summary.fixedRateEnd} />
        </DataRow>
        <DataRow label="An Buchungen ausgerichtet">
          {rebasedOn === null ? (
            'Noch keine gebuchte Zahlung: der Plan ist der Vertragsplan.'
          ) : (
            <div className="flex flex-col gap-2">
              <p>
                {`Seit der Zahlung vom ${day(rebasedOn.bookingDate)} rechnet der Plan ${rebasedOn.entryNumber === 0 ? 'ab dem ersten Eintrag' : `nach Eintrag ${rebasedOn.entryNumber}`} von der tatsächlichen Restschuld `}
                <MoneyText money={rebasedOn.actualBalance} />
                {' aus. '}
                <Link href={transactionHref(rebasedOn.transactionId)}>Buchung öffnen</Link>
              </p>
              <FlagList flags={rebasedOn.flags} label="Hinweise zur letzten Ausrichtung" transactionHref={transactionHref} />
            </div>
          )}
        </DataRow>
      </dl>
      {summary.endReason === 'NO_TERMS' ? (
        <p>
          Ohne gültige Konditionen gibt es keine Planeinträge. <Link href={termsHref}>Konditionen erfassen</Link>
        </p>
      ) : plan.items.length === 0 ? (
        <p className="text-muted">Der Plan hat keine Zahlungen.</p>
      ) : (
        <YearEntries {...props} />
      )}
    </>
  );
}

/**
 * The entries of one year (Entscheidung des Projektinhabers, 2026-12-06, zu #414 Frage 2): a filter of the page only, by
 * the text of each due date; the plan read is the whole one. „Vorjahr“ and „Folgejahr“ keep the year in the URL. A year
 * without an entry says so and where the plan runs (§4.4: a reasoned empty state).
 */
function YearEntries(props: Parameters<typeof PlanView>[0]) {
  const { plan, year } = props;
  const entries = entriesInYear(plan.items, year);
  const previous = neighbourYear(year, -1);
  const next = neighbourYear(year, 1);
  const first = plan.summary.firstPaymentDate;
  const last = plan.summary.lastPaymentDate;
  return (
    <section aria-labelledby="plan-jahr" className="flex flex-col gap-3">
      <h3 id="plan-jahr" className="font-semibold">{`Zahlungen im Jahr ${year}`}</h3>
      {props.invalidYear !== undefined && (
        <Notice tone="warning">
          <p>{`„${props.invalidYear}“ ist kein Jahr; gezeigt wird das laufende Jahr ${year}.`}</p>
        </Notice>
      )}
      <nav aria-label="Jahre des Plans" className="flex flex-wrap gap-4">
        {previous !== undefined && <Link href={props.yearHref(previous)}>Vorjahr</Link>}
        {next !== undefined && <Link href={props.yearHref(next)}>Folgejahr</Link>}
      </nav>
      {entries.length === 0 ? (
        <p>
          {`Im Jahr ${year} ist keine Zahlung geplant; der Plan läuft vom ${first === null ? 'unbekannt' : day(first)} bis zum ${last === null ? 'unbekannt' : day(last)}.`}
          {first !== null && first.slice(0, 4) !== year && (
            <>
              {' '}
              <Link href={props.yearHref(first.slice(0, 4))}>Zum ersten Planjahr</Link>
            </>
          )}
        </p>
      ) : (
        <div className="rounded-card border border-border p-4 lg:p-0">
          <FigureTable
            caption={`Planeinträge ${year}, ${entries.length} ${entries.length === 1 ? 'Zahlung' : 'Zahlungen'}`}
            heads={['Nr. und Zahlungstag', 'Restschuld vorher', 'Zinsen', 'Tilgung', 'Rate', 'Restschuld danach']}
          >
            {entries.map((entry) => (
              <Entry key={entry.number} entry={entry} transactionHref={props.transactionHref} />
            ))}
          </FigureTable>
        </div>
      )}
    </section>
  );
}

/** §41.4 `fixedRateEnd` (#119): a planned value; the rate after it is not known yet (§6.8). */
export function FixedRateEnd({ value }: { readonly value: LoanScheduleDto['summary']['fixedRateEnd'] }) {
  if (value === null) return <span className="text-muted">Nicht verfügbar (die letzte Periode nennt keine Zinsbindung)</span>;
  return (
    <>
      <span>
        {`Planwert am ${day(value.date)}: `}
        <MoneyText money={value.balance} />
      </span>
      <span className="block text-label text-muted">
        Der Zins nach der Zinsbindung ist noch nicht bekannt; der Plan rechnet mit dem bisherigen Zins weiter. Sondertilgungen ändern diesen Planwert nicht.
      </span>
    </>
  );
}

function Entry({ entry: e, transactionHref }: { readonly entry: LoanScheduleEntryDto; readonly transactionHref: (id: string) => string }) {
  return (
    <>
      <tr className={figureRowClass}>
        <FigureCell label="Nr. und Zahlungstag">{`${e.number}. · ${day(e.paymentDate)}`}</FigureCell>
        <FigureCell label="Restschuld vorher" className={amountCellClass}>
          <MoneyText money={e.balanceBefore} />
        </FigureCell>
        <FigureCell label="Zinsen" className={amountCellClass}>
          <MoneyText money={e.interest} />
        </FigureCell>
        <FigureCell label="Tilgung" className={amountCellClass}>
          <MoneyText money={e.principal} />
        </FigureCell>
        <FigureCell label="Rate" className={amountCellClass}>
          <MoneyText money={e.payment} />
        </FigureCell>
        <FigureCell label="Restschuld danach" className={amountCellClass}>
          <MoneyText money={e.balanceAfter} />
        </FigureCell>
      </tr>
      {e.flags.length > 0 && (
        <tr className="max-lg:block">
          <td colSpan={6} className="p-2 max-lg:block max-lg:px-0">
            <FlagList flags={e.flags} label={`Hinweise zu Zahlung ${e.number}`} transactionHref={transactionHref} />
          </td>
        </tr>
      )}
    </>
  );
}
