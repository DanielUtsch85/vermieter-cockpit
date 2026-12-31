/**
 * The words of „Nutzung im Jahr“ (taxation.md §58ZA, VC-X-134 code PR 2; ui-guide.md §6.13, the texts T1–T84 of the
 * owner's go of 2026-12-31 word for word, and T23a of question 11). A code the cockpit does not know is shown as sent.
 * Values in braces come from the answer; nothing here computes a tax value (§5.2): the dates and amounts are formatted
 * by the caller, `ratioPercent` only gets its decimal comma, a period's number is its position plus one.
 */

export const USE_SECTION_TITLE = 'Nutzung im Jahr';

/** T1. */
export const USE_INTRO =
  'Hier geben Sie an, wie das Objekt in diesem Jahr genutzt wurde. Die Angabe gilt für das ganze Objekt und alle Eigentümer; DE leitet sie nicht aus Mieten, Verträgen oder MRE ab.';
/** T2. */
export const noStatementText = (year: number) => `Für ${year} gibt es noch keine Angabe zur Nutzung.`;

/** T3. */
const USE_TEXTS: Readonly<Record<string, string>> = {
  FULL_RENT: 'voll vermietet',
  REDUCED_RENT: 'verbilligt vermietet',
  OWN_USE_OR_FREE: 'selbstgenutzt / unentgeltlich überlassen',
  VACANT: 'leer stehend',
};
export const USE_CODES: readonly string[] = Object.keys(USE_TEXTS);
export const useText = (code: string): string => USE_TEXTS[code] ?? code;

/** T4. */
const BASIS_TEXTS: Readonly<Record<string, string>> = {
  MIETSPIEGEL: 'Mietspiegel',
  MIETDATENBANK: 'Mietdatenbank',
  GUTACHTEN: 'Gutachten',
  VERGLEICHSWOHNUNGEN: 'Vergleichswohnungen',
};
export const BASIS_CODES: readonly string[] = Object.keys(BASIS_TEXTS);
export const basisText = (code: string): string => BASIS_TEXTS[code] ?? code;

/** T5, shown as „Bereich: …“. */
const BAND_TEXTS: Readonly<Record<string, string>> = { BELOW_HALF: 'unter 50 %', FORECAST_DECIDES: '50 % bis unter 66 %', FROM_66: 'ab 66 %' };
export const bandText = (code: string): string => `Bereich: ${BAND_TEXTS[code] ?? code}`;
export const FORECAST_DECIDES = 'FORECAST_DECIDES';

/** T6, shown as „Stufe laut Regel von DE: …“. */
const TIER_TEXTS: Readonly<Record<string, string>> = { FULL: 'voll', PARTIAL: 'anteilig' };
export const tierText = (code: string): string => `Stufe laut Regel von DE: ${TIER_TEXTS[code] ?? code}`;

/** T7. */
export const NO_TIER_TEXT = 'keine Stufe: für dieses Jahr hat DE keine Regel zur verbilligten Vermietung';

/** T8 and the forecast's choices of T53. */
export const FORECAST_LABEL = 'Totalüberschussprognose (Ihre Angabe)';
const FORECAST_TEXTS: Readonly<Record<string, string>> = { POSITIVE: 'positiv', NEGATIVE: 'negativ' };
export const FORECAST_CODES: readonly string[] = Object.keys(FORECAST_TEXTS);
export const NO_FORECAST = 'keine Angabe';
export const forecastWord = (code: string | null): string => (code === null ? NO_FORECAST : (FORECAST_TEXTS[code] ?? code));
export const forecastText = (code: string | null): string => `${FORECAST_LABEL}: ${forecastWord(code)}`;

/** T9. */
export const notAppliedText = (share: string) => `Anteil laut Regel von DE: ${share} – nicht angewendet`;
/** T10. */
export const NOT_APPLIED_HINT =
  'DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat. Bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig.';
/** T11. */
export const NO_RULE_TEXT = 'Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; klären Sie die Behandlung mit Ihrer Kanzlei.';
/** T12 („zu prüfen“ is the label of the run, never in error colour). */
export const TO_CHECK = 'zu prüfen';
export const uncoveredText = (from: string, until: string, days: number) => `Ohne Angabe: ${from} bis ${until} (${days} Tage) – ${TO_CHECK}`;
/** T13. */
export const UNCOVERED_HINT =
  'Für diese Tage stehen die Werbungskosten ungekürzt in der Sicht. Das Jahr bleibt vorläufig, bis Sie die Nutzung für jeden Tag mit Eigentum angeben.';

/** The four use flags the backend raises before the release (`USE_OWN_OR_FREE`, T27, comes with code PR 3). */
export const USE_STATUS_MISSING = 'USE_STATUS_MISSING';
export const USE_REDUCTION_NOT_APPLIED = 'USE_REDUCTION_NOT_APPLIED';
export const USE_REDUCED_RENT = 'USE_REDUCED_RENT';
export const USE_VACANT = 'USE_VACANT';
export const USE_FLAG_CODES: ReadonlySet<string> = new Set([USE_STATUS_MISSING, USE_REDUCTION_NOT_APPLIED, USE_REDUCED_RENT, USE_VACANT]);

/** T20, T22, T24, T26: the labels (the two open ones also under „Vorläufig“). */
export const USE_FLAG_TEXTS: Readonly<Record<string, string>> = {
  [USE_STATUS_MISSING]: 'Nutzung im Jahr: zu prüfen',
  [USE_REDUCTION_NOT_APPLIED]: 'Kürzung nach § 21 Abs. 2 EStG nicht angewendet',
  [USE_REDUCED_RENT]: 'Verbilligte Vermietung',
  [USE_VACANT]: 'Leerstand',
};

/** T21. {Zeiträume}: „{von} bis {bis}“ per entry, joined by „, “ (the caller formats the dates). */
export const missingText = (periods: string) =>
  `Für ${periods} fehlt die Angabe, wie das Objekt genutzt wurde; die Werbungskosten dieser Tage stehen ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Geben Sie unter „Nutzung im Jahr“ an, ob das Objekt voll vermietet, verbilligt vermietet, selbstgenutzt oder unentgeltlich überlassen war oder leer stand.`;
export const MISSING_WITHOUT_RUNS =
  'Für dieses Jahr gibt es keine Angabe zur Nutzung; das Jahr bleibt vorläufig. Geben Sie die Nutzung unter „Nutzung im Jahr“ an.';

/** T23, its variant for a year without a rule version whose listed periods are all `REDUCED_RENT`, and T23a (question 11). */
export const notAppliedFlagText = (periods: string) =>
  `Nach Ihrer Angabe zur Nutzung liegt der Anteil laut Regel von DE für ${periods} unter 1. DE kürzt die Werbungskosten, auch AfA und Schuldzinsen, nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat; bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.`;
export const NOT_APPLIED_NO_RULE_REDUCED_RENT =
  'Für dieses Jahr hat DE keine Regel zur verbilligten Vermietung; DE kürzt nichts, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.';
export const NOT_APPLIED_NO_RULE_T23A =
  'Für dieses Jahr hat DE keine Regel nach § 21 Abs. 2 EStG; DE kürzt die Werbungskosten nicht, auch nicht für die Zeiträume, in denen das Objekt nach Ihrer Angabe selbstgenutzt oder unentgeltlich überlassen war, und das Jahr bleibt vorläufig. Klären Sie die Behandlung mit Ihrer Kanzlei.';

/** T25 and its addition for a listed period with the band `FORECAST_DECIDES` and no forecast. */
export const reducedRentFlagText = (periods: string) =>
  `Für ${periods} ist das Objekt nach Ihrer Angabe verbilligt vermietet; Verhältnis und Stufe stehen unter „Nutzung im Jahr“. DE kürzt die Werbungskosten nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat.`;
export const FORECAST_DECIDES_ADDITION =
  'Im Bereich von 50 % bis unter 66 % gilt nach der Regel von DE die Stufe „voll“ nur mit Ihrer Angabe einer positiven Totalüberschussprognose mit Beleg, sonst „anteilig“; DE rechnet die Prognose nicht.';

/** T26. */
export const vacantFlagText = (periods: string) =>
  `Für ${periods} stand das Objekt nach Ihrer Angabe leer; DE zieht die Werbungskosten dieser Tage ab. Das setzt voraus, dass Sie das Objekt vermieten wollten; das prüft DE nicht. Fragen zum Einzelfall klären Sie mit Ihrer Kanzlei.`;

/** T30 ({Nutzungen}: per period „{T3} vom {von} bis {bis}“, joined by „; “) and T31. */
export const finalUseText = (uses: string) => `Nutzung im Jahr laut Ihrer Angabe: ${uses}. DE prüft diese Angabe nicht.`;
export const FINAL_WITHOUT_PERIODS = 'Für dieses Jahr gibt es keine Angabe zur Nutzung.';

/** T50. */
export const OWNER_LEVEL_TEXT = 'Die Nutzung gilt für das ganze Objekt. Angeben und ungültig setzen können Sie sie in der Sicht des Objekts.';

/** T51. */
export const L = {
  enter: 'Nutzung angeben',
  show: 'Angaben anzeigen',
  earlier: 'Frühere Angaben',
  period: (n: number) => `Zeitraum ${n}`,
  from: 'von',
  until: 'bis',
  use: 'Nutzung',
  add: 'Zeitraum hinzufügen',
  remove: 'Zeitraum entfernen',
  notes: 'Notiz (optional)',
  next: 'Weiter',
  cancel: 'Abbrechen',
  again: 'Neu angeben',
} as const;
export const voidedText = (date: string, reason: string) => `Ungültig seit ${date}: ${reason}`;

/** T52. */
export const NOT_CHANGEABLE = 'Nicht änderbar: Angabe ungültig setzen und neu angeben.';

/** T53. */
export const INPUT_LABELS = {
  agreedRent: 'Vereinbarte Warmmiete je Monat (Kaltmiete und Betriebskosten, die der Mieter zahlt)',
  agreedRentEvidence: 'Beleg zur vereinbarten Miete (eine Angabe je Zeile, z. B. der Mietvertrag)',
  localRent: 'Ortsübliche Warmmiete je Monat (Kaltmiete und umlagefähige Betriebskosten)',
  localRentBasis: 'Grundlage der ortsüblichen Miete',
  localRentEvidence: 'Beleg zur ortsüblichen Miete (eine Angabe je Zeile: Quelle, Stand, Vergleichswohnungen)',
  forecast: FORECAST_LABEL,
  forecastEvidence: 'Beleg zur Prognose (eine Angabe je Zeile, z. B. die Berechnung und wer sie erstellt hat)',
} as const;

/** T54. */
export const PROBLEMS = {
  use: (n: number) => `Zeitraum ${n}: bitte die Nutzung wählen.`,
  dates: (n: number) => `Zeitraum ${n}: bitte „von“ und „bis“ angeben.`,
  amount: (n: number) => `Zeitraum ${n}: Betrag im Format 1.234,56 angeben.`,
  basis: (n: number) => `Zeitraum ${n}: bitte die Grundlage der ortsüblichen Miete wählen.`,
  evidence: (n: number) => `Zeitraum ${n}: mindestens ein Beleg je Miete.`,
  forecastEvidence: (n: number) => `Zeitraum ${n}: zur Prognose gehört ein Beleg.`,
  evidenceSize: 'Beleg: höchstens 10 Angaben mit je höchstens 500 Zeichen.',
  periods: 'Höchstens 12 Zeiträume.',
} as const;

/** T55. */
export const WHOLE_OBJECT_HINT =
  'Die Angabe gilt für das ganze Objekt. Nutzt nur ein Eigentümer das Objekt oder nur einen Teil davon, kann DE das nicht abbilden: Geben Sie die Nutzung an, die für das Objekt gilt, und klären Sie den Fall mit Ihrer Kanzlei.';
/** T60. */
export const REDUCED_RENT_HINT =
  'DE rechnet aus den beiden Warmmieten das Verhältnis und die Stufe; die Totalüberschussprognose rechnet DE nicht. DE kürzt die Werbungskosten nicht, bevor die Kanzlei des Projekts diese Regel bestätigt und der Projektinhaber sie freigegeben hat; bis dahin stehen sie ungekürzt in der Sicht, und das Jahr bleibt vorläufig, solange der Anteil unter 1 liegt.';
/** T61–T63. */
export const confirmTitle = (year: number) => `Nutzung für ${year} angeben?`;
export const CONFIRM_TEXT =
  'Die Angabe ist danach fest. Stimmt sie nicht, setzen Sie sie ungültig und geben die Nutzung neu an; die ungültige Angabe bleibt sichtbar.';
export const CONFIRM_LABEL = 'Ja, Nutzung angeben';
export const SENDING_LABEL = 'Wird gespeichert …';

/** The lead of a refusal of „Nutzung angeben“ (T70, T78). */
export const NOT_ENTERED = 'Nutzung nicht angegeben';
/** T70. */
export const STATEMENT_EXISTS =
  'Für dieses Jahr gibt es inzwischen eine Angabe zur Nutzung. Die Sicht wurde neu geladen; Ihre Angaben sind erhalten. Wollen Sie die Angabe ersetzen, setzen Sie sie zuerst ungültig.';

/** T77. */
const FIELD_TEXTS: Readonly<Record<string, string>> = {
  agreedRent: 'vereinbarte Warmmiete',
  agreedRentEvidence: 'Beleg zur vereinbarten Miete',
  localRent: 'ortsübliche Warmmiete',
  localRentBasis: 'Grundlage der ortsüblichen Miete',
  localRentEvidence: 'Beleg zur ortsüblichen Miete',
  forecast: 'Totalüberschussprognose',
  forecastEvidence: 'Beleg zur Prognose',
};
export const fieldText = (field: string): string => FIELD_TEXTS[field] ?? field;
export const fieldsText = (fields: readonly string[]): string => fields.map(fieldText).join(', ');

/** T71–T76 by code: the period's number `n` (its `index` plus one) and the year or fields as the answer names them. */
export const UNPROCESSABLE_USE_TEXTS: Readonly<Record<string, (n: number, details: { readonly year: string; readonly fields: string }) => string>> = {
  PERIOD_OUTSIDE_YEAR: (n, d) => `Zeitraum ${n} liegt nicht ganz im Jahr ${d.year}.`,
  PERIOD_ORDER: (n) => `Zeitraum ${n}: „bis“ liegt vor „von“, oder der Zeitraum beginnt vor dem vorigen. Bitte die Zeiträume nach Datum ordnen.`,
  PERIODS_OVERLAP: (n) => `Zeitraum ${n} überschneidet sich mit dem vorigen.`,
  REDUCED_RENT_INPUT_MISSING: (n, d) => `Zeitraum ${n} (verbilligt vermietet): es fehlen ${d.fields}.`,
  REDUCED_RENT_INPUT_NOT_ALLOWED: (n) => `Zeitraum ${n}: Mieten, Grundlage, Belege und Prognose gibt es nur bei „verbilligt vermietet“.`,
  RENT_NOT_POSITIVE: (n, d) => `Zeitraum ${n}: ${d.fields} muss über 0,00 € liegen.`,
};

/** T80–T84. */
export const VOID_REASON_LABEL = 'Grund (Pflicht)';
export const VOID_TITLE = 'Angabe zur Nutzung ungültig setzen?';
export const VOID_TEXT =
  'Das Jahr hat danach keine Angabe zur Nutzung und bleibt vorläufig, bis Sie eine neue angeben. Die ungültige Angabe bleibt mit Ihrem Grund sichtbar.';
export const VOID_LABELS = {
  open: 'Ungültig setzen',
  confirm: 'Ja, ungültig setzen',
  sending: 'Wird ungültig gesetzt …',
  what: 'Nicht ungültig gesetzt',
} as const;
export const STATEMENT_CHANGED = 'Die Angabe zur Nutzung wurde inzwischen geändert.';
