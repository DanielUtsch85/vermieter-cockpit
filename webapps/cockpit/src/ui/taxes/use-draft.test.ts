import { describe, expect, it } from 'vitest';
import { checkUseDraft, draftOfUncovered, emptyPeriod, type UseDraft } from './use-draft';

/**
 * The draft of „Nutzung angeben“ (taxation.md §58ZA, VC-X-134 code PR 2): the body only from what the form shows, the
 * amounts exact (18 digits, never a Number), the REDUCED_RENT inputs only on that use. Synthetic data only.
 */

const reduced = (overrides: Partial<ReturnType<typeof emptyPeriod>> = {}) => ({
  ...emptyPeriod('2025-01-01', '2025-12-31'),
  use: 'REDUCED_RENT',
  agreedRent: '123.456.789.012.345.678,90',
  agreedRentEvidence: ' Vertrag \n\n',
  localRent: '999999999999999999,99',
  localRentBasis: 'MIETDATENBANK',
  localRentEvidence: 'Datenbank',
  ...overrides,
});
const draft = (...periods: UseDraft['periods']): UseDraft => ({ periods, notes: '' });

describe('checkUseDraft', () => {
  it('18-digit rents exactly, evidence trimmed by line, no forecast keys without a forecast', () => {
    expect(checkUseDraft(2025, draft(reduced())).body).toEqual({
      year: 2025,
      periods: [
        {
          from: '2025-01-01',
          until: '2025-12-31',
          use: 'REDUCED_RENT',
          agreedRent: { amount: '123456789012345678.90', currency: 'EUR' },
          agreedRentEvidence: ['Vertrag'],
          localRent: { amount: '999999999999999999.99', currency: 'EUR' },
          localRentBasis: 'MIETDATENBANK',
          localRentEvidence: ['Datenbank'],
        },
      ],
    });
  });

  it('a hidden REDUCED_RENT input is never sent on another use', () => {
    expect(checkUseDraft(2025, draft(reduced({ use: 'OWN_USE_OR_FREE', forecast: 'NEGATIVE' }))).body).toEqual({
      year: 2025,
      periods: [{ from: '2025-01-01', until: '2025-12-31', use: 'OWN_USE_OR_FREE' }],
    });
  });

  it('a 19-digit rent or a bad date is a problem, no body', () => {
    const check = checkUseDraft(2025, draft(reduced({ agreedRent: '1234567890123456789,00', until: '31.12.2025' })));
    expect(check.body).toBeUndefined();
    expect(check.invalid.get(0)).toEqual(new Set(['until', 'agreedRent']));
  });

  it('one empty period per uncovered run, or one empty period', () => {
    expect(draftOfUncovered([{ from: '2025-01-01', until: '2025-03-31' }]).periods).toEqual([emptyPeriod('2025-01-01', '2025-03-31')]);
    expect(draftOfUncovered([]).periods).toEqual([emptyPeriod()]);
  });
});
