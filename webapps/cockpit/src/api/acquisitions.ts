import type {
  AcquisitionDto,
  AcquisitionTransferDateInputDto,
  AlignAcquisitionInputDto,
  AlignedOwnershipsDto,
  CancelAcquisitionInputDto,
  CreateAcquisitionInputDto,
  LoanDto,
  PageDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { listLoans, withSignal } from './loans';
import { checkRealm } from './transactions';

export type {
  AcquisitionDto,
  AcquisitionTransferDateInputDto,
  AlignAcquisitionInputDto,
  AlignedOwnershipsDto,
  CancelAcquisitionInputDto,
  CreateAcquisitionInputDto,
};

/**
 * The cockpit's area „Erwerbe“, code PR 1 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 2–4, 10 and 13): the
 * Realm's Acquisitions, one Acquisition, its create with the `Idempotency-Key` of the intent, cancel and confirm with
 * `If-Match`, the economic transfer (§58N) and the alignment (§58Q) with both, and the Loans that finance it. No route
 * outside `USED_ROUTES` (gate/backend-pin.ts) is called; no tax or depreciation read.
 *
 * Every answer names its Realm (`mreRealmId`); an answer for another Acquisition than the one asked for is refused,
 * never shown (ui-guide.md §7.3).
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

function checkAcquisition(client: DeClient, acquisitionId: string, data: AcquisitionDto): AcquisitionDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.acquisitionId !== 'string' || !same(data.acquisitionId, acquisitionId)) throw unexpected('Acquisition');
  return data;
}

/** A single read with the `ETag` it came with; every command sends it as `If-Match`. */
export interface Read<T> {
  readonly data: T;
  readonly etag: string;
}

/** `GET /acquisitions` with the list's query (erwerbe/acquisition-list-params.ts): one read per view, never merged (rule 2). */
export async function listAcquisitionPage(client: DeClient, query: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<PageDto<AcquisitionDto>> {
  const { data } = await client.get<PageDto<AcquisitionDto>>('/acquisitions', { query, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

export async function getAcquisition(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<Read<AcquisitionDto>> {
  const { data, etag } = await client.get<AcquisitionDto>(apiPath`/acquisitions/${acquisitionId}`, withSignal(signal));
  checkAcquisition(client, acquisitionId, data);
  return { data, etag: etag ?? ifMatchForVersion(data.version) };
}

/** `POST /acquisitions` with the `Idempotency-Key` of the intent: a replay answers the Acquisition of the first request. */
export async function createAcquisition(client: DeClient, body: CreateAcquisitionInputDto, idempotencyKey: string): Promise<AcquisitionDto> {
  const { data } = await client.post<AcquisitionDto>('/acquisitions', { body, idempotencyKey });
  checkRealm(client.realmId, [data]);
  if (typeof data.acquisitionId !== 'string' || !same(data.propertyReferenceId, body.propertyReferenceId)) throw unexpected('Acquisition');
  return data;
}

export async function cancelAcquisition(client: DeClient, acquisitionId: string, body: CancelAcquisitionInputDto, ifMatch: string): Promise<AcquisitionDto> {
  const { data } = await client.post<AcquisitionDto>(apiPath`/acquisitions/${acquisitionId}/cancel`, { body, ifMatch });
  return checkAcquisition(client, acquisitionId, data);
}

/** `POST …/confirm` with `{}` (§28.1); `422 CONFIRMATION_BLOCKED` names every violation. */
export async function confirmAcquisition(client: DeClient, acquisitionId: string, ifMatch: string): Promise<AcquisitionDto> {
  const { data } = await client.post<AcquisitionDto>(apiPath`/acquisitions/${acquisitionId}/confirm`, { body: {}, ifMatch });
  return checkAcquisition(client, acquisitionId, data);
}

/** `POST …/economic-transfer-date` (§58N) with `If-Match` and the `Idempotency-Key` of the intent; at least one source. */
export async function recordTransferDate(
  client: DeClient,
  acquisitionId: string,
  body: AcquisitionTransferDateInputDto,
  ifMatch: string,
  idempotencyKey: string,
): Promise<AcquisitionDto> {
  const { data } = await client.post<AcquisitionDto>(apiPath`/acquisitions/${acquisitionId}/economic-transfer-date`, { body, ifMatch, idempotencyKey });
  return checkAcquisition(client, acquisitionId, data);
}

/** `POST …/align-ownerships-to-transfer` (§58Q) with `If-Match` on the Acquisition and the `Idempotency-Key` of the intent. */
export async function alignOwnerships(
  client: DeClient,
  acquisitionId: string,
  body: AlignAcquisitionInputDto,
  ifMatch: string,
  idempotencyKey: string,
): Promise<AlignedOwnershipsDto> {
  const { data } = await client.post<AlignedOwnershipsDto>(apiPath`/acquisitions/${acquisitionId}/align-ownerships-to-transfer`, {
    body,
    ifMatch,
    idempotencyKey,
  });
  checkAcquisition(client, acquisitionId, data.acquisition);
  checkRealm(client.realmId, [...data.extended, ...data.moved]);
  return data;
}

/** „Finanziert durch“ (rule 4): `GET /loans?acquisitionId=`, first page of 200; a Loan of another Acquisition is refused. */
export async function listFinancingLoans(client: DeClient, acquisitionId: string, signal?: AbortSignal): Promise<PageDto<LoanDto>> {
  const data = await listLoans(client, { acquisitionId, page: '1', pageSize: '200' }, signal);
  if (data.items.some((loan) => loan.acquisitionId === null || !same(loan.acquisitionId, acquisitionId))) throw unexpected('Acquisition');
  return data;
}
