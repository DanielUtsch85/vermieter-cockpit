import { describe, expect, it } from 'vitest';
import { PARTY_FIELDS } from '../party/index.js';
import {
  AUDIT_CONTACT_YEARS,
  AUDIT_FIELD_CLASSES,
  AUDIT_MARKER,
  AUDIT_MARKER_PATTERN,
  AUDIT_PERSONAL_FIELDS,
  AUDIT_RETENTION_YEARS,
  auditClassDueFrom,
  auditContactDueFrom,
  auditDueFrom,
  auditRetentionCutoff,
  auditRetentionEndsOn,
  berlinStartOfYear,
  berlinYear,
  eraseAuditMetadata,
  isAuditClassDue,
  isAuditContactDue,
  isAuditRecordDue,
  pseudonymiseAuditMetadata,
} from './index.js';

/**
 * VC-X-24 (api-design.md §58U rules 1–3; Entscheidung des Projektinhabers, 2026-11-06): the creation year in
 * Europe/Berlin on both sides of midnight UTC, of a daylight-saving change and of 29 February; due exactly from
 * `01.01.(Y + 11) 00:00` Berlin, not one millisecond before; the marker replaces only the listed, non-null values. No
 * database. Synthetic values only.
 */
const t = (iso: string) => new Date(iso);
const ms = (d: Date, delta: number) => new Date(d.getTime() + delta);

describe('the creation year in Europe/Berlin', () => {
  it('31.12 23:30 UTC is already 1 January in Berlin: the record is of the next year', () => {
    expect(berlinYear(t('2026-12-31T23:30:00Z'))).toBe(2027);
    expect(berlinYear(t('2026-12-31T22:59:59.999Z'))).toBe(2026);
    expect(berlinYear(t('2026-12-31T23:00:00.000Z'))).toBe(2027);
  });

  it('counter-check: the same instants read in UTC give the old year (the year boundary differs between UTC and Berlin)', () => {
    expect(t('2026-12-31T23:30:00Z').getUTCFullYear()).toBe(2026);
    expect(berlinYear(t('2027-01-01T00:30:00+01:00'))).toBe(2027);
  });

  it('a daylight-saving change does not move the year; midsummer midnight lies at 22:00 UTC', () => {
    expect(berlinYear(t('2026-03-29T00:30:00Z'))).toBe(2026);
    expect(berlinYear(t('2026-10-25T01:30:00Z'))).toBe(2026);
    expect(berlinStartOfYear(2027).toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });

  it('29 February of a leap year is of that year and its retention ends on 31.12 ten years later', () => {
    const leap = t('2028-02-29T12:00:00Z');
    expect([berlinYear(leap), auditRetentionEndsOn(leap), auditDueFrom(leap).toISOString()]).toEqual([2028, '2038-12-31', '2038-12-31T23:00:00.000Z']);
    expect(isAuditRecordDue(leap, t('2038-12-31T22:59:59.999Z'))).toBe(false);
    expect(isAuditRecordDue(leap, t('2038-12-31T23:00:00.000Z'))).toBe(true);
    // 29 February 2036, inside retention: not due.
    expect(isAuditRecordDue(leap, t('2036-02-29T12:00:00Z'))).toBe(false);
  });
});

describe('ten years from the end of the creation year', () => {
  const record = t('2026-03-05T09:00:00Z');

  it('the spec example: created 2026-03-05, retention to 31.12.2036, due from 01.01.2037 00:00 Berlin', () => {
    expect(AUDIT_RETENTION_YEARS).toBe(10);
    expect([auditRetentionEndsOn(record), auditDueFrom(record).toISOString()]).toEqual(['2036-12-31', '2036-12-31T23:00:00.000Z']);
  });

  it('due exactly at 01.01.(Y + 11) 00:00 Berlin, not one millisecond before', () => {
    const due = auditDueFrom(record);
    expect(isAuditRecordDue(record, due)).toBe(true);
    expect(isAuditRecordDue(record, ms(due, -1))).toBe(false);
    expect(isAuditRecordDue(record, ms(due, 1))).toBe(true);
  });

  it('counter-check: one year early (01.01.(Y + 10)) and at the end of retention it is not due', () => {
    expect(isAuditRecordDue(record, t('2036-01-01T00:00:00+01:00'))).toBe(false);
    expect(isAuditRecordDue(record, t('2036-12-31T23:59:59.999+01:00'))).toBe(false);
  });

  it('a record written at 01.01.(Y) 00:00 Berlin exactly is of year Y; one millisecond before it is of Y − 1', () => {
    const start = berlinStartOfYear(2027);
    const now = t('2037-06-01T12:00:00Z');
    expect([berlinYear(start), isAuditRecordDue(start, now)]).toEqual([2027, false]);
    expect([berlinYear(ms(start, -1)), isAuditRecordDue(ms(start, -1), now)]).toEqual([2026, true]);
  });

  it('the record of 31.12.2026 23:30 UTC is of 2027 and due from 01.01.2038, not 2037', () => {
    const late = t('2026-12-31T23:30:00Z');
    expect([auditRetentionEndsOn(late), auditDueFrom(late).toISOString()]).toEqual(['2037-12-31', '2037-12-31T23:00:00.000Z']);
    expect(isAuditRecordDue(late, t('2037-06-01T00:00:00Z'))).toBe(false);
  });

  it('the cutoff at now is 01.01.(N − 10) 00:00 Berlin; no record written in 2026 is due before 2037', () => {
    expect(auditRetentionCutoff(t('2037-01-01T00:00:00+01:00')).toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(auditRetentionCutoff(t('2036-12-31T23:59:59.999+01:00')).toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(isAuditRecordDue(t('2026-11-06T12:00:00Z'), t('2036-12-31T22:59:59.999Z'))).toBe(false);
  });
});

describe('the marker replaces the personal values', () => {
  it('the allow-list is the seven Party fields, exactly those amend may change, and no other entity type', () => {
    expect(AUDIT_PERSONAL_FIELDS).toEqual({ Party: [...PARTY_FIELDS] });
    expect(AUDIT_MARKER).toBe('[entfernt:v1]');
    expect([AUDIT_MARKER_PATTERN.test(AUDIT_MARKER), AUDIT_MARKER_PATTERN.test('[entfernt:v2]'), AUDIT_MARKER_PATTERN.test('[entfernt]')]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('each from and to of every listed field is replaced; null stays null; the keys and field names stay', () => {
    const metadata = {
      changes: {
        displayName: { from: 'Erika Beispiel', to: 'Erika Muster' },
        firstName: { from: 'Erika', to: 'Eri' },
        lastName: { from: 'Beispiel', to: 'Muster' },
        legalName: { from: null, to: 'Beispiel GmbH (synthetisch)' },
        registrationNumber: { from: 'HRB 0000', to: null },
        email: { from: 'erika.alt@example.org', to: 'erika.neu@example.org' },
        phone: { from: '+49 30 0000000', to: '+49 30 0000001' },
      },
    };
    const copy = structuredClone(metadata);
    const result = pseudonymiseAuditMetadata('Party', metadata);
    const m = AUDIT_MARKER;
    expect(result?.metadata).toEqual({
      changes: {
        displayName: { from: m, to: m },
        firstName: { from: m, to: m },
        lastName: { from: m, to: m },
        legalName: { from: null, to: m },
        registrationNumber: { from: m, to: null },
        email: { from: m, to: m },
        phone: { from: m, to: m },
      },
    });
    expect(result?.paths).toEqual([
      'changes.displayName.from',
      'changes.displayName.to',
      'changes.firstName.from',
      'changes.firstName.to',
      'changes.lastName.from',
      'changes.lastName.to',
      'changes.legalName.to',
      'changes.registrationNumber.from',
      'changes.email.from',
      'changes.email.to',
      'changes.phone.from',
      'changes.phone.to',
    ]);
    expect(metadata).toEqual(copy);
  });

  it('a key outside the list stays as written, at every level', () => {
    const metadata = { changes: { email: { from: 'a@example.org', to: 'b@example.org', note: 'bleibt' }, status: { from: 'x', to: 'y' } }, other: 'bleibt' };
    expect(pseudonymiseAuditMetadata('Party', metadata)?.metadata).toEqual({
      changes: { email: { from: AUDIT_MARKER, to: AUDIT_MARKER, note: 'bleibt' }, status: { from: 'x', to: 'y' } },
      other: 'bleibt',
    });
  });

  it('nothing to replace: another entity type, no listed field, only null values or markers', () => {
    expect(pseudonymiseAuditMetadata('Weg', { changes: { displayName: { from: 'WEG Beispielweg 1', to: 'WEG Beispielweg 2' } } })).toBeUndefined();
    expect(pseudonymiseAuditMetadata('Loan', { changes: { notes: { from: 'Notiz', to: null } } })).toBeUndefined();
    expect(pseudonymiseAuditMetadata('Party', { changes: { email: { from: null, to: null } } })).toBeUndefined();
    expect(pseudonymiseAuditMetadata('Party', { changes: { email: { from: AUDIT_MARKER, to: AUDIT_MARKER } } })).toBeUndefined();
    expect(pseudonymiseAuditMetadata('Party', null)).toBeUndefined();
    expect(pseudonymiseAuditMetadata('Party', { changes: [] })).toBeUndefined();
  });

  it('counter-check: the same record of a Party with one value is replaced', () => {
    expect(pseudonymiseAuditMetadata('Party', { changes: { email: { from: null, to: 'c@example.org' } } })).toEqual({
      metadata: { changes: { email: { from: null, to: AUDIT_MARKER } } },
      paths: ['changes.email.to'],
    });
  });
});

/**
 * VC-X-24 Part 2 (§58U Amendment of 2026-12-27 rules 1–3 and 5; Entscheidung des Projektinhabers, 2026-12-27, Abend):
 * the two classes, the contact due date two calendar years after the change at the same Berlin wall clock (29 February
 * as 28 February; daylight saving on either side), the identity due date as before, and a hold as an input that delays
 * only the identity class.
 */
describe('two classes of personal values (Part 2)', () => {
  it('CONTACT is e-mail and phone, IDENTITY the names and the registration number; together exactly the personal fields', () => {
    expect(AUDIT_FIELD_CLASSES).toEqual({
      Party: { CONTACT: ['email', 'phone'], IDENTITY: ['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber'] },
    });
    const party = AUDIT_FIELD_CLASSES['Party'];
    expect([...(party?.CONTACT ?? []), ...(party?.IDENTITY ?? [])].sort()).toEqual([...(AUDIT_PERSONAL_FIELDS['Party'] ?? [])].sort());
    expect(AUDIT_CONTACT_YEARS).toBe(2);
  });

  it('the contact example: 2027-03-05T09:00 Berlin is due from 2029-03-05T09:00 Berlin, not one millisecond before', () => {
    const changed = t('2027-03-05T09:00:00+01:00');
    const due = auditContactDueFrom(changed);
    expect(due.toISOString()).toBe('2029-03-05T08:00:00.000Z');
    expect([isAuditContactDue(changed, ms(due, -1)), isAuditContactDue(changed, due)]).toEqual([false, true]);
  });

  it('counter-check: not two years from the end of the year, not ten years', () => {
    const changed = t('2027-03-05T09:00:00+01:00');
    expect(isAuditContactDue(changed, t('2029-03-05T09:00:00+01:00'))).toBe(true);
    expect(isAuditContactDue(changed, t('2029-12-31T12:00:00+01:00'))).toBe(true);
    expect(isAuditContactDue(changed, t('2029-03-04T23:59:59+01:00'))).toBe(false);
    expect(auditClassDueFrom('CONTACT', changed).getTime()).toBeLessThan(auditClassDueFrom('IDENTITY', changed).getTime());
  });

  it('edge case 8, the year boundary: 2026-12-31T23:30Z is contact 2029-01-01T00:30 Berlin and identity 01.01.2038 Berlin', () => {
    const late = t('2026-12-31T23:30:00Z');
    expect(auditContactDueFrom(late).toISOString()).toBe(t('2029-01-01T00:30:00+01:00').toISOString());
    expect(auditClassDueFrom('IDENTITY', late).toISOString()).toBe(berlinStartOfYear(2038).toISOString());
  });

  it('29 February: due on 28 February two years later at the same Berlin time; a leap year two years later keeps 29 February', () => {
    expect(auditContactDueFrom(t('2028-02-29T12:00:00Z')).toISOString()).toBe('2030-02-28T12:00:00.000Z');
    expect(auditContactDueFrom(t('2026-02-28T12:00:00Z')).toISOString()).toBe('2028-02-28T12:00:00.000Z');
    expect(auditContactDueFrom(t('2026-03-01T12:00:00Z')).toISOString()).toBe('2028-03-01T12:00:00.000Z');
  });

  it('the Berlin wall clock across daylight saving: summer to summer and winter to winter keep the hour, milliseconds stay', () => {
    expect(auditContactDueFrom(t('2027-07-01T10:00:00.123Z')).toISOString()).toBe('2029-07-01T10:00:00.123Z');
    expect(auditContactDueFrom(t('2027-01-15T07:00:00Z')).toISOString()).toBe('2029-01-15T07:00:00.000Z');
    // 2027-10-31 02:30 Berlin (still CEST, the change is at 03:00) is 2029-10-31 02:30 Berlin (CET).
    expect(auditContactDueFrom(t('2027-10-31T00:30:00Z')).toISOString()).toBe(t('2029-10-31T02:30:00+01:00').toISOString());
    // A wall clock that does not exist two years later (2029-03-25 02:30, the spring change) moves on by the skipped hour.
    expect(auditContactDueFrom(t('2027-03-25T02:30:00+01:00')).toISOString()).toBe(t('2029-03-25T03:30:00+02:00').toISOString());
    // A wall clock that occurs twice two years later (2029-10-28 02:30, the autumn change) is its later instant (CET).
    expect(auditContactDueFrom(t('2027-10-28T02:30:00+02:00')).toISOString()).toBe(t('2029-10-28T02:30:00+01:00').toISOString());
  });

  it('a hold delays only IDENTITY: CONTACT is due held or not; IDENTITY is due only past retention and not held', () => {
    const changed = t('2027-04-01T00:00:00Z');
    const late = t('2040-01-01T00:00:00Z');
    expect([isAuditClassDue('CONTACT', changed, late, false), isAuditClassDue('CONTACT', changed, late, true)]).toEqual([true, true]);
    expect([isAuditClassDue('IDENTITY', changed, late, false), isAuditClassDue('IDENTITY', changed, late, true)]).toEqual([true, false]);
    expect(isAuditClassDue('IDENTITY', changed, t('2037-06-01T00:00:00Z'), false)).toBe(false);
    expect(isAuditClassDue('CONTACT', changed, t('2029-03-31T00:00:00Z'), false)).toBe(false);
  });

  it('erasing one class replaces only its non-null values; the other class and null stay; nothing of a class is undefined', () => {
    const metadata = {
      changes: { displayName: { from: 'Erika Beispiel', to: 'Erika Muster' }, email: { from: null, to: 'erika@example.org' }, phone: { from: '1', to: '2' } },
    };
    const copy = structuredClone(metadata);
    const m = AUDIT_MARKER;
    expect(eraseAuditMetadata('Party', 'CONTACT', metadata)).toEqual({
      metadata: { changes: { displayName: { from: 'Erika Beispiel', to: 'Erika Muster' }, email: { from: null, to: m }, phone: { from: m, to: m } } },
      paths: ['changes.email.to', 'changes.phone.from', 'changes.phone.to'],
    });
    expect(eraseAuditMetadata('Party', 'IDENTITY', metadata)).toEqual({
      metadata: { changes: { displayName: { from: m, to: m }, email: { from: null, to: 'erika@example.org' }, phone: { from: '1', to: '2' } } },
      paths: ['changes.displayName.from', 'changes.displayName.to'],
    });
    expect(metadata).toEqual(copy);
    // Edge case 5: only displayName, no contact value.
    expect(eraseAuditMetadata('Party', 'CONTACT', { changes: { displayName: { from: 'a', to: 'b' } } })).toBeUndefined();
    // Edge case 4: null stays null, and only null is nothing to erase.
    expect(eraseAuditMetadata('Party', 'CONTACT', { changes: { email: { from: null, to: null } } })).toBeUndefined();
    expect(eraseAuditMetadata('Weg', 'IDENTITY', { changes: { displayName: { from: 'a', to: 'b' } } })).toBeUndefined();
  });
});
