import { describe, expect, it } from 'vitest';
import { instalmentHintText } from './InstalmentHint';

/** §58Y Part C rule 6 and ui-guide §6.8 (Entscheidung des Projektinhabers, 2026-12-14, questions 8 and 9). */
const base = { paymentIntervalMonths: 3, expected: 4, booked: 4, missing: [], extra: [], ambiguous: [], asOf: '2028-01-15' };

describe('instalmentHintText', () => {
  it('nothing when as planned or without a plan', () => {
    expect(instalmentHintText({ ...base, status: 'AS_PLANNED' })).toBeUndefined();
    expect(instalmentHintText({ ...base, status: 'NO_SCHEDULE', paymentIntervalMonths: null, expected: 0, booked: 0 })).toBeUndefined();
  });

  it('the two texts of the spec: three of four, five for four', () => {
    expect(instalmentHintText({ ...base, status: 'FEWER_THAN_PLANNED', booked: 3, missing: ['2027-10-31'] })).toBe(
      'Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.',
    );
    expect(instalmentHintText({ ...base, status: 'MORE_THAN_PLANNED', extra: [{ paymentDate: '2027-07-31', transactionIds: ['t-5'] }] })).toBe(
      'Zinsraten: 5 für 4 laut Plan gebucht (doppelt: 31.07.2027). Bitte prüfen.',
    );
  });

  it('the doubt case of question 9 names both dates', () => {
    expect(
      instalmentHintText({
        ...base,
        status: 'FEWER_AND_MORE',
        paymentIntervalMonths: 1,
        booked: 2,
        missing: ['2027-03-31', '2027-04-30'],
        ambiguous: [{ transactionId: 't-mid', bookingDate: '2027-04-15', paymentDates: ['2027-03-31', '2027-04-30'] }],
      }),
    ).toBe('Zinsraten: 3 für 4 laut Plan gebucht (fehlt: 31.03.2027, 30.04.2027; unklar: 15.04.2027 zwischen 31.03.2027 und 30.04.2027). Bitte prüfen.');
  });
});
