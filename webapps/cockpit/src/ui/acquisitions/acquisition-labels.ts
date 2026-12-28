import type {
  AcquisitionAlignBlockerCode,
  AcquisitionConfirmationViolationCode,
  AcquisitionNotApplicableReason,
  InvalidOwnershipReason,
} from '@vermieter-cockpit/de-backend/client-contract';
import { ApiError } from '../../api/errors';
import { formatBusinessDate } from '../../format/dates';
import type { CodeLabel, Tone } from '../transactions/labels';

/**
 * German texts of the area „Erwerbe“, code PR 1 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 2–6, 11, 12 and
 * 15; ui-guide.md §4.4: API keys unchanged in the client, the display translated; §7.4: refusals from status and code,
 * never from the backend's English message). Every table is read with `Object.hasOwn`, so a code that names an
 * `Object.prototype` member is an unknown code.
 */

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

const label =
  (table: Readonly<Record<string, readonly [string, Tone]>>, what: string) =>
  (code: string): CodeLabel => {
    const entry = has(table, code);
    return entry === undefined ? { text: `Unbekannter ${what} (${code})`, tone: 'info', known: false } : { text: entry[0], tone: entry[1], known: true };
  };

/** Rule 2: „Entwurf“, „Bestätigt“, „Storniert“ (a cancelled row muted, decided question 7). */
export const acquisitionStatusLabel = label({ DRAFT: ['Entwurf', 'info'], CONFIRMED: ['Bestätigt', 'success'], CANCELLED: ['Storniert', 'neutral'] }, 'Status');

/** An Ownership's status (rule 6: a `VOID` row „ungültig“). */
export const ownershipStatusLabel = label({ VALID: ['gültig', 'success'], VOID: ['ungültig', 'neutral'] }, 'Status');

/** Rule 12: the regime as sent, never derived. */
const REGIMES: Readonly<Record<string, string>> = {
  BFH_CASE_LAW: 'Aufteilung nach der Rechtsprechung des BFH (Kaufvertrag bis 22.12.2026)',
  ESTG_6F: 'Aufteilung nach § 6f EStG (Kaufvertrag ab 23.12.2026)',
};
export const regimeText = (code: string): string => has(REGIMES, code) ?? `Unbekannte Aufteilungsregel (${code})`;

/** Rule 6: `completeness` as sent. */
const COMPLETENESS: Readonly<Record<string, string>> = { COMPLETE: 'vollständig', INCOMPLETE: 'unvollständig', NONE: 'kein Eigentum erfasst' };
export const completenessText = (code: string): string => has(COMPLETENESS, code) ?? `unbekannt (${code})`;

const LEVELS: Readonly<Record<string, string>> = { OPEN: 'offen', INFORMATIVE: 'informativ' };
export const levelText = (code: string): string => has(LEVELS, code) ?? `Stufe ${code}`;

/** A business date in German, or the raw text. */
export const dayText = (value: string | null | undefined): string =>
  value === null || value === undefined ? 'nicht erfasst' : (formatBusinessDate(value) ?? value);

type Details = Readonly<Record<string, unknown>> | undefined;

export const textIn = (d: Details, key: string): string => {
  const value = d?.[key];
  return typeof value === 'string' ? value : 'unbekannt';
};

export const idsIn = (d: Details, key: string): readonly string[] => {
  const value = d?.[key];
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
};

/** What names the parties and rows of a refusal: a Party's name, an Ownership's owner's name (by its row). */
export interface RefusalNames {
  readonly party: (partyId: string) => string;
  readonly ownershipOwner: (ownershipId: string) => string;
}

/** One line of a refusal's list: its text, the rows it names (links) and the command it points to. */
export interface RefusalLine {
  readonly code: string;
  readonly text: string;
  readonly ownershipIds: readonly string[];
  readonly action?: 'transfer' | 'align';
}

const line = (code: string, text: string, ownershipIds: readonly string[] = [], action?: 'transfer' | 'align'): RefusalLine =>
  action === undefined ? { code, text, ownershipIds } : { code, text, ownershipIds, action };

const objects = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null) : [];

const unknownLine = (entry: Record<string, unknown>): RefusalLine => {
  const code = typeof entry['code'] === 'string' ? entry['code'] : '?';
  const rest = Object.entries(entry)
    .filter(([key]) => key !== 'code')
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  return line(code, `Unbekannter Grund (${code})${rest.length === 0 ? '' : `: ${rest.join(', ')}`}`);
};

type Entry = Record<string, unknown>;
type Text = (key: string) => string;

/**
 * Rule 11: a confirmation violation in words, with its details, one entry per code the backend sends
 * (`AcquisitionConfirmationViolationCode`, #623 step 2): a missing or an extra code fails the typecheck.
 */
const VIOLATIONS: { readonly [K in AcquisitionConfirmationViolationCode]: (v: Entry, t: Text, party: Text, names: RefusalNames) => RefusalLine } = {
  TRANSFER_DATE_MISSING: () => line('TRANSFER_DATE_MISSING', 'Der Übergang von Besitz, Nutzen und Lasten ist nicht erfasst.', [], 'transfer'),
  BUYER_INACTIVE: (_v, _t, party) => line('BUYER_INACTIVE', `${party('partyId')} ist deaktiviert.`),
  OWNERSHIP_NOT_FROM_TRANSFER_DATE: (_v, t, _party, names) =>
    line(
      'OWNERSHIP_NOT_FROM_TRANSFER_DATE',
      `Die Eigentumszeile von ${names.ownershipOwner(t('ownershipId'))} beginnt am ${dayText(t('validFrom'))}, nicht am Übergang ${dayText(t('transferDate'))}.`,
      [t('ownershipId')],
    ),
  OWNER_NOT_A_BUYER: (_v, t, party) => line('OWNER_NOT_A_BUYER', `${party('ownerPartyId')} ist kein Käufer dieses Erwerbs.`, [t('ownershipId')]),
  BUYER_WITHOUT_OWNERSHIP: (_v, _t, party) => line('BUYER_WITHOUT_OWNERSHIP', `Für ${party('partyId')} fehlt die Eigentumszeile.`),
  BUYER_SHARE_NOT_INCREASED: (_v, t, party) =>
    line('BUYER_SHARE_NOT_INCREASED', `Der Anteil von ${party('partyId')} steigt am Übergang nicht (${t('shareBefore')} → ${t('share')}).`),
  SHARE_SUM_MISMATCH: (v, t, _party, names) => {
    const byBuyer = objects(v['byBuyer']).map(
      (b) => `${names.party(textIn(b, 'partyId'))}: ${textIn(b, 'shareBefore')} → ${textIn(b, 'share')}, erworben ${textIn(b, 'acquired')}`,
    );
    return line(
      'SHARE_SUM_MISMATCH',
      `Erworben laut Erwerb ${t('expected')}, laut Eigentumszeilen ${t('actual')}.${byBuyer.length === 0 ? '' : ` ${byBuyer.join('; ')}.`}`,
    );
  },
  OWNERSHIP_INCOMPLETE: (_v, t) => line('OWNERSHIP_INCOMPLETE', `Am ${dayText(t('date'))} ist das Eigentum nicht vollständig (${t('shareSum')}).`),
  SELLER_SHARE_CHANGED_BEFORE_TRANSFER: (_v, t, party) =>
    line(
      'SELLER_SHARE_CHANGED_BEFORE_TRANSFER',
      `${party('partyId')} hält am Tag vor dem Übergang ${t('shareOnTransferEve')}, vor dem Vertrag ${t('shareOnContractEve')}.`,
      [],
      'align',
    ),
};

/** Rule 11: a confirmation violation in words; an unknown code as „Unbekannter Grund“. */
export function violationLine(v: Entry, names: RefusalNames): RefusalLine {
  const t = (key: string) => textIn(v, key);
  const party = (key: string) => names.party(t(key));
  const code = v['code'];
  const text = typeof code === 'string' ? has(VIOLATIONS, code) : undefined;
  return text === undefined ? unknownLine(v) : text(v, t, party, names);
}

/**
 * §58Q `OWNERSHIP_EXTENSION_BLOCKED`: each entry of `blockedBy` as sent (rule 4; mutation 13), one entry per code the
 * backend sends (`AcquisitionAlignBlockerCode`, #623 step 2).
 */
const BLOCKERS: { readonly [K in AcquisitionAlignBlockerCode]: (b: Entry, t: Text, names: RefusalNames) => readonly RefusalLine[] } = {
  SELLER_KEEPS_PART: (_b, t, names) => [
    line(
      'SELLER_KEEPS_PART',
      `${names.ownershipOwner(t('ownershipId'))} behält nach dem Vertrag einen Anteil; die Zeile lässt sich nicht an den Übergang angleichen.`,
      [t('ownershipId')],
    ),
  ],
  SELLER_ROW_IN_GAP: (_b, t, names) => [
    line(
      'SELLER_ROW_IN_GAP',
      `${names.ownershipOwner(t('ownershipId'))} hat eine Eigentumszeile ab ${dayText(t('validFrom'))}, zwischen Vertrag und Übergang; das Angleichen würde sie überschneiden.`,
      [t('ownershipId')],
    ),
  ],
  BUYER_ROW_ENDS_BEFORE_TRANSFER: (_b, t, names) => [
    line(
      'BUYER_ROW_ENDS_BEFORE_TRANSFER',
      `Die Eigentumszeile von ${names.ownershipOwner(t('ownershipId'))} endet am ${dayText(t('validUntil'))}, vor dem Übergang; ihr Beginn lässt sich nicht dahinter verschieben.`,
      [t('ownershipId')],
    ),
  ],
  BUYER_PREDECESSOR_NOT_ADJACENT: (_b, t, names) => [
    line('BUYER_PREDECESSOR_NOT_ADJACENT', `Die frühere Eigentumszeile von ${names.party(t('partyId'))} endet nicht am Tag vor dem Vertrag.`),
  ],
  OVERLAPPING_OWNERSHIP: (_b, t, names) => [
    line('OVERLAPPING_OWNERSHIP', `Nach dem Angleichen würde eine Eigentumszeile die Zeile von ${names.ownershipOwner(t('ownershipId'))} überschneiden.`, [
      t('ownershipId'),
    ]),
  ],
  OWNERSHIP_TOTAL_EXCEEDS_ONE: (_b, t) => [
    line('OWNERSHIP_TOTAL_EXCEEDS_ONE', `Nach dem Angleichen läge die Summe der Anteile am ${dayText(t('date'))} bei ${t('shareSum')}, über 1/1.`),
  ],
  CONFIRMATION_REQUIREMENTS: (b, _t, names) => [
    line('CONFIRMATION_REQUIREMENTS', 'Nach dem Angleichen wären die Voraussetzungen der Bestätigung am Übergang nicht erfüllt:'),
    ...objects(b['violations']).map((v) => violationLine(v, names)),
  ],
};

export function blockerLines(b: Entry, names: RefusalNames): readonly RefusalLine[] {
  const code = b['code'];
  const lines = typeof code === 'string' ? has(BLOCKERS, code) : undefined;
  return lines === undefined ? [unknownLine(b)] : lines(b, (key: string) => textIn(b, key), names);
}

/** §58Q `OWNERSHIP_EXTENSION_NOT_APPLICABLE` by `details.reason` (`NotApplicableReason`, align-ownerships.ts:35). */
const NOT_APPLICABLE: Readonly<Record<AcquisitionNotApplicableReason, string>> = {
  TRANSFER_DATE_NOT_RECORDED:
    'Angleichen gilt nur für einen nachträglich erfassten Übergang. Dieser Erwerb hat keinen: Seine Eigentumszeilen beginnen schon am Übergang, oder der Übergang fehlt.',
  TRANSFER_ON_CONTRACT_DATE: 'Der Übergang liegt am Tag des Vertrags; es gibt nichts anzugleichen.',
  CONFIRMED_FROM_TRANSFER: 'Der Erwerb ist bereits mit Eigentum ab dem Übergang bestätigt.',
  NO_SELLER_ROW:
    'Kein Verkäufer hat eine Eigentumszeile, die am Tag vor dem Vertrag endet. Die Eigentumszeilen der Käufer dieses Entwurfs ungültig setzen und am Übergang neu erfassen.',
};
export const notApplicableText = (reason: string): string => has(NOT_APPLICABLE, reason) ?? `Unbekannter Grund (${reason})`;

/** The lines a refusal lists below its text (confirm, align, cancel, the ownership change); empty for any other. */
export function refusalLines(error: unknown, names: RefusalNames): readonly RefusalLine[] {
  if (!(error instanceof ApiError)) return [];
  const d = error.details;
  if (error.status === 422 && error.code === 'CONFIRMATION_BLOCKED') return objects(d?.['violations']).map((v) => violationLine(v, names));
  if (error.status === 422 && error.code === 'OWNERSHIP_EXTENSION_BLOCKED') return objects(d?.['blockedBy']).flatMap((b) => blockerLines(b, names));
  if (error.status === 409 && d?.['reason'] === 'OWNERSHIP_BASIS_INCOMPLETE') return objects(d['violations']).map((v) => violationLine(v, names));
  return [];
}

/** The rows a refusal names by id, as links (`ACQUISITION_HAS_VALID_OWNERSHIPS`, `OVERLAPPING_OWNERSHIP`, `INVALID_OWNERSHIP`, …). */
export function refusalOwnershipIds(error: unknown): readonly string[] {
  if (!(error instanceof ApiError)) return [];
  const d = error.details;
  const many = idsIn(d, 'ownershipIds');
  if (many.length > 0) return many;
  return typeof d?.['ownershipId'] === 'string' ? [d['ownershipId']] : [];
}

const UNPROCESSABLE: Readonly<Record<string, (d: Details) => string>> = {
  CONFIRMATION_BLOCKED: () => 'Die Voraussetzungen der Bestätigung sind nicht erfüllt:',
  OWNERSHIP_EXTENSION_BLOCKED: () => 'Eine spätere Angabe beruht auf den bisherigen Daten der Eigentumszeilen:',
  OWNERSHIP_EXTENSION_NOT_APPLICABLE: (d) => notApplicableText(textIn(d, 'reason')),
  BEFORE_CONTRACT_DATE: (d) => `Der Übergang liegt vor dem Vertrag vom ${dayText(textIn(d, 'contractDate'))}.`,
  ACQUISITION_NOT_DRAFT: () => 'Nur ein Erwerb im Entwurf nimmt neue Eigentumszeilen auf.',
  OVERLAPPING_OWNERSHIP: () => 'Die Person hat für dieses Objekt schon eine Eigentumszeile, die sich mit dieser überschneidet.',
  OWNERSHIP_TOTAL_EXCEEDS_ONE: (d) => `Die Summe der Anteile läge am ${dayText(textIn(d, 'date'))} bei ${textIn(d, 'shareSum')}, über 1/1.`,
  OWNERSHIP_INCOMPLETE: (d) => `Das Eigentum war am ${dayText(textIn(d, 'date'))} vollständig und wäre es danach nicht mehr (${textIn(d, 'shareSum')}).`,
  PARTY_INACTIVE: () => 'Eine genannte Person ist nicht aktiv; nur aktive Personen sind wählbar.',
  INVALID_OWNERSHIP: (d) => has(INVALID_OWNERSHIP, textIn(d, 'reason')) ?? `Die Eigentumszeile lässt sich so nicht beenden (${textIn(d, 'reason')}).`,
};

/** `422 INVALID_OWNERSHIP` by `details.reason` (`InvalidOwnershipReason`, #623 step 2). */
const INVALID_OWNERSHIP: Readonly<Record<InvalidOwnershipReason, string>> = {
  VOID: 'Die Eigentumszeile ist ungültig.',
  STARTS_ON_OR_AFTER_EFFECTIVE_DATE: 'Die Eigentumszeile beginnt erst am Tag des Wechsels oder danach.',
  ALREADY_ENDED: 'Die Eigentumszeile ist schon beendet.',
  NOT_FOUND: 'Die Eigentumszeile ist in diesem Bestand nicht (mehr) vorhanden.',
};

const CONFLICT_REASONS: Readonly<Record<string, (d: Details) => string>> = {
  OWNERSHIPS_ALREADY_ALIGNED: (d) => `Die Eigentumszeilen sind bereits an den Übergang angeglichen (Eigentum ab ${dayText(textIn(d, 'ownershipStart'))}).`,
  TRANSFER_DATE_ALREADY_SET: (d) => `Der Übergang ist bereits erfasst (${dayText(textIn(d, 'economicTransferDate'))}); er wird nie geändert.`,
  ACQUISITION_HAS_VALID_OWNERSHIPS: () => 'Zuerst die Eigentumszeilen dieses Erwerbs ungültig setzen.',
  ACQUISITION_CANCELLED: () => 'Der Erwerb ist storniert; er nimmt nichts mehr auf.',
  ACQUISITION_CONFIRMED: () => 'Der Erwerb ist bestätigt; eine Eigentumszeile dazu wird beendet, nicht ungültig gesetzt.',
  OWNERSHIP_BASIS_INCOMPLETE: () => 'Die Eigentumszeilen erfüllen die Voraussetzungen am Übergang nicht:',
};

/** The `409` reason of a refusal, `''` for anything else. */
export const conflictReason = (error: unknown): string =>
  error instanceof ApiError && error.status === 409 && typeof error.details?.['reason'] === 'string' ? error.details['reason'] : '';

/** The text a refusal adds beyond the general one (`CommandAnswer`, `CommandRefusal`). */
export function acquisitionRefusalText(error: unknown, what: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const d = error.details;
  if (error.status === 422) {
    const text = has(UNPROCESSABLE, error.code);
    return text === undefined ? `${what}: Unbekannter Grund (${error.code}).` : `${what}. ${text(d)}`;
  }
  if (error.status === 400) return `${what}: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.`;
  if (error.status === 404) return `${what}. Ein genannter Eintrag ist in diesem Bestand nicht (mehr) vorhanden.`;
  if (error.status === 409) {
    const reason = conflictReason(error);
    const text = has(CONFLICT_REASONS, reason);
    if (text !== undefined) return `${what}. ${text(d)}`;
    if (reason === '') return `${what}: derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Seite neu laden und prüfen.`;
    return `${what}: Unbekannter Grund (${reason}). Bitte die Seite neu laden.`;
  }
  if (error.status === 403) return `${what}.`;
  return undefined;
}

/** The form's own problems in words (rules 3–6). */
export const PROBLEM_TEXTS: Readonly<Record<string, string>> = {
  PROPERTY_MISSING: 'Bitte ein Objekt wählen.',
  PRICE_INVALID: 'Bitte einen Betrag über 0 angeben, z. B. 250000,00.',
  SHARE_INVALID: 'Bitte einen Bruch angeben, z. B. 1/1 oder 1/2.',
  CONTRACT_DATE_INVALID: 'Bitte das Datum des Vertrags angeben.',
  TRANSFER_DATE_INVALID: 'Bitte ein gültiges Datum angeben oder das Feld leer lassen.',
  TRANSFER_BEFORE_CONTRACT: 'Der Übergang liegt vor dem Vertrag.',
  REGISTRY_DATE_INVALID: 'Bitte ein gültiges Datum angeben oder das Feld leer lassen.',
  REGISTRY_BEFORE_CONTRACT: 'Die Eintragung liegt vor dem Vertrag.',
  BUYERS_MISSING: 'Mindestens ein Käufer.',
  TOO_MANY_BUYERS: 'Höchstens 20 Käufer.',
  TOO_MANY_SELLERS: 'Höchstens 20 Verkäufer.',
  BUYER_IS_SELLER: 'Eine Person ist nicht Käufer und Verkäufer zugleich.',
  DATE_INVALID: 'Bitte ein Datum angeben.',
  SOURCES_MISSING: 'Mindestens eine Quelle ist Pflicht.',
  TOO_MANY_SOURCES: 'Höchstens 10 Quellen.',
  SOURCE_TOO_LONG: 'Eine Quelle hat höchstens 500 Zeichen.',
  NOTES_TOO_LONG: 'Höchstens 2000 Zeichen.',
  CREATE_MISSING: 'Mindestens eine Eigentumszeile wird beendet oder angelegt.',
  OWNER_MISSING: 'Bitte eine Person wählen.',
  OWNER_DUPLICATE: 'Jede Person nur einmal.',
  REASON_MISSING: 'Ein Grund ist Pflicht.',
  REASON_TOO_LONG: 'Höchstens 500 Zeichen.',
};

export const problemText = (code: string): string => has(PROBLEM_TEXTS, code) ?? code;
