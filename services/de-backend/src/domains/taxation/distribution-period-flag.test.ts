import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { continuousOwners } from '../ownership/index.js';
import { yearOf } from './cash-timing.js';
import type { TaxListItem, TaxMeaning } from './classification.js';
import { distribute } from './distribution-82b.js';
import { DISTRIBUTION_82B_PERIOD_DIFFERS, byKey, distributionPeriodFlags, type SourceKey } from './distribution-period-flag.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { buildTaxYearView, flagIsOpen, type TaxYearRead, type ViewOwnership } from './tax-year-view.js';
import type { WegTaxMeaning } from './weg-sources.js';

/**
 * VC-X-113 (api-design.md §58B "Amendment: one § 82b period per object and payment year"; Entscheidung des
 * Projektinhabers, 2026-12-18, S-E4, and 2026-12-21): the informative year flag `DISTRIBUTION_82B_PERIOD_DIFFERS` over
 * every counting § 82b source of the object (splits, WEG reserve withdrawals and Sonderumlage uses), by the first year
 * (`meaning.taxYear`, the 10-day rule included), its details with the full source keys in the stated order.
 * Synthetic figures and ids only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const PR = '0000aaaa-0000-4000-8000-000000000001';
const OTHER_PR = '0000aaaa-0000-4000-8000-000000000002';
const D82B = { ruleCode: 'DE_82B_DISTRIBUTION', version: 1 };
const DEFAULTS = { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 };
const A = 'aaaaaaaa-0000-4000-8000-000000000000';
const OWNERS: readonly ViewOwnership[] = [
  { id: 'cccccccc-0000-4000-8000-000000000001', partyId: A, share: { numerator: 1, denominator: 1 }, validFrom: day('2020-01-01'), validUntil: null },
];
const sid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const distributionOf = (amount: Money, firstYear: number, years: number, date: BusinessDate) =>
  distribute({ amount, firstYear, years, rule: D82B, ownerships: continuousOwners(OWNERS, date) }).distribution;

/** A § 82b split of P booked on `booked`, its first year `taxYear` (the 10-day rule's year where given). */
function split(sourceId: string, years: number, o: { booked?: string; taxYear?: number; pr?: string; counts?: boolean } = {}): TaxListItem {
  const bookingDate = day(o.booked ?? '2027-03-10');
  const taxYear = o.taxYear ?? yearOf(bookingDate);
  const amount = eur('1200.00');
  const meaning: TaxMeaning = {
    splitId: sourceId,
    sourceId,
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: sid(9000),
    position: 1,
    bookingDate,
    direction: 'OUTFLOW',
    amount,
    financialCategoryCode: 'MAINTENANCE',
    categoryType: 'OPERATING_EXPENSE',
    propertyReferenceId: o.pr ?? PR,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: o.counts ?? true,
    taxCategory: 'MAINTENANCE',
    treatment: 'DISTRIBUTED_82B',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: DEFAULTS,
    classificationId: sid(8000),
    taxYear,
    attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: yearOf(bookingDate), proposedYear: taxYear, overridden: false },
    refund: null,
    netAmount: null,
    performance: null,
    treatmentRule: D82B,
    distribution: distributionOf(amount, taxYear, years, bookingDate),
    suggestion: null,
    flags: [],
  };
  return { ...meaning, yearAmount: amount };
}

/** A § 82b WEG source of P (a reserve withdrawal or a Sonderumlage use) dated in `year`. */
function weg(sourceType: 'WEG_RESERVE_WITHDRAWAL' | 'WEG_ASSESSMENT_USE', sourceId: string, sourcePosition: number, years: number, year = 2027): TaxListItem {
  const date = day(`${year}-05-15`);
  const amount = eur('800.00');
  const meaning: WegTaxMeaning = {
    sourceType,
    sourceId,
    sourcePosition,
    membershipId: sid(7000),
    propertyReferenceId: PR,
    date,
    dateSource: sourceType === 'WEG_RESERVE_WITHDRAWAL' ? 'WITHDRAWAL' : 'USE',
    description: 'Dachsanierung (synthetisch)',
    amount,
    netAmount: null,
    performance: null,
    counts: true,
    notCountedReason: null,
    taxYear: year,
    attribution: { rule: null, proposedYear: year, overridden: false },
    taxCategory: 'WEG_SPENDING',
    treatment: 'DISTRIBUTED_82B',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: DEFAULTS,
    treatmentRule: D82B,
    classificationId: sid(8001),
    distribution: distributionOf(amount, year, years, date),
    suggestion: null,
    flags: [],
  };
  return { ...meaning, yearAmount: amount };
}

const listed = (...items: TaxListItem[]) => items.map((item) => ({ item, listed: true }));
const flagsOf = (items: readonly TaxListItem[], year: number) => distributionPeriodFlags(listed(...items), year, PR);
const codes = (flags: readonly { readonly code: string }[]) => flags.map((f) => f.code);
const readOf = (items: readonly TaxListItem[]): TaxYearRead => ({
  propertyReferenceId: PR,
  ownerPartyFound: null,
  sources: listed(...items),
  unattributedDeposits: [],
  ownerships: OWNERS,
  checks: [],
  attribution: { references: [], candidates: [] },
  allocatedLoanInterest: [],
  loanAllocationSets: new Map(),
  depreciation: PHASE_7_DEPRECIATION,
});

describe('DISTRIBUTION_82B_PERIOD_DIFFERS (§58B amendment, VC-X-113)', () => {
  const [s1, s2, s3] = [sid(1), sid(2), sid(3)];

  it('two elections of one first year with periods 3 and 5: the flag in every year from F to F + 4, both periods named; none before or after', () => {
    const items = [split(s2, 5), split(s1, 3)];
    for (const year of [2027, 2028, 2029, 2030, 2031]) {
      expect(flagsOf(items, year), String(year)).toEqual([
        {
          code: DISTRIBUTION_82B_PERIOD_DIFFERS,
          details: {
            firstYear: 2027,
            periods: [
              { distributionYears: 3, sources: [{ sourceType: 'TRANSACTION_SPLIT', sourceId: s1, sourcePosition: null }] },
              { distributionYears: 5, sources: [{ sourceType: 'TRANSACTION_SPLIT', sourceId: s2, sourcePosition: null }] },
            ],
          },
        },
      ]);
    }
    expect([flagsOf(items, 2026), flagsOf(items, 2032)]).toEqual([[], []]);
  });

  it('nothing for the same period twice, for one source per first year, for a source that does not count, or for another PropertyReference', () => {
    expect(flagsOf([split(s1, 3), split(s2, 3)], 2027)).toEqual([]);
    expect(flagsOf([split(s1, 3), split(s2, 5, { booked: '2028-02-01' })], 2028)).toEqual([]);
    expect(flagsOf([split(s1, 3), split(s2, 5, { counts: false })], 2027)).toEqual([]);
    expect(flagsOf([split(s1, 3), split(s2, 5, { pr: OTHER_PR })], 2027)).toEqual([]);
  });

  it('the payment year is the first year: a payment of late December moved by the 10-day rule meets the next year’s election', () => {
    const moved = split(s1, 2, { booked: '2027-12-28', taxYear: 2028 });
    const next = split(s2, 4, { booked: '2028-02-01' });
    expect(flagsOf([moved, next], 2028).map((f) => (f.details as { firstYear: number }).firstYear)).toEqual([2028]);
    // The same payment left in its booking year is another first year: nothing to compare.
    expect(flagsOf([split(s1, 2, { booked: '2027-12-28' }), next], 2028)).toEqual([]);
  });

  it('every source type counts: two WEG sources, and a WEG source against a split, with their full keys in the stated order', () => {
    const withdrawal = weg('WEG_RESERVE_WITHDRAWAL', s3, 2, 2);
    const use = weg('WEG_ASSESSMENT_USE', s3, 1, 4);
    expect(flagsOf([withdrawal, use], 2027)[0]?.details).toEqual({
      firstYear: 2027,
      periods: [
        { distributionYears: 2, sources: [{ sourceType: 'WEG_RESERVE_WITHDRAWAL', sourceId: s3, sourcePosition: 2 }] },
        { distributionYears: 4, sources: [{ sourceType: 'WEG_ASSESSMENT_USE', sourceId: s3, sourcePosition: 1 }] },
      ],
    });
    // A WEG source against a split, and two sources of one period sorted by type, then id, then position (null first).
    const both = flagsOf([weg('WEG_ASSESSMENT_USE', s1, 3, 5), split(s2, 3), weg('WEG_ASSESSMENT_USE', s1, 1, 5), split(s1, 3)], 2027);
    expect(both[0]?.details).toEqual({
      firstYear: 2027,
      periods: [
        {
          distributionYears: 3,
          sources: [
            { sourceType: 'TRANSACTION_SPLIT', sourceId: s1, sourcePosition: null },
            { sourceType: 'TRANSACTION_SPLIT', sourceId: s2, sourcePosition: null },
          ],
        },
        {
          distributionYears: 5,
          sources: [
            { sourceType: 'WEG_ASSESSMENT_USE', sourceId: s1, sourcePosition: 1 },
            { sourceType: 'WEG_ASSESSMENT_USE', sourceId: s1, sourcePosition: 3 },
          ],
        },
      ],
    });
  });

  it('two first years in one view: two entries of the code, by first year; an earlier year’s source not listed still counts', () => {
    const earlier = [split(s1, 5, { booked: '2026-04-01' }), split(s2, 4, { booked: '2026-05-01' })];
    const now = [split(sid(4), 2), split(sid(5), 3)];
    const sources = [...earlier.map((item) => ({ item, listed: false })), ...listed(...now)];
    expect(distributionPeriodFlags(sources, 2027, PR).map((f) => (f.details as { firstYear: number }).firstYear)).toEqual([2026, 2027]);
  });

  it('in the view: a year flag, informative (review.info, never open); the year’s review and `final` are as without it', () => {
    const viewOf = (items: readonly TaxListItem[]) => {
      const outcome = buildTaxYearView(readOf(items), { year: 2028, ownerPartyId: null, today: day('2029-10-30'), registry: TAX_RULES, fingerprinter });
      if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
      return outcome.view;
    };
    const [differs, same] = [viewOf([split(s1, 3), split(s2, 5)]), viewOf([split(s1, 3), split(s2, 3)])];
    expect(codes(differs.flags)).toContain(DISTRIBUTION_82B_PERIOD_DIFFERS);
    expect(codes(same.flags)).not.toContain(DISTRIBUTION_82B_PERIOD_DIFFERS);
    expect(differs.review.info.find((i) => i.code === DISTRIBUTION_82B_PERIOD_DIFFERS)).toEqual({ code: DISTRIBUTION_82B_PERIOD_DIFFERS, count: 1 });
    expect([differs.review.open, differs.review.final]).toEqual([same.review.open, same.review.final]);
    expect(flagIsOpen(DISTRIBUTION_82B_PERIOD_DIFFERS, { treatment: null, origin: 'DEFAULT', reviewState: 'SUGGESTED' })).toBe(false);
  });
});

describe('the order of the source keys (§58B rule 1: type, then id, then position, `null` first)', () => {
  // Review on #548, nit 1: through the flag a `null` and a number never meet on one type and id (the type fixes the
  // position), so the `null`-first branch is checked on the comparator itself.
  it('on one type and id, a `null` position sorts before every number, 0 and 1 included', () => {
    const key = (sourcePosition: number | null): SourceKey => ({ sourceType: 'WEG_ASSESSMENT_USE', sourceId: sid(1), sourcePosition });
    expect([key(2), key(null), key(1), key(0)].sort(byKey).map((k) => k.sourcePosition)).toEqual([null, 0, 1, 2]);
    expect(byKey(key(null), key(1))).toBeLessThan(0);
    expect(byKey(key(1), key(null))).toBeGreaterThan(0);
    expect(byKey(key(null), key(null))).toBe(0);
  });

  it('type before id before position', () => {
    const k = (sourceType: string, n: number, sourcePosition: number | null): SourceKey => ({ sourceType, sourceId: sid(n), sourcePosition });
    const sorted = [k('WEG_ASSESSMENT_USE', 1, null), k('TRANSACTION_SPLIT', 2, 5), k('TRANSACTION_SPLIT', 1, 9), k('TRANSACTION_SPLIT', 1, null)].sort(byKey);
    expect(sorted).toEqual([k('TRANSACTION_SPLIT', 1, null), k('TRANSACTION_SPLIT', 1, 9), k('TRANSACTION_SPLIT', 2, 5), k('WEG_ASSESSMENT_USE', 1, null)]);
  });
});
