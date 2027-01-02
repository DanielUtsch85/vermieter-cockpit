import type {
  AcquisitionDto,
  CreateLoanAllocationInputDto,
  CreateLoanInputDto,
  CreateLoanTermsInputDto,
  CreateWhollyOutsideAllocationInputDto,
  LoanAllocationSetDto,
  LoanBorrowerPeriodDto,
  LoanDetailDto,
  LoanDto,
  LoanLettingEndedReviewDto,
  LoanTermsDto,
  PageDto,
  PartyDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkRealm, PICKER_PAGE_SIZE } from './transactions';

export type {
  AcquisitionDto,
  CreateLoanAllocationInputDto,
  CreateLoanInputDto,
  CreateLoanTermsInputDto,
  CreateWhollyOutsideAllocationInputDto,
  LoanAllocationSetDto,
  LoanBorrowerPeriodDto,
  LoanDetailDto,
  LoanDto,
  LoanLettingEndedReviewDto,
  LoanTermsDto,
  PageDto,
  PartyDto,
};

/** The two bodies of `POST /loans/{loanId}/allocations` (§41.3; §58V amendment of 2026-12-22, rule 3: wholly outside letting). */
export type AllocationBody = CreateLoanAllocationInputDto | CreateWhollyOutsideAllocationInputDto;

/**
 * The financing area, step F1 of Issue #409 (ui-guide.md §6.8; api-design.md §41.1–§41.3): the Loans of the Realm,
 * one Loan, its terms and its allocation sets, and the three commands that create them. Names come from the Realm's
 * Parties and Acquisitions (first page of 200, as the other pickers). No route outside `USED_ROUTES`
 * (gate/backend-pin.ts) is called.
 *
 * A Loan names its Realm (`mreRealmId`) and is checked as every Realm-bound DTO (`checkRealm`). A period of the terms and
 * an allocation set carry no Realm: they name their Loan (`loanId`), and an answer that names another Loan than the one
 * asked for is refused, never shown (ui-guide.md §7.3: no data of another context).
 */

export const withSignal = (signal: AbortSignal | undefined) => (signal === undefined ? {} : { signal });

/** An answer for another Loan than the one asked for is refused, never shown. */
export function checkLoan<T extends { readonly loanId: string }>(loanId: string, items: readonly T[]): readonly T[] {
  if (items.some((item) => typeof item.loanId !== 'string' || item.loanId.toLowerCase() !== loanId.toLowerCase())) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Loan than the one asked for.');
  }
  return items;
}

/** `GET /loans` with the list's query (loan-list-params.ts: only `status`, `partyId`, `acquisitionId`, `page`, `pageSize`). */
export async function listLoans(client: DeClient, query: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<PageDto<LoanDto>> {
  const { data } = await client.get<PageDto<LoanDto>>('/loans', { query, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

/**
 * The Loans a split may name (Finanzierung F3, Issue #409): `GET /loans`, first page of 200 as the other pickers
 * (Entscheidung des Projektinhabers, 2026-11-10); the split editor says when the Realm has more.
 */
export const listLoanChoices = (client: DeClient, signal?: AbortSignal): Promise<PageDto<LoanDto>> =>
  listLoans(client, { page: '1', pageSize: String(PICKER_PAGE_SIZE) }, signal);

export interface LoanRead {
  /** The single read carries `reviews` (§58V amendment of 2026-12-22, rule 6; VC-X-121); `[]` without a review. */
  readonly loan: LoanDetailDto;
  /** The `ETag` read with it (shown in „Technische Angaben“; the commands of F4 send it as `If-Match`). */
  readonly etag: string | undefined;
}

/**
 * `GET /loans/{loanId}` (§41.1): the Loan of the Realm with its `ETag`; another Loan or Realm is refused. Its `reviews`
 * (§58V amendment of 2026-12-22, rule 6) are read as an array; an answer without one is refused, never shown as „none“.
 */
export async function getLoan(client: DeClient, loanId: string, signal?: AbortSignal): Promise<LoanRead> {
  const { data, etag } = await client.get<LoanDetailDto>(apiPath`/loans/${loanId}`, withSignal(signal));
  checkRealm(client.realmId, [data]);
  checkLoan(loanId, [data]);
  if (!Array.isArray(data.reviews)) throw new ApiError(200, CLIENT_CODES.unexpected, 'The single Loan read carries no reviews.');
  return { loan: data, etag };
}

/**
 * `POST /loans` (§41.1) with the `Idempotency-Key` of the user's intent: the same body after a lost answer is sent with
 * the same key and never creates a second Loan; a replay answers the Loan of the first request. The answer belongs to
 * the Realm asked for and names the lender, the borrowers and the principal sent; anything else is refused, never shown.
 */
export async function createLoan(client: DeClient, body: CreateLoanInputDto, idempotencyKey: string, signal?: AbortSignal): Promise<LoanDto> {
  const { data } = await client.post<LoanDto>('/loans', { body, idempotencyKey, ...withSignal(signal) });
  checkRealm(client.realmId, [data]);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const borrowers: unknown = data.borrowerPartyIds;
  const sameBorrowers =
    Array.isArray(borrowers) &&
    borrowers.length === body.borrowerPartyIds.length &&
    body.borrowerPartyIds.every((id, i) => {
      const answered: unknown = borrowers[i];
      return typeof answered === 'string' && same(id, answered);
    });
  if (!same(data.lenderPartyId, body.lenderPartyId) || !sameBorrowers || data.principalOriginal.currency !== body.principalOriginal.currency) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Loan than the one created.');
  }
  return data;
}

/** `GET /loans/{loanId}/terms` (§41.2): every period, `VOID` ones included, in `validFrom` order; unpaged. */
export async function listLoanTerms(client: DeClient, loanId: string, signal?: AbortSignal): Promise<readonly LoanTermsDto[]> {
  const { data } = await client.get<{ items: readonly LoanTermsDto[] }>(apiPath`/loans/${loanId}/terms`, withSignal(signal));
  return checkLoan(loanId, data.items);
}

/**
 * `GET /loans/{loanId}/borrower-changes` (VC-X-149 rule 4): the Loan's borrower periods, `VOID` ones included, by
 * `validFrom`; each names the Loan asked for.
 */
export async function listBorrowerPeriods(client: DeClient, loanId: string, signal?: AbortSignal): Promise<readonly LoanBorrowerPeriodDto[]> {
  const { data } = await client.get<{ items: readonly LoanBorrowerPeriodDto[] }>(apiPath`/loans/${loanId}/borrower-changes`, withSignal(signal));
  return checkLoan(loanId, data.items);
}

/** `POST /loans/{loanId}/terms` (§41.2) with the `Idempotency-Key` of the intent; the answer names the Loan. */
export async function createLoanTerms(
  client: DeClient,
  loanId: string,
  body: CreateLoanTermsInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<LoanTermsDto> {
  const { data } = await client.post<LoanTermsDto>(apiPath`/loans/${loanId}/terms`, { body, idempotencyKey, ...withSignal(signal) });
  checkLoan(loanId, [data]);
  return data;
}

/** `GET /loans/{loanId}/allocations` (§41.3): every set, `VOID` ones included, in `validFrom` order (no `asOf`, no `status`). */
export async function listLoanAllocations(client: DeClient, loanId: string, signal?: AbortSignal): Promise<readonly LoanAllocationSetDto[]> {
  const { data } = await client.get<{ items: readonly LoanAllocationSetDto[] }>(apiPath`/loans/${loanId}/allocations`, withSignal(signal));
  return checkLoan(loanId, data.items);
}

/**
 * `POST /loans/{loanId}/allocations` (§41.3) with the `Idempotency-Key` of the intent; the answer names the Loan. The body
 * is §41.3's or, for a set wholly outside letting, `wholeOutsideBody`'s (§58V amendment of 2026-12-22, rule 3).
 */
export async function createLoanAllocation(
  client: DeClient,
  loanId: string,
  body: AllocationBody,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<LoanAllocationSetDto> {
  const { data } = await client.post<LoanAllocationSetDto>(apiPath`/loans/${loanId}/allocations`, { body, idempotencyKey, ...withSignal(signal) });
  checkLoan(loanId, [data]);
  return data;
}

const pickerQuery = { page: 1, pageSize: PICKER_PAGE_SIZE };

/**
 * `GET /parties` (§19.1): the Realm's Persons and Organizations, first page of 200, every status (a Loan may name a
 * Party deactivated since; the form offers only active ones, §41.1 `PARTY_INACTIVE`).
 */
export async function listParties(client: DeClient, signal?: AbortSignal): Promise<PageDto<PartyDto>> {
  const { data } = await client.get<PageDto<PartyDto>>('/parties', { query: pickerQuery, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

/** `GET /acquisitions` (§27.1): the Realm's Acquisitions, first page of 200, every status (§41.1: „in any status“). */
export async function listAcquisitions(client: DeClient, signal?: AbortSignal): Promise<PageDto<AcquisitionDto>> {
  const { data } = await client.get<PageDto<AcquisitionDto>>('/acquisitions', { query: pickerQuery, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}
