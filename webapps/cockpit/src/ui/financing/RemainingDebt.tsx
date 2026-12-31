import { ApiError } from '../../api/errors';
import { hasPerProperty, type RemainingDebtDto, type RemainingDebtPerPropertyDto } from '../../api/loan-figures';
import type { PageDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { formatBusinessDate } from '../../format/dates';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { ACTUAL_SOURCE, endReasonText, figureRefusalText, PLAN_SOURCE } from './figure-labels';
import { amountCellClass, ChooseForm, FigureCell, FigureTable, figureRowClass, PropertyName, SourceNote } from './figure-parts';
import { closingReasonText } from './financing-labels';
import { DataRow } from '../forms/form-parts';
import { FixedRateEnd } from './PlanTab';

const day = (value: string) => formatBusinessDate(value) ?? value;

/** The amounts per property: read (with its state), not asked for without an allocation set, or not known yet. */
export type PerPropertyRead<T = RemainingDebtDto> =
  | { readonly kind: 'read'; readonly value: Loadable<T> }
  | { readonly kind: 'unallocated' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'error'; readonly error: unknown };

/** `planned = null` is no plan, never a balance of 0 (§6.8). */
function Planned({ money, why }: { readonly money: RemainingDebtDto['planned']; readonly why: string }) {
  return money === null ? <span className="text-muted">{`Nicht verfügbar (${why})`}</span> : <MoneyText money={money} />;
}

/**
 * „Restschuld“ on the tab „Überblick“ (ui-guide.md §6.8; api-design.md §41.6): actual, planned and their difference on
 * one day, straight from `/remaining-debt`; the day is the URL's (`?stichtag=`), else the server's today. `actual` is
 * „Aus bestätigten Buchungen“, `planned` the plan from the last booked payment, the contract plan beside it. Amounts per
 * property are asked for only when the Loan has an allocation set (§6.8: `perProperty=true` nur bei vorhandener
 * Objektzuordnung); `LOAN_NOT_ALLOCATED` is explained. Nothing is added or subtracted here (§5.2).
 */
export function RemainingDebtSection(props: {
  readonly voided: boolean;
  readonly debt: Loadable<RemainingDebtDto> | undefined;
  readonly perProperty: PerPropertyRead;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly asOf: string | undefined;
  readonly onChoose: (asOf: string) => void;
  readonly todayHref: string;
  readonly allocationHref: string;
  readonly statementsHref: string;
  readonly transactionHref: (id: string) => string;
  readonly onRetry: () => void;
}) {
  const { debt } = props;
  const shownAsOf = debt?.status === 'success' ? debt.data.asOf : (props.asOf ?? '');
  const refusedDay = debt?.status === 'error' && debt.error instanceof ApiError && debt.error.fields.some((f) => f.field === 'asOf');
  return (
    <section aria-labelledby="restschuld" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="restschuld" className="text-section font-semibold">
        Restschuld
      </h2>
      {props.voided ? (
        <Notice tone="info">
          <p>Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Restschuld.</p>
        </Notice>
      ) : (
        <>
          <ChooseForm
            id="restschuld-stichtag"
            label="Stichtag"
            type="date"
            value={shownAsOf}
            hint={props.asOf === undefined ? 'Ohne Wahl: heute (Europe/Berlin), wie DE den Tag bestimmt.' : undefined}
            invalid={refusedDay ? 'Vom Server abgelehnt: kein gültiges Datum.' : undefined}
            onChoose={props.onChoose}
          >
            {props.asOf !== undefined && <Link href={props.todayHref}>Heute zeigen</Link>}
          </ChooseForm>
          {debt === undefined || debt.status === 'pending' ? (
            <LoadingState label="Restschuld wird geladen …" />
          ) : debt.status === 'error' ? (
            <ReadProblem error={debt.error} onRetry={props.onRetry}>
              {figureRefusalText(debt.error) !== undefined && <p>{figureRefusalText(debt.error)}</p>}
            </ReadProblem>
          ) : (
            <DebtFigures {...props} figures={debt.data} />
          )}
        </>
      )}
    </section>
  );
}

function DebtFigures(props: Parameters<typeof RemainingDebtSection>[0] & { readonly figures: RemainingDebtDto }) {
  const d = props.figures;
  const noPlan = d.planEndReason === 'NO_TERMS' ? 'kein Plan: keine gültigen Konditionen' : 'kein Planwert für diesen Tag';
  return (
    <>
      <dl aria-label={`Restschuld am ${day(d.asOf)}`} className="divide-y divide-border">
        <DataRow label="Stichtag">
          <DateText value={d.asOf} />
          <span className="block text-label text-muted">{`Geschuldet ab ${day(d.debtFrom)}; davor ist die Restschuld 0.`}</span>
        </DataRow>
        <DataRow label="Restschuld (Ist)">
          <MoneyText money={d.actual} />
          <SourceNote>{ACTUAL_SOURCE}</SourceNote>
        </DataRow>
        <DataRow label="Ursprungsbetrag und getilgt">
          <MoneyText money={d.principalOriginal} />
          {', getilgt bis zum Stichtag '}
          <MoneyText money={d.principalPaid} />
          <span className="block">
            {`davon Sondertilgungen bis ${day(d.asOf)}: `}
            <MoneyText money={d.specialRepaymentsToDate} />
          </span>
        </DataRow>
        <DataRow label="Restschuld (Plan)">
          <Planned money={d.planned} why={noPlan} />
          <SourceNote>{`${PLAN_SOURCE}, ab der letzten gebuchten Zahlung`}</SourceNote>
        </DataRow>
        <DataRow label="Abweichung">
          <Planned money={d.difference} why={noPlan} />
          <SourceNote>Ist minus Plan, seit der letzten gebuchten Zahlung; positiv heißt mehr Restschuld als geplant.</SourceNote>
        </DataRow>
        <DataRow label="Restschuld laut Vertragsplan">
          <Planned money={d.plannedAsContracted} why={noPlan} />
          <SourceNote>{`${PLAN_SOURCE}, ohne Ausrichtung an Buchungen`}</SourceNote>
        </DataRow>
        <DataRow label="Abweichung zum Vertragsplan">
          <Planned money={d.differenceAsContracted} why={noPlan} />
          <SourceNote>Ist minus Vertragsplan, seit Beginn: Sondertilgungen, ausgelassene oder verspätete Zahlungen.</SourceNote>
        </DataRow>
        <DataRow label="Planende">{endReasonText(d.planEndReason)}</DataRow>
        <DataRow label="Zuletzt an Buchungen ausgerichtet">
          {d.rebasedOn === null ? (
            <span className="text-muted">Bis zum Stichtag keine gebuchte Zahlung</span>
          ) : (
            <>
              {`${d.rebasedOn.kind === 'SPECIAL_REPAYMENT' ? 'Sondertilgung' : 'Zahlung'} vom ${day(d.rebasedOn.bookingDate)}, danach Ist-Restschuld `}
              <MoneyText money={d.rebasedOn.actualBalance} /> <Link href={props.transactionHref(d.rebasedOn.transactionId)}>Buchung öffnen</Link>
            </>
          )}
        </DataRow>
        <DataRow label="Restschuld nach Zinsbindung">
          <FixedRateEnd value={d.fixedRateEnd} endReason={d.planEndReason} />
        </DataRow>
        <DataRow label="Letzte Bankbestätigung">
          {d.latestStatement === null ? (
            <span className="text-muted">Bis zum Stichtag keine</span>
          ) : (
            <>
              {`${day(d.latestStatement.statementDate)}: `}
              <MoneyText money={d.latestStatement.balance} />
              {` (${d.latestStatement.source}); Abweichung zur Ist-Restschuld `}
              <MoneyText money={d.latestStatement.comparison.difference} />
              <span className="block">
                <Link href={props.statementsHref}>Alle Bankbestätigungen</Link>
              </span>
            </>
          )}
        </DataRow>
        {d.closing !== null && (
          <DataRow label="Abgeschlossen">
            {`Am ${day(d.closing.closingDate)} (${closingReasonText(d.closing.reason)}); Ist-Restschuld am Abschlusstag `}
            <MoneyText money={d.closing.actualOnClosingDate} />
          </DataRow>
        )}
      </dl>
      <PerProperty {...props} />
    </>
  );
}

function PerProperty(props: Parameters<typeof RemainingDebtSection>[0]) {
  const read = props.perProperty;
  const value = read.kind === 'read' ? read.value : undefined;
  return (
    <section aria-labelledby="restschuld-objekte" className="flex flex-col gap-2">
      <h3 id="restschuld-objekte" className="font-semibold">
        Restschuld je Objekt
      </h3>
      {read.kind === 'unallocated' ? (
        <p>
          Das Darlehen ist keinem Objekt zugeordnet; Beträge je Objekt gibt es erst mit einer Zuordnung. <Link href={props.allocationHref}>Zur Zuordnung</Link>
        </p>
      ) : read.kind === 'error' ? (
        <ReadProblem error={read.error} onRetry={props.onRetry} />
      ) : value === undefined || value.status === 'pending' ? (
        <LoadingState label="Beträge je Objekt werden geladen …" />
      ) : value.status === 'error' ? (
        <ReadProblem error={value.error} onRetry={props.onRetry}>
          {figureRefusalText(value.error) !== undefined && <p>{figureRefusalText(value.error)}</p>}
          {value.error instanceof ApiError && value.error.details?.['reason'] === 'LOAN_NOT_ALLOCATED' && (
            <Link href={props.allocationHref}>Zur Zuordnung</Link>
          )}
        </ReadProblem>
      ) : hasPerProperty(value.data) ? (
        <PerPropertyTable debt={value.data} properties={props.properties} />
      ) : null}
    </section>
  );
}

function PerPropertyTable({
  debt,
  properties,
}: {
  readonly debt: RemainingDebtPerPropertyDto;
  readonly properties: Parameters<typeof PropertyName>[0]['properties'];
}) {
  const heads = ['Objekt', 'Anteil', 'Ist', 'Plan', 'Abweichung'];
  const noPlan = 'kein Plan';
  return (
    <div className="rounded-card border border-border p-4 lg:p-0">
      <FigureTable caption={`Restschuld je Objekt am ${day(debt.asOf)}`} heads={heads}>
        {debt.items.map((item) => (
          <tr key={item.propertyReferenceId} className={figureRowClass}>
            <FigureCell label="Objekt">
              <PropertyName id={item.propertyReferenceId} properties={properties} />
            </FigureCell>
            <FigureCell label="Anteil" className="font-mono lg:text-right">
              {item.share}
            </FigureCell>
            <FigureCell label="Ist" className={amountCellClass}>
              <MoneyText money={item.actual} />
            </FigureCell>
            <FigureCell label="Plan" className={amountCellClass}>
              <Planned money={item.planned} why={noPlan} />
            </FigureCell>
            <FigureCell label="Abweichung" className={amountCellClass}>
              <Planned money={item.difference} why={noPlan} />
            </FigureCell>
          </tr>
        ))}
        {debt.outsideLetting !== null && (
          <tr className={figureRowClass}>
            <FigureCell label="Objekt">Außerhalb der Vermietung</FigureCell>
            <FigureCell label="Anteil" className="font-mono lg:text-right">
              {debt.outsideLetting.share}
            </FigureCell>
            <FigureCell label="Ist" className={amountCellClass}>
              <MoneyText money={debt.outsideLetting.actual} />
            </FigureCell>
            <FigureCell label="Plan" className={amountCellClass}>
              <Planned money={debt.outsideLetting.planned} why={noPlan} />
            </FigureCell>
            <FigureCell label="Abweichung" className={amountCellClass}>
              <Planned money={debt.outsideLetting.difference} why={noPlan} />
            </FigureCell>
          </tr>
        )}
      </FigureTable>
      <p className="p-2 text-label text-muted">Verteilt von DE nach der Zuordnung, die am Stichtag gilt; jede Spalte ergibt genau den Betrag des Darlehens.</p>
    </div>
  );
}
