import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppCommands } from './api/index.js';
import { unusedCommands } from './api/app.test-support.js';
import { appForInventory, listRoutes } from './api/route-inventory.js';
import { countedApp, fill, key, REQUIRED_QUERY, valueOf } from './api/route-walk.test-support.js';
import { REALM, admin } from './api/transactions.test-support.js';
import { createRepositories } from './composition-repositories.js';
import { TEST_COMMAND_CONFIG, testCommands } from './composition.test-support.js';
import { createDatabase, migrateToLatest, PostgresRentReconciliationRepository } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { startFakeMre, type FakeMre } from './integrations/mre/fake-mre.test-support.js';

/**
 * VC-X-141 (api-design.md §96A, "Tests the implementation needs" (2) and (6), edge case 5): every group of `AppCommands`
 * that `createCommands` wires is reached once through the HTTP app built from it, none is a stub of `unusedCommands`,
 * `overrides` replaces exactly the named repository, and two calls on one database are independent. Synthetic values.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

type Group = Record<string, (...args: unknown[]) => unknown>;
const groups = (commands: AppCommands) => Object.entries(commands as unknown as Record<string, Group>);

describe.skipIf(databaseUrl === undefined)('createCommands, the one wiring (§96A)', () => {
  const schema = testSchemaName('composition_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let client: HttpMreClient;
  const walk = countedApp();

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    mre = await startFakeMre([{ _id: REALM, name: 'A', members: [], applications: [] }]);
    client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    await walk.start();
  }, 30_000);

  afterAll(async () => {
    await walk.stop();
    await mre.close();
    await pool.end();
  });

  it('has exactly the groups and commands of AppCommands, and none of them is a stub of unusedCommands', () => {
    const commands = testCommands({ db: createDatabase(pool), mre: client });
    const shape = (c: AppCommands) => Object.fromEntries(groups(c).map(([group, cs]) => [group, Object.keys(cs).sort()]));
    expect(shape(commands)).toEqual(shape(unusedCommands));
    const stubs = new Set(groups(unusedCommands).flatMap(([, cs]) => Object.values(cs)));
    const stubbed = groups(commands).flatMap(([group, cs]) =>
      Object.entries(cs).flatMap(([name, f]) => (typeof f !== 'function' || stubs.has(f) ? [`${group}.${name}`] : [])),
    );
    expect(stubbed).toEqual([]);
  });

  it('every group is reached once through the HTTP app built from createCommands (one GET route per group)', async () => {
    // The route of each group: the first GET of the inventory whose command belongs to it (found on the stubbed app).
    const routeOf = new Map<string, string>();
    for (const r of listRoutes(appForInventory())) {
      if (r.method !== 'GET' || !r.path.startsWith('/api/v1/')) continue;
      const query = REQUIRED_QUERY[key(r)];
      const url = fill(r.path, valueOf) + (query === undefined ? '' : `?${query}`);
      const before = walk.calls.length;
      await walk.send('GET', url);
      for (const call of walk.calls.slice(before)) if (!routeOf.has(call.module)) routeOf.set(call.module, url);
    }
    expect([...routeOf.keys()].sort()).toEqual(Object.keys(unusedCommands).sort());

    // The real wiring, each command passed through and its group recorded.
    const reached = new Set<string>();
    const commands = testCommands({ db: createDatabase(pool), mre: client });
    const recorded = Object.fromEntries(
      groups(commands).map(([group, cs]) => [
        group,
        Object.fromEntries(
          Object.entries(cs).map(([name, f]) => [
            name,
            (...args: unknown[]) => {
              reached.add(group);
              return f(...args);
            },
          ]),
        ),
      ]),
    ) as unknown as AppCommands;
    const server: Server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...recorded }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      for (const url of routeOf.values()) {
        const res = await fetch(`${base}${url}`, { headers: { authorization: 'Bearer a.b.c', organizationid: REALM } });
        await res.text();
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect([...reached].sort()).toEqual(Object.keys(unusedCommands).sort());
  });

  it('overrides replaces exactly the named repository; every other one is built as in production (edge case 3)', async () => {
    const db = createDatabase(pool);
    const failing = Object.create(new PostgresRentReconciliationRepository(db)) as PostgresRentReconciliationRepository;
    failing.list = async () => {
      throw new Error('injected failure');
    };
    const built = createRepositories(db, { rentReconciliations: failing });
    expect(built.rentReconciliations).toBe(failing);
    const plain = createRepositories(db);
    for (const [name, repository] of Object.entries(built)) {
      if (name === 'rentReconciliations') continue;
      expect(repository, name).toBeInstanceOf((plain as unknown as Record<string, object>)[name]?.constructor as new (...args: never[]) => object);
    }
    // Through the API: the overridden repository fails, the others answer from the database.
    const listen = async (commands: AppCommands) => {
      const server: Server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commands }).listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', () => resolve()));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const status = async (path: string) =>
        (await fetch(`${base}/api/v1${path}`, { headers: { authorization: 'Bearer a.b.c', organizationid: REALM } })).status;
      const close = async () => {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      };
      return { status, close };
    };
    const injected = await listen(testCommands({ db, mre: client, overrides: { rentReconciliations: failing } }));
    const production = await listen(testCommands({ db, mre: client }));
    try {
      expect(await injected.status('/rent-reconciliations')).toBe(500);
      expect(await injected.status('/parties')).toBe(200);
      expect(await injected.status('/transactions')).toBe(200);
      expect(await production.status('/rent-reconciliations')).toBe(200);
    } finally {
      await injected.close();
      await production.close();
    }
  });

  it('two calls on one database are independent (edge case 5); the config the commands see is the test config', () => {
    const db = createDatabase(pool);
    const first = testCommands({ db, mre: client });
    const second = testCommands({ db, mre: client });
    expect(first.rentReconciliations.release).not.toBe(second.rentReconciliations.release);
    expect(TEST_COMMAND_CONFIG).toEqual({
      DE_ALLOW_SENDING_EMAILS: false,
      DEPRECIATION_RECORDING_ENABLED: false,
      DEPRECIATION_RECORDING_STAGE: 1,
      MRE_TIMEOUT_MS: 150,
    });
  });
});
