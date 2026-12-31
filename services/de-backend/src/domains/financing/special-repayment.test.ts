import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { CountedSplit } from './debt.js';
import type { Loan } from './loan.js';
import { kindOf, reconciledPlan } from './rebase.js';
import { accruedInterest, days360 } from './accrual.js';
import { periodInterest, type LoanTermsId, type SchedulePeriod } from './terms.js';

/**
 * VC-X-164 (api/financing.md §41, amendment of 2026-12-31; Entscheidung des Projektinhabers, 2026-12-31): special
 * repayments named (rule 1), and the interest of the interval with one, day-exact under 30/360 from its value date
 * (rule 3, question 1 (a)). §58O's Loan M: 120 000.00 at 3 %, 600.00 monthly from 2027-01-31. Synthetic figures only.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const loanM = {
  id: 'loan-m',
  mreRealmId: 'realm',
  status: 'ACTIVE',
  principalOriginal: eur('120000.00'),
  startDate: day('2027-01-01'),
  disbursementDate: null,
  maturityDate: null,
  closingDate: null,
  closingReason: null,
  refinancedByLoanId: null,
} as unknown as Loan;
const period = (overrides: Partial<SchedulePeriod> = {}): SchedulePeriod => ({
  id: 't1' as LoanTermsId,
  validFrom: day('2027-01-01'),
  interestRate: 3000n,
  repaymentModel: 'ANNUITY',
  scheduledPayment: eur('600.00'),
  firstPaymentDate: day('2027-01-31'),
  principalAtStart: null,
  fixedRateUntil: null,
  paymentIntervalMonths: 1,
  ...overrides,
});
const debit = (transactionId: string, bookingDate: string, interest: bigint, principal: bigint): CountedSplit[] => [
  { transactionId, bookingDate: day(bookingDate), valueDate: day(bookingDate), category: 'LOAN_INTEREST', amount: interest },
  { transactionId, bookingDate: day(bookingDate), valueDate: day(bookingDate), category: 'LOAN_PRINCIPAL', amount: principal },
];
const special = (transactionId: string, bookingDate: string, principal: bigint, valueDate: string | null = bookingDate): CountedSplit[] => [
  { transactionId, bookingDate: day(bookingDate), valueDate: valueDate === null ? null : day(valueDate), category: 'LOAN_PRINCIPAL', amount: principal },
];
const rows = (entries: readonly { paymentDate: string; interest: bigint; principal: bigint; balanceAfter: bigint }[]) =>
  entries.map((e) => [e.paymentDate, e.interest, e.principal, e.balanceAfter]);
const january = debit('m-1', '2027-01-31', 30_000n, 30_000n);

describe('VC-X-164 rule 3: the interest of the interval with a special repayment, day-exact under 30/360', () => {
  it('the example: 15 days on 119 700.00 and 15 on 114 700.00, entry 2 293.00 / 307.00 / 114 393.00, entry 3 285.98 / 314.02 / 114 078.98', () => {
    const r = reconciledPlan(loanM, [period()], [...january, ...special('m-s', '2027-02-15', 500_000n)]);
    expect(rows(r.plan.schedule.entries.slice(0, 3))).toEqual([
      ['2027-01-31', 30_000n, 30_000n, 11_970_000n],
      ['2027-02-28', 29_300n, 30_700n, 11_439_300n],
      ['2027-03-31', 28_598n, 31_402n, 11_407_898n],
    ]);
    // The contract plan (Taxation's) does not move.
    expect(rows(r.contract.schedule.entries.slice(1, 2))).toEqual([['2027-02-28', 29_925n, 30_075n, 11_939_925n]]);
  });

  it('counts from the value date, not the booking date (mutation 5: booked 2027-02-16 would give 293.42)', () => {
    const r = reconciledPlan(loanM, [period()], [...january, ...special('m-s', '2027-02-16', 500_000n, '2027-02-15')]);
    expect(r.plan.schedule.entries[1]).toMatchObject({ interest: 29_300n, principal: 30_700n, balanceAfter: 11_439_300n });
    expect(r.specialRepayments).toEqual([
      {
        transactionId: 'm-s',
        bookingDate: '2027-02-16',
        valueDate: '2027-02-15',
        amount: 500_000n,
        balanceAfter: 11_470_000n,
        flags: ['SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE'],
      },
    ]);
  });

  it("valued on an entry's date after that entry is paid: d = 0, the next entry on the reduced balance for its full interval", () => {
    const splits = [...january, ...debit('m-2', '2027-02-28', 29_925n, 30_075n), ...special('m-s', '2027-02-28', 500_000n)];
    const r = reconciledPlan(loanM, [period()], splits);
    expect(rows(r.plan.schedule.entries.slice(1, 3))).toEqual([
      ['2027-02-28', 29_925n, 30_075n, 11_939_925n],
      ['2027-03-31', 28_600n, 31_400n, 11_408_525n],
    ]);
  });

  it('two in one interval: three segments of 10 days each (119 700.00, 117 700.00, 114 700.00), entry 2 293.42', () => {
    const splits = [...january, ...special('s-1', '2027-02-10', 200_000n), ...special('s-2', '2027-02-20', 300_000n)];
    const r = reconciledPlan(loanM, [period()], splits);
    expect(r.plan.schedule.entries[1]).toMatchObject({ interest: 29_342n, principal: 30_658n, balanceAfter: 11_439_342n });
    expect(r.specialRepayments.map((s) => [s.transactionId, s.balanceAfter])).toEqual([
      ['s-1', 11_770_000n],
      ['s-2', 11_470_000n],
    ]);
  });

  it("before the first entry: within the first entry's own interval back from it (16 days on 120 000.00, 14 on 115 000.00)", () => {
    const r = reconciledPlan(loanM, [period()], special('s-0', '2027-01-16', 500_000n));
    expect(r.plan.schedule.entries[0]).toMatchObject({ paymentDate: '2027-01-31', interest: 29_417n, principal: 30_583n, balanceAfter: 11_469_417n });
  });

  it('question 12: booked before an entry, valued after it: that entry on the old debt, the next from the value date (2 days on 119 399.25, 28 on 114 399.25)', () => {
    // Booked 2027-02-27, valued 2027-03-02, the entry of 2027-02-28 between (debited on its date as planned).
    const splits = [...january, ...special('m-s', '2027-02-27', 500_000n, '2027-03-02'), ...debit('m-2', '2027-02-28', 29_925n, 30_075n)];
    const r = reconciledPlan(loanM, [period()], splits);
    expect(rows(r.plan.schedule.entries.slice(1, 3))).toEqual([
      ['2027-02-28', 29_925n, 30_075n, 11_939_925n],
      // (11 939 925 × 2 + 11 439 925 × 28) × 3 % / 360 = 286.8314… → 286.83; by the booking date it would be 286.00.
      ['2027-03-31', 28_683n, 31_317n, 11_408_608n],
    ]);
    // January's debit, then the special repayment, which supersedes February's debit (the same restart point).
    expect(r.rebases.map((x) => [x.kind, x.entryNumber])).toEqual([
      ['INSTALMENT', 1],
      ['SPECIAL_REPAYMENT', 2],
    ]);
  });

  it('question 12: valued before an entry, booked after it: that entry from the value date (27 days on 119 700.00, 3 on 114 700.00)', () => {
    // Valued 2027-02-27, booked 2027-03-01; the entry of 2027-02-28 debited on its date with the day-exact plan's figures.
    const splits = [...january, ...debit('m-2', '2027-02-28', 29_800n, 30_200n), ...special('m-s', '2027-03-01', 500_000n, '2027-02-27')];
    const r = reconciledPlan(loanM, [period()], splits);
    expect(rows(r.plan.schedule.entries.slice(1, 3))).toEqual([
      // (11 970 000 × 27 + 11 470 000 × 3) × 3 % / 360 = 298.00.
      ['2027-02-28', 29_800n, 30_200n, 11_439_800n],
      // From the actual 114 398.00 after both: 285.995 → 286.00.
      ['2027-03-31', 28_600n, 31_400n, 11_408_400n],
    ]);
    // No deviation: the booked debit is the plan's entry.
    expect(r.deviations.size).toBe(0);
    expect(r.rebases.map((x) => [x.kind, x.entryNumber])).toEqual([
      ['SPECIAL_REPAYMENT', 1],
      ['INSTALMENT', 2],
    ]);
  });

  it("a regular debit of the entry before, booked after a special repayment in the interval: the segments stay, lower by the debit's principal", () => {
    // January's debit booked late on 2027-02-10, a special repayment valued 2027-02-05 before it.
    const splits = [...special('m-s', '2027-02-05', 500_000n), ...debit('m-1', '2027-02-10', 30_000n, 30_000n)];
    const r = reconciledPlan(loanM, [period()], splits);
    // (11 970 000 × 5 + 11 470 000 × 25) × 3 % / 360 = 288.8333… → 288.83.
    expect(r.plan.schedule.entries[1]).toMatchObject({ interest: 28_883n, principal: 31_117n, balanceAfter: 11_438_883n });
  });

  it('quarterly (paymentIntervalMonths 3): D = 90, valued 45 days into the first interval', () => {
    const quarterly = [period({ scheduledPayment: eur('1800.00'), firstPaymentDate: day('2027-03-31'), paymentIntervalMonths: 3 })];
    const r = reconciledPlan(loanM, quarterly, special('s-q', '2027-02-15', 500_000n));
    expect(r.plan.schedule.entries[0]).toMatchObject({ interest: 88_125n, principal: 91_875n, balanceAfter: 11_408_125n });
  });

  it('half-yearly and yearly: the same rule with D = 180 and 360', () => {
    for (const [months, payment, first, valued] of [
      [6, '3600.00', '2027-06-30', '2027-03-31'],
      [12, '7200.00', '2027-12-31', '2027-06-30'],
    ] as const) {
      const terms = [period({ scheduledPayment: eur(payment), firstPaymentDate: day(first), paymentIntervalMonths: months })];
      const r = reconciledPlan(loanM, terms, special('s', valued, 500_000n));
      // Half the interval on 120 000.00, half on 115 000.00.
      const expected = (12_000_000n * BigInt(15 * months) + 11_500_000n * BigInt(15 * months)) * 3000n;
      expect(r.plan.schedule.entries[0]?.interest).toBe((2n * expected + 36_000_000n) / 72_000_000n);
    }
  });

  it('a special repayment that pays the Loan off: the plan ends PAID_OFF, the row shows 0.00', () => {
    const r = reconciledPlan(loanM, [period()], [...january, ...special('s-all', '2027-02-10', 11_970_000n)]);
    expect(r.plan.schedule.summary.endReason).toBe('PAID_OFF');
    expect(r.specialRepayments[0]?.balanceAfter).toBe(0n);
  });
});

describe('VC-X-164: accruedInterest and days360', () => {
  it('without segments exactly periodInterest; rounded once, half up', () => {
    for (const months of [1, 3, 6, 12]) expect(accruedInterest([], 11_939_925n, 3000n, months)).toBe(periodInterest(11_939_925n, 3000n, months));
    // 149.625 + 143.375 = 293.00 exactly; a per-segment rounding would give 149.63 + 143.38 = 293.01.
    expect(accruedInterest([{ balance: 11_970_000n, days: 15 }], 11_470_000n, 3000n, 1)).toBe(29_300n);
  });

  it('the German 30/360: the 31st and the last of February are day 30 (mutation 6: actual days differ)', () => {
    expect(days360(day('2027-01-31'), day('2027-02-15'))).toBe(15);
    expect(days360(day('2027-01-31'), day('2027-02-28'))).toBe(30);
    expect(days360(day('2028-01-31'), day('2028-02-29'))).toBe(30);
    expect(days360(day('2028-01-31'), day('2028-02-28'))).toBe(28);
    expect(days360(day('2027-03-31'), day('2027-04-30'))).toBe(30);
    expect(days360(day('2027-01-31'), day('2027-03-01'))).toBe(31);
    expect(days360(day('2026-12-31'), day('2027-01-16'))).toBe(16);
  });
});

describe('VC-X-164 rule 1 and the flags of a special repayment', () => {
  it('principal only is SPECIAL_REPAYMENT, anything with an interest split INSTALMENT (mutation 1)', () => {
    expect(kindOf({ regular: false })).toBe('SPECIAL_REPAYMENT');
    expect(kindOf({ regular: true })).toBe('INSTALMENT');
    const r = reconciledPlan(loanM, [period()], [...january, ...debit('m-2', '2027-02-28', 10_000n, 0n), ...special('s', '2027-04-15', 100n)]);
    expect(r.specialRepayments.map((s) => s.transactionId)).toEqual(['s']);
    expect(r.rebases.map((x) => [x.transactionId, x.kind])).toEqual([
      ['m-1', 'INSTALMENT'],
      ['m-2', 'INSTALMENT'],
      ['s', 'SPECIAL_REPAYMENT'],
    ]);
  });

  it('VALUE_DATE_MISSING without a value date: the booking date stands in (question 11, proposal)', () => {
    const r = reconciledPlan(loanM, [period()], [...january, ...special('m-s', '2027-02-15', 500_000n, null)]);
    expect(r.specialRepayments[0]).toMatchObject({ valueDate: '2027-02-15', flags: ['SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE', 'VALUE_DATE_MISSING'] });
    expect(r.plan.schedule.entries[1]).toMatchObject({ interest: 29_300n });
  });

  it("PRINCIPAL_ONLY_ON_DUE_DATE: principal only, its amount the plan's payment of the nearest entry (question 6)", () => {
    const r = reconciledPlan(loanM, [period()], [...january, ...special('m-0', '2027-02-27', 60_000n)]);
    expect(r.specialRepayments[0]?.flags).toEqual(['SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE', 'PRINCIPAL_ONLY_ON_DUE_DATE']);
    const other = reconciledPlan(loanM, [period()], [...january, ...special('m-0', '2027-02-27', 59_999n)]);
    expect(other.specialRepayments[0]?.flags).toEqual(['SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE']);
  });

  it('without a special repayment nothing moves: no rows, the rebased plan the contract plan after on-plan debits', () => {
    const splits = [...january, ...debit('m-2', '2027-02-28', 29_925n, 30_075n)];
    const r = reconciledPlan(loanM, [period()], splits);
    expect(r.specialRepayments).toEqual([]);
    expect(r.plan.schedule).toEqual(r.contract.schedule);
  });
});
