import { describe, expect, it } from 'vitest';
import type { DeclaredAfa, ShorterUsefulLife } from './asset.js';
import type { ScheduleInput } from './schedule.js';
import {
  amount,
  codes,
  component,
  derive,
  deriveReleased,
  exactBasis,
  ownerIn,
  registry,
  releasedInput,
  sole,
  withParameters,
  yearOf,
} from './schedule-purchase.test-support.js';
import { A, B, C, W, X, acquisition, capitalized, day, eur, life, ownership } from './schedule.test-support.js';
import { EXTENSION, item, owner } from './schedule-items.test-support.js';
import { switchPlanOf } from './shorter-life.js';
import { DE_AFA_BUILDING_LINEAR_V1 } from './rules/de-afa-building-linear.js';
import { computeVersionEntries } from './version-compute.js';
import { inputFingerprint, truncateInputs } from './version-fingerprint.js';
import { identity, live } from './version.test-support.js';

/**
 * §59K (VC-X-160; Entscheidung des Projektinhabers, 2026-12-29, B1–B8 and the follow-up on question 3): an entry with
 * evidence from the start (Stichtag and document in the first year), entered after earlier years are closed. The
 * decision's example (synthetic, as H5 (c)): purchase 2015-04-01 (contract 2015-03-01), building part 180,000.00,
 * completed 1958 (band A of @1, 2 %, shorter below 50 years), one owner A, a report dated and valued 2015-04-01 with
 * `n` = 30, `O` = 2023, `L` = March 2045. The `1/30` series through 2022: 4,500.00 and seven years of 6,000.00, 46,500.00;
 * the band-rate series: 2,700.00 and seven years of 3,600.00, 27,900.00. No personal data.
 */

const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
const declared = (value: string, partyId = A, throughYear = 2022): DeclaredAfa => ({
  partyId,
  throughYear,
  amount: eur(value),
  evidenceReference: `Steuerbescheide bis ${throughYear} (synthetisch)`,
});
const report = (firstOpenYear: number | null, overrides: Partial<ShorterUsefulLife> = {}): ShorterUsefulLife =>
  life({
    usefulLifeYears: 30,
    evidence: {
      source: 'Gutachten zur Restnutzungsdauer',
      date: day('2015-04-01'),
      documentReference: 'Gutachten Nr. 0000-SYN',
      valuationDate: day('2015-04-01'),
    },
    reviewState: 'ADVISOR_CONFIRMED',
    releaseNote: NOTE,
    firstOpenYear,
    ...overrides,
  });
const example = (entries: readonly ShorterUsefulLife[]): ScheduleInput =>
  sole(
    exactBasis('180000.00', { contractDate: day('2015-03-01'), economicTransferDate: day('2015-04-01') }),
    { buildingCompletionYear: 1958, shorterUsefulLives: entries },
    { from: 2015, to: 2046 },
  );
/** A 3/5 and B 2/5 of the same purchase: bases 108,000.00 and 72,000.00. */
const twoOwners = (entries: readonly ShorterUsefulLife[]): ScheduleInput => {
  const a = acquisition(exactBasis('180000.00', { contractDate: day('2015-03-01'), economicTransferDate: day('2015-04-01') }));
  return {
    ...example(entries),
    acquisitions: [a],
    ownerships: [ownership(A, '3/5', '2015-04-01', null, a.id), ownership(B, '2/5', '2015-04-01', null, a.id)],
  };
};
const CLOSED = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022];
const of = (input: ScheduleInput, partyId: string, years: readonly number[], released = true) => {
  const c = component((released ? deriveReleased : derive)(input));
  return years.map((y) => {
    const found = c.years.find((x) => x.year === y);
    return found === undefined ? null : amount(ownerIn(found, partyId)?.amount);
  });
};
const reasonsOf = (input: ScheduleInput, partyId: string, year: number, released = true) =>
  ownerIn(yearOf(component((released ? deriveReleased : derive)(input)), year), partyId)?.reasons ?? [];
const flagsOf = (input: ScheduleInput, partyId: string, year: number) => codes(ownerIn(yearOf(component(deriveReleased(input)), year), partyId)?.flags ?? []);
const sumOf = (values: readonly (string | null)[]) => values.reduce((s, v) => s + BigInt((v ?? '0').replace('.', '')), 0n);
const OPEN = Array.from({ length: 22 }, (_, i) => 2023 + i);
/** Today's behaviour before §59K (a test registry): an entry from the start is FROM_START whatever its first open year. */
const before160 = withParameters((p) => ({ ...p, shorterUsefulLife: { ...p.shorterUsefulLife, fromStartClosedYears: 'NONE' } }));

describe('the switch plan of an entry from the start (§59K rules 1–3, pure)', () => {
  const parameters = DE_AFA_BUILDING_LINEAR_V1.parameters.shorterUsefulLife;
  const F = 2015 * 12 + 3;
  const plan = (firstOpenYear: number | null, p = parameters) =>
    switchPlanOf({ firstMonth: F, valuationDate: day('2015-04-01'), evidenceDate: day('2015-04-01'), firstOpenYear, usefulLifeYears: 30, parameters: p });

  it('O > Y1: S January of O, L = F + 12·n − 1 not moved by S, the years Y1 … O − 1 closed; O = Y1 FROM_START; none: missing', () => {
    expect(plan(2023)).toEqual({
      kind: 'SWITCH',
      baseMonth: F,
      switchMonth: 2023 * 12,
      lastMonth: 2045 * 12 + 2,
      firstOpenYearMissing: false,
      closedYears: { from: 2015, to: 2022, firstOpenYear: 2023 },
      fromStart: true,
    });
    expect(plan(2015).kind).toBe('FROM_START');
    expect(plan(null)).toMatchObject({ kind: 'SWITCH', switchMonth: F, firstOpenYearMissing: true, fromStart: true });
    // `NONE` (before §59K): FROM_START whatever O.
    expect(plan(2023, { ...parameters, fromStartClosedYears: 'NONE' }).kind).toBe('FROM_START');
    expect(plan(null, { ...parameters, fromStartClosedYears: 'NONE' }).kind).toBe('FROM_START');
  });
});

describe('edge case 1: the decision’s example (§59K test 1)', () => {
  it('declared 46,500.00 matches the 1/30 series: the closed years show it, R = 133,500.00 from January 2023, 6,000.00 a year, 1,500.00 in 2045', () => {
    const input = example([report(2023, { declaredAfa: [declared('46500.00')] })]);
    expect(of(input, A, CLOSED)).toEqual(['4500.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00']);
    expect(sumOf(of(input, A, CLOSED))).toBe(4650000n);
    expect(of(input, A, OPEN)).toEqual(OPEN.map(() => '6000.00'));
    expect(of(input, A, [2045, 2046])).toEqual(['1500.00', null]);
    expect(sumOf(of(input, A, [...CLOSED, ...OPEN, 2045]))).toBe(18000000n);
    for (const y of CLOSED) expect(flagsOf(input, A, y)).toContain('SHORTER_LIFE_YEAR_CLOSED');
    expect(flagsOf(input, A, 2023)).not.toContain('SHORTER_LIFE_YEAR_CLOSED');
    expect(ownerIn(yearOf(component(deriveReleased(input)), 2022), A)?.residualValue?.amount).toBe('133500.00');
    // The release block shows the values of this series: S 2023-01, R 133,500.00, L 2045-03.
    expect(component(derive(input)).shorterUsefulLifeRelease).toMatchObject({
      switchMonth: '2023-01',
      lastMonth: '2045-03',
      residualValues: [{ partKey: `OWNER:${A}`, amount: { amount: '133500.00' } }],
    });
    // The flag's details are §59I edge case 2's.
    expect(ownerIn(yearOf(component(deriveReleased(input)), 2016), A)?.flags).toContainEqual({
      code: 'SHORTER_LIFE_YEAR_CLOSED',
      details: { acquisitionId: W, valuationDate: '2015-04-01', firstOpenYear: 2023 },
    });
  });

  it('declared 27,900.00 matches the band-rate series (H5 (c)): the closed years show 2,700.00 and 3,600.00, R = 152,100.00, 6,835.96 a year, 1,708.88 in 2045', () => {
    const input = example([report(2023, { declaredAfa: [declared('27900.00')] })]);
    expect(of(input, A, CLOSED)).toEqual(['2700.00', '3600.00', '3600.00', '3600.00', '3600.00', '3600.00', '3600.00', '3600.00']);
    expect(sumOf(of(input, A, CLOSED))).toBe(2790000n);
    expect(of(input, A, OPEN)).toEqual(OPEN.map(() => '6835.96'));
    expect(of(input, A, [2045, 2046])).toEqual(['1708.88', null]);
    expect(sumOf(of(input, A, [...CLOSED, ...OPEN, 2045]))).toBe(18000000n);
    for (const y of CLOSED) expect(flagsOf(input, A, y)).toContain('SHORTER_LIFE_YEAR_CLOSED');
    expect(component(derive(input)).shorterUsefulLifeRelease?.residualValues).toEqual([
      { partKey: `OWNER:${A}`, ownerPartyId: A, amount: expect.objectContaining({ amount: '152100.00' }) },
    ]);
  });

  it('declared 30,000.00 (neither series): from 2023 not computable, DECLARED_AFA_DIFFERS naming both series; the closed years show 1/30', () => {
    const input = example([report(2023, { declaredAfa: [declared('30000.00')] })]);
    expect(of(input, A, CLOSED)).toEqual(['4500.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00', '6000.00']);
    expect(of(input, A, [2023, 2030, 2045])).toEqual([null, null, null]);
    expect(reasonsOf(input, A, 2023)).toEqual([
      {
        code: 'DECLARED_AFA_DIFFERS',
        details: {
          acquisitionId: W,
          throughYear: 2022,
          declaredAfa: { amount: '30000.00', currency: 'EUR' },
          computedAfa: { amount: '46500.00', currency: 'EUR' },
          bandRateAfa: { amount: '27900.00', currency: 'EUR' },
        },
      },
    ]);
    for (const y of CLOSED) expect(flagsOf(input, A, y)).toContain('SHORTER_LIFE_YEAR_CLOSED');
  });

  it('one cent off either series (27,900.01, 27,899.99, 46,499.99, 46,500.01): matching neither, DECLARED_AFA_DIFFERS', () => {
    for (const value of ['27900.01', '27899.99', '46499.99', '46500.01']) {
      const input = example([report(2023, { declaredAfa: [declared(value)] })]);
      expect(codes(reasonsOf(input, A, 2023)), value).toEqual(['DECLARED_AFA_DIFFERS']);
      expect(of(input, A, [2022, 2023]), value).toEqual(['6000.00', null]);
    }
  });

  it('no declared AfA: SHORTER_USEFUL_LIFE_RELEASE_MISSING naming DECLARED_AFA; one through another year than O − 1 counts as none', () => {
    for (const rows of [[], [declared('46500.00', A, 2023)], [declared('40500.00', A, 2021)]]) {
      const input = example([report(2023, { declaredAfa: rows })]);
      expect(reasonsOf(input, A, 2023)).toEqual([{ code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: { acquisitionId: W, missing: ['DECLARED_AFA'] } }]);
      expect(of(input, A, [2022, 2023])).toEqual(['6000.00', null]);
    }
  });
});

describe('the first year open, and the first open year missing (§59K tests 2 and 3)', () => {
  const years = (input: ScheduleInput, reg = registry) => JSON.stringify(component(derive(input, reg)).years);

  it('O = Y1: byte-identical to today’s FROM_START, for a Stichtag in F’s month and later in the first year; a declared AfA is not read', () => {
    for (const valuationDate of ['2015-04-01', '2015-11-30']) {
      const evidence = { source: 'Gutachten zur Restnutzungsdauer', date: day(valuationDate), documentReference: null, valuationDate: day(valuationDate) };
      const today = example([report(null, { evidence, reviewState: 'CONFIRMED', releaseNote: null })]);
      const open = example([report(2015, { evidence, reviewState: 'CONFIRMED', releaseNote: null })]);
      expect(years(open)).toBe(years(today, before160));
      expect(JSON.stringify(component(derive(open)).flags)).toBe(JSON.stringify(component(derive(today, before160)).flags));
      expect(component(derive(open)).shorterUsefulLifeRelease).toBeNull();
      expect(of(open, A, [2015, 2016, 2045, 2046], false)).toEqual(['4500.00', '6000.00', '1500.00', null]);
    }
  });

  it('without O: every year from Y1 not computable, FIRST_OPEN_YEAR in missing; under NONE today’s behaviour', () => {
    const input = example([report(null, { declaredAfa: [declared('46500.00')] })]);
    expect(of(input, A, [2015, 2016, 2023], false)).toEqual([null, null, null]);
    expect(reasonsOf(input, A, 2015, false)).toEqual([
      { code: 'SHORTER_USEFUL_LIFE_RELEASE_MISSING', details: { acquisitionId: W, missing: ['FIRST_OPEN_YEAR', 'CONFIRMED_VALUES'] } },
    ]);
    const user = example([report(null, { reviewState: 'CONFIRMED', releaseNote: null })]);
    expect(reasonsOf(user, A, 2015, false)[0]?.details['missing']).toEqual([
      'ADVISOR_CONFIRMED',
      'RELEASE_NOTE',
      'FIRST_OPEN_YEAR',
      'CONFIRMED_VALUES',
      'DECLARED_AFA',
    ]);
    // The test registry of before §59K: FROM_START, 4,500.00 and 6,000.00 a year, no release asked for.
    expect(of(user, A, [2015, 2016, 2023], false).length).toBe(3);
    expect(
      component(derive(user, before160))
        .years.slice(0, 2)
        .map((y) => [y.year, amount(ownerIn(y, A)?.amount), y.calculationStatus]),
    ).toEqual([
      [2015, '4500.00', 'CALCULATED'],
      [2016, '6000.00', 'CALCULATED'],
    ]);
  });
});

describe('the release (§59K rule 3, test 4): each item missing alone', () => {
  const missingOf = (entry: ShorterUsefulLife, released = true) => reasonsOf(example([entry]), A, 2023, released)[0]?.details['missing'];
  const full = () => report(2023, { declaredAfa: [declared('46500.00')] });

  it('ADVISOR_CONFIRMED, EVIDENCE, RELEASE_NOTE, DECLARED_AFA, CONFIRMED_VALUES: each named alone, the closed years stand', () => {
    expect(reasonsOf(example([full()]), A, 2023)).toEqual([]);
    expect(missingOf({ ...full(), reviewState: 'CONFIRMED' }, false)).toEqual(['ADVISOR_CONFIRMED', 'CONFIRMED_VALUES']);
    expect(missingOf({ ...full(), evidence: { ...full().evidence, documentReference: null } })).toEqual(['EVIDENCE']);
    expect(missingOf({ ...full(), releaseNote: null })).toEqual(['RELEASE_NOTE']);
    expect(missingOf({ ...full(), declaredAfa: [] })).toEqual(['DECLARED_AFA']);
    expect(missingOf(full(), false)).toEqual(['CONFIRMED_VALUES']);
    for (const entry of [
      { ...full(), reviewState: 'CONFIRMED' as const },
      { ...full(), releaseNote: null },
    ]) {
      expect(of(example([entry]), A, [2022, 2023], false)).toEqual(['6000.00', null]);
    }
  });

  it('a user’s CONFIRMED is no release: not computable from O even with everything else and the declared AfA matching', () => {
    const user = { ...full(), reviewState: 'CONFIRMED' as const };
    expect(of(example([user]), A, [2023], false)).toEqual([null]);
    expect(codes(reasonsOf(example([user]), A, 2023, false))).toEqual(['SHORTER_USEFUL_LIFE_RELEASE_MISSING']);
  });
});

describe('several owners (§59K edge case 5, test 5)', () => {
  it('A matches the 1/30 series, B differs: only B’s years from O not computable, A’s residual spread', () => {
    const input = twoOwners([report(2023, { declaredAfa: [declared('27900.00', A), declared('12345.67', B)] })]);
    expect(of(input, A, [2015, 2016, 2022, 2023, 2045])).toEqual(['2700.00', '3600.00', '3600.00', '3600.00', '900.00']);
    expect(of(input, B, [2022, 2023])).toEqual(['2400.00', null]);
    expect(reasonsOf(input, B, 2023)).toEqual([
      {
        code: 'DECLARED_AFA_DIFFERS',
        details: {
          acquisitionId: W,
          throughYear: 2022,
          declaredAfa: { amount: '12345.67', currency: 'EUR' },
          computedAfa: { amount: '18600.00', currency: 'EUR' },
          bandRateAfa: { amount: '11160.00', currency: 'EUR' },
        },
      },
    ]);
    expect(reasonsOf(input, A, 2023)).toEqual([]);
  });

  it('A matches the 1/30 series, B the band-rate series: both computable, each with its own closed years and residual', () => {
    const input = twoOwners([report(2023, { declaredAfa: [declared('27900.00', A), declared('11160.00', B)] })]);
    // A: R 80,100.00 over 267 months, 3,600.00 a year, 900.00 in 2045.
    expect(of(input, A, [2015, 2022, 2023, 2044, 2045])).toEqual(['2700.00', '3600.00', '3600.00', '3600.00', '900.00']);
    // B: the band, 1,080.00 and 1,440.00; R 60,840.00, round(60,840.00 × 12 ÷ 267) = 2,734.38, 683.64 in 2045.
    expect(of(input, B, [2015, 2016, 2022, 2023, 2044, 2045])).toEqual(['1080.00', '1440.00', '1440.00', '2734.38', '2734.38', '683.64']);
    expect(sumOf(of(input, A, [...CLOSED, ...OPEN, 2045]))).toBe(10800000n);
    expect(sumOf(of(input, B, [...CLOSED, ...OPEN, 2045]))).toBe(7200000n);
    expect(component(derive(input)).shorterUsefulLifeRelease?.residualValues?.map((r) => [r.ownerPartyId, r.amount.amount])).toEqual(
      [
        [A, '80100.00'],
        [B, '60840.00'],
      ].sort((x, y) => (`OWNER:${x[0]}` < `OWNER:${y[0]}` ? -1 : 1)),
    );
    // The reverse: A the band, B 1/30; each owner on its own.
    const reverse = twoOwners([report(2023, { declaredAfa: [declared('16740.00', A), declared('18600.00', B)] })]);
    expect(of(reverse, A, [2016, 2023])).toEqual(['2160.00', '4101.57']);
    expect(of(reverse, B, [2016, 2023])).toEqual(['2400.00', '2400.00']);
  });
});

describe('the life ends before O (§59K edge case 4, test 6)', () => {
  it('n = 5 from 2015, O = 2023 (S > L): the closed years stay at 1/5 through L, no residual and no value to confirm', () => {
    const input = example([report(2023, { usefulLifeYears: 5, declaredAfa: [declared('180000.00')] })]);
    expect(of(input, A, [2015, 2016, 2019, 2020, 2021, 2023], false)).toEqual(['27000.00', '36000.00', '36000.00', '9000.00', null, null]);
    const block = component(derive(input)).shorterUsefulLifeRelease;
    expect(block).toMatchObject({ switchMonth: '2023-01', lastMonth: '2020-03', residualValues: null });
    expect(block?.text).toContain('kein Wert zu bestätigen');
  });
});

describe('the recorded inputs (§60; §59K edge case 7)', () => {
  it('the stored inputs recompute to the derivation’s entries, per owner and series, every throughYear, to the cent', () => {
    for (const rows of [[declared('46500.00', A)], [declared('27900.00', A)]]) {
      const state = live(releasedInput(example([report(2023, { declaredAfa: rows })])), registry, 2046);
      expect(state.inputs.components[0]?.acquisition?.shorterLifeFirstOpenYear).toBe(2023);
      for (const through of [2022, 2023, 2045, 2046]) {
        expect(computeVersionEntries(truncateInputs(state.inputs, through), registry, 2015, through)).toEqual(state.entries.filter((e) => e.year <= through));
      }
    }
    const two = live(releasedInput(twoOwners([report(2023, { declaredAfa: [declared('27900.00', A), declared('11160.00', B)] })])), registry, 2046);
    expect(two.entries.some((e) => e.year === 2023)).toBe(true);
    expect(computeVersionEntries(two.inputs, registry, 2015, 2046)).toEqual(two.entries);
  });
});

describe('later costs in the pool (§59K edge case 8)', () => {
  const withCost = (entry: ShorterUsefulLife, date: string) => ({
    ...example([entry]),
    capitalizedItems: [capitalized(EXTENSION, date, '26700.00', [[A, '1/1']])],
  });
  const rows = (input: ScheduleInput) => item(deriveReleased(input)).years.map((y) => [y.year, amount(owner(y, A)?.amount)]);

  it('a cost in a closed year (spread again from S) and one after O, to L 2045-03: for 26,700.00 the figures of O = Y1; a differing owner’s part stops from O', () => {
    for (const date of ['2020-03-03', '2025-06-10']) {
      const matched = rows(withCost(report(2023, { declaredAfa: [declared('46500.00')] }), date));
      const fromStart = rows(withCost(report(2015), date));
      expect(matched, date).toEqual(fromStart);
      expect(matched[matched.length - 1]?.[0], date).toBe(2045);
      expect(sumOf(matched.map(([, a]) => a as string)), date).toBe(2670000n);
    }
    // The owner matching the band-rate series: the cost still runs as for FROM_START (the purchase's months before S are not read).
    expect(rows(withCost(report(2023, { declaredAfa: [declared('27900.00')] }), '2020-03-03'))).toEqual(rows(withCost(report(2015), '2020-03-03')));
    const differs = item(deriveReleased(withCost(report(2023, { declaredAfa: [declared('30000.00')] }), '2020-03-03')));
    const at = (year: number) => differs.years.find((y) => y.year === year);
    expect([amount(owner(at(2022), A)?.amount), amount(owner(at(2023), A)?.amount)]).toEqual([
      rows(withCost(report(2015), '2020-03-03')).find(([y]) => y === 2022)?.[1],
      null,
    ]);
    expect(codes(owner(at(2023), A)?.reasons ?? [])).toEqual(['DECLARED_AFA_DIFFERS']);
  });
});

describe('later costs in the pool spread again from S (§59K edge case 8, "as for a switch")', () => {
  // A cost whose FROM_START fixed amount differs from the amount of its value left at S spread again over S … L (267
  // months): synthetic, found by search; 10,259.91 on 2016-11-20.
  const cost = (entry: ShorterUsefulLife) => ({
    ...example([entry]),
    capitalizedItems: [capitalized(EXTENSION, '2016-11-20', '10259.91', [[A, '1/1']])],
  });
  const rows = (input: ScheduleInput) => item(deriveReleased(input)).years.map((y) => [y.year, amount(owner(y, A)?.amount)] as const);
  const cents = (v: string | null | undefined) => BigInt((v ?? '0').replace('.', ''));
  const halfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

  it('the closed years show FROM_START’s amounts; from 2023 round((K − shown) × 12 ÷ 267) a year, the remainder in 2045', () => {
    const matched = rows(cost(report(2023, { declaredAfa: [declared('46500.00')] })));
    const fromStart = rows(cost(report(2015)));
    const closed = (r: typeof matched) => r.filter(([y]) => y < 2023);
    expect(closed(matched)).toEqual(closed(fromStart));
    const shown = closed(matched).reduce((s, [, a]) => s + cents(a), 0n);
    const yearly = halfUp((1025991n - shown) * 12n, 267n);
    for (const [year, value] of matched.filter(([y]) => y >= 2023 && y < 2045)) expect(cents(value), String(year)).toBe(yearly);
    expect(cents(matched.find(([y]) => y === 2045)?.[1])).toBe(1025991n - shown - 22n * yearly);
    expect(matched[matched.length - 1]?.[0]).toBe(2045);
    // Here the spread again moves a cent a year against FROM_START (350.76 against 350.77) and 2045 (87.80 against 87.58).
    expect([matched.find(([y]) => y === 2023)?.[1], matched.find(([y]) => y === 2045)?.[1]]).toEqual(['350.76', '87.80']);
    expect([fromStart.find(([y]) => y === 2023)?.[1], fromStart.find(([y]) => y === 2045)?.[1]]).toEqual(['350.77', '87.58']);
  });

  it('the stored inputs recompute the spread again to the cent (§60)', () => {
    const state = live(releasedInput(cost(report(2023, { declaredAfa: [declared('46500.00')] }))), registry, 2046);
    expect(computeVersionEntries(state.inputs, registry, 2015, 2046)).toEqual(state.entries);
  });
});

describe('the rounding of the cumulative series and a share reduced before O (§59K rule 3, edge case 6)', () => {
  it('a cumulative 1/30 series with half a cent or more (basis 180,000.02: 4,650,000.52 cents) rounds half-up to 46,500.01, which then matches', () => {
    const input = sole(
      exactBasis('180000.02', { contractDate: day('2015-03-01'), economicTransferDate: day('2015-04-01') }),
      { buildingCompletionYear: 1958, shorterUsefulLives: [report(2023, { declaredAfa: [declared('46500.01')] })] },
      { from: 2015, to: 2046 },
    );
    expect(reasonsOf(input, A, 2023)).toEqual([]);
    expect(ownerIn(yearOf(component(deriveReleased(input)), 2022), A)?.residualValue?.amount).toBe('133500.01');
    const truncated = sole(
      exactBasis('180000.02', { contractDate: day('2015-03-01'), economicTransferDate: day('2015-04-01') }),
      { buildingCompletionYear: 1958, shorterUsefulLives: [report(2023, { declaredAfa: [declared('46500.00')] })] },
      { from: 2015, to: 2046 },
    );
    expect(reasonsOf(truncated, A, 2023)).toEqual([
      {
        code: 'DECLARED_AFA_DIFFERS',
        details: {
          acquisitionId: W,
          throughYear: 2022,
          declaredAfa: { amount: '46500.00', currency: 'EUR' },
          computedAfa: { amount: '46500.01', currency: 'EUR' },
          bandRateAfa: { amount: '27900.00', currency: 'EUR' },
        },
      },
    ]);
  });

  it('A sells half on 2019-07-01: the still-held fraction at S decides (PART, as §59I edge case 8), A never reaches the switch, its declared AfA is not compared', () => {
    const base = example([report(2023, { declaredAfa: [declared('36000.00')] })]);
    const sale = acquisition({
      id: X,
      purchasePrice: eur('90000.00'),
      acquiredShare: { numerator: 1, denominator: 2 },
      contractDate: day('2019-05-15'),
      economicTransferDate: day('2019-07-01'),
      sellerPartyIds: [A],
      allocation: {
        id: '0000bbbb-0000-4000-8000-000000000160',
        method: 'PURCHASE_CONTRACT',
        reviewState: 'CONFIRMED',
        totalAllocableAmount: eur('90000.00'),
        buildingAmount: eur('90000.00'),
      },
    });
    const input: ScheduleInput = {
      ...base,
      acquisitions: [...base.acquisitions, sale],
      ownerships: [ownership(A, '1/1', '2015-04-01', '2019-06-30', W), ownership(A, '1/2', '2019-07-01', null, W), ownership(C, '1/2', '2019-07-01', null, X)],
    };
    const c = component(deriveReleased(input));
    // The closed years at 1/30 of A's weighted part: 6,000.00 through 2018, 4,500.00 in 2019 (6 + 6 × ½), 3,000.00 after.
    expect([2018, 2019, 2022].map((y) => amount(ownerIn(yearOf(c, y), A)?.amount))).toEqual(['6000.00', '4500.00', '3000.00']);
    // From O not computable for A (SHARE_REDUCED_BEFORE_SWITCH, as §59I edge case 8): its declared AfA is not compared.
    expect(reasonsOf(input, A, 2023)).toEqual([
      {
        code: 'SHORTER_USEFUL_LIFE_RESIDUAL_NOT_SUPPORTED',
        details: {
          acquisitionId: W,
          evidenceDate: '2015-04-01',
          valuationDate: '2015-04-01',
          firstYear: 2015,
          fromYear: 2023,
          cause: 'SHARE_REDUCED_BEFORE_SWITCH',
        },
      },
    ]);
    expect([2023, 2045].map((y) => amount(ownerIn(yearOf(c, y), A)?.amount))).toEqual([null, null]);
    // The release block names A's value left from its own weighted cumulative: 180,000.00 − 36,000.00.
    expect(component(derive(input)).shorterUsefulLifeRelease?.residualValues?.map((r) => [r.ownerPartyId, r.amount.amount])).toEqual([[A, '144000.00']]);
  });
});

describe('the fingerprint (§60; §59K edge case 7)', () => {
  it('on an entry from the start the declared AfA reaches the first year: another amount changes the fingerprint of 2015', () => {
    // One input, its entry swapped (the same Ownership ids, so only the declared AfA differs).
    const shared = example([]);
    const fp = (value: string, year: number) =>
      inputFingerprint(
        live(releasedInput({ ...shared, asset: { ...shared.asset, shorterUsefulLives: [report(2023, { declaredAfa: [declared(value)] })] } }), registry, 2046)
          .inputs,
        year,
        identity,
      );
    expect(fp('46500.00', 2015)).not.toBe(fp('27900.00', 2015));
    expect(fp('46500.00', 2015)).toBe(fp('46500.00', 2015));
  });
});
