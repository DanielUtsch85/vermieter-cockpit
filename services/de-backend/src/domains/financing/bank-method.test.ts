import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { periodInterest, scheduleOf, type LoanTermsId, type SchedulePeriod } from './terms.js';

/**
 * The interest method of the Loan schedule (§41.4, §58O rule 4) against the way a bank's repayment plan computes
 * (Entscheidung des Projektinhabers, 2026-12-31, #93): monthly interest = balance of the month before × nominal rate ÷ 12
 * (30/360), rounded half up to the cent every month; principal = payment − interest; a year's figures are the sums of
 * its months. Synthetic numbers only (250,000.00 EUR, 4.170 %, payment 2,500.00 EUR), never values from a real plan.
 */
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');

const period: SchedulePeriod = {
  id: 't1' as LoanTermsId,
  validFrom: day('2027-01-01'),
  interestRate: 4170n,
  repaymentModel: 'ANNUITY',
  scheduledPayment: eur('2500.00'),
  firstPaymentDate: day('2027-01-15'),
  principalAtStart: null,
  fixedRateUntil: null,
  paymentIntervalMonths: 1,
};
const plan = () => scheduleOf(eur('250000.00'), null, [period]).entries;

describe('the bank method: 30/360, rounded to the cent every month (#93)', () => {
  it('the first 24 months, row for row (cents)', () => {
    expect(
      plan()
        .slice(0, 24)
        .map((e) => [e.number, e.paymentDate, e.balanceBefore, e.interest, e.principal, e.payment, e.balanceAfter]),
    ).toEqual([
      [1, '2027-01-15', 25_000_000n, 86_875n, 163_125n, 250_000n, 24_836_875n],
      [2, '2027-02-15', 24_836_875n, 86_308n, 163_692n, 250_000n, 24_673_183n],
      [3, '2027-03-15', 24_673_183n, 85_739n, 164_261n, 250_000n, 24_508_922n],
      [4, '2027-04-15', 24_508_922n, 85_169n, 164_831n, 250_000n, 24_344_091n],
      [5, '2027-05-15', 24_344_091n, 84_596n, 165_404n, 250_000n, 24_178_687n],
      [6, '2027-06-15', 24_178_687n, 84_021n, 165_979n, 250_000n, 24_012_708n],
      [7, '2027-07-15', 24_012_708n, 83_444n, 166_556n, 250_000n, 23_846_152n],
      [8, '2027-08-15', 23_846_152n, 82_865n, 167_135n, 250_000n, 23_679_017n],
      [9, '2027-09-15', 23_679_017n, 82_285n, 167_715n, 250_000n, 23_511_302n],
      [10, '2027-10-15', 23_511_302n, 81_702n, 168_298n, 250_000n, 23_343_004n],
      [11, '2027-11-15', 23_343_004n, 81_117n, 168_883n, 250_000n, 23_174_121n],
      [12, '2027-12-15', 23_174_121n, 80_530n, 169_470n, 250_000n, 23_004_651n],
      [13, '2028-01-15', 23_004_651n, 79_941n, 170_059n, 250_000n, 22_834_592n],
      [14, '2028-02-15', 22_834_592n, 79_350n, 170_650n, 250_000n, 22_663_942n],
      [15, '2028-03-15', 22_663_942n, 78_757n, 171_243n, 250_000n, 22_492_699n],
      [16, '2028-04-15', 22_492_699n, 78_162n, 171_838n, 250_000n, 22_320_861n],
      [17, '2028-05-15', 22_320_861n, 77_565n, 172_435n, 250_000n, 22_148_426n],
      [18, '2028-06-15', 22_148_426n, 76_966n, 173_034n, 250_000n, 21_975_392n],
      [19, '2028-07-15', 21_975_392n, 76_364n, 173_636n, 250_000n, 21_801_756n],
      [20, '2028-08-15', 21_801_756n, 75_761n, 174_239n, 250_000n, 21_627_517n],
      [21, '2028-09-15', 21_627_517n, 75_156n, 174_844n, 250_000n, 21_452_673n],
      [22, '2028-10-15', 21_452_673n, 74_548n, 175_452n, 250_000n, 21_277_221n],
      [23, '2028-11-15', 21_277_221n, 73_938n, 176_062n, 250_000n, 21_101_159n],
      [24, '2028-12-15', 21_101_159n, 73_327n, 176_673n, 250_000n, 20_924_486n],
    ]);
  });

  it('30/360: every month is a twelfth of the year, whatever its days (February as January)', () => {
    const [jan, feb] = plan();
    expect(jan?.interest).toBe(86_875n); // 250,000.00 × 4.170 % ÷ 12 = 868.75 exactly; 31 days actual/365 would give 885.41
    expect(feb?.interest).toBe(86_308n); // 248,368.75 × 4.170 % ÷ 12 = 863.0814…
  });

  it('rounded to the cent every month on its own (month 4: 851.6850395 → 851.69)', () => {
    expect(plan()[3]?.interest).toBe(85_169n);
  });

  it('exactly half a cent rounds up (kaufmännisch), never down or to even', () => {
    // 600.00 × 4.170 % ÷ 12 = 2.085 exactly; half down and half to even would give 2.08.
    expect(periodInterest(60_000n, 4170n, 1)).toBe(209n);
    // 1,400.00 × 4.170 % ÷ 12 = 4.865 exactly; half down would give 4.86, half to even 4.86.
    expect(periodInterest(140_000n, 4170n, 1)).toBe(487n);
    // 100.00 × 4.170 % ÷ 12 = 0.3475: the next cent, 0.35, whatever the method for halves.
    expect(periodInterest(10_000n, 4170n, 1)).toBe(35n);
  });

  it("a year's interest and principal are the sums of its months", () => {
    const year = (y: string) => plan().filter((e) => e.paymentDate.startsWith(y));
    const sum = (entries: ReturnType<typeof plan>, key: 'interest' | 'principal') => entries.reduce((s, e) => s + e[key], 0n);
    expect([sum(year('2027'), 'interest'), sum(year('2027'), 'principal'), year('2027').at(-1)?.balanceAfter]).toEqual([1_004_651n, 1_995_349n, 23_004_651n]);
    expect([sum(year('2028'), 'interest'), sum(year('2028'), 'principal'), year('2028').at(-1)?.balanceAfter]).toEqual([919_835n, 2_080_165n, 20_924_486n]);
    // Truncating every month instead would give 10,046.45 in 2027: the per-month rounding is what the figures pin.
  });
});
