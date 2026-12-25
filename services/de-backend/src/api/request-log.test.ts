import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessError, type PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';
import { createRateLimiter } from './rate-limit.js';
import type { NextFunction, Request, Response } from 'express';
import { clientAddressOf, loggedPath, normalizeAddress, processLine, requestLog } from './request-log.js';

/**
 * VC-X-10 (api-design.md §93A rules 1–5 and 8): the request line, the request id, the error line and the client address,
 * tests 1–4, 7 and 9b. The marker is synthetic; nothing here is a real value.
 */
const MARKER = 'SECRET-MARKER-93A';
const REALM = 'realm-93a';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const admin: PrincipalVerifier = async (authorization, mreRealmId) => {
  if (authorization !== 'Bearer a.b.c') throw new AccessError('UNAUTHENTICATED', 'no');
  return { email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' };
};

class PgLikeError extends Error {
  readonly code = '22P02';
  readonly detail = `Key (id)=(${MARKER}) is wrong`;
  readonly where = `where ${MARKER}`;
  readonly hint = `hint ${MARKER}`;
}

let server: Server | undefined;
let lines: string[] = [];

async function start(options: { trustedProxy?: string; requestsPerMinute?: number } = {}) {
  lines = [];
  const app = createApp({
    isReady: async () => true,
    verifyPrincipal: admin,
    requestLog: {
      write: (line) => lines.push(line),
      clientKey: () => 'abcdef01',
      ...(options.trustedProxy === undefined ? {} : { trustedProxy: options.trustedProxy }),
    },
    rateLimiter: createRateLimiter({ signin: 'on', requests: 'on', requestsPerMinute: options.requestsPerMinute ?? 600 }),
    ...commandsWith({
      transactions: {
        list: async () => ({ items: [], nextCursor: null }) as never,
        get: async () => {
          throw new PgLikeError(`invalid input ${MARKER}`);
        },
      },
    }),
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, app };
}

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const auth = { authorization: 'Bearer a.b.c', organizationid: REALM };
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const parsed = () => lines.map((l) => JSON.parse(l) as Record<string, unknown>);
const requestLines = () => parsed().filter((l) => l['msg'] === 'request');

describe('the request line (§93A rule 1, test 1)', () => {
  it('one line per request, the keys in order, the path without the query, realmId only when verified', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/v1/transactions?status=OPEN&x=1`, { headers: auth });
    await res.arrayBuffer();
    await settle();
    expect(lines).toHaveLength(1);
    const [line] = requestLines();
    expect(Object.keys(line ?? {})).toEqual(['ts', 'level', 'msg', 'requestId', 'method', 'path', 'status', 'durationMs', 'realmId', 'clientKey']);
    expect(line).toMatchObject({
      level: 'info',
      msg: 'request',
      method: 'GET',
      path: '/api/v1/transactions',
      status: res.status,
      realmId: REALM,
      clientKey: 'abcdef01',
    });
    expect(String(line?.['ts'])).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(Number.isInteger(line?.['durationMs'])).toBe(true);
  });

  it.each([
    ['a 401', '/api/v1/transactions', {}, 401],
    ['/health/live', '/health/live', auth, 200],
    ['a 404 outside /api/v1', '/nowhere', auth, 404],
  ])('realmId is null for %s', async (_name, path, headers, status) => {
    const { base } = await start();
    const res = await fetch(`${base}${path}`, { headers });
    await res.arrayBuffer();
    await settle();
    expect(requestLines()).toEqual([expect.objectContaining({ status, realmId: null })]);
  });

  it('a path over 200 characters is cut and ends in "…"; the fragment and the query are cut off', () => {
    expect(loggedPath(`/api/v1/${'x'.repeat(300)}?q=1`)).toHaveLength(200);
    expect(loggedPath(`/api/v1/${'x'.repeat(300)}`).endsWith('…')).toBe(true);
    expect(loggedPath('/api/v1/a#frag')).toBe('/api/v1/a');
    expect(loggedPath('/api/v1/a?b=1#c')).toBe('/api/v1/a');
  });

  it('process lines are { ts, level, msg } with the text unchanged (rule 5)', () => {
    expect(JSON.parse(processLine('info', 'de-backend listening on port 8090', Date.UTC(2026, 11, 25, 10, 15, 30, 123)))).toEqual({
      ts: '2026-12-25T10:15:30.123Z',
      level: 'info',
      msg: 'de-backend listening on port 8090',
    });
  });
});

/** A request and an answer without a socket: the clock and the end of the connection are in the test's hand. */
function direct(clock: number[]) {
  const written: Record<string, unknown>[] = [];
  const listeners = new Map<string, (() => void)[]>();
  const res = {
    locals: {},
    statusCode: 200,
    headersSent: false,
    setHeader: () => undefined,
    on: (event: string, listener: () => void) => listeners.set(event, [...(listeners.get(event) ?? []), listener]),
    emit: (event: string) => listeners.get(event)?.forEach((listener) => listener()),
  };
  const req = { method: 'GET', originalUrl: '/api/v1/transactions', headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const handler = requestLog({
    write: (line) => written.push(JSON.parse(line) as Record<string, unknown>),
    clientKey: () => 'abcdef01',
    now: () => clock.shift() ?? Number.NaN,
    newRequestId: () => 'id-1',
  });
  handler(req as unknown as Request, res as unknown as Response, (() => undefined) as NextFunction);
  return { res, written };
}

describe('the request line of a connection that ended first (§93A rule 1, edge cases 7 and 10)', () => {
  it('closed before the answer: status 0, even though Express still holds its default 200', () => {
    const { res, written } = direct([Date.UTC(2026, 11, 25, 10, 0, 0, 0), Date.UTC(2026, 11, 25, 10, 0, 0, 40)]);
    res.emit('close');
    expect(written).toEqual([expect.objectContaining({ status: 0, level: 'info', durationMs: 40 })]);
  });

  it('closed after the header was sent: the status sent; finish then writes no second line', () => {
    const { res, written } = direct([0, 5]);
    Object.assign(res, { statusCode: 206, headersSent: true });
    res.emit('close');
    res.emit('finish');
    expect(written).toEqual([expect.objectContaining({ status: 206 })]);
  });

  it('ts is the arrival of the request, not the end of the answer', () => {
    const { res, written } = direct([Date.UTC(2026, 11, 25, 10, 0, 0, 0), Date.UTC(2026, 11, 25, 10, 0, 3, 500)]);
    res.emit('finish');
    expect(written).toEqual([expect.objectContaining({ ts: '2026-12-25T10:00:00.000Z', status: 200, durationMs: 3500 })]);
  });
});

describe('nothing personal in any line (§93A rule 2, test 2)', () => {
  it('no body, query, header, token or Realm header value of a refused or a passed request', async () => {
    const { base } = await start();
    const headers = {
      authorization: `Bearer ${MARKER}.b.c`,
      cookie: `session=${MARKER}`,
      organizationid: `${MARKER}-realm`,
      'content-type': 'application/json',
    };
    const refused = await fetch(`${base}/api/v1/transactions?name=${MARKER}`, { method: 'POST', headers, body: JSON.stringify({ iban: MARKER }) });
    await refused.arrayBuffer();
    const passed = await fetch(`${base}/api/v1/transactions?name=${MARKER}`, { headers: { ...auth, cookie: `session=${MARKER}` } });
    await passed.arrayBuffer();
    await settle();
    expect(requestLines()).toHaveLength(2);
    for (const line of lines) {
      expect(line).not.toContain(MARKER);
      expect(line).not.toContain('a.b.c');
      expect(line).not.toContain('127.0.0.1');
      expect(line).not.toMatch(/authorization|cookie|organizationid|headers|body/i);
    }
  });
});

describe('the request id (§93A rule 3, tests 3 and 9b)', () => {
  it('a fresh UUID on 200, 404, 401, 429, 500 and /health/live, equal to the logged id; an incoming one is ignored', async () => {
    const { base } = await start({ requestsPerMinute: 4 });
    const seen: string[] = [];
    const cases: [string, Record<string, string>, number][] = [
      ['/api/v1/transactions', auth, 200],
      ['/nowhere', auth, 404],
      ['/api/v1/transactions', {}, 401],
      ['/api/v1/transactions/00000000-0000-4000-8000-000000000001', auth, 500],
      ['/health/live', {}, 200],
      ['/api/v1/transactions', auth, 200],
      ['/api/v1/transactions', auth, 429],
    ];
    for (const [path, headers, status] of cases) {
      const res = await fetch(`${base}${path}`, { headers: { ...headers, 'x-request-id': 'abc', traceparent: '00-abc-def-01' } });
      const body = await res.text();
      expect(res.status).toBe(status);
      const id = res.headers.get('x-request-id') ?? '';
      expect(id).toMatch(UUID);
      // Test 9b: no traceparent sent, and the id is in no body (200, 404, 429, 500).
      expect(res.headers.get('traceparent')).toBeNull();
      expect(body).not.toContain(id);
      seen.push(id);
    }
    await settle();
    expect(new Set(seen).size).toBe(seen.length);
    expect(requestLines().map((l) => l['requestId'])).toEqual(seen);
    expect(lines.join('\n')).not.toContain('"abc"');
  });
});

describe('the error line (§93A rule 4, test 4)', () => {
  it('a 500 stays INTERNAL_ERROR; one error line with name, code and frames, never the message or pg fields', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/v1/transactions/00000000-0000-4000-8000-000000000001`, { headers: auth });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Internal error.' } });
    await settle();
    const errors = parsed().filter((l) => l['msg'] === 'unhandled error');
    expect(errors).toHaveLength(1);
    const [error] = errors;
    expect(Object.keys(error ?? {})).toEqual(['ts', 'level', 'msg', 'requestId', 'name', 'code', 'stack']);
    expect(error).toMatchObject({ level: 'error', name: 'PgLikeError', code: '22P02', requestId: res.headers.get('x-request-id') });
    const stack = error?.['stack'] as string[];
    expect(stack.length).toBeGreaterThan(0);
    expect(stack.every((frame) => frame.startsWith('at '))).toBe(true);
    expect(requestLines()).toEqual([expect.objectContaining({ level: 'error', status: 500 })]);
    for (const line of lines) expect(line).not.toContain(MARKER);
  });
});

describe('the client address (§93A rule 8, test 7)', () => {
  it('without DE_TRUSTED_PROXY the socket address, whatever X-Forwarded-For says', () => {
    expect(clientAddressOf('10.0.0.5', '203.0.113.9')).toBe('10.0.0.5');
  });

  it('from the trusted proxy the last X-Forwarded-For entry; from any other address the socket address', () => {
    expect(clientAddressOf('172.30.0.10', '198.51.100.1, 203.0.113.9', '172.30.0.10')).toBe('203.0.113.9');
    expect(clientAddressOf('172.30.0.11', '198.51.100.1, 203.0.113.9', '172.30.0.10')).toBe('172.30.0.11');
    expect(clientAddressOf('::ffff:172.30.0.10', ['198.51.100.1', '2001:db8::1'], '172.30.0.10')).toBe('2001:db8::1');
  });

  it('a missing or unparsable entry falls back to the socket address; ::ffff: maps to IPv4', () => {
    expect(clientAddressOf('172.30.0.10', undefined, '172.30.0.10')).toBe('172.30.0.10');
    expect(clientAddressOf('172.30.0.10', 'not-an-address', '172.30.0.10')).toBe('172.30.0.10');
    expect(clientAddressOf('172.30.0.10', '203.0.113.9, ', '172.30.0.10')).toBe('172.30.0.10');
    expect(normalizeAddress('::ffff:10.0.0.5')).toBe('10.0.0.5');
    expect(normalizeAddress('::1')).toBe('::1');
  });

  it('over HTTP: a forged X-Forwarded-For does not change the key, the trusted proxy keys by its last entry', async () => {
    const forged = { ...auth, 'x-forwarded-for': '203.0.113.1' };
    const { base } = await start({ requestsPerMinute: 1 });
    expect((await fetch(`${base}/api/v1/transactions`, { headers: forged })).status).toBe(200);
    expect((await fetch(`${base}/api/v1/transactions`, { headers: { ...auth, 'x-forwarded-for': '203.0.113.2' } })).status).toBe(429);
    await new Promise<void>((resolve) => server?.close(() => resolve()));

    const proxied = await start({ requestsPerMinute: 1, trustedProxy: '127.0.0.1' });
    expect((await fetch(`${proxied.base}/api/v1/transactions`, { headers: { ...auth, 'x-forwarded-for': '198.51.100.7, 203.0.113.1' } })).status).toBe(200);
    expect((await fetch(`${proxied.base}/api/v1/transactions`, { headers: { ...auth, 'x-forwarded-for': '203.0.113.1, 203.0.113.2' } })).status).toBe(200);
    expect((await fetch(`${proxied.base}/api/v1/transactions`, { headers: { ...auth, 'x-forwarded-for': '198.51.100.7, 203.0.113.1' } })).status).toBe(429);
  });

  it("Express's trust proxy is exactly the one address, never true; unset without DE_TRUSTED_PROXY", async () => {
    expect((await start({ trustedProxy: '172.30.0.10' })).app.get('trust proxy')).toBe('172.30.0.10');
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    expect((await start()).app.get('trust proxy')).toBe(false);
  });
});
