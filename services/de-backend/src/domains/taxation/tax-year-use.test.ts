import { describe, expect, it } from 'vitest';
import { centsOf, divideHalfUp, Money, moneyOfCents, RuleRegistry, type BusinessDate, type RuleVersion } from '../../shared/index.js';
import { refundOf, yearOf } from './cash-timing.js';
import type { TaxListItem, TaxMeaning } from './classification.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { DE_REDUCED_RENT_V1, type ReducedRentParameters } from './rules/de-reduced-rent.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { asset, component, depreciationOf, part, UNCHANGED } from './tax-year-depreciation.test-support.js';
import { deductibleShareOfYear, reducedRentRuleOf, uncoveredDays, useFlags, useOfYear } from './tax-year-use.js';
import { buildTaxYearView, type TaxYearRead, type TaxYearView, type ViewOwnership } from './tax-year-view.js';
import type { UsePeriod, UseStatement } from './use-statement.js';
import { usePeriod, useStatementOf } from './use-statement.test-support.js';
import type { TaxCategory } from './vocabulary.js';

/**
 * §58ZA (VC-X-134 code PR 1): rule 3's uncovered days, rule 5's share of the year, rule 8's flags and their levels,
 * rule 10's block `use` at both levels, and `released: false` (rule 9): no figure of the view moves, only `use`, the
 * flags, `review` and `final`. Synthetic figures and ids only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const today = day('2028-03-01');
const PR = '0000e5e5-0000-4000-8000-0000000000aa';
const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string];

const own = (party: string, share: [number, number], from: string, until: string | null = null): ViewOwnership => ({
  id: `own-${party}-${from}`,
  partyId: party,
  share: { numerator: share[0], denominator: share[1] },
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
});

const reduced = (from: string, until: string, agreed: string, local: string, forecast: UsePeriod['forecast'] = null): UsePeriod => ({
  ...usePeriod(from, until, 'REDUCED_RENT'),
  agreedRent: eur(agreed),
  agreedRentEvidence: ['Mietvertrag (synthetisch)'],
  localRent: eur(local),
  localRentBasis: 'MIETSPIEGEL',
  localRentEvidence: ['Mietspiegel (synthetisch)'],
  forecast,
  forecastEvidence: forecast === null ? null : ['Prognose (synthetisch)'],
});

let seq = 0;
function item(amount: string, taxCategory: TaxCategory, treatment: TaxMeaning['treatment'], bookingDate = '2027-03-10'): TaxListItem {
  const date = day(bookingDate);
  const sourceId = `0000e5e5-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
  const direction = treatment === 'INCOME' ? 'INFLOW' : 'OUTFLOW';
  const meaning: TaxMeaning = {
    splitId: sourceId,
    sourceId,
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: sourceId,
    position: 1,
    bookingDate: date,
    direction,
    amount: eur(amount),
    financialCategoryCode: 'X',
    categoryType: 'OPERATING_EXPENSE',
    propertyReferenceId: PR,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: true,
    taxCategory,
    treatment,
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
    classificationId: sourceId,
    taxYear: yearOf(date),
    attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: yearOf(date), proposedYear: yearOf(date), overridden: false },
    refund: refundOf(direction, taxCategory, yearOf(date), null, null).refund,
    netAmount: null,
    performance: null,
    treatmentRule: null,
    distribution: null,
    suggestion: null,
    flags: [],
  };
  return { ...meaning, yearAmount: meaning.amount };
}

const OWNERS = [own(A, [1, 2], '2026-01-01'), own(B, [1, 2], '2026-01-01')];
const SOURCES = [item('9000.00', 'RENT', 'INCOME'), item('2400.00', 'MAINTENANCE', 'DEDUCTIBLE')].map((i) => ({ item: i, listed: true }));
/** A clean 2027: rent, a repair, the building's AfA recorded and unchanged; no flag of its own, so `final` is the use's. */
const readOf = (useStatement: UseStatement | null, ownerships: readonly ViewOwnership[] = OWNERS): TaxYearRead => ({
  propertyReferenceId: PR,
  ownerPartyFound: null,
  sources: SOURCES,
  unattributedDeposits: [],
  ownerships,
  checks: [],
  attribution: { references: [], candidates: [] },
  allocatedLoanInterest: [],
  loanAllocationSets: new Map(),
  depreciation: depreciationOf(2027, [asset('asset-b', [component('ACQUISITION:acq-q', [part(A, '2000.00'), part(B, '2000.00')])], { recording: UNCHANGED })]),
  useStatement,
});

function viewOf(read: TaxYearRead, ownerPartyId: string | null = null, year = 2027, registry = TAX_RULES): TaxYearView {
  const outcome = buildTaxYearView(read, { year, ownerPartyId, today, registry, fingerprinter });
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
}
const codes = (v: TaxYearView) => v.flags.map((f) => f.code);
/** Every figure of the view: the places, the owners, notOwned; everything but `use`, `flags` and `review`. */
const figures = (v: TaxYearView) => {
  const { use: _use, flags: _flags, review: _review, ...rest } = v;
  return JSON.parse(JSON.stringify(rest)) as unknown;
};

describe('rule 3: the uncovered days are owned days without a period (statement item 3; question 2)', () => {
  it('no statement: every owned day; a gap; a purchase and a sale in the year need periods only on owned days', () => {
    expect(uncoveredDays(2027, OWNERS, [])).toEqual([{ from: '2027-01-01', until: '2027-12-31', days: 365 }]);
    expect(uncoveredDays(2027, OWNERS, [usePeriod('2027-01-01', '2027-03-31'), usePeriod('2027-07-01', '2027-12-31')])).toEqual([
      { from: '2027-04-01', until: '2027-06-30', days: 91 },
    ]);
    // Bought on 2027-07-01: FULL_RENT from then on covers every owned day.
    expect(uncoveredDays(2027, [own(A, [1, 1], '2027-07-01')], [usePeriod('2027-07-01', '2027-12-31')])).toEqual([]);
    // Sold on 2027-05-31 (the Ownership ends): the days after need no period; the days before do.
    expect(uncoveredDays(2027, [own(A, [1, 1], '2020-01-01', '2027-05-31')], [usePeriod('2027-01-01', '2027-03-31')])).toEqual([
      { from: '2027-04-01', until: '2027-05-31', days: 61 },
    ]);
    // Two owners in sequence: their days together; a day neither owns needs nothing.
    expect(uncoveredDays(2027, [own(A, [1, 1], '2020-01-01', '2027-02-28'), own(B, [1, 1], '2027-03-02')], [])).toEqual([
      { from: '2027-01-01', until: '2027-02-28', days: 59 },
      { from: '2027-03-02', until: '2027-12-31', days: 305 },
    ]);
  });
});

describe('rule 5: the share of the year (computed in code PR 1, applied in code PR 3)', () => {
  const share = (statement: UseStatement | null, ownerships: readonly ViewOwnership[] = OWNERS, year = 2027) =>
    deductibleShareOfYear(useOfYear(statement, ownerships, year, TAX_RULES), year);

  it('a purchase in the year with FULL_RENT from the purchase on is fully deductible; uncovered and unowned days keep share 1', () => {
    expect(share(useStatementOf(2027, [usePeriod('2027-07-01', '2027-12-31')]), [own(A, [1, 1], '2027-07-01')])).toEqual({ numerator: 1n, denominator: 1n });
    expect(share(null)).toEqual({ numerator: 1n, denominator: 1n });
    // 90 days own use, the rest uncovered: 1 − 90/365.
    expect(share(useStatementOf(2027, [usePeriod('2027-01-01', '2027-03-31', 'OWN_USE_OR_FREE')]))).toEqual({ numerator: 55n, denominator: 73n });
  });

  it('§18 (a): 181 days own use, 184 days reduced at 7/12 → 12,800.00 × 184/365 × 7/12 = 3,764.02 (half up, as rule 5 states it)', () => {
    const statement = useStatementOf(2027, [
      usePeriod('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'),
      reduced('2027-07-01', '2027-12-31', '700.00', '1200.00'),
    ]);
    const use = useOfYear(statement, OWNERS, 2027, TAX_RULES);
    expect(use.periods.map((p) => [p.days, p.share])).toEqual([
      [181, { numerator: '0', denominator: '1' }],
      [184, { numerator: '7', denominator: '12' }],
    ]);
    const factor = deductibleShareOfYear(use, 2027);
    expect(factor).toEqual({ numerator: 322n, denominator: 1095n });
    expect(moneyOfCents(divideHalfUp(centsOf(eur('12800.00')) * factor.numerator, factor.denominator)).amount).toBe('3764.02');
  });
});

describe('rule 10: the block use, the same at both levels', () => {
  it('the example: 5/12 PARTIAL, not applied, the rule version named; at the owner level the same block', () => {
    const statement = useStatementOf(2027, [reduced('2027-01-01', '2027-12-31', '500.00', '1200.00')]);
    const v = viewOf(readOf(statement));
    expect(v.use).toEqual({
      statementId: statement.id,
      periods: [
        {
          from: '2027-01-01',
          until: '2027-12-31',
          days: 365,
          use: 'REDUCED_RENT',
          agreedRent: eur('500.00'),
          localRent: eur('1200.00'),
          localRentBasis: 'MIETSPIEGEL',
          ratio: { numerator: '5', denominator: '12' },
          ratioPercent: '41.67',
          forecast: null,
          band: 'BELOW_HALF',
          tier: 'PARTIAL',
          share: { numerator: '5', denominator: '12' },
          applied: false,
        },
      ],
      uncovered: [],
      ruleVersion: 'DE_REDUCED_RENT@1',
    });
    expect(viewOf(readOf(statement), A).use).toEqual(v.use);
  });

  it('no statement: statementId null, every owned day uncovered; a year before 2021 has no rule version', () => {
    expect(viewOf(readOf(null)).use).toEqual({
      statementId: null,
      periods: [],
      uncovered: [{ from: '2027-01-01', until: '2027-12-31', days: 365 }],
      ruleVersion: 'DE_REDUCED_RENT@1',
    });
    const use2020 = useOfYear(useStatementOf(2020, [reduced('2020-01-01', '2020-12-31', '500.00', '1200.00')]), OWNERS, 2020, TAX_RULES);
    expect([use2020.ruleVersion, use2020.periods[0]?.band, use2020.periods[0]?.tier, use2020.periods[0]?.share]).toEqual([
      null,
      null,
      null,
      { numerator: '5', denominator: '12' },
    ]);
  });

  it('rule 9 guard: a released version reaching code PR 1 is refused loudly, never shown as applied', () => {
    const released = { ...DE_REDUCED_RENT_V1, parameters: { ...DE_REDUCED_RENT_V1.parameters, released: true } } as RuleVersion<ReducedRentParameters>;
    const registry = new RuleRegistry([...TAXATION_RULE_VERSIONS.filter((r) => r.ruleCode !== 'DE_REDUCED_RENT'), released]);
    expect(() => reducedRentRuleOf(registry, 2027)).toThrow(/released, but the reduction is not built/);
    expect(reducedRentRuleOf(TAX_RULES, 2027)).toBe(DE_REDUCED_RENT_V1);
  });
});

describe('rule 8: the flags, their levels and final', () => {
  it('USE_STATUS_MISSING open with no statement, with a gap; gone with FULL_RENT over all owned days, which is final', () => {
    const none = viewOf(readOf(null));
    expect(codes(none)).toEqual(['USE_STATUS_MISSING']);
    expect(none.flags[0]?.details).toEqual({ uncovered: [{ from: '2027-01-01', until: '2027-12-31' }] });
    expect(none.review).toMatchObject({ final: false, open: [{ code: 'USE_STATUS_MISSING', count: 1 }] });
    const gap = viewOf(readOf(useStatementOf(2027, [usePeriod('2027-01-01', '2027-03-31'), usePeriod('2027-07-01', '2027-12-31')])));
    expect([codes(gap), gap.flags[0]?.details, gap.review.final]).toEqual([
      ['USE_STATUS_MISSING'],
      { uncovered: [{ from: '2027-04-01', until: '2027-06-30' }] },
      false,
    ]);
    // Counter-check: the same year with every owned day stated is final, at both levels.
    const full = useStatementOf(2027, [usePeriod('2027-01-01', '2027-03-31'), usePeriod('2027-04-01', '2027-12-31')]);
    expect([codes(viewOf(readOf(full))), viewOf(readOf(full)).review.final, viewOf(readOf(full), B).review.final]).toEqual([[], true, true]);
    // A sale in the year: the days after it need no period.
    const sold = [own(A, [1, 1], '2020-01-01', '2027-05-31')];
    expect(viewOf(readOf(useStatementOf(2027, [usePeriod('2027-01-01', '2027-05-31')]), sold)).review.final).toBe(true);
  });

  it('USE_REDUCTION_NOT_APPLIED open for PARTIAL and OWN_USE_OR_FREE while not released; USE_REDUCED_RENT informative; FULL tier final', () => {
    const partial = viewOf(readOf(useStatementOf(2027, [reduced('2027-01-01', '2027-12-31', '700.00', '1200.00')])));
    expect(codes(partial)).toEqual(['USE_REDUCTION_NOT_APPLIED', 'USE_REDUCED_RENT']);
    expect(partial.flags.map((f) => f.details)).toEqual([
      { periods: [{ from: '2027-01-01', until: '2027-12-31', use: 'REDUCED_RENT', tier: 'PARTIAL', ratio: { numerator: '7', denominator: '12' } }] },
      { periods: [{ from: '2027-01-01', until: '2027-12-31', ratio: { numerator: '7', denominator: '12' }, tier: 'PARTIAL', forecast: null }] },
    ]);
    expect(partial.review).toMatchObject({
      final: false,
      open: [{ code: 'USE_REDUCTION_NOT_APPLIED', count: 1 }],
      info: [{ code: 'USE_REDUCED_RENT', count: 1 }],
    });
    // Mutation 3: the middle tier with a POSITIVE forecast is FULL; only the informative flag; final.
    const positive = viewOf(readOf(useStatementOf(2027, [reduced('2027-01-01', '2027-12-31', '700.00', '1200.00', 'POSITIVE')])));
    expect([codes(positive), positive.review.final]).toEqual([['USE_REDUCED_RENT'], true]);
    const ownUse = viewOf(readOf(useStatementOf(2027, [usePeriod('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'), usePeriod('2027-07-01', '2027-12-31')])));
    // USE_OWN_OR_FREE's hint (AfA and interest not deducted) is true only once applied: not raised before the release.
    expect([codes(ownUse), ownUse.review.final]).toEqual([['USE_REDUCTION_NOT_APPLIED'], false]);
    expect(viewOf(readOf(useStatementOf(2027, [reduced('2027-01-01', '2027-12-31', '700.00', '1200.00')])), A).review.final).toBe(false);
  });

  it('USE_VACANT informative, share 1, final; a year before 2021 with a share below 1 is open for good', () => {
    const vacant = viewOf(readOf(useStatementOf(2027, [usePeriod('2027-01-01', '2027-02-28', 'VACANT'), usePeriod('2027-03-01', '2027-12-31')])));
    expect([codes(vacant), vacant.flags[0]?.details, vacant.review]).toEqual([
      ['USE_VACANT'],
      { periods: [{ from: '2027-01-01', until: '2027-02-28' }] },
      expect.objectContaining({ final: true, info: [{ code: 'USE_VACANT', count: 1 }] }),
    ]);
    const use2020 = useOfYear(useStatementOf(2020, [reduced('2020-01-01', '2020-12-31', '1000.00', '1200.00')]), OWNERS, 2020, TAX_RULES);
    expect(useFlags(use2020).map((f) => f.code)).toEqual(['USE_REDUCTION_NOT_APPLIED', 'USE_REDUCED_RENT']);
    const above = useOfYear(useStatementOf(2020, [reduced('2020-01-01', '2020-12-31', '1300.00', '1200.00')]), OWNERS, 2020, TAX_RULES);
    expect(useFlags(above).map((f) => f.code)).toEqual(['USE_REDUCED_RENT']);
  });
});

describe('rule 9: released false, no figure of the view moves (ACC7; mutations 5 and 6)', () => {
  it('every statement leaves every figure as without one, at both levels; income is never reduced', () => {
    const statements = [
      useStatementOf(2027, [reduced('2027-01-01', '2027-12-31', '500.00', '1200.00')]),
      useStatementOf(2027, [usePeriod('2027-01-01', '2027-12-31', 'OWN_USE_OR_FREE')]),
      useStatementOf(2027, [usePeriod('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'), reduced('2027-07-01', '2027-12-31', '700.00', '1200.00')]),
      useStatementOf(2027, [usePeriod('2027-01-01', '2027-12-31', 'VACANT')]),
    ];
    for (const level of [null, A, B]) {
      const before = figures(viewOf(readOf(null), level));
      for (const s of statements) expect(figures(viewOf(readOf(s), level))).toEqual(before);
    }
    const v = viewOf(readOf(statements[1] ?? null));
    expect([v.einnahmen.total.amount, v.werbungskosten.total.amount]).toEqual(['9000.00', '6400.00']);
  });
});
