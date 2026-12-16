import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { MRE_LEASE_AMEND_DRIFT, MRE_LEASE_DRIFT_CHECKED, PostgresMreLeaseDriftStore } from './mre-lease-drift-store.js';
import { MRE_TENANT_LEASE_ENTITY } from './mre-tenant-lease-amend-store.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * The task „Mietplan in MRE prüfen“ in PostgreSQL (api-design.md §37.13; Entscheidung des Projektinhabers, 2026-12-16):
 * open is a Tenant whose newest drift record is newer than its newest checked record; „geprüft“ writes such a record, no
 * table. Realm isolation by the records' metadata, paging, 404, 409 with the newer drift, the replay and the no-op.
 * Synthetic ids only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000000a';
const OTHER = '64b0c0ffee0000000000000b';
const T1 = '6512f0c2a1b2c3d4e5f60a01';
const T2 = '6512f0c2a1b2c3d4e5f60a02';
const ACTOR = { actorType: 'USER', actorId: 'anna@example.com' } as const;

describe.skipIf(databaseUrl === undefined)('the drift task in PostgreSQL (§37.13)', () => {
  const schema = testSchemaName('mre_lease_drift_test');
  let pool: pg.Pool;
  let store: PostgresMreLeaseDriftStore;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 4 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    store = new PostgresMreLeaseDriftStore(createDatabase(pool));
  });
  afterAll(async () => {
    await pool.end();
  });
  /** Records of this file are never deleted (0076 refuses it): each test works with Tenant ids of its own. */
  let n = 0;
  let tenant1 = T1;
  let tenant2 = T2;
  beforeEach(() => {
    n += 1;
    const suffix = n.toString(16).padStart(2, '0');
    tenant1 = `${T1.slice(0, -4)}${suffix}01`;
    tenant2 = `${T2.slice(0, -4)}${suffix}02`;
  });

  const record = async (tenant: string, action: string, at: string, metadata: Record<string, unknown> = {}, realm = REALM) =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO audit_record (entity_type, entity_id, action, actor_type, actor_id, metadata, occurred_at)
         VALUES ($1, $2, $3, 'USER', 'anna@example.com', $4, $5) RETURNING id`,
        [MRE_TENANT_LEASE_ENTITY, tenant, action, JSON.stringify({ mreRealmId: realm, ...metadata }), at],
      )
    ).rows[0]!.id;
  const drift = (tenant: string, at: string, terms = ['2027010100'], realm = REALM) => record(tenant, MRE_LEASE_AMEND_DRIFT, at, { terms }, realm);
  const checked = (tenant: string, at: string, realm = REALM) => record(tenant, MRE_LEASE_DRIFT_CHECKED, at, {}, realm);
  const check = (tenant: string, auditRecordId: string, key: string, fingerprint = `fp-${auditRecordId}`) =>
    store.check({ mreRealmId: REALM, mreTenantId: tenant, auditRecordId, key, fingerprint, actor: ACTOR });
  const checkedRecords = async (tenant: string) =>
    (
      await pool.query<{ metadata: Record<string, unknown>; actor_id: string }>(
        `SELECT metadata, actor_id FROM audit_record WHERE entity_id = $1 AND action = $2 ORDER BY occurred_at`,
        [tenant, MRE_LEASE_DRIFT_CHECKED],
      )
    ).rows;

  it('lists per Tenant its newest drift while no checked record is as new or newer; ids, terms and times only', async () => {
    await drift(tenant1, '2025-01-10T10:00:00Z');
    const newest = await drift(tenant1, '2025-01-12T10:00:00Z', ['2027020100', '2027030100']);
    const second = await drift(tenant2, '2025-01-11T10:00:00Z');
    const page = await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 });
    expect(page).toEqual({
      items: [{ mreRealmId: REALM, mreTenantId: tenant1, auditRecordId: newest, terms: ['2027020100', '2027030100'], driftAt: '2025-01-12T10:00:00.000Z' }],
      total: 1,
    });
    expect((await store.list(REALM, { mreTenantId: tenant2, page: 1, pageSize: 50 })).items.map((d) => d.auditRecordId)).toEqual([second]);

    // A checked record older than the newest drift leaves the task open; one at the same time or later closes it.
    await checked(tenant1, '2025-01-11T10:00:00Z');
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).total).toBe(1);
    await checked(tenant1, '2025-01-12T10:00:00Z');
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).total).toBe(0);
    // A drift after the check opens it again.
    const later = await drift(tenant1, '2025-01-20T10:00:00Z');
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).items.map((d) => d.auditRecordId)).toEqual([later]);
  });

  it('another Realm’s records neither open nor close a task, nor show', async () => {
    const foreign = await drift(tenant1, '2025-02-01T10:00:00Z', ['2027020100'], OTHER);
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).total).toBe(0);
    const own = await drift(tenant1, '2025-02-02T10:00:00Z');
    await checked(tenant1, '2025-02-03T10:00:00Z', OTHER);
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).items.map((d) => d.auditRecordId)).toEqual([own]);
    // „geprüft“ in this Realm leaves the other Realm's task (opened after its own check) as it is.
    const reopened = await drift(tenant1, '2025-02-04T10:00:00Z', ['2027020100'], OTHER);
    expect(await check(tenant1, own, `other-${n}`)).toMatchObject({ kind: 'CHECKED', result: { recorded: true } });
    expect((await store.list(OTHER, { mreTenantId: tenant1, page: 1, pageSize: 50 })).items.map((d) => d.auditRecordId)).toEqual([reopened]);
    expect(foreign).not.toBe(reopened);
  });

  it('pages the Realm’s open drifts newest first, with the total', async () => {
    const a = await drift(tenant1, '2026-11-01T10:00:00Z');
    const b = await drift(tenant2, '2026-11-02T10:00:00Z');
    const all = await store.list(REALM, { page: 1, pageSize: 200 });
    expect(all.items.slice(0, 2).map((d) => d.auditRecordId)).toEqual([b, a]);
    const second = await store.list(REALM, { page: 2, pageSize: 1 });
    expect(second.items.map((d) => d.auditRecordId)).toEqual([a]);
    expect(second.total).toBe(all.total);
  });

  it('„geprüft“ writes one checked record of the Tenant and closes the task; a replay writes nothing more', async () => {
    const id = await drift(tenant1, '2025-04-01T10:00:00Z');
    const result = { mreTenantId: tenant1, checkedAuditRecordId: id, recorded: true };
    expect(await check(tenant1, id, `k-${n}`)).toEqual({ kind: 'CHECKED', result });
    expect(await checkedRecords(tenant1)).toEqual([{ metadata: { mreRealmId: REALM, driftAuditRecordId: id }, actor_id: 'anna@example.com' }]);
    expect((await store.list(REALM, { mreTenantId: tenant1, page: 1, pageSize: 50 })).total).toBe(0);

    expect(await check(tenant1, id, `k-${n}`)).toEqual({ kind: 'REPLAY', result });
    expect(await check(tenant1, id, `k-${n}`, 'another fingerprint')).toEqual({ kind: 'CONFLICT' });
    // Checking a checked drift again with a new key is a no-op: nothing written, recorded false.
    expect(await check(tenant1, id, `k2-${n}`)).toEqual({ kind: 'CHECKED', result: { ...result, recorded: false } });
    expect(await checkedRecords(tenant1)).toHaveLength(1);
  });

  it('a newer drift is 409 with it; an older one of the Tenant, one of another Tenant or Realm, and no drift are 404', async () => {
    const older = await drift(tenant1, '2025-05-01T10:00:00Z');
    const newer = await drift(tenant1, '2025-05-02T10:00:00Z', ['2027060100']);
    expect(await check(tenant1, older, `s-${n}`)).toEqual({
      kind: 'SUPERSEDED',
      current: { mreRealmId: REALM, mreTenantId: tenant1, auditRecordId: newer, terms: ['2027060100'], driftAt: '2025-05-02T10:00:00.000Z' },
    });
    const otherTenant = await drift(tenant2, '2025-05-01T10:00:00Z');
    const otherRealm = await drift(tenant1, '2025-05-03T10:00:00Z', ['2027060100'], OTHER);
    const notADrift = await checked(tenant2, '2025-05-04T10:00:00Z');
    for (const [id, key] of [
      [otherTenant, 'a'],
      [otherRealm, 'b'],
      [notADrift, 'c'],
      ['0b5e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4', 'd'],
    ] as const) {
      expect(await check(tenant1, id, `${key}-${n}`), key).toEqual({ kind: 'NOT_FOUND' });
    }
    expect(await checkedRecords(tenant1)).toEqual([]);
    expect(await check(tenant1, newer, `ok-${n}`)).toMatchObject({ kind: 'CHECKED', result: { recorded: true } });
  });

  /** Review of #507: a refusal rolls its claim back, so the same key asked again is answered afresh, never a 500. */
  const keyRow = async (key: string) => (await pool.query(`SELECT result FROM idempotency_key WHERE key = $1`, [key])).rows;

  it('the same key after a 404 answers 404 again, and leaves no key behind', async () => {
    const foreign = await drift(tenant2, '2025-06-01T10:00:00Z');
    const key = `nf-${n}`;
    expect(await check(tenant1, foreign, key)).toEqual({ kind: 'NOT_FOUND' });
    expect(await keyRow(key)).toEqual([]);
    expect(await check(tenant1, foreign, key)).toEqual({ kind: 'NOT_FOUND' });
  });

  it('the same key after a 409 NEWER_DRIFT answers 409 again; once the situation changed, the new answer holds', async () => {
    const older = await drift(tenant1, '2025-07-01T10:00:00Z');
    const newer = await drift(tenant1, '2025-07-02T10:00:00Z');
    const key = `sup-${n}`;
    expect(await check(tenant1, older, key)).toMatchObject({ kind: 'SUPERSEDED', current: { auditRecordId: newer } });
    expect(await keyRow(key)).toEqual([]);
    expect(await check(tenant1, older, key)).toMatchObject({ kind: 'SUPERSEDED', current: { auditRecordId: newer } });
    // The newer drift checked under another key: the older one now has no open drift above it, a no-op.
    expect(await check(tenant1, newer, `sup2-${n}`)).toMatchObject({ kind: 'CHECKED', result: { recorded: true } });
    expect(await check(tenant1, older, key)).toEqual({ kind: 'CHECKED', result: { mreTenantId: tenant1, checkedAuditRecordId: older, recorded: false } });
    expect(await check(tenant1, older, key)).toMatchObject({ kind: 'REPLAY' });
  });
});
