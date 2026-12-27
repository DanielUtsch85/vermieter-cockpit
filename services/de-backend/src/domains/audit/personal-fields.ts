/**
 * VC-X-24 (api-design.md §58U; Entscheidung des Projektinhabers, 2026-11-06): the personal values in the history of
 * `AMENDED` AuditRecords, kept as written for ten years from the end of the record's creation year (§ 147 Abs. 4 AO) and
 * then pseudonymised: each value is replaced by the fixed marker `[entfernt:v1]`. No key exists, so nothing can be
 * recovered; the record keeps its keys and field names, so it still says which field changed and when. Never deleted.
 *
 * The allow-list is fixed here and, written out again, in the guard of migration 0076 (`audit_metadata_pseudonymised`):
 * only a Party's seven fields (decision 2), only in `AMENDED` records (decision 3). A Party field added later is not
 * listed by itself; it needs a decision and a migration of its own.
 */

/** The marker that replaces a personal value. `v1` lets the guard's pattern carry a version. */
export const AUDIT_MARKER = '[entfernt:v1]';
/** The guard's pattern (0076): `[entfernt:v<n>]`. */
export const AUDIT_MARKER_PATTERN = /^\[entfernt:v[1-9][0-9]*\]$/;

/** The one action whose history is pseudonymised. */
export const AUDIT_PSEUDONYMISABLE_ACTION = 'AMENDED';
/** The action of the record that documents a pseudonymisation (decision 7). */
export const AUDIT_PSEUDONYMISED_ACTION = 'AUDIT_PSEUDONYMISED';

/** Per `entity_type`: the fields under `changes.<field>.{from,to}` whose values are personal. */
export const AUDIT_PERSONAL_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Party: ['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber', 'email', 'phone'],
};
export const AUDIT_PSEUDONYMISABLE_ENTITY_TYPES = Object.keys(AUDIT_PERSONAL_FIELDS);

/** Ten years of § 147 Abs. 4 AO, from the end of the creation year (decision 1). */
export const AUDIT_RETENTION_YEARS = 10;
const ZONE = 'Europe/Berlin';

const PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** The wall clock in Europe/Berlin at `instant`, read as if it were UTC (milliseconds dropped). */
function berlinWallClock(instant: Date): { year: number; asUtc: number } {
  const part = (type: string) => Number(PARTS.formatToParts(instant).find((p) => p.type === type)?.value);
  const year = part('year');
  return { year, asUtc: Date.UTC(year, part('month') - 1, part('day'), part('hour'), part('minute'), part('second')) };
}

/** The calendar year of `instant` in Europe/Berlin: the record's creation year (`2026-12-31T23:30:00Z` is 2027). */
export function berlinYear(instant: Date): number {
  return berlinWallClock(instant).year;
}

/** `01.01.year 00:00` in Europe/Berlin as an instant (the offset read from the zone, not assumed). */
export function berlinStartOfYear(year: number): Date {
  const midnightUtc = Date.UTC(year, 0, 1);
  let guess = midnightUtc;
  for (let i = 0; i < 2; i += 1) guess = midnightUtc - (berlinWallClock(new Date(guess)).asUtc - guess);
  return new Date(guess);
}

/** The last day of retention of a record created at `occurredAt`: `31.12.(Y + 10)`. */
export function auditRetentionEndsOn(occurredAt: Date): string {
  return `${berlinYear(occurredAt) + AUDIT_RETENTION_YEARS}-12-31`;
}

/** The instant from which a record created at `occurredAt` is due: `01.01.(Y + 11) 00:00` Europe/Berlin. */
export function auditDueFrom(occurredAt: Date): Date {
  return berlinStartOfYear(berlinYear(occurredAt) + AUDIT_RETENTION_YEARS + 1);
}

/**
 * At `now`, every record created before this instant is due: `01.01.(N − 10) 00:00` Europe/Berlin with `N` the year of
 * `now` in Europe/Berlin. (`Y + 11 <= N` iff `Y < N − 10`.)
 */
export function auditRetentionCutoff(now: Date): Date {
  return berlinStartOfYear(berlinYear(now) - AUDIT_RETENTION_YEARS);
}

/** Due exactly at `01.01.(Y + 11) 00:00` Europe/Berlin, not one millisecond before. */
export function isAuditRecordDue(occurredAt: Date, now: Date): boolean {
  return occurredAt.getTime() < auditRetentionCutoff(now).getTime();
}

export interface PseudonymisedMetadata {
  readonly metadata: Record<string, unknown>;
  /** The replaced paths, `changes.<field>.<from|to>`, in allow-list order. */
  readonly paths: readonly string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The metadata of an `AMENDED` record with every personal value replaced by the marker, and the replaced paths; or
 * `undefined` when there is nothing to replace (another entity type, no listed field, only `null` values or markers):
 * such a record is left unchanged and not marked. `null` stays `null` (it is no personal value); every key, every other
 * value and the order of the keys stay as they are. The input is not changed.
 */
export function pseudonymiseAuditMetadata(entityType: string, metadata: unknown): PseudonymisedMetadata | undefined {
  const fields = AUDIT_PERSONAL_FIELDS[entityType];
  if (fields === undefined || !isObject(metadata) || !isObject(metadata['changes'])) return undefined;
  const changes: Record<string, unknown> = { ...metadata['changes'] };
  const paths: string[] = [];
  for (const field of fields) {
    const change = changes[field];
    if (!isObject(change)) continue;
    const replaced: Record<string, unknown> = { ...change };
    for (const side of ['from', 'to'] as const) {
      if (!Object.hasOwn(change, side)) continue;
      const value = change[side];
      if (value === null || value === AUDIT_MARKER) continue;
      replaced[side] = AUDIT_MARKER;
      paths.push(`changes.${field}.${side}`);
    }
    changes[field] = replaced;
  }
  if (paths.length === 0) return undefined;
  return { metadata: { ...metadata, changes }, paths };
}

/**
 * VC-X-24 Part 2 (§58U Amendment of 2026-12-27, G7; Entscheidung des Projektinhabers, 2026-12-27, Abend, questions 1–6
 * as proposed): the listed fields fall into two classes, replaced at different times and each written once (migration
 * 0091's columns `contact_erased_at` and `identity_erased_at`; its guard holds the same lists).
 * - `CONTACT` (e-mail, phone): due two calendar years after the change, in Europe/Berlin; on request at once; holds do
 *   not delay it.
 * - `IDENTITY` (names, registration number): due from `01.01.(Y + 11)` as before, unless a hold covers (Party, `Y`).
 * The replacement by the marker counts as a deletion of the replaced content (rule 8).
 */
export type AuditValueClass = 'CONTACT' | 'IDENTITY';
export const AUDIT_VALUE_CLASSES: readonly AuditValueClass[] = ['CONTACT', 'IDENTITY'];

/** Per `entity_type` and class: the fields under `changes.<field>.{from,to}`. Their union is `AUDIT_PERSONAL_FIELDS`. */
export const AUDIT_FIELD_CLASSES: Readonly<Record<string, Readonly<Record<AuditValueClass, readonly string[]>>>> = {
  Party: {
    CONTACT: ['email', 'phone'],
    IDENTITY: ['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber'],
  },
};

/** The action of the record that documents an erasure of one class (rule 7); `AUDIT_PSEUDONYMISED` records stay. */
export const AUDIT_VALUES_ERASED_ACTION = 'AUDIT_VALUES_ERASED';
/** The actions of a hold's own AuditRecords on the Party (rule 5). */
export const AUDIT_HOLD_SET_ACTION = 'AUDIT_HOLD_SET';
export const AUDIT_HOLD_RELEASED_ACTION = 'AUDIT_HOLD_RELEASED';
/** Two calendar years from the moment of the change (question 1). */
export const AUDIT_CONTACT_YEARS = 2;
/** The years a hold may name (migration 0091's CHECK). */
export const AUDIT_HOLD_YEARS = { min: 2000, max: 2100 } as const;

/** The instant of the Berlin wall clock `y-m-d h:mi:s` (the offset read from the zone, not assumed). */
function berlinInstant(year: number, month: number, day: number, hour: number, minute: number, second: number, millisecond: number): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  let guess = wall;
  for (let i = 0; i < 2; i += 1) guess = wall - (berlinWallClock(new Date(guess)).asUtc + (((guess % 1000) + 1000) % 1000) - guess);
  return new Date(guess);
}

/**
 * The instant from which a `CONTACT` value of a record created at `occurredAt` is due: the same Berlin wall clock two
 * calendar years later (`2027-03-05T09:00` Berlin → `2029-03-05T09:00` Berlin); 29 February counts as 28 February in a
 * year without one.
 */
export function auditContactDueFrom(occurredAt: Date): Date {
  const parts = Object.fromEntries(PARTS.formatToParts(occurredAt).map((p) => [p.type, Number(p.value)])) as Record<string, number>;
  const year = (parts['year'] ?? 0) + AUDIT_CONTACT_YEARS;
  const month = parts['month'] ?? 1;
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const day = month === 2 && parts['day'] === 29 && !leap(year) ? 28 : (parts['day'] ?? 1);
  return berlinInstant(year, month, day, parts['hour'] ?? 0, parts['minute'] ?? 0, parts['second'] ?? 0, occurredAt.getUTCMilliseconds());
}

/** Due exactly from `auditContactDueFrom(occurredAt)`, not one millisecond before. */
export function isAuditContactDue(occurredAt: Date, now: Date): boolean {
  return auditContactDueFrom(occurredAt).getTime() <= now.getTime();
}

/** The instant from which a value of `valueClass` is due, without holds. */
export function auditClassDueFrom(valueClass: AuditValueClass, occurredAt: Date): Date {
  return valueClass === 'CONTACT' ? auditContactDueFrom(occurredAt) : auditDueFrom(occurredAt);
}

/**
 * Whether the values of `valueClass` in a record created at `occurredAt` are due at `now`. `held` says that an unreleased
 * hold exists for the record's Party and creation year; it delays only `IDENTITY` (question 3).
 */
export function isAuditClassDue(valueClass: AuditValueClass, occurredAt: Date, now: Date, held = false): boolean {
  if (valueClass === 'CONTACT') return isAuditContactDue(occurredAt, now);
  return !held && isAuditRecordDue(occurredAt, now);
}

/**
 * As `pseudonymiseAuditMetadata`, for the fields of one class only: the metadata with every non-null value of that class
 * replaced by the marker, and the replaced paths; `undefined` when the class has none (then the record is left alone and
 * its column stays `NULL`).
 */
export function eraseAuditMetadata(entityType: string, valueClass: AuditValueClass, metadata: unknown): PseudonymisedMetadata | undefined {
  const fields = AUDIT_FIELD_CLASSES[entityType]?.[valueClass];
  if (fields === undefined || !isObject(metadata) || !isObject(metadata['changes'])) return undefined;
  const changes: Record<string, unknown> = { ...metadata['changes'] };
  const paths: string[] = [];
  for (const field of fields) {
    const change = changes[field];
    if (!isObject(change)) continue;
    const replaced: Record<string, unknown> = { ...change };
    for (const side of ['from', 'to'] as const) {
      if (!Object.hasOwn(change, side)) continue;
      const value = change[side];
      if (value === null || value === AUDIT_MARKER) continue;
      replaced[side] = AUDIT_MARKER;
      paths.push(`changes.${field}.${side}`);
    }
    changes[field] = replaced;
  }
  if (paths.length === 0) return undefined;
  return { metadata: { ...metadata, changes }, paths };
}
