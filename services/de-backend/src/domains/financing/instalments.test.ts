import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { CountedSplit } from './debt.js';
import { instalmentsInYear } from './instalments.js';
import type { Loan } from './loan.js';
import { loanSchedule, type LoanTermsId, type SchedulePeriod } from './terms.js';

/**
 * §58Y Part C (VC-X-99 P9; Entscheidung des Projektinhabers, 2026-12-13 and 2026-12-14): the interest instalments of a
 * year against the plan, with the test cases the owner named (periods over the year change, due dates near
 * 22.12./10.01.) and the tie of question 9. Each plan is built by the schedule itself. Synthetic figures only.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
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
const loan = { principalOriginal: eur('120000.00'), maturityDate: null, status: 'ACTIVE', closingDate: null } as unknown as Loan;
const entriesOf = (...periods: SchedulePeriod[]) => loanSchedule(loan, periods).entries;
let next = 0;
const debit = (bookingDate: string, category: CountedSplit['category'] = 'LOAN_INTEREST', transactionId = `t-${++next}`): CountedSplit => ({
  transactionId,
  bookingDate: day(bookingDate),
  category,
  amount: 100n,
});
const quarterly = period({ scheduledPayment: eur('1800.00'), paymentIntervalMonths: 3 });
const monthlyDays = (year: number, dayOfMonth: string) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}-${dayOfMonth}`);

describe('instalmentsInYear (§58Y Part C)', () => {
  it('a quarterly period across the year change: four in 2027, the debit of 2028-01-31 in 2028, a debit two days late in its year', () => {
    const entries = entriesOf(quarterly);
    const splits = ['2027-01-31', '2027-05-02', '2027-07-31', '2027-11-02', '2028-01-31'].map((d) => debit(d));
    expect(instalmentsInYear(entries, [quarterly], splits, 2027, day('2028-06-30'))).toEqual({
      status: 'AS_PLANNED',
      paymentIntervalMonths: 3,
      expected: 4,
      booked: 4,
      missing: [],
      extra: [],
      ambiguous: [],
      asOf: '2028-06-30',
    });
  });

  it('three for four: FEWER_THAN_PLANNED with the missing date; five for four: MORE_THAN_PLANNED with the second Transaction', () => {
    const entries = entriesOf(quarterly);
    const three = ['2027-01-31', '2027-04-30', '2027-07-31'].map((d) => debit(d));
    expect(instalmentsInYear(entries, [quarterly], three, 2027, day('2028-06-30'))).toMatchObject({
      status: 'FEWER_THAN_PLANNED',
      expected: 4,
      booked: 3,
      missing: ['2027-10-31'],
    });
    const five = [...['2027-01-31', '2027-04-30', '2027-07-31', '2027-10-31'].map((d) => debit(d)), debit('2027-08-02', 'LOAN_INTEREST', 't-dup')];
    expect(instalmentsInYear(entries, [quarterly], five, 2027, day('2028-06-30'))).toMatchObject({
      status: 'MORE_THAN_PLANNED',
      expected: 4,
      booked: 4,
      extra: [{ paymentDate: '2027-07-31', transactionIds: ['t-dup'] }],
    });
  });

  it('due 31 December, debited 2 January: counted in the old year, and not one too many in the new', () => {
    const entries = entriesOf(period());
    const splits = [
      ...monthlyDays(2027, '28')
        .slice(0, 11)
        .map((d) => debit(d)),
      debit('2028-01-02'),
      debit('2028-01-31'),
    ];
    expect(instalmentsInYear(entries, [period()], splits, 2027, day('2028-02-15'))).toMatchObject({ status: 'AS_PLANNED', expected: 12, booked: 12 });
    expect(instalmentsInYear(entries, [period()], splits, 2028, day('2028-02-15'))).toMatchObject({ status: 'AS_PLANNED', expected: 1, booked: 1 });
  });

  it('due 1 January, debited 30 December: counted in the new year', () => {
    const p = period({ firstPaymentDate: day('2027-01-01') });
    const splits = [...monthlyDays(2027, '01').map((d) => debit(d)), debit('2027-12-30')];
    const entries = entriesOf(p);
    expect(instalmentsInYear(entries, [p], splits, 2027, day('2028-03-01'))).toMatchObject({ status: 'AS_PLANNED', expected: 12, booked: 12 });
    expect(instalmentsInYear(entries, [p], splits, 2028, day('2028-01-15'))).toMatchObject({ status: 'AS_PLANNED', expected: 1, booked: 1 });
  });

  it('due 22 December, debited 10 January: matched to January by distance, December missing in the old year, January twice in the new', () => {
    const p = period({ firstPaymentDate: day('2027-01-22') });
    const entries = entriesOf(p);
    const splits = [
      ...monthlyDays(2027, '22')
        .slice(0, 11)
        .map((d) => debit(d)),
      debit('2028-01-10', 'LOAN_INTEREST', 't-late'),
      debit('2028-01-22', 'LOAN_INTEREST', 't-jan'),
    ];
    expect(instalmentsInYear(entries, [p], splits, 2027, day('2028-02-28'))).toMatchObject({ status: 'FEWER_THAN_PLANNED', missing: ['2027-12-22'] });
    expect(instalmentsInYear(entries, [p], splits, 2028, day('2028-02-28'))).toMatchObject({
      status: 'FEWER_AND_MORE',
      missing: ['2028-02-22'],
      extra: [{ paymentDate: '2028-01-22', transactionIds: ['t-jan'] }],
    });
  });

  it('question 9 as decided: a booking exactly between two instalments is matched to neither and shows the doubt case', () => {
    const entries = entriesOf(period());
    const splits = [debit('2027-01-31'), debit('2027-02-28'), debit('2027-04-15', 'LOAN_INTEREST', 't-mid')];
    // 2027-04-15 lies 15 days after 2027-03-31 and 15 days before 2027-04-30.
    expect(instalmentsInYear(entries, [period()], splits, 2027, day('2027-05-15'))).toEqual({
      status: 'FEWER_AND_MORE',
      paymentIntervalMonths: 1,
      expected: 4,
      booked: 2,
      missing: ['2027-03-31', '2027-04-30'],
      extra: [],
      ambiguous: [{ transactionId: 't-mid', bookingDate: '2027-04-15', paymentDates: ['2027-03-31', '2027-04-30'] }],
      asOf: '2027-05-15',
    });
  });

  it('yearly: a year before the first entry expects 0 and stays AS_PLANNED with a debit, which counts in the next year', () => {
    const p = period({ scheduledPayment: eur('7200.00'), firstPaymentDate: day('2028-06-30'), paymentIntervalMonths: 12 });
    const entries = entriesOf(p);
    const splits = [debit('2027-12-20')];
    expect(instalmentsInYear(entries, [p], splits, 2027, day('2028-07-31'))).toMatchObject({
      status: 'AS_PLANNED',
      paymentIntervalMonths: 12,
      expected: 0,
      booked: 0,
    });
    expect(instalmentsInYear(entries, [p], splits, 2028, day('2028-07-31'))).toMatchObject({ status: 'AS_PLANNED', expected: 1, booked: 1 });
    expect(instalmentsInYear(entries, [p], [...splits, debit('2028-06-30')], 2028, day('2028-07-31'))).toMatchObject({ status: 'MORE_THAN_PLANNED' });
  });

  it('booked ahead of asOf counts; not yet booked and not yet due is not expected', () => {
    const entries = entriesOf(period());
    const eleven = monthlyDays(2027, '28')
      .slice(0, 11)
      .map((d) => debit(d));
    expect(instalmentsInYear(entries, [period()], [...eleven, debit('2027-12-30')], 2027, day('2027-12-30'))).toMatchObject({
      status: 'AS_PLANNED',
      expected: 12,
      booked: 12,
    });
    expect(instalmentsInYear(entries, [period()], eleven, 2027, day('2027-12-30'))).toMatchObject({ status: 'AS_PLANNED', expected: 11, booked: 11 });
  });

  it('a Transaction with two interest splits counts once; a principal-only Transaction counts nowhere', () => {
    const entries = entriesOf(quarterly);
    const splits = [debit('2027-01-31', 'LOAN_INTEREST', 't-a'), debit('2027-01-31', 'LOAN_INTEREST', 't-a'), debit('2027-04-30', 'LOAN_PRINCIPAL', 't-p')];
    expect(instalmentsInYear(entries, [quarterly], splits, 2027, day('2027-05-31'))).toMatchObject({
      status: 'FEWER_THAN_PLANNED',
      expected: 2,
      booked: 1,
      missing: ['2027-04-30'],
      extra: [],
    });
  });

  it('a terms change in the year: each entry by its own period, the interval of the last one', () => {
    const later = period({
      id: 't2' as LoanTermsId,
      validFrom: day('2027-07-01'),
      firstPaymentDate: day('2027-09-30'),
      scheduledPayment: eur('1800.00'),
      paymentIntervalMonths: 3,
    });
    const entries = entriesOf(period(), later);
    const dates = entries.filter((e) => e.paymentDate.startsWith('2027')).map((e) => e.paymentDate);
    expect(dates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-09-30', '2027-12-30']);
    expect(
      instalmentsInYear(
        entries,
        [period(), later],
        dates.map((d) => debit(d)),
        2027,
        day('2028-03-01'),
      ),
    ).toMatchObject({
      status: 'AS_PLANNED',
      paymentIntervalMonths: 3,
      expected: 8,
    });
  });

  it('NO_SCHEDULE without a plan or after its end; a future year expects 0', () => {
    expect(instalmentsInYear([], [], [debit('2027-01-31')], 2027, day('2027-06-30'))).toEqual({
      status: 'NO_SCHEDULE',
      paymentIntervalMonths: null,
      expected: 0,
      booked: 0,
      missing: [],
      extra: [],
      ambiguous: [],
      asOf: '2027-06-30',
    });
    const short = period({ scheduledPayment: eur('60000.00') });
    const entries = entriesOf(short);
    expect(entries.at(-1)?.paymentDate).toBe('2027-03-31');
    expect(instalmentsInYear(entries, [short], [], 2028, day('2028-06-30')).status).toBe('NO_SCHEDULE');
    expect(instalmentsInYear(entriesOf(period()), [period()], [], 2030, day('2028-06-30'))).toMatchObject({ status: 'AS_PLANNED', expected: 0 });
  });
});
