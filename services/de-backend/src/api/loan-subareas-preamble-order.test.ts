import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, thirteenth slice: the loan allocation, debt and terms routes with the Loan routes' order): which error these
 * routes answer first when several inputs are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. The `…/void` routes of allocations, balance statements and terms (two path
 * ids) keep their own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const loanTerms = { create: never, void: never, list: never, schedule: never, proposal: never };
  const loanDebt = { remainingDebt: never, payments: never, createStatement: never, voidStatement: never, listStatements: never };
  const loanAllocations = { create: never, void: never, list: never, on: never, propertyLoans: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ loanTerms, loanDebt, loanAllocations }) }).listen(0, '127.0.0.1');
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
const loanIdError = 'loanId INVALID_FORMAT';

describe('Loan allocation, debt and terms routes: the first error of several (#627)', () => {
  it.each(['allocations', 'balance-statements', 'terms'])('POST /loans/:loanId/%s: the id, Idempotency-Key, the query, the body', async (path) => {
    const base = await start();
    const badKey = { 'idempotency-key': ' ' };
    expect(await fields(base, 'POST', `/loans/not-an-id/${path}?x=1`, badBody, badKey)).toEqual([loanIdError, queryError]);
    expect(await fields(base, 'POST', `/loans/${ID}/${path}?x=1`, badBody, badKey)).toEqual(['Idempotency-Key INVALID_FORMAT', queryError]);
    expect(await fields(base, 'POST', `/loans/${ID}/${path}?x=1`, badBody)).toEqual([queryError]);
    expect(await fields(base, 'POST', `/loans/${ID}/${path}`, badBody)).toContain('unknownField INVALID_FORMAT');
  });

  it.each(['allocations', 'remaining-debt', 'payments?year=2020&', 'balance-statements', 'terms', 'schedule', 'payment-proposal?transactionId=' + ID + '&'])(
    'GET /loans/:loanId/%s: the id with the query beside it, then the query',
    async (path) => {
      const base = await start();
      const url = (id: string) => `/loans/${id}/${path.includes('?') ? path : `${path}?`}x=1`;
      expect(await fields(base, 'GET', url('not-an-id'))).toEqual([loanIdError, queryError]);
      expect(await fields(base, 'GET', url(ID))).toEqual([queryError]);
    },
  );

  it('GET /property-references/:propertyReferenceId/loans: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/property-references/not-an-id/loans?x=1')).toEqual(['propertyReferenceId INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', `/property-references/${ID}/loans?x=1`)).toEqual([queryError]);
  });

  it('the own errors of the query ride along: GET /loans/:loanId/schedule with to before from, GET …/payment-proposal without transactionId', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/loans/not-an-id/schedule?from=2024-02-01&to=2024-01-01&x=1')).toEqual([loanIdError, 'to BEFORE_FROM', queryError]);
    expect(await fields(base, 'GET', '/loans/not-an-id/payment-proposal?x=1')).toEqual([loanIdError, 'transactionId REQUIRED', queryError]);
  });
});
