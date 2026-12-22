import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { LoanAllocationSet, LoanAllocationSetId } from './allocation.js';
import type { CountedSplit } from './debt.js';
import type { Tenure } from './letting-end.js';
import { lettingEndedProposal, lettingEndedReviews, proposeRatio, type LettingEndedInputs, type SaleFacts } from './letting-ended-review.js';
import type { Loan, LoanId } from './loan.js';
import { withValidUntil } from './terms.js';

/**
 * §58V amendment of 2026-12-22, rules 6 and 7 (VC-X-115; Entscheidung des Projektinhabers, 2026-12-22, questions 1, 2,
 * 3 and 5): the review and the proposal, pure. Synthetic ids, dates and figures only (the spec's example: A's Ownership
 * of P ends 2028-03-31, so E = 2028-04-01; the remaining debt on E − 1 is 180,000.00).
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const A = 'party-a';
const B = 'party-b';
const C = 'party-c';
const P = 'pr-1';
const Q = 'pr-2';
const E = '2028-04-01';
const tenure = (ownerPartyId: string, from: string, until: string | null, status = 'VALID'): Tenure => ({
  ownerPartyId,
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
  status,
});
const set = (id: string, validFrom: string, properties: readonly string[], extra: Partial<LoanAllocationSet> = {}): LoanAllocationSet => ({
  id: id as LoanAllocationSetId,
  loanId: 'loan',
  mreRealmId: 'realm',
  status: 'VALID',
  validFrom: day(validFrom),
  basis: 'MANUAL',
  allocations: properties.map((p) => ({ propertyReferenceId: p, share: { numerator: 1n, denominator: BigInt(properties.length) }, acquisitionId: null })),
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  version: 1,
  ...extra,
});
const outside = (id: string, validFrom: string, extra: Partial<LoanAllocationSet> = {}) =>
  set(id, validFrom, [], { outsideLetting: { share: { numerator: 1n, denominator: 1n } }, useEvidence: ['Beleg (synthetisch)'], ...extra });
const sold = new Map([[P, [tenure(A, '2026-01-01', '2028-03-31'), tenure(C, E, null)]]]);
const reviews = (sets: readonly LoanAllocationSet[], owners: ReadonlyMap<string, readonly Tenure[]> = sold, borrowers = [A]) =>
  lettingEndedReviews(borrowers, withValidUntil(sets), owners);

describe('lettingEndedReviews (rule 6)', () => {
  it('opens on the day after the borrowers’ last tenure day, unresolved', () => {
    expect(reviews([set('s1', '2027-01-01', [P])])).toEqual([
      { code: 'LOAN_LETTING_ENDED_REVIEW', propertyReferenceId: P, lettingEndedOn: E, open: true, resolvedBySetId: null },
    ]);
    // Two borrowers: the day after the last of them leaves.
    const two = new Map([[P, [tenure(A, '2026-01-01', '2028-03-31'), tenure(B, '2026-01-01', '2028-06-30')]]]);
    expect(reviews([set('s1', '2027-01-01', [P])], two, [A, B])).toMatchObject([{ lettingEndedOn: '2028-07-01', open: true }]);
  });

  it('none on a partial sale, none when a non-borrower sells, none without a set naming P on E − 1', () => {
    const partial = new Map([[P, [tenure(A, '2026-01-01', '2028-03-31'), tenure(A, E, null), tenure(C, E, null)]]]);
    expect(reviews([set('s1', '2027-01-01', [P])], partial)).toEqual([]);
    const coOwner = new Map([[P, [tenure(A, '2026-01-01', null), tenure(B, '2026-01-01', '2028-03-31'), tenure(C, E, null)]]]);
    expect(reviews([set('s1', '2027-01-01', [P])], coOwner)).toEqual([]);
    // The set naming P starts only on E: E − 1 is not covered by it.
    expect(reviews([set('s1', E, [P])])).toEqual([]);
  });

  it('resolved by a VALID set from E exactly, whatever it carries; not by one from E + 1', () => {
    for (const resolving of [outside('s2', E), set('s2', E, [P]), set('s2', E, [P, Q])]) {
      expect(reviews([set('s1', '2027-01-01', [P]), resolving])).toEqual([
        { code: 'LOAN_LETTING_ENDED_REVIEW', propertyReferenceId: P, lettingEndedOn: E, open: false, resolvedBySetId: 's2' },
      ]);
    }
    expect(reviews([set('s1', '2027-01-01', [P]), outside('s2', '2028-04-02')])).toMatchObject([{ open: true, resolvedBySetId: null }]);
  });

  it('reopened when the resolving set is voided', () => {
    const voided = outside('s2', E, { status: 'VOID', voidedAt: new Date('2028-05-01T00:00:00Z'), voidReason: 'Versehen (synthetisch)' });
    expect(reviews([set('s1', '2027-01-01', [P]), voided])).toEqual([
      { code: 'LOAN_LETTING_ENDED_REVIEW', propertyReferenceId: P, lettingEndedOn: E, open: true, resolvedBySetId: null },
    ]);
  });

  it('self-use derives no end: none while A keeps P, none for a sale after a set wholly outside letting', () => {
    const kept = new Map([[P, [tenure(A, '2026-01-01', null)]]]);
    expect(reviews([set('s1', '2027-01-01', [P]), outside('s2', '2028-01-01', { lettingEnd: 'SELF_USE' })], kept)).toEqual([]);
    expect(reviews([set('s1', '2027-01-01', [P]), outside('s2', '2028-01-01', { lettingEnd: 'SELF_USE' })])).toEqual([]);
  });

  it('ordered by lettingEndedOn, then propertyReferenceId; a voided set names nothing', () => {
    const owners = new Map([
      [P, [tenure(A, '2026-01-01', '2028-06-30')]],
      [Q, [tenure(A, '2026-01-01', '2028-03-31')]],
      ['pr-0', [tenure(A, '2026-01-01', '2028-06-30')]],
    ]);
    expect(reviews([set('s1', '2027-01-01', ['pr-0', P, Q])], owners).map((r) => [r.lettingEndedOn, r.propertyReferenceId])).toEqual([
      [E, Q],
      ['2028-07-01', 'pr-0'],
      ['2028-07-01', P],
    ]);
    expect(reviews([set('s1', '2027-01-01', [P], { status: 'VOID' })])).toEqual([]);
  });
});

describe('proposeRatio (rule 7)', () => {
  it('the cases of the example: A 1/1, B 1/6, C no ratio', () => {
    expect(proposeRatio(18_000_000n, 15_000_000n, 3_000_000n)).toEqual({ notRepayableDebt: 3_000_000n, ratio: { numerator: 1n, denominator: 1n } });
    expect(proposeRatio(18_000_000n, 15_000_000n, 18_000_000n)).toEqual({ notRepayableDebt: 3_000_000n, ratio: { numerator: 1n, denominator: 6n } });
    expect(proposeRatio(18_000_000n, 20_000_000n, 18_000_000n)).toEqual({ notRepayableDebt: 0n, ratio: null });
  });

  it('capped at 1/1; null when nothing bears interest (0 or below)', () => {
    expect(proposeRatio(18_000_000n, 15_000_000n, 2_000_000n).ratio).toEqual({ numerator: 1n, denominator: 1n });
    expect(proposeRatio(18_000_000n, 0n, 0n)).toEqual({ notRepayableDebt: 18_000_000n, ratio: null });
    expect(proposeRatio(18_000_000n, 0n, -100n).ratio).toBeNull();
  });
});

describe('lettingEndedProposal (rule 7)', () => {
  const loan = (overrides: Partial<Loan> = {}): Loan =>
    ({
      id: 'l0000000-0000-4000-8000-000000000115' as LoanId,
      mreRealmId: 'realm',
      status: 'ACTIVE',
      lenderPartyId: 'bank',
      borrowerPartyIds: [A],
      principalOriginal: eur('180000.00'),
      startDate: day('2027-01-01'),
      disbursementDate: null,
      maturityDate: null,
      contractNumber: null,
      acquisitionId: null,
      sourceReferences: [],
      notes: null,
      voidedAt: null,
      voidReason: null,
      createdAt: new Date('2027-01-01T00:00:00Z'),
      version: 1,
      ...overrides,
    }) as Loan;
  const principal = (bookingDate: string, amount: bigint): CountedSplit => ({
    transactionId: `tx-${bookingDate}`,
    bookingDate: day(bookingDate),
    category: 'LOAN_PRINCIPAL',
    amount,
  });
  const sale: SaleFacts = { purchasePrice: eur('250000.00'), sellerPartyIds: [A], transferDate: day(E) };
  const inputs = (splits: readonly CountedSplit[] = [], overrides: Partial<Loan> = {}, sales: readonly SaleFacts[] = [sale]): LettingEndedInputs => ({
    loan: loan(overrides),
    debt: { loan: loan(overrides), periods: [], sets: withValidUntil([set('s1', '2027-01-01', [P])]), splits, statements: [] },
    ownerships: sold,
    sales,
  });

  it('Case B: asOf defaults to E; the debt on E − 1 and the sale price beside it', () => {
    expect(lettingEndedProposal(inputs(), P, 15_000_000n, null)).toEqual({
      kind: 'ANSWER',
      answer: {
        code: 'LOAN_LETTING_ENDED_REVIEW',
        propertyReferenceId: P,
        lettingEndedOn: E,
        open: true,
        resolvedBySetId: null,
        remainingDebtAtEnd: 18_000_000n,
        salePrice: eur('250000.00'),
        proposal: { asOf: E, usableProceeds: 15_000_000n, notRepayableDebt: 3_000_000n, continuedDebt: 18_000_000n, ratio: { numerator: 1n, denominator: 6n } },
      },
    });
  });

  it('Case A on the repayment day; a later regular repayment changes neither A nor B (not 3/17)', () => {
    const splits = [principal('2028-04-10', 15_000_000n), principal('2028-05-31', 1_000_000n)];
    const a = lettingEndedProposal(inputs(splits), P, 15_000_000n, day('2028-04-10'));
    expect(a).toMatchObject({ answer: { proposal: { continuedDebt: 3_000_000n, ratio: { numerator: 1n, denominator: 1n } } } });
    const kept = [principal('2028-05-31', 1_000_000n)];
    expect(lettingEndedProposal(inputs(kept), P, 15_000_000n, null)).toMatchObject({
      answer: { proposal: { asOf: E, ratio: { numerator: 1n, denominator: 6n } } },
    });
  });

  it('asOf before E is refused; a P without an end of letting has no review', () => {
    expect(lettingEndedProposal(inputs(), P, 15_000_000n, day('2028-03-31'))).toEqual({ kind: 'AS_OF_BEFORE_LETTING_END', lettingEndedOn: E });
    expect(lettingEndedProposal(inputs(), Q, 15_000_000n, null)).toEqual({ kind: 'NO_REVIEW' });
  });

  it('a missing input: no proceeds, or a VOID Loan (no remaining debt), gives proposal null', () => {
    expect(lettingEndedProposal(inputs(), P, null, null)).toMatchObject({ answer: { remainingDebtAtEnd: 18_000_000n, proposal: null } });
    expect(lettingEndedProposal(inputs([], { status: 'VOID' }), P, 15_000_000n, null)).toMatchObject({
      answer: { remainingDebtAtEnd: null, proposal: null },
    });
  });

  it('salePrice: only a CONFIRMED sale by a borrower transferred on E, summed; null otherwise', () => {
    const other: SaleFacts = { purchasePrice: eur('100000.00'), sellerPartyIds: [B], transferDate: day(E) };
    const earlier: SaleFacts = { purchasePrice: eur('90000.00'), sellerPartyIds: [A], transferDate: day('2026-01-01') };
    const half: SaleFacts = { purchasePrice: eur('125000.00'), sellerPartyIds: [A, B], transferDate: day(E) };
    expect(lettingEndedProposal(inputs([], {}, [other, earlier]), P, null, null)).toMatchObject({ answer: { salePrice: null } });
    expect(lettingEndedProposal(inputs([], {}, [sale, half, other]), P, null, null)).toMatchObject({ answer: { salePrice: eur('375000.00') } });
  });
});
