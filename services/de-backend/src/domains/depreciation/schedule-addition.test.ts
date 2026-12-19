import { describe, expect, it } from 'vitest';
import type { CapitalizedItem, ItemLink } from './capitalized-item.js';
import type { ScheduleInput } from './schedule.js';
import type { ItemComponent } from './schedule-model.js';
import { A, B, C, D, W, X, acc8, acquisition, capitalized, day, kitchen, ownership } from './schedule.test-support.js';
import { amount, codes, derive, items, yearOf } from './schedule-items.test-support.js';

/**
 * VC-X-101 (api-design.md §59H; Entscheidung des Projektinhabers, 2026-12-15, 2026-12-18 and 2026-12-19): a later addition
 * to an Einbauküche, marked `role: ADDITION`, runs from January of its year `Y` with the residual value over the asset's
 * remaining months, the last month unchanged. All figures synthetic.
 */

const KITCHEN = '0000eeee-0000-4000-8000-000000000161';
const ADD_1 = '0000eeee-0000-4000-8000-000000000162';
const ADD_2 = '0000eeee-0000-4000-8000-000000000163';

const link = (item: CapitalizedItem, role: ItemLink['role'] = 'ACQUISITION_COST'): ItemLink => ({
  sourceType: item.sourceType,
  sourceId: item.sourceId,
  sourcePosition: item.sourcePosition,
  role,
});

/** An item performed (delivered and installed) on `until`; `performance: null` for none recorded. */
const piece = (id: string, date: string, amountText: string, until: string | null = date, shares?: readonly (readonly [string, string])[]) =>
  capitalized(id, date, amountText, shares, {
    taxCategory: 'OTHER_EXPENSE',
    performance: until === null ? null : { from: day(until), until: day(until) },
  });

/** A kitchen of `acquiredOn` with its own item and the additions, A 3/5 and B 2/5 from 2026-07-01 (ACC8). */
function schedule(
  acquiredOn: string,
  kitchenAmount: string,
  additions: readonly CapitalizedItem[],
  extra: Partial<ScheduleInput> = {},
  roles: readonly ItemLink['role'][] = additions.map(() => 'ADDITION'),
) {
  const own = piece(KITCHEN, acquiredOn, kitchenAmount);
  const k = kitchen({ acquiredOn: day(acquiredOn), items: [link(own), ...additions.map((a, i) => link(a, roles[i]))] });
  return derive(acc8({ asset: k, from: 2027, to: 2040, capitalizedItems: [own, ...additions], ...extra }));
}

const componentOf = (s: ReturnType<typeof schedule>, id: string) => items(s).find((c) => c.source.sourceId === id) as ItemComponent;
const byYear = (c: ItemComponent) => c.years.map((y) => [y.year, amount(y.amount)]);
/** The asset's AfA of `year` over its item components. */
const total = (s: ReturnType<typeof schedule>, year: number) =>
  items(s)
    .map((c) => c.years.find((y) => y.year === year)?.amount?.amount ?? '0.00')
    .reduce((sum, a) => sum + Math.round(Number(a) * 100), 0) / 100;
const owner = (c: ItemComponent, year: number, partyId: string) => yearOf(c, year).owners.find((o) => o.ownerPartyId === partyId);

describe('§59H: a later addition to an Einbauküche (VC-X-101)', () => {
  it('example 1: 4,000.00 + 2,000.00 over 48 months from 2033-01 = 1,500.00 a year, the last month 2036-12 unchanged', () => {
    const s = schedule('2027-01-10', '10000.00', [piece(ADD_1, '2033-01-15', '2000.00')]);
    const add = componentOf(s, ADD_1);
    expect(add.start).toMatchObject({ date: '2033-01-15', dateSource: 'PERFORMANCE_UNTIL', method: 'START_OF_YEAR', month: '2033-01', firstYearMonths: 12 });
    expect(byYear(add)).toEqual([2033, 2034, 2035, 2036].map((y) => [y, '500.00']));
    expect(add.end).toEqual({ lastYear: 2036, lastMonth: '2036-12' });
    expect(componentOf(s, KITCHEN).end).toEqual({ lastYear: 2036, lastMonth: '2036-12' });
    for (const y of [2033, 2034, 2035, 2036]) expect(total(s, y)).toBe(1500);
    expect(total(s, 2032)).toBe(1000);
    // The flag swapped (mutation 5), with R, Z, M and the rule's legalBasis (mutation 11).
    expect(add.flags).toEqual([
      {
        code: 'LATER_ADDITION_RESIDUAL_METHOD',
        details: {
          year: 2033,
          residual: { amount: '4000.00', currency: 'EUR' },
          addition: { amount: '2000.00', currency: 'EUR' },
          remainingMonths: 48,
          legalBasis: 'R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026',
        },
      },
    ]);
    // Informative: the years are CALCULATED, the owners 3/5 and 2/5 of each figure.
    expect(yearOf(add, 2033).calculationStatus).toBe('CALCULATED');
    expect([owner(add, 2033, A)?.amount?.amount, owner(add, 2033, B)?.amount?.amount]).toEqual(['300.00', '200.00']);
  });

  it('example 2: R 3,750.00, M 75; 840.00 a year 2031–2036, 210.00 in 2037, the last month 2037-03; R + Z = 5,250.00', () => {
    const s = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00')]);
    const add = componentOf(s, ADD_1);
    expect(byYear(add)).toEqual([...[2031, 2032, 2033, 2034, 2035, 2036].map((y) => [y, '240.00']), [2037, '60.00']]);
    for (const y of [2031, 2032, 2033, 2034, 2035, 2036]) expect(total(s, y)).toBe(840);
    expect(total(s, 2037)).toBe(210);
    expect(add.end?.lastMonth).toBe('2037-03');
    const fromY = [2031, 2032, 2033, 2034, 2035, 2036, 2037].reduce((sum, y) => sum + total(s, y), 0);
    expect(fromY).toBeCloseTo(5250, 6);
    expect(add.flags[0]?.details).toMatchObject({ residual: { amount: '3750.00' }, remainingMonths: 75 });
  });

  it('example 3: installed 2033-10-15, the whole year 2033 from January, the same figures as example 1 (mutation 3)', () => {
    const s = schedule('2027-01-10', '10000.00', [piece(ADD_1, '2033-10-15', '2000.00')]);
    expect(byYear(componentOf(s, ADD_1))).toEqual([2033, 2034, 2035, 2036].map((y) => [y, '500.00']));
    expect(total(s, 2033)).toBe(1500);
    expect(yearOf(componentOf(s, ADD_1), 2033).months).toBe(12);
  });

  it('installed 2031-02-01, and invoiced in January for a February installation: in scope from January', () => {
    const feb = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-02-01', '1500.00')]);
    expect(total(feb, 2031)).toBe(840);
    const invoicedJan = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-20', '1500.00', '2031-02-03')]);
    expect(componentOf(invoicedJan, ADD_1).start).toMatchObject({ date: '2031-02-03', dateSource: 'PERFORMANCE_UNTIL', month: '2031-01' });
    expect(total(invoicedJan, 2031)).toBe(840);
  });

  it('the performance decides over the item’s date, both directions (mutation 8); across a year end its end decides', () => {
    const earlier = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2032-01-05', '1500.00', '2031-12-20')]);
    expect(componentOf(earlier, ADD_1).start.month).toBe('2031-01');
    const later = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-12-20', '1500.00', '2032-01-05')]);
    expect(componentOf(later, ADD_1).start.month).toBe('2032-01');
    const across = capitalized(ADD_1, '2031-12-15', '1500.00', undefined, {
      taxCategory: 'OTHER_EXPENSE',
      performance: { from: day('2031-12-15'), until: day('2032-01-10') },
    });
    const s = schedule('2027-04-20', '6000.00', [across]);
    expect(componentOf(s, ADD_1).start).toMatchObject({ date: '2032-01-10', month: '2032-01' });
    expect(componentOf(s, ADD_1).flags.find((f) => f.code === 'LATER_ADDITION_RESIDUAL_METHOD')?.details).toMatchObject({ year: 2032, remainingMonths: 63 });
  });

  it('no performance recorded: the item’s date, with the open ADDITION_PERFORMANCE_DATE_MISSING (mutation 9)', () => {
    const s = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00', null)]);
    const add = componentOf(s, ADD_1);
    expect(add.start).toMatchObject({ date: '2031-01-08', dateSource: 'ITEM_DATE', month: '2031-01' });
    expect(add.flags.find((f) => f.code === 'ADDITION_PERFORMANCE_DATE_MISSING')?.details).toEqual({
      itemId: `TRANSACTION_SPLIT:${ADD_1}`,
      date: '2031-01-08',
    });
    expect(yearOf(add, 2031).calculationStatus).toBe('PROVISIONAL');
    expect(s.review.open.map((o) => o.code)).toContain('ADDITION_PERFORMANCE_DATE_MISSING');
    expect(total(s, 2031)).toBe(840);
  });

  it('rule 1 is judged on read: acquiredOn moved into the addition’s year makes it acquisition cost; a later year moves Y (mutation 10)', () => {
    const add = piece(ADD_1, '2031-01-08', '1500.00');
    const moved = schedule('2031-01-02', '6000.00', [add]);
    const c = componentOf(moved, ADD_1);
    expect(c.start).toMatchObject({ dateSource: 'ACQUIRED_ON', method: 'MONTH_OF_ACQUISITION', month: '2031-01' });
    expect(codes(c.flags)).toEqual([]);
    const march = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00', '2031-03-10')]);
    expect(total(march, 2031)).toBe(840);
    const next = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00', '2032-02-01')]);
    expect(componentOf(next, ADD_1).start.month).toBe('2032-01');
  });

  it('the other items’ series are unchanged, and no addition gets a series of its own (mutations 1, 2, 4, 6)', () => {
    const s = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00')]);
    const plain = schedule('2027-04-20', '6000.00', []);
    expect(byYear(componentOf(s, KITCHEN))).toEqual(byYear(componentOf(plain, KITCHEN)));
    // Z / M from January of Y: 1,500.00 / 75 × 12 = 240.00; never 1,500.00 / 120 × 12 (an own series) or / 74.
    expect(amount(yearOf(componentOf(s, ADD_1), 2031).amount)).toBe('240.00');
  });

  it('two additions in one year form one Z whatever their months; an addition in a later year starts from that year’s R and M', () => {
    const one = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-03-01', '1000.00'), piece(ADD_2, '2031-11-20', '500.00')]);
    expect(total(one, 2031)).toBe(840);
    expect(componentOf(one, ADD_2).start.month).toBe('2031-01');
    const two = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00'), piece(ADD_2, '2033-05-02', '765.00')]);
    const second = componentOf(two, ADD_2);
    // R on 2033-01-01: the kitchen's 2,550.00 and the first addition's 1,020.00 left; M 120 − 69 = 51.
    expect(second.flags[0]?.details).toMatchObject({ year: 2033, residual: { amount: '3570.00' }, remainingMonths: 51 });
    expect(amount(yearOf(second, 2033).amount)).toBe('180.00');
    expect(second.end?.lastMonth).toBe('2037-03');
    const fromY = [2033, 2034, 2035, 2036, 2037].reduce((sum, y) => sum + total(two, y), 0);
    expect(fromY).toBeCloseTo(3570 + 765, 6);
  });

  it('M ≤ 0: after exhaustion computed as before, LATER_ITEM_TO_VERIFY and the informative ADDITION_AFTER_EXHAUSTION', () => {
    const s = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2038-02-01', '500.00')]);
    const c = componentOf(s, ADD_1);
    expect(c.start).toMatchObject({ dateSource: 'ACQUIRED_ON', month: '2027-04' });
    expect(c.flags).toEqual([
      { code: 'ADDITION_AFTER_EXHAUSTION', details: { year: 2038, lastMonth: '2037-03' } },
      { code: 'LATER_ITEM_TO_VERIFY', details: { date: '2038-02-01', acquiredOn: '2027-04-20' } },
    ]);
  });

  it('exactly M = 0 (Y right after the last month): LATER_ITEM_TO_VERIFY and ADDITION_AFTER_EXHAUSTION (review, mutation `> 0` → `>= 0`)', () => {
    const s = schedule('2027-01-20', '6000.00', [piece(ADD_1, '2037-02-01', '500.00')]);
    const c = componentOf(s, ADD_1);
    expect(c.start).toMatchObject({ dateSource: 'ACQUIRED_ON', month: '2027-01' });
    expect(c.flags).toEqual([
      { code: 'ADDITION_AFTER_EXHAUSTION', details: { year: 2037, lastMonth: '2036-12' } },
      { code: 'LATER_ITEM_TO_VERIFY', details: { date: '2037-02-01', acquiredOn: '2027-01-20' } },
    ]);
  });

  it('R not computable: the owner’s years from Y are NOT_CALCULABLE (ADDITION_RESIDUAL_NOT_CALCULABLE); LATER_ITEM_TO_VERIFY stays', () => {
    const own = capitalized(KITCHEN, '2027-04-20', '6000.00', undefined, { taxCategory: 'OTHER_EXPENSE', reviewState: 'NEEDS_REVIEW' });
    const add = piece(ADD_1, '2031-01-08', '1500.00');
    const k = kitchen({ items: [link(own), link(add, 'ADDITION')] });
    const s = derive(acc8({ asset: k, from: 2027, to: 2040, capitalizedItems: [own, add] }));
    const c = componentOf(s, ADD_1);
    expect(codes(c.flags)).toEqual(['LATER_ITEM_TO_VERIFY']);
    expect(yearOf(c, 2031).calculationStatus).toBe('NOT_CALCULABLE');
    expect(owner(c, 2031, A)?.reasons).toEqual([{ code: 'ADDITION_RESIDUAL_NOT_CALCULABLE', details: { year: 2031, ownerPartyId: A } }]);
  });

  it('a later item without role ADDITION keeps §59B’s series and LATER_ITEM_TO_VERIFY', () => {
    const s = schedule('2027-04-20', '6000.00', [piece(ADD_1, '2031-01-08', '1500.00')], {}, ['ACQUISITION_COST']);
    const c = componentOf(s, ADD_1);
    expect(c.start).toMatchObject({ dateSource: 'ACQUIRED_ON', month: '2027-04' });
    expect(codes(c.flags)).toEqual(['LATER_ITEM_TO_VERIFY']);
  });

  it('an owner who joined between acquiredOn and 1 January of Y: R 0 and Z / M from January, no flag', () => {
    const ownerships = [
      ownership(A, '3/5', '2026-07-01', null, W),
      ownership(B, '2/5', '2026-07-01', '2028-12-31', W),
      ownership(C, '2/5', '2029-01-01', null, X),
    ];
    const acquisitions = [
      acquisition({ acquiredShare: { numerator: 1, denominator: 1 } }),
      acquisition({ id: X, contractDate: day('2028-11-01'), economicTransferDate: day('2029-01-01'), sellerPartyIds: [B] }),
    ];
    const add = piece(ADD_1, '2031-01-08', '1500.00', '2031-01-08', [
      [A, '3/5'],
      [C, '2/5'],
    ]);
    const s = schedule('2027-04-20', '6000.00', [add], { ownerships, acquisitions });
    const c = componentOf(s, ADD_1);
    // C: 600.00 / 75 × 12 = 96.00 from 2031-01.
    expect(owner(c, 2031, C)).toMatchObject({ months: 12, amount: { amount: '96.00' }, calculationStatus: 'CALCULATED', flags: [] });
  });

  it('an owner whose tenure begins exactly on 1 January of Y: from January, no flag, CALCULATED (review, mutation `>` → `>=`)', () => {
    const ownerships = [
      ownership(A, '3/5', '2026-07-01', null, W),
      ownership(B, '2/5', '2026-07-01', '2030-12-31', W),
      ownership(C, '2/5', '2031-01-01', null, X),
    ];
    const acquisitions = [
      acquisition({ acquiredShare: { numerator: 1, denominator: 1 } }),
      acquisition({ id: X, contractDate: day('2030-11-01'), economicTransferDate: day('2031-01-01'), sellerPartyIds: [B] }),
    ];
    const add = piece(ADD_1, '2031-10-08', '1500.00', '2031-10-08', [
      [A, '3/5'],
      [C, '2/5'],
    ]);
    const s = schedule('2027-04-20', '6000.00', [add], { ownerships, acquisitions });
    const c = componentOf(s, ADD_1);
    expect(owner(c, 2031, C)).toMatchObject({ months: 12, amount: { amount: '96.00' }, calculationStatus: 'CALCULATED', flags: [] });
    expect(owner(c, 2031, B)).toBeUndefined();
  });

  describe('an owner whose tenure begins within Y (rule 2a; Entscheidung des Projektinhabers, 2026-12-19)', () => {
    const sale = (seller: string, buyer: string, on: string) =>
      acquisition({
        id: X,
        contractDate: day('2031-05-01'),
        economicTransferDate: day(on),
        sellerPartyIds: [seller],
        acquiredShare: { numerator: 2, denominator: 5 },
      });
    const before = (on: string) => {
      const until = `${on.slice(0, 4)}-${on.slice(5, 7) === '07' ? '06-30' : '10-31'}`;
      return [ownership(A, '3/5', '2026-07-01', null, W), ownership(B, '2/5', '2026-07-01', until, W), ownership(C, '2/5', on, null, X)];
    };

    it('B sells to C on 2031-07-01, the addition 2031-10-08: A from January, C from July to 2037-03 with the open flag, only C PROVISIONAL (mutations 12, 13)', () => {
      const add = piece(ADD_1, '2031-10-08', '1500.00', '2031-10-08', [
        [A, '3/5'],
        [C, '2/5'],
      ]);
      const s = schedule('2027-04-20', '6000.00', [add], { ownerships: before('2031-07-01'), acquisitions: [acquisition(), sale(B, C, '2031-07-01')] });
      const c = componentOf(s, ADD_1);
      // A: 900.00 / 75 a month = 144.00 a year; C: 600.00 / 69 from 2031-07, six months = 52.17.
      expect(owner(c, 2031, A)).toMatchObject({ months: 12, amount: { amount: '144.00' }, calculationStatus: 'CALCULATED', flags: [] });
      expect(owner(c, 2031, C)).toMatchObject({ months: 6, amount: { amount: '52.17' }, calculationStatus: 'PROVISIONAL' });
      expect(owner(c, 2031, C)?.flags).toEqual([
        { code: 'ADDITION_OWNER_START_TO_VERIFY', details: { year: 2031, ownerStart: '2031-07-01', ownerPartyId: C } },
      ]);
      expect(owner(c, 2032, C)?.calculationStatus).toBe('PROVISIONAL');
      expect(owner(c, 2032, A)?.calculationStatus).toBe('CALCULATED');
      expect(c.end?.lastMonth).toBe('2037-03');
      const cTotal = c.years.reduce((sum, y) => sum + Math.round(Number(y.owners.find((o) => o.ownerPartyId === C)?.amount?.amount ?? '0') * 100), 0);
      expect(cTotal).toBe(60000);
      expect(s.review.open.map((o) => o.code)).toContain('ADDITION_OWNER_START_TO_VERIFY');
    });

    it('invoiced before the sale (2031-06-20), performed after it (2031-10-08): parts on the owners at the decisive date, B none, C from July with the open flag (review)', () => {
      const add = piece(ADD_1, '2031-06-20', '1500.00', '2031-10-08', [
        [A, '3/5'],
        [B, '2/5'],
      ]);
      const s = schedule('2027-04-20', '6000.00', [add], { ownerships: before('2031-07-01'), acquisitions: [acquisition(), sale(B, C, '2031-07-01')] });
      const c = componentOf(s, ADD_1);
      expect(c.owners.map((o) => o.ownerPartyId).sort()).toEqual([A, C].sort());
      expect(owner(c, 2031, B)).toBeUndefined();
      expect(owner(c, 2031, A)).toMatchObject({ months: 12, amount: { amount: '144.00' }, calculationStatus: 'CALCULATED', flags: [] });
      expect(owner(c, 2031, C)).toMatchObject({ months: 6, amount: { amount: '52.17' }, calculationStatus: 'PROVISIONAL' });
      expect(codes(owner(c, 2031, C)?.flags ?? [])).toEqual(['ADDITION_OWNER_START_TO_VERIFY']);
      expect(codes(c.flags)).not.toContain('CAPITALIZED_ITEM_NOT_OWNED');
    });

    it('C joins only after the addition (2031-11-01): no part of Z; A and B from January', () => {
      const add = piece(ADD_1, '2031-10-08', '1500.00');
      const s = schedule('2027-04-20', '6000.00', [add], { ownerships: before('2031-11-01'), acquisitions: [acquisition(), sale(B, C, '2031-11-01')] });
      const c = componentOf(s, ADD_1);
      expect(c.owners.map((o) => o.ownerPartyId).sort()).toEqual([A, B].sort());
      expect(owner(c, 2031, A)).toMatchObject({ months: 12, amount: { amount: '144.00' } });
      expect(owner(c, 2031, B)).toMatchObject({
        months: 10,
        flags: expect.not.arrayContaining([expect.objectContaining({ code: 'ADDITION_OWNER_START_TO_VERIFY' })]),
      });
    });

    it('two owners since January and one from July: two parts from January, one from July, all to the same last month', () => {
      const ownerships = [
        ownership(A, '2/5', '2026-07-01', null, W),
        ownership(D, '1/5', '2026-07-01', null, W),
        ownership(B, '2/5', '2026-07-01', '2031-06-30', W),
        ownership(C, '2/5', '2031-07-01', null, X),
      ];
      const add = piece(ADD_1, '2031-10-08', '1500.00', '2031-10-08', [
        [A, '2/5'],
        [D, '1/5'],
        [C, '2/5'],
      ]);
      const s = schedule('2027-04-20', '6000.00', [add], { ownerships, acquisitions: [acquisition(), sale(B, C, '2031-07-01')] });
      const c = componentOf(s, ADD_1);
      expect([owner(c, 2031, A)?.months, owner(c, 2031, D)?.months, owner(c, 2031, C)?.months]).toEqual([12, 12, 6]);
      expect([A, D].map((p) => owner(c, 2031, p)?.flags)).toEqual([[], []]);
      expect(codes(owner(c, 2031, C)?.flags ?? [])).toEqual(['ADDITION_OWNER_START_TO_VERIFY']);
      for (const p of [A, D, C]) expect(owner(c, 2037, p)?.months).toBe(3);
    });
  });

  it('property: for additions in scope the months from Y sum to R + Z per owner part, and the last month stays (rule 2)', () => {
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    let checked = 0;
    for (let run = 0; run < 25; run++) {
      const years = 5 + next(10);
      const startYear = 2027 + next(3);
      const acquiredOn = `${startYear}-${String(1 + next(12)).padStart(2, '0')}-10`;
      const y = startYear + 1 + next(years - 1);
      const date = `${y}-${String(1 + next(12)).padStart(2, '0')}-05`;
      const kitchenCents = 100000 + next(900000);
      const addCents = 5000 + next(300000);
      const own = piece(KITCHEN, acquiredOn, (kitchenCents / 100).toFixed(2));
      const add = piece(ADD_1, date, (addCents / 100).toFixed(2));
      const k = kitchen({ acquiredOn: day(acquiredOn), usefulLifeYears: years, items: [link(own), link(add, 'ADDITION')] });
      const s = derive(acc8({ asset: k, from: startYear, to: startYear + years + 1, capitalizedItems: [own, add] }));
      const c = componentOf(s, ADD_1);
      const kc = componentOf(s, KITCHEN);
      const lastMonth = kc.end?.lastMonth;
      if (c.flags.some((f) => f.code === 'ADDITION_AFTER_EXHAUSTION')) continue;
      expect(c.end?.lastMonth).toBe(lastMonth);
      for (const party of [A, B]) {
        const cents = (comp: ItemComponent, from: number) =>
          comp.years
            .filter((yy) => yy.year >= from)
            .reduce((sum, yy) => sum + Math.round(Number(yy.owners.find((o) => o.ownerPartyId === party)?.amount?.amount ?? '0') * 100), 0);
        const residualKitchen = Math.round(Number(yearOf(kc, y - 1).owners.find((o) => o.ownerPartyId === party)?.residualValue?.amount) * 100);
        const z = Math.round(Number(c.owners.find((o) => o.ownerPartyId === party)?.basis.amount) * 100);
        expect(cents(kc, y) + cents(c, y)).toBe(residualKitchen + z);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(15);
  });
});
