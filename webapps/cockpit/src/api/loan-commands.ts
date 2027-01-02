import type {
  AmendLoanInputDto,
  CloseLoanInputDto,
  CreateBorrowerChangeInputDto,
  LoanBalanceStatementDto,
  LoanBorrowerPeriodDto,
  VoidInputDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkLoan, type LoanAllocationSetDto, type LoanDto, type LoanTermsDto } from './loans';
import { checkRealm } from './transactions';

export type { AmendLoanInputDto, CloseLoanInputDto, CreateBorrowerChangeInputDto, VoidInputDto };

/**
 * The corrections and the closing of step F4 (Issue #409; api-design.md §41 amendment of 2026-12-23, rules 1–5 and 7):
 * every command sends `If-Match` (the Loan's ETag, otherwise the row's `version`), no `Idempotency-Key` (none of these
 * routes reads one). The answer belongs to the Loan and, for a row, to the row asked for; anything else is refused,
 * never shown. Whether the answer changed anything is the caller's (`unchanged`): the backend answers `200` either way.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The Loan as a command answers it (without `reviews`: the page reads the single Loan again), with its new ETag. */
export interface LoanAnswer {
  readonly loan: LoanDto;
  readonly etag: string;
}

async function loanCommand(client: DeClient, loanId: string, tail: 'amend' | 'void' | 'close', body: unknown, ifMatch: string): Promise<LoanAnswer> {
  const { data, etag } = await client.post<LoanDto>(apiPath`/loans/${loanId}/${tail}`, { body, ifMatch });
  checkRealm(client.realmId, [data]);
  checkLoan(loanId, [data]);
  return { loan: data, etag: etag ?? ifMatchForVersion(data.version) };
}

/** `POST /loans/{loanId}/amend` (§41.1): only the changed fields; the fixed ones are never sent. */
export const amendLoan = (client: DeClient, loanId: string, body: AmendLoanInputDto, ifMatch: string) => loanCommand(client, loanId, 'amend', body, ifMatch);

/** `POST /loans/{loanId}/void` (§41.1) with the reason. */
export const voidLoan = (client: DeClient, loanId: string, body: VoidInputDto, ifMatch: string) => loanCommand(client, loanId, 'void', body, ifMatch);

/** `POST /loans/{loanId}/close` (§41.7). */
export const closeLoan = (client: DeClient, loanId: string, body: CloseLoanInputDto, ifMatch: string) => loanCommand(client, loanId, 'close', body, ifMatch);

/** A row's answer names the Loan and the row asked for. */
function checkRow<T extends { readonly loanId: string }>(loanId: string, rowId: string, data: T, idOf: (row: T) => unknown): T {
  checkLoan(loanId, [data]);
  const id = idOf(data);
  if (typeof id !== 'string' || !same(id, rowId)) throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another entry than the one voided.');
  return data;
}

/** `POST /loans/{loanId}/terms/{termsId}/void` (§41.2) with the period's version as `If-Match`. */
export async function voidLoanTerms(client: DeClient, loanId: string, terms: LoanTermsDto, body: VoidInputDto): Promise<LoanTermsDto> {
  const { data } = await client.post<LoanTermsDto>(apiPath`/loans/${loanId}/terms/${terms.termsId}/void`, { body, ifMatch: ifMatchForVersion(terms.version) });
  return checkRow(loanId, terms.termsId, data, (row) => row.termsId);
}

/** `POST /loans/{loanId}/allocations/{allocationSetId}/void` (§41.3) with the set's version as `If-Match`. */
export async function voidLoanAllocation(client: DeClient, loanId: string, set: LoanAllocationSetDto, body: VoidInputDto): Promise<LoanAllocationSetDto> {
  const { data } = await client.post<LoanAllocationSetDto>(apiPath`/loans/${loanId}/allocations/${set.allocationSetId}/void`, {
    body,
    ifMatch: ifMatchForVersion(set.version),
  });
  return checkRow(loanId, set.allocationSetId, data, (row) => row.allocationSetId);
}

/** `POST /loans/{loanId}/balance-statements/{statementId}/void` (§41.6) with the statement's version as `If-Match`. */
export async function voidBalanceStatement(
  client: DeClient,
  loanId: string,
  statement: LoanBalanceStatementDto,
  body: VoidInputDto,
): Promise<LoanBalanceStatementDto> {
  const { data } = await client.post<LoanBalanceStatementDto>(apiPath`/loans/${loanId}/balance-statements/${statement.statementId}/void`, {
    body,
    ifMatch: ifMatchForVersion(statement.version),
  });
  return checkRow(loanId, statement.statementId, data, (row) => row.statementId);
}

/**
 * `POST /loans/{loanId}/borrower-changes` (VC-X-149 rule 3): the Loan's ETag as `If-Match` and the `Idempotency-Key` of
 * the intent; the answer is the new period of the Loan asked for.
 */
export async function createBorrowerChange(
  client: DeClient,
  loanId: string,
  body: CreateBorrowerChangeInputDto,
  ifMatch: string,
  idempotencyKey: string,
): Promise<LoanBorrowerPeriodDto> {
  const { data } = await client.post<LoanBorrowerPeriodDto>(apiPath`/loans/${loanId}/borrower-changes`, { body, ifMatch, idempotencyKey });
  checkLoan(loanId, [data]);
  return data;
}

/** `POST /loans/{loanId}/borrower-changes/{borrowerPeriodId}/void` (VC-X-149 rule 4) with the period's version as `If-Match`. */
export async function voidBorrowerChange(client: DeClient, loanId: string, period: LoanBorrowerPeriodDto, body: VoidInputDto): Promise<LoanBorrowerPeriodDto> {
  const { data } = await client.post<LoanBorrowerPeriodDto>(apiPath`/loans/${loanId}/borrower-changes/${period.borrowerPeriodId}/void`, {
    body,
    ifMatch: ifMatchForVersion(period.version),
  });
  return checkRow(loanId, period.borrowerPeriodId, data, (row) => row.borrowerPeriodId);
}
