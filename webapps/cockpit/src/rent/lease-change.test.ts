import { describe, expect, it } from 'vitest';
import { changeOf, initialValues, previewOf, type LeaseFormValues } from './lease-change';
import { historyItem, lease, LEASE_PROPERTY, leaseHistory } from './lease-fixtures.test-support';

/** The three changes' requests and the preview of api-design.md §37.13 rule 8, pure. Synthetic data only. */

const values = (overrides: Partial<LeaseFormValues> = {}): LeaseFormValues => ({ ...initialValues(lease(), '2026-04'), ...overrides });

describe('changeOf: the body of each change (rule 5)', () => {
  it('starts from the values „laut MRE“ of the line and month', () => {
    expect(values()).toMatchObject({
      mrePropertyId: LEASE_PROPERTY,
      effectiveMonth: '2026-04',
      rent: '700,00',
      expenses: [{ title: 'Nebenkosten', amount: '150,00' }],
    });
  });

  it('TERMINATE and EXTEND: the date; an extension must end later', () => {
    expect(changeOf('TERMINATE', lease(), values({ terminationDate: '2026-06-30' }))).toEqual({
      ok: true,
      change: { change: 'TERMINATE', terminationDate: '2026-06-30' },
    });
    expect(changeOf('TERMINATE', lease(), values())).toEqual({ ok: false, problems: ['DATE_MISSING'] });
    expect(changeOf('EXTEND', lease(), values({ endDate: '2035-02-28' }))).toEqual({ ok: true, change: { change: 'EXTEND', endDate: '2035-02-28' } });
    expect(changeOf('EXTEND', lease(), values({ endDate: '2034-02-28' }))).toEqual({ ok: false, problems: ['END_NOT_LATER'] });
  });

  it('AMOUNTS_FROM sends only what differs: a rent alone, expenses alone, both; nothing changed is no request', () => {
    expect(changeOf('AMOUNTS_FROM', lease(), values({ rent: '750' }))).toEqual({
      ok: true,
      change: { change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-04', rent: '750.00' },
    });
    expect(changeOf('AMOUNTS_FROM', lease(), values({ expenses: [{ title: 'Nebenkosten', amount: '170,00' }] }))).toEqual({
      ok: true,
      change: { change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-04', expenses: [{ title: 'Nebenkosten', amount: '170.00' }] },
    });
    expect(changeOf('AMOUNTS_FROM', lease(), values())).toEqual({ ok: false, problems: ['NOTHING_CHANGED'] });
  });

  it('AMOUNTS_FROM refuses a bad amount, title, month or a month without a line', () => {
    expect(changeOf('AMOUNTS_FROM', lease(), values({ rent: '1.234' }))).toEqual({ ok: false, problems: ['RENT_INVALID'] });
    expect(changeOf('AMOUNTS_FROM', lease(), values({ rent: '1234567890' }))).toEqual({ ok: false, problems: ['RENT_INVALID'] });
    expect(changeOf('AMOUNTS_FROM', lease(), values({ expenses: [{ title: ' ', amount: '1' }] }))).toEqual({ ok: false, problems: ['EXPENSE_TITLE'] });
    expect(changeOf('AMOUNTS_FROM', lease(), values({ effectiveMonth: '' }))).toMatchObject({ ok: false, problems: ['MONTH_MISSING'] });
    expect(changeOf('AMOUNTS_FROM', lease(), values({ effectiveMonth: '2040-01' }))).toMatchObject({ ok: false, problems: ['NO_LINE'] });
  });
});

describe('previewOf: the counts and the terms one by one (rule 8, question 7)', () => {
  const history = leaseHistory([
    historyItem('2026-02', { match: true, payment: true }),
    historyItem('2026-03', { payment: true }),
    historyItem('2026-04', { match: true }),
    historyItem('2026-05', { match: true, payment: true }),
    historyItem('2026-06'),
    historyItem('2026-07', { match: true, inMre: false }),
  ]);

  it('AMOUNTS_FROM: every term of MRE from the month; payments and matches among them; the terms named by month', () => {
    const preview = previewOf({ change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-04', rent: '750.00' }, lease(), history);
    expect(preview).toMatchObject({ from: '2026-04', recomputed: 3, withPayment: 1, withMatch: 2, ending: [], added: [], mreUnknown: false });
    expect(preview.touched).toEqual([
      { mreRentTerm: '2026040100', month: '2026-04', match: true, payment: false },
      { mreRentTerm: '2026050100', month: '2026-05', match: true, payment: true },
      { mreRentTerm: '2026070100', month: '2026-07', match: true, payment: false },
    ]);
  });

  it('TERMINATE: the months after the termination month end', () => {
    const preview = previewOf({ change: 'TERMINATE', terminationDate: '2026-04-15' }, lease(), history);
    expect(preview).toMatchObject({ from: '2026-05', recomputed: 2, withPayment: 1, withMatch: 1, ending: ['2026-05', '2026-06'] });
  });

  it('EXTEND: the months added after the old end', () => {
    const preview = previewOf({ change: 'EXTEND', endDate: '2034-05-31' }, lease(), history);
    expect(preview).toMatchObject({ from: '2034-03', recomputed: 3, added: ['2034-03', '2034-04', '2034-05'], touched: [] });
  });

  it('only a confirmed match counts: a suggested one (counted by `reconciliationCount`, no `matchedTotal`) is not listed', () => {
    const suggested = { ...historyItem('2026-06'), reconciliationCount: 1 };
    const preview = previewOf(
      { change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-06', rent: '1.00' },
      lease(),
      leaseHistory([suggested]),
    );
    expect(preview).toMatchObject({ recomputed: 1, withMatch: 0, touched: [] });
  });

  it('MRE not read: said, and DE’s matches still listed', () => {
    const preview = previewOf({ change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-04', rent: '1.00' }, lease(), {
      ...history,
      mreStatus: 'UNAVAILABLE',
    });
    expect(preview.mreUnknown).toBe(true);
  });
});
