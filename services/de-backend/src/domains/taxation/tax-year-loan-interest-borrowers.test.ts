import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, centsOf, type BusinessDate } from '../../shared/index.js';
import { distribute, withValidUntil, type AllocationBasis, type LoanAllocationSet, type LoanAllocationSetView } from '../financing/index.js';
import type { Direction } from '../ledger/index.js';
import { refundOf, yearOf } from './cash-timing.js';
import type { TaxMeaning } from './classification.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import {
  TAX_YEAR_ITEM_LIMIT,
  buildTaxYearView,
  flagIsOpen,
  loanInterestOf,
  type LoanInterestSplit,
  type TaxYearItem,
  type TaxYearRead,
  type TaxYearView,
  type ViewOwnership,
} from './tax-year-view.js';
import type { Origin, ReviewState, TaxCategory, Treatment } from './vocabulary.js';

/**
 * #620 (B5, VC-X-139, specification §58D amendment of 2026-12-26): a Loan taken up by only one of two co-owners. Its
 * interest is distributed by the ownership shares (§58D decision 3, which stays) and nothing says that the attribution is
 * to be checked. The owner's instruction of 2026-12-26: an open point „Zurechnung der Zinsen zu prüfen“ at the owner level
 * when not every owner is a borrower; the year is then not final; no change of the distribution without the firm's
 * answer. Synthetic: P1 owned by A and B 1/2 each, Loan L with borrower A only, set MANUAL 1/1 on P1, 6,000.00 interest.
 * The `it.fails` holds the expected outcome until the code PR; it turns into `it` there.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const today = day('2026-10-30');
const DEFAULTS = { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 };
const CASH = { ruleCode: 'DE_CASH_TIMING', version: 1 };
/** PropertyReferences P1 < P2 and Parties A < B < C by id. */
const [P1, P2] = [1, 2].map((n) => `0000aaaa-0000-4000-8000-00000000000${n}`) as [string, string];
const [A, B, C] = ['a', 'b', 'c'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string, string];
const L = '0000bbbb-0000-4000-8000-000000000001';
let seq = 0;
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

interface InterestOptions {
  readonly loanId?: string;
  readonly direction?: Direction;
  readonly taxYear?: number;
  readonly taxCategory?: TaxCategory;
  readonly treatment?: Treatment | null;
  readonly reviewState?: ReviewState;
  readonly origin?: Origin;
  readonly flags?: TaxMeaning['flags'];
  readonly transactionId?: string;
  readonly position?: number;
}

/** A counting interest split of a Loan (no PropertyReference, 0027), by default `LOAN_INTEREST` / `DEDUCTIBLE` / `SUGGESTED`. */
function interest(amount: string, bookingDate: string, o: InterestOptions = {}): LoanInterestSplit {
  const date = day(bookingDate);
  const direction = o.direction ?? 'OUTFLOW';
  const taxCategory = o.taxCategory ?? 'LOAN_INTEREST';
  const taxYear = o.taxYear ?? yearOf(date);
  const sourceId = id();
  const meaning: TaxMeaning = {
    splitId: sourceId,
    sourceId,
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: o.transactionId ?? id(),
    position: o.position ?? 1,
    bookingDate: date,
    direction,
    amount: eur(amount),
    financialCategoryCode: 'LOAN_INTEREST',
    categoryType: 'FINANCING',
    propertyReferenceId: null,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: true,
    taxCategory,
    treatment: o.treatment === undefined ? 'DEDUCTIBLE' : o.treatment,
    reviewState: o.reviewState ?? 'SUGGESTED',
    origin: o.origin ?? 'DEFAULT',
    rule: DEFAULTS,
    classificationId: o.origin === 'CLASSIFICATION' ? id() : null,
    taxYear,
    attribution: { rule: CASH, bookingYear: yearOf(date), proposedYear: taxYear, overridden: false },
    refund: refundOf(direction, taxCategory, taxYear, null, null).refund,
    netAmount: null,
    performance: null,
    treatmentRule: null,
    distribution: null,
    suggestion: null,
    flags: o.flags ?? [],
  };
  // §58L rule 7: a one-day period in one set reads as §58D's booking-date rule (VC-X-29's examples unchanged).
  return {
    item: { ...meaning, yearAmount: meaning.amount },
    loanId: o.loanId ?? L,
    period: { from: meaning.bookingDate, until: meaning.bookingDate, source: 'LOAN_SCHEDULE' },
  };
}

interface SetSpec {
  readonly validFrom: string;
  readonly shares: readonly (readonly [string, string])[];
  readonly basis?: AllocationBasis;
  readonly status?: 'VALID' | 'VOID';
  readonly id?: string;
}
const set = (s: SetSpec, loanId = L): LoanAllocationSet => ({
  id: (s.id ?? id()) as LoanAllocationSet['id'],
  loanId,
  mreRealmId: 'realm',
  status: s.status ?? 'VALID',
  validFrom: day(s.validFrom),
  basis: s.basis ?? 'MANUAL',
  allocations: s.shares.map(([propertyReferenceId, share]) => {
    const [n, d] = share.split('/') as [string, string];
    return { propertyReferenceId, share: { numerator: BigInt(n), denominator: BigInt(d) }, acquisitionId: null };
  }),
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  version: 1,
});
const setsOf = (byLoan: Record<string, readonly LoanAllocationSet[]>) =>
  new Map<string, readonly LoanAllocationSetView[]>(Object.entries(byLoan).map(([loanId, sets]) => [loanId, withValidUntil(sets)]));

const own = (party: string, share: string, from: string, until: string | null = null): ViewOwnership => {
  const [n, d] = share.split('/').map(Number) as [number, number];
  return { id: id(), partyId: party, share: { numerator: n, denominator: d }, validFrom: day(from), validUntil: until === null ? null : day(until) };
};
const OWNERS: Record<string, ViewOwnership[]> = { [P1]: [own(A, '1/2', '2026-01-01'), own(B, '1/2', '2026-01-01')], [P2]: [own(C, '1/1', '2026-01-01')] };

function readOf(
  pr: string,
  splits: readonly LoanInterestSplit[],
  sets: ReadonlyMap<string, readonly LoanAllocationSetView[]>,
  extra: Partial<TaxYearRead> = {},
): TaxYearRead {
  return {
    propertyReferenceId: pr,
    ownerPartyFound: null,
    sources: [],
    unattributedDeposits: [],
    ownerships: OWNERS[pr] ?? [],
    checks: [],
    attribution: { references: [], candidates: [] },
    allocatedLoanInterest: splits,
    loanAllocationSets: sets,
    depreciation: PHASE_7_DEPRECIATION,
    ...extra,
  };
}
function viewOf(read: TaxYearRead, year = 2027, ownerPartyId: string | null = null): TaxYearView {
  const outcome = buildTaxYearView(read, { year, ownerPartyId, today, registry: TAX_RULES, fingerprinter });
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
}
const line = (v: TaxYearView) => v.werbungskosten.lines.find((l) => l.taxCategory === 'LOAN_INTEREST') as TaxYearView['werbungskosten']['lines'][number];
const placed = (v: TaxYearView): TaxYearItem[] => [
  ...v.einnahmen.lines.flatMap((l) => l.items),
  ...v.werbungskosten.lines.flatMap((l) => l.items),
  ...v.capitalized.items,
  ...v.notInView.items,
  ...v.unclassified.items,
];
const ownerLine = (v: TaxYearView, party: string) =>
  v.owners?.find((o) => o.ownerPartyId === party)?.werbungskosten.lines.find((l) => l.taxCategory === 'LOAN_INTEREST')?.total.amount;
const flag = (v: TaxYearView, code: string) => v.flags.find((f) => f.code === code)?.details;
const codes = (flags: readonly { code: string }[]) => flags.map((f) => f.code);

const ONLY_A = new Map([[L, [A]]]);
const BOTH = new Map([[L, [A, B]]]);
const sets = setsOf({ [L]: [set({ validFrom: '2027-01-01', shares: [[P1, '1/1']] })] });
const split = interest('6000.00', '2027-06-30');
const itemCodes = (v: TaxYearView) => line(v).items.flatMap((i) => codes(i.flags));
const openCodes = (v: TaxYearView) => v.review.open.map((o) => o.code);

describe('interest of a Loan taken up by only one co-owner (#620, B5)', () => {
  it('as main has it: 3,000.00 to each owner, and no open point names the attribution', () => {
    const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }));
    expect([ownerLine(v, A), ownerLine(v, B)]).toEqual(['3000.00', '3000.00']);
    expect(itemCodes(v)).toEqual(itemCodes(viewOf(readOf(P1, [split], sets, { loanBorrowers: BOTH }))));
  });

  it.fails('expected (#620): not every owner is a borrower, so the interest carries an open point and the year is not final', () => {
    const only = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }));
    const both = viewOf(readOf(P1, [split], sets, { loanBorrowers: BOTH }));
    // The distribution stays (decision 3); only the open point is new, and only when B is not a borrower. A new code in
    // `review.open` is what keeps the year from being final (`final` is true only when `review.open` is empty, VC-8-05).
    expect([ownerLine(only, A), ownerLine(only, B)]).toEqual(['3000.00', '3000.00']);
    expect(openCodes(only).filter((c) => !openCodes(both).includes(c))).not.toEqual([]);
  });
});
