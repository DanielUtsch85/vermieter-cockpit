import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { withValidUntil, type AllocationBasis, type BorrowerHistory, type LoanAllocationSet, type LoanAllocationSetView } from '../financing/index.js';
import type { Direction } from '../ledger/index.js';
import { refundOf, yearOf } from './cash-timing.js';
import type { TaxMeaning } from './classification.js';
import { ownerCentsOf } from './loan-letting-end.js';
import { loanInterestOf } from './tax-year-loan-interest.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { buildTaxYearView, type LoanInterestSplit, type TaxYearRead, type TaxYearView, type ViewOwnership } from './tax-year-view.js';
import type { Origin, ReviewState, TaxCategory, Treatment } from './vocabulary.js';

/**
 * VC-X-149 (`financing.md` "Amendment of 2027-01-01: a dated history of a Loan's borrowers", rules 6, 7, 10 and edge
 * cases 1–3; `taxation.md` §58D "Note of 2027-01-01"; Entscheidung des Projektinhabers, 2027-01-02, questions 1–4 as
 * proposed): an item goes to the borrowers of the period valid on its share date (the booking date, or `E − 1` for the
 * days from the end of letting), no day accrual across a change. P's figures never move. Synthetic: P1 owned by A and B
 * 1/2 each from 2024-01-01, Loan L with a set MANUAL 1/1 on P1 from 2024-03-01, invented amounts; the helpers are those
 * of `tax-year-loan-interest-borrowers.test.ts` (VC-X-146).
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const today = day('2026-10-30');
const DEFAULTS = { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 };
const CASH = { ruleCode: 'DE_CASH_TIMING', version: 1 };
/** PropertyReferences P1 < P2 and Parties A < B < C by id. */
const P1 = '0000aaaa-0000-4000-8000-000000000001';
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
  readonly period?: { readonly from: string; readonly until: string };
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
    period: {
      from: o.period === undefined ? meaning.bookingDate : day(o.period.from),
      until: o.period === undefined ? meaning.bookingDate : day(o.period.until),
      source: 'LOAN_SCHEDULE',
    },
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
const OWNERS: Record<string, ViewOwnership[]> = { [P1]: [own(A, '1/2', '2024-01-01'), own(B, '1/2', '2024-01-01')] };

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
function viewOf(read: TaxYearRead, year = 2025, ownerPartyId: string | null = null): TaxYearView {
  const outcome = buildTaxYearView(read, { year, ownerPartyId, today, registry: TAX_RULES, fingerprinter });
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
}
const line = (v: TaxYearView) => v.werbungskosten.lines.find((l) => l.taxCategory === 'LOAN_INTEREST') as TaxYearView['werbungskosten']['lines'][number];
const sets = setsOf({ [L]: [set({ validFrom: '2024-03-01', shares: [[P1, '1/1']] })] });
const history = (...periods: readonly (readonly [string, readonly string[]])[]): BorrowerHistory => ({
  periods: periods.map(([validFrom, borrowerPartyIds]) => ({ validFrom: day(validFrom), borrowerPartyIds })),
});
/** The example of the amendment: A and B from the Loan's start 2024-03-01; B released by the bank from 2025-07-01. */
const RELEASED = new Map([[L, history(['2024-03-01', [A, B]], ['2025-07-01', [A]])]]);
const BOTH = new Map([[L, [A, B]]]);
const june = interest('900.00', '2025-06-30');
const july = interest('900.00', '2025-07-31');
const ownersOf = (v: TaxYearView) => (v.owners ?? []).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);
/** Each item's owner parts, from each owner's own view (`share.amount`), by item: `[sourceId, [[owner, amount], …]]`. */
const partsOf = (read: TaxYearRead) =>
  line(viewOf(read)).items.map((item) => [
    item.sourceId,
    [...new Set(read.ownerships.map((o) => o.partyId))].sort().flatMap((owner) => {
      const mine = line(viewOf(read, 2025, owner)).items.find((i) => i.sourceId === item.sourceId);
      const amount = mine?.share?.amount;
      return amount === undefined || amount === null ? [] : [[owner, amount.amount]];
    }),
  ]);
const flagsOf = (v: TaxYearView, code: string) => v.flags.filter((f) => f.code === code).map((f) => f.details);

describe('VC-X-149: the interest goes to the borrowers valid on the share date', () => {
  it('the example to the cent at both levels: June A 450.00 / B 450.00, July A 900.00; P1 1,800.00 with and without the history', () => {
    const v = viewOf(readOf(P1, [june, july], sets, { loanBorrowers: RELEASED }));
    expect([line(v).total.amount, ownersOf(v), v.notOwned]).toEqual([
      '1800.00',
      [
        [A, '1350.00'],
        [B, '450.00'],
      ],
      null,
    ]);
    expect(partsOf(readOf(P1, [june, july], sets, { loanBorrowers: RELEASED }))).toEqual([
      [
        june.item.sourceId,
        [
          [A, '450.00'],
          [B, '450.00'],
        ],
      ],
      [july.item.sourceId, [[A, '900.00']]],
    ]);
    // B's own view: the June item with B's Ownership share and its part; July not listed.
    const b = viewOf(readOf(P1, [june, july], sets, { loanBorrowers: RELEASED }), 2025, B);
    expect(line(b).items.map((i) => [i.sourceId, i.share?.share, i.share?.amount?.amount])).toEqual([[june.item.sourceId, '1/2', '450.00']]);
    // Without a dated change (the Loan as migrated: A and B for every date) both items half and half, as today.
    const before = viewOf(readOf(P1, [june, july], sets, { loanBorrowers: BOTH }));
    expect(ownersOf(before)).toEqual([
      [A, '900.00'],
      [B, '900.00'],
    ]);
    expect([line(v).total, v.werbungskosten.total, v.result]).toEqual([line(before).total, before.werbungskosten.total, before.result]);
    // A history of one period is today's list for every date, byte for byte (the view's fingerprints included).
    const one = viewOf(readOf(P1, [june, july], sets, { loanBorrowers: new Map([[L, history(['2024-03-01', [A, B]])]]) }));
    expect(one).toEqual(before);
  });

  it('edge case 1: a change on the booking date: the item goes to the new period’s borrowers', () => {
    const onDay = new Map([[L, history(['2024-03-01', [A, B]], ['2025-06-30', [A]])]]);
    expect(partsOf(readOf(P1, [june], sets, { loanBorrowers: onDay }))).toEqual([[june.item.sourceId, [[A, '900.00']]]]);
  });

  it('edge case 2: a change between the booking date and E − 1: each side takes its own day’s period', () => {
    // A sells its half to C, transfer 2025-07-01: from the change to A alone on 2025-06-20 no borrower holds P1 from
    // E = 2025-07-01. 61.00 of interest for 2025-06-01 … 2025-07-31, booked on 2025-06-15: 30.00 before E (booking date,
    // A and B), 31.00 from E (E − 1 = 2025-06-30, A alone).
    const sold = [own(A, '1/2', '2024-01-01', '2025-06-30'), own(B, '1/2', '2024-01-01'), own(C, '1/2', '2025-07-01')];
    const between = new Map([[L, history(['2024-03-01', [A, B]], ['2025-06-20', [A]])]]);
    const item = interest('61.00', '2025-06-15', { period: { from: '2025-06-01', until: '2025-07-31' } });
    const read = readOf(P1, [item], sets, { ownerships: sold, loanBorrowers: between });
    const v = viewOf(read);
    expect(flagsOf(v, 'LOAN_LETTING_ENDED_REVIEW')).toEqual([{ loanId: L, lettingEndedOn: '2025-07-01', splitIds: [item.item.sourceId] }]);
    expect(partsOf(read)).toEqual([
      [
        item.item.sourceId,
        [
          [A, '46.00'],
          [B, '15.00'],
        ],
      ],
    ]);
    expect(line(v).total.amount).toBe('61.00');
  });

  it('edge case 3 and question 4: a change to a borrower who owns nothing makes its day E; the days from E go to the owners among the borrowers on E − 1', () => {
    // C, A's spouse, owns nothing of P1; the borrowers change from A to C on 2025-07-01.
    const toSpouse = new Map([[L, history(['2024-03-01', [A]], ['2025-07-01', [C]])]]);
    const item = interest('31.00', '2025-07-31', { period: { from: '2025-07-01', until: '2025-07-31' } });
    const read = readOf(P1, [item], sets, { loanBorrowers: toSpouse });
    const v = viewOf(read);
    expect(flagsOf(v, 'LOAN_LETTING_ENDED_REVIEW')).toEqual([{ loanId: L, lettingEndedOn: '2025-07-01', splitIds: [item.item.sourceId] }]);
    expect(v.review.final).toBe(false);
    // All of the item's days are from E: A, the borrower among the owners on E − 1, receives it (VC-X-146 rule 5).
    expect(partsOf(read)).toEqual([[item.item.sourceId, [[A, '31.00']]]]);
    // Without the history (A for every date) no end, no review.
    expect(flagsOf(viewOf(readOf(P1, [item], sets, { loanBorrowers: new Map([[L, [A]]]) })), 'LOAN_LETTING_ENDED_REVIEW')).toEqual([]);
  });

  it('rule 10: the receivers the part change hashes move with a dated change (an acknowledged year shows it again)', () => {
    const cases = loanInterestOf(P1, [july], sets);
    const c = cases[0];
    if (c?.kind !== 'ATTRIBUTED') throw new Error('not attributed');
    const ownerships = OWNERS[P1] ?? [];
    const loanSets = sets.get(L) ?? [];
    // Both owners borrowers for every date: §58C's distribution, nothing hashed (the fingerprint as before).
    expect(ownerCentsOf(P1, loanSets, c.segments, 90000n, day('2025-07-31'), { borrowerPartyIds: [A, B], ownerships })).toBeUndefined();
    expect(ownerCentsOf(P1, loanSets, c.segments, 90000n, day('2025-07-31'), { borrowerPartyIds: RELEASED.get(L) as BorrowerHistory, ownerships })).toEqual([
      { ownerKey: A, cents: 90000n },
    ]);
  });
});
