import { ApiError } from '../../api/errors';
import { formatDecimal, formatMoney } from '../../format/money';
import type { CodeLabel, Tone } from '../transactions/labels';
import { acquisitionRefusalText, conflictReason, dayText, textIn } from './acquisition-labels';

/**
 * German texts of the area „Erwerbe“, code PR 2 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 7, 8, 12 and 15;
 * ui-guide.md §4.4: API keys unchanged in the client, the display translated; §7.4: refusals from status and code, never
 * from the backend's English message). Every table is read with `Object.hasOwn`, so a code that names an
 * `Object.prototype` member is an unknown code.
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

const words = (table: Readonly<Record<string, string>>, what: string) => (code: string) => has(table, code) ?? `${what} (${code})`;

const label =
  (table: Readonly<Record<string, readonly [string, Tone]>>, what: string) =>
  (code: string): CodeLabel => {
    const entry = has(table, code);
    return entry === undefined ? { text: `Unbekannter ${what} (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
  };

/** Rule 15: the cost categories. */
export const COST_CATEGORY_TEXTS: Readonly<Record<string, string>> = {
  REAL_ESTATE_TRANSFER_TAX: 'Grunderwerbsteuer',
  NOTARY: 'Notar',
  LAND_REGISTRY: 'Grundbuch',
  BROKER: 'Makler',
  FINANCING_RELATED: 'Finanzierung',
  OTHER: 'Sonstiges',
};
export const costCategoryText = words(COST_CATEGORY_TEXTS, 'Unbekannte Art');

/** Rule 7: the payment status of the price and of a cost, as sent. */
export const paymentStatusLabel = label(
  { EXPECTED: ['offen', 'warning'], PARTIALLY_PAID: ['teilweise bezahlt', 'info'], PAID: ['bezahlt', 'success'] },
  'Zahlungsstand',
);

/** A cost's own status: a `VOID` one „ungültig“, muted. */
export const costStatusLabel = label({ ACTIVE: ['gültig', 'success'], VOID: ['ungültig', 'neutral'] }, 'Status');

/** Rule 7: why a payment does not count, in words. */
const NOT_COUNTING: Readonly<Record<string, string>> = {
  UNLINKED: 'gelöst',
  ACQUISITION_CANCELLED: 'Erwerb storniert',
  TRANSACTION_CORRECTED: 'Buchung korrigiert oder storniert',
};
export const notCountingText = words(NOT_COUNTING, 'Unbekannter Grund');

/** Rule 15: the methods of an allocation and of its comparison. */
export const METHOD_TEXTS: Readonly<Record<string, string>> = {
  PURCHASE_CONTRACT: 'Kaufvertrag',
  BMF_TOOL: 'Arbeitshilfe des BMF',
  APPRAISAL: 'Gutachten',
  ADVISOR: 'Steuerberater',
  OTHER: 'Sonstiges',
};
export const COMPARISON_METHOD_TEXTS: Readonly<Record<string, string>> = {
  BMF_TOOL: 'Arbeitshilfe des BMF',
  APPRAISAL: 'Gutachten',
  MARKET_VALUE: 'Verkehrswert',
  OTHER: 'Sonstiges',
};
export const methodText = words(METHOD_TEXTS, 'Unbekannte Methode');
export const comparisonMethodText = words(COMPARISON_METHOD_TEXTS, 'Unbekannte Methode');

/** Rule 15: the review states (never „Vorschlag“). */
export const REVIEW_STATE_TEXTS: Readonly<Record<string, string>> = {
  UNREVIEWED: 'ungeprüft',
  NEEDS_REVIEW: 'zu prüfen',
  CONFIRMED: 'bestätigt',
  ADVISOR_CONFIRMED: 'vom Berater bestätigt',
};
export const reviewStateText = words(REVIEW_STATE_TEXTS, 'Unbekannter Prüfstand');

/** A money value of the API in German, or its raw amount. */
export const moneyText = (money: { readonly amount: string; readonly currency: string }) => formatMoney(money) ?? money.amount;

/** A share or deviation as sent (four places, rounded, display only), in German digits. */
export const shareText = (value: string | null | undefined) => (value === null || value === undefined ? 'nicht berechnet' : (formatDecimal(value, 4) ?? value));

/** A remaining useful life in months as „4 Jahre 6 Monate“ (question 1, variant B). */
export function remainingLifeText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 0 ? '' : `${years} ${years === 1 ? 'Jahr' : 'Jahre'}`;
  const m = rest === 0 ? '' : `${rest} ${rest === 1 ? 'Monat' : 'Monate'}`;
  return [y, m].filter((part) => part !== '').join(' ') || '0 Monate';
}

/** A decimal fraction of the rule („0.10“) in percentage points („10“), by moving the point: no arithmetic, no rounding. */
export function percentPoints(fraction: string): string {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(fraction);
  if (match === null) return fraction;
  const integerPart = match[1] ?? '';
  const digits = `${integerPart}${(match[2] ?? '').padEnd(2, '0')}`;
  const integer = digits.slice(0, integerPart.length + 2).replace(/^0+(?=\d)/, '');
  const rest = digits.slice(integerPart.length + 2).replace(/0+$/, '');
  return rest === '' ? integer : `${integer},${rest}`;
}

const DIRECTIONS: Readonly<Record<string, string>> = {
  LAND_SHARE_LOWER: 'Bodenanteil niedriger als im Vergleich',
  LAND_SHARE_HIGHER: 'Bodenanteil höher als im Vergleich',
};
export const directionText = (code: string | null | undefined) => (code === null || code === undefined ? 'keine Abweichung' : (has(DIRECTIONS, code) ?? code));

const CLOSED_BY: Readonly<Record<string, string>> = { DEVIATION_REASON: 'erledigt durch Begründung', ADVISOR_CONFIRMED: 'erledigt: vom Berater bestätigt' };

/** One flag of an allocation (rule 12): its text and whether it is shown as a warning; a § 6f hint never is. */
export interface FlagLine {
  readonly code: string;
  readonly text: string;
  readonly tone: 'info' | 'warning';
}

type Flag = { readonly code: string; readonly level: string; readonly details: Readonly<Record<string, unknown>> };

export function allocationFlagLine(flag: Flag): FlagLine {
  const d = flag.details;
  switch (flag.code) {
    case 'ALLOCATION_DEVIATES_FROM_COMPARISON': {
      const closedBy = typeof d['closedBy'] === 'string' ? has(CLOSED_BY, d['closedBy']) : undefined;
      const state = flag.level === 'OPEN' || closedBy === undefined ? 'offen' : closedBy;
      return {
        code: flag.code,
        text: `Die Aufteilung weicht vom Vergleich ab (Bodenanteil ${shareText(textIn(d, 'allocationLandShare'))} gegenüber ${shareText(textIn(d, 'comparisonLandShare'))}, ${directionText(textIn(d, 'direction'))}; Schwelle ${percentPoints(textIn(d, 'threshold'))} Prozentpunkte): ${state}.`,
        tone: flag.level === 'OPEN' ? 'warning' : 'info',
      };
    }
    case 'ALLOCATION_PLAUSIBILITY_NOT_CHECKED':
      return {
        code: flag.code,
        text: `Nicht auf Plausibilität geprüft: Ohne Vergleich wird eine Aufteilung nach ${methodText(textIn(d, 'method'))} nicht geprüft (informativ).`,
        tone: flag.level === 'OPEN' ? 'warning' : 'info',
      };
    case 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F':
      return {
        code: flag.code,
        text: 'Kaufvertrag ab dem 23.12.2026: Nach § 6f Abs. 1 EStG ist die Aufteilung im Kaufvertrag der Besteuerung zugrunde zu legen, sofern sie die realen Wertverhältnisse nicht in grundsätzlicher Weise verfehlt und wirtschaftlich haltbar erscheint. DE prüft das nicht.',
        tone: 'info',
      };
    case 'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F':
      return {
        code: flag.code,
        text: `Kaufvertrag ab dem 23.12.2026: Die Aufteilung weicht um mindestens ${percentPoints(textIn(d, 'threshold'))} Prozentpunkte von der BMF-Arbeitshilfe ab. Nach § 6f Abs. 3 Satz 2 und 3 EStG wird eine von der Arbeitshilfe abweichende Aufteilung nur durch ein Gutachten nachgewiesen, das nach persönlicher Vorortbesichtigung von einem öffentlich bestellten und vereidigten oder nach DIN EN ISO/IEC 17024 zertifizierten Sachverständigen erstellt wurde.`,
        tone: 'info',
      };
    default:
      return {
        code: flag.code,
        text: `Hinweis ${flag.code} (${flag.level === 'OPEN' ? 'offen' : 'informativ'})`,
        tone: flag.level === 'OPEN' ? 'warning' : 'info',
      };
  }
}

type Details = Readonly<Record<string, unknown>> | undefined;

const moneyIn = (d: Details, key: string): string => {
  const value = d?.[key];
  if (typeof value === 'object' && value !== null && typeof (value as { amount?: unknown }).amount === 'string') {
    const money = value as { amount: string; currency?: unknown };
    return moneyText({ amount: money.amount, currency: typeof money.currency === 'string' ? money.currency : 'EUR' });
  }
  return 'unbekannt';
};

/** Edge case 6: the figures of a refused payment as sent. */
const INVARIANTS: Readonly<Record<string, (d: Details) => string>> = {
  PAYMENT_EXCEEDS_TRANSACTION: (d) =>
    `Die Zahlungen überstiegen den Betrag der Buchung (${moneyIn(d, 'transactionAmount')}, bereits verknüpft ${moneyIn(d, 'linkedAmount')}); verfügbar sind ${moneyIn(d, 'available')}.`,
  PAYMENT_EXCEEDS_COST: (d) =>
    `Die Zahlungen überstiegen die erwarteten Kosten (${moneyIn(d, 'expected')}, bezahlt ${moneyIn(d, 'paid')}); offen sind ${moneyIn(d, 'remaining')}.`,
  PAYMENT_EXCEEDS_PRICE: (d) =>
    `Die Zahlungen überstiegen den Kaufpreis (${moneyIn(d, 'expected')}, bezahlt ${moneyIn(d, 'paid')}); offen sind ${moneyIn(d, 'remaining')}.`,
};

const CONFLICTS: Readonly<Record<string, string>> = {
  COST_HAS_PAYMENTS: 'An diesen Kosten hängen Zahlungen. Zuerst die Zahlungen lösen.',
  CURRENT_ALLOCATION_CHANGED: 'Die aktuelle Aufteilung wurde inzwischen ersetzt. Es wurde nichts gespeichert; der Entwurf bleibt.',
  ACQUISITION_CANCELLED: 'Der Erwerb ist storniert; er nimmt keine Kosten, Zahlungen oder Aufteilungen mehr auf.',
  COST_VOID: 'Die Kosten sind ungültig gesetzt.',
};

const UNPROCESSABLE: Readonly<Record<string, (d: Details) => string>> = {
  REVIEW_STATE_NOT_ALLOWED: () =>
    'Eine vom Berater bestätigte Aufteilung braucht keine Begründung: Prüfstand „bestätigt“ wählen oder die Begründung weglassen.',
  TRANSACTION_NOT_CURRENT: () => 'Nur eine aktuelle, bestätigte oder abgeglichene Buchung lässt sich verknüpfen (keine Stornobuchung).',
  NOT_OUTFLOW: () => 'Nur eine Ausgabe bezahlt einen Erwerb.',
  CURRENCY_MISMATCH: () => 'Die Buchung ist nicht in der Währung des Erwerbs.',
  ASSET_NOT_SEPARATE: () => 'Ein beweglicher Anteil nennt ein Wirtschaftsgut, das kein gesondertes Wirtschaftsgut ist.',
  ASSET_OTHER_PROPERTY: () => 'Ein beweglicher Anteil nennt ein Wirtschaftsgut eines anderen Objekts.',
  ASSET_INACTIVE: () => 'Ein beweglicher Anteil nennt ein Wirtschaftsgut, das nicht aktiv ist.',
};

/** The text a refusal of code PR 2's commands adds beyond the general one; code PR 1's texts for everything else. */
export function costRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  if (error.status === 409) {
    const reason = conflictReason(error);
    const invariant = has(INVARIANTS, reason);
    if (invariant !== undefined) return `${what}. ${invariant(d)}`;
    const conflict = has(CONFLICTS, reason);
    if (conflict !== undefined) return `${what}. ${conflict}`;
  }
  if (error.status === 422) {
    const text = has(UNPROCESSABLE, error.code);
    if (text !== undefined) return `${what}. ${text(d)}`;
  }
  return acquisitionRefusalText(error, what);
}

/** The payments a `COST_HAS_PAYMENTS` names. */
export function refusalPaymentIds(error: unknown): readonly string[] {
  if (!(error instanceof ApiError) || error.status !== 409 || error.details?.['reason'] !== 'COST_HAS_PAYMENTS') return [];
  const ids = error.details['paymentIds'];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

/** Whether a refusal keeps the allocation's draft with „Aktuellen Stand laden“ (rule 8: a `409 CURRENT_ALLOCATION_CHANGED` as a `412`). */
export const keepsDraft = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 412 || (error.status === 409 && error.details?.['reason'] === 'CURRENT_ALLOCATION_CHANGED'));

export { dayText };
