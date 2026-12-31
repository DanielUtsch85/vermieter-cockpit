import { useEffect } from 'react';
import type { LoanScheduleDto, LoanScheduleEntryDto, LoanScheduleSpecialRepaymentDto } from '../../api/loan-figures';
import { formatBusinessDate } from '../../format/dates';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { entriesInYear, neighbourYear, planRowsInYear } from '../../financing/figure-params';
import { entryText } from '../../financing/payment-proposal';
import { endReasonText, paymentKindText, PLAN_SOURCE } from './figure-labels';
import { amountCellClass, FigureCell, FigureTable, figureRowClass, FlagList, SourceNote, YearChoice } from './figure-parts';
import { DataRow } from '../forms/form-parts';

const day = (value: string) => formatBusinessDate(value) ?? value;

/** The anchor of a plan entry (`#eintrag-10`): a link names the entry by its number, the year page scrolls to it. */
const entryAnchor = (number: number) => `eintrag-${number}`;

/**
 * The flags of the last re-anchoring (Entscheidung des Projektinhabers, 2026-12-06, zu den Ansichten von F2: „nur noch ein
 * Satz mit Link ‚Eintrag 10‘, der Hinweis selbst bleibt am Eintrag“). A `BOOKED_SPLIT_DIFFERS_FROM_PLAN` that an entry of
 * the plan carries is named by a link to that entry; any other flag, or one no entry carries, is shown in full (§7.4).
 */
function RebasedFlags(props: {
  readonly flags: LoanScheduleDto['items'][number]['flags'];
  readonly plan: LoanScheduleDto;
  readonly yearHref: (year: string) => string;
  readonly transactionHref: (id: string) => string;
}) {
  const carrier = (flag: (typeof props.flags)[number]) =>
    flag.code === 'BOOKED_SPLIT_DIFFERS_FROM_PLAN'
      ? props.plan.items.find((entry) => entry.flags.some((f) => f.code === flag.code && f.details.transactionId === flag.details.transactionId))
      : undefined;
  const named = props.flags.flatMap((flag) => {
    const entry = carrier(flag);
    return entry === undefined ? [] : [entry];
  });
  const rest = props.flags.filter((flag) => carrier(flag) === undefined);
  return (
    <>
      {named.map((entry) => (
        <p key={entry.number}>
          {'Die gebuchte Aufteilung dieser Zahlung weicht vom Plan ab; der Hinweis steht bei '}
          <Link href={`${props.yearHref(entry.paymentDate.slice(0, 4))}#${entryAnchor(entry.number)}`}>{`Eintrag ${entry.number}`}</Link>
          {'.'}
        </p>
      ))}
      <FlagList flags={rest} label="Hinweise zur letzten Ausrichtung" transactionHref={props.transactionHref} />
    </>
  );
}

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
  readonly onChoose: (year: string) => void;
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
        Ein Plan aus den gültigen Konditionen, kein Bankauszug: die Zinsen gelten je volles Zahlungsintervall, im Intervall einer Sondertilgung taggenau ab
        ihrer Wertstellung (30/360); die Bank kann um Cent abweichen. Maßgeblich sind die bestätigten Buchungen.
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
          <FixedRateEnd value={summary.fixedRateEnd} endReason={summary.endReason} />
        </DataRow>
        <DataRow label="An Buchungen ausgerichtet">
          {rebasedOn === null ? (
            'Noch keine gebuchte Zahlung: der Plan ist der Vertragsplan.'
          ) : (
            <div className="flex flex-col gap-2">
              <p>
                {`Seit der ${rebasedOn.kind === 'SPECIAL_REPAYMENT' ? 'Sondertilgung' : 'Zahlung'} vom ${day(rebasedOn.bookingDate)} rechnet der Plan ${rebasedOn.entryNumber === 0 ? 'ab dem ersten Eintrag' : `nach Eintrag ${rebasedOn.entryNumber}`} von der tatsächlichen Restschuld `}
                <MoneyText money={rebasedOn.actualBalance} />
                {' aus. '}
                <Link href={transactionHref(rebasedOn.transactionId)}>Buchung öffnen</Link>
              </p>
              <RebasedFlags flags={rebasedOn.flags} plan={plan} yearHref={props.yearHref} transactionHref={transactionHref} />
            </div>
          )}
        </DataRow>
      </dl>
      {summary.endReason === 'NO_TERMS' ? (
        <p>
          Ohne gültige Konditionen gibt es keine Planeinträge. <Link href={termsHref}>Konditionen erfassen</Link>
        </p>
      ) : plan.items.length === 0 && plan.specialRepayments.length === 0 ? (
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
  const rows = planRowsInYear(plan.items, plan.specialRepayments, year);
  const specials = rows.length - entries.length;
  // A link „Eintrag 10“ lands here with `#eintrag-10`: the entry is brought into view and focused once its year is shown.
  const shown = entries.map((entry) => entry.number).join(',');
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (!target.startsWith('eintrag-')) return;
    const row = document.getElementById(target);
    row?.scrollIntoView?.({ block: 'center' });
    row?.focus({ preventScroll: true });
  }, [shown]);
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
      <YearChoice
        id="plan-jahr-wahl"
        navLabel="Jahre des Plans"
        year={year}
        previous={previous}
        next={next}
        yearHref={props.yearHref}
        onChoose={props.onChoose}
        hint="Ein Kalenderjahr, vierstellig; gezeigt werden die Planeinträge dieses Jahres."
      />
      {rows.length === 0 ? (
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
            caption={`Planeinträge ${year}, ${entries.length} ${entries.length === 1 ? 'Zahlung' : 'Zahlungen'}${specials === 0 ? '' : `, ${specials} ${specials === 1 ? 'Sondertilgung' : 'Sondertilgungen'}`}`}
            heads={['Nr. und Zahlungstag', 'Restschuld vorher', 'Zinsen', 'Tilgung', 'Rate', 'Restschuld danach']}
          >
            {rows.map((row) =>
              row.kind === 'INSTALMENT' ? (
                <Entry key={row.entry.number} entry={row.entry} transactionHref={props.transactionHref} />
              ) : (
                <SpecialRepayment key={row.special.transactionId} special={row.special} transactionHref={props.transactionHref} />
              ),
            )}
          </FigureTable>
        </div>
      )}
    </section>
  );
}

/** §41.4 `fixedRateEnd` (#119): a planned value; the rate after it is not known yet (§6.8). */
export function FixedRateEnd({ value, endReason }: { readonly value: LoanScheduleDto['summary']['fixedRateEnd']; readonly endReason: string }) {
  // Without valid terms there is no plan: the value is missing. Otherwise the last period names no fixed-rate end (an
  // optional field) and nothing is missing that should be there (Entscheidung des Projektinhabers, 2026-12-06).
  if (value === null && endReason === 'NO_TERMS') return <span className="text-muted">Nicht verfügbar (kein Plan: keine gültigen Konditionen)</span>;
  if (value === null) return <span className="text-muted">Keine Angabe (die letzte Periode nennt keine Zinsbindung)</span>;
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
      <tr id={entryAnchor(e.number)} tabIndex={-1} className={figureRowClass}>
        <FigureCell label="Nr. und Zahlungstag">{entryText(e)}</FigureCell>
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

/**
 * A special repayment between the entries (VC-X-164 rule 2; ui-guide.md §6.8 „Sondertilgung“): not numbered, its amount
 * as principal and the actual remaining debt after it, the booking as a link, and every flag of the row in full,
 * among them the hint „Zinswirkung nach Wertstellung …“ (Entscheidung des Projektinhabers, 2026-12-31, question 1).
 */
function SpecialRepayment({
  special: s,
  transactionHref,
}: {
  readonly special: LoanScheduleSpecialRepaymentDto;
  readonly transactionHref: (id: string) => string;
}) {
  const none = <span className="text-muted">–</span>;
  return (
    <>
      <tr className={figureRowClass}>
        <FigureCell label="Nr. und Zahlungstag">
          {`${paymentKindText(s.kind)} · ${day(s.bookingDate)}`}
          {s.valueDate !== null && s.valueDate !== s.bookingDate && <span className="block text-label text-muted">{`Wertstellung ${day(s.valueDate)}`}</span>}
        </FigureCell>
        <FigureCell label="Restschuld vorher" className={amountCellClass}>
          {none}
        </FigureCell>
        <FigureCell label="Zinsen" className={amountCellClass}>
          {none}
        </FigureCell>
        <FigureCell label="Tilgung" className={amountCellClass}>
          <MoneyText money={s.amount} />
        </FigureCell>
        <FigureCell label="Rate" className={amountCellClass}>
          {none}
        </FigureCell>
        <FigureCell label="Restschuld danach" className={amountCellClass}>
          <MoneyText money={s.balanceAfter} />
        </FigureCell>
      </tr>
      <tr className="max-lg:block">
        <td colSpan={6} className="p-2 max-lg:block max-lg:px-0">
          <div className="flex flex-col gap-1">
            <Link href={transactionHref(s.transactionId)}>Buchung öffnen</Link>
            <FlagList flags={s.flags} label={`Hinweise zur Sondertilgung vom ${day(s.bookingDate)}`} transactionHref={transactionHref} />
          </div>
        </td>
      </tr>
    </>
  );
}
