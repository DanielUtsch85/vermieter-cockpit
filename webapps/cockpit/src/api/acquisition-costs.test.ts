import { describe, expect, it } from 'vitest';
import { ACQ, ACQ_2, ALLOC, allocationDto, ASSET, cost, COST, payment, PAYMENT, paymentsOf, splitDto } from '../erwerbe/fixtures.test-support';
import { USED_ROUTES } from '../gate/backend-pin';
import { listItem, page, PROPERTY, REALM_A, REALM_B, TX } from '../transactions/fixtures.test-support';
import {
  BOOKING_CHOOSER_PAGE_SIZE,
  createAllocation,
  createCost,
  getOwnerAllocation,
  linkPayment,
  listAllocations,
  listCosts,
  listPayableBookings,
  listPayments,
  unlinkPayment,
  voidCost,
} from './acquisition-costs';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';

/**
 * The client contract of „Erwerbe“, code PRs 2 and 3 (VC-X-128 rules 7, 8, 9 and 13; tests 9 and 10; mutations 1 and 3): path,
 * query, `If-Match` and `Idempotency-Key` as they leave the browser, the answers the client refuses, and the integration
 * gate for the costs, payments and allocations: every request is a route of `USED_ROUTES` and every such route is used.
 * Synthetic data.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: Call | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return {
    method: call?.method,
    path: url.pathname,
    search: url.search,
    ifMatch: call?.headers.get('if-match'),
    key: call?.headers.get('idempotency-key'),
    body: JSON.parse(call?.body ?? 'null') as unknown,
  };
};

function routeOf(call: Call): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

const isCostsRoute = (path: string) =>
  /^\/api\/v1\/acquisitions\/:acquisitionId\/(costs|payments|land-building-allocations?|owner-allocation)(\/|$)/.test(path);
const reached: Call[] = [];
const base = `/api/v1/acquisitions/${ACQ}`;

describe('the requests of „Kosten und Zahlungen“ and „Aufteilung“ (rules 7 and 8, test 9; mutations 1 and 3)', () => {
  it('costs: the list, create with the key of the intent, void with If-Match and the reason', async () => {
    const { client: de, calls } = client(
      json(200, { items: [cost()] }),
      json(201, cost(), { etag: '"1"' }),
      json(200, cost({ status: 'VOID', version: 2 }), { etag: '"2"' }),
    );
    await listCosts(de, ACQ);
    const body = { category: 'NOTARY' as const, amount: { amount: '1500.00', currency: 'EUR' } };
    await createCost(de, ACQ, body, 'key-1');
    await voidCost(de, cost(), { reason: 'Doppelt erfasst' }, '"1"');
    reached.push(...calls);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `${base}/costs`, search: '', ifMatch: null, key: null, body: null },
      { method: 'POST', path: `${base}/costs`, search: '', ifMatch: null, key: 'key-1', body },
      { method: 'POST', path: `${base}/costs/${COST}/void`, search: '', ifMatch: '"1"', key: null, body: { reason: 'Doppelt erfasst' } },
    ]);
  });

  it('payments: the list with the price, link with the key (`null` for the price), unlink with If-Match and the reason', async () => {
    const { client: de, calls } = client(
      json(200, paymentsOf([payment()])),
      json(201, payment(), { etag: '"1"' }),
      json(200, payment({ unlinkedAt: '2026-04-05T09:00:00.000Z', version: 2 }), { etag: '"2"' }),
    );
    expect((await listPayments(de, ACQ)).purchasePrice.paymentStatus).toBe('EXPECTED');
    const body = { transactionId: TX, acquisitionCostId: null, amount: { amount: '1000.00', currency: 'EUR' } };
    await linkPayment(de, ACQ, body, 'key-2');
    await unlinkPayment(de, payment(), { reason: 'Falsche Buchung' }, '"1"');
    reached.push(...calls);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `${base}/payments`, search: '', ifMatch: null, key: null, body: null },
      { method: 'POST', path: `${base}/payments`, search: '', ifMatch: null, key: 'key-2', body },
      { method: 'POST', path: `${base}/payments/${PAYMENT}/unlink`, search: '', ifMatch: '"1"', key: null, body: { reason: 'Falsche Buchung' } },
    ]);
  });

  it('allocations: the list, create with the key and the body as given (`supersedes`, the parts), never with If-Match', async () => {
    const { client: de, calls } = client(json(200, { current: allocationDto(), items: [allocationDto()] }), json(201, allocationDto()));
    expect((await listAllocations(de, ACQ)).current?.allocationId).toBe(ALLOC);
    const body = {
      totalAllocableAmount: { amount: '250000.00', currency: 'EUR' },
      landAmount: { amount: '50000.00', currency: 'EUR' },
      buildingAmount: { amount: '195000.00', currency: 'EUR' },
      method: 'APPRAISAL' as const,
      supersedes: ALLOC,
      movableParts: [
        { depreciationAssetId: ASSET, amount: { amount: '5000.00', currency: 'EUR' }, remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'Gutachten' },
      ],
    };
    await createAllocation(de, ACQ, body, 'key-3');
    reached.push(...calls);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `${base}/land-building-allocations`, search: '', ifMatch: null, key: null, body: null },
      { method: 'POST', path: `${base}/land-building-allocation`, search: '', ifMatch: null, key: 'key-3', body },
    ]);
  });

  it('the bookings of „Zahlung verknüpfen“ (question 5): the property, CONFIRMED and RECONCILED, current, the range, first page of 50', async () => {
    const { client: de, calls } = client(json(200, page([listItem({ direction: 'OUTFLOW' })], { pageSize: 50 })), json(200, page([], { pageSize: 50 })));
    await listPayableBookings(de, PROPERTY, { from: '2026-03-01', to: '2026-06-30' });
    await listPayableBookings(de, PROPERTY, { from: '', to: '' });
    expect(BOOKING_CHOOSER_PAGE_SIZE).toBe(50);
    expect(calls.map((c) => request(c).search)).toEqual([
      `?propertyReferenceId=${PROPERTY}&status=CONFIRMED%2CRECONCILED&current=true&bookingDateFrom=2026-03-01&bookingDateTo=2026-06-30&page=1&pageSize=50`,
      `?propertyReferenceId=${PROPERTY}&status=CONFIRMED%2CRECONCILED&current=true&page=1&pageSize=50`,
    ]);
    expect(calls.map((c) => request(c).path)).toEqual(['/api/v1/transactions', '/api/v1/transactions']);
  });

  it('the split per owner (rule 9, code PR 3): one read without query, If-Match or key; the answer as sent', async () => {
    const answer = splitDto();
    const { client: de, calls } = client(json(200, answer));
    expect(await getOwnerAllocation(de, ACQ)).toEqual(answer);
    reached.push(...calls);
    expect(calls.map(request)).toEqual([{ method: 'GET', path: `${base}/owner-allocation`, search: '', ifMatch: null, key: null, body: null }]);
  });

  it('the integration gate (rule 13, test 10): every request reaches a route of USED_ROUTES, and every route of code PRs 2 and 3 there is used', () => {
    const routes = reached.map(routeOf);
    expect(routes).not.toContain(undefined);
    expect(new Set(routes)).toEqual(new Set(USED_ROUTES.filter(([, path]) => isCostsRoute(path)).map(([method, path]) => `${method} ${path}`)));
    expect(new Set(routes).size).toBe(9);
    // Never §58B, §59D or a depreciation route (VC-X-128 rule 13, question 1 variant B). Narrowed with „Steuern“ code PR 3
    // (VC-X-131): the 15 % check (§58B) is „Steuern“'s route and never reached here; the rest stays global.
    expect(routes.filter((route) => route !== undefined && /anschaffungsnahe/i.test(route))).toEqual([]);
    expect(USED_ROUTES.filter(([, path]) => /depreciation|afa|building-value|cost-classif/i.test(path))).toEqual([]);
  });

  it('an answer for another Acquisition, cost, payment or Realm is refused, never shown', async () => {
    const refused = (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const other = { acquisitionId: ACQ_2 };
    const { client: de } = client(
      json(200, { items: [cost(other)] }),
      json(200, paymentsOf([payment(other)])),
      json(200, { current: null, items: [allocationDto(other)] }),
      json(201, cost(other)),
      json(200, cost({ costId: ACQ_2 })),
      json(201, payment({ transactionId: ACQ_2 })),
      json(200, payment({ paymentId: ACQ_2 })),
      json(201, allocationDto(other)),
      json(200, page([listItem({ mreRealmId: REALM_B, direction: 'OUTFLOW' })])),
      json(200, splitDto(other)),
    );
    await refused(listCosts(de, ACQ));
    await refused(listPayments(de, ACQ));
    await refused(listAllocations(de, ACQ));
    await refused(createCost(de, ACQ, { category: 'NOTARY', amount: { amount: '1.00', currency: 'EUR' } }, 'k'));
    await refused(voidCost(de, cost(), { reason: 'x' }, '"1"'));
    await refused(linkPayment(de, ACQ, { transactionId: TX, acquisitionCostId: null, amount: { amount: '1.00', currency: 'EUR' } }, 'k'));
    await refused(unlinkPayment(de, payment(), { reason: 'x' }, '"1"'));
    await refused(
      createAllocation(
        de,
        ACQ,
        {
          totalAllocableAmount: { amount: '1.00', currency: 'EUR' },
          landAmount: { amount: '0.00', currency: 'EUR' },
          buildingAmount: { amount: '1.00', currency: 'EUR' },
          method: 'OTHER',
          supersedes: null,
        },
        'k',
      ),
    );
    await refused(listPayableBookings(de, PROPERTY, { from: '', to: '' }), CLIENT_CODES.realmMismatch);
    await refused(getOwnerAllocation(de, ACQ));
  });
});
