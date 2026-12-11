import { describe, expect, it } from 'vitest';
import {
  COVERAGE_FILTERS,
  MRE_FILTERS,
  currentMonth,
  filterMonthItems,
  monthFilterSearch,
  monthName,
  mreMonthPagePath,
  mreStateText,
  openCounter,
  readMonthFilters,
  stepMonth,
  tenantLabels,
} from './month-overview';
import { monthTerms, TENANT, TENANT_2, TENANT_3, TENANT_4 } from './fixtures.test-support';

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

describe('§37.9 helpers (VC-X-94)', () => {
  it('readMonthFilters and monthFilterSearch round-trip the known values; unknown ones are no filter', () => {
    expect(readMonthFilters('?deckung=gedeckt&mre=nicht-faellig')).toEqual({ deckung: 'gedeckt', mre: 'nicht-faellig' });
    expect(readMonthFilters('?deckung=MATCHED&mre=paid&q=Erika')).toEqual({ deckung: undefined, mre: undefined });
    expect(monthFilterSearch({ deckung: 'ueberzahlt', mre: undefined })).toBe('?deckung=ueberzahlt');
    expect(monthFilterSearch({ deckung: undefined, mre: undefined })).toBe('');
    for (const [code] of COVERAGE_FILTERS)
      for (const [mre] of MRE_FILTERS) expect(readMonthFilters(monthFilterSearch({ deckung: code, mre }))).toEqual({ deckung: code, mre });
  });

  it('filterMonthItems: „offen“ is not MATCHED (null included); an MRE filter drops rows without MRE state; the search over names only', () => {
    const items = monthTerms().items;
    const ids = (kept: readonly (typeof items)[number][]) => kept.map((i) => `${i.mreTenantId.slice(-2)}/${i.mreRentTerm.slice(6, 8)}`);
    const none = () => undefined;
    expect(ids(filterMonthItems(items, { deckung: 'offen', mre: undefined }, '', none))).toEqual(['21/01', '20/01', '20/15', '22/01']);
    expect(ids(filterMonthItems(items, { deckung: 'gedeckt', mre: undefined }, '', none))).toEqual(['23/01']);
    expect(ids(filterMonthItems(items, { deckung: undefined, mre: 'teilweise-bezahlt' }, '', none))).toEqual(['20/01', '23/01']);
    expect(ids(filterMonthItems(items, { deckung: undefined, mre: 'bezahlt' }, '', none))).toEqual(['22/01']);
    const names = new Map([[TENANT_2, 'Erika Muster']]);
    expect(ids(filterMonthItems(items, { deckung: undefined, mre: undefined }, ' ERIKA ', (id) => names.get(id)))).toEqual(['21/01']);
    expect(filterMonthItems(items, { deckung: undefined, mre: undefined }, TENANT_2, (id) => names.get(id))).toEqual([]);
    // An item without a name never matches, not even by its ID (review of #466, C5).
    expect(filterMonthItems(items, { deckung: undefined, mre: undefined }, TENANT_3.slice(-6), (id) => names.get(id))).toEqual([]);
  });

  it('tenantLabels marks equal names and leaves out Tenants without a name', () => {
    const labels = tenantLabels([
      { id: TENANT, name: 'A', firstProperty: 'W', moreProperties: 0 },
      { id: TENANT_2, name: 'A', firstProperty: null, moreProperties: 0 },
      { id: TENANT_3, name: 'B', firstProperty: null, moreProperties: 2 },
      { id: TENANT_4, name: '', firstProperty: 'X', moreProperties: 0 },
    ]);
    expect([...labels.entries()].map(([id, l]) => [id, l.sameName])).toEqual([
      [TENANT, true],
      [TENANT_2, true],
      [TENANT_3, false],
    ]);
  });

  it('mreMonthPagePath is the pinned interface’s /<organization name>/rents/YYYY.MM under /landlord; without a name MRE’s start', () => {
    // MRE 479d0ad: RentOverview.js pushes `/${store.organization.selected.name}/rents/${store.rent.periodAsString}`,
    // Rent.js `periodAsString` is `this._period.format('YYYY.MM')`, and the landlord's base path is /landlord.
    expect(mreMonthPagePath('Mein Bestand', '2026-03')).toBe('/landlord/Mein%20Bestand/rents/2026.03');
    expect(mreMonthPagePath('a/b?c', '2027-12')).toBe('/landlord/a%2Fb%3Fc/rents/2027.12');
    expect(mreMonthPagePath(undefined, '2026-03')).toBe('/landlord');
    expect(mreMonthPagePath('', '2026-03')).toBe('/landlord');
  });

  it('mreStateText', () => {
    expect((['PAID', 'PARTIALLY_PAID', 'NOT_PAID', 'NOT_DUE'] as const).map(mreStateText)).toEqual([
      'bezahlt',
      'teilweise bezahlt',
      'nicht bezahlt',
      'noch nicht fällig',
    ]);
  });
});
