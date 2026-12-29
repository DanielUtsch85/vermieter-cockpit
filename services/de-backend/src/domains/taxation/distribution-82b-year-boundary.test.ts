import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { continuousOwners } from '../ownership/index.js';
import { yearOf } from './cash-timing.js';
import type { TaxListItem, TaxMeaning } from './classification.js';
import { distribute } from './distribution-82b.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { buildTaxYearView, type TaxYearRead, type ViewOwnership } from './tax-year-view.js';

/**
 * VC-X-161 (api/taxation.md §58B, "Amendment: the year of the end, as for the per-owner fold"; Entscheidung des
 * Projektinhabers, 2026-12-29, zu #699): §58B's property-level fold takes the year of the day after the latest
 * `validUntil`, as the per-owner fold does (§58C, VC-X-157). The test sits at the year boundary 31.12./01.01.
 */

const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const today = day('2030-06-30');
const PR = '0000aaaa-0000-4000-8000-000000000161';
const D82B = { ruleCode: 'DE_82B_DISTRIBUTION', version: 1 };
const SOURCE = '0000bbbb-0000-4000-8000-000000000161';
const [A, B, C] = ['a', 'b', 'c'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string, string];

const own = (ownershipId: string, party: string, share: [number, number], from: string, until: string | null = null): ViewOwnership => ({
  id: ownershipId,
  partyId: party,
  share: { numerator: share[0], denominator: share[1] },
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
});

/** 9,000.00 over three years from 2027, every owner on 1/n from 2026; `null` for an owner who does not end. */
const fold82b = (ends: readonly (string | null)[]) =>
  distribute({
    amount: eur('9000.00'),
    firstYear: 2027,
    years: 3,
    rule: D82B,
    ownerships: ends.map((until, i) => own(`o-${i}`, `p-${i}`, [1, ends.length], '2026-01-01', until)),
  });

function repair(owners: readonly ViewOwnership[]): TaxListItem {
  const bookingDate = day('2027-09-15');
  const amount = eur('9000.00');
  const { distribution, flags } = distribute({ amount, firstYear: 2027, years: 3, rule: D82B, ownerships: continuousOwners(owners, bookingDate) });
  const meaning: TaxMeaning = {
    splitId: SOURCE,
    sourceId: SOURCE,
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: '0000eeee-0000-4000-8000-000000000161',
    position: 1,
    bookingDate,
    direction: 'OUTFLOW',
    amount,
    financialCategoryCode: 'X',
    categoryType: 'OPERATING_EXPENSE',
    propertyReferenceId: PR,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: true,
    taxCategory: 'MAINTENANCE',
    treatment: 'DISTRIBUTED_82B',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
    classificationId: '0000ffff-0000-4000-8000-000000000161',
    taxYear: 2027,
    attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: yearOf(bookingDate), proposedYear: 2027, overridden: false },
    refund: null,
    netAmount: null,
    performance: null,
    treatmentRule: D82B,
    distribution,
    suggestion: null,
    flags: [...flags],
  };
  return { ...meaning, yearAmount: amount };
}

const readOf = (item: TaxListItem, owners: readonly ViewOwnership[], year: number): TaxYearRead => ({
  propertyReferenceId: PR,
  ownerPartyFound: null,
  sources: [{ item, listed: ((item as TaxMeaning).distribution?.parts ?? []).some((p) => p.year === year) }],
  unattributedDeposits: [],
  ownerships: owners,
  checks: [],
  attribution: { references: [], candidates: [] },
  allocatedLoanInterest: [],
  loanAllocationSets: new Map(),
  depreciation: PHASE_7_DEPRECIATION,
  shareReductions: [],
});

/** The property's MAINTENANCE item of each year: its line amount and its DISTRIBUTION_* flags; `null` without one. */
const yearsOf = (owners: readonly ViewOwnership[]) => {
  const item = repair(owners);
  return [2027, 2028, 2029].map((year) => {
    const outcome = buildTaxYearView(readOf(item, owners, year), { year, ownerPartyId: null, today, registry: TAX_RULES, fingerprinter });
    if (outcome.kind !== 'VIEW') return outcome.kind;
    const found = outcome.view.werbungskosten.lines.find((l) => l.taxCategory === 'MAINTENANCE')?.items[0];
    return found === undefined ? null : { amount: found.lineAmount?.amount, flags: found.flags.map((f) => f.code).filter((c) => c.startsWith('DISTRIBUTION')) };
  });
};

describe('§58B fold at the year boundary (VC-X-161: one year rule, year(validUntil + 1 day))', () => {
  it('every owner ends on 31.12.2027 (transfer 01.01.2028): §58B folds into 2028, not 2027', () => {
    const { distribution, flags } = fold82b(['2027-12-31', '2027-12-31']);
    expect(distribution.endYear).toBe(2028);
    expect(distribution.parts.map((p) => [p.year, p.amount.amount])).toEqual([
      [2027, '3000.00'],
      [2028, '6000.00'],
    ]);
    expect(flags).toEqual([{ code: 'DISTRIBUTION_ENDED', details: { endYear: 2028, ownershipIds: ['o-0', 'o-1'], foldedYears: [2029] } }]);
  });

  it('counter-checks: 30.12.2027 folds into 2027; 31.12.2028 (the last year follows) folds nothing; one owner ending 31.12.2027 beside a continuing one is a partial end, 31.12.2028 is not', () => {
    const before = fold82b(['2027-12-30', '2027-12-30']);
    expect(before.distribution.endYear).toBe(2027);
    expect(before.distribution.parts.map((p) => [p.year, p.amount.amount])).toEqual([[2027, '9000.00']]);
    const lastYear = fold82b(['2028-12-31', '2028-12-31']);
    expect(lastYear.distribution.endYear).toBeNull();
    expect(lastYear.flags).toEqual([]);
    expect(fold82b(['2027-12-31', null]).flags).toEqual([{ code: 'OWNERSHIP_PARTLY_ENDED', details: { ownershipIds: ['o-0'] } }]);
    expect(fold82b(['2028-12-31', null]).flags).toEqual([]);
  });

  it('the view: every owner ending 31.12.2027 shows the §58B fold in 2028 and no DISTRIBUTION_FOLDED_PER_OWNER (the per-owner fold agrees)', () => {
    const owners = [
      own('0000cccc-0000-4000-8000-000000000161', A, [1, 2], '2026-01-01', '2027-12-31'),
      own('0000cccc-0000-4000-8000-000000000162', B, [1, 2], '2026-01-01', '2027-12-31'),
      own('0000cccc-0000-4000-8000-000000000163', C, [1, 1], '2028-01-01'),
    ];
    expect(yearsOf(owners)).toEqual([{ amount: '3000.00', flags: ['DISTRIBUTION_ENDED'] }, { amount: '6000.00', flags: ['DISTRIBUTION_ENDED'] }, null]);
  });
});
