import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AccessError,
  IdempotencyKeyConflictError,
  MrePropertyChangedError,
  MrePropertyNotFoundError,
  MreUnavailableError,
  MreWriteFailedError,
  type AmendMreProperty,
  type GetMreProperty,
  type MreEditableProperty,
  type PrincipalVerifier,
} from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/** §37.11 rules 4 and 5's HTTP contract (VC-X-98): path, query, headers, body, the 428, the answers. Synthetic values only. */
const REALM = '64b0c0ffee00000000000017';
const ID = '6512f0c2a1b2c3d4e5f60b01';
const TAG = 'mp-0123456789abcdef0123456789abcdef';
const ADDRESS = { street1: 'Musterweg 1', street2: '', zipCode: '10115', city: 'Berlin', state: '', country: 'DE' };
const state: MreEditableProperty = { mrePropertyId: ID, type: 'house', name: 'Haus A', description: '', surface: '120', price: '1200', address: ADDRESS };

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
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; message: string; details?: Record<string, unknown> } }).error;

/** The amend command, recording its input. */
function amendRecording(answer: Awaited<ReturnType<AmendMreProperty>> | Error = { state, etag: TAG, replayed: false }) {
  const calls: Parameters<AmendMreProperty>[0][] = [];
  const amend: AmendMreProperty = async (input) => {
    calls.push(input);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { amend, calls };
}

function post(
  base: string,
  body: unknown,
  headers: Record<string, string> = { 'idempotency-key': 'k-1', 'if-match': `"${TAG}"` },
  path = `/mre-properties/${ID}/amend`,
) {
  return fetch(`${base}/api/v1${path}`, {
    method: 'POST',
    headers: { ...AUTH, 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('GET /mre-properties/{id} (rule 4)', () => {
  it('answers the seven fields and the ETag, nothing else', async () => {
    const get: GetMreProperty = async ({ mrePropertyId }) => ({ state: { ...state, mrePropertyId }, etag: TAG });
    const base = await start({ mreProperties: { get } });
    const res = await fetch(`${base}/api/v1/mre-properties/${ID}`, { headers: AUTH });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"${TAG}"`);
    expect(await res.json()).toEqual(state);
  });

  it('a malformed id and a query parameter are 400; a property not in the Realm 404; MRE down 503; MRE refusing 403', async () => {
    let error: Error = new MrePropertyNotFoundError(REALM, ID);
    const get: GetMreProperty = async () => Promise.reject(error);
    const base = await start({ mreProperties: { get } });
    expect((await fetch(`${base}/api/v1/mre-properties/xyz`, { headers: AUTH })).status).toBe(400);
    const query = await fetch(`${base}/api/v1/mre-properties/${ID}?zzz=1`, { headers: AUTH });
    expect(query.status).toBe(400);
    expect((await errorOf(query)).details).toEqual({ fields: [{ field: 'zzz', code: 'INVALID_FORMAT' }] });
    expect((await fetch(`${base}/api/v1/mre-properties/${ID}`, { headers: AUTH })).status).toBe(404);
    error = new MreUnavailableError('down');
    expect((await fetch(`${base}/api/v1/mre-properties/${ID}`, { headers: AUTH })).status).toBe(503);
    error = new AccessError('FORBIDDEN', 'no');
    expect((await fetch(`${base}/api/v1/mre-properties/${ID}`, { headers: AUTH })).status).toBe(403);
  });
});

describe('POST /mre-properties/{id}/amend (rule 5)', () => {
  it('passes the id, the key, the strong tags and only the fields sent; answers 200 with the state and its ETag', async () => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreProperties: { amend } });
    const res = await post(
      base,
      { type: 'house', name: '  Haus A  ', surface: null, address: { ...ADDRESS, city: ' Berlin ' } },
      {
        'idempotency-key': 'k-1',
        'if-match': `W/"mp-ffffffffffffffffffffffffffffffff", "${TAG}", "7"`,
      },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"${TAG}"`);
    expect(await res.json()).toEqual(state);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      mrePropertyId: ID,
      idempotencyKey: 'k-1',
      ifMatch: [TAG, '7'],
      amendment: { type: 'house', name: 'Haus A', surface: null, address: ADDRESS },
    });
    expect(Object.keys(calls[0]?.amendment ?? {})).toEqual(['type', 'name', 'surface', 'address']);
  });

  it.each([
    ['an empty object', {}, [{ field: '(body)', code: 'REQUIRED' }]],
    ['price (question 4)', { name: 'X', price: '700' }, [{ field: 'price', code: 'INVALID_FORMAT' }]],
    ['an unknown field', { name: 'X', phone: '1' }, [{ field: 'phone', code: 'INVALID_FORMAT' }]],
    ['a type the editor does not offer', { type: 'villa' }, [{ field: 'type', code: 'INVALID_FORMAT' }]],
    ['an empty name', { name: '   ' }, [{ field: 'name', code: 'INVALID_FORMAT' }]],
    ['a name over 200 characters', { name: 'x'.repeat(201) }, [{ field: 'name', code: 'INVALID_FORMAT' }]],
    ['a description over 2000 characters', { description: 'x'.repeat(2001) }, [{ field: 'description', code: 'INVALID_FORMAT' }]],
    ['a surface as a number', { surface: 70 }, [{ field: 'surface', code: 'INVALID_FORMAT' }]],
    ['a negative surface', { surface: '-1' }, [{ field: 'surface', code: 'INVALID_FORMAT' }]],
    ['a surface with three decimals', { surface: '70.123' }, [{ field: 'surface', code: 'INVALID_FORMAT' }]],
    ['a surface with ten integer digits', { surface: '1234567890' }, [{ field: 'surface', code: 'INVALID_FORMAT' }]],
    ['an address without a key', { address: { ...ADDRESS, country: undefined } }, [{ field: 'address.country', code: 'REQUIRED' }]],
    ['an address with an unknown key', { address: { ...ADDRESS, district: 'Mitte' } }, [{ field: 'address.district', code: 'INVALID_FORMAT' }]],
    ['an address line over 200 characters', { address: { ...ADDRESS, street1: 'x'.repeat(201) } }, [{ field: 'address.street1', code: 'INVALID_FORMAT' }]],
  ])('%s is 400 and no command runs', async (_label, body, fields) => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreProperties: { amend } });
    const res = await post(base, body);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).details).toEqual({ fields });
    expect(calls).toEqual([]);
  });

  it('accepts every one of the nine types, house included', async () => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreProperties: { amend } });
    for (const type of ['store', 'building', 'apartment', 'room', 'office', 'garage', 'parking', 'letterbox', 'house']) {
      expect((await post(base, { type })).status, type).toBe(200);
    }
    expect(calls).toHaveLength(9);
  });

  it('a missing or malformed Idempotency-Key and a malformed If-Match are 400; a missing If-Match or * is 428', async () => {
    const { amend, calls } = amendRecording();
    const base = await start({ mreProperties: { amend } });
    const noKey = await post(base, { name: 'X' }, { 'if-match': `"${TAG}"` });
    expect(noKey.status).toBe(400);
    expect((await errorOf(noKey)).details).toEqual({ fields: [{ field: 'Idempotency-Key', code: 'REQUIRED' }] });
    const badKey = await post(base, { name: 'X' }, { 'idempotency-key': 'ä', 'if-match': `"${TAG}"` });
    expect((await errorOf(badKey)).details).toEqual({ fields: [{ field: 'Idempotency-Key', code: 'INVALID_FORMAT' }] });
    const badTag = await post(base, { name: 'X' }, { 'idempotency-key': 'k-1', 'if-match': 'mp-no-quotes' });
    expect((await errorOf(badTag)).details).toEqual({ fields: [{ field: 'If-Match', code: 'INVALID_FORMAT' }] });
    for (const headers of [{ 'idempotency-key': 'k-1' }, { 'idempotency-key': 'k-1', 'if-match': '*' }]) {
      const res = await post(base, { name: 'X' }, headers);
      expect(res.status).toBe(428);
      expect((await errorOf(res)).code).toBe('PRECONDITION_REQUIRED');
    }
    expect(calls).toEqual([]);
  });

  it('the 400 of the body comes before the headers', async () => {
    const base = await start({ mreProperties: amendRecording() });
    const res = await post(base, { name: 'X', zzz: 1 }, {});
    expect((await errorOf(res)).details).toEqual({ fields: [{ field: 'zzz', code: 'INVALID_FORMAT' }] });
  });

  it('maps the command’s refusals: 404, 409, 412 with the current state, 503 with the reason', async () => {
    const cases: [Error, number, string, Record<string, unknown> | undefined][] = [
      [new MrePropertyNotFoundError(REALM, ID), 404, 'NOT_FOUND', { mreRealmId: REALM, mrePropertyId: ID }],
      [new IdempotencyKeyConflictError('x'), 409, 'CONFLICT', undefined],
      [new MrePropertyChangedError(TAG, state), 412, 'VERSION_CONFLICT', { currentETag: TAG, current: state }],
      [new MreWriteFailedError('MRE_WRITE_REFUSED'), 503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_WRITE_REFUSED' }],
      [new MreWriteFailedError('MRE_UNAVAILABLE'), 503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_UNAVAILABLE' }],
      [new MreUnavailableError('down'), 503, 'EXTERNAL_SYSTEM_ERROR', undefined],
    ];
    for (const [error, status, code, details] of cases) {
      const base = await start({ mreProperties: amendRecording(error) });
      const res = await post(base, { name: 'X' });
      expect(res.status, error.name).toBe(status);
      const body = await errorOf(res);
      expect(body.code).toBe(code);
      expect(body.details).toEqual(details);
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = undefined;
    }
  });
});
