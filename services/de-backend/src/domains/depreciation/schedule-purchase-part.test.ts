import { describe, expect, it } from 'vitest';
import { centsOf, type Money } from '../../shared/index.js';
import type { CapitalizedItem, ItemLink } from './capitalized-item.js';
import { DE_RECORDING_STAGES_V1, DE_RECORDING_STAGES_V2 } from './rules/de-recording-stages.js';
import { yearStages } from './recording-stage.js';
import type { ItemComponent, PurchasePartComponent, ScheduleAcquisition, ScheduleInput } from './schedule-model.js';
import { A, B, C, D, W, X, Y, acc8, acquisition, capitalized, day, eur, kitchen, ownership } from './schedule.test-support.js';
import { codes, derive, items } from './schedule-items.test-support.js';
import { readOf } from './version.test-support.js';
import { ADD, link, own, ownersBC, part, sale } from './schedule-purchase-part.test-support.js';

/**
 * §59J (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22): a buyer's purchase part of a separate asset from the
 * land/building allocation. The S-F1 case of the tax research: ACC8's kitchen (A 3/5, B 2/5, 10 years from 2027-04, so
 * its last month is 2037-03); B sells 2/5 to C with economic transfer on 2031-07-01, and C's allocation assigns 600.00 of
 * the price to C's part of the kitchen with a remaining life of 54 months. All figures synthetic.
 */
function schedule(extra: Partial<ScheduleInput> = {}, itemsOf: readonly CapitalizedItem[] = [own], roles: readonly ItemLink['role'][] = []) {
  const k = kitchen({ items: itemsOf.map((i, n) => link(i, roles[n] ?? 'ACQUISITION_COST')) });
  return derive(
    acc8({ asset: k, from: 2027, to: 2040, capitalizedItems: [...itemsOf], acquisitions: [acquisition(), sale()], ownerships: ownersBC, ...extra }),
  );
}
const parts = (s: ReturnType<typeof schedule>) => s.components.filter((c): c is PurchasePartComponent => c.kind === 'PURCHASE_PART');
const partOf = (s: ReturnType<typeof schedule>) => parts(s)[0] as PurchasePartComponent;
const yearAmount = (c: { years: readonly { year: number; amount: Money | null }[] }, year: number) =>
  c.years.find((y) => y.year === year)?.amount?.amount ?? null;
const sumCents = (c: PurchasePartComponent, party?: string) =>
  c.years.reduce(
    (s, y) => s + (party === undefined ? centsOf(y.amount as Money) : centsOf(y.owners.find((o) => o.ownerPartyId === party)?.amount ?? eur('0'))),
    0n,
  );

describe('§59J: the purchase part of a separate asset (VC-X-114)', () => {
  it("the research's control case: 600.00 from 2031-07, 600 × 6/54 = 66.67 in 2031, 11.11… a month, ends 2035-12, the whole basis", () => {
    const c = partOf(schedule());
    expect(c).toMatchObject({
      componentId: `PURCHASE_PART:${X}`,
      kind: 'PURCHASE_PART',
      acquisitionId: X,
      status: 'COMPUTABLE',
      basis: { amount: { amount: '600.00' }, allocatedAmount: { amount: '600.00' }, amountUsed: 'SHARE_OF_PRICE_AND_COSTS_IN_BASIS' },
      start: { date: '2031-07-01', dateSource: 'ECONOMIC_TRANSFER_DATE', method: 'MONTH_OF_ACQUISITION', month: '2031-07', firstYearMonths: 6 },
      rate: { kind: 'REMAINING_USEFUL_LIFE', rate: '12/54', ratePercent: '22.2222', usefulLifeYears: null, legalBasis: '§ 7 Abs. 1 EStG' },
      remainingUsefulLife: { months: 54, display: { years: 4, months: 6 }, assetRemainingMonths: 69 },
      end: { lastYear: 2035, lastMonth: '2035-12' },
      notOwned: null,
    });
    expect([2031, 2032, 2033, 2034, 2035].map((y) => yearAmount(c, y))).toEqual(['66.67', '133.33', '133.33', '133.34', '133.33']);
    expect(c.years.find((y) => y.year === 2031)?.months).toBe(6);
    expect(sumCents(c)).toBe(60000n);
    // Only the buyer owns it (P8-D8): C alone, by acquired share; A and the seller B have no part (mutation 4).
    expect(c.owners.map((o) => [o.ownerPartyId, o.basis.amount, o.firstMonth])).toEqual([[C, '600.00', '2031-07']]);
  });

  it('the remaining life read as years (54 years) or the asset’s 10 years would give other figures (mutation 6)', () => {
    // 54 months: 133.33 in a full year; 1/10 of 600.00 would be 60.00, 1/54 of 600.00 a year 11.11.
    const full = yearAmount(partOf(schedule()), 2032);
    expect(full).toBe('133.33');
    expect(full).not.toBe('60.00');
    expect(full).not.toBe('11.11');
  });

  it('the start is the buyer’s month of economic transfer, not acquiredOn (mutation 5); without one not computed', () => {
    const c = partOf(schedule());
    expect(c.years[0]?.year).toBe(2031);
    expect(yearAmount(c, 2027)).toBeNull();
    const missing = partOf(schedule({ acquisitions: [acquisition(), sale({ economicTransferDate: null })] }));
    expect(missing.status).toBe('NOT_COMPUTABLE');
    expect(codes(missing.reasons)).toContain('TRANSFER_DATE_MISSING');
  });

  it('the costs in the basis are shared by the building’s formula: (100,000 + 5,000) × 600 / 100,000 = 630.00 (mutation 3)', () => {
    const tax = {
      id: '0000ffff-0000-4000-8000-000000000091',
      category: 'REAL_ESTATE_TRANSFER_TAX',
      amount: eur('5000.00'),
      paymentStatus: 'PAID' as const,
      classification: null,
    };
    const c = partOf(schedule({ acquisitions: [acquisition(), sale({ costs: [tax] })] }));
    expect(c.basis.amount?.amount).toBe('630.00');
    expect(sumCents(c)).toBe(63000n);
    // One cent of the price: (100,000.00 + 5,000.00) × 600.01 / 100,000.00 = 630.0105 → 630.01, half-up once.
    const odd = partOf(schedule({ acquisitions: [acquisition(), sale({ costs: [tax] }, [part('600.01')], '79399.99')] }));
    expect(odd.basis.amount?.amount).toBe('630.01');
  });

  it('two buyers by acquired share (§28.1A): C held 1/5 and buys 1/5, D buys 1/5: 1/2 each, not 2/3 and 1/3 on the date (mutation 4)', () => {
    const ownerships = [
      ownership(A, '2/5', '2026-07-01', null, W),
      ownership(C, '1/5', '2026-07-01', null, W),
      ownership(B, '2/5', '2026-07-01', '2031-06-30', W),
      ownership(C, '1/5', '2031-07-01', null, X),
      ownership(D, '1/5', '2031-07-01', null, X),
    ];
    const c = partOf(schedule({ ownerships, acquisitions: [acquisition(), sale({ sellerPartyIds: [B] }, [part('601.00')], '79399.00')] }));
    expect(c.owners.map((o) => [o.ownerPartyId, o.basis.amount]).sort()).toEqual(
      [
        [C, '300.50'],
        [D, '300.50'],
      ].sort(),
    );
    expect(sumCents(c, C) + sumCents(c, D)).toBe(60100n);
  });

  it('remaining lives of 1 and of 1188 months: the whole basis in the start month; 99 years to 2130-06', () => {
    const one = partOf(schedule({ acquisitions: [acquisition(), sale({}, [part('600.00', 1)])] }));
    expect(one.years.map((y) => [y.year, y.amount?.amount, y.months])).toEqual([[2031, '600.00', 1]]);
    expect(one.end).toEqual({ lastYear: 2031, lastMonth: '2031-07' });
    const long = derive(
      acc8({
        asset: kitchen({ items: [link(own)] }),
        from: 2031,
        to: 2100,
        capitalizedItems: [own],
        acquisitions: [acquisition(), sale({}, [part('1188.00', 1188)], '78812.00')],
        ownerships: ownersBC,
      }),
    );
    const c = partOf(long);
    expect(c.end).toEqual({ lastYear: 2130, lastMonth: '2130-06' });
    expect(yearAmount(c, 2032)).toBe('12.00');
    expect(yearAmount(c, 2031)).toBe('6.00');
  });

  it('a sale of the share ends the buyer’s part on the last day, the residual value staying (§59A end rules)', () => {
    const resale = acquisition({
      id: Y,
      contractDate: day('2033-05-01'),
      economicTransferDate: day('2033-07-01'),
      sellerPartyIds: [C],
      acquiredShare: { numerator: 2, denominator: 5 },
      costs: [],
      allocation: null,
    });
    const ownerships = [...ownersBC.slice(0, 2), ownership(C, '2/5', '2031-07-01', '2033-06-30', X), ownership(D, '2/5', '2033-07-01', null, Y)];
    const c = partOf(schedule({ ownerships, acquisitions: [acquisition(), sale(), resale] }));
    expect(c.owners[0]?.tenure).toEqual({ from: '2031-07-01', lastDay: '2033-06-30', lastDaySource: 'BUYER_ECONOMIC_TRANSFER_DATE' });
    // 2031: 6 months, 2032: 12, 2033: 6 months (66.67); 24 of 54 months, the residual value 333.33 staying with nobody.
    expect([2031, 2032, 2033].map((y) => yearAmount(c, y))).toEqual(['66.67', '133.33', '66.67']);
    expect(yearAmount(c, 2034)).toBeNull();
    expect(c.years.find((y) => y.year === 2033)?.months).toBe(6);
  });

  it('deviation (e): C sells half of the share (1/5) on 2033-07-01: from July C’s part follows the share held, half as before', () => {
    const half = acquisition({
      id: Y,
      contractDate: day('2033-05-01'),
      economicTransferDate: day('2033-07-01'),
      sellerPartyIds: [C],
      acquiredShare: { numerator: 1, denominator: 5 },
      costs: [],
      allocation: null,
    });
    const ownerships = [
      ...ownersBC.slice(0, 2),
      ownership(C, '2/5', '2031-07-01', '2033-06-30', X),
      ownership(C, '1/5', '2033-07-01', null, X),
      ownership(D, '1/5', '2033-07-01', null, Y),
    ];
    const c = partOf(schedule({ ownerships, acquisitions: [acquisition(), sale(), half] }));
    expect(c.owners.map((o) => o.ownerPartyId)).toEqual([C]);
    // 2033: six months of 11.11… and six of half, 66.67 + 33.33; then half a year's 133.33; the sold half's 166.67 stays.
    expect(c.years.map((y) => [y.year, y.amount?.amount])).toEqual([
      [2031, '66.67'],
      [2032, '133.33'],
      [2033, '100.00'],
      [2034, '66.67'],
      [2035, '66.66'],
    ]);
    expect(sumCents(c)).toBe(43333n);
  });

  it('flags: PURCHASE_PART_TO_VERIFY open (years PROVISIONAL, mutation 10); LIFE_EXCEEDS_ASSET informative above 69 months, not at 69', () => {
    const s = schedule();
    const c = partOf(s);
    expect(codes(c.flags)).toEqual(['PURCHASE_PART_TO_VERIFY']);
    expect(c.flags[0]?.details).toEqual({ acquisitionId: X, remainingUsefulLifeMonths: 54 });
    expect(c.years.every((y) => y.calculationStatus === 'PROVISIONAL')).toBe(true);
    expect(s.review.open.map((o) => o.code)).toContain('PURCHASE_PART_TO_VERIFY');
    const longer = partOf(schedule({ acquisitions: [acquisition(), sale({}, [part('600.00', 70)])] }));
    expect(longer.flags.find((f) => f.code === 'PURCHASE_PART_LIFE_EXCEEDS_ASSET')?.details).toEqual({
      acquisitionId: X,
      remainingUsefulLifeMonths: 70,
      assetRemainingMonths: 69,
      assetLastMonth: '2037-03',
    });
    const s70 = schedule({ acquisitions: [acquisition(), sale({}, [part('600.00', 70)])] });
    expect(s70.review.info.map((o) => o.code)).toContain('PURCHASE_PART_LIFE_EXCEEDS_ASSET');
    expect(codes(partOf(schedule({ acquisitions: [acquisition(), sale({}, [part('600.00', 69)])] })).flags)).not.toContain('PURCHASE_PART_LIFE_EXCEEDS_ASSET');
  });

  it('edge case 2: the asset voided later keeps the part, not computable, with PURCHASE_PART_ASSET_VOID open', () => {
    const s = derive(
      acc8({
        asset: kitchen({ status: 'VOID', items: [link(own)] }),
        from: 2027,
        to: 2040,
        capitalizedItems: [own],
        acquisitions: [acquisition(), sale()],
        ownerships: ownersBC,
      }),
    );
    const c = partOf(s);
    expect(c.status).toBe('NOT_COMPUTABLE');
    expect(codes(s.reasons)).toContain('ASSET_VOID');
    expect(codes(c.flags)).toEqual(['PURCHASE_PART_ASSET_VOID', 'PURCHASE_PART_TO_VERIFY']);
    expect(s.review.open.map((o) => o.code)).toContain('PURCHASE_PART_ASSET_VOID');
  });

  it('edge case 3: two Acquisitions with a part on the same asset give two components, each with its buyers', () => {
    const second = sale(
      { id: Y, economicTransferDate: day('2032-01-01'), sellerPartyIds: [A], acquiredShare: { numerator: 1, denominator: 5 } },
      [part('300.00', 48)],
      '79700.00',
    );
    const ownerships = [
      ownership(A, '3/5', '2026-07-01', '2031-12-31', W),
      ownership(A, '2/5', '2032-01-01', null, W),
      ...ownersBC.slice(1),
      ownership(D, '1/5', '2032-01-01', null, Y),
    ];
    const s = schedule({ ownerships, acquisitions: [acquisition(), sale(), second] });
    expect(parts(s).map((c) => [c.componentId, c.owners.map((o) => o.ownerPartyId)])).toEqual([
      [`PURCHASE_PART:${X}`, [C]],
      [`PURCHASE_PART:${Y}`, [D]],
    ]);
    expect(yearAmount(parts(s)[1] as PurchasePartComponent, 2032)).toBe('75.00');
  });

  it('edge case 5: a sole buyer of a whole flat with its kitchen and no items: the part is the asset’s whole cost, computable', () => {
    const flat = acquisition({ id: X, economicTransferDate: day('2027-04-01'), sellerPartyIds: [D], costs: [], purchasePrice: eur('100000.00') });
    const s = derive(
      acc8({
        asset: kitchen({ acquiredOn: day('2027-04-01'), usefulLifeYears: 5, items: [] }),
        from: 2027,
        to: 2032,
        acquisitions: [
          {
            ...flat,
            allocation: {
              ...(flat.allocation as NonNullable<ScheduleAcquisition['allocation']>),
              totalAllocableAmount: eur('100000.00'),
              buildingAmount: eur('75000.00'),
              movableParts: [part('6000.00', 60)],
            },
          },
        ],
        ownerships: [ownership(A, '1/1', '2027-04-01', null, X)],
      }),
    );
    expect(codes(s.reasons)).not.toContain('NO_CAPITALIZED_ITEMS');
    expect(items(s)).toEqual([]);
    const c = partOf(s);
    expect(c.status).toBe('COMPUTABLE');
    expect([2027, 2028, 2032].map((y) => yearAmount(c, y))).toEqual(['900.00', '1200.00', '300.00']);
    expect(sumCents(c)).toBe(600000n);
    // Counter-check: without the part the asset has nothing to depreciate.
    const none = derive(
      acc8({ asset: kitchen({ acquiredOn: day('2027-04-01'), items: [] }), acquisitions: [flat], ownerships: [ownership(A, '1/1', '2027-04-01', null, X)] }),
    );
    expect(codes(none.reasons)).toContain('NO_CAPITALIZED_ITEMS');
  });

  it('only a CONFIRMED Acquisition, only a part of this asset; an unconfirmed allocation is not computed', () => {
    expect(parts(schedule({ acquisitions: [acquisition(), sale({ status: 'DRAFT' })] }))).toEqual([]);
    expect(parts(schedule({ acquisitions: [acquisition(), sale({}, [part('600.00', 54, '0000dddd-0000-4000-8000-0000000000ff')])] }))).toEqual([]);
    const unreviewed = sale();
    const c = partOf(
      schedule({
        acquisitions: [
          acquisition(),
          { ...unreviewed, allocation: { ...(unreviewed.allocation as NonNullable<ScheduleAcquisition['allocation']>), reviewState: 'UNREVIEWED' } },
        ],
      }),
    );
    expect(c.status).toBe('NOT_COMPUTABLE');
    expect(c.reasons.length).toBeGreaterThan(0);
  });

  it('the building: no purchase part, and the purchase basis from the reduced building amount', () => {
    const s = derive(acc8({ from: 2031, to: 2032, acquisitions: [acquisition(), sale()], ownerships: ownersBC }));
    expect(parts(s)).toEqual([]);
    const purchase = s.components.find((c) => c.componentId === `ACQUISITION:${X}`);
    expect(purchase?.basis.amount?.amount).toBe('79400.00');
  });
});

describe('§59J rule 3: the asset’s totals sum the purchase part', () => {
  it('each year’s amount is the items’ plus the part’s, per owner too: C’s 2031 is the part alone, A’s the item alone', () => {
    const s = schedule();
    const kitchenItem = items(s)[0] as ItemComponent;
    for (const year of [2031, 2032, 2035, 2036]) {
      const total = s.years.find((y) => y.year === year)?.amount;
      const sum = [kitchenItem, partOf(s)].reduce(
        (acc, c) => acc + (c.years.find((y) => y.year === year)?.amount === undefined ? 0n : centsOf(c.years.find((y) => y.year === year)?.amount as Money)),
        0n,
      );
      expect(total === null || total === undefined ? 0n : centsOf(total)).toBe(sum);
    }
    const y2031 = s.years.find((y) => y.year === 2031);
    expect(y2031?.owners?.find((o) => o.ownerPartyId === C)?.amount?.amount).toBe('66.67');
  });
});

describe('§59J rule 5 with §59H rule 2a: the joining owner’s addition', () => {
  const addition = capitalized(
    ADD,
    '2031-10-08',
    '1500.00',
    [
      [A, '3/5'],
      [C, '2/5'],
    ],
    { taxCategory: 'OTHER_EXPENSE', performance: { from: day('2031-10-08'), until: day('2031-10-08') } },
  );
  const withAddition = (acquisitions: readonly ScheduleAcquisition[]) =>
    schedule({ acquisitions: [...acquisitions] }, [own, addition], ['ACQUISITION_COST', 'ADDITION']);
  const cYear = (s: ReturnType<typeof schedule>, year: number) =>
    (items(s).find((c) => c.source.sourceId === ADD) as ItemComponent).years.find((y) => y.year === year)?.owners.find((o) => o.ownerPartyId === C);

  it('informative with the part (C’s year CALCULATED, mutation 7), open without it; the figures the same', () => {
    const withPart = withAddition([acquisition(), sale()]);
    const without = withAddition([acquisition(), sale({}, [], '80000.00')]);
    expect(cYear(withPart, 2031)?.flags).toEqual([
      { code: 'ADDITION_OWNER_START_TO_VERIFY', details: { year: 2031, ownerStart: '2031-07-01', ownerPartyId: C, purchasePartAcquisitionId: X } },
    ]);
    expect(cYear(withPart, 2031)?.calculationStatus).toBe('CALCULATED');
    expect(withPart.review.info.map((o) => o.code)).toContain('ADDITION_OWNER_START_TO_VERIFY');
    expect(withPart.review.open.map((o) => o.code)).not.toContain('ADDITION_OWNER_START_TO_VERIFY');
    expect(cYear(without, 2031)?.flags).toEqual([
      { code: 'ADDITION_OWNER_START_TO_VERIFY', details: { year: 2031, ownerStart: '2031-07-01', ownerPartyId: C } },
    ]);
    expect(cYear(without, 2031)?.calculationStatus).toBe('PROVISIONAL');
    // C's addition from the month of acquisition, rule 2a, beside the purchase part: 52.17 + 66.67 in 2031.
    expect([cYear(withPart, 2031)?.amount?.amount, cYear(without, 2031)?.amount?.amount]).toEqual(['52.17', '52.17']);
    expect(yearAmount(partOf(withPart), 2031)).toBe('66.67');
  });
});

describe('§59J decided question 6: the stage of a purchase part', () => {
  it('@2: MOVABLE_ASSET and MOVABLE_ASSET_PURCHASE_PART, stage 3 (mutation 11); @1 does not map it, the highest stage too', () => {
    const input = acc8({
      asset: kitchen({ items: [link(own)] }),
      from: 2027,
      to: 2040,
      capitalizedItems: [own],
      acquisitions: [acquisition(), sale()],
      ownerships: ownersBC,
    });
    const s = derive(input);
    const read = readOf(input);
    const [y2031] = yearStages(s, read, [2031], DE_RECORDING_STAGES_V2);
    const component = y2031?.components.find((c) => c.kind === 'PURCHASE_PART');
    expect(component).toEqual({
      componentId: `PURCHASE_PART:${X}`,
      kind: 'PURCHASE_PART',
      stage: 3,
      criteria: ['MOVABLE_ASSET', 'MOVABLE_ASSET_PURCHASE_PART'],
    });
    expect(y2031?.stage).toBe(3);
    expect(yearStages(s, read, [2031], DE_RECORDING_STAGES_V1)[0]?.components.find((c) => c.kind === 'PURCHASE_PART')?.stage).toBe(3);
    // Counter-check: the kitchen's own item stays stage 2 in a year without the part.
    expect(yearStages(s, read, [2028], DE_RECORDING_STAGES_V2)[0]?.stage).toBe(2);
  });
});
