import { describe, expect, it } from 'vitest';
import { TAX_RULES } from '../tax-rules/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { comparisonDeviation, plausibilityFlags, type AllocationComparison, type PlausibilitySubject } from './allocation-plausibility.js';

/**
 * §58Y Part A (VC-X-99 P1; Entscheidung des Projektinhabers, 2026-12-13 and 2026-12-14): the relative deviation of the
 * land value `(cL − aL) / cL` and the direction, shown beside the share points on every comparison; the warning still
 * decides by 10 share points alone. Synthetic figures.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const cmp = (land: string, building: string): AllocationComparison => ({
  method: 'BMF_TOOL',
  landValue: eur(land),
  buildingValue: eur(building),
  sourceReferences: ['BMF-Arbeitshilfe (synthetisch)'],
});
const subject = (total: string, land: string, c: AllocationComparison): PlausibilitySubject => ({
  id: 'A1',
  method: 'PURCHASE_CONTRACT',
  reviewState: 'CONFIRMED',
  effectiveDate: '2026-07-01' as BusinessDate,
  totalAllocableAmount: eur(total),
  landAmount: eur(land),
  buildingAmount: eur(total).subtract(eur(land)),
  comparison: c,
  deviationReason: null,
});

describe('comparisonDeviation (§58Y Part A)', () => {
  it('the examples of rule 6: 20 points and 66.67 % relative (flag); FG Düsseldorf 7.8 points and 19.26 % (no flag); 9 points and 47.37 %', () => {
    expect(comparisonDeviation(eur('300000.00'), eur('30000.00'), cmp('90000.00', '210000.00'))).toEqual({
      deviation: '0.2000',
      relativeDeviation: '0.6667',
      direction: 'LAND_SHARE_LOWER',
    });
    expect(comparisonDeviation(eur('1000.00'), eur('327.00'), cmp('405.00', '595.00'))).toEqual({
      deviation: '0.0780',
      relativeDeviation: '0.1926',
      direction: 'LAND_SHARE_LOWER',
    });
    expect(plausibilityFlags(subject('1000.00', '327.00', cmp('405.00', '595.00')), TAX_RULES)).toEqual([]);
    expect(comparisonDeviation(eur('1000.00'), eur('100.00'), cmp('190.00', '810.00')).relativeDeviation).toBe('0.4737');
  });

  it('the edge cases of rule 5: Erbbaurecht, no comparison land, both zero, beyond 100 % relative (never capped)', () => {
    expect(comparisonDeviation(eur('1000.00'), eur('0.00'), cmp('300.00', '700.00'))).toEqual({
      deviation: '0.3000',
      relativeDeviation: '1.0000',
      direction: 'LAND_SHARE_LOWER',
    });
    expect(comparisonDeviation(eur('1000.00'), eur('100.00'), cmp('0.00', '700.00'))).toEqual({
      deviation: '-0.1000',
      relativeDeviation: null,
      direction: 'LAND_SHARE_HIGHER',
    });
    expect(comparisonDeviation(eur('1000.00'), eur('0.00'), cmp('0.00', '700.00'))).toEqual({ deviation: '0.0000', relativeDeviation: null, direction: null });
    expect(comparisonDeviation(eur('1000.00'), eur('500.00'), cmp('200.00', '800.00'))).toEqual({
      deviation: '-0.3000',
      relativeDeviation: '-1.5000',
      direction: 'LAND_SHARE_HIGHER',
    });
  });

  it('the direction from the exact difference: a deviation rounding to 0.0000 still has its direction', () => {
    expect(comparisonDeviation(eur('1000000.00'), eur('200000.00'), cmp('200000.01', '799999.99'))).toEqual({
      deviation: '0.0000',
      relativeDeviation: '0.0000',
      direction: 'LAND_SHARE_LOWER',
    });
  });

  it('the flag carries the same relativeDeviation beside its unchanged details', () => {
    const [flag] = plausibilityFlags(subject('300000.00', '30000.00', cmp('90000.00', '210000.00')), TAX_RULES);
    expect(flag?.details).toMatchObject({ deviation: '0.2000', relativeDeviation: '0.6667', direction: 'LAND_SHARE_LOWER', threshold: '0.10' });
  });

  it('property (500 seeded cases): the flag is raised exactly by 10 share points, never by the relative figure, which is (cL − aL)/cL', () => {
    let seed = 99;
    const rand = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % max;
    };
    for (let i = 0; i < 500; i += 1) {
      const total = BigInt(1 + rand(100_000_000));
      const land = BigInt(rand(Number(total)));
      const cLand = BigInt(rand(50_000_000));
      const cSum = cLand + BigInt(1 + rand(50_000_000));
      const money = (cents: bigint) => Money.of(`${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`, 'EUR');
      const c = { ...cmp('0.00', '1.00'), landValue: money(cLand), buildingValue: money(cSum - cLand) };
      const s = { ...subject('1.00', '0.00', c), totalAllocableAmount: money(total), landAmount: money(land), buildingAmount: money(total - land) };
      const difference = cLand * total - land * cSum;
      const magnitude = difference < 0n ? -difference : difference;
      const raised = total - land > 0n && magnitude * 100n >= 10n * total * cSum;
      expect(plausibilityFlags(s, TAX_RULES).length > 0, `case ${i}`).toBe(raised);
      const shown = comparisonDeviation(money(total), money(land), c);
      if (cLand === 0n) expect(shown.relativeDeviation).toBeNull();
      else expect(Math.abs(Number(shown.relativeDeviation) - Number(difference) / Number(cLand * total))).toBeLessThanOrEqual(0.00005 + 1e-12);
    }
  });
});
