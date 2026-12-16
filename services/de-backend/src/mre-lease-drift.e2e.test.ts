import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './api/index.js';
import { commandsWith } from './api/app.test-support.js';
import { checkMreLeaseDrift, listMreLeaseDrifts, type PrincipalVerifier } from './application/index.js';
import { sha256Fingerprinter } from './infrastructure/hashing/index.js';
import { createDatabase, migrateToLatest, PostgresMreLeaseDriftStore } from './infrastructure/postgres/index.js';
import { MRE_LEASE_AMEND_DRIFT } from './infrastructure/postgres/mre-lease-drift-store.js';
import { MRE_TENANT_LEASE_ENTITY } from './infrastructure/postgres/mre-tenant-lease-amend-store.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';

/**
 * „Geprüft“ over HTTP with PostgreSQL (§37.13, the drift task; review of #507): the same `Idempotency-Key` sent again
 * after a `404` or a `409 NEWER_DRIFT` is answered with the same status, never a `500`. Synthetic ids only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000000a';
const T1 = '6512f0c2a1b2c3d4e5f60a01';
const T2 = '6512f0c2a1b2c3d4e5f60a02';
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });

describe.skipIf(databaseUrl === undefined)('„geprüft“ over HTTP: a key after a refusal (§37.13)', () => {
  const schema = testSchemaName('mre_lease_drift_e2e');
  let pool: pg.Pool;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 4 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const store = new PostgresMreLeaseDriftStore(createDatabase(pool));
    const commands = commandsWith({ mreTenantLeases: { listDrifts: listMreLeaseDrifts(store), checkDrift: checkMreLeaseDrift(store, sha256Fingerprinter) } });
    server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commands }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const drift = async (tenant: string, at: string) =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO audit_record (entity_type, entity_id, action, actor_type, actor_id, metadata, occurred_at)
         VALUES ($1, $2, $3, 'USER', 'anna@example.com', $4, $5) RETURNING id`,
        [MRE_TENANT_LEASE_ENTITY, tenant, MRE_LEASE_AMEND_DRIFT, JSON.stringify({ mreRealmId: REALM, terms: ['2025010100'] }), at],
      )
    ).rows[0]!.id;
  const post = (tenant: string, auditRecordId: string, key: string) =>
    fetch(`${base}/api/v1/mre-tenants/${tenant}/lease/drift-checked`, {
      method: 'POST',
      headers: { authorization: 'Bearer a.b.c', organizationid: REALM, 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ auditRecordId }),
    });

  it('404, then 404 again with the same key', async () => {
    const foreign = await drift(T2, '2025-01-10T10:00:00Z');
    expect((await post(T1, foreign, 'http-404')).status).toBe(404);
    expect((await post(T1, foreign, 'http-404')).status).toBe(404);
  });

  it('409 NEWER_DRIFT, then 409 again with the same key; the newer one checked is 200', async () => {
    const older = await drift(T1, '2025-02-01T10:00:00Z');
    const newer = await drift(T1, '2025-02-02T10:00:00Z');
    for (let i = 0; i < 2; i += 1) {
      const res = await post(T1, older, 'http-409');
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: { details: { reason: 'NEWER_DRIFT', current: { auditRecordId: newer } } } });
    }
    expect((await post(T1, newer, 'http-200')).status).toBe(200);
  });
});
