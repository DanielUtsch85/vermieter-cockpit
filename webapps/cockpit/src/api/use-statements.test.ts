import { beforeAll, describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { loadTaxFixtures, PROPERTY, STATEMENT, useStatement, YEAR, type TaxFixtures } from '../taxes/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import { createUseStatement, listUseStatements, voidUseStatement } from './use-statements';

/**
 * The client contract of „Nutzung im Jahr“ (taxation.md §58ZA, VC-X-134 code PR 2, test 14): path, query and headers as
 * they leave the browser, an answer of another PropertyReference, year or statement refused, never shown (ui-guide.md
 * §7.3), and a void of a statement already `VOID` told apart from one that changed it. Synthetic data only.
 */

let f: TaxFixtures;
beforeAll(async () => {
  f = await loadTaxFixtures();
});

const reached: (readonly Call[])[] = [];
function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  reached.push(calls);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}
const OTHER = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0';
const refusedAsUnexpected = (error: unknown) => error instanceof ApiError && error.status === 200 && error.code === CLIENT_CODES.unexpected;

describe('GET …/use-statements?year=', () => {
  it('the year as query, each item as sent; an item of another property or year refused', async () => {
    const statement = useStatement(f);
    const { client: de, calls } = client(json(200, { items: [statement] }));
    expect(await listUseStatements(de, PROPERTY, YEAR)).toEqual([statement]);
    const url = new URL(calls[0]?.url ?? '', 'https://x');
    expect([calls[0]?.method, url.pathname, url.search]).toEqual(['GET', `/api/v1/property-references/${PROPERTY}/use-statements`, `?year=${YEAR}`]);
    for (const wrong of [{ propertyReferenceId: OTHER }, { year: YEAR + 1 }]) {
      const { client: other } = client(json(200, { items: [{ ...statement, ...wrong }] }));
      await expect(listUseStatements(other, PROPERTY, YEAR)).rejects.toSatisfy(refusedAsUnexpected);
    }
  });
});

describe('POST …/use-statements', () => {
  it('the body as given with the Idempotency-Key and no If-Match; an answer of another year refused', async () => {
    const body = { year: YEAR, periods: [{ from: `${YEAR}-01-01`, until: `${YEAR}-12-31`, use: 'FULL_RENT' as const }] };
    const { client: de, calls } = client(json(201, useStatement(f)));
    expect((await createUseStatement(de, PROPERTY, body, 'key-1')).statementId).toBe(STATEMENT);
    expect(calls[0]?.body).toBe(JSON.stringify(body));
    expect(calls[0]?.headers.get('idempotency-key')).toBe('key-1');
    expect(calls[0]?.headers.get('if-match')).toBeNull();
    const { client: other } = client(json(201, useStatement(f, { year: YEAR + 1 })));
    await expect(createUseStatement(other, PROPERTY, body, 'key-2')).rejects.toSatisfy(refusedAsUnexpected);
  });
});

describe('POST /use-statements/{id}/void', () => {
  it('If-Match with the version read, no key; true when it changed, false for a statement already VOID; another statement refused', async () => {
    const valid = useStatement(f, { version: 3 });
    const changed = { ...valid, status: 'VOID', voidReason: 'Falsch', version: 4 };
    const { client: de, calls } = client(json(200, changed));
    expect(await voidUseStatement(de, valid, { reason: 'Falsch' })).toBe(true);
    expect(new URL(calls[0]?.url ?? '', 'https://x').pathname).toBe(`/api/v1/use-statements/${STATEMENT}/void`);
    expect(calls[0]?.headers.get('if-match')).toBe('"3"');
    expect(calls[0]?.headers.get('idempotency-key')).toBeNull();
    expect(calls[0]?.body).toBe(JSON.stringify({ reason: 'Falsch' }));
    // Voided before by someone else: 200 unchanged with the first reason.
    const { client: before } = client(json(200, { ...valid, status: 'VOID', voidReason: 'Erster Grund', version: 5 }));
    expect(await voidUseStatement(before, valid, { reason: 'Falsch' })).toBe(false);
    const { client: same } = client(json(200, { ...valid, status: 'VOID', voidReason: 'Falsch' }));
    expect(await voidUseStatement(same, valid, { reason: 'Falsch' })).toBe(false);
    const { client: other } = client(json(200, { ...changed, statementId: OTHER }));
    await expect(voidUseStatement(other, valid, { reason: 'Falsch' })).rejects.toSatisfy(refusedAsUnexpected);
  });
});

describe('the integration gate', () => {
  it('every request above is a route of USED_ROUTES, and the three use-statement routes there are all used', () => {
    const routeOf = (call: Call) => {
      const path = new URL(call.url, 'https://x').pathname;
      const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
      return used === undefined ? undefined : `${used[0]} ${used[1]}`;
    };
    const routes = reached.flat().map(routeOf);
    expect(routes).not.toContain(undefined);
    const own = USED_ROUTES.filter(([, path]) => path.includes('use-statements')).map(([method, path]) => `${method} ${path}`);
    expect(new Set(routes)).toEqual(new Set(own));
    expect(own).toEqual([
      'GET /api/v1/property-references/:propertyReferenceId/use-statements',
      'POST /api/v1/property-references/:propertyReferenceId/use-statements',
      'POST /api/v1/use-statements/:statementId/void',
    ]);
  });
});
