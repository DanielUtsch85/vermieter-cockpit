import type { ReactNode } from 'react';
import { formatDecimal } from '../../format/money';
import { areaPath, AREAS, taxCheckPath } from '../../routing';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';

/**
 * The texts of ui-guide.md §6.11 („Hinweistexte der Steuern“; Go des Projektinhabers für diese Texte, 2026-12-20) for
 * the six codes of VC-X-131 test 8, exactly as worded there, with the values from the flag's `details` (rule 9): a
 * percentage, an amount or a date is shown as sent, never computed in the browser. A code without a text here, or a
 * flag whose `details` lack a value its text needs, gets no text: the caller then shows the code and „Hinweis von DE“
 * (rule 6), never an invented explanation.
 */

const weg = AREAS.find((area) => area.id === 'weg');

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? (value as readonly unknown[]) : []);
const position = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) ? value : undefined);
const money = (value: unknown): { readonly amount: string; readonly currency: string } | undefined => {
  const m = record(value);
  return m !== undefined && typeof m.amount === 'string' && typeof m.currency === 'string' ? { amount: m.amount, currency: m.currency } : undefined;
};

/** A percentage as sent (`"12.34"`), with the German decimal comma; pure string work (format/money.ts). */
export const percentText = (value: string): string => formatDecimal(value, 0) ?? value;

/**
 * A statement of the WEG area: the WEG's paths need its id, which no flag names, so the link goes to the area and the
 * statement (and its position) is named by id.
 */
function StatementLink({ realmId, statementId, at }: { readonly realmId: string; readonly statementId: string; readonly at?: number }) {
  const label = (
    <>
      Jahresabrechnung <IdText id={statementId} />
      {at !== undefined && `, Position ${at}`}
    </>
  );
  return weg === undefined ? <span>{label}</span> : <Link href={areaPath(realmId, weg)}>{label}</Link>;
}

function CheckLink({ realmId, acquisitionId }: { readonly realmId: string; readonly acquisitionId: string }) {
  return <Link href={taxCheckPath(realmId, acquisitionId)}>Zur 15 %-Prüfung des Erwerbs</Link>;
}

/** A source of `ASSESSMENT_CHANGE_175_AO` without an amount: a statement line links to the WEG area, any other names its id. */
function SourceRef({ realmId, source }: { readonly realmId: string; readonly source: unknown }) {
  const s = record(source);
  const sourceId = text(s?.sourceId);
  if (s === undefined || sourceId === undefined) return null;
  const at = position(s.sourcePosition);
  if (s.sourceType === 'WEG_STATEMENT_COST_LINE') return <StatementLink realmId={realmId} statementId={sourceId} {...(at === undefined ? {} : { at })} />;
  return (
    <span>
      {text(s.sourceType) ?? 'Quelle'} <IdText id={sourceId} />
      {at !== undefined && `, Position ${at}`}
    </span>
  );
}

const ASSESSMENT_TEXTS: Record<string, string> = {
  ABOVE:
    'Die Instandhaltungskosten des Erwerbs liegen jetzt über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).',
  NO_LONGER_ABOVE:
    'Die Instandhaltungskosten des Erwerbs liegen nicht mehr über 15 %; das betrifft die Einordnung von Kosten dieses schon abgeschlossenen Jahres, und ein bereits ergangener Bescheid kann deshalb nach § 175 Abs. 1 S. 1 Nr. 2 AO geändert werden (rückwirkendes Ereignis).',
};

/** The lines of `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH` that are not itemised (`cause` `NOT_ITEMIZED`), one link each. */
export function notItemizedLines(flags: readonly { readonly code: string; readonly details: unknown }[]) {
  return flags
    .filter((flag) => flag.code === 'HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH')
    .flatMap((flag) => list(record(flag.details)?.lines))
    .map(record)
    .filter((line): line is Record<string, unknown> => line !== undefined && line.cause === 'NOT_ITEMIZED')
    .flatMap((line) => {
      const statementId = text(line.statementId);
      const at = position(line.position);
      return statementId === undefined || at === undefined ? [] : [{ statementId, position: at }];
    });
}

/**
 * `CAPITALIZED_NOT_LINKED` (VC-X-138), ui-guide §6.11 in the wording from VC-X-138 Teil 2 on (Go des Projektinhabers,
 * 2026-12-28, #664 Frage 9; it replaced the text of 2026-12-27, Abend, Punkt 4.1, with the cockpit PR for the field).
 */
export const CAPITALIZED_NOT_LINKED_TEXT =
  'Diese aktivierte Ausgabe im Dreijahresfenster ist noch nicht eingeordnet; DE weiß nicht, ob sie zur 15 %-Grenze zählt, deshalb bleibt die Prüfung offen. Ordnen Sie sie ein: zählt zur Grenze (mit dem Erwerb verknüpft oder in genau einem Fenster) oder zählt nicht, mit Grund; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.';

/** `COUNTS_SEVERAL_ACQUISITIONS` (VC-X-138 Teil 2), ui-guide §6.11 (Entscheidung des Projektinhabers, 2026-12-28, Punkt 2). */
export const COUNTS_SEVERAL_ACQUISITIONS_TEXT =
  'Diese Ausgabe soll zur 15 %-Grenze zählen, liegt aber im Dreijahresfenster mehrerer Erwerbe dieses Objekts; DE zählt sie nur einmal und weiß nicht, bei welchem Erwerb, deshalb bleibt die Prüfung offen. Verknüpfen Sie die Ausgabe mit dem Erwerb, zu dem sie gehört; Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.';

/**
 * `ANSCHAFFUNGSNAHE_EXCLUDED` (VC-X-138 Teil 2), ui-guide §6.11 (Entscheidung des Projektinhabers, 2026-12-28, Punkt 2):
 * {Grund} is the §6.11 word of the stored reason (`exclusionReason`); a reason the cockpit does not know is shown as sent.
 */
export const anschaffungsnaheExcludedText = (reason: string) =>
  `Diese Ausgabe zählt nach Ihrer Einordnung nicht zur 15 %-Grenze: ${reason}. Die Einordnung können Sie hier ansehen und ändern.`;

export const HAUSGELD_LINE_NOT_ITEMIZED_TEXT =
  'Die Instandhaltungskosten liegen über 15 %, und mindestens eine Position der WEG-Jahresabrechnung nennt keine einzelnen Maßnahmen; eine solche Sammelposition ordnet DE nicht als Herstellungsaufwand ein, deshalb bleibt das Jahr vorläufig. Ist die Position einzeln belegt (zum Beispiel durch eine Aufstellung der Verwaltung), kennzeichnen Sie sie an der Position als einzeln belegt und hinterlegen Sie den Beleg; sonst klären Sie die Behandlung mit Ihrer Kanzlei.';

/** `HAUSGELD_LINE_NOT_ITEMIZED` (a reason of `NOT_FINAL`): the text and one link per affected position. */
export function NotItemizedHinweis({ realmId, lines }: { readonly realmId: string; readonly lines: readonly { statementId: string; position: number }[] }) {
  return (
    <div className="flex flex-col gap-1">
      <p>{HAUSGELD_LINE_NOT_ITEMIZED_TEXT}</p>
      {lines.length > 0 && (
        <ul aria-label="Betroffene Positionen" className="flex flex-col gap-1">
          {lines.map((line) => (
            <li key={`${line.statementId}-${line.position}`}>
              <StatementLink realmId={realmId} statementId={line.statementId} at={line.position} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The §6.11 text of a flag, or `undefined` when the code has none here or its `details` lack a value. `level` tells the
 * two texts of `LINE_SHARE_DIFFERS` apart: `INFORMATIVE` is the statement's, anything else the capitalised item's (open).
 */
export function hinweisOf(flag: { readonly code: string; readonly details: unknown; readonly level?: string }, realmId: string): ReactNode | undefined {
  const d = record(flag.details) ?? {};
  switch (flag.code) {
    case 'HAUSGELD_SHARE_CAPITALIZED': {
      const acquisitionId = text(d.acquisitionId);
      const statementId = text(d.statementId);
      const at = position(d.position);
      return (
        <>
          <p>
            Diese Position der WEG-Jahresabrechnung ist als anschaffungsnaher Herstellungsaufwand eingeordnet; ihr Anteil zählt deshalb nicht als Werbungskosten
            dieses Jahres, sondern geht in die AfA des Gebäudes ein. Die Einordnung können Sie in der 15 %-Prüfung des Erwerbs ansehen und ändern.
          </p>
          {acquisitionId !== undefined && <CheckLink realmId={realmId} acquisitionId={acquisitionId} />}
          {statementId !== undefined && <StatementLink realmId={realmId} statementId={statementId} {...(at === undefined ? {} : { at })} />}
        </>
      );
    }
    case 'ASSESSMENT_CHANGE_175_AO': {
      const sentence = typeof d.direction === 'string' ? ASSESSMENT_TEXTS[d.direction] : undefined;
      if (sentence === undefined) return undefined;
      const sources = list(d.sources);
      return (
        <>
          <p className="font-semibold">Bescheidänderung nach § 175 Abs. 1 S. 1 Nr. 2 AO möglich</p>
          <p>{sentence}</p>
          <p>Das ist eine Information; die Änderung des Bescheids ist Sache Ihrer Kanzlei.</p>
          {sources.length > 0 && (
            <ul aria-label="Quellen der Bescheidänderung" className="flex flex-col gap-1">
              {sources.map((source, i) => (
                <li key={i}>
                  <SourceRef realmId={realmId} source={source} />
                </li>
              ))}
            </ul>
          )}
        </>
      );
    }
    case 'LINE_SHARE_DIFFERS': {
      const at = position(d.position);
      const printed = money(d.printed);
      const derived = money(d.derived);
      if (at === undefined || printed === undefined || derived === undefined) return undefined;
      const statementId = text(d.statementId);
      return (
        <>
          <p>
            Der gedruckte Anteil der Position {at} (<MoneyText money={printed} />) weicht vom Anteil nach dem Verteilungsschlüssel (
            <MoneyText money={derived} />) um mehr als einen Cent ab; DE übernimmt den gedruckten Betrag.{' '}
            {flag.level === 'INFORMATIVE'
              ? 'Prüfen Sie die Abrechnung und fragen Sie bei Bedarf bei der Verwaltung nach.'
              : 'Solange die Abweichung besteht, bleibt das Jahr vorläufig; klären Sie den gültigen Anteil mit der Verwaltung und bei Fragen zur Behandlung mit Ihrer Kanzlei.'}
          </p>
          {statementId !== undefined && <StatementLink realmId={realmId} statementId={statementId} at={at} />}
        </>
      );
    }
    case 'PREDECESSOR_CLASSIFIED': {
      const statementId = text(d.statementId);
      return (
        <>
          <p>
            Diese Jahresabrechnung ersetzt eine frühere Fassung, deren Positionen schon eingeordnet waren; DE übernimmt diese Einordnung nicht. Ordnen Sie die
            Position in dieser Fassung erneut ein.
          </p>
          {statementId !== undefined && (
            <p>
              Frühere Fassung: <StatementLink realmId={realmId} statementId={statementId} />
            </p>
          )}
        </>
      );
    }
    case 'ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD': {
      const percent = text(d.percentOfBasis);
      const upper = text(d.percentOfBasisUpper);
      const remaining = money(d.remainingToThreshold);
      const until = text(d.windowUntil);
      if (percent === undefined || remaining === undefined || until === undefined) return undefined;
      const range = upper !== undefined && upper !== percent ? `${percentText(percent)} bis ${percentText(upper)}` : percentText(percent);
      return (
        <p>
          Die Instandhaltungskosten seit dem Erwerb liegen bei {range} % der Vergleichsbasis; bis zur Grenze von 15 % fehlen noch{' '}
          <MoneyText money={remaining} />, der Zeitraum endet am <DateText value={until} />. Liegen sie in diesem Zeitraum über 15 %, werden alle
          Instandhaltungskosten des Zeitraums, auch der aus dem Hausgeld gezahlte Anteil, zu anschaffungsnahen Herstellungskosten: der Abzug in schon
          veranlagten Jahren wird nach § 175 Abs. 1 S. 1 Nr. 2 AO rückgängig gemacht, und die AfA der Folgejahre wird neu berechnet.
        </p>
      );
    }
    default:
      return undefined;
  }
}
