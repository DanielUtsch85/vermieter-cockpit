import { describe, expect, it } from 'vitest';
import type { BusinessDate } from '../../shared/index.js';
import { allocationFingerprint, isWhollyOutsideLetting, type AllocationRequest, type LoanAllocationSet, type LoanAllocationSetId } from './allocation.js';
import { borrowerHoldsOn, checkLettingEnded, lettingEndedOn, lettingEndsOf, type Tenure } from './letting-end.js';
import { withValidUntil } from './terms.js';

/** §58V amendment of 2026-12-22, rule 5 and rule 3 (VC-X-115): the end of letting, pure. Synthetic ids and dates only. */
const day = (value: string) => value as BusinessDate;
const A = 'party-a';
const B = 'party-b';
const C = 'party-c';
const P = 'pr-1';
const Q = 'pr-2';
const tenure = (ownerPartyId: string, from: string, until: string | null, status = 'VALID'): Tenure => ({
  ownerPartyId,
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
  status,
});
const set = (id: string, validFrom: string, properties: readonly string[]): LoanAllocationSet => ({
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
});

describe('lettingEndedOn (rule 5)', () => {
  it('the first day on which no borrower holds P, after a day on which one did', () => {
    // The spec's example: A sells all of P, the buyer's transfer 2028-04-01, so A's Ownership ends 2028-03-31.
    const owners = [tenure(A, '2026-01-01', '2028-03-31'), tenure(C, '2028-04-01', null)];
    expect(lettingEndedOn([A], owners, P)).toBe('2028-04-01');
    expect(lettingEndsOf([A], owners, P)).toEqual(['2028-04-01']);
  });

  it('a partial sale is no end: a borrower keeping any share keeps P let (decided question 3)', () => {
    const owners = [tenure(A, '2026-01-01', '2028-03-31'), tenure(A, '2028-04-01', null), tenure(C, '2028-04-01', null)];
    expect(lettingEndedOn([A], owners, P)).toBeNull();
  });

  it('a non-borrower selling gives no end; a Loan whose borrowers never held P has none', () => {
    const owners = [tenure(A, '2026-01-01', null), tenure(B, '2026-01-01', '2028-03-31'), tenure(C, '2028-04-01', null)];
    expect(lettingEndedOn([A], owners, P)).toBeNull();
    expect(lettingEndedOn([C], [tenure(B, '2026-01-01', '2028-03-31')], P)).toBeNull();
  });

  it('two borrowers: the end is the day after the last of them leaves; a VOID Ownership counts nowhere', () => {
    const owners = [tenure(A, '2026-01-01', '2028-03-31'), tenure(B, '2026-01-01', '2028-06-30'), tenure(B, '2026-01-01', '2029-12-31', 'VOID')];
    expect(lettingEndedOn([A, B], owners, P)).toBe('2028-07-01');
    // Only A borrows: A's own end, whatever B (a co-owner without the Loan) does.
    expect(lettingEndedOn([A], owners, P)).toBe('2028-04-01');
  });

  it('adjacent tenures of borrowers are one; only with a VALID set covering E − 1 that names P', () => {
    const owners = [tenure(A, '2026-01-01', '2027-06-30'), tenure(B, '2027-07-01', '2028-03-31')];
    expect(lettingEndsOf([A, B], owners, P)).toEqual(['2028-04-01']);
    const sets = withValidUntil([set('s1', '2027-01-01', [P]), set('s2', '2028-01-01', [Q])]);
    // The set covering 2028-03-31 names Q only: no end of letting of P for this Loan.
    expect(lettingEndedOn([A, B], owners, P, sets)).toBeNull();
    expect(lettingEndedOn([A, B], owners, P, withValidUntil([set('s1', '2027-01-01', [P, Q])]))).toBe('2028-04-01');
    expect(borrowerHoldsOn([A, B], owners, day('2027-07-01'))).toBe(true);
    expect(borrowerHoldsOn([A, B], owners, day('2028-04-01'))).toBe(false);
  });
});

describe('checkLettingEnded (rule 3)', () => {
  const sets = withValidUntil([set('s1', '2027-01-01', [P])]);
  const sold = [tenure(A, '2026-01-01', '2028-03-31'), tenure(C, '2028-04-01', null)];

  it('accepted from E and after; refused on E − 1 with the date', () => {
    expect(checkLettingEnded([A], sold, P, sets, day('2028-04-01'))).toBeUndefined();
    expect(checkLettingEnded([A], sold, P, sets, day('2029-01-01'))).toBeUndefined();
    expect(checkLettingEnded([A], sold, P, sets, day('2028-03-31'))).toEqual({ lettingEndedOn: '2028-04-01' });
  });

  it('refused with null where DE knows no end; a borrower holding P again on validFrom keeps it let', () => {
    expect(checkLettingEnded([A], [tenure(A, '2026-01-01', null)], P, sets, day('2028-04-01'))).toEqual({ lettingEndedOn: null });
    const again = [...sold, tenure(A, '2028-09-01', null)];
    expect(checkLettingEnded([A], again, P, sets, day('2028-10-01'))).toEqual({ lettingEndedOn: null });
    expect(checkLettingEnded([A], again, P, sets, day('2028-05-01'))).toBeUndefined();
  });
});

describe('a set wholly outside letting and the fingerprint', () => {
  it('isWhollyOutsideLetting: no entry and the part 1/1 only', () => {
    expect(isWhollyOutsideLetting({ allocations: [], outsideLetting: { share: { numerator: 1n, denominator: 1n } } })).toBe(true);
    expect(isWhollyOutsideLetting({ allocations: [], outsideLetting: null })).toBe(false);
    expect(isWhollyOutsideLetting({ allocations: set('x', '2027-01-01', [P]).allocations, outsideLetting: null })).toBe(false);
  });

  it('lettingEnd enters the fingerprint only when given, so every earlier request keeps its fingerprint', () => {
    const request: AllocationRequest = {
      validFrom: day('2028-04-01'),
      basis: 'MANUAL',
      allocations: [],
      notes: null,
      outsideLetting: { numerator: 1n, denominator: 1n },
      useEvidence: ['Notarvertrag (synthetisch)'],
    };
    const plain = allocationFingerprint('loan', request);
    expect(allocationFingerprint('loan', { ...request, lettingEnd: null })).toBe(plain);
    expect(allocationFingerprint('loan', { ...request, lettingEnd: 'SELF_USE' })).not.toBe(plain);
    expect(allocationFingerprint('loan', { ...request, lettingEnd: 'SELF_USE' })).toBe(`${plain.slice(0, -1)},["lettingEnd","SELF_USE"]]`);
  });
});
