import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { acknowledgementKey, candidateOf, returnHintsOf, type MatchedInflow, type RentReturn } from './return-hint.js';

/**
 * §37.15 rules 2–3 and Frage 1 (VC-X-137; Entscheidung des Projektinhabers, 2026-12-27) on the pure function: the same
 * total and the same IBAN on both sides, the inflow at most 60 days before the return, only the newest, every
 * `CONFIRMED` reconciliation of it, and the acknowledgement that ends the hint of one pair. Synthetic data only.
 */
const IBAN = 'DE00000000000000000002';
const eur = (amount: string) => Money.of(amount, 'EUR');
const day = (d: string) => d as BusinessDate;
const ret = (over: Partial<RentReturn> = {}): RentReturn => ({
  transactionId: 'out-1',
  bookingDate: day('2027-05-05'),
  amount: eur('800.00'),
  counterpartyIban: IBAN,
  ...over,
});
const inflow = (transactionId: string, bookingDate: string, over: Partial<MatchedInflow> = {}): MatchedInflow => ({
  transactionId,
  bookingDate: day(bookingDate),
  amount: eur('800.00'),
  counterpartyIban: IBAN,
  confirmedReconciliationIds: [`rec-${transactionId}`],
  ...over,
});
const hints = (returns: readonly RentReturn[], inflows: readonly MatchedInflow[], acknowledged: readonly string[] = []) =>
  Object.fromEntries(returnHintsOf(returns, inflows, new Set(acknowledged)));

describe('a returned rent (§37.15)', () => {
  it('the same total and IBAN, the inflow before the return: its reconciliation carries the hint with the return', () => {
    expect(hints([ret()], [inflow('in-may', '2027-05-01')])).toEqual({
      'rec-in-may': { reconciliationId: 'rec-in-may', returnTransactionId: 'out-1', returnBookingDate: '2027-05-05' },
    });
  });

  it('a return without IBAN, or an inflow without IBAN, or another IBAN: no hint', () => {
    expect(hints([ret({ counterpartyIban: null })], [inflow('in', '2027-05-01')])).toEqual({});
    expect(hints([ret()], [inflow('in', '2027-05-01', { counterpartyIban: null })])).toEqual({});
    expect(hints([ret()], [inflow('in', '2027-05-01', { counterpartyIban: 'DE00000000000000000003' })])).toEqual({});
    // Both without IBAN: two unknowns are never the same account.
    expect(hints([ret({ counterpartyIban: null })], [inflow('in', '2027-05-01', { counterpartyIban: null })])).toEqual({});
  });

  it('the same IBAN and amount in three consecutive months: only the newest before the return', () => {
    const three = [inflow('in-mar', '2027-03-01'), inflow('in-may', '2027-05-01'), inflow('in-apr', '2027-04-01')];
    expect(Object.keys(hints([ret()], three))).toEqual(['rec-in-may']);
  });

  it('the same day: the larger id is the newer; an inflow after the return is never its candidate', () => {
    expect(candidateOf(ret(), [inflow('in-a', '2027-05-01'), inflow('in-b', '2027-05-01')])?.transactionId).toBe('in-b');
    expect(candidateOf(ret(), [inflow('in-a', '2027-05-01'), inflow('in-late', '2027-05-06')])?.transactionId).toBe('in-a');
    // The return's own day still counts as before it.
    expect(candidateOf(ret(), [inflow('in-same', '2027-05-05')])?.transactionId).toBe('in-same');
  });

  it('totals, not splits: a mixed inflow of 1,000.00 € returned in full carries it; 800.00 € returned against it does not', () => {
    const mixed = inflow('in-mixed', '2027-05-01', { amount: eur('1000.00') });
    expect(Object.keys(hints([ret({ amount: eur('1000.00') })], [mixed]))).toEqual(['rec-in-mixed']);
    expect(hints([ret({ amount: eur('800.00') })], [mixed])).toEqual({});
  });

  it('a cent apart: no hint', () => {
    expect(hints([ret({ amount: eur('799.99') })], [inflow('in', '2027-05-01')])).toEqual({});
    expect(hints([ret({ amount: eur('800.01') })], [inflow('in', '2027-05-01')])).toEqual({});
  });

  it('60 days before the return still counts, 61 days do not', () => {
    expect(Object.keys(hints([ret()], [inflow('in-60', '2027-03-06')]))).toEqual(['rec-in-60']);
    expect(hints([ret()], [inflow('in-61', '2027-03-05')])).toEqual({});
  });

  it('an inflow without a CONFIRMED reconciliation is no candidate, so the newest matched one before it is', () => {
    const free = inflow('in-free', '2027-05-02', { confirmedReconciliationIds: [] });
    expect(Object.keys(hints([ret()], [free, inflow('in-may', '2027-05-01')]))).toEqual(['rec-in-may']);
  });

  it('one transfer matched to two months: both reconciliations carry the hint', () => {
    expect(Object.keys(hints([ret()], [inflow('in', '2027-05-01', { confirmedReconciliationIds: ['rec-apr', 'rec-may'] })])).sort()).toEqual([
      'rec-apr',
      'rec-may',
    ]);
  });

  it('acknowledged: the hint of that pair ends, another return later gives a new one', () => {
    const may = inflow('in-may', '2027-05-01');
    expect(hints([ret()], [may], [acknowledgementKey('rec-in-may', 'out-1')])).toEqual({});
    expect(hints([ret(), ret({ transactionId: 'out-2', bookingDate: day('2027-05-20') })], [may], [acknowledgementKey('rec-in-may', 'out-1')])).toEqual({
      'rec-in-may': { reconciliationId: 'rec-in-may', returnTransactionId: 'out-2', returnBookingDate: '2027-05-20' },
    });
  });

  it('two returns reach the same reconciliation: the newer return is named', () => {
    const may = inflow('in-may', '2027-05-01');
    const older = ret({ transactionId: 'out-1', bookingDate: day('2027-05-05') });
    const newer = ret({ transactionId: 'out-2', bookingDate: day('2027-05-09') });
    expect(hints([newer, older], [may])['rec-in-may']?.returnTransactionId).toBe('out-2');
    expect(hints([older, newer], [may])['rec-in-may']?.returnTransactionId).toBe('out-2');
  });
});
