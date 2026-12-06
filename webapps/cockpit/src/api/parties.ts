import type { CreatePartyInputDto, PartyDto } from '@vermieter-cockpit/de-backend/client-contract';
import type { DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkRealm } from './transactions';

export type { CreatePartyInputDto, PartyDto };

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
