import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { capitalizedPerformanceOf, type CapitalizedSourceInput } from './capitalized-items.js';
import type { Performance } from './performance.js';
import { partialTreatmentParts, type TreatmentPart } from './treatment-parts.js';

/**
 * §59F "Amendment: a work across a year end with a part before the transfer" (VC-X-163; Entscheidung des
 * Projektinhabers, 2027-01-01, questions 1–10 as proposed): a split at the transfer date `S` (VC-X-156) reaches
 * Depreciation normalised to its capitalised stretch `S … E`: the points after `S − 1` up to `E` with `amount(S − 1)`
 * subtracted, `amount(E) − amount(S − 1)` as the amount used (rule items 1–3), so
 * `cₖ = (amount(Dₖ) − amount(S − 1)) / (amount(E) − amount(S − 1))`. The parts are the ones `partialTreatmentParts`
 * derives (VC-X-156, unchanged). Synthetic figures; fixed dates only.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
type Meaning = CapitalizedSourceInput['meaning'];
const CAP = { treatment: 'CAPITALIZED', admitsStart: true, category: null } as const;

const performed = (from: string, until: string, progress: readonly (readonly [string, string])[]): Performance => ({
  from: day(from),
  until: day(until),
  progress: progress.map(([through, amount]) => ({ through: day(through), amount: eur(amount) })),
  progressEstimated: false,
});

/** A classified source with the parts VC-X-156 derives on `window` (or `parts` as given, for edited data). */
const splitSource = (o: {
  readonly performance: Performance;
  readonly window: { readonly from: string; readonly until: string };
  readonly gross: string;
  readonly net?: string;
  readonly parts?: readonly TreatmentPart[];
}): Meaning => {
  const used = eur(o.net ?? o.gross);
  const derived = partialTreatmentParts(o.performance, eur(o.gross), used, { from: day(o.window.from), until: day(o.window.until) }, CAP);
  if (o.parts === undefined && !('parts' in derived)) throw new Error(`no split: ${JSON.stringify(derived)}`);
  const parts = o.parts ?? ('parts' in derived ? derived.parts : []);
  return { amount: eur(o.gross), netAmount: o.net === undefined ? null : eur(o.net), performance: o.performance, treatmentParts: parts } as unknown as Meaning;
};

/** §59F VC-X-163's example: work 2027-11-01 to 2028-03-31, `S` 2027-12-01, 4,000.00 at `S − 1`, 10,000.00 at 2027-12-31. */
const EXAMPLE = {
  performance: performed('2027-11-01', '2028-03-31', [
    ['2027-11-30', '4000.00'],
    ['2027-12-31', '10000.00'],
  ]),
  window: { from: '2027-12-01', until: '2030-12-01' },
  gross: '20000.00',
} as const;
/** Across both edges (edge case 1): work 2027-06-01 to 2030-08-31, `S` 2027-07-01, `W` 2030-06-30, 50,000.00. */
const BOTH_EDGES = {
  performance: performed('2027-06-01', '2030-08-31', [
    ['2027-06-30', '5000.00'],
    ['2027-12-31', '15000.00'],
    ['2028-12-31', '25000.00'],
    ['2029-12-31', '35000.00'],
    ['2030-06-30', '45000.00'],
  ]),
  window: { from: '2027-07-01', until: '2030-06-30' },
  gross: '50000.00',
} as const;

const shown = (r: ReturnType<typeof capitalizedPerformanceOf>) => ({
  performance: r.performance,
  points: r.performanceProgress?.points.map((p) => [p.through, p.amount.amount]) ?? null,
  amountUsed: r.performanceProgress?.amountUsed.amount ?? null,
  partial: r.performanceProgress?.partial ?? null,
});
const amountsOf = (m: Meaning) => (m.treatmentParts ?? []).map((p) => [p.position, p.amount.amount]);

describe('a split at the transfer date across a year end, normalised to its stretch from S (VC-X-163)', () => {
  it('the example: parts 4,000.00 and 16,000.00; the stretch 2027-12-01 to 2028-03-31, 6,000.00 of 16,000.00 at 2027-12-31', () => {
    const m = splitSource(EXAMPLE);
    expect(amountsOf(m)).toEqual([
      [0, '4000.00'],
      [1, '16000.00'],
    ]);
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2027-12-01', until: '2028-03-31' },
      points: [['2027-12-31', '6000.00']],
      amountUsed: '16000.00',
      partial: false,
    });
  });

  it('the net variant: 23,800.00 gross on 20,000.00 net; parts 4,760.00 and 19,040.00; the stretch on the net amount (6,000 / 16,000)', () => {
    const m = splitSource({ ...EXAMPLE, gross: '23800.00', net: '20000.00' });
    expect(amountsOf(m)).toEqual([
      [0, '4760.00'],
      [1, '19040.00'],
    ]);
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2027-12-01', until: '2028-03-31' },
      points: [['2027-12-31', '6000.00']],
      amountUsed: '16000.00',
      partial: false,
    });
  });

  it('across both edges: E is W (2030-06-30); the points 10,000.00 … 40,000.00 of 40,000.00; part 2 outside', () => {
    const m = splitSource(BOTH_EDGES);
    expect(amountsOf(m)).toEqual([
      [0, '5000.00'],
      [1, '40000.00'],
      [2, '5000.00'],
    ]);
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2027-07-01', until: '2030-06-30' },
      points: [
        ['2027-12-31', '10000.00'],
        ['2028-12-31', '20000.00'],
        ['2029-12-31', '30000.00'],
        ['2030-06-30', '40000.00'],
      ],
      amountUsed: '40000.00',
      partial: false,
    });
  });

  it('S on 1 January: S − 1 is 2027-12-31 (in part 0); the stretch lies in 2028 only (rule item 5)', () => {
    const m = splitSource({
      ...EXAMPLE,
      performance: performed('2027-11-01', '2028-03-31', [['2027-12-31', '4000.00']]),
      window: { from: '2028-01-01', until: '2031-01-01' },
    });
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2028-01-01', until: '2028-03-31' },
      points: [],
      amountUsed: '16000.00',
      partial: false,
    });
  });

  it('S in the year of the end: the point at 2027-12-31 lies in part 0 and is not read; the stretch in 2028 only', () => {
    const m = splitSource({
      ...EXAMPLE,
      performance: performed('2027-11-01', '2028-03-31', [
        ['2027-12-31', '2000.00'],
        ['2028-01-31', '4000.00'],
      ]),
      window: { from: '2028-02-01', until: '2031-02-01' },
    });
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2028-02-01', until: '2028-03-31' },
      points: [],
      amountUsed: '16000.00',
      partial: false,
    });
    // Without any point at 2027-12-31 (the spec's case): the same stretch; the year end before S is not required (mutation 3).
    const noYearEnd = splitSource({
      ...EXAMPLE,
      performance: performed('2027-11-01', '2028-03-31', [['2028-01-31', '4000.00']]),
      window: { from: '2028-02-01', until: '2031-02-01' },
    });
    expect(shown(capitalizedPerformanceOf(noYearEnd))).toEqual({
      performance: { from: '2028-02-01', until: '2028-03-31' },
      points: [],
      amountUsed: '16000.00',
      partial: false,
    });
  });

  it('a point before S − 1 (2,000.00 at 2027-11-15) belongs to part 0 and is ignored; S − 1 is the point that gives part 0 (mutation 6)', () => {
    const m = splitSource({
      ...EXAMPLE,
      performance: performed('2027-11-01', '2028-03-31', [
        ['2027-11-15', '2000.00'],
        ['2027-11-30', '4000.00'],
        ['2027-12-31', '10000.00'],
      ]),
    });
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2027-12-01', until: '2028-03-31' },
      points: [['2027-12-31', '6000.00']],
      amountUsed: '16000.00',
      partial: false,
    });
  });

  it('work from a year before S: the stretch starts at S, not at performance.from (mutation 5)', () => {
    const m = splitSource({
      performance: performed('2026-11-01', '2028-06-30', [
        ['2026-12-31', '1000.00'],
        ['2027-02-28', '3000.00'],
        ['2027-12-31', '9000.00'],
      ]),
      window: { from: '2027-03-01', until: '2030-03-01' },
      gross: '12000.00',
    });
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2027-03-01', until: '2028-06-30' },
      points: [['2027-12-31', '6000.00']],
      amountUsed: '9000.00',
      partial: false,
    });
  });

  it('no point matches part 0, or (across both edges) part 1: the whole performance and partial, not computable as before (question 3, mutation 11)', () => {
    const m = splitSource({
      ...EXAMPLE,
      parts: [
        { position: 0, treatment: null, amount: eur('3999.00'), category: null },
        { position: 1, treatment: 'CAPITALIZED', amount: eur('16001.00') },
      ],
    });
    expect(shown(capitalizedPerformanceOf(m))).toMatchObject({ performance: { from: '2027-11-01', until: '2028-03-31' }, partial: true });
    const both = splitSource({
      ...BOTH_EDGES,
      parts: [
        { position: 0, treatment: null, amount: eur('5000.00'), category: null },
        { position: 1, treatment: 'CAPITALIZED', amount: eur('39000.00') },
        { position: 2, treatment: 'DEDUCTIBLE', amount: eur('6000.00') },
      ],
    });
    expect(shown(capitalizedPerformanceOf(both))).toMatchObject({ performance: { from: '2027-06-01', until: '2030-08-31' }, partial: true });
  });

  it('W is read on the difference to S − 1: the point whose gross part equals part 1 without subtracting is not W (mutation 7)', () => {
    // Parts 1,000.00 / 6,000.00 / 1,400.00 (8,400.00); 6,000.00 at 2027-12-31 equals part 1 by chance, W is 7,000.00.
    const m = splitSource({
      performance: performed('2026-02-01', '2029-04-15', [
        ['2026-03-14', '1000.00'],
        ['2027-12-31', '6000.00'],
        ['2029-03-15', '7000.00'],
      ]),
      window: { from: '2026-03-15', until: '2029-03-15' },
      gross: '8400.00',
    });
    expect(shown(capitalizedPerformanceOf(m))).toEqual({
      performance: { from: '2026-03-15', until: '2029-03-15' },
      points: [
        ['2027-12-31', '5000.00'],
        ['2029-03-15', '6000.00'],
      ],
      amountUsed: '6000.00',
      partial: false,
    });
  });

  it('unchanged: a split at S within one calendar year keeps its whole period (mutation 9); a split across the end only keeps item 13', () => {
    const inYear = splitSource({
      performance: performed('2027-11-01', '2027-12-20', [['2027-11-30', '4000.00']]),
      window: { from: '2027-12-01', until: '2030-12-01' },
      gross: '20000.00',
    });
    expect(shown(capitalizedPerformanceOf(inYear))).toEqual({
      performance: { from: '2027-11-01', until: '2027-12-20' },
      points: [['2027-11-30', '4000.00']],
      amountUsed: '20000.00',
      partial: true,
    });
    // Across the end only (no part 0): item 13, `W` the one point whose gross part is the capitalised part.
    const endOnly = splitSource({
      performance: performed('2028-11-01', '2029-04-30', [
        ['2028-12-31', '3000.00'],
        ['2029-03-15', '6000.00'],
      ]),
      window: { from: '2026-03-15', until: '2029-03-15' },
      gross: '9000.00',
    });
    expect(amountsOf(endOnly)).toEqual([
      [1, '6000.00'],
      [2, '3000.00'],
    ]);
    expect(shown(capitalizedPerformanceOf(endOnly))).toEqual({
      performance: { from: '2028-11-01', until: '2029-03-15' },
      points: [
        ['2028-12-31', '3000.00'],
        ['2029-03-15', '6000.00'],
      ],
      amountUsed: '6000.00',
      partial: false,
    });
  });
});
