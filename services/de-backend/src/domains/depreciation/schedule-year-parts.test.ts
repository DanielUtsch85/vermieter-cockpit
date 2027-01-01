import { describe, expect, it } from 'vitest';
import { RuleRegistry } from '../../shared/index.js';
import type { PerformanceProgress } from './capitalized-item.js';
import { DEPRECIATION_RULE_VERSIONS } from './rules/versions.js';
import { acc8, acquisition, capitalized, day, eur, ownership, A, B, W } from './schedule.test-support.js';
import { amount, codes, derive, item, ownerAmounts, REPAIR, repair, yearOf } from './schedule-items.test-support.js';
import type { ScheduleInput } from './schedule-model.js';
import { computeVersionEntries } from './version-compute.js';
import { inputFingerprint, truncateInputs } from './version-fingerprint.js';
import { planRecord } from './version-record.js';
import { identity, live, readOf } from './version.test-support.js';
import { splitBasis } from './year-parts.js';

/**
 * §59F "Amendment: work across a year end, and the owner's start" (VC-X-110; Steuerrecherche 2026-12-18, E1 und E2,
 * mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; the spec decided by the owner on
 * 2026-12-19). ACC8 (synthetic): the purchase at 2 % from 2026-07-01, A 3/5 and B 2/5; the repair of 35,700.00 gross,
 * 30,000.00 net (the amount the points are recorded on).
 */
const registry = new RuleRegistry(DEPRECIATION_RULE_VERSIONS);
const period = (from: string, until: string) => ({ from: day(from), until: day(until) });
const progress = (points: readonly (readonly [string, string])[], overrides: Partial<PerformanceProgress> = {}): PerformanceProgress => ({
  points: points.map(([through, value]) => ({ through: day(through), amount: eur(value) })),
  estimated: false,
  amountUsed: eur('30000.00'),
  partial: false,
  ...overrides,
});
/** The repair performed 2027-10-01 to 2028-03-31 with 12,000.00 of 30,000.00 (2/5) evidenced at 2027-12-31. */
const acrossYearEnd = (points: readonly (readonly [string, string])[] = [['2027-12-31', '12000.00']], overrides: Partial<PerformanceProgress> = {}) =>
  repair({ date: day('2028-04-10'), taxYear: 2028, performance: period('2027-10-01', '2028-03-31'), performanceProgress: progress(points, overrides) });
const schedule = (items: ReturnType<typeof repair>[], input: Partial<ScheduleInput> = {}) =>
  derive(acc8({ from: 2026, to: 2029, capitalizedItems: items, ...input }), registry);

describe('E1: one part per year of origin from the evidenced state at 31 December (rule items 1–4, 6)', () => {
  it('2027-10 to 2028-03 with 2/5 at 2027-12-31: parts 14,280.00 (2027) and 21,420.00 (2028), each from January of its year', () => {
    const c = item(schedule([acrossYearEnd()]));
    expect([c.status, c.reasons, c.start]).toEqual([
      'COMPUTABLE',
      [],
      { date: '2027-12-31', dateSource: 'PERFORMANCE_YEAR_END_PROGRESS', method: 'START_OF_YEAR', month: '2027-01', firstYearMonths: 12 },
    ]);
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '2/5', amount: eur('14280.00') },
      { year: 2028, through: '2028-03-31', share: '3/5', amount: eur('21420.00') },
    ]);
    // The owners: one each, the basis their whole part, from January of the first year (mutation 4: a part in the year of
    // `until` would give nothing in 2027).
    expect(c.owners.map((o) => [o.ownerPartyId, o.basis.amount, o.firstMonth])).toEqual([
      [A, '21420.00', '2027-01'],
      [B, '14280.00', '2027-01'],
    ]);
    // 2027: 14,280.00 × 2 % = 285.60 (A 171.36, B 114.24); 2028: 35,700.00 × 2 % = 714.00. Mutation 6 (the share on the
    // gross amount, 12,000/35,700) gives other figures.
    expect([amount(yearOf(c, 2027).amount), ...ownerAmounts(yearOf(c, 2027))]).toEqual(['285.60', '171.36', '114.24']);
    expect([amount(yearOf(c, 2028).amount), ...ownerAmounts(yearOf(c, 2028))]).toEqual(['714.00', '428.40', '285.60']);
    expect(yearOf(c, 2028).residualValue?.amount).toBe('34700.40');
    expect(yearOf(c, 2027).owners.map((o) => o.months)).toEqual([12, 12]);
    // Rule item 7: the tax year (2028) differs from the first part's year, informative for the new source.
    expect(c.flags.find((f) => f.code === 'CAPITALIZED_YEAR_DIFFERS')?.details).toEqual({
      date: '2028-04-10',
      taxYear: 2028,
      startDate: '2027-12-31',
      dateSource: 'PERFORMANCE_YEAR_END_PROGRESS',
    });
    expect(yearOf(c, 2027).calculationStatus).toBe('CALCULATED');
    // Counter-check: within one year no year parts, as before.
    expect(item(schedule([repair({ performance: period('2027-10-01', '2027-12-31') })])).yearParts).toBeUndefined();
  });

  it('the owner’s check (E2): an owner from 2027-07-01 with work 2027-10 to 2028-03 gets exactly 6/12 for the 2027 part; no flag (mutations 7 and 8)', () => {
    const c = item(
      schedule([acrossYearEnd()], {
        from: 2027,
        acquisitions: [
          acquisition({ acquiredShare: { numerator: 1, denominator: 1 }, contractDate: day('2027-05-15'), economicTransferDate: day('2027-07-01') }),
        ],
        ownerships: [ownership(A, '3/5', '2027-07-01', null, W), ownership(B, '2/5', '2027-07-01', null, W)],
      }),
    );
    expect(c.status).toBe('COMPUTABLE');
    expect(c.owners.map((o) => o.firstMonth)).toEqual(['2027-07', '2027-07']);
    // 14,280.00 × 2 % × 6/12 = 142.80 (A 85.68, B 57.12); the 2028 part from January 2028: 714.00 in 2028.
    expect(yearOf(c, 2027).owners.map((o) => o.months)).toEqual([6, 6]);
    expect([amount(yearOf(c, 2027).amount), ...ownerAmounts(yearOf(c, 2027))]).toEqual(['142.80', '85.68', '57.12']);
    expect([amount(yearOf(c, 2028).amount), ...ownerAmounts(yearOf(c, 2028))]).toEqual(['714.00', '428.40', '285.60']);
    expect(codes(c.flags)).not.toContain('SUBSEQUENT_COST_OWNER_START_TO_VERIFY');
  });
});

describe('without the state at 31 December (rule item 5) and a partially treated item (item 13)', () => {
  const reasonOf = (r: ReturnType<typeof repair>) => {
    const c = item(schedule([r]));
    expect(c.status).toBe('NOT_COMPUTABLE');
    expect(c.years.every((y) => y.amount === null)).toBe(true);
    return c.reasons.find((x) => x.code === 'PERFORMANCE_SPANS_YEAR_END')?.details;
  };
  const over2 = (points: readonly (readonly [string, string])[], overrides: Partial<PerformanceProgress> = {}) =>
    repair({ date: day('2029-03-10'), taxYear: 2029, performance: period('2027-11-01', '2029-02-28'), performanceProgress: progress(points, overrides) });

  it('a year end without a point is listed; a point on 30 December is not the state at 31 December (mutations 1 and 3)', () => {
    expect(reasonOf(over2([['2027-12-31', '5000.00']]))).toMatchObject({ missingYearEnds: ['2028-12-31'], estimatedYearEnds: [] });
    expect(reasonOf(acrossYearEnd([['2027-12-30', '12000.00']]))).toMatchObject({ missingYearEnds: ['2027-12-31'], estimatedYearEnds: [] });
    // Counter-check: both year ends evidenced, computable.
    expect(
      item(
        schedule([
          over2([
            ['2027-12-31', '5000.00'],
            ['2028-12-31', '20000.00'],
          ]),
        ]),
      ).status,
    ).toBe('COMPUTABLE');
  });

  it('an estimated point is no evidence: listed as missing and as estimated (mutations 2 and 10)', () => {
    expect(reasonOf(acrossYearEnd([['2027-12-31', '12000.00']], { estimated: true }))).toEqual({
      from: '2027-10-01',
      until: '2028-03-31',
      classificationId: repair().classificationId,
      missingYearEnds: ['2027-12-31'],
      estimatedYearEnds: ['2027-12-31'],
    });
    expect(
      reasonOf(
        over2(
          [
            ['2027-12-31', '5000.00'],
            ['2028-06-30', '9000.00'],
          ],
          { estimated: true },
        ),
      ),
    ).toMatchObject({
      missingYearEnds: ['2027-12-31', '2028-12-31'],
      estimatedYearEnds: ['2027-12-31'],
    });
  });

  it('a partially treated item whose W Taxation did not identify stays as before: only from, until and the classification (item 13)', () => {
    // Work 2028-11-01 to 2029-04-30; Taxation normalises it to the capitalised part when it identifies `W`
    // (`capitalized-items-partial.test.ts`); without, `partial` stays and the item is not computed.
    const partial = repair({
      date: day('2029-05-10'),
      taxYear: 2029,
      performance: period('2028-11-01', '2029-04-30'),
      performanceProgress: progress(
        [
          ['2028-12-31', '3000.00'],
          ['2029-03-31', '6000.00'],
        ],
        { amountUsed: eur('9000.00'), partial: true },
      ),
    });
    expect(reasonOf(partial)).toEqual({ from: '2028-11-01', until: '2029-04-30', classificationId: partial.classificationId });
    // Within one calendar year it is computed as today.
    const inYear = repair({ performance: period('2027-03-01', '2027-04-30'), performanceProgress: progress([['2027-03-31', '6000.00']], { partial: true }) });
    expect(item(schedule([inYear])).status).toBe('COMPUTABLE');
  });

  it('the record command still refuses a run with an item across a year end without its state (SCHEDULE_NOT_COMPLETE)', () => {
    const input: ScheduleInput = acc8({ capitalizedItems: [acrossYearEnd([['2027-12-30', '12000.00']])] });
    const decision = planRecord(
      { schedule: readOf(input), current: null },
      {
        throughYear: 2027,
        reason: 'synthetisch',
        expectedInputFingerprint: inputFingerprint(live(input, registry, 2027).inputs, 2027, identity),
        acceptChangedYears: [],
      },
      { registry, fingerprinter: identity, today: day('2028-03-01'), recordedBy: 'anna@example.com', releasedStage: 3 },
    );
    expect(decision).toMatchObject({ kind: 'REFUSED', refusal: { kind: 'SCHEDULE_NOT_COMPLETE' } });
  });
});

describe('the rounding (rule item 3)', () => {
  it('cumulative half-up per owner part: thirds of 0.02 give 0.01, nothing, 0.01, never 0.03 (mutation 5); a 0.00 year has no part', () => {
    expect(splitBasis(2n, [{ cumulative: { n: 1n, d: 3n } }, { cumulative: { n: 2n, d: 3n } }, { cumulative: { n: 1n, d: 1n } }])).toEqual([1n, 0n, 1n]);
    // A refund is rounded on its absolute value, the sign restored (symmetric).
    expect(splitBasis(-2n, [{ cumulative: { n: 1n, d: 3n } }, { cumulative: { n: 2n, d: 3n } }, { cumulative: { n: 1n, d: 1n } }])).toEqual([-1n, 0n, -1n]);
    expect(splitBasis(-5n, [{ cumulative: { n: 1n, d: 2n } }, { cumulative: { n: 1n, d: 1n } }])).toEqual([-3n, -2n]);
    const thirds = capitalized(REPAIR, '2029-04-10', '0.02', [[A, '1/1']], {
      netAmount: eur('3.00'),
      anschaffungsnaheAcquisitionId: W,
      performance: period('2027-06-01', '2029-03-31'),
      performanceProgress: progress(
        [
          ['2027-12-31', '1.00'],
          ['2028-12-31', '2.00'],
        ],
        { amountUsed: eur('3.00') },
      ),
    });
    const c = item(schedule([thirds]));
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '1/3', amount: eur('0.01') },
      { year: 2029, through: '2029-03-31', share: '1/3', amount: eur('0.01') },
    ]);
    expect(c.owners.map((o) => o.basis.amount)).toEqual(['0.02']);
  });
});

describe('the stored inputs and the fingerprint (rule item 11, mutation 11)', () => {
  const ownerships = acc8().ownerships;
  const at = (points: readonly (readonly [string, string])[], from = '2027-10-01') =>
    acc8({
      ownerships,
      capitalizedItems: [repair({ date: day('2028-04-10'), taxYear: 2028, performance: period(from, '2028-03-31'), performanceProgress: progress(points) })],
    });

  it('the year parts and the amount used are stored, and the stored inputs recompute the same entries', () => {
    const derived = live(at([['2027-12-31', '12000.00']]), registry, 2030);
    const stored = derived.inputs.components.find((c) => c.kind === 'CAPITALIZED_ITEM');
    expect([stored?.start.dateSource, stored?.start.date, stored?.item?.performedFrom, stored?.item?.performedUntil]).toEqual([
      'PERFORMANCE_YEAR_END_PROGRESS',
      '2027-12-31',
      '2027-10-01',
      '2028-03-31',
    ]);
    expect(stored?.item?.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '2/5' },
      { year: 2028, through: '2028-03-31', share: '3/5' },
    ]);
    expect(stored?.item?.amountUsed).toBe(3000000n);
    // One stored part per owner, the basis the owner's whole part, the first month the earliest.
    expect(stored?.parts.map((p) => [p.partKey, p.basis, p.firstMonth])).toEqual([
      [`OWNER:${A}`, 2142000n, '2027-01'],
      [`OWNER:${B}`, 1428000n, '2027-01'],
    ]);
    expect(computeVersionEntries(truncateInputs(derived.inputs, 2030), registry, 2026, 2030)).toEqual(
      derived.entries.filter((e) => e.year >= 2026 && e.year <= 2030),
    );
    // One entry per owner and year: 2027 A 171.36, B 114.24.
    expect(derived.entries.filter((e) => e.year === 2027 && e.componentId === stored?.componentId).map((e) => [e.partKey, e.amount])).toEqual([
      [`OWNER:${A}`, 17136n],
      [`OWNER:${B}`, 11424n],
    ]);
  });

  it('the owner’s check recorded (review of #530, criterion 1): an owner from 2027-07-01 keeps 6/12 for the 2027 part in the stored inputs', () => {
    const input = acc8({
      from: 2027,
      acquisitions: [
        acquisition({ acquiredShare: { numerator: 1, denominator: 1 }, contractDate: day('2027-05-15'), economicTransferDate: day('2027-07-01') }),
      ],
      ownerships: [ownership(A, '3/5', '2027-07-01', null, W), ownership(B, '2/5', '2027-07-01', null, W)],
      capitalizedItems: [acrossYearEnd()],
    });
    const derived = live(input, registry, 2030);
    const stored = derived.inputs.components.find((c) => c.kind === 'CAPITALIZED_ITEM');
    // The stored first month is the owner's (July 2027); the 2027 part re-derived from it, never from January.
    expect(stored?.parts.map((p) => [p.partKey, p.basis, p.firstMonth])).toEqual([
      [`OWNER:${A}`, 2142000n, '2027-07'],
      [`OWNER:${B}`, 1428000n, '2027-07'],
    ]);
    const recomputed = computeVersionEntries(truncateInputs(derived.inputs, 2030), registry, 2027, 2030);
    expect(recomputed).toEqual(derived.entries.filter((e) => e.year >= 2027 && e.year <= 2030));
    // 2027: 14,280.00 × 2 % × 6/12 = 142.80 (A 85.68, B 57.12); 2028: 714.00 (A 428.40, B 285.60).
    const of = (year: number) => recomputed.filter((e) => e.year === year && e.componentId === stored?.componentId).map((e) => [e.partKey, e.amount]);
    expect(of(2027)).toEqual([
      [`OWNER:${A}`, 8568n],
      [`OWNER:${B}`, 5712n],
    ]);
    expect(of(2028)).toEqual([
      [`OWNER:${A}`, 42840n],
      [`OWNER:${B}`, 28560n],
    ]);
  });

  it('two year ends (review of #530, criterion 2): three parts 1/5, 1/2 and 3/10, stored and re-derived; a not-owned half split as well', () => {
    // 35,700.00 gross, 30,000.00 net; 6,000.00 at 2027-12-31 (1/5) and 21,000.00 at 2028-12-31 (7/10); A holds 1/2 on the
    // share date, the other half is not owned (§58C).
    const three = capitalized(REPAIR, '2029-03-10', '35700.00', [[A, '1/2']], {
      netAmount: eur('30000.00'),
      anschaffungsnaheAcquisitionId: W,
      taxYear: 2029,
      performance: period('2027-11-01', '2029-02-28'),
      performanceProgress: progress([
        ['2027-12-31', '6000.00'],
        ['2028-12-31', '21000.00'],
      ]),
    });
    const input = acc8({ from: 2026, to: 2030, ownerships, capitalizedItems: [three] });
    const c = item(derive(input, registry));
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '1/5', amount: eur('7140.00') },
      { year: 2028, through: '2028-12-31', share: '1/2', amount: eur('17850.00') },
      { year: 2029, through: '2029-02-28', share: '3/10', amount: eur('10710.00') },
    ]);
    // Each half: 3,570.00 + 8,925.00 + 5,355.00 = 17,850.00; the not-owned basis is the sum of its three parts.
    expect([c.owners.map((o) => [o.ownerPartyId, o.basis.amount]), c.notOwned]).toEqual([[[A, '17850.00']], { share: '1/2', basis: eur('17850.00') }]);
    // 2027: 7,140.00 × 2 % = 142.80; 2028: 24,990.00 × 2 % = 499.80; 2029: 35,700.00 × 2 % = 714.00.
    // A half of each; B has no part (null); the not-owned half the other half.
    expect([2027, 2028, 2029].map((y) => [amount(yearOf(c, y).amount), ...ownerAmounts(yearOf(c, y)), amount(yearOf(c, y).notOwned)])).toEqual([
      ['142.80', '71.40', null, '71.40'],
      ['499.80', '249.90', null, '249.90'],
      ['714.00', '357.00', null, '357.00'],
    ]);
    const derived = live(input, registry, 2030);
    const stored = derived.inputs.components.find((x) => x.kind === 'CAPITALIZED_ITEM');
    expect(stored?.item?.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '1/5' },
      { year: 2028, through: '2028-12-31', share: '1/2' },
      { year: 2029, through: '2029-02-28', share: '3/10' },
    ]);
    expect(computeVersionEntries(truncateInputs(derived.inputs, 2030), registry, 2026, 2030)).toEqual(
      derived.entries.filter((e) => e.year >= 2026 && e.year <= 2030),
    );
    expect(derived.entries.filter((e) => e.componentId === stored?.componentId && e.partKey === `OWNER:${A}`).map((e) => [e.year, e.amount])).toEqual([
      [2027, 7140n],
      [2028, 24990n],
      [2029, 35700n],
      [2030, 35700n],
    ]);
  });

  it('the owner’s check: a superseding classification with another point at 31 December changes the fingerprint from the earlier of the two first years', () => {
    const fp = (input: ScheduleInput, year: number) => inputFingerprint(live(input, registry, 2030).inputs, year, identity);
    // Same period, another point: from the first year (2027) on; 2026 unchanged. The owners' bases and first months are
    // the same, so only the stored year parts move it.
    const first = at([['2027-12-31', '12000.00']]);
    const other = at([['2027-12-31', '15000.00']]);
    expect(fp(first, 2026)).toBe(fp(other, 2026));
    expect(fp(first, 2027)).not.toBe(fp(other, 2027));
    expect(fp(first, 2028)).not.toBe(fp(other, 2028));
    // Another first year (work from 2026-11 with points at 2026-12-31 and 2027-12-31): from the earlier one, 2026.
    const earlier = at(
      [
        ['2026-12-31', '3000.00'],
        ['2027-12-31', '12000.00'],
      ],
      '2026-11-01',
    );
    expect(fp(first, 2025)).toBe(fp(earlier, 2025));
    expect(fp(first, 2026)).not.toBe(fp(earlier, 2026));
    expect(fp(first, 2027)).not.toBe(fp(earlier, 2027));
  });
});

/**
 * §59F "Amendment: a work across a year end with a part before the transfer" (VC-X-163; Entscheidung des
 * Projektinhabers, 2027-01-01, questions 1–10 as proposed). Taxation hands Depreciation the capitalised stretch `S … E`
 * of a split at the transfer date (`capitalizedPerformanceOf`, `capitalized-items-before-transfer.test.ts`): the points
 * after `S − 1` with `amount(S − 1)` subtracted and `amount(E) − amount(S − 1)` as the amount used; `yearPlanOf` and
 * `splitBasis` are unchanged. The inputs below are exactly what Taxation hands for the spec's synthetic cases.
 */
describe('a split at the transfer date across a year end, on its stretch from S (VC-X-163)', () => {
  /** The transfer 2027-12-01; A and B 1/2 each from then (the share date 2028-04-10). */
  const transferDec = (
    owners: readonly (readonly [string, string])[] = [
      [A, '1/2'],
      [B, '1/2'],
    ],
  ) => ({
    from: 2027,
    to: 2029,
    acquisitions: [acquisition({ acquiredShare: { numerator: 1, denominator: 1 }, contractDate: day('2027-10-15'), economicTransferDate: day('2027-12-01') })],
    ownerships: owners.map(([party, share]) => ownership(party, share, '2027-12-01', null, W)),
  });
  /** The example: part 1 16,000.00 (gross 20,000.00, part 0 4,000.00); the stretch 2027-12-01 to 2028-03-31, 6,000 of 16,000. */
  const example = (o: { amount?: string; net?: string | null; owners?: readonly (readonly [string, string])[] } = {}) =>
    capitalized(
      REPAIR,
      '2028-04-10',
      o.amount ?? '16000.00',
      o.owners ?? [
        [A, '1/2'],
        [B, '1/2'],
      ],
      {
        netAmount: o.net === undefined || o.net === null ? null : eur(o.net),
        anschaffungsnaheAcquisitionId: W,
        taxYear: 2028,
        performance: period('2027-12-01', '2028-03-31'),
        performanceProgress: progress([['2027-12-31', '6000.00']], { amountUsed: eur('16000.00') }),
      },
    );

  it('the example: c₀ = 3/8; per owner exactly 3,000.00 (2027) and 5,000.00 (2028), the item 6,000.00 and 10,000.00 (mutations 1 and 2)', () => {
    const c = item(derive(acc8({ ...transferDec(), capitalizedItems: [example()] }), registry));
    expect([c.status, c.reasons]).toEqual(['COMPUTABLE', []]);
    expect(c.start).toMatchObject({ date: '2027-12-31', dateSource: 'PERFORMANCE_YEAR_END_PROGRESS', method: 'START_OF_YEAR' });
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '3/8', amount: eur('6000.00') },
      { year: 2028, through: '2028-03-31', share: '5/8', amount: eur('10000.00') },
    ]);
    const input = acc8({ ...transferDec(), capitalizedItems: [example()] });
    const derived = live(input, registry, 2029);
    const stored = derived.inputs.components.find((x) => x.kind === 'CAPITALIZED_ITEM');
    // Per owner: 8,000.00 each, 3,000.00 of it in 2027 and 5,000.00 in 2028 (the year parts of the 2 % below).
    expect(stored?.parts.map((p) => [p.partKey, p.basis])).toEqual([
      [`OWNER:${A}`, 800000n],
      [`OWNER:${B}`, 800000n],
    ]);
    // 2027: 3,000.00 × 2 % × 1/12 = 5.00 per owner; 2028: 8,000.00 × 2 % = 160.00 per owner.
    expect([amount(yearOf(c, 2027).amount), ...ownerAmounts(yearOf(c, 2027))]).toEqual(['10.00', '5.00', '5.00']);
    expect([amount(yearOf(c, 2028).amount), ...ownerAmounts(yearOf(c, 2028))]).toEqual(['320.00', '160.00', '160.00']);
  });

  it('the owners’ start (E2): the 2027 part from December 2027, 1/12, never from January (mutation 8)', () => {
    const c = item(derive(acc8({ ...transferDec(), capitalizedItems: [example()] }), registry));
    expect(c.owners.map((o) => [o.ownerPartyId, o.basis.amount, o.firstMonth])).toEqual([
      [A, '8000.00', '2027-12'],
      [B, '8000.00', '2027-12'],
    ]);
    expect(yearOf(c, 2027).owners.map((o) => o.months)).toEqual([1, 1]);
    expect(codes(c.flags)).not.toContain('SUBSEQUENT_COST_OWNER_START_TO_VERIFY');
  });

  it('the per-owner split with splitBasis: 8,000.00 × 3/8 = 3,000.00 and 5,000.00 exactly', () => {
    expect(splitBasis(800000n, [{ cumulative: { n: 3n, d: 8n } }, { cumulative: { n: 1n, d: 1n } }])).toEqual([300000n, 500000n]);
  });

  it('the net variant: 19,040.00 (gross 23,800.00 on 20,000.00 net), one owner: 7,140.00 (2027) and 11,900.00 (2028)', () => {
    const c = item(
      derive(acc8({ ...transferDec([[A, '1/1']]), capitalizedItems: [example({ amount: '19040.00', net: '20000.00', owners: [[A, '1/1']] })] }), registry),
    );
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '3/8', amount: eur('7140.00') },
      { year: 2028, through: '2028-03-31', share: '5/8', amount: eur('11900.00') },
    ]);
    expect(c.owners.map((o) => o.basis.amount)).toEqual(['19040.00']);
  });

  it('across both edges: 10,000.00 for each of 2027, 2028, 2029 and 2030 (c = 1/4, 1/2, 3/4, 1)', () => {
    const both = capitalized(REPAIR, '2030-07-10', '40000.00', [[A, '1/1']], {
      anschaffungsnaheAcquisitionId: W,
      taxYear: 2030,
      performance: period('2027-07-01', '2030-06-30'),
      performanceProgress: progress(
        [
          ['2027-12-31', '10000.00'],
          ['2028-12-31', '20000.00'],
          ['2029-12-31', '30000.00'],
          ['2030-06-30', '40000.00'],
        ],
        { amountUsed: eur('40000.00') },
      ),
    });
    const input = acc8({
      from: 2027,
      to: 2031,
      acquisitions: [
        acquisition({ acquiredShare: { numerator: 1, denominator: 1 }, contractDate: day('2027-05-15'), economicTransferDate: day('2027-07-01') }),
      ],
      ownerships: [ownership(A, '1/1', '2027-07-01', null, W)],
      capitalizedItems: [both],
    });
    const c = item(derive(input, registry));
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '1/4', amount: eur('10000.00') },
      { year: 2028, through: '2028-12-31', share: '1/4', amount: eur('10000.00') },
      { year: 2029, through: '2029-12-31', share: '1/4', amount: eur('10000.00') },
      { year: 2030, through: '2030-06-30', share: '1/4', amount: eur('10000.00') },
    ]);
    const derived = live(input, registry, 2031);
    expect(computeVersionEntries(truncateInputs(derived.inputs, 2031), registry, 2027, 2031)).toEqual(
      derived.entries.filter((e) => e.year >= 2027 && e.year <= 2031),
    );
  });

  it('a required year end in the stretch without a point: not computable, missingYearEnds of the stretch, details S and E (code fact 8; mutation 4)', () => {
    // The stretch 2026-03-15 to 2029-03-15 (1,000.00 at S − 1 subtracted): 5,000.00 at 2027-12-31, 6,000.00 at W.
    const stretch = capitalized(REPAIR, '2029-04-30', '6000.00', [[A, '1/1']], {
      anschaffungsnaheAcquisitionId: W,
      taxYear: 2029,
      performance: period('2026-03-15', '2029-03-15'),
      performanceProgress: progress(
        [
          ['2027-12-31', '5000.00'],
          ['2029-03-15', '6000.00'],
        ],
        { amountUsed: eur('6000.00') },
      ),
    });
    const c = item(derive(acc8({ from: 2026, to: 2030, capitalizedItems: [stretch] }), registry));
    expect(c.status).toBe('NOT_COMPUTABLE');
    expect(c.years.every((y) => y.amount === null)).toBe(true);
    expect(c.reasons.find((r) => r.code === 'PERFORMANCE_SPANS_YEAR_END')?.details).toEqual({
      from: '2026-03-15',
      until: '2029-03-15',
      classificationId: stretch.classificationId,
      missingYearEnds: ['2026-12-31', '2028-12-31'],
      estimatedYearEnds: [],
    });
  });

  it('a year end before S is not required: work from 2026-11-01, S 2027-03-01, no point at 2026-12-31; computed from 2027 (mutations 3 and 5)', () => {
    // Gross 12,000.00, 3,000.00 at S − 1 (2027-02-28), 9,000.00 at 2027-12-31: the stretch 2027-03-01 to 2028-06-30, 6,000 of 9,000.
    const c = item(
      derive(
        acc8({
          from: 2026,
          to: 2029,
          acquisitions: [
            acquisition({ acquiredShare: { numerator: 1, denominator: 1 }, contractDate: day('2027-01-15'), economicTransferDate: day('2027-03-01') }),
          ],
          ownerships: [ownership(A, '1/1', '2027-03-01', null, W)],
          capitalizedItems: [
            capitalized(REPAIR, '2028-07-10', '9000.00', [[A, '1/1']], {
              anschaffungsnaheAcquisitionId: W,
              taxYear: 2028,
              performance: period('2027-03-01', '2028-06-30'),
              performanceProgress: progress([['2027-12-31', '6000.00']], { amountUsed: eur('9000.00') }),
            }),
          ],
        }),
        registry,
      ),
    );
    expect([c.status, c.start.month]).toEqual(['COMPUTABLE', '2027-01']);
    expect(c.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '2/3', amount: eur('6000.00') },
      { year: 2028, through: '2028-06-30', share: '1/3', amount: eur('3000.00') },
    ]);
    // Never a part in 2026 (the year of performance.from): nothing in 2026; the 2027 part from the owner's start (March).
    expect(c.years.map((y) => y.year)).not.toContain(2026);
    expect(c.owners.map((o) => o.firstMonth)).toEqual(['2027-03']);
  });

  it('no year end in the stretch (S on 1 January, or S in the year of the end): one part of that year, completed at E, from January', () => {
    const c = item(
      derive(
        acc8({
          ...transferDec([[A, '1/1']]),
          capitalizedItems: [
            capitalized(REPAIR, '2028-04-10', '16000.00', [[A, '1/1']], {
              anschaffungsnaheAcquisitionId: W,
              taxYear: 2028,
              performance: period('2028-02-01', '2028-03-31'),
              performanceProgress: progress([], { amountUsed: eur('16000.00') }),
            }),
          ],
        }),
        registry,
      ),
    );
    expect([c.status, c.yearParts, c.start]).toEqual([
      'COMPUTABLE',
      undefined,
      { date: '2028-03-31', dateSource: 'PERFORMANCE_UNTIL', method: 'START_OF_YEAR', month: '2028-01', firstYearMonths: 12 },
    ]);
  });

  it('the point limit: parts 0 and 1 leave four points for the stretch; a fifth year end in it is listed as missing', () => {
    const over = (years: number) =>
      capitalized(REPAIR, `${2027 + years}-04-10`, '16000.00', [[A, '1/1']], {
        anschaffungsnaheAcquisitionId: W,
        taxYear: 2027 + years,
        performance: period('2027-12-01', `${2027 + years}-03-31`),
        performanceProgress: progress(
          [
            ['2027-12-31', '2000.00'],
            ['2028-12-31', '5000.00'],
            ['2029-12-31', '8000.00'],
            ['2030-12-31', '11000.00'],
          ],
          { amountUsed: eur('16000.00') },
        ),
      });
    const reasonOf = (years: number) =>
      item(derive(acc8({ ...transferDec([[A, '1/1']]), to: 2033, capitalizedItems: [over(years)] }), registry)).reasons.find(
        (r) => r.code === 'PERFORMANCE_SPANS_YEAR_END',
      )?.details;
    expect(reasonOf(4)).toBeUndefined();
    expect(reasonOf(5)).toMatchObject({ missingYearEnds: ['2031-12-31'] });
  });

  it('recorded: the version stores S, E and the normalised amount used and re-derives the same entries; another point in the stretch changes the fingerprint from 2027', () => {
    const input = acc8({ ...transferDec(), capitalizedItems: [example()] });
    const derived = live(input, registry, 2029);
    const stored = derived.inputs.components.find((x) => x.kind === 'CAPITALIZED_ITEM');
    expect([stored?.start.dateSource, stored?.start.date, stored?.item?.performedFrom, stored?.item?.performedUntil, stored?.item?.amountUsed]).toEqual([
      'PERFORMANCE_YEAR_END_PROGRESS',
      '2027-12-31',
      '2027-12-01',
      '2028-03-31',
      1600000n,
    ]);
    expect(stored?.item?.yearParts).toEqual([
      { year: 2027, through: '2027-12-31', share: '3/8' },
      { year: 2028, through: '2028-03-31', share: '5/8' },
    ]);
    expect(computeVersionEntries(truncateInputs(derived.inputs, 2029), registry, 2027, 2029)).toEqual(
      derived.entries.filter((e) => e.year >= 2027 && e.year <= 2029),
    );
    const fp = (i: ScheduleInput, year: number) => inputFingerprint(live(i, registry, 2029).inputs, year, identity);
    const other = acc8({
      ...transferDec(),
      capitalizedItems: [{ ...example(), performanceProgress: progress([['2027-12-31', '12000.00']], { amountUsed: eur('16000.00') }) }],
    });
    expect(fp(input, 2026)).toBe(fp(other, 2026));
    expect(fp(input, 2027)).not.toBe(fp(other, 2027));
  });
});
