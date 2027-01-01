import type { Transaction } from 'kysely';
import type { Database } from './schema.js';

/**
 * Whether the Party exists in the Realm, read `FOR SHARE` (api-design §19.2 rule 2, VC-X-167): a concurrent
 * `deactivate` of it waits for the calling write or is waited for. Any status is allowed; the caller decides.
 */
export async function sharedPartyExists(trx: Transaction<Database>, partyId: string, mreRealmId: string): Promise<boolean> {
  const row = await trx.selectFrom('party').select('id').where('id', '=', partyId).where('mre_realm_id', '=', mreRealmId).forShare().executeTakeFirst();
  return row !== undefined;
}
