import type {
  CloseOwnershipInputDto,
  CreateOwnershipInputDto,
  OwnershipChangeDto,
  OwnershipChangeInputDto,
  OwnershipDto,
  OwnershipsOnDayDto,
  PageDto,
  VoidOwnershipInputDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';

export type {
  CloseOwnershipInputDto,
  CreateOwnershipInputDto,
  OwnershipChangeDto,
  OwnershipChangeInputDto,
  OwnershipDto,
  OwnershipsOnDayDto,
  VoidOwnershipInputDto,
};

/**
 * The ownership of a property in the area „Erwerbe“ (acquisition.md amendment of 2026-12-25, VC-X-128 rules 5 and 6;
 * api-design.md §25–§26): the rows on a day, the history page by page, and the commands: create and the ownership change
 * with the `Idempotency-Key` of the intent, close and void with `If-Match` (the row's version; the history carries no
 * ETag per row). Every answer is checked for its Realm and its PropertyReference.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

function checkRows(client: DeClient, propertyReferenceId: string, rows: readonly OwnershipDto[]): void {
  checkRealm(client.realmId, rows);
  if (rows.some((row) => !same(row.propertyReferenceId, propertyReferenceId))) throw unexpected('property');
}

function checkOne(client: DeClient, ownershipId: string, data: OwnershipDto): OwnershipDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.ownershipId !== 'string' || !same(data.ownershipId, ownershipId)) throw unexpected('Ownership');
  return data;
}

/** `GET /property-references/{id}/ownerships?asOf=` (§26.1): the rows of one day with `completeness` and `shareSum`. */
export async function readOwnershipsOn(client: DeClient, propertyReferenceId: string, asOf: string, signal?: AbortSignal): Promise<OwnershipsOnDayDto> {
  const { data } = await client.get<OwnershipsOnDayDto>(apiPath`/property-references/${propertyReferenceId}/ownerships`, {
    query: { asOf },
    ...withSignal(signal),
  });
  checkRows(client, propertyReferenceId, data.items);
  if (!same(data.propertyReferenceId, propertyReferenceId) || data.asOf !== asOf) throw unexpected('day');
  return data;
}

/** One page of the history (`VOID` rows included), as the ownership page shows it: 50 per page (rule 6). */
export async function readOwnershipHistory(
  client: DeClient,
  propertyReferenceId: string,
  page: { readonly page: number; readonly pageSize: number },
  signal?: AbortSignal,
): Promise<PageDto<OwnershipDto>> {
  const { data } = await client.get<PageDto<OwnershipDto>>(apiPath`/property-references/${propertyReferenceId}/ownerships`, {
    query: { page: String(page.page), pageSize: String(page.pageSize) },
    ...withSignal(signal),
  });
  checkRows(client, propertyReferenceId, data.items);
  return data;
}

/** The largest page the backend gives (`PAGING`, 200). */
export const HISTORY_PAGE_SIZE = 200;

/**
 * Every row of the history, read page by page with `pageSize` 200 until the last (rule 5: the tab „Eigentum“ filters
 * by `acquisitionId` afterwards; a row on page 2 is never missed, mutation 14). Stops at the last page by `total`.
 */
export async function readWholeHistory(client: DeClient, propertyReferenceId: string, signal?: AbortSignal): Promise<readonly OwnershipDto[]> {
  const rows: OwnershipDto[] = [];
  for (let page = 1; ; page += 1) {
    const data = await readOwnershipHistory(client, propertyReferenceId, { page, pageSize: HISTORY_PAGE_SIZE }, signal);
    rows.push(...data.items);
    if (data.items.length === 0 || page * data.pageSize >= data.total) return rows;
  }
}

/** `POST /ownerships` (§25.1) with the `Idempotency-Key` of the intent. */
export async function createOwnership(client: DeClient, body: CreateOwnershipInputDto, idempotencyKey: string): Promise<OwnershipDto> {
  const { data } = await client.post<OwnershipDto>('/ownerships', { body, idempotencyKey });
  checkRows(client, body.propertyReferenceId, [data]);
  return data;
}

/** `POST /ownerships/{id}/close` with `If-Match`: „Beenden“ with the last day. */
export async function closeOwnership(client: DeClient, ownershipId: string, body: CloseOwnershipInputDto, ifMatch: string): Promise<OwnershipDto> {
  const { data } = await client.post<OwnershipDto>(apiPath`/ownerships/${ownershipId}/close`, { body, ifMatch });
  return checkOne(client, ownershipId, data);
}

/** `POST /ownerships/{id}/void` with `If-Match` and the reason. */
export async function voidOwnership(client: DeClient, ownershipId: string, body: VoidOwnershipInputDto, ifMatch: string): Promise<OwnershipDto> {
  const { data } = await client.post<OwnershipDto>(apiPath`/ownerships/${ownershipId}/void`, { body, ifMatch });
  return checkOne(client, ownershipId, data);
}

/** `POST /property-references/{id}/ownership-changes` (§26.2) with the `Idempotency-Key`; `201` changed, `200` unchanged. */
export async function changeOwnership(
  client: DeClient,
  propertyReferenceId: string,
  body: OwnershipChangeInputDto,
  idempotencyKey: string,
): Promise<{ readonly changed: boolean; readonly data: OwnershipChangeDto }> {
  const { status, data } = await client.post<OwnershipChangeDto>(apiPath`/property-references/${propertyReferenceId}/ownership-changes`, {
    body,
    idempotencyKey,
  });
  checkRows(client, propertyReferenceId, [...data.closed, ...data.created]);
  return { changed: status === 201, data };
}
