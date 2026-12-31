import type {
  CreateLoanBalanceStatementInputDto,
  LoanBalanceStatementDto,
  LoanPaymentProposalDto,
  LoanPaymentsDto,
  LoanScheduleDto as LoanScheduleWireDto,
  LoanScheduleEntryDto,
  LoanScheduleSpecialRepaymentDto,
  RemainingDebtDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkLoan, withSignal } from './loans';

export type {
  CreateLoanBalanceStatementInputDto,
  LoanBalanceStatementDto,
  LoanPaymentProposalDto,
  LoanPaymentsDto,
  LoanScheduleEntryDto,
  LoanScheduleSpecialRepaymentDto,
  RemainingDebtDto,
};

/**
 * The plan as the cockpit reads it: the entries in `items`, the special repayments the answer interleaves between them
 * (VC-X-164 rule 2) apart in `specialRepayments`, each in the answer's order.
 */
export type LoanScheduleDto = Omit<LoanScheduleWireDto, 'items'> & {
  readonly items: readonly LoanScheduleEntryDto[];
  readonly specialRepayments: readonly LoanScheduleSpecialRepaymentDto[];
};

/**
 * The financing area's figures, step F2 of Issue #409 (ui-guide.md §6.8; api-design.md §41.4, §41.6): the plan, the
 * remaining debt on a day, the payments of a year and the lender's statements. Every figure is the backend's: the
 * browser neither derives a plan nor adds an amount (§5.2, §6.8 „Kein lokal berechneter Tilgungsplan als Wahrheit“).
 *
 * None of these answers carries a Realm (`mreRealmId`): each names its Loan (`loanId`), and an answer for another Loan
 * than the one asked for, or for another day or year, is refused, never shown (§7.3: no data of another context). The
 * Loan itself was read and checked against the Realm before (`getLoan`).
 */

const unexpected = (message: string) => new ApiError(200, CLIENT_CODES.unexpected, message);

/** `GET /loans/{loanId}/schedule` (§41.4): the whole plan (no window), with `rebasedOn` and each entry's flags. */
export async function getLoanSchedule(client: DeClient, loanId: string, signal?: AbortSignal): Promise<LoanScheduleDto> {
  const { data } = await client.get<LoanScheduleWireDto>(apiPath`/loans/${loanId}/schedule`, withSignal(signal));
  checkLoan(loanId, [data]);
  const items: LoanScheduleEntryDto[] = [];
  const specialRepayments: LoanScheduleSpecialRepaymentDto[] = [];
  for (const item of data.items) {
    if (item.kind === 'SPECIAL_REPAYMENT') specialRepayments.push(item);
    else items.push(item);
  }
  return { ...data, items, specialRepayments };
}

type PerPropertyMember = 'allocationSetId' | 'items' | 'outsideLetting';
/** `remaining-debt` with `perProperty=true`: its per-property members are present (§41.6). */
export type RemainingDebtPerPropertyDto = RemainingDebtDto & { readonly [K in PerPropertyMember]-?: Exclude<RemainingDebtDto[K], undefined> };

export const hasPerProperty = (debt: RemainingDebtDto): debt is RemainingDebtPerPropertyDto => Array.isArray(debt.items);

/**
 * `GET /loans/{loanId}/remaining-debt` (§41.6). Without `asOf` the server takes its own today (Europe/Berlin) and names
 * it in the answer; with `asOf` the answer must name that day. With `perProperty` the answer must carry `items`.
 */
export async function getRemainingDebt(
  client: DeClient,
  loanId: string,
  options: { readonly asOf: string | undefined; readonly perProperty: boolean },
  signal?: AbortSignal,
): Promise<RemainingDebtDto> {
  const query: Record<string, string> = {};
  if (options.asOf !== undefined) query['asOf'] = options.asOf;
  if (options.perProperty) query['perProperty'] = 'true';
  const { data } = await client.get<RemainingDebtDto>(apiPath`/loans/${loanId}/remaining-debt`, { query, ...withSignal(signal) });
  checkLoan(loanId, [data]);
  if (options.asOf !== undefined && data.asOf !== options.asOf) throw unexpected('The answer names another day than the one asked for.');
  if (options.perProperty && !hasPerProperty(data)) throw unexpected('The answer has no amounts per property.');
  if (data.latestStatement !== null) checkLoan(loanId, [data.latestStatement]);
  return data;
}

/** `GET /loans/{loanId}/payments?year=` (§41.6): the interest and principal paid in a calendar year, as booked. */
export async function getLoanPayments(
  client: DeClient,
  loanId: string,
  options: { readonly year: string; readonly perProperty: boolean },
  signal?: AbortSignal,
): Promise<LoanPaymentsDto> {
  const query: Record<string, string> = { year: options.year };
  if (options.perProperty) query['perProperty'] = 'true';
  const { data } = await client.get<LoanPaymentsDto>(apiPath`/loans/${loanId}/payments`, { query, ...withSignal(signal) });
  checkLoan(loanId, [data]);
  if (String(data.year) !== options.year) throw unexpected('The answer names another year than the one asked for.');
  if (options.perProperty && !Array.isArray(data.items)) throw unexpected('The answer has no amounts per property.');
  return data;
}

/** `GET /loans/{loanId}/balance-statements` (§41.6): every statement, `VOID` ones included, by `statementDate`. */
export async function listBalanceStatements(client: DeClient, loanId: string, signal?: AbortSignal): Promise<readonly LoanBalanceStatementDto[]> {
  const { data } = await client.get<{ items: readonly LoanBalanceStatementDto[] }>(apiPath`/loans/${loanId}/balance-statements`, withSignal(signal));
  return checkLoan(loanId, data.items);
}

/**
 * `POST /loans/{loanId}/balance-statements` (§41.6) with the `Idempotency-Key` of the intent (scope
 * `loan.statement.create`): a lost answer sent again with the same key never records a second statement. The answer
 * names the Loan and the day sent; anything else is refused, never shown.
 */
export async function createBalanceStatement(
  client: DeClient,
  loanId: string,
  body: CreateLoanBalanceStatementInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<LoanBalanceStatementDto> {
  const { data } = await client.post<LoanBalanceStatementDto>(apiPath`/loans/${loanId}/balance-statements`, {
    body,
    idempotencyKey,
    ...withSignal(signal),
  });
  checkLoan(loanId, [data]);
  if (data.statementDate !== body.statementDate) throw unexpected('The answer names another statement than the one recorded.');
  return data;
}

/**
 * `GET /loans/{loanId}/payment-proposal?transactionId=` (§41.5; Finanzierung F3, Issue #409): a proposal for one
 * unconfirmed outflow, never a write. The answer must name the Loan and the Transaction asked for, and each proposed split
 * that Loan with `LOAN_INTEREST` or `LOAN_PRINCIPAL`; anything else is refused, never taken into a draft (§7.3).
 */
export async function getPaymentProposal(client: DeClient, loanId: string, transactionId: string, signal?: AbortSignal): Promise<LoanPaymentProposalDto> {
  const { data } = await client.get<LoanPaymentProposalDto>(apiPath`/loans/${loanId}/payment-proposal`, { query: { transactionId }, ...withSignal(signal) });
  checkLoan(loanId, [data, ...data.splits]);
  if (typeof data.transactionId !== 'string' || data.transactionId.toLowerCase() !== transactionId.toLowerCase()) {
    throw unexpected('The answer names another Transaction than the one asked for.');
  }
  if (data.splits.some((split) => split.financialCategoryCode !== 'LOAN_INTEREST' && split.financialCategoryCode !== 'LOAN_PRINCIPAL')) {
    throw unexpected('The answer proposes a category a Loan split cannot have.');
  }
  return data;
}
