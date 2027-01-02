import { ApiError } from '../../api/errors';
import { formatBusinessDate } from '../../format/dates';
import { formatDecimal, formatMoney } from '../../format/money';
import type { AllocationProblem, LoanProblem, TermsProblem } from '../../financing/loan-draft';
import type { CodeLabel, Tone } from '../transactions/labels';

/**
 * German texts of the financing area (Issue #409, step F1; ui-guide.md §4.4: API keys unchanged in the client, the
 * display translated; §7.4: refusals from status and code, never from the backend's English message). Every table is
 * read with `Object.hasOwn`, so a code that names an `Object.prototype` member is an unknown code (label-prototype.test.ts).
 * The field codes of §41 are in error-text.ts with the other field codes.
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

const LOAN_STATUS: Readonly<Record<string, readonly [text: string, tone: Tone]>> = {
  ACTIVE: ['Aktiv', 'success'],
  VOID: ['Ungültig', 'neutral'],
  CLOSED: ['Abgeschlossen', 'neutral'],
};

export function loanStatusLabel(code: string): CodeLabel {
  const entry = has(LOAN_STATUS, code);
  return entry === undefined ? { text: `Unbekannter Status (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
}

/** The statuses the list's filter offers, in the order of §41.1. */
export const LOAN_STATUS_CODES: readonly string[] = Object.keys(LOAN_STATUS);

/** A period of the terms or an allocation set (§41.2, §41.3): `VALID` or `VOID`. */
const ENTRY_STATUS: Readonly<Record<string, readonly [text: string, tone: Tone]>> = {
  VALID: ['Gültig', 'success'],
  VOID: ['Ungültig', 'neutral'],
};

export function entryStatusLabel(code: string): CodeLabel {
  const entry = has(ENTRY_STATUS, code);
  return entry === undefined ? { text: `Unbekannter Status (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
}

const REPAYMENT_MODEL: Readonly<Record<string, string>> = {
  ANNUITY: 'Annuität',
  INTEREST_ONLY: 'Nur Zinsen (endfällig)',
};

export const repaymentModelText = (code: string): string => has(REPAYMENT_MODEL, code) ?? `Unbekannte Tilgungsart (${code})`;

const INTERVAL: Readonly<Record<string, string>> = { '1': 'monatlich', '3': 'vierteljährlich', '6': 'halbjährlich', '12': 'jährlich' };

export const intervalText = (months: number): string => has(INTERVAL, String(months)) ?? `alle ${months} Monate`;

const BASIS: Readonly<Record<string, string>> = { MANUAL: 'Anteile von Hand', PURCHASE_PRICE: 'Nach Kaufpreisen der Erwerbe' };

export const basisText = (code: string): string => has(BASIS, code) ?? `Unbekannte Grundlage (${code})`;

const CLOSING_REASON: Readonly<Record<string, string>> = {
  REPAID: 'Zurückgezahlt',
  REFINANCED: 'Umgeschuldet',
  OTHER: 'Sonstiges',
};

export const closingReasonText = (code: string): string => has(CLOSING_REASON, code) ?? `Unbekannter Grund (${code})`;

const ACQUISITION_STATUS: Readonly<Record<string, string>> = { DRAFT: 'Entwurf', CONFIRMED: 'bestätigt', CANCELLED: 'abgebrochen' };

export const acquisitionStatusText = (code: string): string => has(ACQUISITION_STATUS, code) ?? `unbekannter Status (${code})`;

const NBSP = '\u00a0';

/** A rate as the API sends it (`"3.450"`) in German (`3,450 %`); the raw text when it is not a decimal. */
export function rateText(rate: string): string {
  const number = formatDecimal(rate, 0);
  return number === undefined ? `${rate} %` : `${number}${NBSP}%`;
}

/** The form's own checks (financing/loan-draft.ts), in German. */
export const LOAN_PROBLEM_TEXTS: Readonly<Record<LoanProblem, string>> = {
  LENDER_MISSING: 'Bitte den Kreditgeber wählen.',
  BORROWER_MISSING: 'Bitte mindestens einen Darlehensnehmer wählen.',
  TOO_MANY_BORROWERS: 'Höchstens 20 Darlehensnehmer.',
  LENDER_IS_BORROWER: 'Der Kreditgeber kann nicht zugleich Darlehensnehmer sein.',
  PRINCIPAL_MISSING: 'Bitte den Ursprungsbetrag angeben.',
  PRINCIPAL_INVALID: 'Kein Betrag: bitte wie 250.000,00 oder 250000 schreiben.',
  PRINCIPAL_NOT_POSITIVE: 'Der Ursprungsbetrag muss größer als 0 sein.',
  START_DATE_MISSING: 'Bitte das Vertragsdatum angeben.',
  DISBURSEMENT_DATE_INVALID: 'Kein gültiges Datum.',
  MATURITY_DATE_INVALID: 'Kein gültiges Datum.',
  CONTRACT_NUMBER_TOO_LONG: 'Höchstens 100 Zeichen.',
  TOO_MANY_REFERENCES: 'Höchstens 10 Nachweise (eine Zeile je Nachweis).',
  REFERENCE_TOO_LONG: 'Ein Nachweis hat höchstens 500 Zeichen.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

export const TERMS_PROBLEM_TEXTS: Readonly<Record<TermsProblem, string>> = {
  VALID_FROM_MISSING: 'Bitte „Gültig ab“ angeben.',
  RATE_MISSING: 'Bitte den Zinssatz angeben.',
  RATE_INVALID: 'Kein Zinssatz: bitte wie 3,45 schreiben.',
  RATE_TOO_MANY_DECIMALS: 'Höchstens drei Nachkommastellen.',
  RATE_OUT_OF_RANGE: 'Der Zinssatz liegt unter 100 %.',
  PAYMENT_MISSING: 'Bei einer Annuität ist die Rate Pflicht.',
  PAYMENT_INVALID: 'Kein Betrag: bitte wie 1.250,00 schreiben.',
  PAYMENT_NOT_POSITIVE: 'Die Rate muss größer als 0 sein.',
  FIRST_PAYMENT_MISSING: 'Bitte das Datum der ersten Zahlung angeben.',
  PRINCIPAL_AT_START_INVALID: 'Kein Betrag: bitte wie 180.000,00 schreiben.',
  PRINCIPAL_AT_START_NOT_POSITIVE: 'Die Restschuld zu Beginn muss größer als 0 sein.',
  FIXED_RATE_UNTIL_INVALID: 'Kein gültiges Datum.',
  INITIAL_RATE_INVALID: 'Kein Prozentsatz: bitte wie 2,00 schreiben, höchstens drei Nachkommastellen, unter 100.',
  SPECIAL_LIMIT_INVALID: 'Kein Betrag: bitte wie 5.000,00 schreiben.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

export const ALLOCATION_PROBLEM_TEXTS: Readonly<Record<AllocationProblem, string>> = {
  VALID_FROM_MISSING: 'Bitte „Gültig ab“ angeben.',
  ROW_PROPERTY_MISSING: 'Bitte in jeder Zeile ein Objekt wählen.',
  ROW_SHARE_INVALID: 'Jeder Anteil ist ein Bruch wie 1/2 oder 3/10.',
  TOO_MANY_ROWS: 'Höchstens 50 Objekte.',
  OUTSIDE_SHARE_INVALID: 'Der Anteil ist ein Bruch wie 1/5.',
  EVIDENCE_MISSING: 'Mit einem Anteil außerhalb der Vermietung ist der Nachweis der Mittelverwendung Pflicht.',
  TOO_MANY_REFERENCES: 'Höchstens 10 Nachweise (eine Zeile je Nachweis).',
  REFERENCE_TOO_LONG: 'Ein Nachweis hat höchstens 500 Zeichen.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

const dateIn = (details: Readonly<Record<string, unknown>> | undefined, key: string): string => {
  const value = details?.[key];
  return typeof value === 'string' ? (formatBusinessDate(value) ?? value) : 'unbekannt';
};

const moneyIn = (details: Readonly<Record<string, unknown>> | undefined, key: string): string => {
  const value = details?.[key];
  if (typeof value !== 'object' || value === null) return 'unbekannt';
  const { amount, currency } = value as { amount?: unknown; currency?: unknown };
  if (typeof amount !== 'string' || typeof currency !== 'string') return 'unbekannt';
  return formatMoney({ amount, currency }) ?? `${amount} ${currency}`;
};

/** The `422` refusals of §41.1–§41.3 and §41.6 (the code is the kind), with what each means for the entry. */
const UNPROCESSABLE: Readonly<Record<string, (details: Readonly<Record<string, unknown>> | undefined) => string>> = {
  PARTY_INACTIVE: () => 'Eine gewählte Person ist deaktiviert und bekommt keine neue Rolle. Bitte eine aktive Person wählen.',
  TERMS_BEFORE_DEBT: (d) =>
    `Die Periode beginnt vor dem Schuldbeginn des Darlehens (${dateIn(d, 'debtFrom')}). „Gültig ab“ muss an diesem Tag oder danach liegen.`,
  TERMS_NOT_APPENDED: (d) =>
    `Perioden werden nur angehängt: „Gültig ab“ muss nach dem Beginn der letzten gültigen Periode (${dateIn(d, 'lastValidFrom')}) liegen.`,
  PREVIOUS_TERMS_WITHOUT_PAYMENT: (d) =>
    `Die vorige Periode hätte keine einzige Zahlung: „Gültig ab“ muss nach ihrer ersten Zahlung (${dateIn(d, 'firstPaymentDate')}) liegen.`,
  PRINCIPAL_AT_START_ON_FIRST_TERMS: () =>
    'Die erste Periode beginnt mit dem Ursprungsbetrag. „Restschuld zu Beginn“ gibt es erst für eine Folgeperiode; bitte das Feld leeren.',
  PRINCIPAL_AT_START_EXCEEDS_ORIGINAL: (d) => `„Restschuld zu Beginn“ liegt über dem Ursprungsbetrag des Darlehens (${moneyIn(d, 'principalOriginal')}).`,
  PAYMENT_DOES_NOT_COVER_INTEREST: (d) =>
    `Die Rate deckt die Zinsen der ersten Zahlung nicht: ${moneyIn(d, 'firstInterest')} Zinsen auf ${moneyIn(d, 'balance')}. Bei einer Annuität muss die Rate darüber liegen.`,
  ALLOCATION_BEFORE_DEBT: (d) =>
    `Die Zuordnung beginnt vor dem Schuldbeginn des Darlehens (${dateIn(d, 'debtFrom')}). „Gültig ab“ muss an diesem Tag oder danach liegen.`,
  ALLOCATION_NOT_APPENDED: (d) =>
    `Zuordnungen werden nur angehängt: „Gültig ab“ muss nach dem Beginn der letzten gültigen Zuordnung (${dateIn(d, 'lastValidFrom')}) liegen.`,
  ACQUISITION_CANCELLED: () => 'Der gewählte Erwerb ist storniert.',
  // VC-X-149 (api/financing.md Amendment of 2027-01-01, question 3, Go des Projektinhabers 2027-01-02: wörtlich).
  BORROWER_CHANGE_NOT_APPENDED: (d) =>
    `Wechsel werden nur angehängt: „Gültig ab“ muss nach dem Beginn des letzten Wechsels (${dateIn(d, 'lastValidFrom')}) liegen.`,
  BORROWERS_UNCHANGED: () => 'Die Darlehensnehmer sind dieselben wie bisher; es gibt nichts zu wechseln.',
  // §58V amendment of 2026-12-22 (VC-X-115): a set wholly outside letting before the end of letting, or as the first set.
  LETTING_NOT_ENDED: (d) =>
    typeof d?.['lettingEndedOn'] === 'string'
      ? `Die Vermietung des bisher zugeordneten Objekts endet erst am ${dateIn(d, 'lettingEndedOn')}. Eine Zuordnung ganz außerhalb der Vermietung gilt frühestens ab diesem Tag.`
      : 'DE kennt kein Vermietungsende für das bisher zugeordnete Objekt (oder es ist die erste Zuordnung). Eine Zuordnung ganz außerhalb der Vermietung ist so nicht möglich; bei Selbstnutzung „Selbstnutzung“ ankreuzen.',
  STATEMENT_BEFORE_DEBT: (d) =>
    `Die Bankbestätigung liegt vor dem Schuldbeginn des Darlehens (${dateIn(d, 'debtFrom')}). Das Datum muss an diesem Tag oder danach liegen.`,
  STATEMENT_AFTER_CLOSING: (d) => `Das Darlehen ist zum ${dateIn(d, 'closingDate')} abgeschlossen; eine Bankbestätigung danach wird nicht angenommen.`,
  // Step F4 (§41 amendment of 2026-12-23, rule 8): the close.
  CLOSING_BEFORE_DEBT: (d) => `Der Abschlusstag liegt vor dem Schuldbeginn des Darlehens (${dateIn(d, 'debtFrom')}).`,
  REFINANCING_LOAN_NOT_ACTIVE: () => 'Das gewählte Nachfolgedarlehen ist nicht aktiv. Bitte ein laufendes Darlehen wählen.',
};

/** What a `404` names (§41.1–§41.3: `details.partyId`, `details.acquisitionId`, `details.propertyReferenceId`, `details.loanId`). */
const NOT_FOUND: readonly (readonly [key: string, text: string])[] = [
  ['partyId', 'Eine gewählte Person ist in diesem Bestand nicht (mehr) vorhanden. Bitte die Liste neu laden.'],
  ['acquisitionId', 'Der gewählte Erwerb ist in diesem Bestand nicht (mehr) vorhanden.'],
  ['propertyReferenceId', 'Ein gewähltes Objekt ist in diesem Bestand nicht (mehr) verknüpft.'],
  ['loanId', 'Das Darlehen ist in diesem Bestand nicht (mehr) vorhanden.'],
];

const countIn = (details: Readonly<Record<string, unknown>> | undefined, key: string): number => {
  const value = details?.[key];
  return Array.isArray(value) ? value.length : 0;
};

const bookings = (n: number) => (n === 1 ? 'einer Buchung' : `${n} Buchungen`);

/** `NOTHING_TO_CONFIRM` by its `cause` (taxation.md §58E Part 3): why the set takes no tax confirmation. */
const NOTHING_TO_CONFIRM: Readonly<Record<string, string>> = {
  LOAN_VOID: 'Das Darlehen ist ungültig gesetzt; seine Zuordnungen brauchen keine steuerliche Bestätigung mehr.',
  SET_VOID: 'Die Zuordnung ist inzwischen ungültig gesetzt und braucht keine steuerliche Bestätigung mehr.',
  NOT_PURCHASE_PRICE: 'Nur eine Zuordnung nach Kaufpreisen braucht eine steuerliche Bestätigung.',
  SINGLE_ENTRY: 'Eine Zuordnung zu einem einzigen Objekt braucht keine steuerliche Bestätigung.',
};

const CONFLICT_REASONS: Readonly<Record<string, (details: Readonly<Record<string, unknown>> | undefined) => string>> = {
  LOAN_NOT_ACTIVE: (d) =>
    `Das Darlehen ist nicht mehr aktiv (${typeof d?.['status'] === 'string' ? loanStatusLabel(d['status']).text : 'Status unbekannt'}) und nimmt nichts Neues mehr an. Bitte die Seite neu laden.`,
  // Step F4 (§41 amendment of 2026-12-23, rule 8); the links to the bookings and Loans are shown below the text (RefusalLinks).
  LOAN_CLOSED: () => 'Das Darlehen ist abgeschlossen; ein abgeschlossenes Darlehen bleibt, wie es ist.',
  LOAN_HAS_SPLITS: (d) =>
    `Das Darlehen ist in ${bookings(countIn(d, 'transactionIds'))} zugeordnet. Zuerst die Zuordnung in diesen Buchungen ändern oder das Darlehen korrigieren.`,
  LOAN_REFINANCES: () => 'Ein abgeschlossenes Darlehen nennt dieses als Nachfolgedarlehen; es bleibt deshalb gültig.',
  TERMS_NOT_LAST: () => 'Inzwischen gibt es eine spätere Periode; nur die letzte gültige lässt sich ungültig setzen. Die Liste ist neu geladen.',
  ALLOCATION_NOT_LAST: () => 'Inzwischen gibt es eine spätere Zuordnung; nur die letzte gültige lässt sich ungültig setzen. Die Liste ist neu geladen.',
  // VC-X-149 (question 3, wörtlich).
  BORROWER_CHANGE_NOT_LAST: () => 'Es gibt einen späteren Wechsel; nur der letzte lässt sich aufheben.',
  FIRST_BORROWER_PERIOD: () => 'Die Darlehensnehmer ab Vertragsbeginn lassen sich nicht aufheben; falsch erfasste Namen über „Korrigieren“ berichtigen.',
  SPLITS_AFTER_CLOSING: (d) =>
    `Nach dem Abschlusstag ist das Darlehen noch in ${bookings(countIn(d, 'transactionIds'))} zugeordnet. Ein späterer Abschlusstag oder zuerst diese Buchungen ändern.`,
  REMAINING_DEBT_NOT_ZERO: (d) => `Restschuld am Abschlusstag laut Buchungen: ${moneyIn(d, 'actual')}. Zurückgezahlt geht erst bei 0,00 €.`,
  // Step F4, code PR 2 (rule 6, rule 8): the set takes no tax confirmation, by its `cause` (taxation.md §58E Part 3).
  NOTHING_TO_CONFIRM: (d) => {
    const cause = typeof d?.['cause'] === 'string' ? d['cause'] : '';
    return Object.hasOwn(NOTHING_TO_CONFIRM, cause)
      ? (NOTHING_TO_CONFIRM[cause] as string)
      : `Diese Zuordnung braucht keine steuerliche Bestätigung (${cause === '' ? 'ohne Angabe' : cause}). Bitte die Seite neu laden.`;
  },
};

/** The field errors of step F4's commands (§41.1, §41.7) beyond the general texts of error-text.ts. */
export const F4_FIELD_TEXTS: Readonly<Record<string, string>> = {
  NOT_AMENDABLE: 'Nicht änderbar: Darlehen ungültig setzen und neu erfassen.',
  SELF_REFERENCE: 'Das Darlehen kann nicht sein eigenes Nachfolgedarlehen sein.',
};

/**
 * A refusal of a financing command beyond the general text of error-text.ts: what it means for the entry, with the
 * dates and amounts the answer names. `what` names the entry (`Kein Darlehen angelegt`, …). Undefined when there is
 * nothing to add (a network error, a `503`: the general text and the retry say it).
 */
export function financingRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  if (error.status === 422) {
    const text = has(UNPROCESSABLE, error.code);
    return text === undefined ? `${what}: der Server hat die Angaben abgelehnt (${error.code}).` : `${what}. ${text(d)}`;
  }
  if (error.status === 400) return `${what}: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.`;
  if (error.status === 404) {
    const found = NOT_FOUND.find(([key]) => d !== undefined && Object.hasOwn(d, key));
    return `${what}. ${found?.[1] ?? 'Ein genannter Eintrag ist in diesem Bestand nicht vorhanden.'}`;
  }
  if (error.status === 409) {
    const reason = typeof d?.['reason'] === 'string' ? d['reason'] : '';
    const text = has(CONFLICT_REASONS, reason);
    if (text !== undefined) return `${what}. ${text(d)}`;
    // An Idempotency-Key sent again with another body (a create of F1–F3) is a `409` without a reason (api-design.md §15).
    if (reason === '') return `${what}: derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Liste prüfen und bei Bedarf neu erfassen.`;
    return `${what}: Der Vorgang wurde abgelehnt (${reason}). Bitte die Seite neu laden.`;
  }
  if (error.status === 403) return `${what}.`;
  return undefined;
}

/**
 * The texts of a Loan's reviews by their code (api-design.md §58V amendment of 2026-12-22, rule 6; VC-X-121 rule 1): the
 * review's DTO carries no text, so the cockpit keeps it here. A code without a text is shown neutrally, without actions.
 */
const REVIEW_TEXTS: Readonly<Record<string, string>> = {
  LOAN_LETTING_ENDED_REVIEW: 'Vermietung des finanzierten Objekts beendet; Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).',
};

/** The text of a review's code, or undefined for a code the cockpit does not know. */
export const reviewText = (code: string): string | undefined => (Object.hasOwn(REVIEW_TEXTS, code) ? REVIEW_TEXTS[code] : undefined);
