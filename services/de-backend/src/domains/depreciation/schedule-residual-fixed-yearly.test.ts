import { describe, expect, it } from 'vitest';
import type { DeclaredAfa, ShorterUsefulLife } from './asset.js';
import { ZERO, frac, type Frac } from './exact.js';
import { fixedYearlyAmounts } from './fixed-yearly-spread.js';
import type { ScheduleInput } from './schedule.js';
import { amount, component, deriveReleased as derive, exactBasis, ownerIn, registry, sole, yearOf } from './schedule-purchase.test-support.js';
import { EXTENSION, item, owner } from './schedule-items.test-support.js';
import { A, B, C, W, X, acquisition, capitalized, day, eur, life, ownership } from './schedule.test-support.js';
import { computeVersionEntries } from './version-compute.js';
import { truncateInputs } from './version-fingerprint.js';
import { live } from './version.test-support.js';

/**
 * §59I "Amendment: the yearly amount of the residual spread" (VC-X-150; Entscheidung des Projektinhabers, 2026-12-28,
 * Punkt 3 and #683: 1–3 as proposed, 4 and 5 differing): from `S` each owner part shows the fixed yearly amount
 * `round(R_i × 12 ÷ N)`, a switch year with `k` months `round(R_i × k ÷ N)`, the remainder in the last held year; the same
 * for a later cost spread to the same `L` (rule 8). The owner's January example to the cent (291,000.00 over 282 months:
 * 23 × 12,382.98 + 6,191.46) and the Kanzlei's H2 figures (Steuerrecherche 2026-12-28, H2a: 1,692.31; 14,075.29;
 * 7,037.57). Synthetic: one building, basis 300,000.00, first month July 2024, completed 1990 (band 2 %), a Gutachten of
 * `n` = 24 years with the Stichtag 2025-07-01 and the first open year 2026, so `S` = January 2026 and `L` = June 2049.
 */

const NOTE = 'Restwert ab dem ersten offenen Jahr freigegeben, Steuerberatung (synthetisch)';
const declared = (value: string, throughYear: number, partyId = A): DeclaredAfa => ({
  partyId,
  throughYear,
  amount: eur(value),
  evidenceReference: `Steuerbescheide bis ${throughYear} (synthetisch)`,
});
const gutachten = (declaredAfa: readonly DeclaredAfa[], overrides: Partial<ShorterUsefulLife> = {}): ShorterUsefulLife =>
  life({
    usefulLifeYears: 24,
    evidence: {
      source: 'Gutachten zur Restnutzungsdauer',
      date: day('2025-07-01'),
      documentReference: 'Gutachten Nr. 0000-SYN',
      valuationDate: day('2025-07-01'),
    },
    reviewState: 'ADVISOR_CONFIRMED',
    releaseNote: NOTE,
    firstOpenYear: 2026,
    declaredAfa,
    ...overrides,
  });
const january = (extra: Partial<ScheduleInput> = {}, declaredAfa: readonly DeclaredAfa[] = [declared('9000.00', 2025)]): ScheduleInput =>
  sole(
    exactBasis('300000.00', { contractDate: day('2024-06-01'), economicTransferDate: day('2024-07-01') }),
    { buildingCompletionYear: 1990, shorterUsefulLives: [gutachten(declaredAfa)] },
    { from: 2024, to: 2060, ...extra },
  );
const twoOwners = (extra: Partial<ScheduleInput> = {}) =>
  january({ ownerships: [ownership(A, '3/5', '2024-07-01', null, W), ownership(B, '2/5', '2024-07-01', null, W)], ...extra }, [
    declared('5400.00', 2025),
    declared('3600.00', 2025, B),
  ]);
/** A sale of `share` by A to C on `transfer` (C's own purchase X, no entry). */
const saleToC = (share: '1/2' | '1/1', transfer: string): ScheduleInput => {
  const base = january();
  const [numerator, denominator] = share.split('/').map(Number) as [number, number];
  return {
    ...base,
    acquisitions: [
      ...base.acquisitions,
      acquisition({
        id: X,
        purchasePrice: eur('100000.00'),
        acquiredShare: { numerator, denominator },
        contractDate: day('2030-05-15'),
        economicTransferDate: day(transfer),
        sellerPartyIds: [A],
        allocation: {
          id: '0000bbbb-0000-4000-8000-000000000150',
          method: 'PURCHASE_CONTRACT',
          reviewState: 'CONFIRMED',
          totalAllocableAmount: eur('100000.00'),
          buildingAmount: eur('100000.00'),
        },
      }),
    ],
    ownerships:
      share === '1/1'
        ? [ownership(A, '1/1', '2024-07-01', '2030-06-30', W), ownership(C, '1/1', transfer, null, X)]
        : [ownership(A, '1/1', '2024-07-01', '2030-06-30', W), ownership(A, '1/2', transfer, null, W), ownership(C, '1/2', transfer, null, X)],
  };
};
const cents = (value: string | null | undefined) => BigInt((value ?? '0').replace('.', ''));
const euros = (c: bigint) => `${c < 0n ? '-' : ''}${(c < 0n ? -c : c) / 100n}.${String((c < 0n ? -c : c) % 100n).padStart(2, '0')}`;
const ownerRows = (input: ScheduleInput, party = A, index = 0) =>
  component(derive(input), index).years.map((y) => [y.year, amount(ownerIn(y, party)?.amount)] as const);
const itemRows = (input: ScheduleInput, party = A) => item(derive(input)).years.map((y) => [y.year, amount(owner(y, party)?.amount)] as const);
const sum = (rows: readonly (readonly [number, string | null])[]) => euros(rows.reduce((s, [, a]) => s + cents(a), 0n));
const years = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const fractions = (entries: readonly (readonly [number, Frac])[]) => new Map(entries);
const full = (from: number, to: number) => years(from, to).map((y) => [y, frac(12n, 1n)] as const);

describe('fixedYearlyAmounts (§59I amendment rules 1–5, pure)', () => {
  it('the owner’s January example: round(291,000.00 × 12 ÷ 282) = 12,382.98 in 23 years, the remainder 6,191.46', () => {
    const amounts = fixedYearlyAmounts(29_100_000n, 282, fractions([...full(2026, 2048), [2049, frac(6n, 1n)]]));
    expect(years(2026, 2048).map((y) => amounts.get(y))).toEqual(Array.from({ length: 23 }, () => 1_238_298n));
    expect(amounts.get(2049)).toBe(619_146n);
    expect([...amounts.values()].reduce((s, a) => s + a, 0n)).toBe(29_100_000n);
  });

  it('the July example (rule 3): 6 months from S round(291,000.00 × 6 ÷ 282) = 6,191.49, 22 full years, the last year 12,382.95', () => {
    const amounts = fixedYearlyAmounts(29_100_000n, 282, fractions([[2026, frac(6n, 1n)], ...full(2027, 2049)]));
    expect(amounts.get(2026)).toBe(619_149n);
    expect(years(2027, 2048).every((y) => amounts.get(y) === 1_238_298n)).toBe(true);
    expect(amounts.get(2049)).toBe(1_238_295n);
  });

  it('year(S) = year(L) shows R (rule 4); R = 0.00 shows 0.00 in every year (edge case 1)', () => {
    expect(fixedYearlyAmounts(123_457n, 7, fractions([[2030, frac(7n, 1n)]]))).toEqual(new Map([[2030, 123_457n]]));
    expect([...fixedYearlyAmounts(0n, 30, fractions([[2030, frac(6n, 1n)], ...full(2031, 2032)])).values()]).toEqual([0n, 0n, 0n]);
  });

  it('half-up to the cent: 0.01 over 24 months is 0.01 in the first year (half-up of 0.005), the remainder 0.00', () => {
    expect([...fixedYearlyAmounts(1n, 24, fractions(full(2030, 2031))).values()]).toEqual([1n, 0n]);
  });

  it('weighted months (rule 5): a year shows round(R × Σf ÷ N); the last held year the remainder to round(R × Σ_all f ÷ N)', () => {
    const half = frac(1n, 2n);
    const amounts = fixedYearlyAmounts(36_000n, 36, fractions([...full(2030, 2031), [2032, frac(6n, 1n)], [2033, ZERO]]));
    expect([...amounts.entries()]).toEqual([
      [2030, 12_000n],
      [2031, 12_000n],
      [2032, 6_000n],
      [2033, 0n],
    ]);
    const reduced = fixedYearlyAmounts(
      29_100_000n,
      282,
      fractions([
        [2026, frac(12n, 1n)],
        [2027, frac(9n, 1n)],
        [2028, frac(6n, 1n)],
        [2029, half],
      ]),
    );
    // 9 held months in 2027 (6 in full, 6 at 1/2), the last held year 2029 takes the remainder to round(R × 27.5 ÷ 282).
    expect([reduced.get(2027), reduced.get(2028), reduced.get(2029)]).toEqual([928_723n, 619_149n, 2_837_766n - 1_238_298n - 928_723n - 619_149n]);
  });

  it('a refund (negative value) spreads with the same sign; its remainder is negative and allowed', () => {
    expect([...fixedYearlyAmounts(-29_100_000n, 282, fractions([...full(2026, 2048), [2049, frac(6n, 1n)]])).values()].at(-1)).toBe(-619_146n);
  });
});

/**
 * VC-X-162 (Entscheidung des Projektinhabers, 2026-12-29, A2): „Jahresbetrag A = round_half_up(R × 12 ÷ N); würde der
 * Rest im letzten Jahr negativ, wird stattdessen abgerundet (A = floor auf den Cent). Der Rest im letzten Jahr ist dann nie
 * negativ. Keine Fehlermeldung als Zwischenlösung“.
 */
describe('fixedYearlyAmounts: rounded down when the remainder would be negative (VC-X-162)', () => {
  const total = (amounts: Map<number, bigint>) => [...amounts.values()].reduce((s, a) => s + a, 0n);

  it('0.39 over 282 months: half-up 0.02 × 23 = 0.46 would leave −0.07, so A = floor(39 × 12 ÷ 282) = 0.01 and the last year 0.16', () => {
    const amounts = fixedYearlyAmounts(39n, 282, fractions([...full(2026, 2048), [2049, frac(6n, 1n)]]));
    expect(years(2026, 2048).map((y) => amounts.get(y))).toEqual(Array.from({ length: 23 }, () => 1n));
    expect(amounts.get(2049)).toBe(16n);
    expect(total(amounts)).toBe(39n);
  });

  it('counter-case: half-up kept while its remainder stays non-negative (the January example, 12,382.98 is not rounded down)', () => {
    const amounts = fixedYearlyAmounts(29_100_000n, 282, fractions([...full(2026, 2048), [2049, frac(6n, 1n)]]));
    expect(amounts.get(2026)).toBe(1_238_298n);
    expect(amounts.get(2049)).toBe(619_146n);
  });

  it('the boundary: a remainder of exactly 0.00 keeps half-up; −0.01 and the series is rounded down', () => {
    // 0.02 over 36 months: round(2 × 12 ÷ 36) = round(0.67) = 1 twice, the remainder 0: half-up stays.
    expect([...fixedYearlyAmounts(2n, 36, fractions(full(2030, 2032))).values()]).toEqual([1n, 1n, 0n]);
    // 0.02 over 48 months: round(2 × 12 ÷ 48) = round(0.5) = 1 three times would leave −1: floor 0 three times, the last 2.
    expect([...fixedYearlyAmounts(2n, 48, fractions(full(2030, 2033))).values()]).toEqual([0n, 0n, 0n, 2n]);
    // Weighted (rule 5): 0.05 over 36 months, the last year held at 1/20: round(5 × 12 ÷ 36) = 2 twice and the total
    // round(5 × 24.6 ÷ 36) = 3 would leave −1 (the case VC-X-150 threw on); floor gives 1 twice and the remainder 1.
    expect([...fixedYearlyAmounts(5n, 36, fractions([...full(2030, 2031), [2032, frac(12n, 20n)]])).values()]).toEqual([1n, 1n, 1n]);
  });

  it('a negative value rounds toward zero the same way (−0.39 over 282 months)', () => {
    const amounts = fixedYearlyAmounts(-39n, 282, fractions([...full(2026, 2048), [2049, frac(6n, 1n)]]));
    expect(amounts.get(2026)).toBe(-1n);
    expect(amounts.get(2049)).toBe(-16n);
    expect(total(amounts)).toBe(-39n);
  });

  it('never throws and never shows a remainder of the opposite sign: every value from 0.01 to 2.00 over 1–300 months', () => {
    for (let months = 1; months <= 300; months += 7) {
      const fullYears = Math.floor(months / 12);
      const rest = months % 12;
      const entries: [number, Frac][] = years(2030, 2030 + fullYears - 1).map((y) => [y, frac(12n, 1n)]);
      if (rest > 0) entries.push([2030 + fullYears, frac(BigInt(rest), 1n)]);
      for (let value = 1n; value <= 200n; value += 1n) {
        const amounts = fixedYearlyAmounts(value, months, fractions(entries));
        const last = [...amounts.values()].at(-1) as bigint;
        expect(last >= 0n).toBe(true);
        expect(total(amounts)).toBe(value);
      }
    }
  });
});

describe('the residual spread in the schedule (§59I amendment, the owner’s and the Kanzlei’s figures)', () => {
  it('the owner’s January example to the cent: the band 2024 and 2025, from January 2026 23 × 12,382.98 and 6,191.46 in 2049, the basis whole', () => {
    const rows = ownerRows(january());
    expect(rows.slice(0, 2)).toEqual([
      [2024, '3000.00'],
      [2025, '6000.00'],
    ]);
    expect(rows.slice(2, -1)).toEqual(years(2026, 2048).map((y) => [y, '12382.98']));
    expect(rows.at(-1)).toEqual([2049, '6191.46']);
    expect(sum(rows)).toBe('300000.00');
    expect(amount(ownerIn(yearOf(component(derive(january())), 2048), A)?.residualValue)).toBe('6191.46');
  });

  it('the Kanzlei’s H2 example (rule 8): a later cost of 33,000.00 from 2030-01 to L, 1,692.31 a year, 846.11 in 2049; the year 14,075.29, 2049 7,037.57', () => {
    const input = january({ capitalizedItems: [capitalized(EXTENSION, '2030-05-05', '33000.00', [[A, '1/1']])] });
    const cost = itemRows(input);
    expect(cost.slice(0, -1)).toEqual(years(2030, 2048).map((y) => [y, '1692.31']));
    expect(cost.at(-1)).toEqual([2049, '846.11']);
    expect(sum(cost)).toBe('33000.00');
    const residual = new Map(ownerRows(input));
    const yearTotal = (y: number) => euros(cents(residual.get(y)) + cents(new Map(cost).get(y)));
    expect(years(2030, 2048).map(yearTotal)).toEqual(Array.from({ length: 19 }, () => '14075.29'));
    expect(yearTotal(2049)).toBe('7037.57');
    // The Kanzlei's remainder: 274,468.08 from 2030 less 19 × 14,075.29.
    expect(euros(years(2030, 2049).reduce((s, y) => s + cents(yearTotal(y)), 0n))).toBe('274468.08');
  });

  it('each spread rounds on its own (rule 8): a cost of 33,000.15 shows 1,692.32, the year 14,075.30, never the joint rounding 14,075.29', () => {
    const input = january({ capitalizedItems: [capitalized(EXTENSION, '2030-05-05', '33000.15', [[A, '1/1']])] });
    const cost = new Map(itemRows(input));
    const residual = new Map(ownerRows(input));
    expect([cost.get(2030), residual.get(2030), euros(cents(cost.get(2030)) + cents(residual.get(2030)))]).toEqual(['1692.32', '12382.98', '14075.30']);
  });

  it('two owners 3/5 and 2/5 (rule 6): each part spreads its own residual, 7,429.79 and 4,953.19, each closing to its R_i; the component the sum', () => {
    const input = twoOwners();
    const a = ownerRows(input, A);
    const b = ownerRows(input, B);
    expect([a[2], b[2], a.at(-1), b.at(-1)]).toEqual([
      [2026, '7429.79'],
      [2026, '4953.19'],
      [2049, '3714.83'],
      [2049, '2476.63'],
    ]);
    expect([sum(a), sum(b)]).toEqual(['180000.00', '120000.00']);
    for (const y of component(derive(input)).years) {
      expect(cents(y.amount?.amount)).toBe(cents(ownerIn(y, A)?.amount?.amount) + cents(ownerIn(y, B)?.amount?.amount));
    }
  });

  it('per owner part, never the component rounded once (rule 6): 1/2 each of 300,000.16, 6,191.49 each, the year 12,382.98, not round(291,000.16 × 12 ÷ 282) = 12,382.99', () => {
    const input = sole(
      exactBasis('300000.16', { contractDate: day('2024-06-01'), economicTransferDate: day('2024-07-01') }),
      { buildingCompletionYear: 1990, shorterUsefulLives: [gutachten([declared('4500.00', 2025), declared('4500.00', 2025, B)])] },
      { from: 2024, to: 2060, ownerships: [ownership(A, '1/2', '2024-07-01', null, W), ownership(B, '1/2', '2024-07-01', null, W)] },
    );
    const c = component(derive(input));
    const y = yearOf(c, 2026);
    expect([amount(ownerIn(y, A)?.amount), amount(ownerIn(y, B)?.amount), amount(y.amount)]).toEqual(['6191.49', '6191.49', '12382.98']);
    expect([sum(ownerRows(input, A)), sum(ownerRows(input, B))]).toEqual(['150000.08', '150000.08']);
  });

  it('a later cost of two owners (rules 6 and 8): 19,800.00 and 13,200.00, 1,015.38 and 676.92 a year (the item 1,692.30), 507.78 and 338.52 in 2049', () => {
    const input = twoOwners({
      capitalizedItems: [
        capitalized(EXTENSION, '2030-05-05', '33000.00', [
          [A, '3/5'],
          [B, '2/5'],
        ]),
      ],
    });
    const a = itemRows(input, A);
    const b = itemRows(input, B);
    expect([a[0], b[0], a.at(-1), b.at(-1)]).toEqual([
      [2030, '1015.38'],
      [2030, '676.92'],
      [2049, '507.78'],
      [2049, '338.52'],
    ]);
    expect([sum(a), sum(b)]).toEqual(['19800.00', '13200.00']);
    expect(amount(item(derive(input)).years[0]?.amount)).toBe('1692.30');
  });

  it('a later cost begun before S (rule 8): the band from the owner’s start to December 2025, K = 7,544.44 from S; 321.04 a year, the remainder in 2049', () => {
    // A cost of 7,777.77 from 2024-07 (the owner's start): the band through 2025-12 consumes 3 % (233.3331, shown 233.33);
    // K = 7,777.77 − 233.33 = 7,544.44 over 282 months: round(7,544.44 × 12 ÷ 282) = 321.04, 2049 160.52.
    const input = january({ capitalizedItems: [capitalized(EXTENSION, '2024-08-08', '7777.77', [[A, '1/1']])] });
    const rows = itemRows(input);
    expect(rows.slice(0, 2)).toEqual([
      [2024, '77.78'],
      [2025, '155.55'],
    ]);
    expect(rows.slice(2, -1)).toEqual(years(2026, 2048).map((y) => [y, '321.04']));
    expect(rows.at(-1)).toEqual([2049, '160.52']);
    expect(sum(rows)).toBe('7777.77');
  });

  it('the owner’s case of 2026-12-29: a later cost begun 2028, the switch 01/2030; the band 2028 and 2029, from S K = 9,600.01 at 492.31 a year, 246.12 in 2049, the item whole', () => {
    // Entscheidung des Projektinhabers, 2026-12-29, #696, point 2: the spread starts at S with the item's carried-forward,
    // rounded remainder and runs by rules 1–6 to L; the months before S keep the band and their earlier rounding.
    // Synthetic: basis 300,000.00 from 2024-07 (band 2 %), a Gutachten of n = 20 years with the Stichtag 2029-07-01 and the
    // first open year 2030, so S = January 2030 and L = June 2049 (N = 234). The cost of 10,000.01 starts in January 2028
    // (§59F): the band 2028 and 2029 shows 200.00 each (cumulative 400.0004, shown 400.00); K = 9,600.01;
    // round(9,600.01 × 12 ÷ 234) = 492.31 for 2030–2048, the remainder 9,600.01 − 19 × 492.31 = 246.12 in 2049
    // (not the half year round(9,600.01 × 6 ÷ 234) = 246.15).
    const input = sole(
      exactBasis('300000.00', { contractDate: day('2024-06-01'), economicTransferDate: day('2024-07-01') }),
      {
        buildingCompletionYear: 1990,
        shorterUsefulLives: [
          gutachten([declared('33000.00', 2029)], {
            usefulLifeYears: 20,
            evidence: {
              source: 'Gutachten zur Restnutzungsdauer',
              date: day('2029-07-01'),
              documentReference: 'Gutachten Nr. 0000-SYN',
              valuationDate: day('2029-07-01'),
            },
            firstOpenYear: 2030,
          }),
        ],
      },
      { from: 2024, to: 2060, capitalizedItems: [capitalized(EXTENSION, '2028-03-03', '10000.01', [[A, '1/1']])] },
    );
    const rows = itemRows(input);
    expect(rows.slice(0, 2)).toEqual([
      [2028, '200.00'],
      [2029, '200.00'],
    ]);
    expect(rows.slice(2, -1)).toEqual(years(2030, 2048).map((y) => [y, '492.31']));
    expect(rows.at(-1)).toEqual([2049, '246.12']);
    expect(sum(rows)).toBe('10000.01');
  });

  it('a later cost starting mid-year at S (rule 8 with rule 3): S July 2024, round(K × 6 ÷ 360) first, 246.30 a year, 123.03 in 2054', () => {
    // §59I's example of the open year (basis 300,000.00 from January 2020, n 30, Stichtag 2024-07-01, O 2023): S = L − 359.
    const base = sole(
      exactBasis('300000.00', { contractDate: day('2019-12-01'), economicTransferDate: day('2020-01-01') }),
      {
        buildingCompletionYear: 1990,
        shorterUsefulLives: [
          gutachten([declared('24000.00', 2023)], {
            usefulLifeYears: 30,
            evidence: {
              source: 'Gutachten zur Restnutzungsdauer',
              date: day('2024-07-01'),
              documentReference: 'Gutachten Nr. 0000-SYN',
              valuationDate: day('2024-07-01'),
            },
            firstOpenYear: 2023,
          }),
        ],
      },
      { from: 2020, to: 2060, capitalizedItems: [capitalized(EXTENSION, '2022-05-05', '7777.77', [[A, '1/1']])] },
    );
    // The band 2022, 2023 and January to June 2024 (388.8885, shown 388.89); K = 7,388.88 over 360 months from 2024-07:
    // 2024 = 77.78 (the band's months, cumulative) + round(7,388.88 × 6 ÷ 360) = 123.15.
    const rows = itemRows(base);
    expect(rows.slice(0, 3)).toEqual([
      [2022, '155.56'],
      [2023, '155.55'],
      [2024, '200.93'],
    ]);
    expect(rows.slice(3, -1)).toEqual(years(2025, 2053).map((y) => [y, '246.30']));
    expect(rows.at(-1)).toEqual([2054, '123.03']);
    expect(sum(rows)).toBe('7777.77');
  });

  it('a later cost begun after S has its own N_K from its start month (rule 8): 2031-01 to 2049-06, 222 months, 1,200.00 a year, 600.00 in 2049', () => {
    // §59F puts the start of a later cost in January of its year; N_K = 2049-06 − 2031-01 + 1 = 222.
    const input = january({ capitalizedItems: [capitalized(EXTENSION, '2031-02-02', '22200.00', [[A, '1/1']])] });
    const rows = itemRows(input);
    expect([rows[0], rows.at(-1), sum(rows)]).toEqual([[2031, '1200.00'], [2049, '600.00'], '22200.00']);
  });

  it('a share reduced after S (rule 5): A sells 1/2 on 2030-07-01; 9 held months in 2030, 6 a year after, the remainder in 2049', () => {
    const rows = ownerRows(saleToC('1/2', '2030-07-01'));
    const at = new Map(rows);
    expect([at.get(2029), at.get(2030), at.get(2031), at.get(2048)]).toEqual(['12382.98', '9287.23', '6191.49', '6191.49']);
    // The total from S: round(291,000.00 × 168 ÷ 282) = 173,361.70 (48 + 9 + 18 · 6 + 3 weighted months).
    const before2049 = 4n * 1_238_298n + 928_723n + 18n * 619_149n;
    expect(at.get(2049)).toBe(euros(17_336_170n - before2049));
    expect(sum(rows)).toBe('182361.70');
    // The sold half's residual stays with A (P8-D8): the component's residual value at the end of 2049 is A's.
    expect(amount(yearOf(component(derive(saleToC('1/2', '2030-07-01'))), 2049).residualValue)).toBe('117638.30');
  });

  it('a part sold in full before L (edge case 5): A’s last held year 2030 takes the remainder 6,191.48, nothing after', () => {
    const rows = ownerRows(saleToC('1/1', '2030-07-01'));
    // round(291,000.00 × 54 ÷ 282) = 55,723.40 less 4 × 12,382.98: 6,191.48, not the 6,191.49 of six months alone.
    expect(rows.slice(2)).toEqual([...years(2026, 2029).map((y) => [y, '12382.98'] as const), [2030, '6191.48']]);
  });

  it('S > L is unchanged: the remaining life ended before the first open year is not computed from O (no spread, never 0.00)', () => {
    const ended = january({}, [declared('9000.00', 2025)]);
    const input = {
      ...ended,
      asset: { ...ended.asset, shorterUsefulLives: [gutachten([declared('9000.00', 2025)], { usefulLifeYears: 1, firstOpenYear: 2027 })] },
    };
    const c = component(derive(input));
    expect(amount(ownerIn(yearOf(c, 2027), A)?.amount)).toBeNull();
    expect(ownerIn(yearOf(c, 2027), A)?.reasons.map((r) => r.code)).toContain('SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR');
  });

  it('the recomputation of a recorded version reproduces the new figures to the cent (version-compute.ts), with a later cost', () => {
    const input = january({ capitalizedItems: [capitalized(EXTENSION, '2030-05-05', '33000.00', [[A, '1/1']])] });
    const state = live(input, registry, 2050);
    for (const through of [2026, 2030, 2048, 2049]) {
      expect(computeVersionEntries(truncateInputs(state.inputs, through), registry, 2024, through)).toEqual(state.entries.filter((e) => e.year <= through));
    }
    // The recorded entries of 2049 (cents): the residual's remainder 6,191.46 and the cost's 846.11.
    expect(state.entries.filter((e) => e.year === 2049).map((e) => e.amount)).toEqual(expect.arrayContaining([619_146n, 84_611n]));
  });
});
