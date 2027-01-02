import type { FieldErrorCode } from '@vermieter-cockpit/de-backend/client-contract';
import { ApiError, CLIENT_CODES, type FieldError } from '../api/errors';

export interface ErrorText {
  readonly title: string;
  readonly text: string;
}

/**
 * A refusal in German (ui-guide.md §4.4, §7.4): from status and code, never from the backend's English message alone.
 * An unknown code still gets a safe general text with the code, never an empty page.
 */
export function describeError(error: unknown): ErrorText {
  if (!(error instanceof ApiError)) return { title: 'Unerwarteter Fehler', text: 'Die Anfrage konnte nicht ausgeführt werden.' };
  const code = `Code ${error.code}`;
  if (error.code === CLIENT_CODES.network) {
    return { title: 'Keine Antwort', text: 'Der Server hat nicht geantwortet. Ob die Anfrage ausgeführt wurde, ist unklar.' };
  }
  if (error.code === CLIENT_CODES.sessionExpired) return { title: 'Sitzung abgelaufen', text: 'Bitte melden Sie sich erneut an.' };
  if (error.code === CLIENT_CODES.realmMismatch) {
    return { title: 'Antwort eines anderen Bestands', text: 'Die Antwort gehört nicht zu diesem Bestand und wird nicht angezeigt. Bitte die Seite neu laden.' };
  }
  switch (error.status) {
    case 400:
    case 422:
      return { title: 'Eingaben prüfen', text: `Die Anfrage wurde abgelehnt (${code}).` };
    case 401:
      return { title: 'Nicht angemeldet', text: 'Die Anmeldung wurde nicht anerkannt. Bitte melden Sie sich erneut an.' };
    case 403:
      return { title: 'Kein Zugriff', text: 'Für diesen Bestand haben Sie keinen Zugriff auf die Fachdaten (nur Administratoren des Bestands).' };
    case 404:
      return { title: 'Nicht gefunden', text: 'Der Eintrag wurde nicht gefunden oder ist nicht zugänglich.' };
    case 409:
      return { title: 'Konflikt', text: `Die Aktion passt nicht zum aktuellen Stand (${code}).` };
    case 412:
      return { title: 'Inzwischen geändert', text: 'Der Eintrag wurde inzwischen geändert. Bitte neu laden und erneut entscheiden.' };
    case 413:
      return { title: 'Zu groß', text: 'Die Datei oder Anfrage ist zu groß.' };
    case 502:
    case 503:
    case 504: {
      const wait = error.retryAfterSeconds === undefined ? '' : ` Frühestens in ${error.retryAfterSeconds} Sekunden erneut versuchen.`;
      return { title: 'Dienst nicht erreichbar', text: `MicroRealEstate oder das Cockpit-Backend ist nicht erreichbar (${code}).${wait}` };
    }
    default:
      return { title: 'Unerwartete Antwort', text: `HTTP ${error.status}, ${code}.` };
  }
}

/**
 * German texts for the field codes of §90 the backend sends (`FieldErrorCode`, VC-X-117 §90A rule 5: a code without an
 * entry here, or an entry without a code, fails the typecheck). `null`: no German text yet, the code is shown as it is,
 * as any code the backend does not list.
 */
const FIELD_CODE_TEXTS: Readonly<Record<FieldErrorCode, string | null>> = {
  REQUIRED: 'fehlt',
  INVALID_FORMAT: 'ungültig oder nicht vorgesehen',
  OUT_OF_RANGE: 'außerhalb des zulässigen Bereichs',
  NEGATIVE_AMOUNT: 'darf nicht negativ sein',
  SCALE_EXCEEDED: 'zu viele Nachkommastellen',
  AMOUNT_OUT_OF_RANGE: 'Betrag außerhalb des zulässigen Bereichs',
  UNSUPPORTED_CURRENCY: 'Währung wird nicht unterstützt',
  CURRENCY_MISMATCH: 'Währungen passen nicht zusammen',
  INVALID_RANGE: 'Ende liegt vor dem Beginn',
  NOT_SUPPORTED: 'wird nicht unterstützt',
  // Financing (api-design.md §41.1–§41.3, §58V; Issue #409, step F1).
  NOT_POSITIVE: 'muss größer als 0 sein',
  DUPLICATE: 'doppelt angegeben',
  LENDER_IS_BORROWER: 'der Kreditgeber kann nicht zugleich Darlehensnehmer sein',
  BEFORE_START_DATE: 'liegt vor dem Vertragsdatum',
  NOT_AFTER_DISBURSEMENT: 'muss nach der Auszahlung liegen (ohne Auszahlung: nach dem Vertragsdatum)',
  BEFORE_VALID_FROM: 'liegt vor „Gültig ab“',
  NOT_ALLOWED_FOR_MODEL: 'bei dieser Tilgungsart nicht vorgesehen',
  NOT_ALLOWED_FOR_BASIS: 'bei dieser Grundlage der Zuordnung nicht vorgesehen',
  SHARE_SUM_NOT_ONE: 'die Anteile ergeben zusammen nicht genau 1',
  // §58V amendment of 2026-12-22 (VC-X-115): `lettingEnd` only on a set wholly outside letting, and only `SELF_USE`.
  NOT_ALLOWED_FOR_SET: 'nur bei einer Zuordnung ganz außerhalb der Vermietung vorgesehen',
  INVALID_ENUM: 'kein vorgesehener Wert',
  // §58V amendment, rule 7 (VC-X-115): the proposal's `asOf` is the day the proceeds were used, never before the end of letting.
  BEFORE_LETTING_END: 'liegt vor dem Ende der Vermietung',
  // Parties (api-design.md §19.1): a field of the other type, e.g. `legalName` on a PERSON („Person anlegen“, #409).
  NOT_ALLOWED_FOR_TYPE: 'bei dieser Art (Person oder Organisation) nicht vorgesehen',
  // A split with a Loan names no object (api-design.md §41.5: the Loan reaches its objects through its allocation; F3).
  NOT_ALLOWED_WITH_LOAN: 'neben einem Darlehen nicht vorgesehen (ein Darlehen erreicht seine Objekte über die Zuordnung)',
  // Acquisitions (api-design.md §27.1; the area „Erwerbe“, VC-X-128 rule 3: at their fields).
  BUYER_IS_SELLER: 'diese Person ist schon Käufer und kann nicht zugleich Verkäufer sein',
  BEFORE_CONTRACT_DATE: 'liegt vor dem Vertrag',
  // Allocations (api-design.md §27.3, §59J; VC-X-128 rule 8: the sum is the backend's, shown at the field).
  ALLOCATION_SUM_MISMATCH: 'Boden, Gebäude und bewegliche Anteile ergeben zusammen nicht den Gesamtbetrag',
  // VC-X-170, area „Buchungen“ (split editor and correction; api-design.md §90A "VC-X-170"): the generic text under the
  // area's own sentences (`references.ts`, `proposal-texts.ts`), shown where a refusal reaches the summary.
  UNKNOWN_CATEGORY: 'unbekannte oder nicht mehr aktive Kategorie',
  NOT_ALLOWED_WITH_SECURITY_DEPOSIT: 'neben einer Kaution nicht vorgesehen (eine Kaution gehört zu keinem Objekt und keinem Darlehen)',
  NOT_ALLOWED_WITH_WEG_STATEMENT: 'neben einer Jahresabrechnung nicht vorgesehen',
  NOT_ALLOWED_WITH_WEG_ASSESSMENT: 'neben einer Sonderumlage nicht vorgesehen',
  // VC-X-170, area „Darlehen“ (§90A "VC-X-170" item 2): closing (`POST /loans/{id}/close`), the schedule's window, and
  // a fixed field named in an amendment (Loans, memberships, deposits, rental contracts, AfA assets; the cockpit's
  // own forms never send one, their sentence „Nicht änderbar: …“ stays).
  NOT_ALLOWED_FOR_REASON: 'nur beim Grund „Umgeschuldet“ vorgesehen',
  SELF_REFERENCE: 'das Darlehen kann nicht sein eigenes Nachfolgedarlehen sein',
  BEFORE_FROM: 'liegt vor dem Beginn des Zeitraums',
  NOT_AMENDABLE: 'nach dem Anlegen nicht mehr änderbar',
  // VC-X-170, area „Steuern und AfA“ (§90A "VC-X-170" item 3): classifications (`POST /tax-classifications`), AfA
  // assets and the other review records. `NOT_ALLOWED` is sent in about 30 places (a field this record or state does not
  // take, a currency other than EUR): its text is neutral and fits each.
  NOT_ALLOWED: 'in diesem Zusammenhang nicht vorgesehen',
  NOT_ALLOWED_WITH_TREATMENT: 'bei dieser steuerlichen Behandlung nicht vorgesehen',
  NOT_ALLOWED_WITH_TAX_CATEGORY: 'bei dieser Steuerkategorie nicht vorgesehen',
  TAX_CATEGORY_TREATMENT_MISMATCH: 'passt nicht zur Steuerkategorie',
  COMPLETION_YEAR_REQUIRED: 'ohne Jahr der Fertigstellung nicht zu bestätigen',
  // §59H (api-design.md §59H amendment of 2027-01-01, rule 9; VC-X-158, Entscheidung des Projektinhabers, 2027-01-02,
  // question 2): a link written as ADDITION in or before the asset's acquisition year. Verbatim, its full stop included.
  ADDITION_IN_ACQUISITION_YEAR:
    'Zugang im Erwerbsjahr oder davor: gehört zu den Anschaffungskosten des Wirtschaftsguts, nicht zu den nachträglichen Kosten; Einordnung prüfen.',
  // VC-X-170, area „WEG“ (§90A "VC-X-170" item 4): the instalments of a special assessment; the form's own sentences
  // (`weg-statement-labels.ts`) stay.
  INSTALMENTS_DO_NOT_SUM: 'die Raten ergeben zusammen nicht den Anteil der Wohnung',
  DUE_DATES_NOT_INCREASING: 'die Fälligkeiten steigen nicht in der Reihenfolge der Positionen',
  // VC-X-170, area „Miete und MRE“ (§90A "VC-X-170" item 5): rent terms and reconciliation, the lease amendment, the
  // rental contract reference's due days. The forms' own sentences (`ManualMatch.tsx`, `SuggestForm.tsx`) stay.
  INVALID_TERM: 'kein gültiger Terminschlüssel aus MRE (JJJJMMTTHH)',
  RANGE_TOO_LONG: 'Zeitraum länger als 12 Monate',
  NOT_ALLOWED_FOR_CHANGE: 'bei dieser Art der Änderung nicht vorgesehen',
  NOT_ASCENDING: 'liegt nicht nach dem vorigen Eintrag',
};

/** The names that are no input of the request: the whole body, the whole query, the empty name of `?=1` or `{"":1}`. */
const SPECIAL_FIELD_NAMES: Readonly<Record<string, string>> = {
  '(body)': 'Anfrageinhalt',
  '(query)': 'Abfrage',
  '': 'Feld ohne Namen',
};

/**
 * One entry of `details.fields` for the summary of a refusal (ui-guide.md §7.4: bound to an input where a form knows the
 * name, otherwise shown, never swallowed). The name stays as the server sent it, a dotted path with its index
 * (`splits.0.amount.zzz`, §58X) included, so the user and a report name the same field; only the names that are no
 * input get a German label. The code is translated where known and kept where not.
 */
export function describeFieldError(entry: FieldError): { readonly name: string; readonly text: string } {
  const special = Object.hasOwn(SPECIAL_FIELD_NAMES, entry.field) ? SPECIAL_FIELD_NAMES[entry.field] : undefined;
  const known = Object.hasOwn(FIELD_CODE_TEXTS, entry.code) ? FIELD_CODE_TEXTS[entry.code as FieldErrorCode] : undefined;
  return { name: special ?? entry.field, text: known ?? `Code ${entry.code}` };
}
