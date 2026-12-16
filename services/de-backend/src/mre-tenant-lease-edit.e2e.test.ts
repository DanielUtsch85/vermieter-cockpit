import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './api/index.js';
import { commandsWith } from './api/app.test-support.js';
import { createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './integrations/mre/fake-mre.test-support.js';
import { mreTenantLeaseCommands } from './mre-property-edit.test-support.js';
import { mrePrincipalVerifier } from './wiring.js';

/**
 * §37.13 end to end (VC-X-103), wired as in main.ts: the HTTP app, the MRE client and PostgreSQL against the fake MRE
 * that mirrors `mre-tenants.contract.test.ts`; with the privacy test of rule 3 (question 1, decided). Synthetic values only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM_A = '64b0c0ffee0000000000000a';
const REALM_B = '64b0c0ffee0000000000000b';
const T1 = '6512f0c2a1b2c3d4e5f60a01';
const B1 = '6512f0c2a1b2c3d4e5f60a11';
const P1 = '6512f0c2a1b2c3d4e5f60b01';
/**
 * The privacy test's name (rule 3): invented, it occurs nowhere else in the repository, so any hit in an output of DE
 * came from MRE's answer through the command. With it, the Tenant's contact and address.
 */
const NAME = 'Quirinella Zwetschkenbaum';
const PERSONAL = [NAME, 'quirinella@example.org', '+49 30 5550199', 'Holunderstieg 7'];

const tenant = (): Record<string, unknown> => ({
  _id: T1,
  realmId: REALM_A,
  name: NAME,
  isCompany: false,
  reference: 'T-0001',
  contacts: [{ contact: NAME, email: 'quirinella@example.org', phone: '+49 30 5550199' }],
  street1: 'Holunderstieg 7',
  zipCode: '10115',
  city: 'Berlin',
  beginDate: '01/01/2026',
  endDate: '31/12/2026',
  terminationDate: null,
  leaseId: '6512f0c2a1b2c3d4e5f60c01',
  properties: [
    {
      propertyId: P1,
      property: { _id: P1, name: 'copy' },
      rent: 700,
      entryDate: '01/01/2026',
      exitDate: '31/12/2026',
      expenses: [{ title: 'Nebenkosten', amount: 100, beginDate: '01/01/2026', endDate: '31/12/2026' }],
    },
  ],
  status: 'enabled',
  contactEmails: ['quirinella@example.org'],
});
const TERMS = [2026010100, 2026020100, 2026030100, 2026040100];

describe.skipIf(databaseUrl === undefined)('editing an MRE Tenant’s lease through the DE backend (§37.13)', () => {
  const schema = testSchemaName('mre_tenant_lease_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let realms: FakeRealm[];
  let server: Server;
  let base: string;
  /** Every captured output of a test: log lines and the answers' bodies. */
  let outputs: string[];
  let seenAudits: unknown[] = [];
  const spies: { mockRestore(): void }[] = [];

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const anna = { name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true };
    realms = [
      { _id: REALM_A, name: 'A', members: [anna], applications: [], tenants: [] },
      { _id: REALM_B, name: 'B', members: [anna], applications: [], tenants: [{ ...tenant(), _id: B1, realmId: REALM_B }] },
    ];
    mre = await startFakeMre(realms);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    const db = createDatabase(pool);
    server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...commandsWith({ mreTenantLeases: mreTenantLeaseCommands(db, client) }),
    }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mre.close();
    await pool.end();
  });

  beforeEach(async () => {
    const realm = realms[0] as FakeRealm;
    realm.tenants = [tenant()];
    realm.rents = { [T1]: [...TERMS] };
    realm.rentTerms = { [`${T1}/2026010100`]: { totalWithoutBalanceAmount: 800, payments: [{ amount: 800, type: 'transfer', reference: NAME }] } };
    mre.tenantPatches.length = 0;
    mre.tenantFaults.length = 0;
    mre.beforeTenantPatch.length = 0;
    outputs = [];
    seenAudits = (await rows('SELECT id FROM audit_record')).map((r) => r['id']);
    await pool.query('TRUNCATE idempotency_key CASCADE');
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void outputs.push(args.map(String).join(' '))));
    }
    spies.push(vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => (outputs.push(String(chunk)), true)));
    spies.push(vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => (outputs.push(String(chunk)), true)));
  });
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
  });

  const headers = (realm = REALM_A) => ({ authorization: `Bearer ${signJwt({ account: { email: 'anna@example.com' } })}`, organizationid: realm });
  /** A request whose answer body joins the captured outputs. */
  const call = async (path: string, init: RequestInit = {}, realm = REALM_A) => {
    const res = await fetch(`${base}/api/v1${path}`, { ...init, headers: { ...headers(realm), ...(init.headers as Record<string, string>) } });
    const text = await res.text();
    outputs.push(text, JSON.stringify([...res.headers]));
    return { status: res.status, etag: res.headers.get('etag') ?? '', body: (text === '' ? undefined : JSON.parse(text)) as Record<string, unknown> };
  };
  const read = (id = T1, realm = REALM_A) => call(`/mre-tenants/${id}/lease`, {}, realm);
  const amend = (body: unknown, ifMatch: string | undefined, key = 'k-1', id = T1) =>
    call(`/mre-tenants/${id}/lease/amend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key, ...(ifMatch === undefined ? {} : { 'if-match': ifMatch }) },
      body: JSON.stringify(body),
    });
  const stored = () => realms[0]?.tenants?.[0] as Record<string, unknown>;
  const rows = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows as Record<string, unknown>[];
  const audits = (columns: string) => rows(`SELECT ${columns} FROM audit_record WHERE NOT (id = ANY($1)) ORDER BY occurred_at, action, id`, [seenAudits]);
  const RAISE = { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '750.00' };

  it('read → raise the rent from April → MRE holds two lines, everything else as it was; the old tag is now 412', async () => {
    const first = await read();
    expect(first.status).toBe(200);
    expect(first.etag).toMatch(/^"ml-[0-9a-f]{32}"$/);
    expect(first.body).toMatchObject({ mreTenantId: T1, beginDate: '2026-01-01', endDate: '2026-12-31', terminationDate: null });
    expect(first.body['editable']).toMatchObject({ amountsFrom: { possible: true }, withdrawTermination: { possible: false } });

    const changed = await amend(RAISE, first.etag);
    expect(changed.status).toBe(200);
    expect(changed.etag).not.toBe(first.etag);
    expect(changed.body['lines']).toHaveLength(2);
    expect(changed.body['affectedTerms']).toEqual({ dueChanged: 0, withDeMatch: 0, withMrePayment: 0 });
    // MRE got the whole Tenant back: name, contacts, address and reference unchanged; no copy; termination as read.
    expect(mre.tenantPatches).toHaveLength(1);
    expect(mre.tenantPatches[0]).toMatchObject({ _id: T1, reference: 'T-0001', name: NAME, street1: 'Holunderstieg 7', terminationDate: null });
    expect(JSON.stringify(mre.tenantPatches[0])).not.toContain('copy');
    expect(stored()).toMatchObject({ name: NAME, reference: 'T-0001', contacts: tenant()['contacts'] });
    expect((stored()['properties'] as { rent: number; exitDate: string }[]).map((p) => [p.rent, p.exitDate])).toEqual([
      [700, '31/03/2026'],
      [750, '31/12/2026'],
    ]);

    const stale = await amend({ change: 'EXTEND', endDate: '2027-12-31' }, first.etag, 'k-2');
    expect(stale.status).toBe(412);
    expect(stale.body['error']).toMatchObject({ code: 'VERSION_CONFLICT', details: { currentETag: changed.etag.replaceAll('"', '') } });
    expect(mre.tenantPatches).toHaveLength(1);
  });

  it('an amount MRE holds beyond the cent: answered half-up to the cent, sent back to MRE exactly as held', async () => {
    const odd = tenant();
    const [line] = odd['properties'] as Record<string, unknown>[];
    (realms[0] as FakeRealm).tenants = [
      {
        ...odd,
        properties: [{ ...line, rent: 700.005, expenses: [{ title: 'Nebenkosten', amount: 33.333, beginDate: '01/01/2026', endDate: '31/12/2026' }] }],
      },
    ];
    const first = await read();
    expect(first.body['lines']).toMatchObject([{ rent: '700.01', expenses: [{ amount: '33.33' }] }]);
    const terminated = await amend({ change: 'TERMINATE', terminationDate: '2026-06-30' }, first.etag);
    expect(terminated.status).toBe(200);
    expect(mre.tenantPatches[0]?.['properties']).toMatchObject([{ rent: 700.005, expenses: [{ amount: 33.333 }] }]);
    expect(terminated.body['lines']).toMatchObject([{ rent: '700.01', expenses: [{ amount: '33.33' }] }]);
  });

  it('records the AuditRecord with the kind, the dates and the count, and the idempotency row; no amount, no name', async () => {
    const { etag } = await read();
    expect((await amend(RAISE, etag)).status).toBe(200);
    const written = await audits('entity_type, entity_id, action, actor_id, previous_version, new_version, metadata');
    expect(written).toEqual([
      {
        entity_type: 'MreTenantLease',
        entity_id: T1,
        action: 'AMENDED_IN_MRE',
        actor_id: 'anna@example.com',
        previous_version: null,
        new_version: null,
        metadata: { mreRealmId: REALM_A, kind: 'AMOUNTS_FROM', effectiveMonth: '2026-04', dates: { effectiveMonth: '2026-04' }, dueChanged: 0 },
      },
    ]);
    expect(JSON.stringify(written)).not.toMatch(/750|700/);
    expect(await rows('SELECT scope, key, resource_id FROM idempotency_key')).toEqual([{ scope: 'mre-tenant-lease.amend', key: 'k-1', resource_id: T1 }]);
  });

  it('the same key again answers the recorded result without an MRE call; another body is 409', async () => {
    const { etag } = await read();
    const first = await amend(RAISE, etag);
    const tenantCalls = () => mre.requests.filter((r) => r.path.startsWith('/api/v2/tenants') || r.path.startsWith('/api/v2/rents')).length;
    const calls = tenantCalls();
    const replay = await amend(RAISE, etag);
    expect(replay.status).toBe(200);
    expect(replay.etag).toBe(first.etag);
    expect(tenantCalls()).toBe(calls);
    expect((await amend({ ...RAISE, rent: '760.00' }, etag)).status).toBe(409);
    expect(mre.tenantPatches).toHaveLength(1);
  });

  it('a no-op answers 200 without a PATCH, whatever If-Match says; a missing If-Match is 428', async () => {
    const noop = await amend({ change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '700' }, '"ml-00000000000000000000000000000000"');
    expect(noop.status).toBe(200);
    expect(mre.tenantPatches).toEqual([]);
    expect((await amend(RAISE, undefined, 'k-2')).status).toBe(428);
    expect((await amend({ change: 'WITHDRAW_TERMINATION' }, '"ml-00000000000000000000000000000000"', 'k-3')).status).toBe(400);
  });

  it('a payment lost in MRE’s window: 200 with the warning and the drift AuditRecord', async () => {
    const { etag } = await read();
    mre.beforeTenantPatch.push(() => {
      (realms[0] as FakeRealm).rentTerms = {};
    });
    const res = await amend(RAISE, etag);
    expect(res.status).toBe(200);
    expect(res.body['details']).toEqual({ warnings: [{ code: 'MRE_LEASE_DRIFT', terms: ['2026010100'] }] });
    expect(await audits('action, metadata')).toEqual([
      expect.objectContaining({ action: 'AMENDED_IN_MRE' }),
      { action: 'MRE_LEASE_AMEND_DRIFT', metadata: { mreRealmId: REALM_A, terms: ['2026010100'] } },
    ]);
  });

  it('MRE’s refusal is 409 with source MRE and never MRE’s text; an unapplied error answer is 503 and records nothing', async () => {
    const { etag } = await read();
    mre.tenantFaults.push('REFUSE_409');
    const refused = await amend({ change: 'TERMINATE', terminationDate: '2026-02-28' }, etag);
    expect(refused.status).toBe(409);
    expect(refused.body['error']).toMatchObject({ details: { reason: 'TERMS_AFTER_END', source: 'MRE', mreStatus: 409 } });
    expect(JSON.stringify(refused.body)).not.toMatch(/Mrs Example|123\.45/);
    mre.tenantFaults.push('FAIL');
    const failed = await amend(RAISE, etag, 'k-2');
    expect(failed.status).toBe(503);
    expect(failed.body['error']).toMatchObject({ code: 'EXTERNAL_SYSTEM_ERROR', details: { reason: 'MRE_WRITE_REFUSED' } });
    expect(await rows('SELECT * FROM idempotency_key')).toEqual([]);
  });

  it('Realm isolation: another Realm’s Tenant is 404 for the read and the command, and nothing changes', async () => {
    expect((await read(B1)).status).toBe(404);
    expect((await amend(RAISE, '"ml-00000000000000000000000000000000"', 'k-1', B1)).status).toBe(404);
    expect(mre.tenantPatches).toEqual([]);
  });

  it('privacy (rule 3): no name, contact or address in any log line, answer, error, AuditRecord or idempotency row', async () => {
    const { etag } = await read();
    await amend(RAISE, etag);
    await amend(RAISE, etag); // the replay
    await amend({ change: 'EXTEND', endDate: '2025-01-01' }, '"ml-00000000000000000000000000000000"', 'k-2'); // 412
    mre.tenantFaults.push('REFUSE_409', 'FAIL');
    const now = (await read()).etag;
    await amend({ change: 'TERMINATE', terminationDate: '2026-02-28' }, now, 'k-3'); // MRE's 409
    await amend({ change: 'EXTEND', endDate: '2027-12-31' }, now, 'k-4'); // 503
    await amend({ change: 'EXTEND', endDate: 'kein Datum' }, now, 'k-5'); // 400
    const stored = JSON.stringify([await audits('*'), await rows('SELECT * FROM idempotency_key')]);
    const everything = [...outputs, stored].join('\n');
    for (const value of PERSONAL) expect(everything).not.toContain(value);
    // The DE backend sets no trace attributes (it has no tracing): nothing to search there beyond the logs above.
  });
});
