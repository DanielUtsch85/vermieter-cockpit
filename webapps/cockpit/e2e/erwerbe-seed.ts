import { ACCOUNT_IBAN, call, DE, HEADER, idOf, MRE, row, type Realm, type Seed } from './stack';

/**
 * Realm G of the Erwerbe walk (VC-X-128; acquisition.md amendment of 2026-12-25, test 11), seeded by the spec itself
 * through the loopback ports, like stack.ts: an MRE flat linked in DE, a seller holding it 1/1 since 01.01.2025, a buyer,
 * and the purchase price's debit of 200.000,00 on 01.04.2026, imported on a bank account, split onto the flat and
 * confirmed, so „Zahlung verknüpfen“ offers it. The Acquisition, its ownership change, cost and allocations are made in
 * the browser. Made-up names and amounts, the published example IBAN.
 */

export const ACQUISITION_PROPERTY_NAME = 'E2E Kaufwohnung';
export const SELLER_NAME = 'E2E Verkaeuferin Erwerb';
export const BUYER_NAME = 'E2E Kaeuferin Erwerb';

const PRICE_CSV = [
  HEADER,
  row('01.04.2026', 'E2E Notaranderkonto', 'DE02120300000000202051', 'Kaufpreis Kaufwohnung (synthetisch)', '-200.000,00', '50.000,00'),
].join('\n');

export interface AcquisitionSeed {
  readonly realmG: Realm;
  readonly priceDebitG: string;
}

export async function seedAcquisitionRealm(s: Seed): Promise<AcquisitionSeed> {
  const token = async () => idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
  const members = [{ name: 'Admin', email: s.admin, role: 'administrator', registered: true }];
  const name = `E2E Erwerbe ${Date.now()}`;
  const realmG: Realm = {
    id: idOf(await call(MRE, 'POST', '/realms', { token: await token(), json: { name, currency: 'EUR', locale: 'de-DE', members } }), '_id'),
    name,
  };
  const inG = async (base: string, method: string, path: string, init: { json?: unknown; form?: FormData } = {}) =>
    call(base, method, path, { ...init, token: await token(), realm: realmG.id });
  const property = idOf(
    await inG(MRE, 'POST', '/properties', { json: { type: 'apartment', name: ACQUISITION_PROPERTY_NAME, surface: 70, price: 800 } }),
    '_id',
  );
  const reference = idOf(
    await inG(DE, 'POST', '/property-references/link', { json: { mreRealmId: realmG.id, mrePropertyId: property } }),
    'propertyReferenceId',
  );
  const person = async (displayName: string) =>
    idOf(await inG(DE, 'POST', '/parties', { json: { partyType: 'PERSON', displayName, firstName: 'E2E', lastName: displayName } }), 'partyId');
  const seller = await person(SELLER_NAME);
  await person(BUYER_NAME);
  await inG(DE, 'POST', '/ownerships', { json: { propertyReferenceId: reference, ownerPartyId: seller, share: '1/1', validFrom: '2025-01-01' } });
  const account = idOf(
    await inG(DE, 'POST', '/financial-accounts', { json: { accountType: 'BANK', displayName: 'E2E Girokonto Erwerb', currency: 'EUR', iban: ACCOUNT_IBAN } }),
    'financialAccountId',
  );
  const form = new FormData();
  form.set('metadata', JSON.stringify({ financialAccountId: account, adapterId: 'generic-csv', adapterVersion: '2', preset: 'vr-banking' }));
  form.set('file', new Blob([PRICE_CSV], { type: 'text/csv' }), 'e2e-umsaetze-erwerb.csv');
  await inG(DE, 'POST', '/imports/bank-transactions', { form });
  const list = await inG(DE, 'GET', `/transactions?financialAccountId=${account}&page=1&pageSize=50`);
  const items = (list?.['items'] ?? []) as { transactionId: string }[];
  const priceDebitG = idOf(items[0], 'transactionId');
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  await inG(DE, 'PUT', `/transactions/${priceDebitG}/splits`, {
    json: { splits: [{ amount: eur('200000.00'), financialCategoryCode: 'ACQUISITION', propertyReferenceId: reference }] },
  });
  await inG(DE, 'POST', `/transactions/${priceDebitG}/confirm`);
  return { realmG, priceDebitG };
}
