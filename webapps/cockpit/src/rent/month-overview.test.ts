import { describe, expect, it } from 'vitest';
import { currentMonth, monthName, openCounter, stepMonth } from './month-overview';
import { monthTerms } from './fixtures.test-support';

/** Issue #440 (api-design.md §37.8, decisions 4 and 6): the month, its neighbours and the counter. Synthetic data only. */
describe('the month of the overview', () => {
  it('starts with the current month in Europe/Berlin, whatever the browser zone', () => {
    expect(currentMonth(new Date('2026-12-31T22:59:59Z'))).toBe('2026-12');
    expect(currentMonth(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01');
    expect(currentMonth(new Date('2026-06-30T21:59:59Z'))).toBe('2026-06');
  });

  it('steps across the year in both directions', () => {
    expect([stepMonth('2026-12', 1), stepMonth('2027-01', -1), stepMonth('2026-05', 1), stepMonth('2026-05', -1)]).toEqual([
      '2027-01',
      '2026-12',
      '2026-06',
      '2026-04',
    ]);
  });

  it('names the month in German', () => {
    expect([monthName('2026-12'), monthName('2027-03')]).toEqual(['Dezember 2026', 'März 2027']);
  });
});

describe('the counter (decision 6)', () => {
  it('n von m Terminen offen: every item not MATCHED counts as open, a null coverage included', () => {
    expect(openCounter(monthTerms())).toBe('4 von 5 Terminen offen');
    const [first] = monthTerms().items;
    expect(openCounter(monthTerms({ items: first === undefined ? [] : [first] }))).toBe('1 von 1 Termin offen');
  });

  it('none under UNAVAILABLE (the total is unknown) and none for an empty month', () => {
    expect(openCounter(monthTerms({ mreStatus: 'UNAVAILABLE' }))).toBeUndefined();
    expect(openCounter(monthTerms({ items: [] }))).toBeUndefined();
  });
});
