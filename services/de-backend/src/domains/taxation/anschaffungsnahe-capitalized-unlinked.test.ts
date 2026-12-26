import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import type { BasisCost } from '../acquisition/index.js';
import { checkAnschaffungsnahe, type CheckAcquisition, type CheckSource } from './anschaffungsnahe.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';

/**
 * #619 (B4, VC-X-138, specification §58B amendment of 2026-12-26): a `MAINTENANCE` source classified `CAPITALIZED`
 * without `anschaffungsnaheAcquisitionId` and performed in the window is skipped today: neither summed nor listed, and the
 * check can be final below the threshold. The owner's instruction of 2026-12-26: such a source is „unbestimmt“ and keeps
 * the result open (final false) until the user classifies it as an extension (does not count) or as counting. Synthetic
 * figures as in the issue: threshold 29,700.00 (building 198,000.00 × 15 %), window 2026-03-15–2029-03-15, closed on
 * `today`. The `it.fails` holds the expected outcome until the code PR; it turns into `it` there.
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
const check = (sources: CheckSource[]) =>
  checkAnschaffungsnahe({ acquisition, costs, allocation, sources, statements: [], today: day('2029-08-01') }, TAX_RULES);
/** Every list of today's check (the raise is in none of them on main). */
const listedIds = (c: ReturnType<typeof check>) =>
  [...c.sources, ...c.excluded, ...c.unclassified, ...c.undetermined, ...c.outsideSearchRange].map((e) => e.sourceId);

describe('a capitalised source in the window without a link to the Acquisition (#619, B4)', () => {
  it('as main has it: the raise is skipped, the check sums only the painting and is final below the threshold', () => {
    const c = check([RAISE, PAINT]);
    expect([c.status, c.sum.amount, c.final, listedIds(c).includes('RAISE')]).toEqual(['NOT_ABOVE_THRESHOLD', '10000.00', true, false]);
  });

  it('linked to the Acquisition, the raise is summed: 34,000.00, above the threshold (the hand computation of the issue)', () => {
    const c = check([source('RAISE', '2027-05-20', '24000.00', { treatment: 'CAPITALIZED', anschaffungsnaheAcquisitionId: 'acq-1', ...performedIn }), PAINT]);
    expect([c.status, c.sum.amount]).toEqual(['ABOVE_THRESHOLD', '34000.00']);
  });

  it.fails('expected (#619, edge case 1 of the spec): listed in unlinkedCapitalized, only in the upper bound, NOT_COMPUTABLE and not final', () => {
    // The fields are new (spec rules 2, 3, 5), so they are read through a wider type until the code PR.
    const c = check([RAISE, PAINT]) as ReturnType<typeof check> & {
      readonly unlinkedCapitalized?: readonly { readonly sourceId: string; readonly reason?: string }[];
    };
    expect(c.unlinkedCapitalized?.map((e) => [e.sourceId, e.reason])).toEqual([['RAISE', 'CAPITALIZED_NOT_LINKED']]);
    expect([c.sum.amount, c.sumUpper.amount]).toEqual(['10000.00', '34000.00']);
    expect([c.status, c.notComputableReason as string | null]).toEqual(['NOT_COMPUTABLE', 'CAPITALIZED_NOT_LINKED']);
    expect(c.final).toBe(false);
  });
});
