import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IdempotencyKeyConflictError,
  MreLeaseDriftNotFoundError,
  MreLeaseDriftSupersededError,
  type CheckMreLeaseDrift,
  type ListMreLeaseDrifts,
  type MreLeaseDrift,
  type PrincipalVerifier,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/** The HTTP contract of the task „Mietplan in MRE prüfen“ (§37.13, decided 2026-12-16): the list and „geprüft“. Synthetic values only. */
const REALM = '64b0c0ffee00000000000017';
const ID = '6512f0c2a1b2c3d4e5f60a01';
const RECORD = '0b5e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4';
const drift: MreLeaseDrift = { mreRealmId: REALM, mreTenantId: ID, auditRecordId: RECORD, terms: ['2027010100'], driftAt: '2027-01-15T10:00:00.000Z' };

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

describe('GET /mre-lease-drifts', () => {
  it('answers the open drifts with §11 paging; passes the Realm, the Tenant and the page', async () => {
    const calls: Parameters<ListMreLeaseDrifts>[0][] = [];
    const listDrifts: ListMreLeaseDrifts = async (input) => {
      calls.push(input);
      return { items: [{ ...drift, name: 'not answered' } as MreLeaseDrift], total: 3 };
    };
    const base = await start({ mreTenantLeases: { listDrifts } });
    const res = await fetch(`${base}/api/v1/mre-lease-drifts?page=2&pageSize=1&mreTenantId=${ID}`, { headers: AUTH });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [drift], page: 2, pageSize: 1, total: 3 });
    expect(calls).toEqual([{ principal: expect.objectContaining({ mreRealmId: REALM }), mreTenantId: ID, page: 2, pageSize: 1 }]);

    await fetch(`${base}/api/v1/mre-lease-drifts`, { headers: AUTH });
    expect(calls[1]).toEqual({ principal: expect.objectContaining({ mreRealmId: REALM }), page: 1, pageSize: 50 });
  });

  it('an unknown parameter, a malformed Tenant id and a page size over 200 are 400', async () => {
    const base = await start({ mreTenantLeases: { listDrifts: async () => ({ items: [], total: 0 }) } });
    for (const query of ['x=1', 'mreTenantId=xyz', 'pageSize=201', 'page=0']) {
      const res = await fetch(`${base}/api/v1/mre-lease-drifts?${query}`, { headers: AUTH });
      expect(res.status, query).toBe(400);
    }
  });
});

describe('POST /mre-tenants/{id}/lease/drift-checked', () => {
  function checkRecording(answer: Awaited<ReturnType<CheckMreLeaseDrift>> | Error) {
    const calls: Parameters<CheckMreLeaseDrift>[0][] = [];
    const checkDrift: CheckMreLeaseDrift = async (input) => {
      calls.push(input);
      if (answer instanceof Error) throw answer;
      return answer;
    };
    return { checkDrift, calls };
  }
  const post = (base: string, body: unknown, headers: Record<string, string> = { 'idempotency-key': 'k-1' }, path = ID, query = '') =>
    fetch(`${base}/api/v1/mre-tenants/${path}/lease/drift-checked${query}`, {
      method: 'POST',
      headers: { ...AUTH, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const result = { mreTenantId: ID, checkedAuditRecordId: RECORD, recorded: true };

  it('passes the Tenant, the record (lowercased) and the key; answers 200 with the result', async () => {
    const { checkDrift, calls } = checkRecording({ result, replayed: false });
    const base = await start({ mreTenantLeases: { checkDrift } });
    const res = await post(base, { auditRecordId: RECORD.toUpperCase() });
    expect(res.status).toBe(200);
    expect(res.headers.get('idempotent-replayed')).toBeNull();
    expect(await res.json()).toEqual(result);
    expect(calls).toEqual([{ principal: expect.objectContaining({ mreRealmId: REALM }), mreTenantId: ID, auditRecordId: RECORD, idempotencyKey: 'k-1' }]);
  });

  it('a replay answers the recorded result with Idempotent-Replayed', async () => {
    const { checkDrift } = checkRecording({ result: { ...result, recorded: false }, replayed: true });
    const base = await start({ mreTenantLeases: { checkDrift } });
    const res = await post(base, { auditRecordId: RECORD });
    expect(res.status).toBe(200);
    expect(res.headers.get('idempotent-replayed')).toBe('true');
    expect(await res.json()).toEqual({ ...result, recorded: false });
  });

  it('a malformed path, a query parameter, a wrong body and a missing key are 400, the command not called', async () => {
    const { checkDrift, calls } = checkRecording({ result, replayed: false });
    const base = await start({ mreTenantLeases: { checkDrift } });
    const cases: [Response, string][] = [
      [await post(base, { auditRecordId: RECORD }, undefined, 'xyz'), 'mreTenantId'],
      [await post(base, { auditRecordId: RECORD }, undefined, ID, '?x=1'), 'x'],
      [await post(base, { auditRecordId: 'nope' }), 'auditRecordId'],
      [await post(base, {}), 'auditRecordId'],
      [await post(base, { auditRecordId: RECORD, note: 'x' }), 'note'],
      [await post(base, { auditRecordId: RECORD }, {}), 'Idempotency-Key'],
    ];
    for (const [res, field] of cases) {
      expect(res.status, field).toBe(400);
      expect(JSON.stringify(await errorOf(res)), field).toContain(field);
    }
    expect(calls).toEqual([]);
  });

  it('maps the refusals: 404 with the record, 409 NEWER_DRIFT with the current drift, 409 for a reused key', async () => {
    const newer = { ...drift, auditRecordId: '1b5e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4', terms: ['2027020100'] };
    const notFound = await start({ mreTenantLeases: { checkDrift: checkRecording(new MreLeaseDriftNotFoundError(RECORD)).checkDrift } });
    const res404 = await post(notFound, { auditRecordId: RECORD });
    expect(res404.status).toBe(404);
    expect(await errorOf(res404)).toMatchObject({ code: 'NOT_FOUND', details: { auditRecordId: RECORD } });
    await new Promise<void>((resolve) => server?.close(() => resolve()));

    const superseded = await start({ mreTenantLeases: { checkDrift: checkRecording(new MreLeaseDriftSupersededError(newer)).checkDrift } });
    const res409 = await post(superseded, { auditRecordId: RECORD });
    expect(res409.status).toBe(409);
    expect(await errorOf(res409)).toMatchObject({ code: 'CONFLICT', details: { reason: 'NEWER_DRIFT', current: newer } });
    await new Promise<void>((resolve) => server?.close(() => resolve()));

    const reused = await start({ mreTenantLeases: { checkDrift: checkRecording(new IdempotencyKeyConflictError('x')).checkDrift } });
    expect((await post(reused, { auditRecordId: RECORD })).status).toBe(409);
  });
});
