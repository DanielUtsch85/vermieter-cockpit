import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * #627 (backlog VC-X-144, eleventh slice: the acquisition cost, payment and purchase-part confirmation routes with the Loan routes' order):
 * which error these routes answer first when several inputs are wrong at once, pinned before the preamble moved into `readRouteInput` and unchanged by it. The order is the Loan
 * routes' one: the query is read first (its errors ride along with a path or header error, §58W rule 5), then the path
 * id, `If-Match`, `Idempotency-Key`, a refused query, the body. No command is reached. The routes with two path ids (`…/costs/:costId/void`,
 * `…/payments/:paymentId/unlink`, `…/purchase-part-confirmations/:confirmationId/withdraw`) keep their own preamble.
 */
const REALM = '64b0c0ffee0000000000000a';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(): Promise<string> {
  const never = () => Promise.reject(new Error('the command must not be reached'));
  const acquisitionCosts = { createCost: never, voidCost: never, listCosts: never, linkPayment: never, unlinkPayment: never, listPayments: never };
  const purchasePartConfirmations = { confirm: never, list: never, withdraw: never };
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ acquisitionCosts, purchasePartConfirmations }) }).listen(
    0,
    '127.0.0.1',
  );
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
const idError = 'acquisitionId INVALID_FORMAT';
const idemError = 'Idempotency-Key INVALID_FORMAT';

describe('Acquisition cost, payment and purchase-part confirmation routes: the first error of several (#627)', () => {
  it.each(['costs', 'payments', 'purchase-part-confirmations'])(
    'POST /acquisitions/:acquisitionId/%s: the id, Idempotency-Key, the query, the body',
    async (path) => {
      const base = await start();
      const badKey = { 'idempotency-key': ' ' };
      expect(await fields(base, 'POST', `/acquisitions/not-an-id/${path}?x=1`, badBody, badKey)).toEqual([idError, queryError]);
      expect(await fields(base, 'POST', `/acquisitions/${ID}/${path}?x=1`, badBody, badKey)).toEqual([idemError, queryError]);
      expect(await fields(base, 'POST', `/acquisitions/${ID}/${path}?x=1`, badBody)).toEqual([queryError]);
      expect(await fields(base, 'POST', `/acquisitions/${ID}/${path}`, badBody)).toContain('unknownField INVALID_FORMAT');
    },
  );

  it('GET /acquisitions/:acquisitionId/costs: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/acquisitions/not-an-id/costs?status=NOPE&x=1')).toEqual([idError, 'status INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', `/acquisitions/${ID}/costs?status=NOPE&x=1`)).toEqual(['status INVALID_FORMAT', queryError]);
  });

  it('GET /acquisitions/:acquisitionId/payments: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/acquisitions/not-an-id/payments?counting=maybe&x=1')).toEqual([idError, 'counting INVALID_FORMAT', queryError]);
    expect(await fields(base, 'GET', `/acquisitions/${ID}/payments?counting=maybe&x=1`)).toEqual(['counting INVALID_FORMAT', queryError]);
  });

  it('GET /acquisitions/:acquisitionId/purchase-part-confirmations: the id with the query beside it, then the query', async () => {
    const base = await start();
    expect(await fields(base, 'GET', '/acquisitions/not-an-id/purchase-part-confirmations?x=1')).toEqual([idError, queryError]);
    expect(await fields(base, 'GET', `/acquisitions/${ID}/purchase-part-confirmations?x=1`)).toEqual([queryError]);
  });
});
