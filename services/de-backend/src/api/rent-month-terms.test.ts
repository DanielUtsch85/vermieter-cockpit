import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessError, type GetMonthTerms, type MonthTerms, type PrincipalVerifier } from '../application/index.js';
import { Money } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/** §37.8's HTTP contract (#440, VC-X-86): the path, the query, the answer and the route order. Synthetic values only. */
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

const month: MonthTerms = {
  month: '2026-12',
  mreStatus: 'AVAILABLE',
  items: [
    {
      mreTenantId: TENANT,
      mreRentTerm: '2026120100',
      inMre: true,
      amountDue: eur('850.00'),
      matchedTotal: eur('400.00'),
      reconciliationCount: 1,
      coverage: 'PARTIALLY_MATCHED',
      openAmount: eur('450.00'),
      mre: { state: 'PARTIALLY_PAID', totalAmount: eur('900.00'), balance: eur('50.00'), payment: eur('400.00') },
      notices: [{ document: 'rentcall_reminder', sentAt: '2026-12-08T09:30:00.000Z' }],
      returnHints: [],
    },
    {
      mreTenantId: TENANT,
      mreRentTerm: '2026121500',
      inMre: false,
      amountDue: null,
      matchedTotal: eur('0.00'),
      reconciliationCount: 1,
      coverage: null,
      openAmount: null,
      mre: null,
      notices: null,
      returnHints: [],
    },
  ],
  totals: { amountDue: eur('850.00'), matchedTotal: eur('400.00'), openAmount: eur('450.00'), overpaidAmount: eur('0.00') },
};

describe('GET /api/v1/rent-reconciliations/months/{month} (§37.8)', () => {
  it('200 with the items as Money in the order given; the Authorization header of the caller and the month passed on', async () => {
    const seen: Parameters<GetMonthTerms>[0][] = [];
    const base = await start({ rentReconciliations: { monthTerms: async (input) => (seen.push(input), month) } });
    const res = await call(base, '/rent-reconciliations/months/2026-12');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      month: '2026-12',
      mreStatus: 'AVAILABLE',
      items: [
        {
          mreTenantId: TENANT,
          mreRentTerm: '2026120100',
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
          notices: [{ document: 'rentcall_reminder', sentAt: '2026-12-08T09:30:00.000Z' }],
          returnHints: [],
        },
        {
          mreTenantId: TENANT,
          mreRentTerm: '2026121500',
          inMre: false,
          amountDue: null,
          matchedTotal: { amount: '0.00', currency: 'EUR' },
          reconciliationCount: 1,
          coverage: null,
          openAmount: null,
          mre: null,
          notices: null,
          returnHints: [],
        },
      ],
      totals: {
        amountDue: { amount: '850.00', currency: 'EUR' },
        matchedTotal: { amount: '400.00', currency: 'EUR' },
        openAmount: { amount: '450.00', currency: 'EUR' },
        overpaidAmount: { amount: '0.00', currency: 'EUR' },
      },
    });
    expect(seen).toEqual([{ principal: expect.objectContaining({ mreRealmId: REALM }), authorizationHeader: 'Bearer a.b.c', month: '2026-12' }]);
  });

  it('UNAVAILABLE answers totals null and mre null (§37.9)', async () => {
    const down: MonthTerms = { month: '2026-12', mreStatus: 'UNAVAILABLE', items: [{ ...month.items[1]!, inMre: null }], totals: null };
    const base = await start({ rentReconciliations: { monthTerms: async () => down } });
    const body = (await (await call(base, '/rent-reconciliations/months/2026-12')).json()) as { totals: unknown; items: { mre: unknown }[] };
    expect([body.totals, body.items.map((i) => i.mre)]).toEqual([null, [null]]);
  });

  it('the route is not answered by /{reconciliationId}: months/2026-12 is no 400 for an invalid reconciliationId', async () => {
    let monthCalls = 0;
    let getCalls = 0;
    const base = await start({
      rentReconciliations: {
        monthTerms: async () => (monthCalls++, month),
        get: async () => (getCalls++, Promise.reject(new Error('not this route'))),
      },
    });
    const res = await call(base, '/rent-reconciliations/months/2026-12');
    expect(res.status).toBe(200);
    expect([monthCalls, getCalls]).toEqual([1, 0]);
    // Counter-check: a one-segment path that is no UUID is answered by /{reconciliationId} with exactly that 400.
    const single = await call(base, '/rent-reconciliations/months');
    expect(single.status).toBe(400);
    expect((await fieldsOf(single)).details?.fields).toEqual([{ field: 'reconciliationId', code: 'INVALID_FORMAT' }]);
    expect([monthCalls, getCalls]).toEqual([1, 0]);
  });

  it('a month that is not YYYY-MM of a real month is 400 with field month; any query parameter by its name; no command runs', async () => {
    let calls = 0;
    const base = await start({ rentReconciliations: { monthTerms: async () => (calls++, month) } });
    for (const bad of ['2026-13', '2026-00', '2026-1', '202612', '2026-12-01', 'abc', '2026-1x', '%20026-12']) {
      const res = await call(base, `/rent-reconciliations/months/${bad}`);
      expect(res.status, bad).toBe(400);
      const error = await fieldsOf(res);
      expect([error.code, error.details?.fields], bad).toEqual(['VALIDATION_ERROR', [{ field: 'month', code: 'INVALID_FORMAT' }]]);
    }
    for (const query of ['zzz=1', 'page=1', 'status=CONFIRMED', `mreTenantId=${TENANT}`]) {
      const res = await call(base, `/rent-reconciliations/months/2026-12?${query}`);
      expect(res.status, query).toBe(400);
      expect((await fieldsOf(res)).details?.fields, query).toEqual([{ field: query.split('=')[0], code: 'INVALID_FORMAT' }]);
    }
    // A bad month and a parameter: both named, the month first.
    expect((await fieldsOf(await call(base, '/rent-reconciliations/months/2026-13?zzz=1'))).details?.fields).toEqual([
      { field: 'month', code: 'INVALID_FORMAT' },
      { field: 'zzz', code: 'INVALID_FORMAT' },
    ]);
    expect(calls).toBe(0);
    // Any month of the form is answered, a past and a future one (decision 4).
    for (const ok of ['1999-01', '2099-12']) expect((await call(base, `/rent-reconciliations/months/${ok}`)).status, ok).toBe(200);
    expect(calls).toBe(2);
  });

  it('a refused token or caller is passed through (401, 403), never degraded', async () => {
    for (const [error, status] of [
      [new AccessError('UNAUTHENTICATED', 'x'), 401],
      [new AccessError('FORBIDDEN', 'x'), 403],
    ] as const) {
      const base = await start({ rentReconciliations: { monthTerms: async () => Promise.reject(error) } });
      expect((await call(base, '/rent-reconciliations/months/2026-12')).status).toBe(status);
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });
});
