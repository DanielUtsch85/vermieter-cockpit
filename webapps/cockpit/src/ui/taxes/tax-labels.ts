import type { TaxYearDto } from '../../api/tax-years';
import { USE_FLAG_TEXTS } from './use-labels';

/**
 * The words of „Steuern“, code PR 1 (taxation.md amendment of 2026-12-25, VC-X-131 rules 3–6 and 10): a code the cockpit
 * knows is translated, any other is shown as sent. No text advises, uses the word rule 10 rules out, or calls a year „endgültig“,
 * „geprüft“ or „bestätigt“ (rule 4); questions on the case go to the adviser (rule 10).
 */

/** The places of §58C's line table (`taxCategory`), as the table names them. */
const TAX_CATEGORY_TEXTS: Readonly<Record<string, string>> = {
  RENT: 'Mieteinnahmen',
  OPERATING_COST_ADVANCES: 'Umlagen (Vorauszahlungen)',
  OPERATING_COST_SETTLEMENT: 'Umlagen (Abrechnung)',
  OTHER_INCOME: 'Sonstige Einnahmen',
  RETAINED_DEPOSIT_RENT: 'Einbehaltene Kaution (Mietausfall)',
  RETAINED_DEPOSIT_DAMAGES: 'Einbehaltene Kaution (Schadensersatz)',
  REFUNDS_OF_EARLIER_YEARS: 'Erstattungen früherer Jahre',
  LOAN_INTEREST: 'Schuldzinsen',
  FINANCING_COSTS: 'Finanzierungskosten',
  WEG_HAUSGELD: 'Hausgeld ohne Rücklage',
  WEG_SPENDING: 'WEG-Entnahmen und -Verwendungen',
  MAINTENANCE: 'Erhaltungsaufwand',
  ADMINISTRATION: 'Verwaltungskosten',
  INSURANCE: 'Versicherungen',
  PROPERTY_TAX: 'Grundsteuer',
  BANK_FEES: 'Kontoführung',
  TAX_ADVICE: 'Steuerberatung',
  TRAVEL: 'Fahrtkosten',
  OTHER_EXPENSE: 'Sonstige Werbungskosten',
  NOT_RELEVANT: 'Nicht steuerlich',
  UNCLASSIFIED: 'Nicht eingeordnet',
};

/** Rule 7: the lines „Neu einordnen“ offers, in the order of §58C's table (the backend checks the fit). */
export const TAX_CATEGORY_CODES: readonly string[] = Object.keys(TAX_CATEGORY_TEXTS);

export const taxCategoryText = (code: string | null): string => (code === null ? 'Keine Kategorie' : (TAX_CATEGORY_TEXTS[code] ?? code));

const TREATMENT_TEXTS: Readonly<Record<string, string>> = {
  INCOME: 'Einnahme',
  DEDUCTIBLE: 'Sofort abziehbar',
  CAPITALIZED: 'Aktiviert',
  DISTRIBUTED_82B: 'Verteilt nach § 82b EStDV',
  NOT_RELEVANT: 'Nicht steuerlich',
};

/** Rule 7: the treatments „Neu einordnen“ offers besides „Nicht eingeordnet“ (`null`). */
export const TREATMENT_CODES: readonly string[] = Object.keys(TREATMENT_TEXTS);

export const treatmentText = (code: string | null): string => (code === null ? 'Nicht eingeordnet' : (TREATMENT_TEXTS[code] ?? code));

/**
 * VC-X-138 Teil 2 (api/taxation.md §58B Amendment of 2026-12-27; ui-guide §6.11, Go des Projektinhabers, 2026-12-28,
 * #664 Frage 9): the states of `anschaffungsnaheTreatment` and the reasons of „Zählt nicht“ as §6.11 words them.
 */
const ANSCHAFFUNGSNAHE_TREATMENT_TEXTS: Readonly<Record<string, string>> = { COUNTS: 'Zählt', EXCLUDED: 'Zählt nicht', OPEN: 'Offen' };
export const ANSCHAFFUNGSNAHE_TREATMENT_CODES: readonly string[] = Object.keys(ANSCHAFFUNGSNAHE_TREATMENT_TEXTS);
export const anschaffungsnaheTreatmentText = (code: string): string => ANSCHAFFUNGSNAHE_TREATMENT_TEXTS[code] ?? code;

const EXCLUSION_REASON_TEXTS: Readonly<Record<string, string>> = {
  EXTENSION: 'Erweiterung (neue Fläche oder Substanz)',
  ANNUAL_MAINTENANCE: 'Jährlich übliche Erhaltungsarbeit',
  LATER_DAMAGE: 'Später entstandener Schaden, beim Erwerb nicht angelegt',
  NOT_BUILDING_WORK: 'Keine Bauleistung am Gebäude',
};
export const exclusionReasonText = (code: string): string => EXCLUSION_REASON_TEXTS[code] ?? code;

/** Rule 4: the four counts of `reviewStates` and an item's `reviewState`. */
export const REVIEW_STATE_TEXTS: Readonly<Record<string, string>> = {
  SUGGESTED: 'Vorschlag',
  USER_CONFIRMED: 'Bestätigt',
  ADVISOR_CONFIRMED: 'Vom Steuerberater bestätigt (laut Eingabe)',
  NEEDS_REVIEW: 'Zu prüfen',
};

export const reviewStateText = (code: string): string => REVIEW_STATE_TEXTS[code] ?? code;

/** Rule 6: „Standardregel“ and „Eingeordnet“. */
export const originText = (code: string): string => (code === 'DEFAULT' ? 'Standardregel' : code === 'CLASSIFICATION' ? 'Eingeordnet' : code);

const DATE_SOURCE_TEXTS: Readonly<Record<string, string>> = {
  BOOKING: 'Buchungstag',
  CLOSING: 'Abschluss der Kaution',
  WITHDRAWAL: 'Tag der Entnahme',
  PERIOD_END: 'Ende des Abrechnungszeitraums',
  STATEMENT_PERIOD_END: 'Ende des Abrechnungszeitraums',
  USE: 'Tag der Verwendung',
};

export const dateSourceText = (code: string): string => DATE_SOURCE_TEXTS[code] ?? code;

const SOURCE_TYPE_TEXTS: Readonly<Record<string, string>> = {
  TRANSACTION_SPLIT: 'Buchung',
  DEPOSIT_CLOSING: 'Abschluss einer Kaution',
  WEG_RESERVE_WITHDRAWAL: 'Entnahme aus der Erhaltungsrücklage',
  WEG_ASSESSMENT_USE: 'Verwendung einer Sonderumlage',
  WEG_STATEMENT_COST_LINE: 'Position einer WEG-Jahresabrechnung',
};

export const sourceTypeText = (code: string): string => SOURCE_TYPE_TEXTS[code] ?? code;

/**
 * The kinds of a change (`kind` of `ATTRIBUTION_INPUT_CHANGED`, §58E Part 1, §58H, §58I, §58ZA; of `PROPERTY_PART_CHANGED`,
 * §58G, §58I, §58P; the two ownership flags of §58N and §58Q; and VC-X-157's partial sale) in German words (VC-X-131 code PR 3; the owner's note
 * of 2026-12-26: „die Arten der Änderungen (`kind`) bekommen deutsche Wörter statt des Codes“). Shown with the code; a
 * kind without words here shows its code alone. „Zur Kenntnis nehmen“ still sends the code as the entry gives it.
 */
const CHANGE_KIND_TEXTS: Readonly<Record<string, string>> = {
  RENT_DUE_DAYS_AMENDED: 'Fälligkeit der Miete geändert',
  RENT_DUE_DAYS_CREATED: 'Fälligkeit der Miete erfasst',
  RECONCILIATION_CONFIRMED: 'Mietzuordnung bestätigt',
  RECONCILIATION_RELEASED: 'Mietzuordnung aufgehoben',
  LOAN_TERMS_ADDED: 'Konditionen des Darlehens erfasst',
  LOAN_TERMS_VOIDED: 'Konditionen des Darlehens ungültig gesetzt',
  LOAN_CLOSED: 'Darlehen abgeschlossen',
  DEPOSIT_REOPENED: 'Kaution wiedereröffnet',
  DEPOSIT_CLOSED: 'Kaution abgeschlossen',
  LOAN_ALLOCATION_SET_ADDED: 'Aufteilung des Darlehens erfasst',
  LOAN_ALLOCATION_SET_VOIDED: 'Aufteilung des Darlehens ungültig gesetzt',
  DEPOSIT_RECONCILIATION_CONFIRMED: 'Zuordnung der Kaution bestätigt',
  DEPOSIT_RECONCILIATION_RELEASED: 'Zuordnung der Kaution aufgehoben',
  TRANSACTION_CORRECTED: 'Buchung korrigiert',
  TRANSACTION_REVERSED: 'Buchung storniert',
  LOAN_TERMS_PART_ADDED: 'Konditionen des Darlehens erfasst (Anteil des Objekts)',
  LOAN_TERMS_PART_VOIDED: 'Konditionen des Darlehens ungültig gesetzt (Anteil des Objekts)',
  LOAN_CLOSED_PART: 'Darlehen abgeschlossen (Anteil des Objekts)',
  OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER: 'Eigentum beginnt vor dem Übergang des wirtschaftlichen Eigentums',
  OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER: 'Eigentum des Verkäufers bis zum Übergang des wirtschaftlichen Eigentums verlängert',
  DISTRIBUTION_82B_PARTIAL_SALE: 'Anteil während einer Verteilung nach § 82b EStDV teilweise verkauft',
  // §58ZA (VC-X-134 code PR 2; ui-guide §6.13 T40, T41): an entry of ATTRIBUTION_INPUT_CHANGED that moves no item.
  USE_STATEMENT_CREATED: 'Angabe zur Nutzung erfasst',
  USE_STATEMENT_VOIDED: 'Angabe zur Nutzung ungültig gesetzt',
};

export const CHANGE_KIND_CODES: readonly string[] = Object.keys(CHANGE_KIND_TEXTS);

export const changeKindText = (code: string): string | undefined => CHANGE_KIND_TEXTS[code];

/** The status of a 15 % check (rule 9, code PR 3); a status the cockpit does not know shows its code. */
const CHECK_STATUS_TEXTS: Readonly<Record<string, string>> = {
  ABOVE_THRESHOLD: 'Über 15 %',
  NOT_ABOVE_THRESHOLD: 'Nicht über 15 %',
  NOT_COMPUTABLE: 'Nicht berechenbar',
};

export const checkStatusText = (code: string): string | undefined => CHECK_STATUS_TEXTS[code];

/**
 * Flag codes with a German text of the amendment's own words (rules 3 and 6, edge cases). Every other code shows itself
 * with „Hinweis von DE“, never an invented explanation (rule 6); the §6.11 texts are in Hinweise.tsx (code PR 3).
 */
const FLAG_TEXTS: Readonly<Record<string, string>> = {
  UNCLASSIFIED: 'Nicht eingeordnet',
  NEEDS_REVIEW: 'Zu prüfen',
  UNATTRIBUTED_ITEMS: 'Nicht zugeordnet',
  OWNERSHIP_INCOMPLETE: 'Nicht zugeordneter Anteil',
  // VC-X-146 (ui-guide §6.13; Go des Projektinhabers, 2026-12-27, Abend, Frage 4 zu #648).
  LOAN_BORROWER_NOT_OWNER: 'Darlehensnehmer ohne Eigentum am Objekt',
  // §58ZA (VC-X-134 code PR 2; ui-guide §6.13 T20, T22, T24, T26): the labels of the use flags, the two open ones also
  // under „Vorläufig“.
  ...USE_FLAG_TEXTS,
};

export const flagText = (code: string): string | undefined => FLAG_TEXTS[code];

/** A flag's sentence under its label (ui-guide §6.13: what DE found, what the user can do), where the guide gives one. */
const FLAG_SENTENCES: Readonly<Record<string, string>> = {
  LOAN_BORROWER_NOT_OWNER:
    'Ein Darlehensnehmer dieses Darlehens ist am maßgeblichen Tag nicht Eigentümer des Objekts; DE rechnet ihm keine Zinsen zu. Prüfen Sie die Darlehensnehmer des Darlehens und die Eigentumsanteile; wer die Zinsen tatsächlich trägt, klären Sie mit Ihrer Kanzlei.',
};

export const flagSentence = (code: string): string | undefined => FLAG_SENTENCES[code];

/** A key of a flag's `details` in words where the amendment names it (edge case `LOAN_INTEREST_NOT_ATTRIBUTED`). */
export function detailKeyText(code: string, key: string): string {
  if (code === 'LOAN_INTEREST_NOT_ATTRIBUTED' && key === 'interestTotal') return 'gebuchte Zinsen der Darlehen';
  return key;
}

/** `result.basis` values the cockpit knows; only `BEFORE_DEPRECIATION` shows an amount (rule 5). */
export const BEFORE_DEPRECIATION = 'BEFORE_DEPRECIATION';
export const BEFORE_AFA_TEXT = 'Ergebnis vor AfA. Die AfA zeigt das Cockpit noch nicht.';
export const WITH_AFA_TEXT =
  'Ergebnis und Summe der Werbungskosten enthalten eine vorläufige AfA, die das Cockpit noch nicht zeigt; beide erscheinen erst mit der AfA-Oberfläche.';
const KNOWN_BASES = new Set(['BEFORE_DEPRECIATION', 'AFTER_DEPRECIATION', 'PARTIAL_DEPRECIATION']);
/** A basis the cockpit does not know is treated like `AFTER_`/`PARTIAL_DEPRECIATION` and shows its code (rule 5). */
export const unknownBasis = (basis: string): boolean => !KNOWN_BASES.has(basis);

/** The two AfA lines of the Werbungskosten (VC-8-05): never shown (rule 5). */
export const AFA_LINES = new Set(['AFA_BUILDING', 'AFA_SEPARATE_ASSETS']);

/**
 * The AfA's year flags (VC-8-05: the status's, §60's recording flags and the schedule's own). Only these are left out of
 * „Hinweise zum Jahr“ (rule 5), never a code of an item or a gap.
 */
export const AFA_YEAR_FLAGS: ReadonlySet<string> = new Set([
  'DEPRECIATION_NOT_AVAILABLE',
  'DEPRECIATION_INCOMPLETE',
  'DEPRECIATION_SCHEDULE_NOT_RECORDED',
  'DEPRECIATION_CHANGED_SINCE_RECORDED',
  'RECORDED_VERSION_NOT_REPRODUCIBLE',
  'GWG_THRESHOLD_MAY_APPLY',
]);

type Flagged = { readonly flags: readonly { readonly code: string }[] };

/** The codes the cash side of the answer carries: its items' flags (outside the AfA lines) and the other year flags. */
function cashCodesOf(view: TaxYearDto): ReadonlySet<string> {
  const codes = new Set<string>();
  const add = (items: readonly Flagged[]) => {
    for (const item of items) for (const flag of item.flags) codes.add(flag.code);
  };
  for (const line of [...view.einnahmen.lines, ...view.werbungskosten.lines]) if (!AFA_LINES.has(line.line)) add(line.items);
  for (const items of [view.notAttributed.items, view.unclassified.items, view.capitalized.items, view.notInView.items]) add(items);
  for (const flag of view.flags) if (!AFA_YEAR_FLAGS.has(flag.code)) codes.add(flag.code);
  return codes;
}

/**
 * The codes counted under one entry „AfA: offene Punkte ({n})“ (rule 5): the AfA year flags and the codes the answer's
 * AfA parts carry (the AfA items' flags, the gaps' codes), less every code the cash side carries too. A shared code
 * stays among „Offene Punkte“ with its whole count, so no point of the cash side disappears.
 */
export function afaCodesOf(view: TaxYearDto): ReadonlySet<string> {
  const codes = new Set<string>(AFA_YEAR_FLAGS);
  for (const line of view.werbungskosten.lines) {
    if (!AFA_LINES.has(line.line)) continue;
    for (const item of line.items) for (const flag of item.flags) codes.add(flag.code);
  }
  for (const gap of view.depreciation.gaps) codes.add(gap.code);
  for (const code of cashCodesOf(view)) codes.delete(code);
  return codes;
}
