import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AcquisitionNotFoundError,
  IdempotencyKeyConflictError,
  NoMovablePartsError,
  PurchasePartAllocationChangedError,
  PurchasePartConfirmationNotFoundError,
  VersionConflictError,
  type PrincipalVerifier,
  type PurchasePartConfirmation,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/**
 * VC-X-147 HTTP contract (api-design.md §59J amendment of 2026-12-27, rule 4): the confirmation route's body, answers and
 * list, and the withdrawal as §58E's. Without a database (the commands are stubs). Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const ACQ = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const ALLOC = '1b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const CONF = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const confirmation: PurchasePartConfirmation = {
  id: CONF,
  mreRealmId: REALM,
  acquisitionId: ACQ,
  allocationId: ALLOC,
  fingerprint: 'a'.repeat(64),
  reason: 'Kaufvertrag und Küchenrechnung geprüft (synthetisch)',
  confirmedAt: new Date('2026-12-27T18:00:00.000Z'),
  confirmedBy: 'anna@example.com',
  status: 'ACTIVE',
  withdrawnAt: null,
  withdrawnBy: null,
  withdrawReason: null,
  version: 1,
};
const dto = {
  confirmationId: CONF,
  acquisitionId: ACQ,
  allocationId: ALLOC,
  fingerprint: 'a'.repeat(64),
  reason: 'Kaufvertrag und Küchenrechnung geprüft (synthetisch)',
  confirmedAt: '2026-12-27T18:00:00.000Z',
  confirmedBy: 'anna@example.com',
  status: 'ACTIVE',
  withdrawnAt: null,
  withdrawnBy: null,
  withdrawReason: null,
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
const call = (base: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}/api/v1${path}`, { method, headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: unknown } }).error;
const path = `/acquisitions/${ACQ}/purchase-part-confirmations`;

describe('POST /api/v1/acquisitions/{id}/purchase-part-confirmations (§59J amendment, VC-X-147)', () => {
  it('201 with the confirmation, ETag and Location; 200 for the no-op; the input normalized; a replay is marked', async () => {
    const seen: unknown[] = [];
    let created = true;
    const base = await start({
      purchasePartConfirmations: {
        confirm: async (input) => {
          seen.push(input);
          const result = { confirmation, created, replayed: !created };
          created = false;
          return result;
        },
      },
    });
    const res = await call(
      base,
      'POST',
      path,
      { allocationId: ALLOC.toUpperCase(), reason: '  Kaufvertrag und Küchenrechnung geprüft (synthetisch) ' },
      { 'idempotency-key': 'k1' },
    );
    expect([res.status, res.headers.get('etag'), res.headers.get('location')]).toEqual([201, '"1"', `/api/v1${path}`]);
    expect(await res.json()).toEqual(dto);
    expect(seen[0]).toMatchObject({
      acquisitionId: ACQ,
      allocationId: ALLOC,
      reason: 'Kaufvertrag und Küchenrechnung geprüft (synthetisch)',
      idempotencyKey: 'k1',
    });
    const again = await call(base, 'POST', path, { allocationId: ALLOC });
    expect([again.status, again.headers.get('idempotent-replayed')]).toEqual([200, 'true']);
    expect(seen[1]).toMatchObject({ reason: null });
  });

  it('400, all field errors at once: allocationId required and an id, reason 1–500 characters, an unknown field; a bad path id', async () => {
    const base = await start({});
    const fields = async (b: unknown, p = path) => ((await errorOf(await call(base, 'POST', p, b))).details as { fields: unknown[] }).fields;
    expect(await fields({})).toEqual([{ field: 'allocationId', code: 'REQUIRED' }]);
    expect(await fields({ allocationId: 'x', reason: ' ', zzz: 1 })).toEqual([
      { field: 'allocationId', code: 'INVALID_FORMAT' },
      { field: 'reason', code: 'INVALID_FORMAT' },
      { field: 'zzz', code: 'INVALID_FORMAT' },
    ]);
    expect(await fields({ allocationId: ALLOC, reason: 'x'.repeat(501) })).toEqual([{ field: 'reason', code: 'INVALID_FORMAT' }]);
    expect(await fields({ allocationId: ALLOC }, '/acquisitions/x/purchase-part-confirmations')).toEqual([{ field: 'acquisitionId', code: 'INVALID_FORMAT' }]);
  });

  it('the answers: 404 Acquisition; 409 CURRENT_ALLOCATION_CHANGED, NO_MOVABLE_PARTS, idempotency', async () => {
    const errors: Error[] = [
      new AcquisitionNotFoundError(ACQ),
      new PurchasePartAllocationChangedError(ALLOC),
      new NoMovablePartsError(ALLOC),
      new IdempotencyKeyConflictError('x'),
    ];
    const base = await start({
      purchasePartConfirmations: {
        confirm: async () => {
          throw errors.shift();
        },
      },
    });
    const answers = [];
    for (let i = 0; i < 4; i++) {
      const res = await call(base, 'POST', path, { allocationId: ALLOC });
      const e = await errorOf(res);
      answers.push([res.status, e.code, e.details]);
    }
    expect(answers).toEqual([
      [404, 'NOT_FOUND', { acquisitionId: ACQ }],
      [409, 'CONFLICT', { reason: 'CURRENT_ALLOCATION_CHANGED', currentAllocationId: ALLOC }],
      [409, 'CONFLICT', { reason: 'NO_MOVABLE_PARTS', allocationId: ALLOC }],
      [409, expect.any(String), undefined],
    ]);
  });
});

describe('GET and withdraw (§59J amendment, as §58E)', () => {
  it('GET: { items }; 404 passed on; 400 for any query parameter', async () => {
    let calls = 0;
    const base = await start({
      purchasePartConfirmations: {
        list: async (input) => {
          calls += 1;
          expect(input).toMatchObject({ acquisitionId: ACQ });
          if (calls === 2) throw new AcquisitionNotFoundError(ACQ);
          return [confirmation];
        },
      },
    });
    const res = await call(base, 'GET', path);
    expect([res.status, await res.json()]).toEqual([200, { items: [dto] }]);
    expect((await call(base, 'GET', path)).status).toBe(404);
    expect((await call(base, 'GET', `${path}?all=1`)).status).toBe(400);
    expect(calls).toBe(2);
  });

  it('withdraw: the reason required, If-Match passed on; 200 with the withdrawn one and its ETag; 404, 412', async () => {
    const seen: unknown[] = [];
    const withdrawn = {
      ...confirmation,
      status: 'WITHDRAWN' as const,
      withdrawnAt: new Date('2026-12-28T08:00:00.000Z'),
      withdrawnBy: 'anna@example.com',
      withdrawReason: 'Küche anders zugeordnet',
      version: 2,
    };
    const errors: Error[] = [new PurchasePartConfirmationNotFoundError(CONF), new VersionConflictError([1], 2)];
    const base = await start({
      purchasePartConfirmations: {
        withdraw: async (input) => {
          seen.push(input);
          const e = seen.length > 1 ? errors.shift() : undefined;
          if (e !== undefined) throw e;
          return withdrawn;
        },
      },
    });
    const url = `${path}/${CONF}/withdraw`;
    expect(((await errorOf(await call(base, 'POST', url, {}))).details as { fields: unknown[] }).fields).toEqual([{ field: 'reason', code: 'REQUIRED' }]);
    const res = await call(base, 'POST', url, { reason: 'Küche anders zugeordnet' }, { 'if-match': '"1"' });
    expect([res.status, res.headers.get('etag')]).toEqual([200, '"2"']);
    expect(await res.json()).toMatchObject({
      status: 'WITHDRAWN',
      withdrawnAt: '2026-12-28T08:00:00.000Z',
      withdrawReason: 'Küche anders zugeordnet',
      version: 2,
    });
    expect(seen[0]).toMatchObject({ acquisitionId: ACQ, confirmationId: CONF, reason: 'Küche anders zugeordnet', expectedVersions: [1] });
    expect((await call(base, 'POST', url, { reason: 'x' })).status).toBe(404);
    expect((await call(base, 'POST', url, { reason: 'x' }, { 'if-match': '"1"' })).status).toBe(412);
  });
});
