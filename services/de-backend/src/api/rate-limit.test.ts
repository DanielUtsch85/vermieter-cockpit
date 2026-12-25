import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessError, type PrincipalVerifier } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';
import { createRateLimiter, type LimitMode, type RateLimiter } from './rate-limit.js';

/**
 * VC-X-10 (api-design.md §93A rules 6, 7, 10 and 11): the two limits in front of the access guard, tests 5, 6, 8, 9 and
 * 9a, on a fake clock. Addresses are told apart by `X-Forwarded-For` from the trusted proxy (the test's own socket).
 */
const REALM = 'realm-93a';
const BODY_429 = '{"error":{"code":"RATE_LIMITED","message":"Too many requests."}}';
const BODY_403 = '{"error":{"code":"FORBIDDEN","message":"No access to this Realm."}}';

/** The token's last part names the outcome; every rejection is what `mrePrincipalVerifier` and the guard would give. */
const verifier = (calls: { count: number }): PrincipalVerifier => {
  return async (authorization, mreRealmId) => {
    calls.count += 1;
    const kind = authorization?.split('.').at(-1);
    if (kind === 'bad' || authorization === undefined) throw new AccessError('UNAUTHENTICATED', 'x');
    if (kind === 'foreign') throw new AccessError('FORBIDDEN', 'Caller is not a member of the Realm', 'FOREIGN_REALM');
    if (kind === 'notlandlord') throw new AccessError('FORBIDDEN', 'Not a landlord user token');
    if (kind === 'down') throw new AccessError('AUTH_UNAVAILABLE', 'x');
    if (mreRealmId === undefined) throw new AccessError('FORBIDDEN', 'No Realm given');
    return { email: 'anna@example.com', mreRealmId, mreRole: kind === 'renter' ? 'renter' : 'administrator' };
  };
};

let server: Server | undefined;
let limiter: RateLimiter | undefined;
let lines: string[] = [];
let clock = 0;
const calls = { count: 0 };

async function start(settings: { signin?: LimitMode; requests?: LimitMode; requestsPerMinute?: number } = {}) {
  lines = [];
  clock = Date.UTC(2026, 11, 25, 10);
  calls.count = 0;
  limiter = createRateLimiter({ signin: 'on', requests: 'on', requestsPerMinute: 600, ...settings, now: () => clock });
  server = createApp({
    isReady: async () => true,
    verifyPrincipal: verifier(calls),
    requestLog: { write: (line) => lines.push(line), clientKey: () => 'abcdef01', trustedProxy: '127.0.0.1' },
    rateLimiter: limiter,
    ...commandsWith(),
  }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  limiter?.stop();
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

async function call(base: string, kind: string, options: { from?: string; realm?: boolean; path?: string } = {}) {
  const headers: Record<string, string> = { authorization: `Bearer a.b.${kind}`, 'x-forwarded-for': options.from ?? '203.0.113.1' };
  if (options.realm !== false) headers['organizationid'] = REALM;
  const res = await fetch(`${base}${options.path ?? '/api/v1/health'}`, { headers });
  const body = await res.text();
  // Limit (a) counts once the answer is finished; let `finish` run before the next request.
  await new Promise((resolve) => setImmediate(resolve));
  return { status: res.status, body, retryAfter: res.headers.get('retry-after'), cache: res.headers.get('cache-control'), id: res.headers.get('x-request-id') };
}

const times = async (n: number, f: () => Promise<{ status: number }>) => {
  const statuses: number[] = [];
  for (let i = 0; i < n; i++) statuses.push((await f()).status);
  return statuses;
};
const wouldBlock = (limit: string) => lines.filter((l) => l.includes('"msg":"rate limit: would block"') && l.includes(`"limit":"${limit}"`));

describe('limit (a): failed sign-ins (§93A rule 6 (a), test 5)', () => {
  it('nine 401s pass, the tenth is a 401, the eleventh with a valid token gets 429 with Retry-After; free after the window', async () => {
    const base = await start();
    expect(await times(10, () => call(base, 'bad'))).toEqual(Array(10).fill(401));
    const blocked = await call(base, 'ok');
    expect(blocked).toMatchObject({ status: 429, body: BODY_429, retryAfter: '300', cache: 'no-store' });
    expect(blocked.id).toMatch(/^[0-9a-f-]{36}$/);
    clock += 299_500;
    expect((await call(base, 'ok')).retryAfter).toBe('1');
    clock += 500;
    expect((await call(base, 'ok')).status).toBe(200);
  });

  it('ten foreign-Realm 403s block the same way, and so do five 401s and five foreign-Realm 403s', async () => {
    const base = await start();
    expect(await times(10, () => call(base, 'foreign'))).toEqual(Array(10).fill(403));
    expect((await call(base, 'ok')).status).toBe(429);
    const mixed = { from: '203.0.113.2' };
    await times(5, () => call(base, 'bad', mixed));
    await times(5, () => call(base, 'foreign', mixed));
    expect((await call(base, 'ok', mixed)).status).toBe(429);
  });

  it.each([
    ['503 (MRE down)', 'down', true, 503],
    ["a renter's 403", 'renter', true, 403],
    ['a 403 without organizationid', 'ok', false, 403],
    ['a 403 for a token that is not a landlord user token', 'notlandlord', true, 403],
  ])('%s does not count (ten of each pass)', async (_name, kind, realm, status) => {
    const base = await start();
    expect(await times(10, () => call(base, kind, { realm }))).toEqual(Array(10).fill(status));
    expect((await call(base, 'ok')).status).toBe(200);
  });

  it('the 403 body is the same with and without the reason, and holds no reason', async () => {
    const base = await start();
    expect((await call(base, 'foreign')).body).toBe(BODY_403);
    expect((await call(base, 'notlandlord')).body).toBe(BODY_403);
  });

  it('the limiter runs before the guard: a blocked address never reaches the verifier (test 8)', async () => {
    const base = await start();
    await times(10, () => call(base, 'bad'));
    calls.count = 0;
    expect(await times(5, () => call(base, 'ok'))).toEqual(Array(5).fill(429));
    expect(calls.count).toBe(0);
  });
});

describe('limit (b): all requests (§93A rule 6 (b), test 6)', () => {
  it('600 pass, the 601st gets 429; a second address is not affected; free after 60 s', async () => {
    const base = await start();
    const statuses = await times(601, () => call(base, 'ok'));
    expect(statuses.slice(0, 600)).toEqual(Array(600).fill(200));
    expect(statuses[600]).toBe(429);
    expect((await call(base, 'ok', { from: '203.0.113.2' })).status).toBe(200);
    clock += 59_000;
    expect((await call(base, 'ok')).retryAfter).toBe('1');
    clock += 1_000;
    expect((await call(base, 'ok')).status).toBe(200);
  });

  it('with DE_RATE_LIMIT_REQUESTS_PER_MINUTE=1800, 1 800 pass and the 1 801st gets 429', async () => {
    const base = await start({ requestsPerMinute: 1800 });
    const statuses = await times(1801, () => call(base, 'ok'));
    expect(statuses.filter((s) => s === 200)).toHaveLength(1800);
    expect(statuses[1800]).toBe(429);
  });

  it('a request answered 429 does not count', async () => {
    // Ten failures count ten in (b); the 429s of (a) after them would reach twelve if they counted.
    const base = await start({ requests: 'log-only', requestsPerMinute: 12 });
    await times(10, () => call(base, 'bad'));
    expect(await times(5, () => call(base, 'ok'))).toEqual(Array(5).fill(429));
    expect(wouldBlock('requests')).toEqual([]);
  });

  it('/health/live and /health/ready are not limited; /api/v1/health is', async () => {
    const base = await start({ requestsPerMinute: 1 });
    expect(await times(3, () => call(base, 'ok', { path: '/health/live' }))).toEqual([200, 200, 200]);
    expect(await times(2, () => call(base, 'ok', { path: '/health/ready' }))).toEqual([200, 200]);
    expect(await times(2, () => call(base, 'ok'))).toEqual([200, 429]);
  });
});

describe('the two settings (§93A rule 10, test 9a)', () => {
  it('signin log-only, requests on (the shared-address case): the eleventh passes and logs, (b) still answers 429', async () => {
    const base = await start({ signin: 'log-only', requestsPerMinute: 12 });
    await times(10, () => call(base, 'bad'));
    const passed = await call(base, 'ok');
    expect(passed.status).toBe(200);
    const [line] = wouldBlock('signin');
    expect(JSON.parse(line ?? '{}')).toMatchObject({ level: 'warn', msg: 'rate limit: would block', requestId: passed.id, limit: 'signin' });
    expect(line).not.toContain('203.0.113.1');
    expect((await call(base, 'ok')).status).toBe(200);
    expect((await call(base, 'ok')).status).toBe(429);
    expect(wouldBlock('requests')).toEqual([]);
  });

  it('the reverse: signin on, requests log-only', async () => {
    const base = await start({ requests: 'log-only', requestsPerMinute: 2 });
    expect(await times(4, () => call(base, 'ok'))).toEqual([200, 200, 200, 200]);
    expect(wouldBlock('requests')).toHaveLength(2);
    await times(10, () => call(base, 'bad', { from: '203.0.113.2' }));
    expect((await call(base, 'ok', { from: '203.0.113.2' })).status).toBe(429);
    expect(wouldBlock('signin')).toEqual([]);
  });

  it('both log-only: nothing is answered 429', async () => {
    const base = await start({ signin: 'log-only', requests: 'log-only', requestsPerMinute: 2 });
    await times(10, () => call(base, 'bad'));
    expect(await times(3, () => call(base, 'ok'))).toEqual([200, 200, 200]);
    expect(wouldBlock('signin')).toHaveLength(3);
    expect(wouldBlock('requests').length).toBeGreaterThan(0);
  });
});

describe('memory bounds (§93A rule 11, test 9)', () => {
  /** The middleware alone, for many addresses without a socket each. */
  function hit(rate: RateLimiter, address: string): number {
    let status = 200;
    const res = {
      locals: { requestContext: { requestId: 'r', clientAddress: address, now: () => clock, event: () => undefined } },
      on: () => res,
      setHeader: () => res,
      status: (code: number) => {
        status = code;
        return res;
      },
      json: () => res,
    };
    rate.middleware({} as Request, res as unknown as Response, () => undefined);
    return status;
  }

  it('10 001 addresses keep at most 10 000 entries, the oldest dropped first; expired entries are swept', () => {
    clock = 0;
    const rate = createRateLimiter({ signin: 'on', requests: 'on', requestsPerMinute: 1, now: () => clock });
    for (let i = 0; i <= 10_000; i++) hit(rate, `10.0.${Math.floor(i / 256)}.${i % 256}`);
    expect(rate.size().requests).toBe(10_000);
    // The first address was dropped: it passes again, the last one is still counted.
    expect(hit(rate, '10.0.0.0')).toBe(200);
    expect(hit(rate, `10.0.39.16`)).toBe(429);
    clock += 60_000;
    rate.sweep();
    expect(rate.size()).toEqual({ signin: 0, requests: 0 });
    rate.stop();
  });

  it('an expired entry is removed when next read', () => {
    clock = 0;
    const rate = createRateLimiter({ signin: 'on', requests: 'on', requestsPerMinute: 1, now: () => clock });
    expect(hit(rate, '10.0.0.1')).toBe(200);
    expect(hit(rate, '10.0.0.1')).toBe(429);
    clock += 60_000;
    expect(hit(rate, '10.0.0.1')).toBe(200);
    expect(rate.size().requests).toBe(1);
    rate.stop();
  });
});
