import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { AnschaffungsnaheCheck } from './anschaffungsnahe.js';
import { judged } from './anschaffungsnahe-hausgeld.test-support.js';
import {
  ASSESSMENT_CHANGE_175_AO,
  HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED,
  HAUSGELD_SHARE_CAPITALIZED,
  assessmentChangeFlags,
  costLineItems,
  costLineMeaning,
  reversalExceedsFlags,
  type CapitalizedCostLine,
} from './hausgeld-capitalized.js';
import type { TaxClassification } from './tax-classification.js';
import type { Derived } from './tax-year-items.js';
import { NOT_OWNED, type ViewOwnership } from './tax-year-shares.js';

/**
 * §58M Amendment (VC-X-56, items 7–15; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20): a capitalised cost
 * line leaves `WEG_HAUSGELD` in the year of its statement's `periodFrom` and enters `capitalized` with the same per-owner
 * parts. The test case of the amendment (synthetic): L1 of the statement 2028, gross 2,975.00.
 */
const day = (v: string) => v as BusinessDate;
const eur = (v: string) => Money.of(v, 'EUR');
const owner = (partyId: string, numerator: number, denominator: number, validFrom = '2026-03-15', validUntil: string | null = null): ViewOwnership => ({
  id: `o-${partyId}`,
  partyId,
  validFrom: day(validFrom),
  validUntil: validUntil === null ? null : day(validUntil),
  share: { numerator, denominator },
});

const capitalised = (unitShare: string, extra: Partial<TaxClassification> = {}): TaxClassification =>
  judged('st-2028', 3, null, null, {
    taxCategory: 'MAINTENANCE',
    treatment: 'CAPITALIZED',
    netAmount: eur('2500.00'),
    anschaffungsnaheAcquisitionId: 'acq-q',
    treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    costLine: { unitShare: eur(unitShare), itemized: true },
    ...extra,
  });

const l1 = (unitShare = '2975.00', extra: Partial<CapitalizedCostLine> = {}, c: Partial<TaxClassification> = {}): CapitalizedCostLine => ({
  statementId: 'st-2028',
  membershipId: 'm-1',
  propertyReferenceId: 'pr-p',
  periodFrom: day('2028-01-01'),
  periodUntil: day('2028-12-31'),
  position: 3,
  account: 'Instandsetzung Dach',
  unitShare: eur(unitShare),
  classification: capitalised(unitShare, c),
  lineShareDiffers: null,
  ...extra,
});

const cents = (d: Derived) => [d.lineCents, Object.fromEntries([...d.parts].map(([k, v]) => [k, v]))];

describe('a capitalised cost line in the tax-year view (§58M Amendment, VC-X-56)', () => {
  it('the reversal on WEG_HAUSGELD and the item in capitalized, in the year of periodFrom, with equal and opposite parts; HAUSGELD_SHARE_CAPITALIZED', () => {
    const [reversal, item] = costLineItems([l1()], 2028, [owner('A', 1, 1)]);
    expect(reversal?.placement).toEqual({ place: 'LINE', section: 'WERBUNGSKOSTEN', line: 'WEG_HAUSGELD' });
    expect(item?.placement.place).toBe('CAPITALIZED');
    expect(cents(reversal as Derived)).toEqual([-297500n, { A: -297500n }]);
    expect(cents(item as Derived)).toEqual([297500n, { A: 297500n }]);
    expect(reversal?.source.amount).toEqual(eur('-2975.00'));
    expect(reversal?.flags).toEqual([
      { code: HAUSGELD_SHARE_CAPITALIZED, details: { acquisitionId: 'acq-q', statementId: 'st-2028', position: 3, account: 'Instandsetzung Dach' } },
    ]);
    expect(costLineItems([l1()], 2027, [owner('A', 1, 1)])).toEqual([]);
    expect(costLineItems([l1()], 2029, [owner('A', 1, 1)])).toEqual([]);
  });

  it('a financial year not the calendar year: the year of periodFrom (D2), the parts on periodUntil', () => {
    const shifted = l1('2975.00', { periodFrom: day('2027-07-01'), periodUntil: day('2028-06-30') });
    expect(costLineMeaning(shifted)).toMatchObject({ taxYear: 2027, date: '2028-06-30', dateSource: 'STATEMENT_PERIOD_END', amount: eur('2975.00') });
    expect(costLineItems([shifted], 2027, [owner('A', 1, 1)])).toHaveLength(2);
    expect(costLineItems([shifted], 2028, [owner('A', 1, 1)])).toEqual([]);
  });

  it('two owners 1/2 and 1/2, and 1/3 and 2/3: per owner the reversal equals the item to the cent', () => {
    const [r, i] = costLineItems([l1()], 2028, [owner('A', 1, 2), owner('B', 1, 2)]);
    expect(cents(r as Derived)).toEqual([-297500n, { A: -148750n, B: -148750n }]);
    expect(cents(i as Derived)).toEqual([297500n, { A: 148750n, B: 148750n }]);
    const [r3, i3] = costLineItems([l1('100.00')], 2028, [owner('A', 1, 3), owner('B', 2, 3)]);
    const itemParts = [...(i3 as Derived).parts.entries()];
    expect(itemParts.reduce((s, [, v]) => s + v, 0n)).toBe(10000n);
    for (const [k, v] of itemParts) expect((r3 as Derived).parts.get(k)).toBe(-v);
  });

  it('a July owner: the parts on periodUntil follow the owner of that day', () => {
    const [r, i] = costLineItems([l1()], 2028, [owner('S', 1, 1, '2026-03-15', '2028-06-30'), owner('A', 1, 1, '2028-07-01')]);
    expect(cents(r as Derived)[1]).toEqual({ A: -297500n });
    expect(cents(i as Derived)[1]).toEqual({ A: 297500n });
  });

  it('a credit line −119.00: the reversal is +119.00, the item −119.00', () => {
    const [r, i] = costLineItems([l1('-119.00', {}, { netAmount: eur('100.00') })], 2028, [owner('A', 1, 1)]);
    expect(cents(r as Derived)).toEqual([11900n, { A: 11900n }]);
    expect(cents(i as Derived)).toEqual([-11900n, { A: -11900n }]);
  });

  it('a partial treatment: only the CAPITALIZED part is reversed and itemised', () => {
    const parts = [
      { treatment: 'CAPITALIZED' as const, amount: eur('1000.00'), from: day('2028-01-01'), until: day('2028-03-15') },
      { treatment: 'DEDUCTIBLE' as const, amount: eur('1975.00'), from: day('2028-03-16'), until: day('2028-06-30') },
    ];
    const [r, i] = costLineItems([l1('2975.00', {}, { treatmentParts: parts as never })], 2028, [owner('A', 1, 1)]);
    expect(cents(r as Derived)).toEqual([-100000n, { A: -100000n }]);
    expect(cents(i as Derived)).toEqual([100000n, { A: 100000n }]);
  });

  it('LINE_SHARE_DIFFERS on the item’s meaning while the printed share and the key disagree', () => {
    const differs = l1('2975.00', { lineShareDiffers: { derived: eur('2950.00'), printed: eur('2975.00') } });
    expect(costLineMeaning(differs).flags).toEqual([
      { code: 'LINE_SHARE_DIFFERS', details: { statementId: 'st-2028', position: 3, derived: eur('2950.00'), printed: eur('2975.00') } },
    ]);
    expect(costLineMeaning(l1()).flags).toEqual([]);
  });
});

describe('HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED (item 10, open question 8)', () => {
  const deducted = (parts: Record<string, bigint>): Derived =>
    ({
      placement: { place: 'LINE', section: 'WERBUNGSKOSTEN', line: 'WEG_HAUSGELD' },
      parts: new Map(Object.entries(parts)),
      flags: [],
    }) as unknown as Derived;

  it('per owner whose reversals exceed the Hausgeld deducted in the year; the reversal stands; at a participant’s level only theirs', () => {
    const items = costLineItems([l1()], 2028, [owner('A', 1, 2), owner('B', 1, 2)]);
    const derived = [deducted({ A: 240000n, B: 100000n }), ...items];
    expect(reversalExceedsFlags(derived, undefined, 'EUR')).toEqual([
      { code: HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED, details: { ownerPartyId: 'B', deducted: eur('1000.00'), reversed: eur('1487.50') } },
    ]);
    expect(reversalExceedsFlags(derived, 'A', 'EUR')).toEqual([]);
    expect(reversalExceedsFlags(derived, 'B', 'EUR')).toHaveLength(1);
    // Exactly equal is not exceeding; no reversal, no flag.
    expect(reversalExceedsFlags([deducted({ A: 148750n, B: 148750n }), ...items], undefined, 'EUR')).toEqual([]);
    expect(reversalExceedsFlags([deducted({ A: 1n })], undefined, 'EUR')).toEqual([]);
  });

  it('NOT_OWNED as ownerPartyId null', () => {
    const items = costLineItems([l1()], 2028, []);
    const flags = reversalExceedsFlags(items, undefined, 'EUR');
    expect(flags.map((f) => (f.details as { ownerPartyId: unknown }).ownerPartyId)).toEqual([null]);
    expect([...(items[0] as Derived).parts.keys()]).toEqual([NOT_OWNED]);
  });
});

describe('ASSESSMENT_CHANGE_175_AO (item 15, open question 7)', () => {
  const entry = (taxYear: number, suggested: boolean, noLongerAbove = false) => ({
    sourceType: 'WEG_STATEMENT_COST_LINE',
    sourceId: `st-${taxYear}`,
    sourcePosition: 3,
    taxYear,
    suggestedTreatment: suggested ? 'CAPITALIZED' : null,
    flags: noLongerAbove ? [{ code: 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE', details: { acquisitionId: 'acq-q' } }] : [],
  });
  const checkOf = (status: string, affectedYears: number[], sources: object[]) =>
    ({ acquisitionId: 'acq-q', status, affectedYears, sources, undetermined: [] }) as unknown as AnschaffungsnaheCheck;

  it('above: on an ended year among affectedYears only (2028 read on 2028-12-31 none, on 2029-01-01 it does)', () => {
    const above = checkOf('ABOVE_THRESHOLD', [2027, 2028], [entry(2027, true), entry(2028, true)]);
    expect(assessmentChangeFlags([above], 2028, day('2028-12-31'))).toEqual([]);
    expect(assessmentChangeFlags([above], 2028, day('2029-01-01'))).toEqual([
      {
        code: ASSESSMENT_CHANGE_175_AO,
        details: { acquisitionId: 'acq-q', direction: 'ABOVE', sources: [{ sourceType: 'WEG_STATEMENT_COST_LINE', sourceId: 'st-2028', sourcePosition: 3 }] },
      },
    ]);
    expect(assessmentChangeFlags([above], 2029, day('2030-03-01'))).toEqual([]);
  });

  it('back below: on an ended year with a source still capitalised on the check; none without one', () => {
    const below = checkOf('NOT_ABOVE_THRESHOLD', [], [entry(2027, false, true), entry(2028, false)]);
    expect(assessmentChangeFlags([below], 2027, day('2030-03-01'))).toMatchObject([{ details: { direction: 'NO_LONGER_ABOVE' } }]);
    expect(assessmentChangeFlags([below], 2028, day('2030-03-01'))).toEqual([]);
    expect(assessmentChangeFlags([checkOf('NOT_COMPUTABLE', [], [entry(2027, false, true)])], 2027, day('2030-03-01'))).toEqual([]);
  });
});
