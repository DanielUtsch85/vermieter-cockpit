import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DepreciationAssetNotFoundError,
  IdempotencyKeyConflictError,
  ItemIsAdditionError,
  ItemNotLinkedError,
  LaterItemClassificationNotFoundError,
  NotALaterItemError,
  VersionConflictError,
  type LaterItemClassification,
  type PrincipalVerifier,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/**
 * VC-X-158 HTTP contract (api-design.md §59H amendment of 2027-01-01, rule 2): the record route's body, answers and
 * list, and the withdrawal as §58E's. Without a database (the commands are stubs). Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const ASSET = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2158';
const SPLIT = '1b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2158';
const REC = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2158';
const item = { sourceType: 'TRANSACTION_SPLIT', sourceId: SPLIT, sourcePosition: null } as const;
const record: LaterItemClassification = {
  id: REC,
  mreRealmId: REALM,
  assetId: ASSET,
  item,
  classification: 'ACQUISITION_COST',
  reason: 'Lieferung Dezember, Rechnung Januar (synthetisch)',
  sourceReferences: ['Rechnung 2028-01-10 (synthetisch)'],
  fingerprint: 'a'.repeat(64),
  classifiedAt: new Date('2027-10-30T10:00:00.000Z'),
  classifiedBy: 'anna@example.com',
  status: 'ACTIVE',
  withdrawnAt: null,
  withdrawnBy: null,
  withdrawReason: null,
  version: 1,
};
const dto = {
  laterItemClassificationId: REC,
  assetId: ASSET,
  item,
  classification: 'ACQUISITION_COST',
  reason: 'Lieferung Dezember, Rechnung Januar (synthetisch)',
  sourceReferences: ['Rechnung 2028-01-10 (synthetisch)'],
  fingerprint: 'a'.repeat(64),
  classifiedAt: '2027-10-30T10:00:00.000Z',
  classifiedBy: 'anna@example.com',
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
const path = `/depreciation-assets/${ASSET}/later-item-classifications`;
const body = { item, classification: 'ACQUISITION_COST', reason: 'Lieferung Dezember, Rechnung Januar (synthetisch)' };

describe('POST /api/v1/depreciation-assets/{id}/later-item-classifications (§59H amendment, VC-X-158)', () => {
  it('201 with the record, ETag and Location; 200 for the no-op; the input normalized; a replay is marked', async () => {
    const seen: unknown[] = [];
    let created = true;
    const base = await start({
      laterItemClassifications: {
        record: async (input) => {
          seen.push(input);
          const result = { record, created, replayed: !created };
          created = false;
          return result;
        },
      },
    });
    const res = await call(
      base,
      'POST',
      path,
      {
        ...body,
        item: { sourceType: 'TRANSACTION_SPLIT', sourceId: SPLIT.toUpperCase() },
        reason: '  Lieferung (synthetisch) ',
        sourceReferences: ['Rechnung (synthetisch)'],
      },
      { 'idempotency-key': 'k1' },
    );
    expect([res.status, res.headers.get('etag'), res.headers.get('location')]).toEqual([201, '"1"', `/api/v1${path}`]);
    expect(await res.json()).toEqual(dto);
    expect(seen[0]).toMatchObject({
      assetId: ASSET,
      item,
      classification: 'ACQUISITION_COST',
      reason: 'Lieferung (synthetisch)',
      sourceReferences: ['Rechnung (synthetisch)'],
      idempotencyKey: 'k1',
    });
    const again = await call(base, 'POST', path, { ...body, sourceReferences: null });
    expect([again.status, again.headers.get('idempotent-replayed')]).toEqual([200, 'true']);
    expect(seen[1]).toMatchObject({ sourceReferences: [] });
  });

  it('400, all field errors at once: item, classification (only ACQUISITION_COST), reason 1–500, an unknown field; a bad path id', async () => {
    const base = await start({});
    const fields = async (b: unknown, p = path) => ((await errorOf(await call(base, 'POST', p, b))).details as { fields: unknown[] }).fields;
    expect(await fields({})).toEqual([
      { field: 'item', code: 'REQUIRED' },
      { field: 'classification', code: 'REQUIRED' },
      { field: 'reason', code: 'REQUIRED' },
    ]);
    expect(await fields({ ...body, classification: 'ADDITION', reason: ' ', zzz: 1 })).toEqual([
      { field: 'classification', code: 'INVALID_ENUM' },
      { field: 'reason', code: 'INVALID_FORMAT' },
      { field: 'zzz', code: 'INVALID_FORMAT' },
    ]);
    expect(await fields({ ...body, reason: 'x'.repeat(501) })).toEqual([{ field: 'reason', code: 'INVALID_FORMAT' }]);
    expect(await fields({ ...body, item: { sourceType: 'TRANSACTION_SPLIT', sourceId: 'x', sourcePosition: null } })).toEqual([
      { field: 'item.sourceId', code: 'INVALID_FORMAT' },
    ]);
    expect(await fields(body, '/depreciation-assets/x/later-item-classifications')).toEqual([{ field: 'assetId', code: 'INVALID_FORMAT' }]);
  });

  it('the answers: 404 asset; 409 ITEM_NOT_LINKED, NOT_A_LATER_ITEM, ITEM_IS_ADDITION, idempotency', async () => {
    const errors: Error[] = [
      new DepreciationAssetNotFoundError(ASSET),
      new ItemNotLinkedError(item),
      new NotALaterItemError(item, '2027-05-01', '2027-04-20'),
      new ItemIsAdditionError(item),
      new IdempotencyKeyConflictError('x'),
    ];
    const base = await start({
      laterItemClassifications: {
        record: async () => {
          throw errors.shift();
        },
      },
    });
    const answers = [];
    for (let i = 0; i < 5; i++) {
      const res = await call(base, 'POST', path, body);
      const e = await errorOf(res);
      answers.push([res.status, e.code, e.details]);
    }
    expect(answers).toEqual([
      [404, 'NOT_FOUND', { assetId: ASSET }],
      [409, 'CONFLICT', { reason: 'ITEM_NOT_LINKED', item }],
      [409, 'CONFLICT', { reason: 'NOT_A_LATER_ITEM', item, date: '2027-05-01', acquiredOn: '2027-04-20' }],
      [409, 'CONFLICT', { reason: 'ITEM_IS_ADDITION', item }],
      [409, expect.any(String), undefined],
    ]);
  });
});

describe('GET and withdraw (§59H amendment, as §58E)', () => {
  it('GET: { items }; 404 passed on; 400 for any query parameter', async () => {
    let calls = 0;
    const base = await start({
      laterItemClassifications: {
        list: async (input) => {
          calls += 1;
          expect(input).toMatchObject({ assetId: ASSET });
          if (calls === 2) throw new DepreciationAssetNotFoundError(ASSET);
          return [record];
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
      ...record,
      status: 'WITHDRAWN' as const,
      withdrawnAt: new Date('2027-10-31T08:00:00.000Z'),
      withdrawnBy: 'anna@example.com',
      withdrawReason: 'anders eingeordnet (synthetisch)',
      version: 2,
    };
    const errors: Error[] = [new LaterItemClassificationNotFoundError(REC), new VersionConflictError([1], 2)];
    const base = await start({
      laterItemClassifications: {
        withdraw: async (input) => {
          seen.push(input);
          const e = seen.length > 1 ? errors.shift() : undefined;
          if (e !== undefined) throw e;
          return withdrawn;
        },
      },
    });
    const url = `${path}/${REC}/withdraw`;
    expect(((await errorOf(await call(base, 'POST', url, {}))).details as { fields: unknown[] }).fields).toEqual([{ field: 'reason', code: 'REQUIRED' }]);
    const res = await call(base, 'POST', url, { reason: 'anders eingeordnet (synthetisch)' }, { 'if-match': '"1"' });
    expect([res.status, res.headers.get('etag')]).toEqual([200, '"2"']);
    expect(await res.json()).toMatchObject({
      status: 'WITHDRAWN',
      withdrawnAt: '2027-10-31T08:00:00.000Z',
      withdrawReason: 'anders eingeordnet (synthetisch)',
      version: 2,
    });
    expect(seen[0]).toMatchObject({ assetId: ASSET, laterItemClassificationId: REC, reason: 'anders eingeordnet (synthetisch)', expectedVersions: [1] });
    const missing = await call(base, 'POST', url, { reason: 'x' });
    expect([missing.status, (await errorOf(missing)).details]).toEqual([404, { laterItemClassificationId: REC }]);
    expect((await call(base, 'POST', url, { reason: 'x' }, { 'if-match': '"1"' })).status).toBe(412);
  });
});
