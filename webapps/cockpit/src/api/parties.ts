import type {
  AmendPartyInputDto,
  CreatePartyInputDto,
  DeactivatePartyInputDto,
  PageDto,
  PartyDto,
  PartyRoleDto,
  PartyWithUsesDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';
import type { Read } from './wegs';

export type { AmendPartyInputDto, CreatePartyInputDto, DeactivatePartyInputDto, PartyDto, PartyRoleDto, PartyWithUsesDto };

/**
 * `POST /parties` (api-design.md §19.1) for „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des
 * Projektinhabers, 2026-12-06), with the `Idempotency-Key` of the user's intent (scope `party.create`, §15): the same
 * body after a lost answer is sent with the same key and never creates a second Party; a replay answers the Party of the
 * first request. The answer must belong to the Realm asked for, be the type and name sent and be active (it is offered
 * as lender or borrower at once, §41.1 `PARTY_INACTIVE`); anything else is refused, never shown or chosen.
 */
export async function createParty(client: DeClient, body: CreatePartyInputDto, idempotencyKey: string, signal?: AbortSignal): Promise<PartyDto> {
  const { data } = await client.post<PartyDto>('/parties', { body, idempotencyKey, ...(signal === undefined ? {} : { signal }) });
  checkRealm(client.realmId, [data]);
  if (typeof data.partyId !== 'string' || data.partyType !== body.partyType || data.displayName !== body.displayName || data.status !== 'ACTIVE') {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Party than the one created.');
  }
  return data;
}

const unexpected = () => new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another Party than the one asked for.');

function checkParty<T extends PartyDto>(client: DeClient, partyId: string, data: T): T {
  checkRealm(client.realmId, [data]);
  if (typeof data.partyId !== 'string' || data.partyId.toLowerCase() !== partyId.toLowerCase()) throw unexpected();
  return data;
}

/**
 * `GET /parties` with the query of the page „Personen“ (parties/party-list-params.ts: `name`, `partyType`, `status`,
 * paging), each item with its `uses` (api-design §19.2 rule 1, VC-X-167).
 */
export async function listPartiesWithUses(client: DeClient, query: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<PageDto<PartyWithUsesDto>> {
  const { data } = await client.get<PageDto<PartyWithUsesDto>>('/parties', { query, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

/** `GET /parties/{id}` with its `uses` and the `ETag` every command of the page sends as `If-Match`. */
export async function getParty(client: DeClient, partyId: string, signal?: AbortSignal): Promise<Read<PartyWithUsesDto>> {
  const { data, etag } = await client.get<PartyWithUsesDto>(apiPath`/parties/${partyId}`, withSignal(signal));
  checkParty(client, partyId, data);
  return { data, etag: etag ?? ifMatchForVersion(data.version) };
}

/** `POST /parties/{id}/amend` for „Umbenennen“ (§19.2 rule 3): only the changed name fields, with `If-Match`. */
export async function amendParty(client: DeClient, partyId: string, body: AmendPartyInputDto, ifMatch: string): Promise<PartyDto> {
  const { data } = await client.post<PartyDto>(apiPath`/parties/${partyId}/amend`, { body, ifMatch });
  return checkParty(client, partyId, data);
}

/**
 * `POST /parties/{id}/deactivate` for „Ungültig setzen“ (§19.2 rule 2), with `If-Match`. A Party in use is refused with
 * `409 PARTY_IN_USE`; an inactive one answers as it is (the `200` no-op).
 */
export async function deactivateParty(client: DeClient, partyId: string, body: DeactivatePartyInputDto, ifMatch: string): Promise<PartyDto> {
  const { data } = await client.post<PartyDto>(apiPath`/parties/${partyId}/deactivate`, { body, ifMatch });
  return checkParty(client, partyId, data);
}
