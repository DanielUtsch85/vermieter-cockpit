import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import { AccessError } from '../application/index.js';
import { createApp } from './app.js';
import { unusedCommands } from './app.test-support.js';
import { noStore, unconditionalReads } from './caching.js';
import { appForInventory, listRoutes } from './route-inventory.js';
import { countedApp, fill, key, valueOf } from './route-walk.test-support.js';

/**
 * VC-X-126 (api-design.md §16.2, "Tests the implementation needs" (1) and (6); Entscheidung des Projektinhabers,
 * 2026-12-24): every answer of the app carries `Cache-Control: no-store`, early refusals included; no `GET` or `HEAD`
 * under `/api/v1` answers `304`, because one middleware before every route of the API router makes the request
 * unconditional; the health routes outside `/api/v1` keep Express's `304`. No database; synthetic values only.
 * Raw `node:http` requests: `fetch` adds `Cache-Control: no-cache` to a conditional request, which makes every request
 * stale by itself. §16.2 test 6 (exports: no-store, no `ETag`) is `exports.test.ts`'s header test, run unchanged.
 */

const { origin, start, stop } = countedApp();
beforeAll(start);
afterAll(stop);

const routes = listRoutes(appForInventory());
const AUTH = { authorization: 'Bearer a.b.c', organizationid: '64b0c0ffee0000000000000a' };
type Raw = { status: number; headers: Record<string, string | string[] | undefined>; body: string };
/** One request on its own connection, sending exactly `headers` (and `body`). */
function send(base: string, method: string, path: string, headers: Record<string, string> = AUTH, body?: string): Promise<Raw> {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request({ hostname, port, method, path, headers, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const get = (path: string, method = 'GET', headers: Record<string, string> = AUTH) => send(origin(), method, path, headers);

describe('Cache-Control: no-store on every answer (§16.2 rule 1, question 3)', () => {
  it('every route of the inventory, each once, carries no-store (commands rejecting); no GET under /api/v1 answers 304', async () => {
    expect(routes.length).toBeGreaterThan(150);
    for (const route of routes) {
      const withBody = route.method === 'POST' || route.method === 'PUT';
      const headers = { ...AUTH, 'if-none-match': '*', ...(withBody ? { 'content-type': 'application/json' } : {}) };
      const res = await send(origin(), route.method, fill(route.path, valueOf), headers, withBody ? '{}' : undefined);
      expect(res.headers['cache-control'], key(route)).toBe('no-store');
      if (route.method === 'GET' && route.path.startsWith('/api/v1/')) expect(res.status, key(route)).not.toBe(304);
    }
  });

  it('the early answers carry it too: a 401, a 404 of an unknown path, an OPTIONS, both health routes and HEAD', async () => {
    // A 401 needs a verifier that refuses (the walk's verifier accepts every caller).
    const refusing = createApp({
      isReady: async () => true,
      verifyPrincipal: async () => Promise.reject(new AccessError('UNAUTHENTICATED', 'x')),
      ...unusedCommands,
    });
    const server = refusing.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const unauthenticated = await send(`http://127.0.0.1:${(server.address() as { port: number }).port}`, 'GET', '/api/v1/loans', {});
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const answers = [
      unauthenticated,
      await get('/nope'),
      await get('/api/v1/nope'),
      await get('/api/v1/health', 'OPTIONS'),
      await get('/health/live'),
      await get('/health/ready'),
      await get('/api/v1/health'),
      await get('/api/v1/health', 'HEAD'),
    ];
    expect(answers.map((res) => res.status)).toEqual([401, 404, 404, 200, 200, 200, 200, 200]);
    answers.forEach((res, i) => expect(res.headers['cache-control'], `answer ${i}`).toBe('no-store'));
  });
});

describe('no 304 under /api/v1 (§16.2 rule 2, questions 1 and 2)', () => {
  it('the middleware sits before every route of the API router, mounted on the whole router (over the inventory)', () => {
    type Layer = { name?: string; handle?: unknown; route?: { path: string }; slash?: boolean };
    const stack = (appForInventory() as unknown as { router: { stack: (Layer & { handle: { stack?: Layer[] } })[] } }).router.stack;
    const api = stack.find((layer) => layer.name === 'router' && layer.slash !== true);
    const layers = api?.handle.stack ?? [];
    const at = layers.findIndex((layer) => layer.handle === unconditionalReads);
    expect(at, 'unconditionalReads in the API router').toBeGreaterThanOrEqual(0);
    expect(layers[at]?.slash, 'mounted without a path').toBe(true);
    const firstRoute = layers.findIndex((layer) => layer.route !== undefined || (layer.name === 'router' && layer.slash === true));
    expect(at).toBeLessThan(firstRoute);
    // Every GET of the inventory under /api/v1 is behind it: the API router holds them all.
    expect(routes.filter((r) => r.method === 'GET' && r.path.startsWith('/api/v1/')).length).toBeGreaterThan(70);
  });

  it('an answering stub with a version ETag: 200 with body and tag behind the middleware, 304 without (counter-check)', async () => {
    const answered = async (withMiddleware: boolean) => {
      const app = express();
      if (withMiddleware) app.use(unconditionalReads);
      app.get('/x', (_req, res) => {
        res.setHeader('ETag', '"3"');
        res.json({ derived: 'now' });
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', () => resolve()));
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const out: [number, unknown, string][] = [];
      for (const [method, tag] of [
        ['GET', '"3"'],
        ['GET', '*'],
        ['HEAD', '"3"'],
      ] as const) {
        const res = await send(base, method, '/x', { 'if-none-match': tag });
        out.push([res.status, res.headers['etag'], res.body]);
      }
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      return out;
    };
    expect(await answered(true)).toEqual([
      [200, '"3"', '{"derived":"now"}'],
      [200, '"3"', '{"derived":"now"}'],
      [200, '"3"', ''],
    ]);
    expect((await answered(false)).map(([status]) => status)).toEqual([304, 304, 304]);
  });

  it('GET /api/v1/health gives up its 304; /health/live outside /api/v1 keeps it', async () => {
    for (const [path, expected] of [
      ['/api/v1/health', 200],
      ['/health/live', 304],
    ] as const) {
      const tag = String((await get(path)).headers['etag'] ?? '');
      expect(tag, path).not.toBe('');
      for (const value of [tag, '*']) {
        const res = await get(path, 'GET', { ...AUTH, 'if-none-match': value });
        expect([res.status, res.headers['etag'], res.headers['cache-control']], `${path} ${value}`).toEqual([expected, tag, 'no-store']);
      }
      const head = await get(path, 'HEAD', { ...AUTH, 'if-none-match': tag });
      expect(head.status, `HEAD ${path}`).toBe(expected);
    }
  });

  it('noStore is the first layer of the app, before any parser, router or refusal', () => {
    const stack = (appForInventory() as unknown as { router: { stack: { handle: unknown }[] } }).router.stack;
    expect(stack.findIndex((layer) => layer.handle === noStore)).toBe(0);
  });
});
