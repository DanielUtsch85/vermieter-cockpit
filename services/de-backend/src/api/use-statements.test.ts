import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IdempotencyKeyConflictError,
  PropertyReferenceNotFoundError,
  UseStatementExistsError,
  UseStatementNotFoundError,
  UseStatementRefusedError,
  VersionConflictError,
  type PrincipalVerifier,
  type UseStatement,
} from '../application/index.js';
import { Money, type BusinessDate } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/**
 * VC-X-134 HTTP contract (api-design.md §58ZA "Routes"): strict bodies and queries (§58W, §58X), the `201` with its
 * `ETag`, the replay, `409 USE_STATEMENT_EXISTS` with `details.statementId`, the six `422` codes, the void with
 * `If-Match`. Without a database (the commands are stubs); the rules themselves are tested in the domain and past the
 * repository. Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const PR = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const ST = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const statement: UseStatement = {
  id: ST,
  propertyReferenceId: PR,
  year: 2027,
  status: 'VALID',
  periods: [
    {
      from: '2027-01-01' as BusinessDate,
      until: '2027-12-31' as BusinessDate,
      use: 'REDUCED_RENT',
      agreedRent: Money.of('500.00', 'EUR'),
      agreedRentEvidence: ['Mietvertrag (synthetisch)'],
      localRent: Money.of('1200.00', 'EUR'),
      localRentBasis: 'MIETSPIEGEL',
      localRentEvidence: ['Mietspiegel 2027 (synthetisch)'],
      forecast: null,
      forecastEvidence: null,
    },
  ],
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2028-01-05T10:00:00.000Z'),
  version: 1,
};
const body = {
  year: 2027,
  periods: [
    {
      from: '2027-01-01',
      until: '2027-12-31',
      use: 'REDUCED_RENT',
      agreedRent: { amount: '500.00', currency: 'EUR' },
      agreedRentEvidence: ['Mietvertrag (synthetisch)'],
      localRent: { amount: '1200.00', currency: 'EUR' },
      localRentBasis: 'MIETSPIEGEL',
      localRentEvidence: ['Mietspiegel 2027 (synthetisch)'],
    },
  ],
};
const dto = {
  statementId: ST,
  propertyReferenceId: PR,
  year: 2027,
  status: 'VALID',
  periods: [{ ...body.periods[0], forecast: null, forecastEvidence: null }],
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: '2028-01-05T10:00:00.000Z',
  version: 1,
};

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
const path = `/property-references/${PR}/use-statements`;

describe('POST /api/v1/property-references/{id}/use-statements (§58ZA, VC-X-134)', () => {
  it('201 with the statement, ETag and Location; the input normalized (absent inputs null); a replay is marked', async () => {
    const seen: unknown[] = [];
    const base = await start({
      useStatements: {
        create: async (input) => {
          seen.push(input);
          return { statement, replayed: seen.length > 1 };
        },
      },
    });
    const res = await call(base, 'POST', path, body, { 'idempotency-key': 'k1' });
    expect([res.status, res.headers.get('etag'), res.headers.get('location'), res.headers.get('idempotent-replayed')]).toEqual([
      201,
      '"1"',
      `/api/v1${path}?year=2027`,
      null,
    ]);
    expect(await res.json()).toEqual(dto);
    expect(seen[0]).toMatchObject({
      propertyReferenceId: PR,
      year: 2027,
      notes: null,
      idempotencyKey: 'k1',
      periods: [{ from: '2027-01-01', use: 'REDUCED_RENT', forecast: null, forecastEvidence: null }],
    });
    const again = await call(base, 'POST', path, body, { 'idempotency-key': 'k1' });
    expect([again.status, again.headers.get('idempotent-replayed')]).toEqual([201, 'true']);
  });

  it('400, all field errors at once: year, periods 1–12, the enums, dates, evidence 1–10 texts, a negative rent, unknown fields; a bad path id', async () => {
    const base = await start({});
    const fields = async (b: unknown, p = path) => ((await errorOf(await call(base, 'POST', p, b))).details as { fields: unknown[] }).fields;
    expect(await fields({})).toEqual([
      { field: 'year', code: 'REQUIRED' },
      { field: 'periods', code: 'REQUIRED' },
    ]);
    expect(await fields({ year: 1999, periods: [], zzz: 1 })).toEqual([
      { field: 'year', code: 'OUT_OF_RANGE' },
      { field: 'periods', code: expect.any(String) },
      { field: 'zzz', code: 'INVALID_FORMAT' },
    ]);
    const period = body.periods[0];
    expect(
      await fields({
        year: 2027,
        periods: [{ ...period, from: '2027-02-30', use: 'RENTED', agreedRentEvidence: [], localRentBasis: 'X', forecast: 'MAYBE', yyy: 1 }],
      }),
    ).toEqual([
      { field: 'periods.0.from', code: 'INVALID_FORMAT' },
      { field: 'periods.0.use', code: 'INVALID_FORMAT' },
      { field: 'periods.0.agreedRentEvidence', code: expect.any(String) },
      { field: 'periods.0.localRentBasis', code: 'INVALID_FORMAT' },
      { field: 'periods.0.forecast', code: 'INVALID_FORMAT' },
      { field: 'periods.0.yyy', code: 'INVALID_FORMAT' },
    ]);
    expect(await fields({ year: 2027, periods: Array.from({ length: 13 }, () => period) })).toEqual([{ field: 'periods', code: expect.any(String) }]);
    expect(await fields({ year: 2027, periods: [{ ...period, agreedRent: { amount: '-1.00', currency: 'EUR' } }] })).toEqual([
      { field: 'periods.0.agreedRent.amount', code: 'NEGATIVE_AMOUNT' },
    ]);
    expect(await fields({ year: 2027, periods: [{ ...period, localRentEvidence: Array.from({ length: 11 }, () => 'x') }] })).toEqual([
      { field: 'periods.0.localRentEvidence', code: expect.any(String) },
    ]);
    expect(await fields(body, '/property-references/x/use-statements')).toEqual([{ field: 'propertyReferenceId', code: 'INVALID_FORMAT' }]);
  });

  it('the answers: the six 422 codes with their details; 409 USE_STATEMENT_EXISTS with statementId; 404; idempotency', async () => {
    const errors: Error[] = [
      new UseStatementRefusedError({ kind: 'PERIOD_OUTSIDE_YEAR', index: 0, year: 2027 }),
      new UseStatementRefusedError({ kind: 'PERIODS_OVERLAP', index: 1 }),
      new UseStatementRefusedError({ kind: 'PERIOD_ORDER', index: 1 }),
      new UseStatementRefusedError({ kind: 'REDUCED_RENT_INPUT_MISSING', index: 0, fields: ['localRent'] }),
      new UseStatementRefusedError({ kind: 'REDUCED_RENT_INPUT_NOT_ALLOWED', index: 0, fields: ['forecast'] }),
      new UseStatementRefusedError({ kind: 'RENT_NOT_POSITIVE', index: 0, fields: ['agreedRent'] }),
      new UseStatementExistsError(ST),
      new PropertyReferenceNotFoundError(PR),
      new IdempotencyKeyConflictError('x'),
    ];
    const count = errors.length;
    const base = await start({
      useStatements: {
        create: async () => {
          throw errors.shift();
        },
      },
    });
    const answers = [];
    for (let i = 0; i < count; i++) {
      const res = await call(base, 'POST', path, body);
      const e = await errorOf(res);
      answers.push([res.status, e.code, e.details]);
    }
    expect(answers).toEqual([
      [422, 'PERIOD_OUTSIDE_YEAR', { index: 0, year: 2027 }],
      [422, 'PERIODS_OVERLAP', { index: 1 }],
      [422, 'PERIOD_ORDER', { index: 1 }],
      [422, 'REDUCED_RENT_INPUT_MISSING', { index: 0, fields: ['localRent'] }],
      [422, 'REDUCED_RENT_INPUT_NOT_ALLOWED', { index: 0, fields: ['forecast'] }],
      [422, 'RENT_NOT_POSITIVE', { index: 0, fields: ['agreedRent'] }],
      [409, 'CONFLICT', { reason: 'USE_STATEMENT_EXISTS', statementId: ST }],
      [404, 'NOT_FOUND', { propertyReferenceId: PR }],
      [409, expect.any(String), undefined],
    ]);
  });
});

describe('GET and void (§58ZA)', () => {
  it('GET: year required, 2000–2100, nothing else; { items } with VALID and VOID; 404 passed on', async () => {
    const seen: unknown[] = [];
    const voided = { ...statement, status: 'VOID' as const, voidedAt: new Date('2028-02-01T08:00:00.000Z'), voidReason: 'falsch erfasst', version: 2 };
    const base = await start({
      useStatements: {
        list: async (input) => {
          seen.push(input);
          if (seen.length === 2) throw new PropertyReferenceNotFoundError(PR);
          return [voided, statement];
        },
      },
    });
    const res = await call(base, 'GET', `${path}?year=2027`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [{ ...dto, status: 'VOID', voidedAt: '2028-02-01T08:00:00.000Z', voidReason: 'falsch erfasst', version: 2 }, dto],
    });
    expect(seen[0]).toMatchObject({ propertyReferenceId: PR, year: 2027 });
    expect((await call(base, 'GET', `${path}?year=2027`)).status).toBe(404);
    const fields = async (q: string) => ((await errorOf(await call(base, 'GET', `${path}${q}`))).details as { fields: unknown[] }).fields;
    expect(await fields('')).toEqual([{ field: 'year', code: 'REQUIRED' }]);
    expect(await fields('?year=20x7')).toEqual([{ field: 'year', code: 'INVALID_FORMAT' }]);
    expect(await fields('?year=2101')).toEqual([{ field: 'year', code: 'OUT_OF_RANGE' }]);
    expect(await fields('?year=2027&all=1')).toEqual([{ field: 'all', code: 'INVALID_FORMAT' }]);
    expect(seen).toHaveLength(2);
  });

  it('void: the reason required, If-Match passed on; 200 with the voided one and its ETag; 404, 412', async () => {
    const seen: unknown[] = [];
    const voided = { ...statement, status: 'VOID' as const, voidedAt: new Date('2028-02-01T08:00:00.000Z'), voidReason: 'falsch erfasst', version: 2 };
    const errors: Error[] = [new UseStatementNotFoundError(ST), new VersionConflictError([1], 2)];
    const base = await start({
      useStatements: {
        void: async (input) => {
          seen.push(input);
          const e = seen.length > 1 ? errors.shift() : undefined;
          if (e !== undefined) throw e;
          return { statement: voided, changed: true };
        },
      },
    });
    const url = `/use-statements/${ST}/void`;
    expect(((await errorOf(await call(base, 'POST', url, {}))).details as { fields: unknown[] }).fields).toEqual([{ field: 'reason', code: 'REQUIRED' }]);
    expect(((await errorOf(await call(base, 'POST', '/use-statements/x/void', { reason: 'x' }))).details as { fields: unknown[] }).fields).toEqual([
      { field: 'statementId', code: 'INVALID_FORMAT' },
    ]);
    const res = await call(base, 'POST', url, { reason: ' falsch erfasst ' }, { 'if-match': '"1"' });
    expect([res.status, res.headers.get('etag')]).toEqual([200, '"2"']);
    expect(await res.json()).toMatchObject({ status: 'VOID', voidedAt: '2028-02-01T08:00:00.000Z', voidReason: 'falsch erfasst', version: 2 });
    expect(seen[0]).toMatchObject({ statementId: ST, reason: 'falsch erfasst', expectedVersions: [1] });
    const missing = await call(base, 'POST', url, { reason: 'x' });
    expect([missing.status, (await errorOf(missing)).details]).toEqual([404, { statementId: ST }]);
    expect((await call(base, 'POST', url, { reason: 'x' }, { 'if-match': '"1"' })).status).toBe(412);
  });
});
