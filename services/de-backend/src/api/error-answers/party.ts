import { MreTenantNotFoundError, PartyNotFoundError } from '../../application/index.js';
import { answer, on } from './answer.js';

/**
 * The answers to the party module's errors (part of the central table, `../error-answers.ts`). The refusals of
 * `application/parties.ts` and `application/party-external-references.ts` are values answered by `parties.ts` and
 * `party-external-references.ts` (VC-X-142); `PartyNotFoundError` and `MreTenantNotFoundError` stay for the other
 * modules.
 */
export const PARTY_ANSWERS = [
  on(MreTenantNotFoundError, (error) => answer(404, 'NOT_FOUND', 'MRE Tenant not found in this Realm.', { externalId: error.externalId })),
  on(PartyNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Party not found.', { partyId: error.partyId })),
];
