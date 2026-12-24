import type { AmendSecurityDepositInputDto, CloseSecurityDepositInputDto, CreateSecurityDepositInputDto, SecurityDepositDto } from '../api/security-deposits';
import type { DraftResult } from '../financing/loan-draft';
import { formatDecimal } from '../format/money';
import { decimalToCents, parseAmountInput } from '../transactions/split-amount';

/**
 * The forms of the area „Kautionen“ (api-design.md §47 amendment of 2026-12-23, VC-X-125 rules 4 and 5) as pure
 * functions: what the form itself can know is checked here; the rules against the stored deposit and its cash
 * (`DEPOSIT_EXISTS`, `DEPOSIT_STILL_HELD`, `UNCONFIRMED_CASH`, …) are the backend's and come back as refusals. No amount
 * is computed: received money never comes from a form (ui-guide.md §6.9), only the expected amount is typed.
 */

export const MAX_DEPOSIT_NOTES = 2000;
export const MAX_CLOSING_NOTE = 500;

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type AmountProblem = 'EXPECTED_INVALID' | 'EXPECTED_NOT_POSITIVE';

/** An amount typed in German; `undefined` for an empty field. */
export function expectedOf(text: string): { readonly amount: string; readonly cents: string } | AmountProblem | undefined {
  if (text.trim() === '') return undefined;
  const parsed = parseAmountInput(text);
  if (!parsed.ok) return parsed.problem === 'NEGATIVE' ? 'EXPECTED_NOT_POSITIVE' : 'EXPECTED_INVALID';
  if (parsed.cents === '0') return 'EXPECTED_NOT_POSITIVE';
  return { amount: parsed.amount, cents: parsed.cents };
}

/* ------------------------------------------------------------------ Kaution anlegen (rule 4) */

export interface CreateDepositForm {
  readonly mreTenantId: string;
  /** Empty: the backend takes MRE's `guaranty` (decided question 4). */
  readonly expected: string;
  /** `''`: no Kautionskonto. */
  readonly holdingFinancialAccountId: string;
  readonly interestBearing: boolean;
  readonly notes: string;
}

export const emptyCreateDepositForm = (mreTenantId = ''): CreateDepositForm => ({
  mreTenantId,
  expected: '',
  holdingFinancialAccountId: '',
  interestBearing: true,
  notes: '',
});

export type CreateDepositProblem = 'TENANT_MISSING' | AmountProblem | 'NOTES_TOO_LONG';

export function checkCreateDeposit(form: CreateDepositForm): DraftResult<CreateSecurityDepositInputDto, CreateDepositProblem> {
  const problems: CreateDepositProblem[] = [];
  if (form.mreTenantId === '') problems.push('TENANT_MISSING');
  const expected = expectedOf(form.expected);
  if (typeof expected === 'string') problems.push(expected);
  if (form.notes.trim().length > MAX_DEPOSIT_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  const notes = form.notes.trim();
  const body: CreateSecurityDepositInputDto = {
    mreTenantId: form.mreTenantId,
    interestBearing: form.interestBearing,
    ...(typeof expected === 'object' ? { expectedAmount: { amount: expected.amount, currency: 'EUR' } } : {}),
    ...(form.holdingFinancialAccountId === '' ? {} : { holdingFinancialAccountId: form.holdingFinancialAccountId }),
    ...(notes === '' ? {} : { notes }),
  };
  return { ok: true, body };
}

/* ------------------------------------------------------------------ Korrigieren (rule 5) */

export interface AmendDepositForm {
  readonly expected: string;
  readonly holdingFinancialAccountId: string;
  readonly interestBearing: boolean;
  readonly notes: string;
}

export const amendDepositFormOf = (deposit: SecurityDepositDto): AmendDepositForm => ({
  // German, as typed (`500,00`): the form reads it back with parseAmountInput.
  expected: formatDecimal(deposit.expectedAmount.amount) ?? deposit.expectedAmount.amount,
  holdingFinancialAccountId: deposit.holdingFinancialAccountId ?? '',
  interestBearing: deposit.interestBearing,
  notes: deposit.notes ?? '',
});

export type AmendDepositField = 'expected' | 'holdingFinancialAccountId' | 'interestBearing' | 'notes';
export type AmendDepositProblem = 'EXPECTED_MISSING' | AmountProblem | 'NOTES_TOO_LONG';

export type AmendDepositResult =
  | { readonly ok: true; readonly body: AmendSecurityDepositInputDto; readonly changed: readonly AmendDepositField[] }
  | { readonly ok: false; readonly problems: readonly AmendDepositProblem[] };

/**
 * Only the changed fields are sent; an emptied Kautionskonto or Notizen is `null` (clears). A `CLOSED` deposit takes only
 * its notes (§47.1): the other fields are not compared, whatever the form holds.
 */
export function checkAmendDeposit(deposit: SecurityDepositDto, form: AmendDepositForm): AmendDepositResult {
  const notesOnly = deposit.status === 'CLOSED';
  const problems: AmendDepositProblem[] = [];
  const expected = notesOnly ? undefined : expectedOf(form.expected);
  if (!notesOnly && form.expected.trim() === '') problems.push('EXPECTED_MISSING');
  if (typeof expected === 'string') problems.push(expected);
  if (form.notes.trim().length > MAX_DEPOSIT_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };
  const body: { -readonly [K in keyof AmendSecurityDepositInputDto]: AmendSecurityDepositInputDto[K] } = {};
  const changed: AmendDepositField[] = [];
  if (!notesOnly) {
    if (typeof expected === 'object' && expected.cents !== decimalToCents(deposit.expectedAmount.amount)) {
      body.expectedAmount = { amount: expected.amount, currency: 'EUR' };
      changed.push('expected');
    }
    const account = form.holdingFinancialAccountId === '' ? null : form.holdingFinancialAccountId;
    const stored = deposit.holdingFinancialAccountId;
    if ((account === null) !== (stored === null) || (account !== null && stored !== null && !same(account, stored))) {
      body.holdingFinancialAccountId = account;
      changed.push('holdingFinancialAccountId');
    }
    if (form.interestBearing !== deposit.interestBearing) {
      body.interestBearing = form.interestBearing;
      changed.push('interestBearing');
    }
  }
  const notes = form.notes.trim() === '' ? null : form.notes.trim();
  if (notes !== (deposit.notes ?? null)) {
    body.notes = notes;
    changed.push('notes');
  }
  return { ok: true, body, changed };
}

/* ------------------------------------------------------------------ Kaution abschließen (rule 5) */

export const DEPOSIT_CLOSING_REASONS = ['RETURNED', 'RETAINED', 'OTHER'] as const;
export type DepositClosingReason = (typeof DEPOSIT_CLOSING_REASONS)[number];

export interface CloseDepositForm {
  readonly closingDate: string;
  readonly reason: DepositClosingReason | '';
  readonly closingNote: string;
}

export const EMPTY_CLOSE_DEPOSIT_FORM: CloseDepositForm = { closingDate: '', reason: '', closingNote: '' };

export type CloseDepositProblem = 'CLOSING_DATE_MISSING' | 'REASON_MISSING' | 'NOTE_MISSING' | 'NOTE_TOO_LONG';

/** „Einbehalten“ and „Sonstiges“ need the note (§47.4); it is sent only when written. */
export function checkCloseDeposit(form: CloseDepositForm): DraftResult<CloseSecurityDepositInputDto, CloseDepositProblem> {
  const problems: CloseDepositProblem[] = [];
  if (!isDate(form.closingDate)) problems.push('CLOSING_DATE_MISSING');
  if (form.reason === '') problems.push('REASON_MISSING');
  const note = form.closingNote.trim();
  if (note === '' && (form.reason === 'RETAINED' || form.reason === 'OTHER')) problems.push('NOTE_MISSING');
  if (note.length > MAX_CLOSING_NOTE) problems.push('NOTE_TOO_LONG');
  if (problems.length > 0 || form.reason === '') return { ok: false, problems };
  return { ok: true, body: { closingDate: form.closingDate.trim(), reason: form.reason, ...(note === '' ? {} : { closingNote: note }) } };
}

/** Whether a command's answer changed the deposit: the backend answers `200` with the same version for a no-op. */
export const depositChanged = (before: SecurityDepositDto, after: SecurityDepositDto): boolean => after.version !== before.version;
