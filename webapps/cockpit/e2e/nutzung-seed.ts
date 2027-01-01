import { call, DE, idOf, MRE, type Realm, type Seed } from './stack';

/**
 * Realm N of the walk „Nutzung im Jahr“ (VC-X-134 code PR 2; taxation.md §58ZA), seeded by the spec itself through the
 * loopback ports, like stack.ts: an MRE property linked to DE, one owner with 1/1 from 2026-01-01 and no use statement,
 * so 2026 has every day without a statement. Made-up names; no booking (the walk reads no amounts).
 */

export const USE_PROPERTY_NAME = 'E2E Nutzungswohnung';

export interface UseSeed {
  readonly realmN: Realm;
  readonly referenceN: string;
}

export async function seedUseRealm(s: Seed): Promise<UseSeed> {
  const token = async () => idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
  const members = [{ name: 'Admin', email: s.admin, role: 'administrator', registered: true }];
  const name = `E2E Nutzung ${Date.now()}`;
  const realmN: Realm = {
    id: idOf(await call(MRE, 'POST', '/realms', { token: await token(), json: { name, currency: 'EUR', locale: 'de-DE', members } }), '_id'),
    name,
  };
  const inN = async (base: string, method: string, path: string, json?: unknown) => call(base, method, path, { json, token: await token(), realm: realmN.id });
  const property = idOf(await inN(MRE, 'POST', '/properties', { type: 'apartment', name: USE_PROPERTY_NAME, surface: 48, price: 700 }), '_id');
  const referenceN = idOf(await inN(DE, 'POST', '/property-references/link', { mreRealmId: realmN.id, mrePropertyId: property }), 'propertyReferenceId');
  const owner = idOf(
    await inN(DE, 'POST', '/parties', { partyType: 'PERSON', displayName: 'E2E Nutzerin', firstName: 'E2E', lastName: 'Nutzerin' }),
    'partyId',
  );
  await inN(DE, 'POST', '/ownerships', { propertyReferenceId: referenceN, ownerPartyId: owner, share: '1/1', validFrom: '2026-01-01' });
  return { realmN, referenceN };
}
