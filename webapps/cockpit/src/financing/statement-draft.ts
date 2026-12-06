import type { CreateLoanBalanceStatementInputDto } from '../api/loan-figures';
import { parseAmountInput } from '../transactions/split-amount';
import type { DraftResult } from './loan-draft';

/**
 * „Bankbestätigung erfassen“ (Issue #409, step F2; api-design.md §41.6) as a pure function: the typed values in, the
 * body of `POST /loans/{id}/balance-statements` or the problems out. A statement is an amount, a day and its source
 * (ui-guide.md §6.8: „Betrag/Datum/Quelle, kein PDF-Upload“). The balance is typed in German and sent as the API's
 * decimal string (0 is a valid balance, a minus is not); the day against the debt is the backend's
 * (`STATEMENT_BEFORE_DEBT`).
 */

export interface StatementForm {
  readonly statementDate: string;
  readonly balance: string;
  readonly source: string;
  readonly notes: string;
}

export const EMPTY_STATEMENT_FORM: StatementForm = { statementDate: '', balance: '', source: '', notes: '' };

export type StatementProblem =
  'DATE_MISSING' | 'BALANCE_MISSING' | 'BALANCE_NEGATIVE' | 'BALANCE_INVALID' | 'SOURCE_MISSING' | 'SOURCE_TOO_LONG' | 'NOTES_TOO_LONG';

export const MAX_SOURCE = 200;
export const MAX_STATEMENT_NOTES = 2000;

export function checkStatement(form: StatementForm): DraftResult<CreateLoanBalanceStatementInputDto, StatementProblem> {
  const problems: StatementProblem[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.statementDate.trim())) problems.push('DATE_MISSING');
  const balance = parseAmountInput(form.balance);
  if (!balance.ok) problems.push(balance.problem === 'EMPTY' ? 'BALANCE_MISSING' : balance.problem === 'NEGATIVE' ? 'BALANCE_NEGATIVE' : 'BALANCE_INVALID');
  const source = form.source.trim();
  if (source === '') problems.push('SOURCE_MISSING');
  if (source.length > MAX_SOURCE) problems.push('SOURCE_TOO_LONG');
  const notes = form.notes.trim();
  if (notes.length > MAX_STATEMENT_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || !balance.ok) return { ok: false, problems };
  return {
    ok: true,
    body: {
      statementDate: form.statementDate.trim(),
      balance: { amount: balance.amount, currency: 'EUR' },
      source,
      ...(notes === '' ? {} : { notes }),
    },
  };
}
