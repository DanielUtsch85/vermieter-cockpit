import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, expect } from 'vitest';
import type { Express } from 'express';
import { createApp } from './api/index.js';
import { testCommands } from './composition.test-support.js';
import { createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre } from './integrations/mre/fake-mre.test-support.js';
import { mrePrincipalVerifier } from './wiring.js';

/**
 * The shared setup of the Phase-2 acceptance tests (ACC2, invariant-suite.md §15): one migrated schema and one fake MRE
 * per test file, the app wired as in main.ts behind a real HTTP server, and the request helpers. Test support only.
 */
export const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

export const REALM_A = '64b0c0ffee0000000000000a';
export const REALM_B = '64b0c0ffee0000000000000b';
export const PROPERTY = '6512f0c2a1b2c3d4e5f60901';
/** VC-X-30 (§28.1A): an existing owner buying the other half. */
export const PROPERTY_X30 = '6512f0c2a1b2c3d4e5f60902';
export const TENANT = '6512f0c2a1b2c3d4e5f60a01';

/** The Phase-2 routes (api-design §19–§28) under `/api/v1`, as `METHOD /path/:param`; the anschaffungsnahe check is VC-7-03's (§58B). */
export const PHASE_2 =
  /^(?!.*\/anschaffungsnahe-herstellungskosten$)(?:[A-Z]+ \/(parties|ownerships|acquisitions)\b|[A-Z]+ \/property-references\/:propertyReferenceId\/(ownerships|ownership-changes|acquisitions)$)/;

/**
 * Every route the app serves, from Express' router stack, relative to its mount point. This reads Express 5
 * internals (`app.router.stack`, VC-X-66); on another major it may find no routes and the comparison below fails loudly, which
 * is the intended direction: adapt it then rather than let the table go unchecked.
 */
export function routesOf(app: Express): string[] {
  type Layer = { route?: { path: string; methods: Record<string, boolean> }; name?: string; handle: { stack?: Layer[] } };
  const walk = (stack: readonly Layer[]): string[] =>
    stack.flatMap((layer) => {
      if (layer.route !== undefined) return Object.keys(layer.route.methods).map((method) => `${method.toUpperCase()} ${layer.route?.path}`);
      return layer.name === 'router' && layer.handle.stack !== undefined ? walk(layer.handle.stack) : [];
    });
  return walk((app as unknown as { router: { stack: Layer[] } }).router.stack);
}

export interface Phase2Context {
  pool: pg.Pool;
  mre: FakeMre;
  app: Express;
  server: Server;
  base: string;
}

/**
 * Registers the schema's, the fake MRE's and the server's `beforeAll`/`afterAll` in the calling `describe` and returns
 * the context (filled once `beforeAll` has run) with the request helpers bound to it. Every command is wired as in main.ts
 * (`createCommands`, VC-X-141), §58E's statements included, so the former `taxStatements` option is gone.
 */
export function usePhase2App(name: `${string}_e2e`) {
  const schema = testSchemaName(name);
  const ctx = {} as Phase2Context;
  let pool: pg.Pool;
  let mre: FakeMre;
  let app: Express;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });

    const member = [{ name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true }];
    mre = await startFakeMre([
      {
        _id: REALM_A,
        name: 'A',
        members: member,
        applications: [],
        properties: [
          { _id: PROPERTY, name: 'Haus Lindenweg', surface: 180 },
          { _id: PROPERTY_X30, name: 'Wohnung Ahornstraße', surface: 72 },
        ],
        tenants: [{ _id: TENANT, name: 'Mia Mieter' }],
      },
      { _id: REALM_B, name: 'B', members: member, applications: [], properties: [] },
    ]);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    const db = createDatabase(pool);
    app = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      // VC-X-141 (§96A rule 3): every command as main.ts wires it, the tax confirmations (§58E) included.
      ...testCommands({ db, mre: client }),
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    Object.assign(ctx, { pool, mre, app, server, base });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mre.close();
    await pool.end();
  });

  const headers = (realm: string) => ({
    authorization: `Bearer ${signJwt({ account: { email: 'anna@example.com' } })}`,
    organizationid: realm,
  });
  const call = (realm: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
    fetch(`${base}/api/v1${path}`, {
      method,
      headers: { ...headers(realm), 'content-type': 'application/json', ...extra },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const json = async <T>(res: Response, status: number): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(status);
    return (await res.json()) as T;
  };
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const cents = (money: { amount: string }) => BigInt(money.amount.replace('.', ''));

  return { ctx, headers, call, json, eur, cents };
}
