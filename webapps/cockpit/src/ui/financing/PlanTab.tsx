import type { LoanScheduleDto, LoanScheduleEntryDto } from '../../api/loan-figures';
import { formatBusinessDate } from '../../format/dates';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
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
        <PlanView plan={schedule.data} termsHref={props.termsHref} transactionHref={props.transactionHref} />
      )}
    </section>
  );
}

function PlanView({
  plan,
  termsHref,
  transactionHref,
}: {
  readonly plan: LoanScheduleDto;
  readonly termsHref: string;
  readonly transactionHref: (id: string) => string;
}) {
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
        <div className="rounded-card border border-border p-4 lg:p-0">
          <FigureTable
            caption={`Planeinträge, ${plan.items.length} Zahlungen`}
            heads={['Nr. und Zahlungstag', 'Restschuld vorher', 'Zinsen', 'Tilgung', 'Rate', 'Restschuld danach']}
          >
            {plan.items.map((entry) => (
              <Entry key={entry.number} entry={entry} transactionHref={transactionHref} />
            ))}
          </FigureTable>
        </div>
      )}
    </>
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
