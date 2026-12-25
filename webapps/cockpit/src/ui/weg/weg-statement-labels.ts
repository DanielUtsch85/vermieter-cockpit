import type { CodeLabel, Tone } from '../transactions/labels';
import type { StatementProblemCode } from '../../weg/statement-draft';
import { groupText, moneyIn } from './weg-labels';

/**
 * German texts of the area „WEG“, code PR 2 (weg.md amendment of 2026-12-24, VC-X-127 rules 7–9 and 13): the status
 * words, the classifications and their sources, the purposes, and every flag of §50, §51 and §51A with its details
 * (none hidden: mutation 10). Read with `Object.hasOwn`; an unknown code is named, never dropped.
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);
type Details = Readonly<Record<string, unknown>> | undefined;

const label =
  (table: Readonly<Record<string, readonly [string, Tone]>>) =>
  (code: string): CodeLabel => {
    const entry = has(table, code);
    return entry === undefined ? { text: `Unbekannter Status (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
  };

/** Rule 7: „Entwurf“, „Bestätigt“, „Ersetzt“, „Ungültig“. */
export const statementStatusLabel = label({
  DRAFT: ['Entwurf', 'warning'],
  CONFIRMED: ['Bestätigt', 'success'],
  SUPERSEDED: ['Ersetzt', 'neutral'],
  VOID: ['Ungültig', 'neutral'],
});

/** Rule 9: „Laufend“, „Beglichen“, „Ungültig“ (the status the backend derives). */
export const assessmentStatusLabel = label({ ACTIVE: ['Laufend', 'info'], SETTLED: ['Beglichen', 'success'], VOID: ['Ungültig', 'neutral'] });

const CLASSIFICATION: Readonly<Record<string, string>> = { RECOVERABLE: 'umlagefähig', NON_RECOVERABLE: 'nicht umlagefähig', RESERVE: 'Rücklage' };
export const classificationText = (code: string): string => has(CLASSIFICATION, code) ?? `Einordnung ${code}`;

/** Rule 7's words for where a line's classification comes from. */
const SOURCE: Readonly<Record<string, string>> = { USER: 'von Ihnen', PREVIOUS_STATEMENT: 'wie im Vorjahr', PRINTED_GROUP: 'wie gedruckt' };
export const classificationSourceText = (code: string): string => has(SOURCE, code) ?? `Quelle ${code}`;
/** A line without a choice before it is sent: DE takes the Vorjahr's, else the printed group (P6-D8). */
export const UNRESOLVED_SOURCE_TEXT = 'wird beim Speichern bestimmt: wie im Vorjahr, sonst wie gedruckt';

/** Rule 8's classes, with their headings. */
export const COMPARISON_CLASSES = [
  ['RECOVERABLE', 'Umlagefähig'],
  ['NON_RECOVERABLE', 'Nicht umlagefähig'],
  ['RESERVE', 'Rücklage'],
] as const;

const RESERVE_SOURCE: Readonly<Record<string, string>> = { ANNUAL_STATEMENT: 'Jahresabrechnung', ASSET_REPORT: 'Vermögensbericht' };
export const reserveSourceText = (code: string): string => has(RESERVE_SOURCE, code) ?? `Quelle ${code}`;

const RESERVE_KIND: Readonly<Record<string, string>> = {
  OPENING: 'Anfangsbestand',
  CONTRIBUTION: 'Zuführung',
  INTEREST: 'Zinsen',
  WITHDRAWAL: 'Entnahme',
  OTHER: 'Sonstiges',
};
export const reserveKindText = (code: string): string => has(RESERVE_KIND, code) ?? `Art ${code}`;

/** Rule 9: the purpose as resolved, never a tax meaning (question 3). */
const PURPOSE: Readonly<Record<string, string>> = { MAINTENANCE: 'Erhaltung', MODERNISATION: 'Modernisierung', LIQUIDITY: 'Liquidität', OTHER: 'Sonstiges' };
export const purposeText = (code: string): string => has(PURPOSE, code) ?? `Zweck ${code}`;
export const PURPOSE_NOTE = 'Zweck laut Beschluss, keine steuerliche Einordnung.';

/** Rule 9, verbatim. */
export const USES_NOTE = 'Verwendungen sind Angaben zur Verwendung durch die WEG und erzeugen keine Buchung.';
/** Rule 7, verbatim. */
export const CONFIRM_FLAGS_NOTE = 'Die Hinweise verhindern das Bestätigen nicht.';

const isNegative = (amount: string) => /^-/.test(amount) && !/^-0+(\.0+)?$/.test(amount);
const isZero = (amount: string) => /^-?0+(\.0+)?$/.test(amount);

/** Rule 7, edge case 4: a positive Abrechnungsspitze is a „Nachzahlung“, a negative one a „Guthaben“; the sign stays. */
export function peakText(money: { readonly amount: string }): string {
  if (isZero(money.amount)) return 'ausgeglichen';
  return isNegative(money.amount) ? 'Guthaben' : 'Nachzahlung';
}

const textIn = (details: Details, key: string): string => {
  const value = details?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
};

const listIn = (details: Details, key: string): string => {
  const value = details?.[key];
  return Array.isArray(value) ? value.map(String).join(', ') : '';
};

export const countIn = (details: Details, key: string): number => {
  const value = details?.[key];
  return Array.isArray(value) ? value.length : 0;
};

const bookings = (n: number) => (n === 1 ? 'Eine Buchung' : `${n} Buchungen`);

/** The statement's own check (§50): the printed values beside what the lines give; the printed statement wins. */
const STATEMENT_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  LINES_DIFFER_FROM_SUBTOTAL: (d) =>
    `Die Zeilen der Gruppe „${groupText(textIn(d, 'group'))}“ ergeben ${moneyIn(d, 'lines')}, gedruckt ist die Zwischensumme ${moneyIn(d, 'printed')}. Der gedruckte Wert gilt.`,
  SUBTOTALS_DIFFER_FROM_TOTAL: (d) =>
    `Die Zwischensummen ergeben ${moneyIn(d, 'subtotals')}, gedruckt sind Gesamtkosten von ${moneyIn(d, 'printed')}. Der gedruckte Wert gilt.`,
  SETTLEMENT_DIFFERS: (d) =>
    `Gesamtkosten minus angefordertes Hausgeld ergeben ${moneyIn(d, 'derived')}, gedruckt ist die Abrechnungsspitze ${moneyIn(d, 'printed')}. Der gedruckte Wert gilt.`,
  RESULT_DIFFERS: (d) =>
    `Gesamtkosten minus gezahltes Hausgeld ergeben ${moneyIn(d, 'derived')}, gedruckt ist das Abrechnungsergebnis ${moneyIn(d, 'printed')}. Der gedruckte Wert gilt.`,
  LINE_SHARE_DIFFERS: (d) =>
    `Zeile ${textIn(d, 'position')}: Gesamtbetrag × Anteil ÷ Gesamt ergibt ${moneyIn(d, 'derived')}, gedruckt ist der Anteil der Wohnung ${moneyIn(d, 'printed')}.`,
  RESERVE_DIFFERS: (d) =>
    `Rücklage, Zeile ${textIn(d, 'position')}: Anfang, Zuführung und Entnahme ergeben ${moneyIn(d, 'derived')}, gedruckt ist der Endbestand ${moneyIn(d, 'printed')}.`,
  CLASSIFIED_AGAINST_GROUP: (d) => `Anders eingeordnet als gedruckt: Zeile ${listIn(d, 'positions')}.`,
};

/** The comparison's flags (§51); their links are shown beside the text (WegFlags). */
const COMPARISON_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  PEAK_IDENTITY_DIFFERS: (d) =>
    `Die Differenzen ohne die nicht bezahlten Vorschüsse ergeben ${moneyIn(d, 'derived')}, die gedruckte Abrechnungsspitze ist ${moneyIn(d, 'printed')}. Die gedruckte Abrechnung gilt.`,
  SETTLED_AGAINST_SUPERSEDED: (d) =>
    countIn(d, 'transactionIds') === 1
      ? 'Eine Buchung gleicht eine ersetzte Vorgängerabrechnung aus; sie zählt zum Ausgleich dieser Abrechnung.'
      : `${bookings(countIn(d, 'transactionIds'))} gleichen eine ersetzte Vorgängerabrechnung aus; sie zählen zum Ausgleich dieser Abrechnung.`,
  SUPERSEDED: () => 'Diese Abrechnung ist ersetzt. Der Abgleich zeigt ihre eigenen Zahlen und nur die Buchungen auf sie und ihre Vorgänger.',
  PAID_DIFFERS_FROM_PRINTED: (d) =>
    `${textIn(d, 'block') === 'RESERVE' ? 'Rücklage' : 'Hausgeld'}: aus bestätigten Buchungen gezählt ${moneyIn(d, 'counted')}, laut Abrechnung bezahlt ${moneyIn(d, 'printed')}. Vielleicht fehlt ein Import oder eine Buchung liegt in einem anderen Jahr.`,
  UNCOUNTED_WEG_SPLITS: (d) =>
    `${bookings(countIn(d, 'transactionIds'))} der Wohnung im Zeitraum ${countIn(d, 'transactionIds') === 1 ? 'ist' : 'sind'} noch nicht bestätigt und ${countIn(d, 'transactionIds') === 1 ? 'zählt' : 'zählen'} noch nicht als bezahlt.`,
  RESERVE_COUNTED_TWICE: (d) =>
    `Zeilen sind als Rücklage eingeordnet (${moneyIn(d, 'lines')}); die gedruckte Rücklagenanforderung (${moneyIn(d, 'printed')}) zählt deshalb nicht noch einmal.`,
};

/** The assessment's flags (§51A). */
const ASSESSMENT_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  OVERPAID: (d) => `Mehr bezahlt als der Anteil der Wohnung: ${moneyIn(d, 'amount')} zu viel.`,
  USES_EXCEED_PAID: (d) => `Die Verwendungen (${moneyIn(d, 'uses')}) sind höher als das Bezahlte (${moneyIn(d, 'paid')}).`,
  UNCOUNTED_PAYMENTS: (d) =>
    `${bookings(countIn(d, 'transactionIds'))} auf diese Sonderumlage ${countIn(d, 'transactionIds') === 1 ? 'ist' : 'sind'} noch nicht bestätigt und ${countIn(d, 'transactionIds') === 1 ? 'zählt' : 'zählen'} noch nicht als bezahlt.`,
};

const flagText = (table: Readonly<Record<string, (d: Details) => string>>) => (code: string, details: Details) =>
  has(table, code)?.(details) ?? `Hinweis ${code}`;

export const statementFlagText = flagText(STATEMENT_FLAGS);
export const comparisonFlagText = flagText(COMPARISON_FLAGS);
export const assessmentFlagText = flagText(ASSESSMENT_FLAGS);

const AMOUNT_TEXT = 'Kein Betrag: bitte wie 1.234,56 oder -12,50 schreiben.';

export const STATEMENT_PROBLEM_TEXTS: Readonly<Record<StatementProblemCode, string>> = {
  MISSING: 'Pflichtangabe.',
  YEAR_INVALID: 'Bitte das Wirtschaftsjahr angeben (vierstellig).',
  DATE_INVALID: 'Kein Datum (oder nicht im Zeitraum).',
  BEFORE_FROM: '„bis“ liegt vor „von“.',
  AMOUNT_INVALID: AMOUNT_TEXT,
  QUANTITY_INVALID: 'Keine Menge: bitte wie 10.000 oder 125,5 schreiben (höchstens drei Dezimalstellen).',
  POSITION_INVALID: 'Eine Position von 1 bis 1000.',
  DUPLICATE: 'Diese Position gibt es schon.',
  TOO_LONG: 'Zu lang.',
  TOO_MANY: 'Zu viele Einträge.',
  NO_LINES: 'Mindestens eine Kostenzeile.',
};

/** `400` codes at the instalments (§51A), shown at the „Raten“ (rule 9). */
const INSTALMENT_CODES: Readonly<Record<string, string>> = {
  INSTALMENTS_DO_NOT_SUM: 'Die Raten ergeben nicht den Anteil der Wohnung.',
  DUE_DATES_NOT_INCREASING: 'Die Fälligkeiten müssen in der Reihenfolge der Positionen aufsteigen.',
};
export const instalmentCodeText = (code: string): string => has(INSTALMENT_CODES, code) ?? `Vom Server abgelehnt (${code}).`;
