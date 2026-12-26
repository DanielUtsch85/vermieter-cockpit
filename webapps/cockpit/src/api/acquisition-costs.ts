import type {
  AcquisitionCostDto,
  AcquisitionCostInputDto,
  AcquisitionPaymentDto,
  AcquisitionPaymentInputDto,
  AcquisitionPaymentsDto,
  AcquisitionReasonInputDto,
  LandBuildingAllocationDto,
  LandBuildingAllocationInputDto,
  LandBuildingAllocationsDto,
  OwnerAllocationDto,
  PageDto,
  TransactionListItemDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { listTransactions } from './transactions';

export type {
  AcquisitionCostDto,
  AcquisitionCostInputDto,
  AcquisitionPaymentDto,
  AcquisitionPaymentInputDto,
  AcquisitionPaymentsDto,
  AcquisitionReasonInputDto,
  LandBuildingAllocationDto,
  LandBuildingAllocationInputDto,
  LandBuildingAllocationsDto,
  OwnerAllocationDto,
};

/**
 * The cockpit's area „Erwerbe“, code PR 2 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 7, 8 and 13): the
 * costs (§27.2: create with the `Idempotency-Key` of the intent, void with `If-Match`, the list), the payment links (link
 * with the key, unlink with `If-Match`, the list with the price's figures), the land/building allocations (§27.3: create
 * with the key and `supersedes`, no `If-Match`; the list with `current` and the history) and the bookings a payment can
 * link (`GET /transactions`, decided question 5); code PR 3 adds the split per owner (§27.4, rule 9). No route outside `USED_ROUTES` (gate/backend-pin.ts) is called; no tax
 * or depreciation read.
 *
 * These answers carry no `mreRealmId`: each names its Acquisition, and an answer for another Acquisition than the one
 * asked for is refused, never shown (ui-guide.md §7.3). The bookings are Realm-checked by `listTransactions`.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

function ofAcquisition<T extends { readonly acquisitionId: string }>(acquisitionId: string, items: readonly T[]): readonly T[] {
  if (items.some((item) => typeof item.acquisitionId !== 'string' || !same(item.acquisitionId, acquisitionId))) throw unexpected('Acquisition');
  return items;
}

/** `GET …/costs`: every status (`VOID` ones are shown on request in the tab, never read twice). */
export async function listCosts(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<readonly AcquisitionCostDto[]> {
  const { data } = await client.get<{ readonly items: readonly AcquisitionCostDto[] }>(apiPath`/acquisitions/${acquisitionId}/costs`, withSignal(signal));
  return ofAcquisition(acquisitionId, data.items);
}

/** `GET …/payments`: the price's `amount`, `paidAmount` and `paymentStatus` as sent, and every payment link. */
export async function listPayments(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<AcquisitionPaymentsDto> {
  const { data } = await client.get<AcquisitionPaymentsDto>(apiPath`/acquisitions/${acquisitionId}/payments`, withSignal(signal));
  ofAcquisition(acquisitionId, data.items);
  return data;
}

/** `POST …/costs` with the `Idempotency-Key` of the intent: a replay answers the cost of the first request. */
export async function createCost(client: DeClient, acquisitionId: string, body: AcquisitionCostInputDto, idempotencyKey: string): Promise<AcquisitionCostDto> {
  const { data } = await client.post<AcquisitionCostDto>(apiPath`/acquisitions/${acquisitionId}/costs`, { body, idempotencyKey });
  return ofAcquisition(acquisitionId, [data])[0] ?? data;
}

/** `POST …/costs/{costId}/void` with `If-Match` and a reason (1–500). */
export async function voidCost(client: DeClient, cost: AcquisitionCostDto, body: AcquisitionReasonInputDto, ifMatch: string): Promise<AcquisitionCostDto> {
  const { data } = await client.post<AcquisitionCostDto>(apiPath`/acquisitions/${cost.acquisitionId}/costs/${cost.costId}/void`, { body, ifMatch });
  ofAcquisition(cost.acquisitionId, [data]);
  if (!same(data.costId, cost.costId)) throw unexpected('cost');
  return data;
}

/** `POST …/payments` with the `Idempotency-Key` of the intent; `acquisitionCostId` `null` for the price. */
export async function linkPayment(
  client: DeClient,
  acquisitionId: string,
  body: AcquisitionPaymentInputDto,
  idempotencyKey: string,
): Promise<AcquisitionPaymentDto> {
  const { data } = await client.post<AcquisitionPaymentDto>(apiPath`/acquisitions/${acquisitionId}/payments`, { body, idempotencyKey });
  ofAcquisition(acquisitionId, [data]);
  if (!same(data.transactionId, body.transactionId)) throw unexpected('booking');
  return data;
}

/** `POST …/payments/{paymentId}/unlink` with `If-Match` and a reason (1–500). */
export async function unlinkPayment(
  client: DeClient,
  payment: AcquisitionPaymentDto,
  body: AcquisitionReasonInputDto,
  ifMatch: string,
): Promise<AcquisitionPaymentDto> {
  const { data } = await client.post<AcquisitionPaymentDto>(apiPath`/acquisitions/${payment.acquisitionId}/payments/${payment.paymentId}/unlink`, {
    body,
    ifMatch,
  });
  ofAcquisition(payment.acquisitionId, [data]);
  if (!same(data.paymentId, payment.paymentId)) throw unexpected('payment');
  return data;
}

/** `GET …/land-building-allocations`: `current` (or `null`) and every allocation, as the backend orders them. */
export async function listAllocations(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<LandBuildingAllocationsDto> {
  const { data } = await client.get<LandBuildingAllocationsDto>(apiPath`/acquisitions/${acquisitionId}/land-building-allocations`, withSignal(signal));
  ofAcquisition(acquisitionId, [...(data.current === null ? [] : [data.current]), ...data.items]);
  return data;
}

/** `POST …/land-building-allocation` with the `Idempotency-Key` of the intent; `supersedes` is the optimistic check (§27.3). */
export async function createAllocation(
  client: DeClient,
  acquisitionId: string,
  body: LandBuildingAllocationInputDto,
  idempotencyKey: string,
): Promise<LandBuildingAllocationDto> {
  const { data } = await client.post<LandBuildingAllocationDto>(apiPath`/acquisitions/${acquisitionId}/land-building-allocation`, { body, idempotencyKey });
  return ofAcquisition(acquisitionId, [data])[0] ?? data;
}

/** The chooser of „Zahlung verknüpfen“ shows the first page of this size (decided question 5). */
export const BOOKING_CHOOSER_PAGE_SIZE = 50;

/**
 * The bookings a payment can link (decided question 5): the property's confirmed or reconciled, current bookings in the
 * chosen range, first page of 50. Only outflows are offered (`TransactionListItemDto.direction`); the backend checks
 * `NOT_OUTFLOW` again. The backend matches the property on the booking or on one of its splits, so a booking's own
 * `propertyReferenceId` may be another or none.
 */
export async function listPayableBookings(
  client: DeClient,
  propertyReferenceId: string,
  range: { readonly from: string; readonly to: string },
  signal?: AbortSignal,
): Promise<PageDto<TransactionListItemDto>> {
  return listTransactions(
    client,
    {
      propertyReferenceId,
      status: 'CONFIRMED,RECONCILED',
      current: 'true',
      ...(range.from === '' ? {} : { bookingDateFrom: range.from }),
      ...(range.to === '' ? {} : { bookingDateTo: range.to }),
      page: '1',
      pageSize: String(BOOKING_CHOOSER_PAGE_SIZE),
    },
    signal,
  );
}

/**
 * `GET …/owner-allocation` (§27.4, VC-X-128 rule 9, code PR 3): the split per owner with `basis`, every figure and the
 * movable parts as sent; nothing is redistributed in the cockpit. `409` `ACQUISITION_CANCELLED` and
 * `OWNERSHIP_BASIS_INCOMPLETE` reach the tab as `ApiError`s.
 */
export async function getOwnerAllocation(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<OwnerAllocationDto> {
  const { data } = await client.get<OwnerAllocationDto>(apiPath`/acquisitions/${acquisitionId}/owner-allocation`, withSignal(signal));
  return ofAcquisition(acquisitionId, [data])[0] ?? data;
}
