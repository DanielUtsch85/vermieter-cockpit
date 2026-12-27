import { describe, expect, it } from 'vitest';
import { ACQ, ACQ_2, dayOf, draft, OWN_BUYER, OWN_SELLER, ownership, sellerRow } from '../erwerbe/fixtures.test-support';
import { KAI, loan, NORA } from '../financing/fixtures.test-support';
import { USED_ROUTES } from '../gate/backend-pin';
import { page, PROPERTY, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import {
  alignOwnerships,
  cancelAcquisition,
  confirmAcquisition,
  createAcquisition,
  getAcquisition,
  listAcquisitionPage,
  listFinancingLoans,
  recordTransferDate,
} from './acquisitions';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  changeOwnership,
  closeOwnership,
  createOwnership,
  HISTORY_PAGE_SIZE,
  readOwnershipHistory,
  readOwnershipsOn,
  readWholeHistory,
  voidOwnership,
} from './ownerships';

/**
 * The client contract of the area „Erwerbe“, code PR 1 (VC-X-128 rules 2–6 and 13; tests 9 and 10; mutations 1, 14):
 * path, query, `If-Match` and `Idempotency-Key` as they leave the browser, the answers the client refuses, and the
 * integration gate: every request of the area is a route of `USED_ROUTES` and every such route is used. Synthetic data.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: Call | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return { method: call?.method, path: url.pathname, search: url.search, ifMatch: call?.headers.get('if-match'), key: call?.headers.get('idempotency-key') };
};

function routeOf(call: Call): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

/**
 * The routes of „Erwerbe“ of code PR 1 (the Parties, Loans and PropertyReferences are the financing area's and step 2's;
 * code PR 2's costs, payments and allocations and code PR 3's split per owner are gated in acquisition-costs.test.ts).
 */
const isErwerbeRoute = (path: string) =>
  (path.startsWith('/api/v1/acquisitions') || path.startsWith('/api/v1/ownerships') || /\/ownership(s|-changes)$/.test(path)) &&
  !/\/(costs|payments|land-building-allocations?|owner-allocation|anschaffungsnahe-herstellungskosten)(\/|$)/.test(path);
const aligned = { acquisition: draft({ version: 4 }), extended: [sellerRow()], moved: [ownership()], completeness: 'COMPLETE', shareSum: '1/1' };
const changed = {
  propertyReferenceId: PROPERTY,
  effectiveDate: '2026-04-01',
  reason: 'Kauf',
  closed: [sellerRow()],
  created: [ownership()],
  completeness: 'COMPLETE',
  shareSum: '1/1',
};
const reached: Call[] = [];

describe('the requests of „Erwerbe“ (rules 2–6, test 9; mutation 1)', () => {
  it('the Acquisitions: list with the query as given, read with its ETag, create with a key, the commands with If-Match', async () => {
    const { client: de, calls } = client(
      json(200, page([draft()])),
      json(200, draft(), { etag: '"3"' }),
      json(201, draft()),
      json(200, draft({ status: 'CANCELLED', version: 4 })),
      json(200, draft({ status: 'CONFIRMED', version: 4 })),
      json(200, draft({ version: 4 })),
      json(200, aligned, { etag: '"4"' }),
    );
    await listAcquisitionPage(de, { status: 'DRAFT', page: '1', pageSize: '50' });
    expect(await getAcquisition(de, ACQ)).toEqual({ data: draft(), etag: '"3"' });
    await createAcquisition(
      de,
      {
        propertyReferenceId: PROPERTY,
        purchasePrice: { amount: '250000.00', currency: 'EUR' },
        acquiredShare: '1/1',
        contractDate: '2026-03-01',
        buyerPartyIds: [NORA],
        sellerPartyIds: [KAI],
        sourceReferences: ['Kaufvertrag'],
      },
      'key-1',
    );
    await cancelAcquisition(de, ACQ, { reason: 'Doppelt' }, '"3"');
    await confirmAcquisition(de, ACQ, '"3"');
    await recordTransferDate(de, ACQ, { economicTransferDate: '2026-04-01', sourceReferences: ['Protokoll'] }, '"3"', 'key-2');
    await alignOwnerships(de, ACQ, { sourceReferences: ['Protokoll'] }, '"4"', 'key-3');
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: '/api/v1/acquisitions', search: '?status=DRAFT&page=1&pageSize=50', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/acquisitions/${ACQ}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: '/api/v1/acquisitions', search: '', ifMatch: null, key: 'key-1' },
      { method: 'POST', path: `/api/v1/acquisitions/${ACQ}/cancel`, search: '', ifMatch: '"3"', key: null },
      { method: 'POST', path: `/api/v1/acquisitions/${ACQ}/confirm`, search: '', ifMatch: '"3"', key: null },
      { method: 'POST', path: `/api/v1/acquisitions/${ACQ}/economic-transfer-date`, search: '', ifMatch: '"3"', key: 'key-2' },
      { method: 'POST', path: `/api/v1/acquisitions/${ACQ}/align-ownerships-to-transfer`, search: '', ifMatch: '"4"', key: 'key-3' },
    ]);
    // §28.1 takes an empty body; the others as given.
    expect(calls[4]?.body).toBe('{}');
    expect(calls[3]?.body).toBe(JSON.stringify({ reason: 'Doppelt' }));
    reached.push(...calls);
  });

  it('the Ownerships: a day with `asOf`, the history paged, create and change with a key, close and void with If-Match', async () => {
    const { client: de, calls } = client(
      json(200, dayOf('2026-03-31', [sellerRow()])),
      json(200, page([ownership()], { pageSize: 50 })),
      json(201, ownership({ acquisitionId: null })),
      json(200, sellerRow({ validUntil: '2026-03-31', version: 2 })),
      json(200, ownership({ status: 'VOID', version: 3 })),
      json(201, changed),
      json(200, changed),
    );
    await readOwnershipsOn(de, PROPERTY, '2026-03-31');
    await readOwnershipHistory(de, PROPERTY, { page: 2, pageSize: 50 });
    await createOwnership(de, { propertyReferenceId: PROPERTY, ownerPartyId: KAI, share: '1/1', validFrom: '2020-01-01' }, 'key-1');
    await closeOwnership(de, OWN_SELLER, { validUntil: '2026-03-31' }, '"1"');
    await voidOwnership(de, OWN_BUYER, { reason: 'Falsch' }, '"2"');
    const body = { effectiveDate: '2026-04-01', reason: 'Kauf', close: [OWN_SELLER], create: [{ ownerPartyId: NORA, share: '1/1' }], acquisitionId: ACQ };
    expect((await changeOwnership(de, PROPERTY, body, 'key-2')).changed).toBe(true);
    // §26.2: a 200 is the unchanged answer, a 201 a change (also a replay).
    expect((await changeOwnership(de, PROPERTY, body, 'key-3')).changed).toBe(false);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/ownerships`, search: '?asOf=2026-03-31', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/ownerships`, search: '?page=2&pageSize=50', ifMatch: null, key: null },
      { method: 'POST', path: '/api/v1/ownerships', search: '', ifMatch: null, key: 'key-1' },
      { method: 'POST', path: `/api/v1/ownerships/${OWN_SELLER}/close`, search: '', ifMatch: '"1"', key: null },
      { method: 'POST', path: `/api/v1/ownerships/${OWN_BUYER}/void`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/property-references/${PROPERTY}/ownership-changes`, search: '', ifMatch: null, key: 'key-2' },
      { method: 'POST', path: `/api/v1/property-references/${PROPERTY}/ownership-changes`, search: '', ifMatch: null, key: 'key-3' },
    ]);
    expect(JSON.parse(calls[5]?.body ?? 'null')).toEqual(body);
    reached.push(...calls);
  });

  it('the whole history: pageSize 200, page by page until `total` (mutation 14); an empty page ends it', async () => {
    const rows = Array.from({ length: 201 }, (_, i) => ownership({ ownershipId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }));
    const { client: de, calls } = client(
      json(200, page(rows.slice(0, 200), { pageSize: 200, total: 201 })),
      json(200, page(rows.slice(200), { page: 2, pageSize: 200, total: 201 })),
    );
    expect(await readWholeHistory(de, PROPERTY)).toHaveLength(201);
    expect(calls.map((c) => request(c).search)).toEqual(['?page=1&pageSize=200', '?page=2&pageSize=200']);
    expect(HISTORY_PAGE_SIZE).toBe(200);
    const empty = client(json(200, page([], { pageSize: 200, total: 5 })));
    expect(await readWholeHistory(empty.client, PROPERTY)).toEqual([]);
    expect(empty.calls).toHaveLength(1);
  });

  it('„Finanziert durch“: GET /loans with this acquisitionId, first page of 200', async () => {
    const { client: de, calls } = client(json(200, page([loan({ acquisitionId: ACQ })], { pageSize: 200 })));
    await listFinancingLoans(de, ACQ);
    expect(request(calls[0])).toEqual({ method: 'GET', path: '/api/v1/loans', search: `?acquisitionId=${ACQ}&page=1&pageSize=200`, ifMatch: null, key: null });
  });

  it('the integration gate (rule 13, test 10): every request reaches a route of USED_ROUTES, and every route of „Erwerbe“ there is used', () => {
    const routes = reached.map(routeOf);
    expect(routes).not.toContain(undefined);
    expect(new Set(routes)).toEqual(new Set(USED_ROUTES.filter(([, path]) => isErwerbeRoute(path)).map(([method, path]) => `${method} ${path}`)));
    // Never §58B, §59D or a depreciation route (VC-X-128 rule 13). Narrowed with „Steuern“ code PR 3 (VC-X-131): the 15 %
    // check (§58B) is „Steuern“'s route, so „Erwerbe“ itself never reaches it (its rule 13, question 8: a link only after
    // its own go); depreciation, AfA, building value and §59D stay forbidden in all of USED_ROUTES.
    expect(routes.filter((route) => route !== undefined && /anschaffungsnahe/i.test(route))).toEqual([]);
    expect(USED_ROUTES.filter(([, path]) => /depreciation|afa|building-value|cost-classif/i.test(path))).toEqual([]);
  });

  it('an answer of another Realm, Acquisition, property or day is refused, never shown', async () => {
    const refused = async (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const { client: de } = client(
      json(200, page([draft({ mreRealmId: REALM_B })])),
      json(200, draft({ acquisitionId: ACQ_2 })),
      json(200, draft({ status: 'CONFIRMED', acquisitionId: ACQ_2 })),
      json(200, dayOf('2026-04-01', [])),
      json(200, page([ownership({ propertyReferenceId: ACQ_2 })])),
      json(200, ownership({ ownershipId: OWN_SELLER })),
      json(200, page([loan({ acquisitionId: ACQ_2 })])),
      json(200, { ...aligned, moved: [ownership({ mreRealmId: REALM_B })] }),
    );
    await refused(listAcquisitionPage(de, {}), CLIENT_CODES.realmMismatch);
    await refused(getAcquisition(de, ACQ));
    await refused(confirmAcquisition(de, ACQ, '"3"'));
    await refused(readOwnershipsOn(de, PROPERTY, '2026-03-31'));
    await refused(readOwnershipHistory(de, PROPERTY, { page: 1, pageSize: 50 }));
    await refused(voidOwnership(de, OWN_BUYER, { reason: 'x' }, '"1"'));
    await refused(listFinancingLoans(de, ACQ));
    await refused(alignOwnerships(de, ACQ, { sourceReferences: ['x'] }, '"3"', 'k'), CLIENT_CODES.realmMismatch);
  });
});
