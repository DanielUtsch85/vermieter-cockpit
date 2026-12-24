import type { CreateTaxConfirmationInputDto, TaxConfirmationDto, VoidInputDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';

export type { CreateTaxConfirmationInputDto, TaxConfirmationDto };

/**
 * The tax confirmation of an allocation set (taxation.md §58E Part 3; api-design.md §41 amendment of 2026-12-23, step F4,
 * rule 6): read, record and withdraw. Recording reads no `If-Match` (there is no version yet) and sends an
 * `Idempotency-Key` per intent; withdrawing sends the confirmation's `version` as `If-Match`. An answer naming another
 * Loan, set or confirmation is refused, never shown.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function checkConfirmation(loanId: string, allocationSetId: string, data: TaxConfirmationDto, confirmationId?: string): TaxConfirmationDto {
  if (
    typeof data.loanId !== 'string' ||
    typeof data.allocationSetId !== 'string' ||
    !same(data.loanId, loanId) ||
    !same(data.allocationSetId, allocationSetId) ||
    (confirmationId !== undefined && !same(data.confirmationId, confirmationId))
  ) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Loan, set or confirmation than the one asked for.');
  }
  return data;
}

/** `GET /loans/{loanId}/allocations/{allocationSetId}/tax-confirmations`: every confirmation of the set, withdrawn ones included. */
export async function listTaxConfirmations(
  client: DeClient,
  loanId: string,
  allocationSetId: string,
  signal?: AbortSignal,
): Promise<readonly TaxConfirmationDto[]> {
  const { data } = await client.get<{ readonly items: readonly TaxConfirmationDto[] }>(
    apiPath`/loans/${loanId}/allocations/${allocationSetId}/tax-confirmations`,
    withSignal(signal),
  );
  return data.items.map((item) => checkConfirmation(loanId, allocationSetId, item));
}

/** The answer of recording: `created` is false when an ACTIVE confirmation already existed (the backend's `200`). */
export interface ConfirmAnswer {
  readonly confirmation: TaxConfirmationDto;
  readonly created: boolean;
}

/** `POST …/tax-confirmations` with the intent's `Idempotency-Key`, without `If-Match` (rule 1's one exception). */
export async function confirmAllocationSet(
  client: DeClient,
  loanId: string,
  allocationSetId: string,
  body: CreateTaxConfirmationInputDto,
  idempotencyKey: string,
): Promise<ConfirmAnswer> {
  const { status, data } = await client.post<TaxConfirmationDto>(apiPath`/loans/${loanId}/allocations/${allocationSetId}/tax-confirmations`, {
    body,
    idempotencyKey,
  });
  return { confirmation: checkConfirmation(loanId, allocationSetId, data), created: status === 201 };
}

/** `POST …/tax-confirmations/{confirmationId}/withdraw` with the confirmation's `version` as `If-Match`. */
export async function withdrawTaxConfirmation(client: DeClient, confirmation: TaxConfirmationDto, body: VoidInputDto): Promise<TaxConfirmationDto> {
  const { loanId, allocationSetId, confirmationId } = confirmation;
  const { data } = await client.post<TaxConfirmationDto>(
    apiPath`/loans/${loanId}/allocations/${allocationSetId}/tax-confirmations/${confirmationId}/withdraw`,
    { body, ifMatch: ifMatchForVersion(confirmation.version) },
  );
  return checkConfirmation(loanId, allocationSetId, data, confirmationId);
}
