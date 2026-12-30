import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, seventh slice: the RentalContractReference routes): which error a RentalContractReference
 * route answers first when several inputs are wrong at once, pinned before the preamble moved into `readRouteInput` and
 * unchanged by it. The order is the Loan routes' one: the query is read first (its errors ride along with a path or
 * header error, §58W rule 5), then the path id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is
 * reached.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const rentalContractReferences = { create: never, get: never, list: never, amend: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ rentalContractReferences }) }).listen(0, '127.0.0.1');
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

const badBody = { unknownField: 1 };
const badKey = { 'idempotency-key': ' ' };
const badIfMatch = { 'if-match': 'nope' };
const queryError = 'x INVALID_FORMAT';
const base0 = '/rental-contract-references';

describe('RentalContractReference routes: the first error of several (#627)', () => {
  it('POST /rental-contract-references: Idempotency-Key, the query, the body', async () => {
    const base = await start();
    expect(await fields(base, 'POST', `${base0}?x=1`, badBody, badKey)).toEqual(['Idempotency-Key INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `${base0}?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', base0, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('GET /rental-contract-references: the query alone (mreTenantId is its one key)', async () => {
    const base = await start();
    expect(await fields(base, 'GET', `${base0}?x=1`)).toEqual(['mreTenantId REQUIRED', queryError]);
  });

  it('GET /rental-contract-references/{id}: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', `${base0}/not-an-id?x=1`)).toEqual(['rentalContractReferenceId INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', `${base0}/${ID}?x=1`)).toEqual([queryError]);
  });

  it('POST /rental-contract-references/{id}/amend: the id, If-Match, the query, the body', async () => {
    const base = await start();
    const route = (id: string) => `${base0}/${id}/amend`;
    expect(await fields(base, 'POST', `${route('not-an-id')}?x=1`, badBody, badIfMatch)).toEqual(['rentalContractReferenceId INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `${route(ID)}?x=1`, badBody, badIfMatch)).toEqual(['If-Match INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `${route(ID)}?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', route(ID), badBody)).toContain('unknownField INVALID_FORMAT');
  });
});
