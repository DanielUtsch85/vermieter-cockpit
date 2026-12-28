import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import type { BasisCost } from '../acquisition/index.js';
import { checkAnschaffungsnahe, type CheckAcquisition, type CheckSource } from './anschaffungsnahe.js';
import { DE_ANSCHAFFUNGSNAHE_V1 } from './rules/de-anschaffungsnahe.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';

/**
 * #619 (B4, VC-X-138, specification §58B amendment of 2026-12-26): a `MAINTENANCE` source classified `CAPITALIZED`
 * without `anschaffungsnaheAcquisitionId` and performed in the window is skipped today: neither summed nor listed, and the
 * check can be final below the threshold. The owner's instruction of 2026-12-26: such a source is „unbestimmt“ and keeps
 * the result open (final false) until the user classifies it as an extension (does not count) or as counting. Synthetic
 * figures as in the issue: threshold 29,700.00 (building 198,000.00 × 15 %), window 2026-03-15–2029-03-15, closed on
 * `today`. Implemented by the code PR (VC-X-138): rules 1–6 and the edge cases 1–10 of the spec, below.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const acquisition: CheckAcquisition = {
  id: 'acq-1',
  propertyReferenceId: 'pr-1',
  status: 'CONFIRMED',
  transferDate: day('2026-03-15'),
  contractDate: day('2026-03-15'),
  acquiredShare: { numerator: 1, denominator: 1 },
  purchasePrice: eur('240000.00'),
};
const costs: BasisCost[] = [{ id: 'cost-1', category: 'REAL_ESTATE_TRANSFER_TAX', amount: eur('24000.00'), classification: null }];
const allocation = { id: 'al-1', reviewState: 'CONFIRMED', totalAllocableAmount: eur('264000.00'), buildingAmount: eur('198000.00') };
const source = (id: string, date: string, net: string, overrides: Partial<CheckSource> = {}): CheckSource => ({
  sourceType: 'TRANSACTION_SPLIT',
  sourceId: id,
  sourcePosition: null,
  date: day(date),
  dateSource: 'BOOKING',
  taxYear: Number(date.slice(0, 4)),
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
  performance: null,
  sourceFlags: [],
  ...overrides,
});
const performedIn = { performance: { from: day('2027-04-01'), until: day('2027-04-30'), progress: [], progressEstimated: null } };
/** A Standardhebung of 24,000.00, capitalised but not linked to the Acquisition (Herstellungskosten of its own today). */
const RAISE = source('RAISE', '2027-05-20', '24000.00', { treatment: 'CAPITALIZED', ...performedIn });
/** Painting of 10,000.00, Erhaltungsaufwand, in the same year. */
const PAINT = source('PAINT', '2027-06-10', '10000.00', { treatment: 'DEDUCTIBLE', ...performedIn });
const check = (sources: CheckSource[], options: { today?: string; costs?: BasisCost[]; registry?: RuleRegistry } = {}) =>
  checkAnschaffungsnahe(
    { acquisition, costs: options.costs ?? costs, allocation, sources, statements: [], today: day(options.today ?? '2029-08-01') },
    options.registry ?? TAX_RULES,
  );
/** Every list of the check but `unlinkedCapitalized`. */
const listedIds = (c: ReturnType<typeof check>) =>
  [...c.sources, ...c.excluded, ...c.unclassified, ...c.undetermined, ...c.outsideSearchRange].map((e) => e.sourceId);
const reasonsOf = (c: ReturnType<typeof check>) =>
  (c.flags.find((f) => f.code === 'NOT_FINAL')?.details as { reasons?: readonly string[] } | undefined)?.reasons ?? [];
const unlinkedOf = (c: ReturnType<typeof check>) => c.unlinkedCapitalized.map((e) => e.sourceId);
const raise = (amount: string, overrides: Partial<CheckSource> = {}) =>
  source('RAISE', '2027-05-20', amount, { treatment: 'CAPITALIZED', ...performedIn, ...overrides });

describe('a capitalised source in the window without a link to the Acquisition (#619, B4)', () => {
  it('edge case 1, the issue: listed in unlinkedCapitalized, only in the upper bound, NOT_COMPUTABLE CAPITALIZED_NOT_LINKED, not final', () => {
    const c = check([RAISE, PAINT]);
    expect(c.unlinkedCapitalized.map((e) => [e.sourceId, e.reason, e.inWindow?.lower.amount, e.inWindow?.upper.amount, e.suggestedTreatment])).toEqual([
      ['RAISE', 'CAPITALIZED_NOT_LINKED', '0.00', '24000.00', null],
    ]);
    expect(listedIds(c)).toEqual(['PAINT']);
    expect([c.sum.amount, c.sumUpper.amount]).toEqual(['10000.00', '34000.00']);
    expect([c.status, c.notComputableReason]).toEqual(['NOT_COMPUTABLE', 'CAPITALIZED_NOT_LINKED']);
    expect([c.final, reasonsOf(c)]).toEqual([false, ['CAPITALIZED_NOT_LINKED']]);
  });

  it('edge case 2: a small one keeps the result open although the upper bound stays below the threshold (question 2)', () => {
    const c = check([raise('5000.00'), PAINT]);
    expect([c.status, c.sumUpper.amount, c.final, reasonsOf(c), unlinkedOf(c)]).toEqual([
      'NOT_ABOVE_THRESHOLD',
      '15000.00',
      false,
      ['CAPITALIZED_NOT_LINKED'],
      ['RAISE'],
    ]);
  });

  it('edge case 3: above without it: ABOVE_THRESHOLD, not final; the suggestion on the summed source only', () => {
    const c = check([raise('5000.00'), source('PAINT', '2027-06-10', '30000.00', performedIn)]);
    expect([c.status, c.final, reasonsOf(c)]).toEqual(['ABOVE_THRESHOLD', false, ['CAPITALIZED_NOT_LINKED']]);
    expect(c.sources.map((e) => [e.sourceId, e.suggestedTreatment])).toEqual([['PAINT', 'CAPITALIZED']]);
    expect(c.unlinkedCapitalized.map((e) => [e.sourceId, e.suggestedTreatment, e.flags.map((f) => f.code)])).toEqual([['RAISE', null, []]]);
  });

  it('edge case 4: linked to the Acquisition, the raise is summed: 34,000.00, above the threshold, the reason gone', () => {
    const c = check([raise('24000.00', { anschaffungsnaheAcquisitionId: 'acq-1' }), PAINT]);
    expect([c.status, c.sum.amount, unlinkedOf(c), reasonsOf(c)]).toEqual(['ABOVE_THRESHOLD', '34000.00', [], []]);
  });

  // Changed explicitly by VC-X-138 Part 2 (§58B Amendment of 2026-12-27, edge case 11): the marker is EXCLUDED/EXTENSION
  // now, in no bound as before, but listed in `excluded` with ANSCHAFFUNGSNAHE_EXCLUDED (before: in no list).
  it('edge case 5: classed EXCLUDED/EXTENSION (the former marker), in no bound and listed in excluded; final as before', () => {
    const c = check([raise('24000.00', { anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' }), PAINT]);
    expect([c.status, c.sum.amount, c.sumUpper.amount, c.final, unlinkedOf(c), listedIds(c)]).toEqual([
      'NOT_ABOVE_THRESHOLD',
      '10000.00',
      '10000.00',
      true,
      [],
      ['PAINT', 'RAISE'],
    ]);
    expect(c.excluded.map((e) => [e.sourceId, e.reason, e.exclusionReason])).toEqual([['RAISE', 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
  });

  it('edge case 6: capitalised on another Acquisition, skipped here ("only once")', () => {
    const c = check([raise('24000.00', { anschaffungsnaheAcquisitionId: 'acq-2' }), PAINT]);
    expect([c.status, c.final, unlinkedOf(c), listedIds(c)]).toEqual(['NOT_ABOVE_THRESHOLD', true, [], ['PAINT']]);
  });

  it('edge case 7 and rule 1: placed by its dates; undated in the search range in the upper bound, beyond it listed without a bound, outside not listed', () => {
    const undated = check([raise('24000.00', { performance: null }), PAINT]);
    expect([undated.sumUpper.amount, undated.notComputableReason, undated.unlinkedCapitalized[0]?.flags.map((f) => f.code)]).toEqual([
      '34000.00',
      'CAPITALIZED_NOT_LINKED',
      ['PERFORMANCE_DATE_MISSING'],
    ]);
    const beyond = check([source('RAISE', '2030-06-01', '24000.00', { treatment: 'CAPITALIZED' }), PAINT]);
    expect([beyond.sumUpper.amount, beyond.status, unlinkedOf(beyond), beyond.unlinkedCapitalized[0]?.inWindow, beyond.final]).toEqual([
      '10000.00',
      'NOT_ABOVE_THRESHOLD',
      ['RAISE'],
      null,
      false,
    ]);
    const far = check([source('RAISE', '2040-06-01', '24000.00', { treatment: 'CAPITALIZED' }), PAINT]);
    expect([unlinkedOf(far), far.final]).toEqual([[], true]);
    const out = { performance: { from: day('2031-01-01'), until: day('2031-01-31'), progress: [], progressEstimated: null } };
    const performedOut = check([source('RAISE', '2031-02-01', '24000.00', { treatment: 'CAPITALIZED', ...out }), PAINT]);
    expect([unlinkedOf(performedOut), listedIds(performedOut), performedOut.final]).toEqual([[], ['PAINT'], true]);
    const outButNear = check([source('RAISE', '2029-04-01', '24000.00', { treatment: 'CAPITALIZED', ...out }), PAINT]);
    expect([unlinkedOf(outButNear), outButNear.excluded.map((e) => [e.sourceId, e.reason]), outButNear.final]).toEqual([
      [],
      [['RAISE', 'PERFORMED_OUTSIDE_WINDOW']],
      true,
    ]);
  });

  it('edge case 8 and question 1: another category with CAPITALIZED (OTHER_EXPENSE) and an annually recurring one are not read here', () => {
    expect(unlinkedOf(check([raise('24000.00', { taxCategory: 'OTHER_EXPENSE' }), PAINT]))).toEqual([]);
    const recurring = check([raise('24000.00', { annuallyRecurring: true }), PAINT]);
    expect([unlinkedOf(recurring), recurring.excluded.map((e) => e.sourceId)]).toEqual([[], ['RAISE']]);
  });

  it('edge case 9: the window still open, both reasons side by side', () => {
    expect(reasonsOf(check([RAISE, PAINT], { today: '2028-01-01' }))).toEqual(['WINDOW_OPEN', 'CAPITALIZED_NOT_LINKED']);
  });

  it('edge case 10: a refund of such a source, signed and placed as the refund of a summed source (lower bound only)', () => {
    const refund = raise('4000.00', { sourceId: 'REFUND', direction: 'INFLOW' });
    const c = check([RAISE, refund, PAINT]);
    expect([c.sum.amount, c.sumUpper.amount, c.unlinkedCapitalized.map((e) => [e.sourceId, e.amountUsed.amount])]).toEqual([
      '6000.00',
      '34000.00',
      [
        ['RAISE', '24000.00'],
        ['REFUND', '-4000.00'],
      ],
    ]);
  });

  it('rule 3: the existing reason keeps its place when an undated summed source or an unclassified cost holds the gap open too', () => {
    const undated = source('UNDATED', '2027-07-01', '25000.00');
    const dates = check([RAISE, PAINT, undated]);
    expect([dates.notComputableReason, reasonsOf(dates)]).toEqual([
      'PERFORMANCE_IN_WINDOW_UNKNOWN',
      ['PERFORMANCE_IN_WINDOW_UNKNOWN', 'CAPITALIZED_NOT_LINKED'],
    ]);
    const unclassifiedCost: BasisCost = { id: 'cost-2', category: 'NOTARY', amount: eur('6000.00'), classification: null };
    const cost = check([RAISE, source('PAINT', '2027-06-10', '30000.00', performedIn)], { costs: [...costs, unclassifiedCost] });
    expect([cost.notComputableReason, reasonsOf(cost)]).toEqual([
      'ACQUISITION_COST_UNCLASSIFIED',
      ['ACQUISITION_COSTS_UNCLASSIFIED', 'CAPITALIZED_NOT_LINKED'],
    ]);
  });

  it('rule 6: without the rule parameter the source is skipped as before (the check of a rule without unlinkedCapitalized)', () => {
    const { unlinkedCapitalized: _withdrawn, ...parameters } = DE_ANSCHAFFUNGSNAHE_V1.parameters;
    const others = TAXATION_RULE_VERSIONS.filter((v) => v !== DE_ANSCHAFFUNGSNAHE_V1);
    const registry = new RuleRegistry([...others, { ...DE_ANSCHAFFUNGSNAHE_V1, parameters }]);
    const c = check([RAISE, PAINT], { registry });
    expect([c.status, c.sum.amount, c.final, unlinkedOf(c), listedIds(c).includes('RAISE')]).toEqual(['NOT_ABOVE_THRESHOLD', '10000.00', true, [], false]);
  });
});
