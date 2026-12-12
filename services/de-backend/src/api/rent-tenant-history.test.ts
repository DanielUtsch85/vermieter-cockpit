import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessError, type GetTenantHistory, type PrincipalVerifier, type TenantHistory } from '../application/index.js';
import { Money } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/** §37.10 rule 4's HTTP contract (VC-X-97): the path, the query, the answer and the route order. Synthetic values only. */
const REALM = '64b0c0ffee00000000000017';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const eur = (amount: string) => Money.of(amount, 'EUR');

const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(commands: CommandOverrides): Promise<string> {
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith(commands) }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const call = (base: string, path: string) => fetch(`${base}/api/v1${path}`, { headers: { authorization: 'Bearer a.b.c', organizationid: REALM } });
const fieldsOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: { fields?: unknown } } }).error;
const PATH = `/rent-reconciliations/tenants/${TENANT}/history`;

const history: TenantHistory = {
  mreTenantId: TENANT,
  mreStatus: 'AVAILABLE',
  items: [
    {
      mreRentTerm: '2026120100',
      month: '2026-12',
      inMre: true,
      amountDue: eur('850.00'),
      matchedTotal: eur('400.00'),
      reconciliationCount: 1,
      coverage: 'PARTIALLY_MATCHED',
      openAmount: eur('450.00'),
      mre: { state: 'PARTIALLY_PAID', totalAmount: eur('900.00'), balance: eur('50.00'), payment: eur('400.00') },
    },
    {
      mreRentTerm: '2026110100',
      month: '2026-11',
      inMre: false,
      amountDue: null,
      matchedTotal: eur('850.00'),
      reconciliationCount: 1,
      coverage: null,
      openAmount: null,
      mre: null,
    },
  ],
};

describe('GET /api/v1/rent-reconciliations/tenants/{mreTenantId}/history (§37.10 rule 4)', () => {
  it("200 with the items as Money in the order given, no totals; the caller's Authorization header and the Tenant passed on", async () => {
    const seen: Parameters<GetTenantHistory>[0][] = [];
    const base = await start({ rentReconciliations: { tenantHistory: async (input) => (seen.push(input), history) } });
    const res = await call(base, PATH);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      mreTenantId: TENANT,
      mreStatus: 'AVAILABLE',
      items: [
        {
          mreRentTerm: '2026120100',
          month: '2026-12',
          inMre: true,
          amountDue: { amount: '850.00', currency: 'EUR' },
          matchedTotal: { amount: '400.00', currency: 'EUR' },
          reconciliationCount: 1,
          coverage: 'PARTIALLY_MATCHED',
          openAmount: { amount: '450.00', currency: 'EUR' },
          mre: {
            state: 'PARTIALLY_PAID',
            totalAmount: { amount: '900.00', currency: 'EUR' },
            balance: { amount: '50.00', currency: 'EUR' },
            payment: { amount: '400.00', currency: 'EUR' },
          },
        },
        {
          mreRentTerm: '2026110100',
          month: '2026-11',
          inMre: false,
          amountDue: null,
          matchedTotal: { amount: '850.00', currency: 'EUR' },
          reconciliationCount: 1,
          coverage: null,
          openAmount: null,
          mre: null,
        },
      ],
    });
    expect(seen).toEqual([{ principal: expect.objectContaining({ mreRealmId: REALM }), authorizationHeader: 'Bearer a.b.c', mreTenantId: TENANT }]);
  });

  it('NOT_RETURNED and UNAVAILABLE answer 200 with the DE side', async () => {
    for (const mreStatus of ['NOT_RETURNED', 'UNAVAILABLE'] as const) {
      const degraded: TenantHistory = { mreTenantId: TENANT, mreStatus, items: [{ ...history.items[1]!, inMre: null }] };
      const base = await start({ rentReconciliations: { tenantHistory: async () => degraded } });
      const res = await call(base, PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ mreStatus, items: [{ mreRentTerm: '2026110100', inMre: null, mre: null }] });
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });

  it('the route is not answered by /{reconciliationId} nor by /tenants', async () => {
    let historyCalls = 0;
    let otherCalls = 0;
    const base = await start({
      rentReconciliations: {
        tenantHistory: async () => (historyCalls++, history),
        get: async () => (otherCalls++, Promise.reject(new Error('not this route'))),
        tenants: async () => (otherCalls++, Promise.reject(new Error('not this route'))),
      },
    });
    expect((await call(base, PATH)).status).toBe(200);
    expect([historyCalls, otherCalls]).toEqual([1, 0]);
  });

  it('a malformed mreTenantId is 400 with field mreTenantId; any query parameter by its name; no command runs', async () => {
    let calls = 0;
    const base = await start({ rentReconciliations: { tenantHistory: async () => (calls++, history) } });
    for (const bad of ['6512F0C2A1B2C3D4E5F60A01', '6512f0c2a1b2c3d4e5f60a0', '6512f0c2a1b2c3d4e5f60a011', 'abc', 'zzzzzzzzzzzzzzzzzzzzzzzz']) {
      const res = await call(base, `/rent-reconciliations/tenants/${bad}/history`);
      expect(res.status, bad).toBe(400);
      const error = await fieldsOf(res);
      expect([error.code, error.details?.fields], bad).toEqual(['VALIDATION_ERROR', [{ field: 'mreTenantId', code: 'INVALID_FORMAT' }]]);
    }
    for (const query of ['zzz=1', 'from=2026-01', 'page=1']) {
      const res = await call(base, `${PATH}?${query}`);
      expect(res.status, query).toBe(400);
      expect((await fieldsOf(res)).details?.fields, query).toEqual([{ field: query.split('=')[0], code: 'INVALID_FORMAT' }]);
    }
    expect(calls).toBe(0);
  });

  it('a refused token or caller is passed through (401, 403), never degraded', async () => {
    for (const [error, status] of [
      [new AccessError('UNAUTHENTICATED', 'x'), 401],
      [new AccessError('FORBIDDEN', 'x'), 403],
    ] as const) {
      const base = await start({ rentReconciliations: { tenantHistory: async () => Promise.reject(error) } });
      expect((await call(base, PATH)).status).toBe(status);
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });
});
