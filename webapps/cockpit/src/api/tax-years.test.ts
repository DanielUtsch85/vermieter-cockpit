import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { loadTaxFixtures, NORA, PROPERTY, view, YEAR, type TaxFixtures } from '../taxes/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import { getTaxYear } from './tax-years';

/**
 * The client contract of „Steuern“, code PR 1 (VC-X-131 rules 2 and 5; tests 9 and 10; mutation „an AfA route added to
 * USED_ROUTES“): path and query as they leave the browser, the answers the client refuses, and the integration gate:
 * every request of the area is a route of `USED_ROUTES`, every route of „Steuern“ there is used, none is an AfA route.
 */

let f: TaxFixtures;
const reached: Call[] = [];

beforeAll(async () => {
  f = await loadTaxFixtures();
});

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: Call | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return { method: call?.method, path: url.pathname, search: url.search };
};

function routeOf(call: Call): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

/** The routes of „Steuern“ (the Parties and PropertyReferences it reads for names are step 2's and the financing area's). */
const isSteuernRoute = (path: string) =>
  /\/tax-(years|meanings|rules|classifications)|\/tax-meaning$|anschaffungsnahe/.test(path) && !/tax-confirmations/.test(path);
const AFA = /depreciation|afa|anschaffungsnahe|building-value|cost-classif/i;

describe('GET …/tax-years/{year} (rule 2)', () => {
  it('the property level without a query, the owner level with ownerPartyId; each answer as sent', async () => {
    const property = view(f);
    const owner = view(f, { ownerPartyId: NORA });
    const { client: de, calls } = client(json(200, property), json(200, owner));
    expect(await getTaxYear(de, PROPERTY, YEAR, null)).toEqual(property);
    expect(await getTaxYear(de, PROPERTY, YEAR, NORA)).toEqual(owner);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`, search: '' },
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`, search: `?ownerPartyId=${NORA}` },
    ]);
    reached.push(...calls);
  });

  it('an answer of another property, year, owner or level is refused (test 10)', async () => {
    const cases: readonly [Record<string, unknown>, string | null][] = [
      [{ propertyReferenceId: NORA }, null],
      [{ year: YEAR - 1 }, null],
      [{ level: 'OWNER' }, null],
      [{ ownerPartyId: NORA, level: 'OWNER' }, null],
      [{ ownerPartyId: PROPERTY, level: 'OWNER' }, NORA],
      [{ ownerPartyId: NORA, level: 'PROPERTY' }, NORA],
    ];
    for (const [overrides, ownerPartyId] of cases) {
      const answer = view(f, { ownerPartyId, overrides });
      const { client: de, calls } = client(json(200, answer));
      await expect(getTaxYear(de, PROPERTY, YEAR, ownerPartyId)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
      reached.push(...calls);
    }
  });
});

describe('the integration gate (test 9)', () => {
  afterAll(() => {
    reached.length = 0;
  });

  it('every request reaches a route of USED_ROUTES, every route of „Steuern“ there is used, and none is an AfA route', () => {
    const routes = reached.map(routeOf);
    expect(routes).not.toContain(undefined);
    const steuern = USED_ROUTES.filter(([, path]) => isSteuernRoute(path)).map(([method, path]) => `${method} ${path}`);
    expect(new Set(routes)).toEqual(new Set(steuern));
    expect(steuern).toEqual(['GET /api/v1/property-references/:propertyReferenceId/tax-years/:year']);
    expect(steuern.filter((route) => AFA.test(route))).toEqual([]);
    // VC-X-131: no AfA route anywhere in USED_ROUTES (the Erwerbe gate asserts the same, api/acquisitions.test.ts).
    expect(USED_ROUTES.filter(([, path]) => AFA.test(path))).toEqual([]);
  });
});
