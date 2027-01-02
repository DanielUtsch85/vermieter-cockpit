import { describe, expect, it } from 'vitest';
import { sameItem, type CapitalizedItem, type ItemLink } from './capitalized-item.js';
import { laterItemClassificationStateOf, laterItemClassificationText, type LaterItemClassificationRead } from './later-item-classification.js';
import type { ItemComponent, ScheduleInput } from './schedule-model.js';
import { flagIsOpen, INFORMATIVE_CODES } from './schedule-review.js';
import { acc8, capitalized, day, eur, kitchen } from './schedule.test-support.js';
import { codes, derive, items } from './schedule-items.test-support.js';

/**
 * §59H amendment of 2027-01-01 (VC-X-158; Entscheidung des Projektinhabers, 2026-12-28, point 7; decided 2027-01-02,
 * both open questions as proposed): the user's documented classification of a later item through the schedule. Edge
 * cases 1–5, 7 and 8; the figures byte for byte with and without a record (rule 5); the flag swapped only in case (a)
 * (rules 3 and 4); `CHANGED` for every input of the fingerprint; the fingerprint order-stable and moving with each input.
 * All figures synthetic.
 */
// The domain compares fingerprints only; the SHA-256 over this text is the infrastructure's (domains/ imports no hash).
const FP = laterItemClassificationText;

const OWN = '0000eeee-0000-4000-8000-000000000a61';
const LATER = '0000eeee-0000-4000-8000-000000000a62';
const OTHER = '0000eeee-0000-4000-8000-000000000a63';
const REC_1 = '0000eeee-0000-4000-8000-000000000ac1';
const REC_2 = '0000eeee-0000-4000-8000-000000000ac2';

const link = (item: CapitalizedItem, role: ItemLink['role'] = 'ACQUISITION_COST'): ItemLink => ({
  sourceType: item.sourceType,
  sourceId: item.sourceId,
  sourcePosition: item.sourcePosition,
  role,
});
const piece = (id: string, date: string, amountText: string, overrides: Partial<CapitalizedItem> = {}) =>
  capitalized(id, date, amountText, undefined, { taxCategory: 'OTHER_EXPENSE', ...overrides });

interface Kitchen {
  readonly acquiredOn: string;
  readonly own: CapitalizedItem;
  readonly later: readonly { readonly item: CapitalizedItem; readonly role?: ItemLink['role'] }[];
}
const inputOf = (k: Kitchen, reads: readonly LaterItemClassificationRead[] = []): ScheduleInput =>
  acc8({
    asset: kitchen({ acquiredOn: day(k.acquiredOn), items: [link(k.own), ...k.later.map((l) => link(l.item, l.role))] }),
    from: 2027,
    to: 2040,
    capitalizedItems: [k.own, ...k.later.map((l) => l.item)],
    ...(reads.length === 0 ? {} : { laterItemClassifications: reads }),
  });
/** What a record stores: the fingerprint over the link, the item and acquiredOn at the time of the record. */
const recordOf = (id: string, k: Kitchen, itemId = LATER) => {
  const l = k.later.find((x) => x.item.sourceId === itemId) as Kitchen['later'][number];
  return { id, fingerprint: FP({ link: link(l.item, l.role), item: l.item, acquiredOn: day(k.acquiredOn) }) };
};
/** The source's work (`laterItemClassificationsIn`): per linked item with an ACTIVE record, its current fingerprint and the records. */
const readsOf = (k: Kitchen, active: readonly { readonly itemId: string; readonly records: readonly { id: string; fingerprint: string }[] }[]) =>
  active.flatMap(({ itemId, records }): LaterItemClassificationRead[] => {
    const l = k.later.find((x) => x.item.sourceId === itemId);
    if (l === undefined || records.length === 0) return [];
    return [{ ...link(l.item, l.role), currentFingerprint: FP({ link: link(l.item, l.role), item: l.item, acquiredOn: day(k.acquiredOn) }), active: records }];
  });
const schedule = (k: Kitchen, reads: readonly LaterItemClassificationRead[] = []) => derive(inputOf(k, reads));
const componentOf = (s: ReturnType<typeof schedule>, id = LATER) => items(s).find((c) => c.source.sourceId === id) as ItemComponent;
/** Everything computed of a component, without its flags and levels (rule 5: „Kein Rechenwechsel“). */
const figures = (c: ItemComponent) =>
  JSON.stringify({
    start: c.start,
    end: c.end,
    basis: c.basis,
    years: c.years.map((y) => ({ year: y.year, months: y.months, amount: y.amount, owners: y.owners.map((o) => [o.ownerPartyId, o.amount, o.months]) })),
  });
const flagOf = (c: ItemComponent, code: string) => c.flags.find((f) => f.code === code);

/** Edge case 1 (§59B's „an item booked after acquiredOn“): acquiredOn 2027-12-20, an invoice of 2028-01-10. */
const JANUARY: Kitchen = {
  acquiredOn: '2027-12-20',
  own: piece(OWN, '2027-12-20', '6000.00'),
  later: [{ item: piece(LATER, '2028-01-10', '1200.00') }],
};

describe('§59H amendment: the documented classification of a later item (VC-X-158)', () => {
  it('edge case 1: after a record LATER_ITEM_CLASSIFIED, the same figures from 2027-12, the years CALCULATED', () => {
    const without = componentOf(schedule(JANUARY));
    expect(without.start).toMatchObject({ dateSource: 'ACQUIRED_ON', month: '2027-12' });
    expect(flagOf(without, 'LATER_ITEM_TO_VERIFY')?.details).toEqual({ date: '2028-01-10', acquiredOn: '2027-12-20' });
    expect(without.years.map((y) => y.calculationStatus)).toContain('PROVISIONAL');
    const s = schedule(JANUARY, readsOf(JANUARY, [{ itemId: LATER, records: [recordOf(REC_1, JANUARY)] }]));
    const c = componentOf(s);
    expect(codes(c.flags)).not.toContain('LATER_ITEM_TO_VERIFY');
    expect(flagOf(c, 'LATER_ITEM_CLASSIFIED')).toEqual({
      code: 'LATER_ITEM_CLASSIFIED',
      details: { date: '2028-01-10', acquiredOn: '2027-12-20', laterItemClassificationId: REC_1 },
    });
    // Rule 5 and mutation 7: the figures byte for byte; only the level changes.
    expect(figures(c)).toBe(figures(without));
    expect(c.start.month).toBe('2027-12');
    expect(new Set(c.years.map((y) => y.calculationStatus))).toEqual(new Set(['CALCULATED']));
    expect(s.review.open.map((o) => o.code)).not.toContain('LATER_ITEM_TO_VERIFY');
    expect(s.review.info).toContainEqual({ code: 'LATER_ITEM_CLASSIFIED', count: 1 });
    // The asset's other components unchanged.
    expect(figures(componentOf(s, OWN))).toBe(figures(componentOf(schedule(JANUARY), OWN)));
  });

  it('rule 6 and mutation 6: LATER_ITEM_CLASSIFIED informative by code; LATER_ITEM_TO_VERIFY open, also with CHANGED', () => {
    expect(INFORMATIVE_CODES).toContain('LATER_ITEM_CLASSIFIED');
    expect(flagIsOpen({ code: 'LATER_ITEM_CLASSIFIED', details: { date: '2028-01-10', acquiredOn: '2027-12-20', laterItemClassificationId: REC_1 } })).toBe(
      false,
    );
    expect(flagIsOpen({ code: 'LATER_ITEM_TO_VERIFY', details: { date: '2028-01-10', acquiredOn: '2027-12-20' } })).toBe(true);
    expect(flagIsOpen({ code: 'LATER_ITEM_TO_VERIFY', details: { classification: 'CHANGED', laterItemClassificationId: REC_1 } })).toBe(true);
  });

  it('edge case 2 and mutation 2: an amount, a tax classification, a date, a date source or a performance changed: CHANGED, open', () => {
    const base = JANUARY.later[0]?.item as CapitalizedItem;
    const record = recordOf(REC_1, JANUARY);
    const changes: readonly Partial<CapitalizedItem>[] = [
      { lineAmount: eur('1150.00') },
      { classificationId: '0000eeee-0000-4000-8000-0000000000ff' },
      { date: day('2028-01-11') },
      { dateSource: 'WITHDRAWAL' },
      { performance: { from: day('2028-01-05'), until: day('2028-01-09') } },
    ];
    for (const change of changes) {
      const k: Kitchen = { ...JANUARY, later: [{ item: { ...base, ...change } }] };
      const c = componentOf(schedule(k, readsOf(k, [{ itemId: LATER, records: [record] }])));
      expect(flagOf(c, 'LATER_ITEM_TO_VERIFY')?.details, JSON.stringify(change)).toEqual({
        date: k.later[0]?.item.date,
        acquiredOn: '2027-12-20',
        classification: 'CHANGED',
        laterItemClassificationId: REC_1,
      });
      expect(codes(c.flags), JSON.stringify(change)).not.toContain('LATER_ITEM_CLASSIFIED');
    }
  });

  it('edge case 3: acquiredOn moved into the item’s year makes it no later item (no flag); moved back, the record is CHANGED', () => {
    const record = recordOf(REC_1, JANUARY);
    const into: Kitchen = { ...JANUARY, acquiredOn: '2028-01-02', own: piece(OWN, '2028-01-02', '6000.00') };
    const c = componentOf(schedule(into, readsOf(into, [{ itemId: LATER, records: [record] }])));
    expect(codes(c.flags)).not.toContain('LATER_ITEM_TO_VERIFY');
    expect(codes(c.flags)).not.toContain('LATER_ITEM_CLASSIFIED');
    const back: Kitchen = { ...JANUARY, acquiredOn: '2027-11-15', own: piece(OWN, '2027-11-15', '6000.00') };
    const b = componentOf(schedule(back, readsOf(back, [{ itemId: LATER, records: [record] }])));
    expect(flagOf(b, 'LATER_ITEM_TO_VERIFY')?.details).toEqual({
      date: '2028-01-10',
      acquiredOn: '2027-11-15',
      classification: 'CHANGED',
      laterItemClassificationId: REC_1,
    });
  });

  it('edge case 4: a record, then the link changed to ADDITION: §59H decides (in scope LATER_ADDITION_RESIDUAL_METHOD), the record no longer matches', () => {
    const k: Kitchen = { acquiredOn: '2027-04-20', own: piece(OWN, '2027-04-20', '6000.00'), later: [{ item: piece(LATER, '2031-01-08', '1500.00') }] };
    const record = recordOf(REC_1, k);
    const addition: Kitchen = { ...k, later: [{ item: k.later[0]?.item as CapitalizedItem, role: 'ADDITION' }] };
    const reads = readsOf(addition, [{ itemId: LATER, records: [record] }]);
    expect(laterItemClassificationStateOf(reads, link(addition.later[0]?.item as CapitalizedItem))).toEqual({
      kind: 'CHANGED',
      laterItemClassificationId: REC_1,
    });
    const c = componentOf(schedule(addition, reads));
    expect(codes(c.flags)).toEqual(['LATER_ADDITION_RESIDUAL_METHOD']);
    // A refund linked as ADDITION is no addition in scope (case (a) by date): the role in the fingerprint keeps it open.
    const refund: Kitchen = { ...JANUARY, later: [{ item: piece(LATER, '2028-01-10', '-200.00') }] };
    const refundRecord = recordOf(REC_1, refund);
    const asAddition: Kitchen = { ...refund, later: [{ item: refund.later[0]?.item as CapitalizedItem, role: 'ADDITION' }] };
    const r = componentOf(schedule(asAddition, readsOf(asAddition, [{ itemId: LATER, records: [refundRecord] }])));
    expect(flagOf(r, 'LATER_ITEM_TO_VERIFY')?.details).toMatchObject({ classification: 'CHANGED', laterItemClassificationId: REC_1 });
  });

  it('edge case 5, rule 4 and mutation 1: after exhaustion and with R not computable a matching record ends nothing', () => {
    // (b) M ≤ 0: an ADDITION of 2038 to a kitchen of 2027-04 (last month 2037-03).
    const exhausted: Kitchen = {
      acquiredOn: '2027-04-20',
      own: piece(OWN, '2027-04-20', '6000.00'),
      later: [{ item: piece(LATER, '2038-02-01', '500.00'), role: 'ADDITION' }],
    };
    const b = componentOf(schedule(exhausted, readsOf(exhausted, [{ itemId: LATER, records: [recordOf(REC_1, exhausted)] }])));
    expect(b.flags).toEqual([
      { code: 'ADDITION_AFTER_EXHAUSTION', details: { year: 2038, lastMonth: '2037-03' } },
      { code: 'LATER_ITEM_TO_VERIFY', details: { date: '2038-02-01', acquiredOn: '2027-04-20' } },
    ]);
    // (c) R not computable: the kitchen's own item NEEDS_REVIEW, an ADDITION of 2031.
    const blocked: Kitchen = {
      acquiredOn: '2027-04-20',
      own: piece(OWN, '2027-04-20', '6000.00', { reviewState: 'NEEDS_REVIEW' }),
      later: [{ item: piece(LATER, '2031-01-08', '1500.00'), role: 'ADDITION' }],
    };
    const c = componentOf(schedule(blocked, readsOf(blocked, [{ itemId: LATER, records: [recordOf(REC_1, blocked)] }])));
    expect(c.flags).toEqual([{ code: 'LATER_ITEM_TO_VERIFY', details: { date: '2031-01-08', acquiredOn: '2027-04-20' } }]);
  });

  it('edge case 7 and mutation 4: without an ACTIVE record (withdrawn: the source gives none) the details are exactly { date, acquiredOn }', () => {
    const c = componentOf(schedule(JANUARY, readsOf(JANUARY, [{ itemId: LATER, records: [] }])));
    expect(flagOf(c, 'LATER_ITEM_TO_VERIFY')).toEqual({ code: 'LATER_ITEM_TO_VERIFY', details: { date: '2028-01-10', acquiredOn: '2027-12-20' } });
    expect(laterItemClassificationStateOf([], link(JANUARY.later[0]?.item as CapitalizedItem))).toEqual({ kind: 'NONE' });
  });

  it('edge case 8: two records with different fingerprints, either matching makes it informative; none matching names the newest', () => {
    const base = JANUARY.later[0]?.item as CapitalizedItem;
    const old = { id: REC_2, fingerprint: FP({ link: link(base), item: { ...base, lineAmount: eur('1000.00') }, acquiredOn: day('2027-12-20') }) };
    const current = recordOf(REC_1, JANUARY);
    for (const records of [
      [current, old],
      [old, current],
    ]) {
      const c = componentOf(schedule(JANUARY, readsOf(JANUARY, [{ itemId: LATER, records }])));
      expect(flagOf(c, 'LATER_ITEM_CLASSIFIED')?.details).toMatchObject({ laterItemClassificationId: REC_1 });
    }
    const other = { id: REC_1, fingerprint: FP({ link: link(base), item: { ...base, lineAmount: eur('999.00') }, acquiredOn: day('2027-12-20') }) };
    const c = componentOf(schedule(JANUARY, readsOf(JANUARY, [{ itemId: LATER, records: [old, other] }])));
    expect(flagOf(c, 'LATER_ITEM_TO_VERIFY')?.details).toMatchObject({ classification: 'CHANGED', laterItemClassificationId: REC_2 });
  });

  it('mutation 5: a record of another item of the asset ends only that item’s flag, even with an equal fingerprint', () => {
    const two: Kitchen = { ...JANUARY, later: [...JANUARY.later, { item: piece(OTHER, '2028-02-03', '1200.00') }] };
    const s = schedule(two, readsOf(two, [{ itemId: OTHER, records: [recordOf(REC_2, two, OTHER)] }]));
    expect(codes(componentOf(s, LATER).flags)).toContain('LATER_ITEM_TO_VERIFY');
    expect(codes(componentOf(s, OTHER).flags)).toContain('LATER_ITEM_CLASSIFIED');
    // A read naming another item, whose fingerprint equals this item's current one, is not this item's.
    const foreign: LaterItemClassificationRead = {
      ...link(piece(OTHER, '2028-02-03', '1200.00')),
      currentFingerprint: 'x',
      active: [{ id: REC_2, fingerprint: 'x' }],
    };
    expect(laterItemClassificationStateOf([foreign], link(JANUARY.later[0]?.item as CapitalizedItem))).toEqual({ kind: 'NONE' });
    expect(codes(componentOf(schedule(JANUARY, [foreign])).flags)).toContain('LATER_ITEM_TO_VERIFY');
    expect(sameItem(foreign, link(JANUARY.later[0]?.item as CapitalizedItem))).toBe(false);
  });

  it('the building and an item of acquiredOn’s year read no record', () => {
    const own = componentOf(schedule(JANUARY, readsOf(JANUARY, [{ itemId: LATER, records: [recordOf(REC_1, JANUARY)] }])), OWN);
    expect(codes(own.flags)).not.toContain('LATER_ITEM_CLASSIFIED');
    expect(codes(own.flags)).not.toContain('LATER_ITEM_TO_VERIFY');
  });
});

describe('the fingerprint (rule 2)', () => {
  const item = JANUARY.later[0]?.item as CapitalizedItem;
  const inputs = { link: link(item), item, acquiredOn: day('2027-12-20') };
  it('stable over the order of keys', () => {
    const reordered = {
      acquiredOn: inputs.acquiredOn,
      item: {
        classificationId: item.classificationId,
        lineAmount: item.lineAmount,
        performance: item.performance ?? null,
        dateSource: item.dateSource,
        date: item.date,
      },
      link: { role: 'ACQUISITION_COST' as const, sourcePosition: item.sourcePosition, sourceId: item.sourceId, sourceType: item.sourceType },
    };
    expect(FP(reordered)).toBe(FP(inputs));
    // What else the item carries is not in it: its parts, its tax year, its review state.
    expect(FP({ ...inputs, item: { ...item, taxYear: 2030, reviewState: 'NEEDS_REVIEW', parts: [] } as CapitalizedItem })).toBe(FP(inputs));
  });

  it('moves for each of its inputs (mutation 3: lineAmount, taxClassificationId, role; and the others)', () => {
    const variants: readonly (typeof inputs)[] = [
      { ...inputs, link: { ...inputs.link, sourceType: 'WEG_ASSESSMENT_USE', sourcePosition: 1 } },
      { ...inputs, link: { ...inputs.link, sourceId: OTHER } },
      { ...inputs, link: { ...inputs.link, sourcePosition: 2 } },
      { ...inputs, link: { ...inputs.link, role: 'ADDITION' } },
      { ...inputs, item: { ...item, date: day('2028-01-11') } },
      { ...inputs, item: { ...item, dateSource: 'USE' } },
      { ...inputs, item: { ...item, performance: { from: day('2028-01-02'), until: day('2028-01-09') } } },
      { ...inputs, item: { ...item, lineAmount: eur('1200.01') } },
      { ...inputs, item: { ...item, classificationId: null } },
      { ...inputs, acquiredOn: day('2027-12-21') },
    ];
    const all = new Set([FP(inputs), ...variants.map(FP)]);
    expect(all.size).toBe(variants.length + 1);
    expect(FP(inputs)).toContain('"taxClassificationId"');
  });
});
