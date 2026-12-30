import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, tenth slice: the acquisition confirm route): which error `POST /acquisitions/{id}/confirm` answers first when several inputs are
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
  const acquisitions = {
    create: never,
    get: never,
    list: never,
    listForPropertyReference: never,
    cancel: never,
    confirm: never,
    recordEconomicTransferDate: never,
    alignOwnershipsToTransfer: never,
  };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ acquisitions }) }).listen(0, '127.0.0.1');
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
const idError = 'acquisitionId INVALID_FORMAT';

/** Only the confirm route: the other routes of `api/acquisitions.ts` are not part of this slice (backlog VC-X-144). */
describe('Acquisition confirm route: the first error of several (#627)', () => {
  it('POST /acquisitions/:acquisitionId/confirm: the id, If-Match, the query, the body', async () => {
    const base = await start();
    expect(await fields(base, 'POST', '/acquisitions/not-an-id/confirm?x=1', badBody, badIfMatch)).toEqual([idError, queryError]);
    expect(await fields(base, 'POST', `/acquisitions/${ID}/confirm?x=1`, badBody, badIfMatch)).toEqual(['If-Match INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `/acquisitions/${ID}/confirm?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', `/acquisitions/${ID}/confirm`, badBody)).toContain('unknownField INVALID_FORMAT');
  });
});
