import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, fourth slice: the tax rule and tax meaning routes): which error a tax rule or tax meaning route answers first when several inputs are
 * wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const taxation = { listRules: never, getRule: never, taxMeaning: never, depositTaxMeaning: never, anschaffungsnahe: never, taxMeanings: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ taxation }) }).listen(0, '127.0.0.1');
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
/** A route path with `{id}` filled in. */
const at = (route: string, id: string) => route.replace('{id}', id);

describe('Tax rule and tax meaning routes: the first error of several (#627)', () => {
  it.each([['/tax-rules'], ['/tax-rules/DE_CASH_TIMING']])('GET %s: the query', async (path) => {
    const base = await start();
    expect(await fields(base, 'GET', `${path}?x=1`)).toEqual([queryError]);
  });

  it.each([
    ['GET', '/transaction-splits/{id}/tax-meaning', 'splitId', ''],
    ['GET', '/security-deposits/{id}/tax-meaning', 'depositId', ''],
    ['GET', '/acquisitions/{id}/anschaffungsnahe-herstellungskosten', 'acquisitionId', ''],
    ['GET', '/property-references/{id}/tax-meanings', 'propertyReferenceId', 'year=2025&'],
  ])('%s %s: the %s with the query beside it, then the query', async (method, route, id, query) => {
    const base = await start();
    expect(await fields(base, method, `${at(route, 'not-an-id')}?${query}x=1`)).toEqual([`${id} INVALID_FORMAT`, queryError]);
    expect(await fields(base, method, `${at(route, ID)}?${query}x=1`)).toEqual([queryError]);
  });
});
