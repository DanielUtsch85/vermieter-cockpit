import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, sixteenth slice: the create and list routes of financial accounts, property references, transactions and
 * financial categories): which error these routes answer first when several inputs
 * are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. The routes of these files that check a path id with `RESOURCE_ID.test` and
 * keep its case, `POST /transactions` (it rewrites a body error) and `GET /financial-categories/:code` keep their own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const propertyReferences = { link: never, refresh: never, get: never, list: never };
  const financialAccounts = { create: never, close: never, get: never, list: never };
  const transactions = { ...commandsWith({}).transactions, list: never };
  const financialCategories = { list: never, get: never };
  server = createApp({
    isReady: async () => true,
    verifyPrincipal: admin,
    ...commandsWith({ propertyReferences, financialAccounts, transactions, financialCategories }),
  }).listen(0, '127.0.0.1');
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

describe('Financial account, property reference, transaction and category routes: the first error of several (#627)', () => {
  it('POST /financial-accounts: Idempotency-Key with the query beside it, then the query, then the body', async () => {
    const url = await start();
    expect(await fields(url, 'POST', '/financial-accounts?x=1', badBody, { 'idempotency-key': ' ' })).toEqual(['Idempotency-Key INVALID_FORMAT', queryError]);
    expect(await fields(url, 'POST', '/financial-accounts?x=1', badBody)).toEqual([queryError]);
    expect(await fields(url, 'POST', '/financial-accounts', badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it('POST /property-references/link: the query, then the body', async () => {
    const url = await start();
    expect(await fields(url, 'POST', '/property-references/link?x=1', badBody)).toEqual([queryError]);
    expect(await fields(url, 'POST', '/property-references/link', badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it.each(['/financial-accounts?status=NOPE&', '/property-references?externalReferenceState=NOPE&', '/transactions?', '/financial-categories?'])(
    'GET %s…: the query alone',
    async (path) => {
      const url = await start();
      expect(await fields(url, 'GET', `${path}x=1`)).toContain(queryError);
    },
  );

  it.each(['/financial-accounts', '/property-references', '/transactions'])(
    'GET %s: a valid paging value beside the unknown key is read by the schema',
    async (path) => {
      const url = await start();
      expect(await fields(url, 'GET', `${path}?page=1&x=1`)).toEqual([queryError]);
    },
  );
});
