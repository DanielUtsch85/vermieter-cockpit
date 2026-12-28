import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { NOT_OWNED, foldPerOwner, shareReductionsOf, type ViewOwnership } from './tax-year-shares.js';

/**
 * VC-X-157 (api-design.md §58C Amendment "§ 82b, an owner reduces their share during a distribution"; Entscheidung des
 * Projektinhabers, 2026-12-28, H1–H8 point 10, and 2026-12-29): the sold fraction of the open rest folds into the year
 * of the first day with the smaller share, per later year `round_half_up(p_k × f)`, f against the share just before
 * each reduction and only below the share on the source's date; the buyer takes nothing; no reduction by months. And
 * the one year rule for a full sale: the year of the day after the tenure's end. Synthetic figures and ids only.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const D82B = { ruleCode: 'DE_82B_DISTRIBUTION', version: 1 };
const [A, B, C] = ['a', 'b', 'c'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string, string];
let seq = 0;
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const own = (party: string, share: string, from: string, until: string | null = null): ViewOwnership => {
  const [n, d] = share.split('/').map(Number) as [number, number];
  return { id: id(), partyId: party, share: { numerator: n, denominator: d }, validFrom: day(from), validUntil: until === null ? null : day(until) };
};
const source = (amount: string, firstYear: number, years: number, date: string) => ({ amount: eur(amount), firstYear, years, rule: D82B, date: day(date) });
/** The parts by key and year, in euros (cents / 100 as a string), for readable expectations. */
const euros = (fold: ReturnType<typeof foldPerOwner>) =>
  Object.fromEntries(
    [...fold.parts].map(([k, v]) => [
      k,
      Object.fromEntries([...v].sort(([a], [b]) => a - b).map(([y, c]) => [y, `${c / 100n}.${String(c % 100n).padStart(2, '0')}`])),
    ]),
  );
const sumOf = (m: ReadonlyMap<number, bigint> | undefined) => [...(m ?? new Map<number, bigint>()).values()].reduce((s, c) => s + c, 0n);

describe('§ 82b, an owner reduces their share (VC-X-157)', () => {
  it('the decided example: 20,000.00 from 2025 over 5 years, half sold on 01.07.2027 → 4,000, 4,000, 8,000, 2,000, 2,000; the buyer nothing', () => {
    const owners = [own(A, '1/1', '2024-01-01', '2027-06-30'), own(A, '1/2', '2027-07-01'), own(B, '1/2', '2027-07-01')];
    const fold = foldPerOwner(source('20000.00', 2025, 5, '2025-03-10'), owners);
    expect(euros(fold)).toEqual({ [A]: { 2025: '4000.00', 2026: '4000.00', 2027: '8000.00', 2028: '2000.00', 2029: '2000.00' } });
    expect(fold.parts.has(B)).toBe(false);
    expect(
      fold.reductions.map((r) => ({ party: r.ownerPartyId, year: r.year, f: [r.soldFraction.numerator, r.soldFraction.denominator], cents: r.foldedCents })),
    ).toEqual([{ party: A, year: 2027, f: [1n, 2n], cents: 400000n }]);
    expect(fold.reductions[0]?.reductionDate).toBe('2027-07-01');
    expect(fold.reductions[0]?.closedOwnershipId).toBe(owners[0]?.id);
  });

  it('no reduction by months: a sale on 01.02. or 30.11. of 2027 gives the same amounts', () => {
    for (const [until, from] of [
      ['2027-01-31', '2027-02-01'],
      ['2027-11-29', '2027-11-30'],
    ] as const) {
      const fold = foldPerOwner(source('20000.00', 2025, 5, '2025-03-10'), [own(A, '1/1', '2024-01-01', until), own(A, '1/2', from), own(B, '1/2', from)]);
      expect(euros(fold)[A]).toEqual({ 2025: '4000.00', 2026: '4000.00', 2027: '8000.00', 2028: '2000.00', 2029: '2000.00' });
    }
  });

  it('60 % → 30 %: 50 % of the own open amount; the co-owner keeps their parts', () => {
    const owners = [own(A, '3/5', '2024-01-01', '2026-06-30'), own(A, '3/10', '2026-07-01'), own(C, '2/5', '2024-01-01'), own(B, '3/10', '2026-07-01')];
    const fold = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), owners);
    // A's share: 1,200.00 a year; in 2026 1,200 + 50 % × 3 × 1,200 = 3,000; then 600 each.
    expect(euros(fold)).toEqual({
      [A]: { 2025: '1200.00', 2026: '3000.00', 2027: '600.00', 2028: '600.00', 2029: '600.00' },
      [C]: { 2025: '800.00', 2026: '800.00', 2027: '800.00', 2028: '800.00', 2029: '800.00' },
    });
    expect(fold.reductions[0]?.soldFraction).toEqual({ numerator: 1n, denominator: 2n });
  });

  it('a reduction in the first year folds into it; a reduction in the last year folds nothing', () => {
    const first = foldPerOwner(source('3000.00', 2025, 3, '2025-02-01'), [
      own(A, '1/1', '2024-01-01', '2025-08-31'),
      own(A, '1/4', '2025-09-01'),
      own(B, '3/4', '2025-09-01'),
    ]);
    // 1,000 + 3/4 × 2,000 = 2,500; then 250 each.
    expect(euros(first)[A]).toEqual({ 2025: '2500.00', 2026: '250.00', 2027: '250.00' });
    const last = foldPerOwner(source('3000.00', 2025, 3, '2025-02-01'), [
      own(A, '1/1', '2024-01-01', '2027-03-31'),
      own(A, '1/4', '2027-04-01'),
      own(B, '3/4', '2027-04-01'),
    ]);
    expect(euros(last)[A]).toEqual({ 2025: '1000.00', 2026: '1000.00', 2027: '1000.00' });
    expect(last.reductions).toEqual([]);
  });

  it('two reductions: the second takes f against the share just before it (15/30 of what is left)', () => {
    const owners = [
      own(A, '3/5', '2024-01-01', '2025-12-31'),
      own(A, '3/10', '2026-01-01', '2026-12-31'),
      own(A, '3/20', '2027-01-01'),
      own(C, '2/5', '2024-01-01'),
      own(B, '3/10', '2026-01-01'),
      own(B, '3/20', '2027-01-01'),
    ];
    const fold = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), owners);
    // A: 1,200 a year. 2026: 1,200 + ½ × 3,600 = 3,000, then 600 a year; 2027: 600 + ½ × 1,200 = 1,200, then 300.
    expect(euros(fold)[A]).toEqual({ 2025: '1200.00', 2026: '3000.00', 2027: '1200.00', 2028: '300.00', 2029: '300.00' });
    expect(fold.reductions.map((r) => [r.year, r.soldFraction.numerator, r.soldFraction.denominator])).toEqual([
      [2026, 1n, 2n],
      [2027, 1n, 2n],
    ]);
  });

  it('a reduction after an increase: only the part below the share on the source date counts; a later increase brings nothing back', () => {
    // A held 1/2 on the source date, bought up to 1/1, then sold down to 1/4: f = (1/2 − 1/4) / (1/2) = 1/2.
    const owners = [
      own(A, '1/2', '2024-01-01', '2025-12-31'),
      own(B, '1/2', '2024-01-01', '2025-12-31'),
      own(A, '1/1', '2026-01-01', '2026-06-30'),
      own(A, '1/4', '2026-07-01', '2027-06-30'),
      own(C, '3/4', '2026-07-01'),
      own(A, '1/2', '2027-07-01'),
    ];
    const fold = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), owners);
    // A: 1,000 a year; 2026: 1,000 + ½ × 3,000 = 2,500, then 500 (the rise to 1/2 in 2027 brings nothing back).
    expect(euros(fold)[A]).toEqual({ 2025: '1000.00', 2026: '2500.00', 2027: '500.00', 2028: '500.00', 2029: '500.00' });
    // A sale down to a share still above the source date's share folds nothing.
    const above = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), [
      own(A, '1/2', '2024-01-01', '2025-12-31'),
      own(B, '1/2', '2024-01-01', '2025-12-31'),
      own(A, '1/1', '2026-01-01', '2026-06-30'),
      own(A, '3/4', '2026-07-01'),
      own(C, '1/4', '2026-07-01'),
    ]);
    expect(euros(above)[A]).toEqual({ 2025: '1000.00', 2026: '1000.00', 2027: '1000.00', 2028: '1000.00', 2029: '1000.00' });
    expect(above.reductions).toEqual([]);
  });

  it('reduced, raised again, reduced again: the second reduction folds only below the share still borne', () => {
    // A 1/1 on the source date → 1/4 in 2026 (f = 3/4), back to 1/1 in 2027, down to 1/2 in 2027: above 1/4, so nothing more.
    const owners = [
      own(A, '1/1', '2024-01-01', '2026-03-31'),
      own(A, '1/4', '2026-04-01', '2026-12-31'),
      own(B, '3/4', '2026-04-01', '2026-12-31'),
      own(A, '1/1', '2027-01-01', '2027-06-30'),
      own(A, '1/2', '2027-07-01'),
      own(C, '1/2', '2027-07-01'),
    ];
    const fold = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), owners);
    // 2026: 2,000 + ¾ × 6,000 = 6,500, then 500 a year.
    expect(euros(fold)[A]).toEqual({ 2025: '2000.00', 2026: '6500.00', 2027: '500.00', 2028: '500.00', 2029: '500.00' });
    expect(fold.reductions.map((r) => r.year)).toEqual([2026]);
  });

  it('rounding: 0.05 over 3 years, one third sold: round_half_up(p_k × f) per later year moves, the rest stays; the sum exact', () => {
    // Parts 1, 1, 3 cents (the last takes the rest); a third sold in the first year: ⅓ × 1 = 0 cents, ⅓ × 3 = 1 cent.
    const fold = foldPerOwner(source('0.05', 2025, 3, '2025-01-10'), [
      own(A, '1/1', '2024-01-01', '2025-05-31'),
      own(A, '2/3', '2025-06-01'),
      own(B, '1/3', '2025-06-01'),
    ]);
    expect(Object.fromEntries(fold.parts.get(A) ?? [])).toEqual({ 2025: 2n, 2026: 1n, 2027: 2n });
    expect(sumOf(fold.parts.get(A))).toBe(5n);
    // A tie rounds half up: 1 cent × ½ = 0.5 → 1 cent moves.
    const tie = foldPerOwner(source('0.03', 2025, 3, '2025-01-10'), [
      own(A, '1/1', '2024-01-01', '2025-05-31'),
      own(A, '1/2', '2025-06-01'),
      own(B, '1/2', '2025-06-01'),
    ]);
    expect(Object.fromEntries(tie.parts.get(A) ?? [])).toEqual({ 2025: 3n, 2026: 0n, 2027: 0n });
  });

  it('a reduction, then the end of the tenure: the partial fold first, then the rest into the end year', () => {
    const owners = [
      own(A, '1/1', '2024-01-01', '2026-06-30'),
      own(A, '1/2', '2026-07-01', '2027-06-30'),
      own(B, '1/2', '2026-07-01'),
      own(C, '1/2', '2027-07-01'),
    ];
    const fold = foldPerOwner(source('10000.00', 2025, 5, '2025-03-10'), owners);
    // 2026: 2,000 + ½ × 6,000 = 5,000; 2027: 1,000 + 1,000 + 1,000 (the end folds 2028 and 2029).
    expect(euros(fold)[A]).toEqual({ 2025: '2000.00', 2026: '5000.00', 2027: '3000.00' });
    expect(fold.endYears.get(A)).toBe(2027);
    expect(sumOf(fold.parts.get(A))).toBe(1000000n);
  });

  it('several co-owners reducing in the same year: each on their own; NOT_OWNED keeps its parts', () => {
    const owners = [
      own(A, '1/2', '2024-01-01', '2026-03-31'),
      own(A, '1/4', '2026-04-01'),
      own(B, '1/4', '2024-01-01', '2026-09-30'),
      own(B, '1/8', '2026-10-01'),
      own(C, '3/8', '2026-04-01'),
    ];
    const fold = foldPerOwner(source('4000.00', 2025, 4, '2025-03-10'), owners);
    expect(euros(fold)).toEqual({
      [A]: { 2025: '500.00', 2026: '1000.00', 2027: '250.00', 2028: '250.00' },
      [B]: { 2025: '250.00', 2026: '500.00', 2027: '125.00', 2028: '125.00' },
      [NOT_OWNED]: { 2025: '250.00', 2026: '250.00', 2027: '250.00', 2028: '250.00' },
    });
    // Each owner's parts over all years sum to the owner's share of the source; all of them to the source.
    expect([sumOf(fold.parts.get(A)), sumOf(fold.parts.get(B)), sumOf(fold.parts.get(NOT_OWNED))]).toEqual([200000n, 100000n, 100000n]);
  });

  it('shareReductionsOf: a reduction only where 0 < after < before; an end (0) or a rise is none', () => {
    const reductions = shareReductionsOf([
      own(A, '1/1', '2024-01-01', '2025-06-30'),
      own(A, '1/2', '2025-07-01', '2026-06-30'),
      own(A, '3/4', '2026-07-01', '2027-06-30'),
      own(B, '1/2', '2025-07-01'),
    ]);
    expect(reductions.map((r) => [r.ownerPartyId, r.reductionDate])).toEqual([[A, '2025-07-01']]);
  });
});

describe('one year rule for both cases (VC-X-157, decided 2026-12-29, question 1)', () => {
  const S = () => source('10000.00', 2025, 5, '2025-03-10');

  it('partial sale: validUntil 31.12.2027, the smaller share from 01.01.2028 → the fold in 2028, 2027 unchanged', () => {
    const fold = foldPerOwner(S(), [own(A, '1/1', '2024-01-01', '2027-12-31'), own(A, '1/2', '2028-01-01'), own(B, '1/2', '2028-01-01')]);
    // 2028: 2,000 + ½ × 2,000 = 3,000, 2029: 1,000.
    expect(euros(fold)[A]).toEqual({ 2025: '2000.00', 2026: '2000.00', 2027: '2000.00', 2028: '3000.00', 2029: '1000.00' });
    expect(fold.reductions[0]?.year).toBe(2028);
  });

  it('full sale: tenure validUntil 31.12.2027, transfer 01.01.2028 → the fold in 2028 (endYear 2028)', () => {
    const fold = foldPerOwner(S(), [own(A, '1/2', '2024-01-01', '2027-12-31'), own(B, '1/2', '2024-01-01'), own(C, '1/2', '2028-01-01')]);
    expect(euros(fold)[A]).toEqual({ 2025: '1000.00', 2026: '1000.00', 2027: '1000.00', 2028: '2000.00' });
    expect(fold.endYears.get(A)).toBe(2028);
  });

  it('counter-check: validUntil 30.06.2027 → 2027 for both, as before', () => {
    const partial = foldPerOwner(S(), [own(A, '1/1', '2024-01-01', '2027-06-30'), own(A, '1/2', '2027-07-01'), own(B, '1/2', '2027-07-01')]);
    expect(partial.reductions[0]?.year).toBe(2027);
    expect(euros(partial)[A]).toEqual({ 2025: '2000.00', 2026: '2000.00', 2027: '4000.00', 2028: '1000.00', 2029: '1000.00' });
    const full = foldPerOwner(S(), [own(A, '1/2', '2024-01-01', '2027-06-30'), own(B, '1/2', '2024-01-01'), own(C, '1/2', '2027-07-01')]);
    expect(full.endYears.get(A)).toBe(2027);
    expect(euros(full)[A]).toEqual({ 2025: '1000.00', 2026: '1000.00', 2027: '3000.00' });
  });

  it('the last year: a full sale with validUntil on 31 December of the second-to-last year folds nothing', () => {
    const fold = foldPerOwner(S(), [own(A, '1/2', '2024-01-01', '2028-12-31'), own(B, '1/2', '2024-01-01'), own(C, '1/2', '2029-01-01')]);
    expect(fold.endYears.has(A)).toBe(false);
    expect(euros(fold)[A]).toEqual({ 2025: '1000.00', 2026: '1000.00', 2027: '1000.00', 2028: '1000.00', 2029: '1000.00' });
  });
});
