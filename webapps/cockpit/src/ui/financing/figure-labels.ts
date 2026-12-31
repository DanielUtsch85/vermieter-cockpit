import { ApiError } from '../../api/errors';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import type { StatementProblem } from '../../financing/statement-draft';

/**
 * German texts of the financing figures (Issue #409, step F2; ui-guide.md §6.8, §7.4): where a figure comes from, how the
 * plan ends, every flag of the plan, and the refusals of the reads. A code without a text is never swallowed: it is
 * shown as a general text with the code (§7.4 „Unbekannter Code/Enum“). Tables are read with `Object.hasOwn`
 * (label-prototype.test.ts).
 */

/** §6.8 / #409: the source of each figure is named where it is shown. */
export const PLAN_SOURCE = 'Plan aus Konditionen';
export const ACTUAL_SOURCE = 'Aus bestätigten Buchungen';

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

const END_REASON: Readonly<Record<string, string>> = {
  PAID_OFF: 'Getilgt: der Plan endet mit einer Restschuld von 0.',
  MATURITY: 'Fälligkeit: die Restschuld am Ende ist am Fälligkeitstag des Darlehens zu zahlen.',
  PAYMENT_CAP: 'Planende nach 50 Jahren (600 Monate an Zahlungsintervallen); die Restschuld am Ende hat keinen Fälligkeitstag.',
  NO_TERMS: 'Keine gültigen Konditionen: das Darlehen hat keinen Plan. Die Restschuld am Ende ist der Ursprungsbetrag.',
};

/** §41.4 `summary.endReason`. */
export const endReasonText = (code: string): string => has(END_REASON, code) ?? `Unbekanntes Planende (${code}).`;

const day = (value: unknown): string => (typeof value === 'string' ? (formatBusinessDate(value) ?? value) : 'unbekannt');

const money = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return 'unbekannt';
  const { amount, currency } = value as { amount?: unknown; currency?: unknown };
  if (typeof amount !== 'string' || typeof currency !== 'string') return 'unbekannt';
  return formatMoney({ amount, currency }) ?? `${amount} ${currency}`;
};

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;

const split = (value: unknown): string => `Zinsen ${money(field(value, 'interest'))}, Tilgung ${money(field(value, 'principal'))}`;

/** A flag as the API sends it; its code may be one this cockpit does not know yet. */
export interface FlagLike {
  readonly code: string;
  readonly details?: unknown;
}

export interface FlagText {
  readonly text: string;
  /** The booked payment the flag names, for a link to the Buchung. */
  readonly transactionId: string | undefined;
  readonly known: boolean;
}

/**
 * A flag of the plan (§41.4, §58O question 12 (c)): `BOOKED_SPLIT_DIFFERS_FROM_PLAN` names the booked payment and both
 * splits. It is informative: the booking stays as it is, the plan goes on from the actual remaining debt.
 */
export function flagText(flag: FlagLike): FlagText {
  if (flag.code === 'BOOKED_SPLIT_DIFFERS_FROM_PLAN') {
    const transactionId = field(flag.details, 'transactionId');
    return {
      text: `Die gebuchte Aufteilung weicht vom Plan ab: gebucht ${split(field(flag.details, 'booked'))}; geplant ${split(field(flag.details, 'planned'))}. Ein Hinweis; die Buchung bleibt, wie sie ist.`,
      transactionId: typeof transactionId === 'string' ? transactionId : undefined,
      known: true,
    };
  }
  const special = has(SPECIAL_REPAYMENT_FLAGS, flag.code);
  if (special !== undefined) return { text: special, transactionId: undefined, known: true };
  return { text: `Hinweis des Servers ohne deutsche Beschreibung (${flag.code}).`, transactionId: undefined, known: false };
}

/**
 * The informative flags of a special repayment's row (VC-X-164 rule 3, `api/financing.md` §41, Amendment of 2026-12-31):
 * the hint is the owner's text (Entscheidung des Projektinhabers, 2026-12-31, question 1); without a value date the
 * booking date stands in (question 11); a principal-only payment of the plan's amount may be a regular one (question 6).
 */
const SPECIAL_REPAYMENT_FLAGS: Readonly<Record<string, string>> = {
  SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE: 'Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.',
  VALUE_DATE_MISSING: 'Die Buchung hat keine Wertstellung; die Zinswirkung rechnet ab dem Buchungsdatum.',
  PRINCIPAL_ONLY_ON_DUE_DATE:
    'Ohne Zinsanteil gebucht und so hoch wie die Rate laut Plan am nächsten Termin; DE zählt die Zahlung als Sondertilgung. Ist es die reguläre Rate, bitte die Aufteilung der Buchung prüfen.',
};

const PAYMENT_KINDS: Readonly<Record<string, string>> = { INSTALMENT: 'Rate', SPECIAL_REPAYMENT: 'Sondertilgung' };

/** The kind of a booked payment (VC-X-164 rule 1; ui-guide.md §6.8 „Sondertilgung“); an unknown kind keeps its code (§7.4). */
export const paymentKindText = (kind: string): string => has(PAYMENT_KINDS, kind) ?? `Unbekannte Art (${kind})`;

/**
 * A refused read of the figures (§41.6): a `VOID` Loan counts nowhere (`409 LOAN_NOT_ACTIVE`), and amounts per property
 * need an allocation set covering the day (`409 LOAN_NOT_ALLOCATED`, BR-FIN-009: no share is invented). Undefined
 * when the general text says it all.
 */
export function figureRefusalText(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 409) return undefined;
  const reason = error.details?.['reason'];
  if (reason === 'LOAN_NOT_ACTIVE') {
    return 'Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Restschuld, keine Zahlungen und keine Bankbestätigungen.';
  }
  if (reason === 'LOAN_NOT_ALLOCATED') {
    const asOf = error.details?.['asOf'];
    const bookingDate = error.details?.['bookingDate'];
    const when =
      typeof asOf === 'string' ? `am ${day(asOf)}` : typeof bookingDate === 'string' ? `am ${day(bookingDate)} (Buchungstag einer Zahlung)` : 'an diesem Tag';
    return `Keine Beträge je Objekt: ${when} gilt keine Zuordnung des Darlehens zu Objekten. Anteile werden nie geschätzt; eine Zuordnung wird im Reiter „Zuordnung“ angehängt.`;
  }
  return typeof reason === 'string' ? `Der Server hat die Anfrage abgelehnt (${reason}).` : undefined;
}

export const STATEMENT_PROBLEM_TEXTS: Readonly<Record<StatementProblem, string>> = {
  DATE_MISSING: 'Bitte das Datum der Bestätigung angeben.',
  BALANCE_MISSING: 'Bitte den bestätigten Saldo angeben.',
  BALANCE_NEGATIVE: 'Der Saldo einer Bankbestätigung ist nicht negativ.',
  BALANCE_INVALID: 'Kein Betrag: bitte wie 180.000,00 oder 0 schreiben, höchstens zwei Nachkommastellen.',
  SOURCE_MISSING: 'Bitte die Quelle angeben, etwa „Jahreskontoauszug 2027“.',
  SOURCE_TOO_LONG: 'Höchstens 200 Zeichen.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};
