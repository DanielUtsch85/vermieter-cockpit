import type { AmendLoanInputDto, CloseLoanInputDto } from '../api/loan-commands';
import type { LoanDto } from '../api/loans';
import { lines, MAX_BORROWERS, MAX_CONTRACT_NUMBER, MAX_NOTES, MAX_REFERENCE_LENGTH, MAX_REFERENCES, type DraftResult, type LoanProblem } from './loan-draft';

/**
 * The forms of step F4 (Issue #409; api-design.md §41 amendment of 2026-12-23, rules 2–4) as pure functions: what the
 * form can know is checked here, the rules against the stored Loan are the backend's (`LOAN_HAS_SPLITS`,
 * `REMAINING_DEBT_NOT_ZERO`, …) and come back as refusals. Nothing is computed: no remaining debt, no date arithmetic.
 */

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/* ------------------------------------------------------------------ Korrigieren (§41.1, rule 3) */

/** The fields `amend` may change; the fixed ones (Betrag, Beginn, Auszahlung, Erwerb) are never in the form. */
export interface AmendForm {
  readonly lenderPartyId: string;
  readonly borrowerPartyIds: readonly string[];
  readonly maturityDate: string;
  readonly contractNumber: string;
  /** „Quellen“: one per line. */
  readonly sourceReferences: string;
  readonly notes: string;
}

/** The form prefilled with the Loan as stored. */
export const amendFormOf = (loan: LoanDto): AmendForm => ({
  lenderPartyId: loan.lenderPartyId,
  borrowerPartyIds: [...loan.borrowerPartyIds],
  maturityDate: loan.maturityDate ?? '',
  contractNumber: loan.contractNumber ?? '',
  sourceReferences: loan.sourceReferences.join('\n'),
  notes: loan.notes ?? '',
});

export type AmendProblem = Extract<
  LoanProblem,
  | 'LENDER_MISSING'
  | 'BORROWER_MISSING'
  | 'TOO_MANY_BORROWERS'
  | 'LENDER_IS_BORROWER'
  | 'MATURITY_DATE_INVALID'
  | 'CONTRACT_NUMBER_TOO_LONG'
  | 'TOO_MANY_REFERENCES'
  | 'REFERENCE_TOO_LONG'
  | 'NOTES_TOO_LONG'
>;

export type AmendField = keyof AmendLoanInputDto;

/** An optional text as the backend stores it: empty is `null`. */
const textOf = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/**
 * Only the changed fields go into the body (rule 3); an emptied optional field is sent as `null` (`[]` for the sources).
 * With nothing changed the body is empty and `changed` too: „Nichts geändert.“, nothing is sent.
 */
export function checkAmend(
  loan: LoanDto,
  form: AmendForm,
):
  | { readonly ok: true; readonly body: AmendLoanInputDto; readonly changed: readonly AmendField[] }
  | { readonly ok: false; readonly problems: readonly AmendProblem[] } {
  const problems: AmendProblem[] = [];
  if (form.lenderPartyId === '') problems.push('LENDER_MISSING');
  if (form.borrowerPartyIds.length === 0) problems.push('BORROWER_MISSING');
  if (form.borrowerPartyIds.length > MAX_BORROWERS) problems.push('TOO_MANY_BORROWERS');
  if (form.lenderPartyId !== '' && form.borrowerPartyIds.some((id) => same(id, form.lenderPartyId))) problems.push('LENDER_IS_BORROWER');
  if (form.maturityDate.trim() !== '' && !isDate(form.maturityDate)) problems.push('MATURITY_DATE_INVALID');
  if (form.contractNumber.trim().length > MAX_CONTRACT_NUMBER) problems.push('CONTRACT_NUMBER_TOO_LONG');
  const references = lines(form.sourceReferences);
  if (references.length > MAX_REFERENCES) problems.push('TOO_MANY_REFERENCES');
  if (references.some((line) => line.length > MAX_REFERENCE_LENGTH)) problems.push('REFERENCE_TOO_LONG');
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0) return { ok: false, problems };

  const body: { -readonly [K in AmendField]?: AmendLoanInputDto[K] } = {};
  if (!same(form.lenderPartyId, loan.lenderPartyId)) body.lenderPartyId = form.lenderPartyId;
  const borrowers = form.borrowerPartyIds;
  const sameBorrowers = borrowers.length === loan.borrowerPartyIds.length && borrowers.every((id, i) => same(id, loan.borrowerPartyIds[i] ?? ''));
  if (!sameBorrowers) body.borrowerPartyIds = [...borrowers];
  const maturity = textOf(form.maturityDate);
  if (maturity !== loan.maturityDate) body.maturityDate = maturity;
  const contract = textOf(form.contractNumber);
  if (contract !== loan.contractNumber) body.contractNumber = contract;
  const sameReferences = references.length === loan.sourceReferences.length && references.every((line, i) => line === loan.sourceReferences[i]);
  if (!sameReferences) body.sourceReferences = [...references];
  const notes = textOf(form.notes);
  if (notes !== loan.notes) body.notes = notes;
  return { ok: true, body, changed: Object.keys(body) as AmendField[] };
}

/* ------------------------------------------------------------------ Darlehen abschließen (§41.7, rule 3) */

export const CLOSING_REASONS = ['REPAID', 'REFINANCED', 'OTHER'] as const;
export type ClosingReason = (typeof CLOSING_REASONS)[number];

export interface CloseForm {
  readonly closingDate: string;
  readonly reason: ClosingReason | '';
  /** Only for „Umgeschuldet“: one of the Realm's other `ACTIVE` Loans. */
  readonly refinancedByLoanId: string;
  /** „Bemerkung“: required for „Sonstiges“, optional otherwise. */
  readonly closingNote: string;
}

export const EMPTY_CLOSE_FORM: CloseForm = { closingDate: '', reason: '', refinancedByLoanId: '', closingNote: '' };

export const MAX_CLOSING_NOTE = 500;

export type CloseProblem = 'CLOSING_DATE_MISSING' | 'REASON_MISSING' | 'SUCCESSOR_MISSING' | 'NOTE_MISSING' | 'NOTE_TOO_LONG';

/** The body of §41.7: `refinancedByLoanId` only and always with „Umgeschuldet“, the note only when written. */
export function checkClose(form: CloseForm): DraftResult<CloseLoanInputDto, CloseProblem> {
  const problems: CloseProblem[] = [];
  if (!isDate(form.closingDate)) problems.push('CLOSING_DATE_MISSING');
  if (form.reason === '') problems.push('REASON_MISSING');
  if (form.reason === 'REFINANCED' && form.refinancedByLoanId === '') problems.push('SUCCESSOR_MISSING');
  const note = form.closingNote.trim();
  if (form.reason === 'OTHER' && note === '') problems.push('NOTE_MISSING');
  if ([...note].length > MAX_CLOSING_NOTE) problems.push('NOTE_TOO_LONG');
  if (problems.length > 0 || form.reason === '') return { ok: false, problems };
  return {
    ok: true,
    body: {
      closingDate: form.closingDate.trim(),
      reason: form.reason,
      ...(form.reason === 'REFINANCED' ? { refinancedByLoanId: form.refinancedByLoanId } : {}),
      ...(note === '' ? {} : { closingNote: note }),
    },
  };
}

/* ------------------------------------------------------------------ Ungültig setzen (rules 4, 5) */

/**
 * The id of the last `VALID` period or set (§41.2, §41.3: only that one is voided), by `validFrom`; `undefined` when
 * there is none. Which one the backend accepts is still its decision (`TERMS_NOT_LAST`, `ALLOCATION_NOT_LAST`).
 */
export function lastValid<T extends { readonly status: string; readonly validFrom: string }>(items: readonly T[]): T | undefined {
  let last: T | undefined;
  for (const item of items) {
    if (item.status === 'VALID' && (last === undefined || item.validFrom > last.validFrom)) last = item;
  }
  return last;
}

/** Whether a command changed the row: the backend answers `200` with the same version for the same state (rule 1). */
export const changedBy = (before: number, after: number): boolean => after !== before;
