import { describe, expect, it } from 'vitest';
import { Money, type BusinessDate } from '../../shared/index.js';
import { suggestPairs, type SuggestionCandidate, type SuggestionInput, type SuggestionTerm } from './suggestion.js';

/**
 * Reproduction of #615 (VC-X-136, spec PR B2; Anweisung des Projektinhabers, 2026-12-26, Grundsatz 1): a rent that
 * arrives in the month after is suggested to that month, also when the purpose text names the right one. The cases
 * marked `it.fails` show today's wrong answer and pass while it lasts; the code PR of VC-X-136 turns them into `it`.
 * Synthetic data only.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const X = '6512f0c2a1b2c3d4e5f60a01';
const IBAN = 'DE00000000000000000001';
const term = (mreRentTerm: string): SuggestionTerm => ({ mreTenantId: X, mreRentTerm, openAmount: eur('800.00'), inWindow: true });
const tx = (bookingDate: string, description: string | null): SuggestionCandidate => ({
  transactionId: 't1',
  bookingDate: bookingDate as BusinessDate,
  available: eur('800.00'),
  counterpartyIban: IBAN,
  description,
});
const run = (description: string | null) =>
  suggestPairs({
    terms: [term('2027010100'), term('2027020100')],
    candidates: [tx('2027-02-02', description)],
    handled: [],
    open: [],
    history: [{ mreTenantId: X, counterpartyIban: IBAN }],
  } satisfies SuggestionInput).map((s) => `${s.mreRentTerm}:${s.confidence}`);

describe('a late rent (#615), January and February 2027 open, paid on 2 February 2027', () => {
  it('today: an empty purpose text → February, HIGH', () => {
    expect(run(null)).toEqual(['2027020100:HIGH']);
  });

  it('today: „Miete Januar 2027“ → February, HIGH; the named month is outside February’s window and is ignored', () => {
    expect(run('Miete Januar 2027')).toEqual(['2027020100:HIGH']);
  });

  it.fails('expected (B2): „Miete Januar 2027“ names exactly one open month, which wins, also outside the window', () => {
    expect(run('Miete Januar 2027')).toEqual(['2027010100:HIGH']);
  });

  it.fails('expected (B2): no month named while an older month of the same tenant is open → at most MEDIUM', () => {
    expect(run(null)).toEqual(['2027020100:MEDIUM']);
  });
});
