import { ApiError } from '../../api/errors';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import type { CloseDepositProblem, CreateDepositProblem, AmendDepositProblem } from '../../deposits/deposit-draft';
import type { CodeLabel, Tone } from '../transactions/labels';

/**
 * German texts of the area „Kautionen“ (api-design.md §47 amendment of 2026-12-23, VC-X-125 rules 2, 3, 5 and 8;
 * ui-guide.md §4.4: API keys unchanged in the client, the display translated; §7.4: refusals from status and code, never
 * from the backend's English message). Every table is read with `Object.hasOwn`, so a code that names an
 * `Object.prototype` member is an unknown code (label-prototype.test.ts).
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

const label = (table: Readonly<Record<string, readonly [string, Tone]>>, code: string, unknown: string): CodeLabel => {
  const entry = has(table, code);
  return entry === undefined ? { text: `${unknown} (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
};

/** The derived `state` (§47.3), in the order of the lifecycle. */
const STATE: Readonly<Record<string, readonly [string, Tone]>> = {
  EXPECTED: ['Erwartet', 'info'],
  PARTIALLY_RECEIVED: ['Teilweise erhalten', 'warning'],
  RECEIVED: ['Erhalten', 'success'],
  PARTIALLY_RETURNED: ['Teilweise zurückgezahlt', 'warning'],
  RETURNED: ['Zurückgezahlt', 'neutral'],
  CLOSED: ['Abgeschlossen', 'neutral'],
};
export const depositStateLabel = (code: string): CodeLabel => label(STATE, code, 'Unbekannter Zustand');
export const DEPOSIT_STATE_CODES: readonly string[] = Object.keys(STATE);

/** The stored `status` (§47.1). */
const STATUS: Readonly<Record<string, readonly [string, Tone]>> = {
  ACTIVE: ['Laufend', 'success'],
  CLOSED: ['Abgeschlossen', 'neutral'],
  VOID: ['Ungültig', 'neutral'],
};
export const depositStatusLabel = (code: string): CodeLabel => label(STATUS, code, 'Unbekannter Status');
export const DEPOSIT_STATUS_CODES: readonly string[] = Object.keys(STATUS);

/**
 * What the list shows as „Zustand“: a `VOID` deposit is „Ungültig“, never its `state` (rule 2; its `state` is `EXPECTED`
 * by construction, §47.3).
 */
export const depositRowState = (deposit: { readonly status: string; readonly state: string }): CodeLabel =>
  deposit.status === 'VOID' ? depositStatusLabel('VOID') : depositStateLabel(deposit.state);

const CLOSING_REASON: Readonly<Record<string, string>> = { RETURNED: 'Zurückgezahlt', RETAINED: 'Einbehalten', OTHER: 'Sonstiges' };
export const depositClosingReasonText = (code: string): string => has(CLOSING_REASON, code) ?? `Unbekannter Grund (${code})`;

const CASH_KIND: Readonly<Record<string, string>> = { RECEIPT: 'Eingang', REPAYMENT: 'Rückzahlung', INTEREST: 'Zinsen' };
export const cashKindText = (code: string): string => has(CASH_KIND, code) ?? `Unbekannte Art (${code})`;

const EXPECTED_SOURCE: Readonly<Record<string, string>> = { REQUEST: 'laut Anlage', MRE_GUARANTY: 'laut MRE' };
export const expectedSourceText = (code: string): string => has(EXPECTED_SOURCE, code) ?? `Quelle unbekannt (${code})`;

type Details = Readonly<Record<string, unknown>> | undefined;

export const moneyIn = (details: Details, key: string): string => {
  const value = details?.[key];
  if (typeof value !== 'object' || value === null) return 'unbekannt';
  const { amount, currency } = value as { amount?: unknown; currency?: unknown };
  if (typeof amount !== 'string' || typeof currency !== 'string') return 'unbekannt';
  return formatMoney({ amount, currency }) ?? `${amount} ${currency}`;
};

const countIn = (details: Details, key: string): number => {
  const value = details?.[key];
  return Array.isArray(value) ? value.length : 0;
};
const bookings = (n: number) => (n === 1 ? 'einer Buchung' : `${n} Buchungen`);

/** The flags of §47.3 and §47.4 with their details (rule 3: every flag shown, none hidden). */
const FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  RECEIVED_EXCEEDS_EXPECTED: (d) => `Mehr erhalten als erwartet: ${moneyIn(d, 'excess')} über dem erwarteten Betrag.`,
  RETURNED_EXCEEDS_HELD: (d) => `Mehr zurückgezahlt als gehalten: ${moneyIn(d, 'excess')} zu viel.`,
  RECEIVED_OUTSIDE_HOLDING_ACCOUNT: (d) =>
    `Eingang auf einem anderen Konto als dem Kautionskonto, in ${bookings(countIn(d, 'transactionIds'))}. Das ist erlaubt; bitte prüfen.`,
  HELD_CHANGED_AFTER_CLOSING: (d) =>
    `Gehalten hat sich nach dem Abschluss geändert: beim Abschluss ${moneyIn(d, 'heldAtClosing')}, jetzt ${moneyIn(d, 'held')}. Wiedereröffnen und neu abschließen setzt den Wert beim Abschluss neu.`,
  EXPECTED_DIFFERS_FROM_MRE: (d) => `Erwartet weicht von MRE ab: laut MRE ${moneyIn(d, 'guaranty')}, in DE ${moneyIn(d, 'expectedAmount')}.`,
  RETURNED_DIFFERS_FROM_MRE: (d) => `Zurückgezahlt weicht von MRE ab: laut MRE ${moneyIn(d, 'guarantyPayback')}, in DE ${moneyIn(d, 'returned')}.`,
  MRE_UNAVAILABLE: () => 'MRE ist gerade nicht erreichbar.',
  MRE_TENANT_NOT_FOUND: () => 'Der Mieter ist in MRE nicht (mehr) vorhanden.',
};

/** A flag's text; a code the cockpit does not know is named, never dropped. */
export const flagText = (code: string, details: Details): string => has(FLAGS, code)?.(details) ?? `Hinweis ${code}`;

export const CREATE_PROBLEM_TEXTS: Readonly<Record<CreateDepositProblem, string>> = {
  TENANT_MISSING: 'Bitte den Mieter wählen.',
  EXPECTED_INVALID: 'Kein Betrag: bitte wie 1.500,00 oder 1500 schreiben.',
  EXPECTED_NOT_POSITIVE: 'Der erwartete Betrag muss größer als 0 sein.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

export const AMEND_PROBLEM_TEXTS: Readonly<Record<AmendDepositProblem, string>> = {
  EXPECTED_MISSING: 'Bitte den erwarteten Betrag angeben.',
  EXPECTED_INVALID: CREATE_PROBLEM_TEXTS.EXPECTED_INVALID,
  EXPECTED_NOT_POSITIVE: CREATE_PROBLEM_TEXTS.EXPECTED_NOT_POSITIVE,
  NOTES_TOO_LONG: CREATE_PROBLEM_TEXTS.NOTES_TOO_LONG,
};

export const CLOSE_PROBLEM_TEXTS: Readonly<Record<CloseDepositProblem, string>> = {
  CLOSING_DATE_MISSING: 'Bitte den Abschlusstag angeben.',
  REASON_MISSING: 'Bitte den Grund wählen.',
  NOTE_MISSING: 'Bei „Einbehalten“ und „Sonstiges“ ist die Bemerkung Pflicht.',
  NOTE_TOO_LONG: 'Höchstens 500 Zeichen.',
};

/** The `409` reasons of §47.1 and §47.4 (rule 5); the links to the bookings are shown below the text (RefusalLinks). */
const CONFLICT_REASONS: Readonly<Record<string, (d: Details) => string>> = {
  DEPOSIT_EXISTS: () => 'Dieser Mieter hat bereits eine Kaution in DE.',
  DEPOSIT_NOT_ACTIVE: (d) =>
    `Die Kaution ist nicht laufend (${typeof d?.['status'] === 'string' ? depositStatusLabel(d['status']).text : 'Status unbekannt'}). Bitte die Seite neu laden.`,
  DEPOSIT_NOT_CLOSED: () => 'Die Kaution ist nicht abgeschlossen. Bitte die Seite neu laden.',
  DEPOSIT_CLOSED: () => 'Die Kaution ist abgeschlossen. Erst wiedereröffnen.',
  DEPOSIT_HAS_SPLITS: (d) => `Die Kaution ist in ${bookings(countIn(d, 'transactionIds'))} zugeordnet. Zuerst die Zuordnung in diesen Buchungen ändern.`,
  CASH_AFTER_CLOSING_DATE: (d) =>
    `Nach dem Abschlusstag gibt es noch Zahlungen zur Kaution, in ${bookings(countIn(d, 'transactionIds'))}. Ein späterer Abschlusstag oder zuerst diese Buchungen ändern.`,
  UNCONFIRMED_CASH: (d) =>
    `${countIn(d, 'transactionIds') === 1 ? 'Eine Buchung' : `${countIn(d, 'transactionIds')} Buchungen`} zur Kaution sind noch nicht bestätigt. Zuerst diese Buchungen bestätigen oder die Zuordnung aufheben.`,
  DEPOSIT_STILL_HELD: (d) => `Gehalten: ${moneyIn(d, 'held')}. Zurückgezahlt geht erst, wenn nichts mehr gehalten wird.`,
  NOTHING_RETAINED: (d) => `Gehalten: ${moneyIn(d, 'held')}. Einbehalten geht nur, solange etwas gehalten wird.`,
};

/** The `422` refusals of §47.1 (the code is the kind). */
const UNPROCESSABLE: Readonly<Record<string, (d: Details) => string>> = {
  EXPECTED_AMOUNT_REQUIRED: () => 'MRE nennt für diesen Mieter keine Kaution. Bitte den erwarteten Betrag angeben.',
  NOT_A_SECURITY_DEPOSIT_ACCOUNT: () => 'Das gewählte Konto ist kein Kautionskonto.',
};

/**
 * A refusal of a deposit command beyond the general text of error-text.ts: what it means, with the amounts the answer
 * names. `what` names the outcome („Keine Kaution angelegt“, „Nicht abgeschlossen“, …). Undefined when there is nothing to
 * add (a network error: the general text and the retry say it).
 */
export function depositRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  // Only the create asks MRE (for the Tenant and its `guaranty`); a `503` there wrote nothing (rule 4).
  if (error.status === 503 && error.code === 'EXTERNAL_SYSTEM_ERROR') return `${what}. MRE ist gerade nicht erreichbar. Es wurde nichts angelegt.`;
  if (error.status === 422) {
    const text = has(UNPROCESSABLE, error.code);
    return text === undefined ? `${what}: der Server hat die Angaben abgelehnt (${error.code}).` : `${what}. ${text(d)}`;
  }
  if (error.status === 400) return `${what}: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.`;
  if (error.status === 404) {
    if (d !== undefined && Object.hasOwn(d, 'financialAccountId')) return `${what}. Das gewählte Konto ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'externalId')) return `${what}. Der Mieter ist in MRE nicht (mehr) vorhanden.`;
    return `${what}. Die Kaution ist in diesem Bestand nicht (mehr) vorhanden.`;
  }
  if (error.status === 409) {
    const reason = typeof d?.['reason'] === 'string' ? d['reason'] : '';
    const text = has(CONFLICT_REASONS, reason);
    if (text !== undefined) return `${what}. ${text(d)}`;
    // An Idempotency-Key sent again with another body (the create) is a `409` without a reason (api-design.md §15).
    if (reason === '') return `${what}: derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Liste prüfen und bei Bedarf neu erfassen.`;
    return `${what}: Der Vorgang wurde abgelehnt (${reason}). Bitte die Seite neu laden.`;
  }
  if (error.status === 403) return `${what}.`;
  return undefined;
}

/** The Abschlusstag as shown: German, or the raw text. */
export const dayText = (value: string): string => formatBusinessDate(value) ?? value;
