import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { depositRefusalText, depositRowState, flagText } from '../ui/deposits/deposit-labels';
import {
  amendDepositFormOf,
  checkAmendDeposit,
  checkCloseDeposit,
  checkCreateDeposit,
  emptyCreateDepositForm,
  expectedOf,
  EMPTY_CLOSE_DEPOSIT_FORM,
} from './deposit-draft';
import { readDepositListParams, toDepositApiQuery, toDepositSearch } from './deposit-list-params';
import { deposit, HOLDING, TENANT_A } from './fixtures.test-support';

/** Money texts carry a non-breaking space before „€“. */
const plain = (text: string | undefined) => text?.replace(/\u00a0/g, ' ');

/** „Kautionen“ without the browser (VC-X-125 rules 2, 4, 5; tests 1, 3, 4, 5). Synthetic data only. */

describe('the list parameters (rule 2, test 1)', () => {
  it('without a status the request asks for ACTIVE,CLOSED; the URL keeps only what was chosen', () => {
    const params = readDepositListParams('?state=EXPECTED&mreTenantId=t1&unbekannt=x');
    expect(toDepositApiQuery(params)).toEqual({ state: 'EXPECTED', status: 'ACTIVE,CLOSED', mreTenantId: 't1', page: '1', pageSize: '50' });
    expect(toDepositSearch(params)).toBe('?state=EXPECTED&mreTenantId=t1');
  });

  it('VOID only on request: a status in the URL is sent as it is', () => {
    expect(toDepositApiQuery(readDepositListParams('?status=VOID'))['status']).toBe('VOID');
    expect(toDepositApiQuery(readDepositListParams(`?holdingFinancialAccountId=${HOLDING}&page=2`))).toMatchObject({
      holdingFinancialAccountId: HOLDING,
      page: '2',
    });
  });
});

describe('the create draft (rule 4, test 3)', () => {
  it('an empty Erwartet sends no expectedAmount; account and notes only when given; Verzinst always', () => {
    const checked = checkCreateDeposit(emptyCreateDepositForm(TENANT_A));
    expect(checked).toEqual({ ok: true, body: { mreTenantId: TENANT_A, interestBearing: true } });
  });

  it('a typed amount in German, the account and the notes are sent', () => {
    const checked = checkCreateDeposit({
      mreTenantId: TENANT_A,
      expected: '1.500,50',
      holdingFinancialAccountId: HOLDING,
      interestBearing: false,
      notes: ' Notiz ',
    });
    expect(checked).toEqual({
      ok: true,
      body: {
        mreTenantId: TENANT_A,
        expectedAmount: { amount: '1500.50', currency: 'EUR' },
        holdingFinancialAccountId: HOLDING,
        interestBearing: false,
        notes: 'Notiz',
      },
    });
  });

  it('refuses a missing Tenant, a word, zero, a minus and too long notes', () => {
    expect(checkCreateDeposit(emptyCreateDepositForm())).toEqual({ ok: false, problems: ['TENANT_MISSING'] });
    expect(expectedOf('abc')).toBe('EXPECTED_INVALID');
    expect(expectedOf('0,00')).toBe('EXPECTED_NOT_POSITIVE');
    expect(expectedOf('-5')).toBe('EXPECTED_NOT_POSITIVE');
    expect(expectedOf('  ')).toBeUndefined();
    expect(checkCreateDeposit({ ...emptyCreateDepositForm(TENANT_A), notes: 'x'.repeat(2001) })).toEqual({ ok: false, problems: ['NOTES_TOO_LONG'] });
  });
});

describe('the amend draft (rule 5, test 5)', () => {
  it('only changed fields are sent; the same amount in another spelling is no change', () => {
    const before = deposit({ holdingFinancialAccountId: HOLDING, notes: 'alt' });
    const form = amendDepositFormOf(before);
    expect(form.expected).toBe('1.500,00');
    expect(checkAmendDeposit(before, { ...form, expected: '1500' })).toEqual({ ok: true, body: {}, changed: [] });
    expect(checkAmendDeposit(before, { ...form, expected: '1600', holdingFinancialAccountId: '', notes: '' })).toEqual({
      ok: true,
      body: { expectedAmount: { amount: '1600.00', currency: 'EUR' }, holdingFinancialAccountId: null, notes: null },
      changed: ['expected', 'holdingFinancialAccountId', 'notes'],
    });
    expect(checkAmendDeposit(before, { ...form, interestBearing: false })).toEqual({
      ok: true,
      body: { interestBearing: false },
      changed: ['interestBearing'],
    });
    expect(checkAmendDeposit(before, { ...form, expected: '' })).toEqual({ ok: false, problems: ['EXPECTED_MISSING'] });
  });

  it('a CLOSED deposit compares and sends its notes only', () => {
    const closed = deposit({ status: 'CLOSED' });
    const form = { ...amendDepositFormOf(closed), expected: '9,99', interestBearing: false };
    expect(checkAmendDeposit(closed, form)).toEqual({ ok: true, body: {}, changed: [] });
    expect(checkAmendDeposit(closed, { ...form, notes: 'Neu' })).toEqual({ ok: true, body: { notes: 'Neu' }, changed: ['notes'] });
  });
});

describe('the close draft (rule 5, test 4)', () => {
  it('the note is required for „Einbehalten“ and „Sonstiges“, optional for „Zurückgezahlt“', () => {
    expect(checkCloseDeposit(EMPTY_CLOSE_DEPOSIT_FORM)).toEqual({ ok: false, problems: ['CLOSING_DATE_MISSING', 'REASON_MISSING'] });
    expect(checkCloseDeposit({ closingDate: '2026-12-31', reason: 'RETURNED', closingNote: '' })).toEqual({
      ok: true,
      body: { closingDate: '2026-12-31', reason: 'RETURNED' },
    });
    for (const reason of ['RETAINED', 'OTHER'] as const) {
      expect(checkCloseDeposit({ closingDate: '2026-12-31', reason, closingNote: ' ' })).toEqual({ ok: false, problems: ['NOTE_MISSING'] });
    }
    expect(checkCloseDeposit({ closingDate: '2026-12-31', reason: 'RETAINED', closingNote: 'Schaden' })).toEqual({
      ok: true,
      body: { closingDate: '2026-12-31', reason: 'RETAINED', closingNote: 'Schaden' },
    });
    expect(checkCloseDeposit({ closingDate: '2026-12-31', reason: 'OTHER', closingNote: 'x'.repeat(501) })).toEqual({ ok: false, problems: ['NOTE_TOO_LONG'] });
  });
});

describe('the texts (rules 2, 3, 5)', () => {
  it('a VOID deposit reads „Ungültig“, never its state (mutation 2)', () => {
    expect(depositRowState(deposit({ status: 'VOID', state: 'EXPECTED' })).text).toBe('Ungültig');
    expect(depositRowState(deposit({ state: 'PARTIALLY_RECEIVED' })).text).toBe('Teilweise erhalten');
    expect(depositRowState({ status: 'ACTIVE', state: 'SOMETHING_NEW' }).text).toBe('Unbekannter Zustand (SOMETHING_NEW)');
  });

  it('every flag names its amounts; an unknown flag is named, never dropped', () => {
    expect(
      plain(flagText('HELD_CHANGED_AFTER_CLOSING', { heldAtClosing: { amount: '0.00', currency: 'EUR' }, held: { amount: '-20.00', currency: 'EUR' } })),
    ).toContain('beim Abschluss 0,00 €, jetzt -20,00 €');
    expect(flagText('toString', {})).toBe('Hinweis toString');
  });

  it('the refusals of rule 4 and 5 by status and reason, never the English message', () => {
    const conflict = (reason: string, details: Record<string, unknown> = {}) => new ApiError(409, 'CONFLICT', 'English', { reason, ...details });
    expect(plain(depositRefusalText(conflict('DEPOSIT_STILL_HELD', { held: { amount: '300.00', currency: 'EUR' } }), 'Nicht abgeschlossen'))).toBe(
      'Nicht abgeschlossen. Gehalten: 300,00 €. Zurückgezahlt geht erst, wenn nichts mehr gehalten wird.',
    );
    expect(depositRefusalText(conflict('UNCONFIRMED_CASH', { transactionIds: ['a', 'b'] }), 'Nicht abgeschlossen')).toContain(
      'Zuerst diese Buchungen bestätigen oder die Zuordnung aufheben.',
    );
    expect(depositRefusalText(conflict('DEPOSIT_CLOSED'), 'Nicht ungültig gesetzt')).toContain('Erst wiedereröffnen.');
    expect(depositRefusalText(new ApiError(503, 'EXTERNAL_SYSTEM_ERROR', 'MRE down'), 'Keine Kaution angelegt')).toBe(
      'Keine Kaution angelegt. MRE ist gerade nicht erreichbar. Es wurde nichts angelegt.',
    );
    expect(depositRefusalText(conflict('SOMETHING_NEW'), 'X')).toBe('X: Der Vorgang wurde abgelehnt (SOMETHING_NEW). Bitte die Seite neu laden.');
  });
});
