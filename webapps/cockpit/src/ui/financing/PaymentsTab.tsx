import { ApiError } from '../../api/errors';
import type { LoanPaymentsDto } from '../../api/loan-figures';
import type { PageDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { stepYear } from '../../financing/figure-params';
import { MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem } from '../states';
import { ACTUAL_SOURCE, figureRefusalText } from './figure-labels';
import { amountCellClass, ChooseForm, FigureCell, FigureTable, figureRowClass, PropertyName, SourceNote } from './figure-parts';
import { DataRow } from './form-parts';
import type { PerPropertyRead } from './RemainingDebt';

/**
 * The tab „Zahlungen“ (ui-guide.md §6.8; api-design.md §41.6 `GET /loans/{id}/payments?year=`): the interest and the
 * principal paid in one calendar year, as the confirmed bookings say, the year in the URL (`?jahr=`). With an
 * allocation set the amounts per property, distributed by DE (`perProperty=true`); a payment on a day without a set is
 * explained (`LOAN_NOT_ALLOCATED`). No sum and no split is computed here (§5.2).
 */
export function PaymentsTab(props: {
  readonly voided: boolean;
  readonly year: string;
  readonly payments: Loadable<LoanPaymentsDto> | undefined;
  readonly perProperty: PerPropertyRead<LoanPaymentsDto>;
  readonly properties: Loadable<PageDto<PropertyReferenceDto>>;
  readonly yearHref: (year: string) => string;
  readonly onChoose: (year: string) => void;
  readonly allocationHref: string;
  readonly onRetry: () => void;
}) {
  const { payments } = props;
  const previous = stepYear(props.year, -1);
  const next = stepYear(props.year, 1);
  const refusedYear = payments?.status === 'error' && payments.error instanceof ApiError && payments.error.fields.some((f) => f.field === 'year');
  return (
    <section aria-labelledby="zahlungen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <div>
        <h2 id="zahlungen" className="text-section font-semibold">{`Zahlungen ${props.year}`}</h2>
        <SourceNote>{ACTUAL_SOURCE}</SourceNote>
      </div>
      {props.voided ? (
        <Notice tone="info">
          <p>Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Zahlungen.</p>
        </Notice>
      ) : (
        <>
          <ChooseForm
            id="zahlungen-jahr"
            label="Jahr"
            type="text"
            value={props.year}
            hint="Ein Kalenderjahr von 2000 bis 2100."
            invalid={refusedYear ? 'Vom Server abgelehnt: kein Jahr von 2000 bis 2100.' : undefined}
            onChoose={props.onChoose}
          />
          <nav aria-label="Andere Jahre" className="flex flex-wrap gap-4">
            {previous !== undefined && <Link href={props.yearHref(previous)}>{`Jahr ${previous}`}</Link>}
            {next !== undefined && <Link href={props.yearHref(next)}>{`Jahr ${next}`}</Link>}
          </nav>
          {payments === undefined || payments.status === 'pending' ? (
            <LoadingState label="Zahlungen werden geladen …" />
          ) : payments.status === 'error' ? (
            <ReadProblem error={payments.error} onRetry={props.onRetry}>
              {figureRefusalText(payments.error) !== undefined && <p>{figureRefusalText(payments.error)}</p>}
            </ReadProblem>
          ) : (
            <>
              <dl aria-label={`Zahlungen ${payments.data.year} insgesamt`} className="divide-y divide-border">
                <DataRow label="Gezahlte Zinsen">
                  <MoneyText money={payments.data.interest} />
                </DataRow>
                <DataRow label="Gezahlte Tilgung">
                  <MoneyText money={payments.data.principal} />
                </DataRow>
                <DataRow label="Buchungen">
                  {payments.data.payments === 0
                    ? 'Keine bestätigte Zahlung in diesem Jahr'
                    : `${payments.data.payments} ${payments.data.payments === 1 ? 'bestätigte Buchung' : 'bestätigte Buchungen'}`}
                </DataRow>
              </dl>
              <p className="text-label text-muted">
                Gezählt werden bestätigte Buchungen mit Darlehensbezug (Zinsen und Tilgung), nach Buchungstag; ein Storno zählt nicht.
              </p>
              <PerProperty {...props} />
            </>
          )}
        </>
      )}
    </section>
  );
}

function PerProperty(props: Parameters<typeof PaymentsTab>[0]) {
  const read = props.perProperty;
  const value = read.kind === 'read' ? read.value : undefined;
  return (
    <section aria-labelledby="zahlungen-objekte" className="flex flex-col gap-2">
      <h3 id="zahlungen-objekte" className="font-semibold">
        Zahlungen je Objekt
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
      ) : (
        <PerPropertyTable payments={value.data} properties={props.properties} />
      )}
    </section>
  );
}

function PerPropertyTable({ payments, properties }: { readonly payments: LoanPaymentsDto; readonly properties: Loadable<PageDto<PropertyReferenceDto>> }) {
  const items = payments.items ?? [];
  if (items.length === 0 && (payments.outsideLetting ?? null) === null) return <p className="text-muted">Keine Beträge je Objekt in diesem Jahr.</p>;
  return (
    <div className="rounded-card border border-border p-4 lg:p-0">
      <FigureTable caption={`Zahlungen ${payments.year} je Objekt`} heads={['Objekt', 'Zinsen', 'Tilgung']}>
        {items.map((item) => (
          <tr key={item.propertyReferenceId} className={figureRowClass}>
            <FigureCell label="Objekt">
              <PropertyName id={item.propertyReferenceId} properties={properties} />
            </FigureCell>
            <FigureCell label="Zinsen" className={amountCellClass}>
              <MoneyText money={item.interest} />
            </FigureCell>
            <FigureCell label="Tilgung" className={amountCellClass}>
              <MoneyText money={item.principal} />
            </FigureCell>
          </tr>
        ))}
        {payments.outsideLetting != null && (
          <tr className={figureRowClass}>
            <FigureCell label="Objekt">Außerhalb der Vermietung</FigureCell>
            <FigureCell label="Zinsen" className={amountCellClass}>
              <MoneyText money={payments.outsideLetting.interest} />
            </FigureCell>
            <FigureCell label="Tilgung" className={amountCellClass}>
              <MoneyText money={payments.outsideLetting.principal} />
            </FigureCell>
          </tr>
        )}
      </FigureTable>
      <p className="p-2 text-label text-muted">Verteilt von DE nach der Zuordnung, die am Buchungstag jeder Zahlung galt.</p>
    </div>
  );
}
