import { describe, expect, it } from 'vitest';
import { amendFormOf, changedBy, checkAmend, checkClose, EMPTY_CLOSE_FORM, lastValid } from './loan-commands';
import { BANK, KAI, LOAN_OTHER, loan, NORA, terms } from './fixtures.test-support';

/**
 * The forms of step F4, code PR 1 (api-design.md §41 amendment of 2026-12-23, rules 2–4; tests 4–6 as pure functions):
 * the correction sends only what changed, the close names a successor only when „Umgeschuldet“, and only the last valid
 * entry is voidable. Synthetic data only.
 */

describe('Korrigieren (rule 3, test 4)', () => {
  const stored = loan({ maturityDate: '2036-01-31', notes: 'Alt' });

  it('unchanged: an empty body, nothing to send („Nichts geändert.“)', () => {
    expect(checkAmend(stored, amendFormOf(stored))).toEqual({ ok: true, body: {}, changed: [] });
  });

  it('only the changed fields; an emptied field is null, emptied sources []', () => {
    const form = { ...amendFormOf(stored), notes: '  Neu  ', maturityDate: '', sourceReferences: '' };
    expect(checkAmend(stored, form)).toEqual({
      ok: true,
      body: { maturityDate: null, sourceReferences: [], notes: 'Neu' },
      changed: ['maturityDate', 'sourceReferences', 'notes'],
    });
  });

  it('lender and borrowers in the order chosen; case of an id is no change', () => {
    const form = { ...amendFormOf(stored), lenderPartyId: BANK.toUpperCase(), borrowerPartyIds: [KAI, NORA] };
    expect(checkAmend(stored, form)).toEqual({ ok: true, body: { borrowerPartyIds: [KAI, NORA] }, changed: ['borrowerPartyIds'] });
  });

  it('the form’s own problems, nothing sent', () => {
    const form = { ...amendFormOf(stored), lenderPartyId: NORA, maturityDate: '31.01.2036', contractNumber: 'x'.repeat(101) };
    expect(checkAmend(stored, form)).toEqual({ ok: false, problems: ['LENDER_IS_BORROWER', 'MATURITY_DATE_INVALID', 'CONTRACT_NUMBER_TOO_LONG'] });
  });
});

describe('Darlehen abschließen (rule 3, test 5)', () => {
  it('„Zurückgezahlt“ never sends a successor, even one chosen before (mutation 6)', () => {
    expect(checkClose({ ...EMPTY_CLOSE_FORM, closingDate: '2030-01-31', reason: 'REPAID', refinancedByLoanId: LOAN_OTHER })).toEqual({
      ok: true,
      body: { closingDate: '2030-01-31', reason: 'REPAID' },
    });
  });

  it('„Umgeschuldet“ requires and sends the successor', () => {
    expect(checkClose({ ...EMPTY_CLOSE_FORM, closingDate: '2030-01-31', reason: 'REFINANCED' })).toEqual({ ok: false, problems: ['SUCCESSOR_MISSING'] });
    expect(checkClose({ ...EMPTY_CLOSE_FORM, closingDate: '2030-01-31', reason: 'REFINANCED', refinancedByLoanId: LOAN_OTHER })).toEqual({
      ok: true,
      body: { closingDate: '2030-01-31', reason: 'REFINANCED', refinancedByLoanId: LOAN_OTHER },
    });
  });

  it('„Sonstiges“ requires the note (trimmed, at most 500); date and reason are required', () => {
    expect(checkClose({ ...EMPTY_CLOSE_FORM, closingDate: '2030-01-31', reason: 'OTHER', closingNote: '  ' })).toEqual({
      ok: false,
      problems: ['NOTE_MISSING'],
    });
    expect(checkClose({ ...EMPTY_CLOSE_FORM, reason: 'OTHER', closingNote: 'x'.repeat(501) })).toEqual({
      ok: false,
      problems: ['CLOSING_DATE_MISSING', 'NOTE_TOO_LONG'],
    });
    expect(checkClose(EMPTY_CLOSE_FORM)).toEqual({ ok: false, problems: ['CLOSING_DATE_MISSING', 'REASON_MISSING'] });
    expect(checkClose({ ...EMPTY_CLOSE_FORM, closingDate: '2030-01-31', reason: 'OTHER', closingNote: ' Verkauf ' })).toEqual({
      ok: true,
      body: { closingDate: '2030-01-31', reason: 'OTHER', closingNote: 'Verkauf' },
    });
  });
});

describe('the last valid entry (rule 4, test 6) and „Bereits so erfasst“ (rule 1)', () => {
  it('the VALID one with the latest validFrom; a later VOID one does not count; none without a VALID one', () => {
    const first = terms({ termsId: 'a', validFrom: '2026-02-01' });
    const second = terms({ termsId: 'b', validFrom: '2031-02-01' });
    const voided = terms({ termsId: 'c', validFrom: '2033-02-01', status: 'VOID' });
    expect(lastValid([first, second, voided])?.termsId).toBe('b');
    expect(lastValid([second, first])?.termsId).toBe('b');
    expect(lastValid([voided])).toBeUndefined();
  });

  it('a command changed the row when its version moved', () => {
    expect(changedBy(3, 4)).toBe(true);
    expect(changedBy(3, 3)).toBe(false);
  });
});
