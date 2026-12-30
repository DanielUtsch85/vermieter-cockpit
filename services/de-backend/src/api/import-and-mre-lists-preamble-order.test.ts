import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, seventeenth slice: the import batch list and the two MRE list routes): which error these routes answer first when several inputs
 * are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. The other routes of `api/imports.ts`, `api/mre-tenant-lease.ts` and
 * `api/mre-rent-notices.ts` keep their own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const imports = { ...commandsWith({}).imports, listBatches: never };
  const mreTenantLeases = { ...commandsWith({}).mreTenantLeases, listDrifts: never };
  const rentNotices = { ...commandsWith({}).rentNotices, sending: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ imports, mreTenantLeases, rentNotices }) }).listen(0, '127.0.0.1');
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

describe('Import batch list and MRE list routes: the first error of several (#627)', () => {
  it('GET /imports: the query with its own errors', async () => {
    const url = await start();
    expect(await fields(url, 'GET', '/imports?status=NOPE&x=1')).toEqual(['status INVALID_FORMAT', queryError]);
    expect(await fields(url, 'GET', '/imports?status=COMPLETED&x=1')).toEqual([queryError]);
  });

  it('GET /mre-lease-drifts: the query with its own errors', async () => {
    const url = await start();
    expect(await fields(url, 'GET', '/mre-lease-drifts?mreTenantId=bad&x=1')).toEqual(['mreTenantId INVALID_FORMAT', queryError]);
    expect(await fields(url, 'GET', `/mre-lease-drifts?mreTenantId=${REALM}&x=1`)).toEqual([queryError]);
  });

  it('GET /mre-rent-notices/sending: the query alone', async () => {
    const url = await start();
    expect(await fields(url, 'GET', '/mre-rent-notices/sending?x=1')).toEqual([queryError]);
  });
});
