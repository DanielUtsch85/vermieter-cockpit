import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import type { BasisCost } from '../acquisition/index.js';
import { checkAnschaffungsnahe, type AnschaffungsnaheCheck, type CheckAcquisition, type CheckSource } from './anschaffungsnahe.js';
import { ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD, PRE_WARNING_NOTE, preWarningOf, type PreWarningInput } from './anschaffungsnahe-pre-warning.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { NO_DEPRECIATION } from './tax-year-depreciation.js';
import { buildTaxYearView, type TaxYearRead, type TaxYearView } from './tax-year-view.js';

/**
 * §58Y Part B (VC-X-99 P4; Entscheidung des Projektinhabers, 2026-12-13 and 2026-12-14): the informative pre-warning from
 * 12 % of the basis, with the remainder to 15 % from the upper bound and the threshold rounded down. Synthetic figures:
 * price 240,000.00, transfer tax 24,000.00, building 198,000.00 of 264,000.00, so the basis 198,000.00, the threshold
 * 29,700.00 and 12 % 23,760.00; with an unclassified `OTHER` cost of 4,000.00 the upper basis 201,000.00.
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
const allocation = { id: 'al-1', reviewState: 'CONFIRMED', totalAllocableAmount: eur('264000.00'), buildingAmount: eur('198000.00') };
const transferTax: BasisCost = { id: 'cost-rett', category: 'REAL_ESTATE_TRANSFER_TAX', amount: eur('24000.00'), classification: null };
const other: BasisCost = { id: 'cost-other', category: 'OTHER', amount: eur('4000.00'), classification: null };
const source = (net: string): CheckSource => ({
  sourceType: 'TRANSACTION_SPLIT',
  sourceId: 's-1',
  sourcePosition: null,
  date: day('2027-05-14'),
  dateSource: 'BOOKING',
  taxYear: 2027,
  taxCategory: 'MAINTENANCE',
  treatment: 'DEDUCTIBLE',
  reviewState: 'USER_CONFIRMED',
  origin: 'CLASSIFICATION',
  classificationId: 'c-1',
  grossAmount: eur(net),
  direction: 'OUTFLOW',
  netAmount: eur(net),
  annuallyRecurring: false,
  anschaffungsnaheAcquisitionId: null,
  performance: { from: day('2027-05-14'), until: day('2027-05-14'), progress: [], progressEstimated: null },
  sourceFlags: [],
});
const check = (net: string, costs: readonly BasisCost[] = [transferTax], alloc: typeof allocation = allocation, acq: CheckAcquisition = acquisition) =>
  checkAnschaffungsnahe({ acquisition: acq, costs, allocation: alloc, sources: [source(net)], statements: [], today: day('2030-01-01') }, TAX_RULES);
const preWarning = (c: ReturnType<typeof check>) => c.flags.find((f) => f.code === ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD)?.details;

describe('the pre-warning in the check (§58Y Part B)', () => {
  it('from 12.00 %: 11.99 % carries none, 12.00 % carries it with the remainder, the window end and the note', () => {
    expect(preWarning(check('23759.99'))).toBeUndefined();
    const c = check('23760.00');
    expect([c.status, c.percentOfBasis]).toEqual(['NOT_ABOVE_THRESHOLD', '12.00']);
    expect(preWarning(c)).toEqual({
      acquisitionId: 'acq-1',
      preWarningPercent: 12,
      thresholdPercent: 15,
      percentOfBasis: '12.00',
      percentOfBasisUpper: '12.00',
      remainingToThreshold: eur('5940.00'),
      windowUntil: '2029-03-15',
      note: PRE_WARNING_NOTE,
    });
    // Updated explicitly with VC-X-56 (§58M Amendment, item 16): the note names the Hausgeld share and the rebuilt AfA.
    expect(PRE_WARNING_NOTE).toBe(
      'Above 15 % within the window, all maintenance costs of the window, including the share paid from the Hausgeld, become acquisition-related production costs: the deductions of the years already assessed are reversed under § 175 Abs. 1 Satz 1 Nr. 2 AO (rückwirkendes Ereignis), and the AfA of the following years is rebuilt.',
    );
  });

  it('exactly 15 % is not above and warns with 0.00 left; one cent more is ABOVE_THRESHOLD without a pre-warning', () => {
    const at = check('29700.00');
    expect([at.status, (preWarning(at) as { remainingToThreshold: Money }).remainingToThreshold]).toEqual(['NOT_ABOVE_THRESHOLD', eur('0.00')]);
    const above = check('29700.01');
    expect([above.status, preWarning(above)]).toEqual(['ABOVE_THRESHOLD', undefined]);
  });

  it('nothing changes but the flag: status, threshold, percent and final are the same as without it', () => {
    const c = check('25000.00');
    expect([c.status, c.threshold, c.percentOfBasis, c.final, c.affectedYears]).toEqual(['NOT_ABOVE_THRESHOLD', '29700.00', '12.63', true, []]);
    expect(c.flags.map((f) => f.code)).toEqual([ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD]);
  });

  it('none without a basis: an unconfirmed allocation (the code takes the basis as 0) or no building', () => {
    const unconfirmed = check('1.00', [transferTax], { ...allocation, reviewState: 'UNREVIEWED' });
    expect([unconfirmed.status, unconfirmed.notComputableReason, preWarning(unconfirmed)]).toEqual(['NOT_COMPUTABLE', 'ALLOCATION_NOT_CONFIRMED', undefined]);
    const noBuilding = check('1.00', [transferTax], { ...allocation, buildingAmount: eur('0.00') });
    expect([noBuilding.status, preWarning(noBuilding)]).toEqual(['NOT_COMPUTABLE', undefined]);
  });

  it('none with ACQUISITION_COST_UNCLASSIFIED: the upper bound is already above 15 % of the lower basis', () => {
    const c = check('29800.00', [transferTax, other]);
    expect([c.status, c.notComputableReason, preWarning(c)]).toEqual(['NOT_COMPUTABLE', 'ACQUISITION_COST_UNCLASSIFIED', undefined]);
    // Below 15 % of the lower basis the unclassified cost leaves the check NOT_ABOVE, and the lower basis is compared.
    expect(preWarning(check('24000.00', [transferTax, other]))).toMatchObject({ remainingToThreshold: eur('5700.00') });
  });

  it('the bounds case through the check: an undated invoice in the search range, the remainder from the upper bound', () => {
    const undated: CheckSource = { ...source('5000.00'), sourceId: 's-2', performance: null };
    const c = checkAnschaffungsnahe(
      { acquisition, costs: [transferTax], allocation, sources: [source('20000.00'), undated], statements: [], today: day('2030-01-01') },
      TAX_RULES,
    );
    expect([c.status, c.notComputableReason, c.sum, c.sumUpper]).toEqual(['NOT_ABOVE_THRESHOLD', null, eur('20000.00'), eur('25000.00')]);
    // 20,000.00 is 10.10 % (no pre-warning by the lower bound); the upper 25,000.00 is 12.63 %, and 29,700.00 − 25,000.00 is left.
    expect(preWarning(c)).toMatchObject({ percentOfBasis: '10.10', percentOfBasisUpper: '12.63', remainingToThreshold: eur('4700.00') });
  });

  it('none without a transfer date', () => {
    const c = check('25000.00', [transferTax], allocation, { ...acquisition, transferDate: null });
    expect([c.notComputableReason, preWarning(c)]).toEqual(['TRANSFER_DATE_MISSING', undefined]);
  });
});

const input = (overrides: Partial<PreWarningInput> = {}): PreWarningInput => ({
  acquisitionId: 'acq-1',
  status: 'NOT_ABOVE_THRESHOLD',
  notComputableReason: null,
  basisCents: 20_000_000n,
  sumUpperCents: 2_500_000n,
  n: 1n,
  d: 1n,
  thresholdPercent: 15,
  percentOfBasis: '10.00',
  percentOfBasisUpper: '12.50',
  windowUntil: day('2029-03-15'),
  ...overrides,
});

describe('preWarningOf (§58Y Part B rules 2 and 3)', () => {
  it('the bounds case of rule 6: the remainder from the upper bound, 5,000.00, not 10,000.00', () => {
    expect(preWarningOf(input())?.remainingToThreshold).toEqual(eur('5000.00'));
  });

  it('the exact threshold rounded down to the cent: basis 200,000.05 gives 30,000.0075 and 30,000.00, not 30,000.01', () => {
    expect(preWarningOf(input({ basisCents: 20_000_005n, sumUpperCents: 2_400_001n }))?.remainingToThreshold).toEqual(eur('5999.99'));
  });

  it('NOT_COMPUTABLE only with SOURCES_OUTSIDE_SEARCH_RANGE; every other reason and ABOVE_THRESHOLD carry none', () => {
    expect(preWarningOf(input({ status: 'NOT_COMPUTABLE', notComputableReason: 'SOURCES_OUTSIDE_SEARCH_RANGE' }))).not.toBeNull();
    for (const reason of ['PERFORMANCE_IN_WINDOW_UNKNOWN', 'ACQUISITION_COST_UNCLASSIFIED', 'TRANSFER_DATE_MISSING', 'NO_APPLICABLE_RULE', 'NO_ALLOCATION']) {
      expect(preWarningOf(input({ status: 'NOT_COMPUTABLE', notComputableReason: reason }))).toBeNull();
    }
    expect(preWarningOf(input({ status: 'ABOVE_THRESHOLD' }))).toBeNull();
  });

  it('none without a basis, whatever the sum', () => {
    expect(preWarningOf(input({ basisCents: null, sumUpperCents: 0n }))).toBeNull();
    expect(preWarningOf(input({ basisCents: 0n, sumUpperCents: 0n }))).toBeNull();
  });

  it('a partial acquisition compares the attributable part: 1/2 of 48,000.00 is 12 %', () => {
    expect(preWarningOf(input({ n: 1n, d: 2n, sumUpperCents: 4_799_998n }))).toBeNull();
    expect(preWarningOf(input({ n: 1n, d: 2n, sumUpperCents: 4_800_000n }))?.remainingToThreshold).toEqual(eur('6000.00'));
  });

  it('never below 0.00', () => {
    expect(preWarningOf(input({ sumUpperCents: 3_100_000n }))?.remainingToThreshold).toEqual(eur('0.00'));
  });
});

describe('the pre-warning in the tax-year view: review unchanged (§58Y Part B rule 4, mutation 8)', () => {
  const PR = '0000aaaa-0000-4000-8000-0000000058f1';
  const readOf = (checks: AnschaffungsnaheCheck[]): TaxYearRead => ({
    propertyReferenceId: PR,
    ownerPartyFound: null,
    sources: [],
    unattributedDeposits: [],
    ownerships: [
      { id: 'own-1', partyId: 'aaaaaaaa-0000-4000-8000-0000000058f1', share: { numerator: 1, denominator: 1 }, validFrom: day('2026-02-01'), validUntil: null },
    ],
    checks,
    attribution: { references: [], candidates: [] },
    allocatedLoanInterest: [],
    loanAllocationSets: new Map(),
    depreciation: NO_DEPRECIATION(2027),
  });
  const viewOf = (checks: AnschaffungsnaheCheck[]): TaxYearView => {
    const outcome = buildTaxYearView(readOf(checks), { year: 2027, ownerPartyId: null, today: day('2030-01-01'), registry: TAX_RULES, fingerprinter });
    if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
    return outcome.view;
  };

  it('a check with the pre-warning and the same check without it give the same review, flags and acquisitions', () => {
    const c = checkAnschaffungsnahe(
      {
        acquisition: { ...acquisition, propertyReferenceId: PR },
        costs: [transferTax],
        allocation,
        sources: [source('25000.00')],
        statements: [],
        today: day('2030-01-01'),
      },
      TAX_RULES,
    );
    expect(c.flags.map((f) => f.code)).toContain(ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD);
    const without = { ...c, flags: c.flags.filter((f) => f.code !== ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD) };
    const [v, w] = [viewOf([c]), viewOf([without])];
    expect(v.acquisitions).toHaveLength(1);
    expect([v.review, v.flags, v.acquisitions]).toEqual([w.review, w.flags, w.acquisitions]);
    expect([...v.review.open, ...v.review.info].map((x) => x.code)).not.toContain(ANSCHAFFUNGSNAHE_APPROACHING_THRESHOLD);
  });
});
