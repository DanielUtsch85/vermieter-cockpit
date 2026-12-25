import { ApiError } from '../../api/errors';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import type { EndProblem, MembershipAmendProblem, MembershipProblem, PlanProblem, WegProblem } from '../../weg/weg-draft';
import type { CodeLabel, Tone } from '../transactions/labels';

/**
 * German texts of the area „WEG“, code PRs 1 and 2 (weg.md amendment of 2026-12-24, VC-X-127 rules 2–9 and 13; ui-guide.md §4.4:
 * API keys unchanged in the client, the display translated; §7.4: refusals from status and code, never from the backend's
 * English message). Every table is read with `Object.hasOwn`, so a code that names an `Object.prototype` member is an
 * unknown code.
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

/** `ACTIVE`/`VOID` of a WEG, a membership and a plan (rule 2: „Aktiv“, „Ungültig“). */
const STATUS: Readonly<Record<string, readonly [string, Tone]>> = { ACTIVE: ['Aktiv', 'success'], VOID: ['Ungültig', 'neutral'] };
export const wegStatusLabel = (code: string): CodeLabel => {
  const entry = has(STATUS, code);
  return entry === undefined ? { text: `Unbekannter Status (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
};

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'] as const;

export const monthText = (month: number): string => MONTHS[month - 1] ?? `Monat ${month}`;

/** Rule 3: „Januar bis Dezember“ or „{Monat} bis {Vormonat}“. */
export const financialYearText = (startMonth: number): string => `${monthText(startMonth)} bis ${monthText(startMonth === 1 ? 12 : startMonth - 1)}`;

/** A business date in German, or the raw text. */
export const dayText = (value: string): string => formatBusinessDate(value) ?? value;

/**
 * The period of a financial year, written out (edge case 3: „01.07.2026–30.06.2027“, never only the year): the first of
 * the start month to the day before it a year later, as the backend files plans (`financialYearOf`, §49.5). Calendar
 * arithmetic on the year and month the backend sent; no figure.
 */
export function yearPeriodText(financialYear: number, startMonth: number): string {
  const month = String(startMonth).padStart(2, '0');
  const from = `01.${month}.${financialYear}`;
  if (startMonth === 1) return `${from}–31.12.${financialYear}`;
  const endMonth = startMonth - 1;
  const lastDay = new Date(Date.UTC(financialYear + 1, endMonth, 0)).getUTCDate();
  return `${from}–${String(lastDay).padStart(2, '0')}.${String(endMonth).padStart(2, '0')}.${financialYear + 1}`;
}

type Details = Readonly<Record<string, unknown>> | undefined;

export const moneyIn = (details: Details, key: string): string => {
  const value = details?.[key];
  if (typeof value !== 'object' || value === null) return 'unbekannt';
  const { amount, currency } = value as { amount?: unknown; currency?: unknown };
  if (typeof amount !== 'string' || typeof currency !== 'string') return 'unbekannt';
  return formatMoney({ amount, currency }) ?? `${amount} ${currency}`;
};

const textIn = (details: Details, key: string): string | undefined => {
  const value = details?.[key];
  return typeof value === 'string' ? value : undefined;
};

export const idsIn = (details: Details, key: string): readonly string[] => {
  const value = details?.[key];
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
};

const GROUP: Readonly<Record<string, string>> = { RECOVERABLE: 'umlagefähig', NON_RECOVERABLE: 'nicht umlagefähig' };
export const groupText = (code: string): string => has(GROUP, code) ?? `Gruppe ${code}`;

/** The plan's flags of §49.5 with their details (rule 6: every flag shown, none hidden; mutation 10). */
const PLAN_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  NO_COST_GROUPS: () => 'Der Plan nennt keine Kostengruppen: das Hausgeld lässt sich nicht in umlagefähig und nicht umlagefähig teilen.',
  LINES_DIFFER_FROM_GROUPS: (d) =>
    `Die Zeilen der Gruppe „${groupText(textIn(d, 'group') ?? '')}“ ergeben ${moneyIn(d, 'lines')}, gedruckt sind ${moneyIn(d, 'printed')}. Der gedruckte Wert gilt.`,
  HAUSGELD_DIFFERS_FROM_PLAN: (d) =>
    `Das Hausgeld aufs Jahr (${moneyIn(d, 'annual')}) weicht vom Plan (${moneyIn(d, 'planned')}) ab. Der gedruckte Wert gilt; bitte prüfen.`,
  RESERVE_DIFFERS_FROM_PLAN: (d) =>
    `Die Rücklage aufs Jahr (${moneyIn(d, 'annual')}) weicht von der Zuführung laut Plan (${moneyIn(d, 'planned')}) ab. Der gedruckte Wert gilt; bitte prüfen.`,
};

/** A flag's text; a code the cockpit does not know is named, never dropped. */
export const planFlagText = (code: string, details: Details): string => has(PLAN_FLAGS, code)?.(details) ?? `Hinweis ${code}`;

export const WEG_PROBLEM_TEXTS: Readonly<Record<WegProblem, string>> = {
  NAME_MISSING: 'Bitte einen Namen angeben.',
  NAME_TOO_LONG: 'Höchstens 200 Zeichen.',
  MONTH_INVALID: 'Bitte einen Monat wählen.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

const MEA_HINT = 'bitte wie 125,5 oder 10.000 schreiben (Komma für Dezimalstellen, höchstens drei).';

export const MEMBERSHIP_PROBLEM_TEXTS: Readonly<Record<MembershipProblem, string>> = {
  UNIT_MISSING: 'Bitte die Wohnung wählen.',
  NUMERATOR_MISSING: 'Bitte den Anteil angeben.',
  NUMERATOR_INVALID: `Kein Anteil: ${MEA_HINT}`,
  NUMERATOR_NOT_POSITIVE: 'Der Anteil muss größer als 0 sein.',
  DENOMINATOR_MISSING: 'Bitte das Gesamt angeben.',
  DENOMINATOR_INVALID: `Kein Gesamt: ${MEA_HINT}`,
  DENOMINATOR_NOT_POSITIVE: 'Das Gesamt muss größer als 0 sein.',
  VALID_FROM_MISSING: 'Bitte den Beginn angeben.',
  VALID_UNTIL_INVALID: 'Kein Datum.',
  VALID_UNTIL_BEFORE_FROM: '„bis“ liegt vor „von“.',
  SOURCES_TOO_MANY: 'Höchstens 10 Quellen, eine je Zeile.',
  SOURCE_TOO_LONG: 'Höchstens 500 Zeichen je Quelle.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
};

export const MEMBERSHIP_AMEND_PROBLEM_TEXTS: Readonly<Record<MembershipAmendProblem, string>> = {
  SOURCES_TOO_MANY: MEMBERSHIP_PROBLEM_TEXTS.SOURCES_TOO_MANY,
  SOURCE_TOO_LONG: MEMBERSHIP_PROBLEM_TEXTS.SOURCE_TOO_LONG,
  NOTES_TOO_LONG: MEMBERSHIP_PROBLEM_TEXTS.NOTES_TOO_LONG,
};

export const END_PROBLEM_TEXTS: Readonly<Record<EndProblem, string>> = { VALID_UNTIL_MISSING: 'Bitte den letzten Tag angeben.' };

const AMOUNT_TEXT = 'Kein Betrag: bitte wie 1.234,56 oder 1234 schreiben.';

export const PLAN_PROBLEM_TEXTS: Readonly<Record<PlanProblem, string>> = {
  YEAR_INVALID: 'Bitte das Wirtschaftsjahr angeben (vierstellig).',
  EFFECTIVE_FROM_MISSING: 'Bitte angeben, ab wann der Plan gilt.',
  RESOLUTION_DATE_INVALID: 'Kein Datum.',
  DUE_DAY_INVALID: 'Ein Tag von 1 bis 31.',
  monthlyHausgeld_MISSING: 'Bitte das monatliche Hausgeld angeben (0 ist erlaubt).',
  monthlyHausgeld_INVALID: AMOUNT_TEXT,
  monthlyReserveContribution_MISSING: 'Bitte die monatliche Rücklage angeben (0 ist erlaubt).',
  monthlyReserveContribution_INVALID: AMOUNT_TEXT,
  recoverableCosts_MISSING: 'Bitte die umlagefähigen Kosten angeben (0 ist erlaubt).',
  recoverableCosts_INVALID: AMOUNT_TEXT,
  nonRecoverableCosts_MISSING: 'Bitte die nicht umlagefähigen Kosten angeben (0 ist erlaubt).',
  nonRecoverableCosts_INVALID: AMOUNT_TEXT,
  income_MISSING: AMOUNT_TEXT,
  income_INVALID: AMOUNT_TEXT,
  annualReserveContribution_MISSING: AMOUNT_TEXT,
  annualReserveContribution_INVALID: AMOUNT_TEXT,
  NOTHING_MONTHLY: 'Hausgeld oder Rücklage muss größer als 0 sein.',
  LINES_TOO_MANY: 'Höchstens 100 Zeilen.',
  SOURCES_TOO_MANY: MEMBERSHIP_PROBLEM_TEXTS.SOURCES_TOO_MANY,
  SOURCE_TOO_LONG: MEMBERSHIP_PROBLEM_TEXTS.SOURCE_TOO_LONG,
  NOTES_TOO_LONG: MEMBERSHIP_PROBLEM_TEXTS.NOTES_TOO_LONG,
};

export const COST_LINE_PROBLEM_TEXTS: Readonly<Record<'MISSING' | 'INVALID' | 'TOO_LONG' | 'DUPLICATE', string>> = {
  MISSING: 'Pflichtangabe.',
  INVALID: 'Ungültig.',
  TOO_LONG: 'Zu lang.',
  DUPLICATE: 'Diese Position gibt es schon.',
};

/** Rule 3, verbatim. */
export const WEG_HAS_YEARS_TEXT = 'Der Beginn des Wirtschaftsjahrs ist fest, sobald ein Wirtschaftsplan oder eine Jahresabrechnung erfasst ist.';
/** Rule 3, verbatim. */
export const WEG_HAS_MEMBERSHIPS_TEXT = 'Zuerst die Mitgliedschaften ungültig setzen.';
/** Rule 4, verbatim. */
export const NOT_AMENDABLE_TEXT = 'Nicht änderbar: Mitgliedschaft ungültig setzen und neu anlegen.';
/** Rule 6, verbatim. */
export const PLAN_NOT_AMENDED_TEXT =
  'Ein Wirtschaftsplan wird nicht geändert: ungültig setzen und neu erfassen. Ein späterer Beschluss ist ein neuer Plan mit späterem Beginn.';
/** Edge case 1, verbatim. */
export const NO_MEMBERSHIP_TEXT = 'Zuerst eine Mitgliedschaft hinzufügen.';

const plural = (n: number, one: string, many: string) => (n === 1 ? `einer ${one}` : `${n} ${many}`);
const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** The `409` reasons of §49.1, §49.2, §49.5, §50 and §51A (rules 3, 4, 6–9); the links are shown below the text (WegRefusalLinks). */
const CONFLICT_REASONS: Readonly<Record<string, (d: Details) => string>> = {
  PARTY_INACTIVE: () => 'Der gewählte Verwalter ist nicht aktiv. Bitte einen aktiven Verwalter wählen oder keinen.',
  WEG_HAS_MEMBERSHIPS: () => WEG_HAS_MEMBERSHIPS_TEXT,
  WEG_HAS_YEARS: () => WEG_HAS_YEARS_TEXT,
  WEG_NOT_ACTIVE: () => 'Die WEG ist ungültig. Bitte die Seite neu laden.',
  OVERLAPPING_WEG_MEMBERSHIP: () => 'Die Wohnung gehört in diesem Zeitraum schon zu einer WEG.',
  MEMBERSHIP_NOT_ACTIVE: () => 'Die Mitgliedschaft ist ungültig. Bitte die Seite neu laden.',
  MEMBERSHIP_HAS_SPLITS: (d) =>
    `Die Mitgliedschaft ist in ${plural(idsIn(d, 'transactionIds').length, 'Buchung', 'Buchungen')} zugeordnet, die außerhalb des verbleibenden Zeitraums liegen. Zuerst die Zuordnung in diesen Buchungen ändern.`,
  MEMBERSHIP_HAS_PLANS: (d) =>
    `Zur Mitgliedschaft gibt es ${idsIn(d, 'economicPlanIds').length === 1 ? 'einen Wirtschaftsplan' : `${idsIn(d, 'economicPlanIds').length} Wirtschaftspläne`} außerhalb des verbleibenden Zeitraums. Zuerst diese ungültig setzen.`,
  MEMBERSHIP_HAS_STATEMENTS: (d) =>
    `Zur Mitgliedschaft gibt es ${count(idsIn(d, 'statementIds').length, 'eine Jahresabrechnung', 'Jahresabrechnungen')} außerhalb des verbleibenden Zeitraums. Zuerst diese ungültig setzen oder ersetzen.`,
  MEMBERSHIP_HAS_ASSESSMENTS: (d) =>
    `Zur Mitgliedschaft gibt es ${count(idsIn(d, 'assessmentIds').length, 'eine Sonderumlage', 'Sonderumlagen')} außerhalb des verbleibenden Zeitraums. Zuerst diese ungültig setzen.`,
  PLAN_EXISTS: () => 'Für diese Mitgliedschaft gibt es schon einen gültigen Wirtschaftsplan mit demselben Beginn. Zuerst diesen ungültig setzen.',
  // Code PR 2 (rules 7–9).
  STATEMENT_NOT_DRAFT: () => 'Die Jahresabrechnung ist kein Entwurf mehr. Bitte die Seite neu laden.',
  STATEMENT_EXISTS: () => 'Für dieses Wirtschaftsjahr gibt es schon eine bestätigte Jahresabrechnung. Diese Abrechnung kann sie als Korrektur ersetzen.',
  STATEMENT_NOT_CONFIRMED: () => 'Den Abgleich gibt es nur für eine bestätigte oder ersetzte Jahresabrechnung.',
  ASSESSMENT_NOT_ACTIVE: () => 'Die Sonderumlage ist ungültig. Bitte die Seite neu laden.',
  ASSESSMENT_HAS_SPLITS: (d) =>
    `Die Sonderumlage ist in ${plural(idsIn(d, 'transactionIds').length, 'Buchung', 'Buchungen')} zugeordnet. Zuerst die Zuordnung in diesen Buchungen ändern.`,
};

const SUPERSEDES_REASONS: Readonly<Record<string, string>> = {
  NOT_FOUND: 'Die zu ersetzende Jahresabrechnung gibt es in diesem Bestand nicht.',
  OTHER_MEMBERSHIP: 'Die zu ersetzende Jahresabrechnung gehört zu einer anderen Mitgliedschaft.',
  OTHER_YEAR: 'Die zu ersetzende Jahresabrechnung gehört zu einem anderen Wirtschaftsjahr.',
  NOT_CONFIRMED: 'Die zu ersetzende Jahresabrechnung ist nicht (mehr) bestätigt.',
};

const outside = (what: string, d: Details) => {
  const from = textIn(d, 'validFrom');
  const until = textIn(d, 'validUntil');
  return from === undefined
    ? `${what} liegt außerhalb der Mitgliedschaft.`
    : `${what} liegt außerhalb der Mitgliedschaft (${dayText(from)} bis ${until === undefined ? 'offen' : dayText(until)}).`;
};

const INVALID_MEMBERSHIP: Readonly<Record<string, string>> = {
  STARTS_AFTER_END: 'Der letzte Tag liegt vor dem Beginn der Mitgliedschaft. Ein früheres Ende geht nur durch Ungültig setzen.',
  ALREADY_ENDED: 'Die Mitgliedschaft endet schon früher; ein späteres Ende geht nicht. Ungültig setzen und neu anlegen.',
};

/** The `422` refusals (the code is the kind). */
const UNPROCESSABLE: Readonly<Record<string, (d: Details) => string>> = {
  INVALID_MEMBERSHIP: (d) =>
    has(INVALID_MEMBERSHIP, textIn(d, 'reason') ?? '') ?? `Die Mitgliedschaft lässt sich so nicht beenden (${textIn(d, 'reason') ?? ''}).`,
  PLAN_OUTSIDE_MEMBERSHIP: (d) => {
    const from = textIn(d, 'validFrom');
    const until = textIn(d, 'validUntil');
    return `Der Plan liegt außerhalb der Mitgliedschaft (${from === undefined ? 'unbekannt' : dayText(from)} bis ${until === undefined ? 'offen' : dayText(until)}).`;
  },
  STATEMENT_OUTSIDE_MEMBERSHIP: (d) => outside('Der Zeitraum', d),
  ASSESSMENT_OUTSIDE_MEMBERSHIP: (d) => outside('Der Beschluss', d),
  INVALID_SUPERSEDES: (d) =>
    has(SUPERSEDES_REASONS, textIn(d, 'reason') ?? '') ?? `Die zu ersetzende Jahresabrechnung passt nicht (${textIn(d, 'reason') ?? ''}).`,
};

/**
 * A refusal of a WEG command beyond the general text of error-text.ts: what it means, with what the answer names. `what`
 * names the outcome („Keine WEG angelegt“, „Nicht beendet“, …). Undefined when there is nothing to add.
 */
export function wegRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  if (error.status === 422) {
    const text = has(UNPROCESSABLE, error.code);
    return text === undefined ? `${what}: der Server hat die Angaben abgelehnt (${error.code}).` : `${what}. ${text(d)}`;
  }
  if (error.status === 400) {
    if (error.fields.some((f) => f.code === 'NOT_AMENDABLE')) return `${what}. ${NOT_AMENDABLE_TEXT}`;
    if (error.fields.some((f) => f.field === 'effectiveFrom' && f.code === 'OUT_OF_RANGE')) return `${what}. „Gilt ab“ liegt nicht im Wirtschaftsjahr.`;
    if (error.fields.some((f) => (f.field === 'periodFrom' || f.field === 'periodUntil') && f.code === 'OUT_OF_RANGE')) {
      return `${what}. Der Zeitraum liegt nicht im Wirtschaftsjahr.`;
    }
    if (error.fields.some((f) => f.field === 'instalments')) return `${what}. Die Raten passen nicht; sie sind markiert.`;
    return `${what}: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.`;
  }
  if (error.status === 404) {
    if (d !== undefined && Object.hasOwn(d, 'partyId')) return `${what}. Der gewählte Verwalter ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'propertyReferenceId')) return `${what}. Die gewählte Wohnung ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'economicPlanId')) return `${what}. Der Wirtschaftsplan ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'statementId')) return `${what}. Die Jahresabrechnung ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'assessmentId')) return `${what}. Die Sonderumlage ist in diesem Bestand nicht (mehr) vorhanden.`;
    if (d !== undefined && Object.hasOwn(d, 'membershipId')) return `${what}. Die Mitgliedschaft ist in diesem Bestand nicht (mehr) vorhanden.`;
    return `${what}. Die WEG ist in diesem Bestand nicht (mehr) vorhanden.`;
  }
  if (error.status === 409) {
    const reason = textIn(d, 'reason') ?? '';
    const text = has(CONFLICT_REASONS, reason);
    if (text !== undefined) return `${what}. ${text(d)}`;
    // An Idempotency-Key sent again with another body (a create) is a `409` without a reason (api-design.md §15).
    if (reason === '') return `${what}: derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Liste prüfen und bei Bedarf neu erfassen.`;
    return `${what}: Der Vorgang wurde abgelehnt (${reason}). Bitte die Seite neu laden.`;
  }
  if (error.status === 403) return `${what}.`;
  return undefined;
}

/** The `409` reason of a refusal, `''` for anything else. */
export const conflictReason = (error: unknown): string =>
  error instanceof ApiError && error.status === 409 && typeof error.details?.['reason'] === 'string' ? error.details['reason'] : '';
