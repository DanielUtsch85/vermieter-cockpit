import type { WegStatementComparisonDto } from '../../api/weg-statements';
import { DataRow } from '../financing/form-parts';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { LoadingState, ReadProblem } from '../states';
import { COMPARISON_CLASSES, comparisonFlagText } from './weg-statement-labels';
import { WegFlags } from './WegFlags';
import type { WegHrefs } from './WegLinks';
import { PeakText } from './WegStatements';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The comparison of a `CONFIRMED` or `SUPERSEDED` statement (weg.md amendment of 2026-12-24, VC-X-127 rule 8; §51):
 * per class „bezahlt (aus bestätigten Buchungen)“, „tatsächlich (laut Abrechnung)“ and „Differenz“, the advances, the
 * Abrechnungsspitze with its settlement and the reserve withdrawals, every figure as the backend sends it, signed
 * (ui-guide.md §12). The Abrechnungsspitze, the unpaid advances and the payments on a predecessor are kept apart
 * (ui-guide.md §6.10). Never read for a `DRAFT` or `VOID` statement (mutation 5).
 */
export function ComparisonView(props: {
  readonly read: Loadable<WegStatementComparisonDto>;
  readonly hrefs: WegHrefs;
  readonly wegId: string;
  readonly membershipId: string;
  readonly onRetry: () => void;
}) {
  const { read } = props;
  return (
    <section aria-labelledby="abr-abgleich" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="abr-abgleich" className="text-section font-semibold">
        Abgleich
      </h2>
      {read.status === 'pending' ? (
        <LoadingState label="Abgleich wird geladen …" />
      ) : read.status === 'error' ? (
        <ReadProblem error={read.error} onRetry={props.onRetry} />
      ) : (
        <Figures comparison={read.data} hrefs={props.hrefs} wegId={props.wegId} membershipId={props.membershipId} />
      )}
    </section>
  );
}

function Figures(props: { readonly comparison: WegStatementComparisonDto; readonly hrefs: WegHrefs; readonly wegId: string; readonly membershipId: string }) {
  const c = props.comparison;
  const statementHref = (id: string) => props.hrefs.statement(props.wegId, props.membershipId, id);
  const th = (text: string, right = true) => (
    <th scope="col" className={`p-2 ${right ? 'text-right' : ''}`}>
      {text}
    </th>
  );
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left">
          <caption className="text-left font-semibold">Je Klasse</caption>
          <thead className="border-b border-border text-label text-muted">
            <tr>
              {th('Klasse', false)}
              {th('bezahlt (aus bestätigten Buchungen)')}
              {th('tatsächlich (laut Abrechnung)')}
              {th('Differenz')}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {COMPARISON_CLASSES.map(([code, label]) => (
              <tr key={code}>
                <th scope="row" className="p-2 font-normal">
                  {label}
                </th>
                <td className="p-2 text-right">
                  <MoneyText money={c.classes[code].paid} />
                </td>
                <td className="p-2 text-right">
                  <MoneyText money={c.classes[code].actual} />
                </td>
                <td className="p-2 text-right">
                  <MoneyText money={c.classes[code].difference} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl aria-label="Vorschüsse" className="divide-y divide-border">
        <DataRow label="Vorschüsse angefordert">
          <MoneyText money={c.advances.requested} />
        </DataRow>
        <DataRow label="Vorschüsse gezählt">
          <MoneyText money={c.advances.counted} />
        </DataRow>
        <DataRow label="nicht bezahlte Vorschüsse">
          <MoneyText money={c.advances.unpaidAdvances} />
        </DataRow>
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Abrechnungsspitze und Ausgleich</h3>
        <dl aria-label="Abrechnungsspitze" className="divide-y divide-border">
          <DataRow label="Abrechnungsspitze">
            <PeakText money={c.settlementPeak} />
          </DataRow>
          <DataRow label="ausgeglichen">
            <MoneyText money={c.settlement.settled} />
          </DataRow>
          <DataRow label="offen">
            <MoneyText money={c.settlement.open} />
          </DataRow>
        </dl>
        {c.settlement.settledBy.length === 0 ? (
          <p className="text-muted">Noch keine Buchung gleicht diese Abrechnung aus.</p>
        ) : (
          <ul aria-label="Ausgleichende Buchungen" className="flex flex-col gap-1">
            {c.settlement.settledBy.map((entry) => (
              <li key={`${entry.transactionId}-${entry.statementId}`}>
                <Link href={props.hrefs.transaction(entry.transactionId)}>{`Buchung ${entry.transactionId.slice(0, 8)}`}</Link>
                {' vom '}
                <DateText value={entry.bookingDate} />
                {': '}
                <MoneyText money={entry.amount} />
                {!same(entry.statementId, c.statementId) && (
                  <>
                    {' – Zahlung auf die ersetzte Abrechnung '}
                    <Link href={statementHref(entry.statementId)}>{entry.statementId.slice(0, 8)}</Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {c.reserveWithdrawals.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left">
            <caption className="text-left font-semibold">Entnahmen aus der Rücklage (wie gedruckt)</caption>
            <thead className="border-b border-border text-label text-muted">
              <tr>
                {th('Position', false)}
                {th('Bezeichnung', false)}
                {th('Datum', false)}
                {th('Entnahme der WEG')}
                {th('Anteil der Wohnung')}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {c.reserveWithdrawals.map((w) => (
                <tr key={w.position}>
                  <td className="p-2 tabular-nums">{w.position}</td>
                  <td className="p-2">{w.description}</td>
                  <td className="p-2">
                    <DateText value={w.date ?? null} missing="Keine Angabe" />
                  </td>
                  <td className="p-2 text-right">
                    <MoneyText money={w.withdrawal} />
                  </td>
                  <td className="p-2 text-right">
                    <MoneyText money={w.unitShare} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <WegFlags
        label="Hinweise zum Abgleich"
        flags={c.flags}
        text={comparisonFlagText}
        hrefs={props.hrefs}
        wegId={props.wegId}
        membershipId={props.membershipId}
      />
    </>
  );
}
