import type {
  AmendSecurityDepositInputDto,
  CloseSecurityDepositInputDto,
  CreateSecurityDepositInputDto,
  PageDto,
  SecurityDepositDto,
  VoidSecurityDepositInputDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';

export type { AmendSecurityDepositInputDto, CloseSecurityDepositInputDto, CreateSecurityDepositInputDto, SecurityDepositDto, VoidSecurityDepositInputDto };

/**
 * The cockpit's area „Kautionen“ (api-design.md §47 amendment of 2026-12-23, VC-X-125 rules 2–5 and 7): the Realm's
 * security deposits, one deposit with its cash, the create with the `Idempotency-Key` of the intent, and the four
 * commands, each with `If-Match` (the deposit's ETag, else its version) and no key. No route outside `USED_ROUTES`
 * (gate/backend-pin.ts) is called; `GET …/tax-meaning` belongs to the tax year, not to this area.
 *
 * A deposit names its Realm (`mreRealmId`) and is checked as every Realm-bound DTO; an answer for another deposit than
 * the one asked for is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function checkDeposit(client: DeClient, securityDepositId: string, data: SecurityDepositDto): SecurityDepositDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.securityDepositId !== 'string' || !same(data.securityDepositId, securityDepositId)) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another security deposit than the one asked for.');
  }
  return data;
}

/** `GET /security-deposits` with the list's query (deposit-list-params.ts: `status`, `state`, `mreTenantId`, `holdingFinancialAccountId`, paging). */
export async function listDeposits(client: DeClient, query: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<PageDto<SecurityDepositDto>> {
  const { data } = await client.get<PageDto<SecurityDepositDto>>('/security-deposits', { query, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

export interface DepositRead {
  readonly deposit: SecurityDepositDto;
  /** The `ETag` read with it; every command sends it as `If-Match`. */
  readonly etag: string;
}

/**
 * `GET /security-deposits/{id}` (§47.1, §47.4) with its cash. `checkMre` only on the user's request (rule 3, decided
 * question 3): each such read asks MRE live.
 */
export async function getDeposit(client: DeClient, securityDepositId: string, checkMre: boolean, signal?: AbortSignal): Promise<DepositRead> {
  const { data, etag } = await client.get<SecurityDepositDto>(apiPath`/security-deposits/${securityDepositId}`, {
    ...(checkMre ? { query: { checkMre: 'true' } } : {}),
    ...withSignal(signal),
  });
  checkDeposit(client, securityDepositId, data);
  return { deposit: data, etag: etag ?? ifMatchForVersion(data.version) };
}

/**
 * `POST /security-deposits` (§47.1) with the `Idempotency-Key` of the user's intent: a replay answers the deposit of the
 * first request. The answer belongs to the Realm and names the Tenant sent; anything else is refused, never shown.
 */
export async function createDeposit(client: DeClient, body: CreateSecurityDepositInputDto, idempotencyKey: string): Promise<SecurityDepositDto> {
  const { data } = await client.post<SecurityDepositDto>('/security-deposits', { body, idempotencyKey });
  checkRealm(client.realmId, [data]);
  if (data.mreTenantId !== body.mreTenantId) throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Tenant than the one sent.');
  return data;
}

async function depositCommand(
  client: DeClient,
  securityDepositId: string,
  tail: 'amend' | 'void' | 'close' | 'reopen',
  body: unknown,
  ifMatch: string,
): Promise<SecurityDepositDto> {
  const { data } = await client.post<SecurityDepositDto>(apiPath`/security-deposits/${securityDepositId}/${tail}`, { body, ifMatch });
  return checkDeposit(client, securityDepositId, data);
}

/** `POST …/amend` (§47.1): only the changed fields; `mreTenantId` is never sent. */
export const amendDeposit = (client: DeClient, id: string, body: AmendSecurityDepositInputDto, ifMatch: string) =>
  depositCommand(client, id, 'amend', body, ifMatch);

/** `POST …/void` (§47.1) with the reason. */
export const voidDeposit = (client: DeClient, id: string, body: VoidSecurityDepositInputDto, ifMatch: string) =>
  depositCommand(client, id, 'void', body, ifMatch);

/** `POST …/close` (§47.4). */
export const closeDeposit = (client: DeClient, id: string, body: CloseSecurityDepositInputDto, ifMatch: string) =>
  depositCommand(client, id, 'close', body, ifMatch);

/** `POST …/reopen` (§47.4) with an empty body. */
export const reopenDeposit = (client: DeClient, id: string, ifMatch: string) => depositCommand(client, id, 'reopen', {}, ifMatch);
