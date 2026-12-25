import { ApiError } from '../api/errors';
import type { HausgeldProposalDto, SettlementProposalDto } from '../api/weg-proposals';
import type { WegEconomicPlanDto } from '../api/wegs';
import { formatBusinessDate } from '../format/dates';
import { formatMoney } from '../format/money';
import { compareCents, decimalToCents, decimalToInput } from '../transactions/split-amount';
import type { DraftRow } from '../transactions/split-draft';

/**
 * The Hausgeld and settlement proposals in the split editor (weg.md amendment of 2026-12-24, VC-X-127 rule 11, with the
 * owner's addition to question 4): their texts in German and the draft rows they become. Pure functions; every figure is
 * the backend's (ui-guide.md §12), the browser adds nothing up and nothing of a proposal goes into the URL.
 */

type Details = Readonly<Record<string, unknown>> | undefined;
type Flag = { readonly code: string; readonly details: Readonly<Record<string, unknown>> };

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);
const day = (value: unknown): string => (typeof value === 'string' ? (formatBusinessDate(value) ?? value) : 'unbekannt');
const money = (details: Details, key: string): string => {
  const value = details?.[key] as { amount?: unknown; currency?: unknown } | undefined;
  if (typeof value?.amount !== 'string' || typeof value.currency !== 'string') return 'unbekannt';
  return formatMoney({ amount: value.amount, currency: value.currency }) ?? `${value.amount} ${value.currency}`;
};

/** The cases of §49.6 in words (rule 11: „nur Hausgeld“, „nur Rücklage“, …). */
const CASES: Readonly<Record<string, string>> = {
  FULL: 'Hausgeld und Rücklage',
  HAUSGELD_ONLY: 'nur Hausgeld',
  RESERVE_ONLY: 'nur Rücklage',
  PROPORTIONAL: 'anteilig nach dem Plan',
  AMBIGUOUS: 'mehrdeutig',
};
export const caseText = (code: string): string => has(CASES, code) ?? `Fall ${code}`;

/** `AMBIGUOUS` (rule 11): nothing is filled; the cases of `AMBIGUOUS_AMOUNT` named in words, no choice among them. */
export function ambiguousText(proposal: HausgeldProposalDto): string {
  const flag = proposal.flags.find((f) => f.code === 'AMBIGUOUS_AMOUNT');
  const cases = flag !== undefined && Array.isArray(flag.details['cases']) ? (flag.details['cases'] as unknown[]) : [];
  const words = cases.filter((c): c is string => typeof c === 'string').map(caseText);
  return `Der Betrag passt zu mehreren Fällen (${words.join(', ')}). Bitte von Hand aufteilen.`;
}

const yearOf = (value: unknown) => (typeof value === 'number' || typeof value === 'string' ? String(value) : 'unbekannt');

const HAUSGELD_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  AMOUNT_DIFFERS_FROM_PLAN: (d) => `Der Betrag weicht um ${money(d, 'difference')} vom Plan ab; vorgeschlagen ist die Aufteilung im Verhältnis des Plans.`,
  PLAN_OF_EARLIER_YEAR: (d) =>
    `Für das Wirtschaftsjahr der Buchung gibt es noch keinen Plan; vorgeschlagen ist nach dem Plan des Wirtschaftsjahrs ${yearOf(d?.['financialYear'])}.`,
  ALREADY_SPLIT: () => 'Die Buchung ist schon aufgeteilt; der Vorschlag ersetzt die Aufteilung im Entwurf.',
};

const SETTLEMENT_FLAGS: Readonly<Record<string, (d: Details) => string>> = {
  AMOUNT_DIFFERS_FROM_PEAK: (d) => `Der Betrag weicht um ${money(d, 'difference')} von der Abrechnungsspitze ab.`,
  MIXED_DIFFERENCES: () => 'Die beiden Hausgeld-Klassen weichen in verschiedene Richtungen ab; bitte die Aufteilung prüfen.',
  NO_MATCHING_DIFFERENCE: () => 'Keine Hausgeld-Klasse weicht in Richtung der Zahlung ab; vorgeschlagen ist alles als nicht umlagefähig.',
  ALREADY_SPLIT: () => 'Die Buchung ist schon aufgeteilt; der Vorschlag ersetzt die Aufteilung im Entwurf.',
  ALREADY_SETTLED: (d) => {
    const n = Array.isArray(d?.['transactionIds']) ? d['transactionIds'].length : 0;
    return `Diese Abrechnung ist schon mit ${n} ${n === 1 ? 'Buchung' : 'Buchungen'} ausgeglichen.`;
  },
};

/** A flag's text; one the cockpit does not know is named, never dropped. `AMBIGUOUS_AMOUNT` is the text of `ambiguousText`. */
export const hausgeldFlagText = (flag: Flag): string => has(HAUSGELD_FLAGS, flag.code)?.(flag.details) ?? `Hinweis ${flag.code}`;
export const settlementFlagText = (flag: Flag): string => has(SETTLEMENT_FLAGS, flag.code)?.(flag.details) ?? `Hinweis ${flag.code}`;

/** The origin of the Hausgeld proposal (question 4): „aus dem Wirtschaftsplan vom {Beschluss vom}“. */
export function hausgeldOrigin(plan: WegEconomicPlanDto | undefined): string {
  if (plan === undefined) return 'aus dem Wirtschaftsplan der Mitgliedschaft';
  if (plan.resolutionDate !== null) return `aus dem Wirtschaftsplan vom ${day(plan.resolutionDate)}`;
  return `aus dem Wirtschaftsplan ${plan.financialYear} (gültig ab ${day(plan.effectiveFrom)}, ohne Beschlussdatum)`;
}

/** The origin of the settlement proposal (question 4): „aus der Jahresabrechnung {Jahr} ({WEG})“, the statement's choice text. */
export const settlementOrigin = (financialYear: number, wegName: string): string => `aus der Jahresabrechnung ${financialYear} (${wegName})`;

const DIRECTION: Readonly<Record<string, string>> = { INFLOW: 'Einnahme', OUTFLOW: 'Ausgabe' };
const directionWord = (code: unknown): string => (typeof code === 'string' ? (has(DIRECTION, code) ?? `Richtung ${code}`) : 'unbekannt');

/** What a refusal of `GET …/hausgeld-proposal` links to below its text (rule 11). */
export type HausgeldLink = { readonly to: 'weg' } | { readonly to: 'plans'; readonly membershipId: string };

/**
 * A refusal of `GET …/hausgeld-proposal` (§49.6) as rule 11 words it, with the booking's status in words; undefined for
 * one without a text of its own (the general text of error-text.ts stays). It never changes the draft (mutation 12).
 */
export function hausgeldRefusal(error: unknown, statusText: (code: string) => string): { readonly text: string; readonly link?: HausgeldLink } | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  if (error.status === 409 && d?.['reason'] === 'NOT_PROPOSABLE') {
    const status = typeof d['status'] === 'string' ? statusText(d['status']) : 'unbekannt';
    return {
      text: `Nur eine unbestätigte Ausgabe bekommt einen Hausgeld-Vorschlag. Diese Buchung ist eine ${directionWord(d['direction'])} mit Status „${status}“.`,
    };
  }
  if (error.code === 'NO_WEG_MEMBERSHIP' && d?.['reason'] === 'NO_UNIT') return { text: 'Zuerst die Wohnung angeben.' };
  if (error.code === 'NO_WEG_MEMBERSHIP') return { text: `Die Wohnung gehört am ${day(d?.['bookingDate'])} zu keiner WEG.`, link: { to: 'weg' } };
  if (error.code === 'NO_ECONOMIC_PLAN') {
    const membershipId = typeof d?.['membershipId'] === 'string' ? d['membershipId'] : '';
    return { text: `Am ${day(d?.['bookingDate'])} gilt kein Wirtschaftsplan dieser Mitgliedschaft.`, link: { to: 'plans', membershipId } };
  }
  if (error.status === 404) return { text: 'Die Buchung oder die Wohnung wurde in diesem Bestand nicht gefunden.' };
  return undefined;
}

/** A refusal of `GET …/settlement-proposal` (§51) as rule 11 words it; undefined for one without a text of its own. */
export function settlementRefusal(error: unknown, statusText: (code: string) => string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  const reason = d?.['reason'];
  if (error.status === 409 && reason === 'NOT_PROPOSABLE') {
    const status = typeof d?.['status'] === 'string' ? statusText(d['status']) : 'unbekannt';
    return `Nur eine unbestätigte Buchung bekommt einen Abrechnungsausgleich. Diese Buchung hat den Status „${status}“.`;
  }
  if (reason === 'STATEMENT_NOT_CURRENT') return 'Nur eine bestätigte, nicht ersetzte Abrechnung lässt sich ausgleichen.';
  if (reason === 'NOTHING_TO_SETTLE') return 'Diese Abrechnung hat keine Abrechnungsspitze.';
  if (error.code === 'SETTLEMENT_DIRECTION_MISMATCH') {
    const expected = d?.['expected'] === 'OUTFLOW' ? 'eine Ausgabe (Nachzahlung)' : d?.['expected'] === 'INFLOW' ? 'eine Einnahme (Guthaben)' : 'unbekannt';
    return `Eine Nachzahlung ist eine Ausgabe, ein Guthaben eine Einnahme. Für diese Abrechnung erwartet: ${expected}.`;
  }
  if (error.status === 404) return 'Die Buchung oder die Jahresabrechnung wurde in diesem Bestand nicht gefunden.';
  return undefined;
}

/** Whether a proposal is for the Transaction's amount (else its splits would not cover it, and it is not taken over). */
function coversAmount(amount: { readonly amount: string; readonly currency: string }, transaction: { readonly amount: string; readonly currency: string }) {
  const proposed = decimalToCents(amount.amount);
  const total = decimalToCents(transaction.amount);
  return proposed !== undefined && total !== undefined && compareCents(proposed, total) === 0 && amount.currency === transaction.currency;
}

/**
 * The draft rows of a Hausgeld proposal: each split with its category and the Wohnung. Undefined for `AMBIGUOUS` (no
 * splits; rule 11: nothing is filled, mutation 11), for no splits and for another amount than the Transaction's.
 */
export function draftFromHausgeld(
  proposal: HausgeldProposalDto,
  transaction: { readonly amount: string; readonly currency: string },
  newKey: () => string,
): DraftRow[] | undefined {
  if (proposal.case === 'AMBIGUOUS' || proposal.splits.length === 0 || !coversAmount(proposal.amount, transaction)) return undefined;
  return proposal.splits.map((split) => ({
    key: newKey(),
    amount: decimalToInput(split.amount.amount) ?? split.amount.amount,
    financialCategoryCode: split.financialCategoryCode,
    reference: { kind: 'property', propertyReferenceId: split.propertyReferenceId },
    kept: undefined,
    description: '',
  }));
}

/** The draft rows of a settlement proposal: each split with the statement and its Wohnung. Undefined as `draftFromHausgeld`. */
export function draftFromSettlement(
  proposal: SettlementProposalDto,
  transaction: { readonly amount: string; readonly currency: string },
  newKey: () => string,
): DraftRow[] | undefined {
  if (proposal.splits.length === 0 || !coversAmount(proposal.amount, transaction)) return undefined;
  return proposal.splits.map((split) => ({
    key: newKey(),
    amount: decimalToInput(split.amount.amount) ?? split.amount.amount,
    financialCategoryCode: split.financialCategoryCode,
    reference: { kind: 'wegAnnualStatement', wegAnnualStatementId: split.wegAnnualStatementId, propertyReferenceId: split.propertyReferenceId },
    kept: undefined,
    description: '',
  }));
}

/** The split write's WEG refusals (§49.3, §51, §51A; rule 11): their texts, undefined for any other. */
const STATEMENT_SPLIT: Readonly<Record<string, string>> = {
  CATEGORY: 'Eine Jahresabrechnung passt nur zu den Hausgeld-Kategorien (umlagefähig, nicht umlagefähig, Rücklage).',
  UNIT: 'Die Jahresabrechnung gehört zu einer anderen Wohnung als der Teilbetrag.',
};
const ASSESSMENT_SPLIT: Readonly<Record<string, string>> = {
  CATEGORY: 'Eine Sonderumlage passt nur zur Kategorie Sonderumlage.',
  UNIT: 'Die Sonderumlage gehört zu einer anderen Wohnung als der Teilbetrag.',
};

export function wegSplitRefusalText(error: unknown): { readonly text: string; readonly linkWeg: boolean } | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  const position = d?.['position'];
  const where = typeof position === 'number' ? `Teilbetrag ${position}: ` : '';
  const reason = typeof d?.['reason'] === 'string' ? d['reason'] : '';
  if (error.code === 'NO_WEG_MEMBERSHIP') {
    if (reason === 'NO_UNIT') return { text: `${where}Ein Teilbetrag in einer WEG-Kategorie braucht die Wohnung.`, linkWeg: false };
    return { text: `${where}Die Wohnung gehört am ${day(d?.['bookingDate'])} zu keiner WEG.`, linkWeg: true };
  }
  if (error.code === 'INVALID_WEG_STATEMENT_SPLIT') return { text: `${where}${has(STATEMENT_SPLIT, reason) ?? `Grund ${reason}.`}`, linkWeg: false };
  if (error.code === 'INVALID_WEG_ASSESSMENT_SPLIT') return { text: `${where}${has(ASSESSMENT_SPLIT, reason) ?? `Grund ${reason}.`}`, linkWeg: false };
  if (reason === 'STATEMENT_NOT_CURRENT') {
    return { text: 'Die Jahresabrechnung eines Teilbetrags ist nicht (mehr) die bestätigte; ausgeglichen wird nur die geltende Abrechnung.', linkWeg: false };
  }
  if (reason === 'ASSESSMENT_NOT_ACTIVE') return { text: 'Die Sonderumlage eines Teilbetrags ist ungültig gesetzt.', linkWeg: false };
  if (error.status === 404 && typeof d?.['wegAnnualStatementId'] === 'string') {
    return { text: 'Die Jahresabrechnung eines Teilbetrags wurde in diesem Bestand nicht gefunden.', linkWeg: false };
  }
  if (error.status === 404 && typeof d?.['wegSpecialAssessmentId'] === 'string') {
    return { text: 'Die Sonderumlage eines Teilbetrags wurde in diesem Bestand nicht gefunden.', linkWeg: false };
  }
  if (error.status === 400 && error.fields.some((f) => f.code === 'NOT_ALLOWED_WITH_WEG_STATEMENT')) {
    return { text: 'Ein Teilbetrag mit Jahresabrechnung hat kein Darlehen und keine Kaution.', linkWeg: false };
  }
  if (error.status === 400 && error.fields.some((f) => f.code === 'NOT_ALLOWED_WITH_WEG_ASSESSMENT')) {
    return { text: 'Ein Teilbetrag mit Sonderumlage hat kein Darlehen, keine Kaution und keine Jahresabrechnung.', linkWeg: false };
  }
  return undefined;
}
