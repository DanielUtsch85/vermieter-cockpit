import { describe, expect, it } from 'vitest';
import { financialYearText, yearPeriodText } from '../ui/weg/weg-labels';
import { KAI, NORA } from '../financing/fixtures.test-support';
import { membership, MEMBERSHIP, MEMBERSHIP_2, weg } from './fixtures.test-support';
import { meaOf, meaPartOf, meaText } from './mea';
import { chooseMembership } from './membership-choice';
import { checkAmendWeg, checkCreateMembership, checkCreateWeg, EMPTY_MEMBERSHIP_FORM, wegFormOf } from './weg-draft';
import { readWegListParams, toWegApiQuery, toWegSearch } from './weg-list-params';

/** The pure parts of the area „WEG“ (VC-X-127 rules 2–5, decided question 5, edge case 3; mutations 2 and 3). */

describe('the Miteigentumsanteil (question 5, mutation 3)', () => {
  it("German notation in, the backend's decimal out: comma to point, thousands points dropped, trailing zeros dropped, never reduced", () => {
    expect(meaPartOf('125,5')).toEqual({ ok: true, part: '125.5' });
    expect(meaPartOf(' 10.000 ')).toEqual({ ok: true, part: '10000' });
    expect(meaPartOf('1.250,500')).toEqual({ ok: true, part: '1250.5' });
    expect(meaPartOf('007')).toEqual({ ok: true, part: '7' });
    expect(meaOf('50', '1000')).toBe('50/1000');
  });

  it('refuses what is no German number: a point as decimal, four decimals, a minus, zero, empty', () => {
    for (const text of ['125.5', '1,2345', '-1', '1.00', '10 000', '1.0000']) expect(meaPartOf(text), text).toEqual({ ok: false, problem: 'INVALID' });
    expect(meaPartOf('0')).toEqual({ ok: false, problem: 'NOT_POSITIVE' });
    expect(meaPartOf('0,000')).toEqual({ ok: false, problem: 'NOT_POSITIVE' });
    expect(meaPartOf('')).toEqual({ ok: false, problem: 'EMPTY' });
  });

  it('the stored "n/d" in German notation; an unreadable value as it is', () => {
    expect(meaText('125.5/10000')).toBe('125,5/10.000');
    expect(meaText('1250000/100000000')).toBe('1.250.000/100.000.000');
    expect(meaText('1/3')).toBe('1/3');
    expect(meaText('abc')).toBe('abc');
  });

  it('the membership body carries the fraction with a point; dates and sources as typed', () => {
    const checked = checkCreateMembership({
      ...EMPTY_MEMBERSHIP_FORM,
      propertyReferenceId: 'p',
      numerator: '125,5',
      denominator: '10.000',
      validFrom: '2026-01-01',
      validUntil: '2025-12-31',
    });
    expect(checked).toEqual({ ok: false, problems: ['VALID_UNTIL_BEFORE_FROM'] });
    const ok = checkCreateMembership({
      ...EMPTY_MEMBERSHIP_FORM,
      propertyReferenceId: 'p',
      numerator: '125,5',
      denominator: '10.000',
      validFrom: '2026-01-01',
    });
    expect(ok).toEqual({ ok: true, body: { propertyReferenceId: 'p', miteigentumsanteil: '125.5/10000', validFrom: '2026-01-01' } });
  });
});

describe('WEG create and amend (rules 2 and 3)', () => {
  it('create: January by default, no Verwalter and no notes left out', () => {
    expect(checkCreateWeg({ displayName: ' WEG A ', administratorPartyId: '', financialYearStartMonth: '1', notes: ' ' })).toEqual({
      ok: true,
      body: { displayName: 'WEG A', financialYearStartMonth: 1 },
    });
    expect(checkCreateWeg({ displayName: '', administratorPartyId: '', financialYearStartMonth: '13', notes: '' })).toEqual({
      ok: false,
      problems: ['NAME_MISSING', 'MONTH_INVALID'],
    });
  });

  it('amend: only the changed fields; a cleared Verwalter or notes as null', () => {
    const current = weg({ administratorPartyId: NORA, notes: 'Alt' });
    expect(checkAmendWeg(current, wegFormOf(current))).toEqual({ ok: true, body: {}, changed: [] });
    expect(checkAmendWeg(current, { ...wegFormOf(current), administratorPartyId: NORA.toUpperCase() })).toEqual({ ok: true, body: {}, changed: [] });
    expect(checkAmendWeg(current, { ...wegFormOf(current), administratorPartyId: KAI, notes: '' })).toEqual({
      ok: true,
      body: { administratorPartyId: KAI, notes: null },
      changed: ['administratorPartyId', 'notes'],
    });
  });

  it('the Wirtschaftsjahr in words and its period written out (rule 3, edge case 3)', () => {
    expect(financialYearText(1)).toBe('Januar bis Dezember');
    expect(financialYearText(7)).toBe('Juli bis Juni');
    expect(yearPeriodText(2026, 1)).toBe('01.01.2026–31.12.2026');
    expect(yearPeriodText(2026, 7)).toBe('01.07.2026–30.06.2027');
    expect(yearPeriodText(2027, 3)).toBe('01.03.2027–29.02.2028');
  });
});

describe('the list query (rule 2, mutation 2)', () => {
  it('ACTIVE unless the URL asks; the defaults stay out of the URL', () => {
    expect(toWegApiQuery(readWegListParams(''))).toEqual({ status: 'ACTIVE', page: '1', pageSize: '50' });
    expect(toWegApiQuery(readWegListParams('?status=ACTIVE,VOID'))).toEqual({ status: 'ACTIVE,VOID', page: '1', pageSize: '50' });
    expect(toWegSearch(readWegListParams('?page=1&pageSize=50&x=1'))).toBe('');
  });
});

describe('the chooser (rule 5)', () => {
  const a = membership({ validFrom: '2026-01-01', validUntil: null });
  const b = membership({ membershipId: MEMBERSHIP_2, validFrom: '2024-01-01', validUntil: '2024-12-31' });
  it("the URL's membership, else the one valid today, else the latest; none without memberships", () => {
    expect(chooseMembership([b, a], undefined, '2026-06-15')?.membershipId).toBe(MEMBERSHIP);
    expect(chooseMembership([b, a], MEMBERSHIP_2.toUpperCase(), '2026-06-15')?.membershipId).toBe(MEMBERSHIP_2);
    expect(chooseMembership([b, a], 'unknown', '2023-01-01')?.membershipId).toBe(MEMBERSHIP);
    expect(chooseMembership([b, membership({ status: 'VOID', validFrom: '2027-01-01' })], undefined, '2023-01-01')?.membershipId).toBe(MEMBERSHIP_2);
    expect(chooseMembership([], undefined, '2026-06-15')).toBeUndefined();
  });
});
