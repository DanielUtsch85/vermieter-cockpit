import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { withValidUntil, type AllocationBasis, type LoanAllocationSet, type LoanAllocationSetView } from '../financing/index.js';
import type { Direction } from '../ledger/index.js';
import { refundOf, yearOf } from './cash-timing.js';
import type { TaxMeaning } from './classification.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { buildTaxYearView, type LoanInterestSplit, type TaxYearRead, type TaxYearView, type ViewOwnership } from './tax-year-view.js';
import type { Origin, ReviewState, TaxCategory, Treatment } from './vocabulary.js';

/**
 * VC-X-146 (api/taxation.md §58D "Amendment of 2026-12-27: interest goes to the borrowers among the owners"; Entscheidung
 * des Projektinhabers, 2026-12-27, Abend, questions 1–6 as proposed): the interest of a Loan goes to its borrowers among
 * the owners of P, by their Ownership shares renormalised; owners who are not borrowers receive nothing; a borrower who is
 * no owner raises the open item flag `LOAN_BORROWER_NOT_OWNER`; without a borrower among the owners P's part goes to
 * `NOT_OWNED`. P's figures never move. This file held B5's two `it.fails` (VC-X-139, #620); B5's code PR lapsed (Punkt 6)
 * and rule 12 removes them. Synthetic: P1 owned by A and B 1/2 each, Loan L, set MANUAL 1/1 on P1, invented amounts.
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
const codes = (flags: readonly { code: string }[]) => flags.map((f) => f.code);

const ONLY_A = new Map([[L, [A]]]);
const BOTH = new Map([[L, [A, B]]]);
const sets = setsOf({ [L]: [set({ validFrom: '2027-01-01', shares: [[P1, '1/1']] })] });
const split = interest('6000.00', '2027-06-30');
const itemCodes = (v: TaxYearView) => line(v).items.flatMap((i) => codes(i.flags));
const openCodes = (v: TaxYearView) => v.review.open.map((o) => o.code);
const ownersOf = (v: TaxYearView) => (v.owners ?? []).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);
const THREE = [own(A, '1/4', '2026-01-01'), own(B, '1/4', '2026-01-01'), own(C, '1/2', '2026-01-01')];
/** The open codes beyond the ones every view of this fixture has (no AfA read: DEPRECIATION_NOT_AVAILABLE, NO_ASSET). */
const added = (v: TaxYearView, ownerPartyId: string | null = null) =>
  openCodes(v)
    .filter((c) => !openCodes(viewOf(readOf(P1, [split], sets, { loanBorrowers: BOTH }), 2027, ownerPartyId)).includes(c))
    .sort();
const notOwnerFlags = (v: TaxYearView) => line(v).items.flatMap((i) => i.flags.filter((f) => f.code === 'LOAN_BORROWER_NOT_OWNER'));

describe('VC-X-146: the interest of a Loan goes to its borrowers among the owners', () => {
  it('edge case 1 (G1): borrower A alone of A and B 1/2 each: A 6,000.00, B nothing; P1 6,000.00 as without the rule; no open point', () => {
    const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }));
    expect([line(v).total.amount, ownersOf(v), v.notOwned]).toEqual(['6000.00', [[A, '6000.00']], null]);
    expect([itemCodes(v), added(v), added(viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), 2027, A), A)]).toEqual([[], [], []]);
    // The property level is the same to the cent with and without the borrowers (a read without them: §58C's distribution).
    const without = viewOf(readOf(P1, [split], sets));
    expect([line(without).total.amount, line(without).items.map((i) => i.lineAmount?.amount), ownersOf(without)]).toEqual([
      '6000.00',
      ['6000.00'],
      [
        [A, '3000.00'],
        [B, '3000.00'],
      ],
    ]);
    expect([v.result, v.werbungskosten.total]).toEqual([without.result, without.werbungskosten.total]);
  });

  it('rule 8: in A’s view the item with A’s Ownership share and the whole part; in B’s view not listed', () => {
    const a = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), 2027, A);
    expect(line(a).items.map((i) => [i.share?.share, i.share?.amount?.amount])).toEqual([['1/2', '6000.00']]);
    const b = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), 2027, B);
    expect([line(b).items, line(b).total.amount]).toEqual([[], '0.00']);
  });

  it('rule 8: an owner whose only part was an interest item is still an owner in the year by the Ownership', () => {
    const outcome = buildTaxYearView(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), {
      year: 2027,
      ownerPartyId: B,
      today,
      registry: TAX_RULES,
      fingerprinter,
    });
    expect(outcome.kind).toBe('VIEW');
    // C owns P2 only: no part in P1 and no Ownership of it in 2027.
    const c = buildTaxYearView(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), {
      year: 2027,
      ownerPartyId: C,
      today,
      registry: TAX_RULES,
      fingerprinter,
    });
    expect(c.kind).toBe('NOT_AN_OWNER_IN_YEAR');
  });

  it('edge case 2 (rule 4): both borrowers: 3,000.00 each, the items and flags as without the borrowers', () => {
    const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: BOTH }));
    const without = viewOf(readOf(P1, [split], sets));
    expect(ownersOf(v)).toEqual([
      [A, '3000.00'],
      [B, '3000.00'],
    ]);
    expect(v).toEqual(without);
  });

  it('edge case 3 (rules 1 and 3): A 1/4, B 1/4, C 1/2, borrowers A and B, 1,000.01: A 500.01, B 500.00, C nothing', () => {
    const v = viewOf(readOf(P1, [interest('1000.01', '2027-06-30')], sets, { ownerships: THREE, loanBorrowers: BOTH }));
    expect([ownersOf(v), v.notOwned, line(v).total.amount]).toEqual([
      [
        [A, '500.01'],
        [B, '500.00'],
      ],
      null,
      '1000.01',
    ]);
  });

  it('edge case 4: two Loans on P1, each judged alone: A’s Loan to A, B’s Loan to B, a joint Loan by the shares', () => {
    const [LA, LB, LJ] = ['0000bbbb-0000-4000-8000-0000000000a1', '0000bbbb-0000-4000-8000-0000000000a2', '0000bbbb-0000-4000-8000-0000000000a3'];
    const loanSets = setsOf(Object.fromEntries([LA, LB, LJ].map((l) => [l, [set({ validFrom: '2027-01-01', shares: [[P1, '1/1']] }, l)]])));
    const splits = [
      interest('100.00', '2027-03-31', { loanId: LA }),
      interest('40.00', '2027-03-31', { loanId: LB }),
      interest('10.00', '2027-03-31', { loanId: LJ }),
    ];
    const v = viewOf(
      readOf(P1, splits, loanSets, {
        loanBorrowers: new Map([
          [LA, [A]],
          [LB, [B]],
          [LJ, [A, B]],
        ]),
      }),
    );
    expect(ownersOf(v)).toEqual([
      [A, '105.00'],
      [B, '45.00'],
    ]);
  });

  it('edge case 5 and question 6: the Loan’s borrowers are today’s for every date; an owner change is judged on each share date', () => {
    // A sells to C on 2027-07-01; C is a borrower by an amend of L (today's borrowers A and C apply to every date).
    const sold = [own(A, '1/2', '2026-01-01', '2027-06-30'), own(B, '1/2', '2026-01-01'), own(C, '1/2', '2027-07-01')];
    const borrowers = new Map([[L, [A, C]]]);
    const v = viewOf(readOf(P1, [interest('100.00', '2027-03-31'), interest('100.00', '2027-09-30')], sets, { ownerships: sold, loanBorrowers: borrowers }));
    expect(ownersOf(v)).toEqual([
      [A, '100.00'],
      [C, '100.00'],
    ]);
  });

  it('edge case 7 and rule 6: a spouse co-borrower who is no owner: the owner-spouse receives the whole item; the open flag; not final', () => {
    const spouse = '0000dddd-0000-4000-8000-000000000001';
    const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: new Map([[L, [spouse, A]]]) }));
    expect(ownersOf(v)).toEqual([[A, '6000.00']]);
    expect(notOwnerFlags(v)).toEqual([{ code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId: L, borrowersNotOwners: [spouse] } }]);
    expect([added(v), v.review.final]).toEqual([['LOAN_BORROWER_NOT_OWNER'], false]);
    // The flag stands in the view of the receiver A as well, and keeps A's year open.
    const a = viewOf(readOf(P1, [split], sets, { loanBorrowers: new Map([[L, [spouse, A]]]) }), 2027, A);
    expect([itemCodes(a), added(a, A), a.review.final]).toEqual([['LOAN_BORROWER_NOT_OWNER'], ['LOAN_BORROWER_NOT_OWNER'], false]);
  });

  // Rule 6 as decided on the code PR (Entscheidung des Projektinhabers, 2026-12-27, Variante 1): a Loan over P1 (A, B)
  // and P2 (C) with borrowers A, B and C. Each borrower owns one of the Loan's PropertyReferences, so neither view flags.
  const JOINT = setsOf({
    [L]: [
      set({
        validFrom: '2027-01-01',
        shares: [
          [P1, '1/2'],
          [P2, '1/2'],
        ],
      }),
    ],
  });
  const ALL = new Map([[L, [A, B, C]]]);
  const holding = (o: ViewOwnership, propertyReferenceId: string) => ({ ...o, propertyReferenceId });
  const HOLDINGS_P1 = new Map([[L, OWNERS[P2]!.map((o) => holding(o, P2))]]);
  const HOLDINGS_P2 = new Map([[L, OWNERS[P1]!.map((o) => holding(o, P1))]]);

  it('rule 6 as decided: a borrower owning another PropertyReference of the Loan receives nothing here and raises no flag', () => {
    const p1 = viewOf(readOf(P1, [split], JOINT, { loanBorrowers: ALL, loanBorrowerHoldings: HOLDINGS_P1 }));
    const p2 = viewOf(readOf(P2, [split], JOINT, { loanBorrowers: ALL, loanBorrowerHoldings: HOLDINGS_P2 }));
    expect([line(p1).total.amount, ownersOf(p1), notOwnerFlags(p1)]).toEqual([
      '3000.00',
      [
        [A, '1500.00'],
        [B, '1500.00'],
      ],
      [],
    ]);
    expect([line(p2).total.amount, ownersOf(p2), notOwnerFlags(p2)]).toEqual(['3000.00', [[C, '3000.00']], []]);
    expect([openCodes(p1), openCodes(p2)].flat()).not.toContain('LOAN_BORROWER_NOT_OWNER');
  });

  it('rule 6 as decided: an Ownership of another PropertyReference counts only on its days and while the Loan’s set names it', () => {
    // C's Ownership of P2 ended before the booking date: C owns none of the Loan's PropertyReferences then, so the flag.
    const ended = new Map([[L, [holding(own(C, '1/1', '2026-01-01', '2027-05-31'), P2)]]]);
    expect(notOwnerFlags(viewOf(readOf(P1, [split], JOINT, { loanBorrowers: ALL, loanBorrowerHoldings: ended })))).toEqual([
      { code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId: L, borrowersNotOwners: [C] } },
    ]);
    // A set naming only P1: C's Ownership of P2 is no Ownership of the Loan's PropertyReferences, so the flag.
    expect(notOwnerFlags(viewOf(readOf(P1, [split], sets, { loanBorrowers: ALL, loanBorrowerHoldings: HOLDINGS_P1 })))).toEqual([
      { code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId: L, borrowersNotOwners: [C] } },
    ]);
  });

  it('rule 6 as decided: the spouse without any Ownership still raises the open flag beside a borrower of the other property', () => {
    const spouse = '0000dddd-0000-4000-8000-000000000001';
    const v = viewOf(readOf(P1, [split], JOINT, { loanBorrowers: new Map([[L, [A, B, C, spouse]]]), loanBorrowerHoldings: HOLDINGS_P1 }));
    expect(notOwnerFlags(v)).toEqual([{ code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId: L, borrowersNotOwners: [spouse] } }]);
    expect([openCodes(v), v.review.final]).toEqual([expect.arrayContaining(['LOAN_BORROWER_NOT_OWNER']), false]);
  });

  it('rule 7 and question 4: no borrower among the owners: P1’s part to NOT_OWNED, the open flag, OWNERSHIP_INCOMPLETE; P1 unchanged', () => {
    const spouse = '0000dddd-0000-4000-8000-000000000001';
    const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: new Map([[L, [spouse]]]) }));
    expect([line(v).total.amount, ownersOf(v), v.notOwned?.werbungskosten.total.amount]).toEqual(['6000.00', [], '6000.00']);
    expect(notOwnerFlags(v).map((f) => f.details)).toEqual([{ loanId: L, borrowersNotOwners: [spouse] }]);
    expect([added(v), v.review.final]).toEqual([['LOAN_BORROWER_NOT_OWNER', 'OWNERSHIP_INCOMPLETE'], false]);
    // A's year is not final either: the year flag OWNERSHIP_INCOMPLETE stands at every level.
    const a = viewOf(readOf(P1, [split], sets, { loanBorrowers: new Map([[L, [spouse]]]) }), 2027, A);
    expect([a.review.final, added(a, A)]).toEqual([false, ['OWNERSHIP_INCOMPLETE']]);
  });

  it('edge case 10: a day with only part of P1 owned keeps NOT_OWNED’s part; the borrower takes the owners’ part', () => {
    const half = [own(A, '1/4', '2026-01-01'), own(B, '1/4', '2026-01-01')];
    const v = viewOf(readOf(P1, [interest('100.00', '2027-06-30')], sets, { ownerships: half, loanBorrowers: ONLY_A }));
    expect([ownersOf(v), v.notOwned?.werbungskosten.total.amount]).toEqual([[[A, '50.00']], '50.00']);
    expect(added(v)).toEqual(['OWNERSHIP_INCOMPLETE']);
  });

  it('edge case 9: interest attributed elsewhere or not attributed is unchanged: in no owner’s part of P1', () => {
    const elsewhere = setsOf({ [L]: [set({ validFrom: '2027-01-01', shares: [[P2, '1/1']] })] });
    const v = viewOf(readOf(P1, [split], elsewhere, { loanBorrowers: ONLY_A }));
    expect([line(v).items, ownersOf(v), notOwnerFlags(v)]).toEqual([[], [], []]);
    const later = setsOf({ [L]: [set({ validFrom: '2027-07-01', shares: [[P1, '1/1']] })] });
    const n = viewOf(readOf(P1, [split], later, { loanBorrowers: ONLY_A }));
    expect([line(n).items, n.notAttributed.items.map((i) => [i.lineAmount, i.share]), ownersOf(n)]).toEqual([[], [[null, null]], []]);
  });

  it('a refund (an inflow of interest) goes to the same receivers with its sign', () => {
    const refund = interest('120.00', '2027-08-31', { direction: 'INFLOW' });
    const v = viewOf(readOf(P1, [split, refund], sets, { loanBorrowers: ONLY_A }));
    expect([line(v).total.amount, ownersOf(v)]).toEqual(['5880.00', [[A, '5880.00']]]);
  });

  it('question 5: a CAPITALIZED item in `capitalized` follows the borrowers as well', () => {
    const capitalized = interest('2000.00', '2027-06-30', { treatment: 'CAPITALIZED', origin: 'CLASSIFICATION', reviewState: 'USER_CONFIRMED' });
    const v = viewOf(readOf(P1, [capitalized], sets, { loanBorrowers: ONLY_A }));
    expect([v.capitalized.total.amount, (v.owners ?? []).map((o) => [o.ownerPartyId, o.capitalized.total.amount])]).toEqual(['2000.00', [[A, '2000.00']]]);
  });

  it('rule 12: B5’s flag LOAN_INTEREST_ATTRIBUTION_TO_VERIFY is never raised', () => {
    for (const ownerPartyId of [null, A, B]) {
      const v = viewOf(readOf(P1, [split], sets, { loanBorrowers: ONLY_A }), 2027, ownerPartyId);
      expect([...v.review.open, ...v.review.info].map((o) => o.code)).not.toContain('LOAN_INTEREST_ATTRIBUTION_TO_VERIFY');
    }
  });
});
