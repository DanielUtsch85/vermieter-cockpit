import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import type { BasisCost } from '../acquisition/index.js';
import { anschaffungsnaheWindow, checkAnschaffungsnahe, type CheckAcquisition, type CheckSource } from './anschaffungsnahe.js';
import { DE_ANSCHAFFUNGSNAHE_V1 } from './rules/de-anschaffungsnahe.js';
import { classificationFingerprint, type NewTaxClassification } from './tax-classification.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';

/**
 * VC-X-138 Part 2 (api/taxation.md §58B „Amendment of 2026-12-27: the anschaffungsnahe treatment of a source“;
 * Entscheidung des Projektinhabers, 2026-12-28): the check with `anschaffungsnaheTreatment` `COUNTS`, `EXCLUDED` (with its
 * reason) and `OPEN`, edge cases 1–6, 11, 12, 15 and 17 of the spec. Invented figures: threshold 29,700.00 (15 % of a
 * building's acquisition cost of 198,000.00: price 240,000.00 and transfer tax 24,000.00, building 198,000.00 of
 * 264,000.00), read with the window closed. Nothing here is confirmed by a professional beyond `beratungsfragen.md` §14.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const acquisitionOf = (id: string, transfer: string): CheckAcquisition => ({
  id,
  propertyReferenceId: 'pr-1',
  status: 'CONFIRMED',
  transferDate: day(transfer),
  contractDate: day(transfer),
  acquiredShare: { numerator: 1, denominator: 1 },
  purchasePrice: eur('240000.00'),
});
const ACQ = acquisitionOf('acq-1', '2026-03-15');
const costs: BasisCost[] = [{ id: 'cost-1', category: 'REAL_ESTATE_TRANSFER_TAX', amount: eur('24000.00'), classification: null }];
const allocation = { id: 'al-1', reviewState: 'CONFIRMED', totalAllocableAmount: eur('264000.00'), buildingAmount: eur('198000.00') };
const performed = (from: string, until = from) => ({ performance: { from: day(from), until: day(until), progress: [], progressEstimated: null } });
const source = (id: string, net: string, overrides: Partial<CheckSource> = {}): CheckSource => ({
  sourceType: 'TRANSACTION_SPLIT',
  sourceId: id,
  sourcePosition: null,
  date: day('2027-05-20'),
  dateSource: 'BOOKING',
  taxYear: 2027,
  taxCategory: 'MAINTENANCE',
  treatment: 'DEDUCTIBLE',
  reviewState: 'USER_CONFIRMED',
  origin: 'CLASSIFICATION',
  classificationId: `c-${id}`,
  grossAmount: eur(net),
  direction: 'OUTFLOW',
  netAmount: eur(net),
  annuallyRecurring: false,
  anschaffungsnaheAcquisitionId: null,
  ...performed('2027-04-01', '2027-04-30'),
  sourceFlags: [],
  ...overrides,
});
const check = (
  sources: CheckSource[],
  options: { acquisition?: CheckAcquisition; others?: CheckAcquisition[]; registry?: RuleRegistry; today?: string } = {},
) =>
  checkAnschaffungsnahe(
    {
      acquisition: options.acquisition ?? ACQ,
      costs,
      allocation,
      sources,
      statements: [],
      today: day(options.today ?? '2031-08-01'),
      ...(options.others === undefined ? {} : { otherAcquisitions: options.others }),
    },
    options.registry ?? TAX_RULES,
  );
const reasonsOf = (c: ReturnType<typeof check>) =>
  (c.flags.find((f) => f.code === 'NOT_FINAL')?.details as { reasons?: readonly string[] } | undefined)?.reasons ?? [];
const ids = (list: readonly { readonly sourceId: string }[]) => list.map((e) => e.sourceId);
const excludedOf = (c: ReturnType<typeof check>) => c.excluded.map((e) => [e.sourceId, e.reason, e.exclusionReason]);
const COUNTS = { treatment: 'CAPITALIZED', anschaffungsnaheTreatment: 'COUNTS' } as const;
const OPEN = { treatment: 'CAPITALIZED', anschaffungsnaheTreatment: 'OPEN' } as const;
const EXTENSION = { treatment: 'CAPITALIZED', anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' } as const;
const LATER_DAMAGE = { anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'LATER_DAMAGE' } as const;

describe('the anschaffungsnahe treatment of a source (§58B Amendment of 2026-12-27, VC-X-138 Part 2)', () => {
  it('edge case 1: just below the threshold (29,698.50 and 29,680.20) is NOT_ABOVE_THRESHOLD, final', () => {
    for (const amount of ['29698.50', '29680.20']) {
      const c = check([source('S', amount)]);
      expect([c.status, c.sum.amount, c.threshold, c.final]).toEqual(['NOT_ABOVE_THRESHOLD', amount, '29700.00', true]);
    }
  });

  it('edge case 2: exactly 15 % (29,700.00) triggers nothing (strict „übersteigen“)', () => {
    const c = check([source('S', '29700.00')]);
    expect([c.status, c.sum.amount, c.percentOfBasis]).toEqual(['NOT_ABOVE_THRESHOLD', '29700.00', '15.00']);
  });

  it('edge case 3: just above (29,700.01 and 29,719.80) is ABOVE_THRESHOLD', () => {
    for (const amount of ['29700.01', '29719.80']) expect(check([source('S', amount)]).status).toBe('ABOVE_THRESHOLD');
  });

  it('edge case 4: the window’s last day is in it; the day after is outside; a source across it straddles with edge END; 29 February → 28 February', () => {
    const acquisition = acquisitionOf('acq-1', '2026-03-01');
    const on = (from: string, until = from) => check([source('S', '30000.00', { date: day('2029-03-10'), ...performed(from, until) })], { acquisition });
    const last = on('2029-03-01');
    expect([last.window?.until, last.status, ids(last.sources)]).toEqual(['2029-03-01', 'ABOVE_THRESHOLD', ['S']]);
    const after = on('2029-03-02');
    expect([after.status, ids(after.sources), after.excluded.map((e) => e.reason)]).toEqual(['NOT_ABOVE_THRESHOLD', [], ['PERFORMED_OUTSIDE_WINDOW']]);
    const across = on('2029-02-20', '2029-03-05');
    expect(across.sources[0]?.flags.filter((f) => f.code === 'PERFORMANCE_STRADDLES_WINDOW').map((f) => (f.details as { edge: string }).edge)).toEqual(['END']);
    expect(anschaffungsnaheWindow(day('2028-02-29'), 3)).toEqual({ from: '2028-02-29', until: '2031-02-28' });
    // An undated source: its date on the search range's last day (the window's end + 365 days) is in the upper bound; the
    // day after is not (`within` inclusive at both ends).
    const undated = (date: string) => check([source('U', '30000.00', { date: day(date), performance: null })], { acquisition });
    const lastSearched = undated('2030-03-01');
    expect([lastSearched.searchRange?.until, lastSearched.sum.amount, lastSearched.sumUpper.amount]).toEqual(['2030-03-01', '0.00', '30000.00']);
    expect(undated('2030-03-02').sumUpper.amount).toBe('0.00');
  });

  it('edge case 5: the issue’s figures (painting 10,000.00, a raise of 24,000.00 without the link): OPEN, COUNTS, EXCLUDED/EXTENSION', () => {
    const paint = source('PAINT', '10000.00');
    const raise = (overrides: Partial<CheckSource>) => source('RAISE', '24000.00', overrides);
    const open = check([raise(OPEN), paint]);
    expect([open.status, open.notComputableReason, open.sum.amount, open.sumUpper.amount, reasonsOf(open)]).toEqual([
      'NOT_COMPUTABLE',
      'CAPITALIZED_NOT_LINKED',
      '10000.00',
      '34000.00',
      ['CAPITALIZED_NOT_LINKED'],
    ]);
    // Absent is OPEN (rule 3).
    expect(check([raise({ treatment: 'CAPITALIZED' }), paint])).toEqual(open);
    const counts = check([raise(COUNTS), paint]);
    expect([counts.status, counts.sum.amount, counts.sumUpper.amount, ids(counts.sources), counts.unlinkedCapitalized, counts.final]).toEqual([
      'ABOVE_THRESHOLD',
      '34000.00',
      '34000.00',
      ['RAISE', 'PAINT'],
      [],
      true,
    ]);
    const excluded = check([raise(EXTENSION), paint]);
    expect([excluded.status, excluded.sum.amount, excluded.sumUpper.amount, ids(excluded.sources), excluded.unlinkedCapitalized, excluded.final]).toEqual([
      'NOT_ABOVE_THRESHOLD',
      '10000.00',
      '10000.00',
      ['PAINT'],
      [],
      true,
    ]);
    expect(excludedOf(excluded)).toEqual([['RAISE', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
    expect(excluded.excluded[0]?.inWindow).toBeNull();
  });

  it('edge case 6: a refund carries its own treatment: counting 31,000.00 − 2,000.00 = 29,000.00; the refund OPEN in the lower bound only', () => {
    const expense = source('EXPENSE', '31000.00');
    const refund = (overrides: Partial<CheckSource>) => source('REFUND', '2000.00', { direction: 'INFLOW', ...overrides });
    const counted = check([expense, refund({})]);
    expect([counted.status, counted.sum.amount, counted.sumUpper.amount]).toEqual(['NOT_ABOVE_THRESHOLD', '29000.00', '29000.00']);
    const counts = check([expense, refund(COUNTS)]);
    expect([counts.status, counts.sum.amount, counts.sumUpper.amount]).toEqual(['NOT_ABOVE_THRESHOLD', '29000.00', '29000.00']);
    const open = check([expense, refund(OPEN)]);
    expect([open.status, open.notComputableReason, open.sum.amount, open.sumUpper.amount]).toEqual([
      'NOT_COMPUTABLE',
      'CAPITALIZED_NOT_LINKED',
      '29000.00',
      '31000.00',
    ]);
    const excluded = check([expense, refund(EXTENSION)]);
    expect([excluded.status, excluded.sum.amount, excludedOf(excluded)]).toEqual([
      'ABOVE_THRESHOLD',
      '31000.00',
      [['REFUND', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']],
    ]);
  });

  it('edge case 11: a migrated row (EXCLUDED/EXTENSION) changes the check only by its entry in excluded', () => {
    const paint = source('PAINT', '10000.00');
    const without = check([paint]);
    const migrated = check([source('RAISE', '24000.00', EXTENSION), paint]);
    expect({ ...migrated, excluded: [] }).toEqual(without);
    expect(excludedOf(migrated)).toEqual([['RAISE', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
  });

  it('edge case 12: a storm damage booked DEDUCTIBLE: summed without the field (32,000.00 above); EXCLUDED/LATER_DAMAGE leaves both bounds (24,000.00)', () => {
    const repair = source('PAINT', '24000.00');
    const storm = (overrides: Partial<CheckSource>) => source('STORM', '8000.00', overrides);
    const summed = check([repair, storm({})]);
    expect([summed.status, summed.sum.amount, ids(summed.sources)]).toEqual(['ABOVE_THRESHOLD', '32000.00', ['PAINT', 'STORM']]);
    const excluded = check([repair, storm(LATER_DAMAGE)]);
    expect([excluded.status, excluded.sum.amount, excluded.sumUpper.amount, ids(excluded.sources), excluded.final]).toEqual([
      'NOT_ABOVE_THRESHOLD',
      '24000.00',
      '24000.00',
      ['PAINT'],
      true,
    ]);
    expect(excludedOf(excluded)).toEqual([['STORM', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'LATER_DAMAGE']]);
    // The entry keeps the source's treatment: its Werbungskosten are the tax-year view's, unchanged.
    expect(excluded.excluded[0]?.treatment).toBe('DEDUCTIBLE');
    const notBuilding = check([repair, storm({ anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'NOT_BUILDING_WORK' })]);
    expect([notBuilding.sum.amount, excludedOf(notBuilding)]).toEqual(['24000.00', [['STORM', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'NOT_BUILDING_WORK']]]);
  });

  it('edge case 15: a deductible source EXCLUDED outside every window: the check is as without the field', () => {
    const late = (overrides: Partial<CheckSource>) =>
      source('LATE', '8000.00', { date: day('2030-06-10'), taxYear: 2030, ...performed('2030-06-01', '2030-06-05'), ...overrides });
    const repair = source('PAINT', '24000.00');
    expect(check([repair, late(LATER_DAMAGE)])).toEqual(check([repair, late({})]));
    // Performed outside but booked in the search range: listed PERFORMED_OUTSIDE_WINDOW, as without the field.
    const near = (overrides: Partial<CheckSource>) => late({ date: day('2029-04-10'), ...overrides });
    const listed = check([repair, near(LATER_DAMAGE)]);
    expect(listed).toEqual(check([repair, near({})]));
    expect(listed.excluded.map((e) => e.reason)).toEqual(['PERFORMED_OUTSIDE_WINDOW']);
  });

  it('rule 4: a recurring source EXCLUDED/ANNUAL_MAINTENANCE stays ANNUALLY_RECURRING, its sums unchanged', () => {
    const recurring = source('SERVICE', '5000.00', {
      treatment: 'CAPITALIZED',
      annuallyRecurring: true,
      anschaffungsnaheTreatment: 'EXCLUDED',
      anschaffungsnaheExclusionReason: 'ANNUAL_MAINTENANCE',
    });
    const c = check([recurring, source('PAINT', '10000.00')]);
    expect([c.sum.amount, c.excluded.map((e) => [e.sourceId, e.reason])]).toEqual(['10000.00', [['SERVICE', 'ANNUALLY_RECURRING']]]);
    expect(c.excluded[0]).not.toHaveProperty('exclusionReason');
  });

  describe('edge case 17: COUNTS in two windows („only once“)', () => {
    // Transfers 2026-03-01 and 2027-06-01; the source performed in May 2028 lies in both windows.
    const first = acquisitionOf('acq-1', '2026-03-01');
    const second = acquisitionOf('acq-2', '2027-06-01');
    const both = source('RAISE', '30000.00', { date: day('2028-05-20'), taxYear: 2028, ...COUNTS, ...performed('2028-05-01', '2028-05-15') });

    it('held by both: in each listed with COUNTS_SEVERAL_ACQUISITIONS, in sumUpper only, NOT_COMPUTABLE between the bounds, NOT_FINAL', () => {
      for (const [acquisition, other] of [
        [first, second],
        [second, first],
      ] as const) {
        const c = check([both], { acquisition, others: [other] });
        expect([c.status, c.notComputableReason, c.sum.amount, c.sumUpper.amount, ids(c.sources), c.final, reasonsOf(c)]).toEqual([
          'NOT_COMPUTABLE',
          'COUNTS_SEVERAL_ACQUISITIONS',
          '0.00',
          '30000.00',
          [],
          false,
          ['COUNTS_SEVERAL_ACQUISITIONS'],
        ]);
        expect(c.unlinkedCapitalized.map((e) => [e.sourceId, e.reason, e.inWindow?.lower.amount, e.inWindow?.upper.amount])).toEqual([
          ['RAISE', 'COUNTS_SEVERAL_ACQUISITIONS', '0.00', '30000.00'],
        ]);
      }
    });

    it('linked to the first Acquisition: summed there, skipped in the second', () => {
      const linked = { ...both, anschaffungsnaheTreatment: null, anschaffungsnaheAcquisitionId: 'acq-1' };
      const there = check([linked], { acquisition: first, others: [second] });
      expect([there.status, there.sum.amount, ids(there.sources)]).toEqual(['ABOVE_THRESHOLD', '30000.00', ['RAISE']]);
      const skipped = check([linked], { acquisition: second, others: [first] });
      expect([skipped.sum.amount, skipped.sumUpper.amount, skipped.unlinkedCapitalized, ids(skipped.sources), skipped.excluded]).toEqual([
        '0.00',
        '0.00',
        [],
        [],
        [],
      ]);
    });

    it('counter-case: one Acquisition only: summed (sources, sum), no COUNTS_SEVERAL_ACQUISITIONS', () => {
      const c = check([both], { acquisition: first, others: [] });
      expect([c.status, c.sum.amount, ids(c.sources), c.unlinkedCapitalized, reasonsOf(c)]).toEqual(['ABOVE_THRESHOLD', '30000.00', ['RAISE'], [], []]);
    });

    it('another Acquisition’s window alone holds it: that check’s, skipped here; held by none: listed as a summed source is', () => {
      // Performed 2026-04: only the first window holds it.
      const early = { ...both, date: day('2026-04-20'), taxYear: 2026, ...performed('2026-04-01', '2026-04-15') };
      expect(ids(check([early], { acquisition: first, others: [second] }).sources)).toEqual(['RAISE']);
      const elsewhere = check([early], { acquisition: second, others: [first] });
      expect([elsewhere.sources, elsewhere.unlinkedCapitalized, elsewhere.excluded, elsewhere.sum.amount]).toEqual([[], [], [], '0.00']);
      // Performed 2029-08 and booked in the first's search range: only the second window holds it; skipped in the first.
      const later = { ...both, date: day('2029-08-20'), taxYear: 2029, ...performed('2029-08-01', '2029-08-15') };
      expect(ids(check([later], { acquisition: second, others: [first] }).sources)).toEqual(['RAISE']);
      const skipped = check([later], { acquisition: first, others: [second] });
      expect([skipped.sources, skipped.unlinkedCapitalized, skipped.excluded, skipped.outsideSearchRange, skipped.sum.amount]).toEqual([
        [],
        [],
        [],
        [],
        '0.00',
      ]);
      // Performed after both windows but booked in the search ranges: PERFORMED_OUTSIDE_WINDOW in each.
      const late = { ...both, date: day('2029-12-20'), taxYear: 2029, ...performed('2030-07-01', '2030-07-15') };
      for (const [acquisition, other] of [
        [first, second],
        [second, first],
      ] as const) {
        expect(check([late], { acquisition, others: [other] }).excluded.map((e) => [e.sourceId, e.reason])).toEqual([['RAISE', 'PERFORMED_OUTSIDE_WINDOW']]);
      }
    });

    it('the order of the reasons: CAPITALIZED_NOT_LINKED before COUNTS_SEVERAL_ACQUISITIONS, in both lists', () => {
      const open = source('OPEN', '1000.00', { date: day('2028-05-20'), taxYear: 2028, ...OPEN, ...performed('2028-05-01', '2028-05-15') });
      const c = check([both, open], { acquisition: first, others: [second] });
      expect([c.notComputableReason, reasonsOf(c)]).toEqual(['CAPITALIZED_NOT_LINKED', ['CAPITALIZED_NOT_LINKED', 'COUNTS_SEVERAL_ACQUISITIONS']]);
    });
  });

  it('rule 6: without the rule parameter `treatment` COUNTS and EXCLUDED are not read (a capitalised one skipped, a deductible one summed)', () => {
    const { treatment: _withdrawn, ...parameters } = DE_ANSCHAFFUNGSNAHE_V1.parameters;
    const others = TAXATION_RULE_VERSIONS.filter((v) => v !== DE_ANSCHAFFUNGSNAHE_V1);
    const registry = new RuleRegistry([...others, { ...DE_ANSCHAFFUNGSNAHE_V1, parameters }]);
    const c = check([source('RAISE', '24000.00', COUNTS), source('STORM', '8000.00', LATER_DAMAGE)], { registry });
    expect([c.sum.amount, ids(c.sources), c.unlinkedCapitalized, c.excluded]).toEqual(['8000.00', ['STORM'], [], []]);
  });

  it('decided question 6 (edge case 10): EXCLUDED/EXTENSION keeps the fingerprint of 0090’s marker; the other values their own; none without the field', () => {
    const base: NewTaxClassification = {
      mreRealmId: 'realm',
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: 'split-1',
      taxCategory: 'MAINTENANCE',
      treatment: 'CAPITALIZED',
      reviewState: 'USER_CONFIRMED',
      supersedes: null,
      notes: null,
      sourceReferences: [],
    };
    const head = ['TRANSACTION_SPLIT', 'split-1', 'MAINTENANCE', 'CAPITALIZED', 'USER_CONFIRMED', null, null, []];
    // As VC-X-138 wrote it for `anschaffungsnaheExtension: true`.
    expect(classificationFingerprint({ ...base, anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' })).toBe(
      JSON.stringify([...head, { vcx138: true }]),
    );
    expect(classificationFingerprint({ ...base, anschaffungsnaheTreatment: 'COUNTS' })).toBe(JSON.stringify([...head, { vcx138p2: ['COUNTS', null] }]));
    expect(classificationFingerprint({ ...base, anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'LATER_DAMAGE' })).toBe(
      JSON.stringify([...head, { vcx138p2: ['EXCLUDED', 'LATER_DAMAGE'] }]),
    );
    expect(classificationFingerprint({ ...base, anschaffungsnaheTreatment: null })).toBe(JSON.stringify(head));
    // An explicit OPEN is its own request, not the same as no field.
    expect(classificationFingerprint({ ...base, anschaffungsnaheTreatment: 'OPEN' })).toBe(JSON.stringify([...head, { vcx138p2: ['OPEN', null] }]));
    expect(classificationFingerprint(base)).toBe(JSON.stringify(head));
  });
});
