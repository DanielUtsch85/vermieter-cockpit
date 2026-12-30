import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, fifteenth slice: the rent reconciliation routes with the Loan routes' order): which error these routes answer first when several inputs
 * are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. The four routes that check their path values with zod (`…/months/:month`,
 * `…/tenants/:mreTenantId/history`, `…/terms/:mreTenantId/:mreRentTerm`, `…/terms/:mreTenantId`) keep their own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const rentReconciliations = {
    ...commandsWith({}).rentReconciliations,
    create: never,
    get: never,
    list: never,
    release: never,
    suggest: never,
    confirm: never,
    reject: never,
    writeBack: never,
    getWithPresence: never,
    removeFromMre: never,
    splitProposal: never,
    tenants: never,
    transactionCoverage: never,
    acknowledgeReturn: never,
  };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ rentReconciliations }) }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const headers = { authorization: 'Bearer a.b.c', organizationid: REALM, 'content-type': 'application/json' };
/** The fields of a `400 VALIDATION_ERROR`, as `field code`, in the answer's order. */
async function fields(base: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<string[]> {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: { ...headers, ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const answer = (await res.json()) as { error: { code: string; details: { fields: { field: string; code: string }[] } } };
  expect([res.status, answer.error.code]).toEqual([400, 'VALIDATION_ERROR']);
  return answer.error.details.fields.map((f) => `${f.field} ${f.code}`);
}

const queryError = 'x INVALID_FORMAT';
const badBody = { unknownField: 1 };
const badIfMatch = { 'if-match': 'not-a-tag' };
const idError = 'reconciliationId INVALID_FORMAT';
const base = '/rent-reconciliations';

describe('Rent reconciliation routes: the first error of several (#627)', () => {
  it('POST /rent-reconciliations: Idempotency-Key with the query beside it, then the query, then the body', async () => {
    const url = await start();
    expect(await fields(url, 'POST', `${base}?x=1`, badBody, { 'idempotency-key': ' ' })).toEqual(['Idempotency-Key INVALID_FORMAT', queryError]);
    expect(await fields(url, 'POST', `${base}?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(url, 'POST', base, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('POST /rent-reconciliations/suggest: the query, then the body', async () => {
    const url = await start();
    expect(await fields(url, 'POST', `${base}/suggest?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(url, 'POST', `${base}/suggest`, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it.each(['split-proposal', 'tenants', ''])('GET /rent-reconciliations/%s: the query alone', async (path) => {
    const url = await start();
    expect(await fields(url, 'GET', `${base}${path === '' ? '' : `/${path}`}?x=1`)).toContain(queryError);
  });

  it.each(['tenants', ''])('GET /rent-reconciliations/%s: a valid paging value beside the unknown key is read by the schema', async (path) => {
    const url = await start();
    expect(await fields(url, 'GET', `${base}${path === '' ? '' : `/${path}`}?page=1&x=1`)).toEqual([queryError]);
  });

  it.each(['confirm', 'reject', 'write-back-to-mre', 'remove-from-mre', 'release'])(
    'POST /rent-reconciliations/:reconciliationId/%s: the id, If-Match, the query, the body',
    async (command) => {
      const url = await start();
      expect(await fields(url, 'POST', `${base}/not-an-id/${command}?x=1`, badBody, badIfMatch)).toEqual([idError, queryError]);
      expect(await fields(url, 'POST', `${base}/${ID}/${command}?x=1`, badBody, badIfMatch)).toEqual(['If-Match INVALID_FORMAT', queryError]);
      expect(await fields(url, 'POST', `${base}/${ID}/${command}?x=1`, badBody)).toEqual([queryError]);
      expect(await fields(url, 'POST', `${base}/${ID}/${command}`, badBody)).toContain('unknownField INVALID_FORMAT');
    },
  );

  it('POST /rent-reconciliations/:reconciliationId/acknowledge-return: the id, the query, the body', async () => {
    const url = await start();
    expect(await fields(url, 'POST', `${base}/not-an-id/acknowledge-return?x=1`, badBody)).toEqual([idError, queryError]);
    expect(await fields(url, 'POST', `${base}/${ID}/acknowledge-return?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(url, 'POST', `${base}/${ID}/acknowledge-return`, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('GET /rent-reconciliations/:reconciliationId: the id with the query beside it, then the query', async () => {
    const url = await start();
    expect(await fields(url, 'GET', `${base}/not-an-id?checkMre=maybe&x=1`)).toEqual([idError, 'checkMre INVALID_FORMAT', queryError]);
    expect(await fields(url, 'GET', `${base}/${ID}?checkMre=maybe&x=1`)).toEqual(['checkMre INVALID_FORMAT', queryError]);
  });

  it('GET /transactions/:transactionId/rent-reconciliations: the id with the query beside it, then the query', async () => {
    const url = await start();
    expect(await fields(url, 'GET', '/transactions/not-an-id/rent-reconciliations?x=1')).toEqual(['transactionId INVALID_FORMAT', queryError]);
    expect(await fields(url, 'GET', `/transactions/${ID}/rent-reconciliations?x=1`)).toEqual([queryError]);
  });
});
