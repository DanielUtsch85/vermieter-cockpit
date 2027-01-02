import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BorrowerChangeNotLastError,
  BorrowerChangeRefusedError,
  FirstBorrowerPeriodError,
  LoanBorrowerPeriodNotFoundError,
  LoanNotActiveError,
  LoanNotFoundError,
  type LoanBorrowerPeriodView,
  type PrincipalVerifier,
} from '../application/index.js';
import type { BusinessDate } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/**
 * VC-X-149 HTTP contract (`financing.md` "Amendment of 2027-01-01: a dated history of a Loan's borrowers", rules 3 and
 * 4): the strict body (reason required, 1–20 borrowers, `DUPLICATE`), the `201` with the period and its `ETag`, the
 * replay header, the `422` codes with their details, the two `409` reasons of the void, the `404` of a period, `?asOf=`.
 * Without a database (the commands are stubs); the rules are tested in the domain, past the repository and end to end.
 * Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const L = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const BP = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const LATER = '3b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const [A, B] = ['aaaaaaaa-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000'];
const period: LoanBorrowerPeriodView = {
  id: BP,
  loanId: L,
  status: 'VALID',
  validFrom: '2025-07-01' as BusinessDate,
  validUntil: null,
  borrowerPartyIds: [A],
  reason: 'Entlassung aus der Mithaft (synthetisch)',
  createdAt: new Date('2027-01-02T10:00:00.000Z'),
  voidedAt: null,
  voidReason: null,
  version: 1,
};
const dto = {
  borrowerPeriodId: BP,
  loanId: L,
  status: 'VALID',
  validFrom: '2025-07-01',
  validUntil: null,
  borrowerPartyIds: [A],
  reason: 'Entlassung aus der Mithaft (synthetisch)',
  createdAt: '2027-01-02T10:00:00.000Z',
  voidedAt: null,
  voidReason: null,
  version: 1,
};
const body = { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: 'Entlassung aus der Mithaft (synthetisch)' };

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
const headers = { authorization: 'Bearer a.b.c', organizationid: REALM, 'content-type': 'application/json' };
const call = (base: string, method: string, path: string, b?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}/api/v1${path}`, { method, headers: { ...headers, ...extra }, ...(b === undefined ? {} : { body: JSON.stringify(b) }) });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: unknown } }).error;
const path = `/loans/${L}/borrower-changes`;
const failing = (error: Error) => async () => {
  throw error;
};

describe('POST /api/v1/loans/{loanId}/borrower-changes (VC-X-149 rule 3)', () => {
  it('201 with the period and its ETag; If-Match and the key passed on; a replay is marked', async () => {
    const seen: unknown[] = [];
    const base = await start({
      loanBorrowerChanges: {
        create: async (input) => {
          seen.push(input);
          return { period, replayed: seen.length > 1 };
        },
      },
    });
    const res = await call(
      base,
      'POST',
      path,
      { ...body, reason: '  Entlassung aus der Mithaft (synthetisch) ' },
      { 'idempotency-key': 'k1', 'if-match': '"3"' },
    );
    expect([res.status, res.headers.get('etag'), res.headers.get('idempotent-replayed')]).toEqual([201, '"1"', null]);
    expect(await res.json()).toEqual(dto);
    expect(seen[0]).toMatchObject({
      loanId: L,
      validFrom: '2025-07-01',
      borrowerPartyIds: [A],
      reason: body.reason,
      expectedVersions: [3],
      idempotencyKey: 'k1',
    });
    const again = await call(base, 'POST', path, body, { 'idempotency-key': 'k1' });
    expect([again.status, again.headers.get('idempotent-replayed')]).toEqual([201, 'true']);
  });

  it('400 with every field error at once: required fields, 0 or 21 borrowers, a duplicate, an empty reason, unknown fields', async () => {
    const base = await start({});
    const fields = async (b: unknown) => ((await errorOf(await call(base, 'POST', path, b))).details as { fields: unknown[] }).fields;
    expect(await fields({})).toEqual([
      { field: 'validFrom', code: 'REQUIRED' },
      { field: 'borrowerPartyIds', code: 'REQUIRED' },
      { field: 'reason', code: 'REQUIRED' },
    ]);
    expect(await fields({ ...body, borrowerPartyIds: [], reason: '   ', zzz: 1 })).toEqual([
      { field: 'borrowerPartyIds', code: expect.any(String) },
      { field: 'reason', code: expect.any(String) },
      { field: 'zzz', code: 'INVALID_FORMAT' },
    ]);
    expect(await fields({ ...body, borrowerPartyIds: Array.from({ length: 21 }, (_, i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`) })).toEqual(
      [{ field: 'borrowerPartyIds', code: expect.any(String) }],
    );
    expect(await fields({ ...body, borrowerPartyIds: [A, B, A] })).toEqual([{ field: 'borrowerPartyIds.2', code: 'DUPLICATE' }]);
    expect((await call(base, 'POST', '/loans/nope/borrower-changes', body)).status).toBe(400);
  });

  it('the refusals: 404 Loan, 409 LOAN_NOT_ACTIVE, 422 BORROWER_CHANGE_NOT_APPENDED with lastValidFrom, 422 BORROWERS_UNCHANGED', async () => {
    const answer = async (error: Error) => {
      const base = await start({ loanBorrowerChanges: { create: failing(error) } });
      const res = await call(base, 'POST', path, body);
      const out = [res.status, await errorOf(res)];
      await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
      server = undefined;
      return out;
    };
    expect(await answer(new LoanNotFoundError(L))).toEqual([404, expect.objectContaining({ code: 'NOT_FOUND', details: { loanId: L } })]);
    expect(await answer(new LoanNotActiveError(L, 'CLOSED'))).toEqual([
      409,
      expect.objectContaining({ code: 'CONFLICT', details: { reason: 'LOAN_NOT_ACTIVE', status: 'CLOSED' } }),
    ]);
    expect(await answer(new BorrowerChangeRefusedError({ kind: 'BORROWER_CHANGE_NOT_APPENDED', lastValidFrom: '2025-07-01' as BusinessDate }))).toEqual([
      422,
      expect.objectContaining({ code: 'BORROWER_CHANGE_NOT_APPENDED', details: { lastValidFrom: '2025-07-01' } }),
    ]);
    const unchanged = await answer(new BorrowerChangeRefusedError({ kind: 'BORROWERS_UNCHANGED' }));
    expect(unchanged).toEqual([422, expect.objectContaining({ code: 'BORROWERS_UNCHANGED' })]);
    expect((unchanged[1] as { details?: unknown }).details).toBeUndefined();
  });
});

describe('POST /api/v1/loans/{loanId}/borrower-changes/{borrowerPeriodId}/void (VC-X-149 rule 4)', () => {
  const voidPath = `${path}/${BP}/void`;

  it('200 with the VOID period and its ETag; If-Match passed on; a reason is required', async () => {
    const seen: unknown[] = [];
    const base = await start({
      loanBorrowerChanges: {
        void: async (input) => {
          seen.push(input);
          return {
            period: { ...period, status: 'VOID', voidedAt: new Date('2027-01-02T11:00:00.000Z'), voidReason: 'falsch erfasst', version: 2 },
            changed: true,
          };
        },
      },
    });
    const res = await call(base, 'POST', voidPath, { reason: 'falsch erfasst' }, { 'if-match': '"1"' });
    expect([res.status, res.headers.get('etag')]).toEqual([200, '"2"']);
    expect(await res.json()).toMatchObject({ status: 'VOID', voidedAt: '2027-01-02T11:00:00.000Z', voidReason: 'falsch erfasst', version: 2 });
    expect(seen[0]).toMatchObject({ loanId: L, borrowerPeriodId: BP, reason: 'falsch erfasst', expectedVersions: [1] });
    expect((await errorOf(await call(base, 'POST', voidPath, {}))).details).toEqual({ fields: [{ field: 'reason', code: 'REQUIRED' }] });
  });

  it('404 of the period; 409 BORROWER_CHANGE_NOT_LAST with laterBorrowerPeriodId; 409 FIRST_BORROWER_PERIOD', async () => {
    for (const [error, status, expected] of [
      [new LoanBorrowerPeriodNotFoundError(BP), 404, { code: 'NOT_FOUND', details: { borrowerPeriodId: BP } }],
      [new BorrowerChangeNotLastError(BP, LATER), 409, { code: 'CONFLICT', details: { reason: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: LATER } }],
      [new FirstBorrowerPeriodError(BP), 409, { code: 'CONFLICT', details: { reason: 'FIRST_BORROWER_PERIOD' } }],
    ] as const) {
      const base = await start({ loanBorrowerChanges: { void: failing(error) } });
      const res = await call(base, 'POST', voidPath, { reason: 'x' });
      expect([res.status, await errorOf(res)]).toEqual([status, expect.objectContaining(expected)]);
      await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
      server = undefined;
    }
  });
});

describe('GET /api/v1/loans/{loanId}/borrower-changes (VC-X-149 rule 4)', () => {
  it('the list, VOID included; ?asOf= one period or null; a malformed asOf 400', async () => {
    const base = await start({
      loanBorrowerChanges: {
        list: async () => [period],
        on: async ({ asOf }) => (asOf < '2024-03-01' ? null : period),
      },
    });
    expect(await (await call(base, 'GET', path)).json()).toEqual({ items: [dto] });
    expect(await (await call(base, 'GET', `${path}?asOf=2025-07-01`)).json()).toEqual({ asOf: '2025-07-01', period: dto });
    expect(await (await call(base, 'GET', `${path}?asOf=2024-02-29`)).json()).toEqual({ asOf: '2024-02-29', period: null });
    expect((await call(base, 'GET', `${path}?asOf=2025-13-01`)).status).toBe(400);
  });
});
