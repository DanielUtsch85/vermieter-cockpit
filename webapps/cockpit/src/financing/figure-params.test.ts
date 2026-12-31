import { describe, expect, it } from 'vitest';
import { asOfSearch, berlinToday, entriesInYear, neighbourYear, planRowsInYear, readAsOf, readPlanYear, readYear, stepYear, yearSearch } from './figure-params';
import { checkStatement, EMPTY_STATEMENT_FORM } from './statement-draft';

/**
 * The day and year of the financing figures in the URL, today as a business date in Berlin, and „Bankbestätigung
 * erfassen“ as a pure function (Issue #409, step F2; api-design.md §41.6; ui-guide.md §5.2). Synthetic values only.
 */

describe('the day and the year in the URL', () => {
  it('stichtag is read as given and trimmed; empty or missing is the server today', () => {
    expect(readAsOf('?stichtag=2027-03-15')).toBe('2027-03-15');
    expect(readAsOf('?stichtag=%202027-03-15%20')).toBe('2027-03-15');
    expect(readAsOf('?stichtag=')).toBeUndefined();
    expect(readAsOf('')).toBeUndefined();
    // Not judged here: the backend refuses what it cannot read (field asOf).
    expect(readAsOf('?stichtag=15.03.2027')).toBe('15.03.2027');
    expect(asOfSearch('2027-03-15')).toBe('?stichtag=2027-03-15');
    expect(asOfSearch('  ')).toBe('');
  });

  it('jahr is read as given, else the current year in Berlin; the steps stay within 2000 to 2100', () => {
    const now = new Date('2027-06-15T10:00:00.000Z');
    expect(readYear('?jahr=2026', now)).toBe('2026');
    expect(readYear('', now)).toBe('2027');
    expect(readYear('?jahr=', now)).toBe('2027');
    expect(yearSearch('2026')).toBe('?jahr=2026');
    expect(stepYear('2027', -1)).toBe('2026');
    expect(stepYear('2027', 1)).toBe('2028');
    expect(stepYear('2000', -1)).toBeUndefined();
    expect(stepYear('2100', 1)).toBeUndefined();
    expect(stepYear('20x7', 1)).toBeUndefined();
  });

  it('today is the calendar day in Berlin, never the UTC day of toISOString', () => {
    // 23:30 UTC on 31 December is 00:30 on 1 January in Berlin (winter, UTC+1).
    expect(berlinToday(new Date('2027-12-31T23:30:00.000Z'))).toBe('2028-01-01');
    // 22:30 UTC in summer is 00:30 the next day (UTC+2).
    expect(berlinToday(new Date('2027-06-30T22:30:00.000Z'))).toBe('2027-07-01');
    expect(berlinToday(new Date('2027-06-30T21:59:00.000Z'))).toBe('2027-06-30');
    expect(readYear('', new Date('2027-12-31T23:30:00.000Z'))).toBe('2028');
  });
});

describe('the year of the plan (Entscheidung des Projektinhabers, 2026-12-06, zu #414 Frage 2)', () => {
  it('a four-digit jahr is taken; none is the current year in Berlin; anything else is named and replaced by it', () => {
    const now = new Date('2027-12-31T23:30:00.000Z');
    expect(readPlanYear('?jahr=2031', now)).toEqual({ year: '2031', invalid: undefined });
    expect(readPlanYear('', now)).toEqual({ year: '2028', invalid: undefined });
    expect(readPlanYear('?jahr=27', now)).toEqual({ year: '2028', invalid: '27' });
    expect(neighbourYear('2027', -1)).toBe('2026');
    expect(neighbourYear('2099', 1)).toBe('2100');
    expect(neighbourYear('9999', 1)).toBeUndefined();
  });

  it('entries by the text of their due date: only that year, not the years before or after', () => {
    const entries = ['2026-12-31', '2027-01-01', '2027-12-31', '2028-01-01'].map((paymentDate) => ({ paymentDate }));
    expect(entriesInYear(entries, '2027').map((e) => e.paymentDate)).toEqual(['2027-01-01', '2027-12-31']);
    expect(entriesInYear(entries, '2029')).toEqual([]);
  });
});

describe('„Bankbestätigung erfassen“ (api-design.md §41.6)', () => {
  const form = { statementDate: '2027-02-28', balance: '180.000,00', source: '  Jahreskontoauszug 2027  ', notes: '' };

  it('the minimal body: day, balance as the API decimal string, trimmed source; notes only when given', () => {
    expect(checkStatement(form)).toEqual({
      ok: true,
      body: { statementDate: '2027-02-28', balance: { amount: '180000.00', currency: 'EUR' }, source: 'Jahreskontoauszug 2027' },
    });
    expect(checkStatement({ ...form, notes: ' Brief vom Kundenservice ' })).toMatchObject({ ok: true, body: { notes: 'Brief vom Kundenservice' } });
  });

  it('0 is a valid balance; 18 integer digits stay exact', () => {
    expect(checkStatement({ ...form, balance: '0' })).toMatchObject({ ok: true, body: { balance: { amount: '0.00' } } });
    expect(checkStatement({ ...form, balance: '123456789012345678,99' })).toMatchObject({ ok: true, body: { balance: { amount: '123456789012345678.99' } } });
  });

  it('every problem the form can know, and nothing to send', () => {
    expect(checkStatement(EMPTY_STATEMENT_FORM)).toEqual({ ok: false, problems: ['DATE_MISSING', 'BALANCE_MISSING', 'SOURCE_MISSING'] });
    expect(checkStatement({ ...form, balance: '-1,00' })).toEqual({ ok: false, problems: ['BALANCE_NEGATIVE'] });
    expect(checkStatement({ ...form, balance: '1.234' })).toEqual({ ok: false, problems: ['BALANCE_INVALID'] });
    expect(checkStatement({ ...form, balance: '1,001' })).toEqual({ ok: false, problems: ['BALANCE_INVALID'] });
    expect(checkStatement({ ...form, statementDate: '28.02.2027' })).toEqual({ ok: false, problems: ['DATE_MISSING'] });
    expect(checkStatement({ ...form, source: 'x'.repeat(200) })).toMatchObject({ ok: true });
    expect(checkStatement({ ...form, source: 'x'.repeat(201) })).toEqual({ ok: false, problems: ['SOURCE_TOO_LONG'] });
    expect(checkStatement({ ...form, notes: 'x'.repeat(2000) })).toMatchObject({ ok: true });
    expect(checkStatement({ ...form, notes: 'x'.repeat(2001) })).toEqual({ ok: false, problems: ['NOTES_TOO_LONG'] });
  });
});

describe('VC-X-164 rule 2: the rows of the plan in one year', () => {
  const entry = (paymentDate: string) => ({ paymentDate });
  const special = (bookingDate: string) => ({ bookingDate });
  const shown = (rows: ReturnType<typeof planRowsInYear<{ paymentDate: string }, { bookingDate: string }>>) =>
    rows.map((row) => (row.kind === 'INSTALMENT' ? `R ${row.entry.paymentDate}` : `S ${row.special.bookingDate}`));

  it('by date, a special repayment on an entry’s date after that entry; before the first and after the last kept', () => {
    const entries = [entry('2027-01-31'), entry('2027-02-28'), entry('2027-03-31')];
    const specials = [special('2027-01-10'), special('2027-02-15'), special('2027-02-28'), special('2027-04-02')];
    expect(shown(planRowsInYear(entries, specials, '2027'))).toEqual([
      'S 2027-01-10',
      'R 2027-01-31',
      'S 2027-02-15',
      'R 2027-02-28',
      'S 2027-02-28',
      'R 2027-03-31',
      'S 2027-04-02',
    ]);
  });

  it('only the year’s: entries by their due date, special repayments by their booking date; a year with neither has no rows', () => {
    const entries = [entry('2026-12-31'), entry('2027-01-31')];
    const specials = [special('2026-12-31'), special('2027-01-05')];
    expect(shown(planRowsInYear(entries, specials, '2026'))).toEqual(['R 2026-12-31', 'S 2026-12-31']);
    expect(shown(planRowsInYear(entries, specials, '2027'))).toEqual(['S 2027-01-05', 'R 2027-01-31']);
    expect(planRowsInYear(entries, specials, '2028')).toEqual([]);
    expect(shown(planRowsInYear([], [special('2027-06-01')], '2027'))).toEqual(['S 2027-06-01']);
  });
});
