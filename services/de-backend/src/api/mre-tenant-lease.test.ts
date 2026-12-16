import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LeaseChangeRefusedError,
  MreLeaseChangedError,
  MreLeaseRefusedError,
  MreTenantNotFoundError,
  MreWriteFailedError,
  editabilityOf,
  type AmendMreTenantLease,
  type GetMreTenantLease,
  type MreTenantLease,
  type PrincipalVerifier,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/** §37.13 rules 4, 5 and 7's HTTP contract (VC-X-103): path, query, headers, the strict body, the 428, the answers. Synthetic values only. */
const REALM = '64b0c0ffee00000000000017';
const ID = '6512f0c2a1b2c3d4e5f60a01';
const P1 = '6512f0c2a1b2c3d4e5f60b01';
const TAG = 'ml-0123456789abcdef0123456789abcdef';
const lease: MreTenantLease = {
  mreTenantId: ID,
  beginDate: '2026-01-01',
  endDate: '2026-12-31',
  terminationDate: null,
  leaseTypeId: null,
  lines: [{ mrePropertyId: P1, entryDate: '2026-01-01', exitDate: '2026-12-31', rent: '700.00', expenses: [] }],
};
const editable = editabilityOf(lease);
const dto = { ...lease, editable };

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

const AUTH = { authorization: 'Bearer a.b.c', organizationid: REALM };
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: Record<string, unknown> } }).error;

function amendRecording(answer: Awaited<ReturnType<AmendMreTenantLease>> | Error = { lease, etag: TAG, editable, replayed: false }) {
  const calls: Parameters<AmendMreTenantLease>[0][] = [];
  const amend: AmendMreTenantLease = async (input) => {
    calls.push(input);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { amend, calls };
}
const post = (base: string, body: unknown, headers: Record<string, string> = { 'idempotency-key': 'k-1', 'if-match': `"${TAG}"` }, query = '') =>
  fetch(`${base}/api/v1/mre-tenants/${ID}/lease/amend${query}`, {
    method: 'POST',
    headers: { ...AUTH, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

describe('GET /mre-tenants/{id}/lease (rule 4)', () => {
  it('answers the lease fields and editable with the ETag, nothing else', async () => {
    const get: GetMreTenantLease = async () => ({ lease: { ...lease, name: 'not answered' } as MreTenantLease, etag: TAG, editable });
    const base = await start({ mreTenantLeases: { get } });
    const res = await fetch(`${base}/api/v1/mre-tenants/${ID}/lease`, { headers: AUTH });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"${TAG}"`);
    expect(await res.json()).toEqual(dto);
  });

  it('a malformed id and a query parameter are 400; a Tenant not in the Realm 404', async () => {
    const get: GetMreTenantLease = async () => Promise.reject(new MreTenantNotFoundError(ID));
    const base = await start({ mreTenantLeases: { get } });
    expect((await fetch(`${base}/api/v1/mre-tenants/xyz/lease`, { headers: AUTH })).status).toBe(400);
    expect((await fetch(`${base}/api/v1/mre-tenants/${ID}/lease?zzz=1`, { headers: AUTH })).status).toBe(400);
    expect((await fetch(`${base}/api/v1/mre-tenants/${ID}/lease`, { headers: AUTH })).status).toBe(404);
  });
});

describe('POST /mre-tenants/{id}/lease/amend (rules 5 and 7)', () => {
  it('passes the change, the key and the strong tags; answers 200 with the state, the counts and the drift warning', async () => {
    const { amend, calls } = amendRecording({
      lease,
      etag: TAG,
      editable,
      replayed: false,
      affectedTerms: { dueChanged: 3, withDeMatch: 1, withMrePayment: 2 },
      driftedTerms: ['2026020100'],
    });
    const base = await start({ mreTenantLeases: { amend } });
    const res = await post(
      base,
      { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', expenses: [{ title: ' Nebenkosten ', amount: '0.01' }] },
      { 'idempotency-key': 'k-1', 'if-match': `W/"ml-ffffffffffffffffffffffffffffffff", "${TAG}"` },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"${TAG}"`);
    expect(await res.json()).toEqual({
      ...dto,
      affectedTerms: { dueChanged: 3, withDeMatch: 1, withMrePayment: 2 },
      details: { warnings: [{ code: 'MRE_LEASE_DRIFT', terms: ['2026020100'] }] },
    });
    expect(calls[0]).toMatchObject({
      mreTenantId: ID,
      idempotencyKey: 'k-1',
      ifMatch: [TAG],
      change: { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', expenses: [{ title: 'Nebenkosten', amount: '0.01' }] },
    });
    expect(Object.keys(calls[0]?.change ?? {})).not.toContain('rent');
  });

  it.each([
    ['WITHDRAW_TERMINATION (contract case 8)', { change: 'WITHDRAW_TERMINATION' }],
    ['an unknown change', { change: 'SHORTEN', endDate: '2026-06-30' }],
    ['no change', {}],
    ['a TERMINATE without a date', { change: 'TERMINATE' }],
    ['a date that does not exist', { change: 'TERMINATE', terminationDate: '2026-02-30' }],
    ['a date in MRE’s form', { change: 'EXTEND', endDate: '31/12/2027' }],
    ['a field of another change', { change: 'EXTEND', endDate: '2027-12-31', terminationDate: '2026-06-30' }],
    ['beginDate (question 3)', { change: 'EXTEND', endDate: '2027-12-31', beginDate: '2025-01-01' }],
    ['a name', { change: 'EXTEND', endDate: '2027-12-31', name: 'X' }],
    ['AMOUNTS_FROM without rent and expenses', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04' }],
    ['a month 13', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-13', rent: '1' }],
    ['an amount as a number', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: 750 }],
    ['three decimals', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '750.001' }],
    ['ten integer digits', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '1234567890' }],
    ['a negative amount', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '-1' }],
    ['an empty title', { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', expenses: [{ title: ' ', amount: '1' }] }],
    [
      'a title over 100 characters',
      { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', expenses: [{ title: 'x'.repeat(101), amount: '1' }] },
    ],
    ['a malformed property id', { change: 'AMOUNTS_FROM', mrePropertyId: 'x', effectiveMonth: '2026-04', rent: '1' }],
  ])('%s is 400 and no command runs', async (_label, body) => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreTenantLeases: { amend } });
    const res = await post(base, body);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
    expect(calls).toEqual([]);
  });

  it('a query parameter, a missing key and a malformed If-Match are 400; a missing If-Match or * is 428', async () => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreTenantLeases: { amend } });
    const body = { change: 'EXTEND', endDate: '2027-12-31' };
    expect((await post(base, body, undefined, '?x=1')).status).toBe(400);
    expect((await post(base, body, { 'if-match': `"${TAG}"` })).status).toBe(400);
    expect((await post(base, body, { 'idempotency-key': 'k-1', 'if-match': 'ml-no-quotes' })).status).toBe(400);
    for (const headers of [{ 'idempotency-key': 'k-1' }, { 'idempotency-key': 'k-1', 'if-match': '*' }]) {
      const res = await post(base, body, headers);
      expect(res.status).toBe(428);
      expect((await errorOf(res)).code).toBe('PRECONDITION_REQUIRED');
    }
    expect(calls).toEqual([]);
  });

  it('maps the command’s refusals: 404, 412 with the current state, 409 by code, MRE’s 409 by class, 503 with the reason', async () => {
    const cases: [Error, number, string, Record<string, unknown> | undefined][] = [
      [new MreTenantNotFoundError(ID), 404, 'NOT_FOUND', { externalId: ID }],
      [new MreLeaseChangedError(TAG, lease), 412, 'VERSION_CONFLICT', { currentETag: TAG, current: dto }],
      [new LeaseChangeRefusedError({ code: 'LEASE_INCOMPLETE' }), 409, 'CONFLICT', { reason: 'LEASE_INCOMPLETE' }],
      [new LeaseChangeRefusedError({ code: 'AMBIGUOUS_LINE' }), 409, 'CONFLICT', { reason: 'AMBIGUOUS_LINE' }],
      [
        new LeaseChangeRefusedError({ code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'END_NOT_LATER' }),
        409,
        'CONFLICT',
        { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'END_NOT_LATER' },
      ],
      [new LeaseChangeRefusedError({ code: 'TERMS_AFTER_END', terms: ['2026080100'] }), 409, 'CONFLICT', { reason: 'TERMS_AFTER_END', terms: ['2026080100'] }],
      [new LeaseChangeRefusedError({ code: 'WRITE_BACK_IN_PROGRESS' }), 409, 'CONFLICT', { reason: 'WRITE_BACK_IN_PROGRESS' }],
      [new MreLeaseRefusedError('TERMINATE', 409), 409, 'CONFLICT', { reason: 'TERMS_AFTER_END', source: 'MRE', mreStatus: 409 }],
      [new MreLeaseRefusedError('AMOUNTS_FROM', 422), 409, 'CONFLICT', { reason: 'MRE_REFUSED', source: 'MRE', mreStatus: 422 }],
      [new MreWriteFailedError('MRE_UNAVAILABLE'), 503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_UNAVAILABLE' }],
    ];
    for (const [error, status, code, details] of cases) {
      const base = await start({ mreTenantLeases: amendRecording(error) });
      const res = await post(base, { change: 'EXTEND', endDate: '2027-12-31' });
      expect(res.status, error.name).toBe(status);
      const body = await errorOf(res);
      expect(body.code).toBe(code);
      expect(body.details).toEqual(details);
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });
});
