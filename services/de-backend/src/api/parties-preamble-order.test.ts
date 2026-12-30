import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, twelfth slice: the party routes and the party external reference routes with the Loan routes' order): which
 * error these routes answer first when several inputs are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. `POST …/external-references/:externalReferenceId/end` (two path ids) keeps
 * its own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const parties = { create: never, get: never, list: never, amend: never, deactivate: never };
  const externalReferences = { create: never, end: never, list: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ parties, externalReferences }) }).listen(0, '127.0.0.1');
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
const idError = 'partyId INVALID_FORMAT';

describe('Party and party external reference routes: the first error of several (#627)', () => {
  it('POST /parties: Idempotency-Key with the query beside it, then the query, then the body', async () => {
    const base = await start();
    expect(await fields(base, 'POST', '/parties?x=1', badBody, { 'idempotency-key': ' ' })).toEqual(['Idempotency-Key INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', '/parties?x=1', badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', '/parties', badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('GET /parties: the query alone; GET /parties/:partyId: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/parties?status=NOPE&x=1')).toEqual(['status INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', '/parties/not-an-id?x=1')).toEqual([idError, queryError]);
    expect(await fields(base, 'GET', `/parties/${ID}?x=1`)).toEqual([queryError]);
  });

  it.each(['amend', 'deactivate'])('POST /parties/:partyId/%s: the id, If-Match, the query, the body', async (command) => {
    const base = await start();
    expect(await fields(base, 'POST', `/parties/not-an-id/${command}?x=1`, badBody, badIfMatch)).toEqual([idError, queryError]);
    expect(await fields(base, 'POST', `/parties/${ID}/${command}?x=1`, badBody, badIfMatch)).toEqual(['If-Match INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `/parties/${ID}/${command}?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', `/parties/${ID}/${command}`, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('POST /parties/:partyId/external-references: the id, the query, the body', async () => {
    const base = await start();
    expect(await fields(base, 'POST', '/parties/not-an-id/external-references?x=1', badBody)).toEqual([idError, queryError]);
    expect(await fields(base, 'POST', `/parties/${ID}/external-references?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', `/parties/${ID}/external-references`, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('GET /parties/:partyId/external-references: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/parties/not-an-id/external-references?status=NOPE&x=1')).toEqual([idError, 'status INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', `/parties/${ID}/external-references?status=NOPE&x=1`)).toEqual(['status INVALID_FORMAT', queryError]);
  });
});
