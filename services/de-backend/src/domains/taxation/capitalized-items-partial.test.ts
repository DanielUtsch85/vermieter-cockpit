import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { capitalizedPerformanceOf, type CapitalizedSourceInput } from './capitalized-items.js';

/**
 * §59F "Amendment: work across a year end" open question 8 (VC-X-110; decided as proposed by the owner on 2026-12-20):
 * a partially treated source (VC-X-38 Part 2) across a year end reaches Depreciation normalised to its capitalised part,
 * the work up to the window's end `W`: the period `from … W`, the points up to `W`, the amount used `amount(W)`, so
 * `cₖ = min(amount(Dₖ), amount(W)) / amount(W)` and only the year ends before `W` are required. Synthetic figures.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
type Meaning = CapitalizedSourceInput['meaning'];

/** §59F's example of item 13: work 2028-11-01 to 2029-04-30, 9,000.00, points 3,000.00 at 2028-12-31 and 6,000.00 at `W`. */
const source = (o: {
  readonly from?: string;
  readonly until?: string;
  readonly gross?: string;
  readonly net?: string | null;
  readonly points?: readonly (readonly [string, string])[];
  readonly capitalized?: string | null;
  readonly estimated?: boolean;
}): Meaning => {
  const gross = o.gross ?? '9000.00';
  const capitalized = o.capitalized === undefined ? '6000.00' : o.capitalized;
  return {
    amount: eur(gross),
    netAmount: o.net === undefined || o.net === null ? null : eur(o.net),
    performance: {
      from: day(o.from ?? '2028-11-01'),
      until: day(o.until ?? '2029-04-30'),
      progress: (
        o.points ?? [
          ['2028-12-31', '3000.00'],
          ['2029-03-15', '6000.00'],
        ]
      ).map(([through, amount]) => ({ through: day(through), amount: eur(amount) })),
      progressEstimated: o.estimated ?? false,
    },
    treatmentParts:
      capitalized === null
        ? null
        : [
            { position: 1, treatment: 'CAPITALIZED', amount: eur(capitalized) },
            { position: 2, treatment: 'DEDUCTIBLE', amount: Money.of(gross, 'EUR').subtract(eur(capitalized)) },
          ],
  } as unknown as Meaning;
};
const points = (r: ReturnType<typeof capitalizedPerformanceOf>) => r.performanceProgress?.points.map((p) => [p.through, p.amount.amount]) ?? null;

describe('a partially treated source across a year end, normalised to its capitalised part (open question 8)', () => {
  it('§59F’s example: the period to W (2029-03-15), the points to W, the amount used 6,000.00 (so 1/2 and 1/2)', () => {
    const r = capitalizedPerformanceOf(source({}));
    expect(r.performance).toEqual({ from: '2028-11-01', until: '2029-03-15' });
    expect([points(r), r.performanceProgress?.amountUsed.amount, r.performanceProgress?.partial, r.performanceProgress?.estimated]).toEqual([
      [
        ['2028-12-31', '3000.00'],
        ['2029-03-15', '6000.00'],
      ],
      '6000.00',
      false,
      false,
    ]);
  });

  it('with a net amount: W is the point whose gross part is the capitalised part (10,710.00 gross, 9,000.00 net, 7,140.00 capitalised)', () => {
    const r = capitalizedPerformanceOf(source({ gross: '10710.00', net: '9000.00', capitalized: '7140.00' }));
    expect([r.performance?.until, r.performanceProgress?.amountUsed.amount]).toEqual(['2029-03-15', '6000.00']);
  });

  it('points after W do not count, and a year end before W without a point stays missing for Depreciation', () => {
    const later = capitalizedPerformanceOf(
      source({
        points: [
          ['2028-12-31', '3000.00'],
          ['2029-03-15', '6000.00'],
          ['2029-03-31', '7000.00'],
        ],
      }),
    );
    expect(points(later)).toEqual([
      ['2028-12-31', '3000.00'],
      ['2029-03-15', '6000.00'],
    ]);
    // Work from 2027-11-01: the year end 2027-12-31 lies before W and has no point (Depreciation lists it as missing).
    const missing = capitalizedPerformanceOf(source({ from: '2027-11-01' }));
    expect([missing.performance, points(missing)]).toEqual([
      { from: '2027-11-01', until: '2029-03-15' },
      [
        ['2028-12-31', '3000.00'],
        ['2029-03-15', '6000.00'],
      ],
    ]);
  });

  it('W in the first year: the capitalised work lies in one calendar year (2028-11-01 to 2028-12-31)', () => {
    const r = capitalizedPerformanceOf(
      source({
        points: [
          ['2028-11-30', '1000.00'],
          ['2028-12-31', '3000.00'],
        ],
        capitalized: '3000.00',
      }),
    );
    expect([r.performance, r.performanceProgress?.amountUsed.amount]).toEqual([{ from: '2028-11-01', until: '2028-12-31' }, '3000.00']);
  });

  it('unchanged: within one calendar year, without a partial treatment, and when no point gives the capitalised part (item 13)', () => {
    const inYear = capitalizedPerformanceOf(source({ from: '2029-01-10', capitalized: '6000.00' }));
    expect([inYear.performance?.until, inYear.performanceProgress?.amountUsed.amount, inYear.performanceProgress?.partial]).toEqual([
      '2029-04-30',
      '9000.00',
      true,
    ]);
    const whole = capitalizedPerformanceOf(source({ capitalized: null }));
    expect([whole.performance?.until, whole.performanceProgress?.amountUsed.amount, whole.performanceProgress?.partial]).toEqual([
      '2029-04-30',
      '9000.00',
      false,
    ]);
    // A capitalised part no point gives (a stored part of another rule): not identified, kept not computable.
    const none = capitalizedPerformanceOf(source({ capitalized: '5000.00' }));
    expect([none.performance?.until, none.performanceProgress?.partial]).toEqual(['2029-04-30', true]);
  });
});
