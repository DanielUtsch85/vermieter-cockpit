import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { DE_REDUCED_RENT_V1, REDUCED_RENT } from './rules/de-reduced-rent.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { bandOf, checkUseStatement, periodShare, ratioPercent, rentRatio, tierOf, type UsePeriod, type UseStatementRequest } from './use-statement.js';
import { usePeriod } from './use-statement.test-support.js';

/**
 * §58ZA (VC-X-134 code PR 1): the statement's validation (statement items 1–3, the `422` codes of "Routes") and rules
 * 1–3 (ratio, band and tier, share). Synthetic values only.
 */

const eur = (amount: string) => Money.of(amount, 'EUR');
const rule = DE_REDUCED_RENT_V1;
const registry = new RuleRegistry(TAXATION_RULE_VERSIONS);

/** A `REDUCED_RENT` period with every input of item 2. */
const reducedPeriod = (from: string, until: string, agreed: string, local: string, forecast: UsePeriod['forecast'] = null): UsePeriod => ({
  ...usePeriod(from, until, 'REDUCED_RENT'),
  agreedRent: eur(agreed),
  agreedRentEvidence: ['Mietvertrag (synthetisch)'],
  localRent: eur(local),
  localRentBasis: 'MIETSPIEGEL',
  localRentEvidence: ['Mietspiegel (synthetisch)'],
  forecast,
  forecastEvidence: forecast === null ? null : ['Prognose (synthetisch)'],
});

const request = (periods: readonly UsePeriod[], year = 2027): UseStatementRequest => ({ year, periods, notes: null });

describe('checkUseStatement (§58ZA statement items 1–3, the 422 codes)', () => {
  it('accepts one FULL_RENT period, a gap between periods (uncovered days are no refusal) and periods that touch', () => {
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-12-31')]))).toBeUndefined();
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-03-31'), usePeriod('2027-06-01', '2027-12-31', 'VACANT')]))).toBeUndefined();
    expect(
      checkUseStatement(request([usePeriod('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'), reducedPeriod('2027-07-01', '2027-12-31', '700.00', '1200.00')])),
    ).toBeUndefined();
  });

  it('PERIOD_OUTSIDE_YEAR for a from or an until in another year; the counter-check inside the year passes', () => {
    expect(checkUseStatement(request([usePeriod('2026-12-31', '2027-01-31')]))).toEqual({ kind: 'PERIOD_OUTSIDE_YEAR', index: 0, year: 2027 });
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-01-31'), usePeriod('2027-02-01', '2028-01-01')]))).toEqual({
      kind: 'PERIOD_OUTSIDE_YEAR',
      index: 1,
      year: 2027,
    });
    expect(checkUseStatement(request([usePeriod('2027-12-31', '2027-12-31')]))).toBeUndefined();
  });

  it('PERIOD_ORDER for from after until and for a period starting before the one before; equal starts overlap', () => {
    expect(checkUseStatement(request([usePeriod('2027-02-01', '2027-01-31')]))).toEqual({ kind: 'PERIOD_ORDER', index: 0 });
    expect(checkUseStatement(request([usePeriod('2027-06-01', '2027-06-30'), usePeriod('2027-01-01', '2027-01-31')]))).toEqual({
      kind: 'PERIOD_ORDER',
      index: 1,
    });
    expect(checkUseStatement(request([usePeriod('2027-06-01', '2027-06-30'), usePeriod('2027-06-01', '2027-07-31')]))).toEqual({
      kind: 'PERIODS_OVERLAP',
      index: 1,
    });
  });

  it('PERIODS_OVERLAP for a shared day; the next day after the until is no overlap (counter-check)', () => {
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-06-30'), usePeriod('2027-06-30', '2027-12-31')]))).toEqual({
      kind: 'PERIODS_OVERLAP',
      index: 1,
    });
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-06-30'), usePeriod('2027-07-01', '2027-12-31')]))).toBeUndefined();
  });

  it('REDUCED_RENT_INPUT_MISSING names each missing input, a forecast without its evidence and the reverse', () => {
    const full = reducedPeriod('2027-01-01', '2027-12-31', '300.00', '1000.00');
    expect(checkUseStatement(request([{ ...full, agreedRent: null, localRentEvidence: null }]))).toEqual({
      kind: 'REDUCED_RENT_INPUT_MISSING',
      index: 0,
      fields: ['agreedRent', 'localRentEvidence'],
    });
    expect(checkUseStatement(request([{ ...full, forecast: 'POSITIVE' }]))).toEqual({
      kind: 'REDUCED_RENT_INPUT_MISSING',
      index: 0,
      fields: ['forecastEvidence'],
    });
    expect(checkUseStatement(request([{ ...full, forecastEvidence: ['x'] }]))).toEqual({ kind: 'REDUCED_RENT_INPUT_MISSING', index: 0, fields: ['forecast'] });
    expect(checkUseStatement(request([full]))).toBeUndefined();
  });

  it('REDUCED_RENT_INPUT_NOT_ALLOWED names each input given on another use', () => {
    for (const use of ['FULL_RENT', 'OWN_USE_OR_FREE', 'VACANT'] as const) {
      expect(checkUseStatement(request([{ ...usePeriod('2027-01-01', '2027-12-31', use), localRent: eur('1000.00'), forecast: 'NEGATIVE' }]))).toEqual({
        kind: 'REDUCED_RENT_INPUT_NOT_ALLOWED',
        index: 0,
        fields: ['localRent', 'forecast'],
      });
    }
  });

  it('RENT_NOT_POSITIVE for a rent of 0.00 (a negative one is refused at the boundary, 400 NEGATIVE_AMOUNT)', () => {
    expect(checkUseStatement(request([reducedPeriod('2027-01-01', '2027-12-31', '0.00', '1000.00')]))).toEqual({
      kind: 'RENT_NOT_POSITIVE',
      index: 0,
      fields: ['agreedRent'],
    });
    expect(checkUseStatement(request([reducedPeriod('2027-01-01', '2027-12-31', '1.00', '0.00')]))).toEqual({
      kind: 'RENT_NOT_POSITIVE',
      index: 0,
      fields: ['localRent'],
    });
    expect(checkUseStatement(request([reducedPeriod('2027-01-01', '2027-12-31', '0.01', '0.01')]))).toBeUndefined();
  });

  it('the refusals in their order: outside the year before order before overlap before the inputs', () => {
    const outside = usePeriod('2028-01-01', '2028-01-31');
    const backwards = usePeriod('2027-05-01', '2027-04-01');
    expect(checkUseStatement(request([backwards, outside]))?.kind).toBe('PERIOD_OUTSIDE_YEAR');
    expect(checkUseStatement(request([usePeriod('2027-01-01', '2027-06-30'), usePeriod('2027-06-01', '2027-06-30'), backwards]))?.kind).toBe('PERIOD_ORDER');
    expect(checkUseStatement(request([{ ...usePeriod('2027-01-01', '2027-06-30'), forecast: 'POSITIVE' }, usePeriod('2027-06-01', '2027-12-31')]))?.kind).toBe(
      'PERIODS_OVERLAP',
    );
  });
});

describe('rules 1–3: the ratio, the band and tier, the share (DE_REDUCED_RENT@1)', () => {
  it('rule 1: the ratio exact in cents and reduced; the percentage for display, two decimals half even', () => {
    expect(rentRatio(eur('500.00'), eur('1200.00'))).toEqual({ numerator: 5n, denominator: 12n });
    expect(ratioPercent(rentRatio(eur('500.00'), eur('1200.00')))).toBe('41.67');
    expect(ratioPercent(rentRatio(eur('700.00'), eur('1200.00')))).toBe('58.33');
    expect(ratioPercent(rentRatio(eur('1.00'), eur('8.00')))).toBe('12.50');
    expect(ratioPercent(rentRatio(eur('3.00'), eur('8.00')))).toBe('37.50');
    expect(ratioPercent(rentRatio(eur('1.00'), eur('800.00')))).toBe('0.12');
  });

  it('rule 2 at the edges: 1/2 − ε BELOW_HALF, 1/2 FORECAST_DECIDES, 66/100 − ε FORECAST_DECIDES, 66/100 FROM_66, 1 and above FROM_66', () => {
    const q = (agreed: string, local: string) => bandOf(rentRatio(eur(agreed), eur(local)), rule.parameters);
    expect(q('499.99', '1000.00')).toBe('BELOW_HALF');
    expect(q('500.00', '1000.00')).toBe('FORECAST_DECIDES');
    expect(q('659.99', '1000.00')).toBe('FORECAST_DECIDES');
    expect(q('660.00', '1000.00')).toBe('FROM_66');
    expect(q('1000.00', '1000.00')).toBe('FROM_66');
    expect(q('1200.00', '1000.00')).toBe('FROM_66');
    // Mutation 1 (rounding before comparing): 65.5 % is no 66 %.
    expect(q('655.00', '1000.00')).toBe('FORECAST_DECIDES');
    expect(q('792.00', '1200.00')).toBe('FROM_66');
  });

  it('rule 2: the middle tier FULL only with a POSITIVE forecast, PARTIAL with NEGATIVE or none (question 5); the bands outside it ignore the forecast', () => {
    expect([tierOf('FORECAST_DECIDES', 'POSITIVE'), tierOf('FORECAST_DECIDES', 'NEGATIVE'), tierOf('FORECAST_DECIDES', null)]).toEqual([
      'FULL',
      'PARTIAL',
      'PARTIAL',
    ]);
    expect([tierOf('BELOW_HALF', 'POSITIVE'), tierOf('FROM_66', 'NEGATIVE'), tierOf('FROM_66', null)]).toEqual(['PARTIAL', 'FULL', 'FULL']);
  });

  it('rule 3: FULL_RENT and VACANT 1, OWN_USE_OR_FREE 0, REDUCED_RENT by its tier (FULL 1, PARTIAL q); q ≥ 1 is FULL with share 1', () => {
    const share = (p: UsePeriod) => periodShare(p, rule);
    expect(share(usePeriod('2027-01-01', '2027-12-31')).share).toEqual({ numerator: 1n, denominator: 1n });
    expect(share(usePeriod('2027-01-01', '2027-12-31', 'VACANT')).share).toEqual({ numerator: 1n, denominator: 1n });
    expect(share(usePeriod('2027-01-01', '2027-12-31', 'OWN_USE_OR_FREE')).share).toEqual({ numerator: 0n, denominator: 1n });
    expect(share(reducedPeriod('2027-01-01', '2027-12-31', '500.00', '1200.00'))).toEqual({
      ratio: { numerator: 5n, denominator: 12n },
      band: 'BELOW_HALF',
      tier: 'PARTIAL',
      share: { numerator: 5n, denominator: 12n },
    });
    expect(share(reducedPeriod('2027-01-01', '2027-12-31', '700.00', '1200.00'))).toMatchObject({
      band: 'FORECAST_DECIDES',
      tier: 'PARTIAL',
      share: { numerator: 7n, denominator: 12n },
    });
    expect(share(reducedPeriod('2027-01-01', '2027-12-31', '700.00', '1200.00', 'POSITIVE'))).toMatchObject({
      tier: 'FULL',
      share: { numerator: 1n, denominator: 1n },
    });
    expect(share(reducedPeriod('2027-01-01', '2027-12-31', '1300.00', '1200.00'))).toEqual({
      ratio: { numerator: 13n, denominator: 12n },
      band: 'FROM_66',
      tier: 'FULL',
      share: { numerator: 1n, denominator: 1n },
    });
  });

  it('rule 7 / question 7: no version before 2021; a REDUCED_RENT period then has no band nor tier, its share q up to 1', () => {
    expect(registry.select(REDUCED_RENT, '2020-12-31' as BusinessDate)).toBeUndefined();
    expect(registry.select(REDUCED_RENT, '2021-01-01' as BusinessDate)).toBe(DE_REDUCED_RENT_V1);
    expect(periodShare(reducedPeriod('2020-01-01', '2020-12-31', '500.00', '1200.00'), undefined)).toEqual({
      ratio: { numerator: 5n, denominator: 12n },
      band: null,
      tier: null,
      share: { numerator: 5n, denominator: 12n },
    });
    expect(periodShare(reducedPeriod('2020-01-01', '2020-12-31', '1300.00', '1200.00'), undefined).share).toEqual({ numerator: 1n, denominator: 1n });
  });
});
