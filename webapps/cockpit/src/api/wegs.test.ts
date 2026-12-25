import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { page, PROPERTY, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { membership, MEMBERSHIP, MEMBERSHIP_OTHER, plan, PLAN, PLAN_2, weg, WEG, WEG_OTHER } from '../weg/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  amendMembership,
  amendWeg,
  createMembership,
  createPlan,
  createWeg,
  endMembership,
  getMembership,
  getWeg,
  listMemberships,
  listPlans,
  listWegs,
  voidMembership,
  voidPlan,
  voidWeg,
} from './wegs';

/**
 * The client contract of the area „WEG“, code PR 1 (VC-X-127 rules 2–6 and 12): path, query, `If-Match` and
 * `Idempotency-Key` as they leave the browser, the answers the client refuses, and the integration gate: every WEG
 * request is a route of `USED_ROUTES` and every WEG route of `USED_ROUTES` is used. Synthetic data only.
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

const isWegRoute = (path: string) => path.startsWith('/api/v1/wegs') || path.startsWith('/api/v1/weg-');
const VOID = { reason: 'Test' };
const PLAN_BODY = {
  financialYear: 2026,
  effectiveFrom: '2026-01-01',
  monthlyHausgeld: { amount: '300.00', currency: 'EUR' as const },
  monthlyReserveContribution: { amount: '50.00', currency: 'EUR' as const },
  recoverableCosts: { amount: '2400.00', currency: 'EUR' as const },
  nonRecoverableCosts: { amount: '1200.00', currency: 'EUR' as const },
};

describe('the requests (rules 2–6)', () => {
  it('reads with their query; the ETag of a read, else the version; commands with If-Match and no key, creates with the key and no If-Match', async () => {
    const { client: de, calls } = client(
      json(200, page([weg()])),
      json(200, weg(), { etag: '"7"' }),
      json(200, weg()),
      json(201, weg()),
      json(200, weg()),
      json(200, weg()),
      json(200, page([membership()])),
      json(200, membership()),
      json(201, membership()),
      json(200, membership()),
      json(200, membership()),
      json(200, membership()),
      json(200, page([plan()])),
      json(201, plan()),
      json(200, plan()),
    );
    await listWegs(de, { status: 'ACTIVE', page: '1', pageSize: '50' });
    expect((await getWeg(de, WEG)).etag).toBe('"7"');
    expect((await getWeg(de, WEG)).etag).toBe('"3"');
    await createWeg(de, { displayName: 'WEG Teststraße 1', financialYearStartMonth: 1 }, 'key-1');
    await amendWeg(de, WEG, { notes: null }, '"3"');
    await voidWeg(de, WEG, VOID, '"3"');
    await listMemberships(de, WEG);
    await getMembership(de, MEMBERSHIP);
    await createMembership(de, WEG, { propertyReferenceId: PROPERTY, miteigentumsanteil: '125.5/10000', validFrom: '2026-01-01' }, 'key-2');
    await amendMembership(de, MEMBERSHIP, { notes: 'x' }, '"2"');
    await endMembership(de, MEMBERSHIP, { validUntil: '2026-12-31' }, '"2"');
    await voidMembership(de, MEMBERSHIP, VOID, '"2"');
    await listPlans(de, MEMBERSHIP);
    await createPlan(de, MEMBERSHIP, PLAN_BODY, 'key-3');
    await voidPlan(de, PLAN, VOID, '"1"');
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: '/api/v1/wegs', search: '?status=ACTIVE&page=1&pageSize=50', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}`, search: '', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: '/api/v1/wegs', search: '', ifMatch: null, key: 'key-1' },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/amend`, search: '', ifMatch: '"3"', key: null },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/void`, search: '', ifMatch: '"3"', key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}/memberships`, search: '?status=ACTIVE%2CVOID&page=1&pageSize=200', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/weg-memberships/${MEMBERSHIP}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/memberships`, search: '', ifMatch: null, key: 'key-2' },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/amend`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/end`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/void`, search: '', ifMatch: '"2"', key: null },
      {
        method: 'GET',
        path: `/api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`,
        search: '?status=ACTIVE%2CVOID&page=1&pageSize=200',
        ifMatch: null,
        key: null,
      },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`, search: '', ifMatch: null, key: 'key-3' },
      { method: 'POST', path: `/api/v1/weg-economic-plans/${PLAN}/void`, search: '', ifMatch: '"1"', key: null },
    ]);
    // The integration gate (rule 12): every request reaches a WEG route of USED_ROUTES, and every such route is used.
    const reached = calls.map(routeOf);
    expect(reached).not.toContain(undefined);
    expect(new Set(reached)).toEqual(new Set(USED_ROUTES.filter(([, path]) => isWegRoute(path)).map(([method, path]) => `${method} ${path}`)));
  });

  it('an answer of another Realm, WEG, membership or plan is refused, never shown', async () => {
    const refused = async (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const { client: de } = client(
      json(200, page([weg({ mreRealmId: REALM_B })])),
      json(200, weg({ wegId: WEG_OTHER })),
      json(200, page([membership({ wegId: WEG_OTHER })])),
      json(200, membership({ membershipId: MEMBERSHIP_OTHER })),
      json(200, page([plan({ membershipId: MEMBERSHIP_OTHER })])),
      json(200, plan({ economicPlanId: PLAN_2 })),
    );
    await refused(listWegs(de, {}), CLIENT_CODES.realmMismatch);
    await refused(getWeg(de, WEG));
    await refused(listMemberships(de, WEG));
    await refused(getMembership(de, MEMBERSHIP));
    await refused(listPlans(de, MEMBERSHIP));
    await refused(voidPlan(de, PLAN, VOID, '"1"'));
  });
});
