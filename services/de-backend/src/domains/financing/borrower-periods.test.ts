import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { LoanAllocationSet, LoanAllocationSetId } from './allocation.js';
import {
  borrowerChangeFingerprint,
  borrowersOn,
  everyBorrowerOf,
  historyOf,
  periodOn,
  planBorrowerChange,
  planVoidBorrowerChange,
  withPeriodEnds,
  type BorrowerHistory,
  type LoanBorrowerPeriod,
} from './borrower-periods.js';
import { borrowerHoldsOn, checkLettingEnded, lettingEndedOn, type Tenure } from './letting-end.js';
import { lettingEndedProposal, lettingEndedReviews, type LettingEndedInputs } from './letting-ended-review.js';
import type { Loan, LoanId } from './loan.js';
import { withValidUntil } from './terms.js';

/**
 * VC-X-149 (`financing.md` "Amendment of 2027-01-01: a dated history of a Loan's borrowers"; Entscheidung des
 * Projektinhabers, 2027-01-02, questions 1–4 as proposed), pure: the periods and their derived ends, the plans of rules 3
 * and 4 in their order, the borrowers valid on a day, and rule 7's scan of the end of letting with the borrowers of each
 * day (edge case 3, decided question 4). Synthetic ids, dates and figures only.
 */
const day = (value: string) => value as BusinessDate;
const [A, B, C, BANK] = ['party-a', 'party-b', 'party-c', 'party-bank'];
const P = 'pr-1';
const loan = (o: Partial<Loan> = {}): Loan => ({
  id: 'loan-1' as LoanId,
  mreRealmId: 'realm',
  status: 'ACTIVE',
  lenderPartyId: BANK,
  borrowerPartyIds: [A, B],
  principalOriginal: Money.of('100000.00', 'EUR'),
  startDate: day('2024-03-01'),
  disbursementDate: day('2024-04-01'),
  maturityDate: null,
  contractNumber: null,
  acquisitionId: null,
  sourceReferences: [],
  notes: null,
  voidedAt: null,
  voidReason: null,
  closingDate: null,
  closingReason: null,
  refinancedByLoanId: null,
  closingNote: null,
  createdAt: new Date('2024-03-01T10:00:00Z'),
  version: 1,
  ...o,
});
let seq = 0;
const period = (validFrom: string, borrowerPartyIds: readonly string[], o: Partial<LoanBorrowerPeriod> = {}): LoanBorrowerPeriod => ({
  id: `period-${++seq}`,
  loanId: 'loan-1',
  status: 'VALID',
  validFrom: day(validFrom),
  borrowerPartyIds,
  reason: validFrom === '2024-03-01' ? null : 'Entlassung aus der Mithaft (synthetisch)',
  createdAt: new Date(`2026-01-01T00:00:${String(seq).padStart(2, '0')}Z`),
  voidedAt: null,
  voidReason: null,
  version: 1,
  ...o,
});
const tenure = (ownerPartyId: string, from: string, until: string | null): Tenure => ({
  ownerPartyId,
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
  status: 'VALID',
});
const set = (id: string, validFrom: string, properties: readonly string[]): LoanAllocationSet => ({
  id: id as LoanAllocationSetId,
  loanId: 'loan-1',
  mreRealmId: 'realm',
  status: 'VALID',
  validFrom: day(validFrom),
  basis: 'MANUAL',
  allocations: properties.map((p) => ({ propertyReferenceId: p, share: { numerator: 1n, denominator: 1n }, acquisitionId: null })),
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  version: 1,
});
const request = (validFrom: string, borrowerPartyIds: readonly string[]) => ({
  validFrom: day(validFrom),
  borrowerPartyIds,
  reason: 'Schuldnerwechsel (synthetisch)',
});

describe('the periods (rules 1 and 4)', () => {
  it('ordered by validFrom, then createdAt; validUntil the day before the next VALID period; a VOID one has none and is skipped', () => {
    const first = period('2024-03-01', [A, B]);
    const voided = period('2025-01-01', [A], { status: 'VOID', voidedAt: new Date(), voidReason: 'falsch erfasst' });
    const second = period('2025-07-01', [A]);
    const views = withPeriodEnds([second, voided, first]);
    expect(views.map((p) => [p.id, p.validFrom, p.validUntil])).toEqual([
      [first.id, '2024-03-01', '2025-06-30'],
      [voided.id, '2025-01-01', null],
      [second.id, '2025-07-01', null],
    ]);
    // ?asOf= before, on and after the change, and before the Loan's startDate (no period).
    expect([periodOn(views, day('2025-06-30'))?.id, periodOn(views, day('2025-07-01'))?.id, periodOn(views, day('2030-01-01'))?.id]).toEqual([
      first.id,
      second.id,
      second.id,
    ]);
    expect(periodOn(views, day('2024-02-29'))).toBeNull();
  });

  it('the borrowers valid on a day: the latest VALID period from before it; the first also before startDate; a plain list for every date', () => {
    const history = historyOf([period('2025-07-01', [A]), period('2024-03-01', [A, B]), period('2025-01-01', [C], { status: 'VOID' })]);
    expect(history.periods.map((p) => p.validFrom)).toEqual(['2024-03-01', '2025-07-01']);
    expect(['2020-01-01', '2025-06-30', '2025-07-01', '2030-01-01'].map((d) => borrowersOn(history, day(d)))).toEqual([[A, B], [A, B], [A], [A]]);
    expect(borrowersOn([B, A], day('2025-07-01'))).toEqual([B, A]);
    expect(everyBorrowerOf(history)).toEqual([A, B]);
  });
});

describe('planBorrowerChange (rule 3: 400 → LOAN_NOT_ACTIVE → NOT_APPENDED → UNCHANGED, then the new Parties)', () => {
  const valid = [period('2024-03-01', [A, B])];

  it('the lender at the borrower’s position first, even on a CLOSED Loan; then the status', () => {
    expect(planBorrowerChange(loan({ status: 'CLOSED' }), valid, request('2025-07-01', [A, BANK]))).toEqual({
      kind: 'INVALID',
      errors: [{ field: 'borrowerPartyIds.1', code: 'LENDER_IS_BORROWER' }],
    });
    expect(planBorrowerChange(loan({ status: 'CLOSED' }), valid, request('2024-03-01', [A, B]))).toEqual({ kind: 'LOAN_NOT_ACTIVE', status: 'CLOSED' });
  });

  it('not after the latest VALID period’s start (startDate for the first, not debtFrom): NOT_APPENDED before UNCHANGED', () => {
    expect(planBorrowerChange(loan(), valid, request('2024-03-01', [A, B]))).toEqual({ kind: 'BORROWER_CHANGE_NOT_APPENDED', lastValidFrom: '2024-03-01' });
    expect(planBorrowerChange(loan(), valid, request('2024-02-01', [A]))).toEqual({ kind: 'BORROWER_CHANGE_NOT_APPENDED', lastValidFrom: '2024-03-01' });
    // Between startDate and the disbursement: appended (the history starts at startDate).
    expect(planBorrowerChange(loan(), valid, request('2024-03-02', [A]))).toEqual({ kind: 'APPEND', newPartyIds: [] });
  });

  it('the same set of borrowers in another order is UNCHANGED; a change back to an earlier list is allowed (edge case 4)', () => {
    expect(planBorrowerChange(loan(), valid, request('2025-07-01', [B, A]))).toEqual({ kind: 'BORROWERS_UNCHANGED' });
    const three = [...valid, period('2025-07-01', [A])];
    expect(planBorrowerChange(loan({ borrowerPartyIds: [A] }), three, request('2026-01-01', [A, B]))).toEqual({ kind: 'APPEND', newPartyIds: [B] });
    expect(planBorrowerChange(loan(), valid, request('2025-07-01', [C, A]))).toEqual({ kind: 'APPEND', newPartyIds: [C] });
  });

  it('the fingerprint is the Loan and the normalised body', () => {
    const r = request('2025-07-01', [A]);
    expect(borrowerChangeFingerprint('loan-1', r)).toBe(borrowerChangeFingerprint('loan-1', { ...r }));
    expect(borrowerChangeFingerprint('loan-1', r)).not.toBe(borrowerChangeFingerprint('loan-2', r));
    expect(borrowerChangeFingerprint('loan-1', r)).not.toBe(borrowerChangeFingerprint('loan-1', { ...r, reason: 'anders' }));
  });
});

describe('planVoidBorrowerChange (rule 4: VOID no-op → LOAN_NOT_ACTIVE → NOT_LAST → FIRST)', () => {
  const first = period('2024-03-01', [A, B]);
  const second = period('2025-07-01', [A]);
  const third = period('2026-01-01', [A, C]);

  it('the latest change returns the mirror to the period before', () => {
    expect(planVoidBorrowerChange(loan(), third, [first, second, third])).toEqual({ kind: 'VOID', restored: [A] });
  });

  it('the order of the refusals', () => {
    const voided = period('2025-01-01', [C], { status: 'VOID' });
    expect(planVoidBorrowerChange(loan({ status: 'VOID' }), voided, [first, voided])).toEqual({ kind: 'UNCHANGED' });
    expect(planVoidBorrowerChange(loan({ status: 'CLOSED' }), second, [first, second, third])).toEqual({ kind: 'LOAN_NOT_ACTIVE', status: 'CLOSED' });
    expect(planVoidBorrowerChange(loan(), second, [first, second, third])).toEqual({ kind: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: third.id });
    expect(planVoidBorrowerChange(loan(), first, [first, second])).toEqual({ kind: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: second.id });
    expect(planVoidBorrowerChange(loan(), first, [first])).toEqual({ kind: 'FIRST_BORROWER_PERIOD' });
  });
});

describe('rule 7: the end of letting scans each day with the borrowers of that day (decided question 4)', () => {
  // P owned by A throughout; C (A's spouse) owns nothing of P.
  const owners = [tenure(A, '2024-01-01', null)];
  const sets = withValidUntil([set('s1', '2024-03-01', [P])]);
  const history: BorrowerHistory = {
    periods: [
      { validFrom: day('2024-03-01'), borrowerPartyIds: [A] },
      { validFrom: day('2025-07-01'), borrowerPartyIds: [C] },
    ],
  };

  it('edge case 3: a change to a borrower who owns nothing makes validFrom an end of letting E; the plain list knows none', () => {
    expect(lettingEndedOn(history, owners, P, sets)).toBe('2025-07-01');
    expect([lettingEndedOn([A], owners, P, sets), lettingEndedOn([A, C], owners, P, sets)]).toEqual([null, null]);
    expect([borrowerHoldsOn(history, owners, day('2025-06-30')), borrowerHoldsOn(history, owners, day('2025-07-01'))]).toEqual([true, false]);
    // The review opens from E (held open until a set from E is recorded) and rule 3's check accepts a set from E.
    expect(lettingEndedReviews(history, sets, new Map([[P, owners]]))).toEqual([
      { code: 'LOAN_LETTING_ENDED_REVIEW', propertyReferenceId: P, lettingEndedOn: '2025-07-01', open: true, resolvedBySetId: null },
    ]);
    expect(checkLettingEnded(history, owners, P, sets, day('2025-07-01'))).toBeUndefined();
    expect(checkLettingEnded(history, owners, P, sets, day('2025-06-30'))).toEqual({ lettingEndedOn: '2025-07-01' });
  });

  it('a change between two owning borrowers is no end: the tenures meet on the change day', () => {
    const both = [tenure(A, '2024-01-01', null), tenure(B, '2024-01-01', null)];
    const toB: BorrowerHistory = {
      periods: [
        { validFrom: day('2024-03-01'), borrowerPartyIds: [A] },
        { validFrom: day('2025-07-01'), borrowerPartyIds: [B] },
      ],
    };
    expect(lettingEndedOn(toB, both, P, sets)).toBeNull();
    // A sold on 2025-06-30 to B; the change to B from 2025-07-01: still let, no end.
    expect(lettingEndedOn(toB, [tenure(A, '2024-01-01', '2025-06-30'), tenure(B, '2025-07-01', null)], P, sets)).toBeNull();
  });

  it('salePrice counts the sellers among the borrowers of the period valid on E − 1', () => {
    const sold = [tenure(A, '2024-01-01', '2025-09-30'), tenure(C, '2025-10-01', null)];
    // A, then A and B from 2025-05-01: A sells on E = 2025-10-01; the sale counts (A is a borrower on E − 1).
    const inputs = (h: BorrowerHistory): LettingEndedInputs => ({
      loan: loan({ borrowerPartyIds: [C] }),
      borrowers: h,
      debt: { loan: loan(), periods: [], sets, splits: [], statements: [] },
      ownerships: new Map([[P, sold]]),
      sales: [{ purchasePrice: Money.of('300000.00', 'EUR'), sellerPartyIds: [A], transferDate: day('2025-10-01') }],
    });
    const onEve: BorrowerHistory = {
      periods: [
        { validFrom: day('2024-03-01'), borrowerPartyIds: [A] },
        { validFrom: day('2025-05-01'), borrowerPartyIds: [A, B] },
      ],
    };
    const answer = lettingEndedProposal(inputs(onEve), P, null, null);
    expect(answer.kind === 'ANSWER' ? [answer.answer.lettingEndedOn, answer.answer.salePrice?.amount] : answer.kind).toEqual(['2025-10-01', '300000.00']);
  });
});
