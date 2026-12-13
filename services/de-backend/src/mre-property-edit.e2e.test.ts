import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './api/index.js';
import { commandsWith } from './api/app.test-support.js';
import { linkPropertyReference } from './application/index.js';
import { PostgresPropertyReferenceRepository, createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './integrations/mre/fake-mre.test-support.js';
import { mrePropertyCommands } from './mre-property-edit.test-support.js';
import { mrePrincipalVerifier, mrePropertyLookup } from './wiring.js';

/**
 * §37.11 end to end (VC-X-98), wired as in main.ts: the HTTP app, the MRE client and PostgreSQL against the fake MRE that
 * mirrors the contract test of #479. Synthetic values only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM_A = '64b0c0ffee0000000000000a';
const REALM_B = '64b0c0ffee0000000000000b';
const A1 = '6512f0c2a1b2c3d4e5f60b01';
const A2 = '6512f0c2a1b2c3d4e5f60b02';
const B1 = '6512f0c2a1b2c3d4e5f60b11';
const ADDRESS = { street1: 'Musterweg 1', street2: '', zipCode: '10115', city: 'Berlin', state: '', country: 'DE' };
/** A Tenant's name in MRE's answers; it must reach no answer, no row and no log line of DE. */
const TENANT_NAME = 'Tina Mieterin';
const seedA = (): Record<string, unknown>[] => [
  {
    _id: A1,
    type: 'apartment',
    name: 'Wohnung A',
    description: 'Synthetisch',
    surface: 70.25,
    price: 650,
    phone: '030 0000000',
    digicode: '0000',
    address: { ...ADDRESS },
    occupantLabel: TENANT_NAME,
    occupancyHistory: [{ name: TENANT_NAME }],
  },
  { _id: A2, type: '', name: 'Keller', price: 40 },
];

describe.skipIf(databaseUrl === undefined)('editing an MRE property through the DE backend (§37.11)', () => {
  const schema = testSchemaName('mre_property_edit_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let realms: FakeRealm[];
  let server: Server;
  let base: string;
  let logs: string[];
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
      { _id: REALM_A, name: 'A', members: [anna], applications: [], properties: seedA() },
      { _id: REALM_B, name: 'B', members: [anna], applications: [], properties: [{ _id: B1, type: 'store', name: 'Laden B' }] },
    ];
    mre = await startFakeMre(realms);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    const db = createDatabase(pool);
    const references = { repository: new PostgresPropertyReferenceRepository(db), lookupMreProperty: mrePropertyLookup(client) };
    server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...commandsWith({ propertyReferences: { link: linkPropertyReference(references) }, mreProperties: mrePropertyCommands(db, client) }),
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
    (realms[0] as FakeRealm).properties = seedA();
    mre.propertyPatches.length = 0;
    logs = [];
    // AuditRecords cannot be removed (VC-X-24): each test reads only the ones it wrote.
    seenAudits = (await rows('SELECT id FROM audit_record')).map((r) => r['id']);
    await pool.query('TRUNCATE idempotency_key, property_reference CASCADE');
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' '))));
    }
  });
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
    // No Tenant's name in any log line (tests "End to end").
    expect(logs.join('\n')).not.toContain(TENANT_NAME);
  });

  const headers = (realm = REALM_A) => ({ authorization: `Bearer ${signJwt({ account: { email: 'anna@example.com' } })}`, organizationid: realm });
  const read = (id = A1, realm = REALM_A) => fetch(`${base}/api/v1/mre-properties/${id}`, { headers: headers(realm) });
  const amend = (body: unknown, ifMatch: string | undefined, key = 'k-1', id = A1, realm = REALM_A) =>
    fetch(`${base}/api/v1/mre-properties/${id}/amend`, {
      method: 'POST',
      headers: { ...headers(realm), 'content-type': 'application/json', 'idempotency-key': key, ...(ifMatch === undefined ? {} : { 'if-match': ifMatch }) },
      body: JSON.stringify(body),
    });
  const stored = (id = A1) => realms[0]?.properties?.find((p) => p['_id'] === id);
  const rows = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows as Record<string, unknown>[];
  /** The AuditRecords this test wrote, oldest first. */
  const audits = (columns: string) => rows(`SELECT ${columns} FROM audit_record WHERE NOT (id = ANY($1)) ORDER BY occurred_at, id`, [seenAudits]);

  it('read → amend the type to house → the read shows house with a new ETag; the old ETag is now 412', async () => {
    const first = await read();
    expect(first.status).toBe(200);
    const before = first.headers.get('etag') ?? '';
    expect(before).toMatch(/^"mp-[0-9a-f]{32}"$/);
    expect(await first.json()).toEqual({
      mrePropertyId: A1,
      type: 'apartment',
      name: 'Wohnung A',
      description: 'Synthetisch',
      surface: '70.25',
      price: '650',
      address: ADDRESS,
    });

    const changed = await amend({ type: 'house' }, before);
    expect(changed.status).toBe(200);
    const after = changed.headers.get('etag');
    expect(after).not.toBe(before);
    expect(((await changed.json()) as { type: string }).type).toBe('house');
    // MRE got _id and the one field; phone, digicode and the price stayed as they were.
    expect(mre.propertyPatches).toEqual([{ _id: A1, type: 'house' }]);
    expect(stored()).toMatchObject({ type: 'house', phone: '030 0000000', digicode: '0000', price: 650 });

    const again = await read();
    expect(again.headers.get('etag')).toBe(after);
    expect(((await again.json()) as { type: string }).type).toBe('house');

    const stale = await amend({ name: 'Anders' }, before, 'k-2');
    expect(stale.status).toBe(412);
    const error = ((await stale.json()) as { error: { code: string; details: { currentETag: string; current: { type: string } } } }).error;
    expect(error.code).toBe('VERSION_CONFLICT');
    expect(`"${error.details.currentETag}"`).toBe(after);
    expect(error.details.current.type).toBe('house');
    expect(mre.propertyPatches).toHaveLength(1);
  });

  it('records the AuditRecord with field names and the type only, and the idempotency row; no free text, no Tenant', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    expect((await amend({ type: 'house', name: 'Haus A', address: { ...ADDRESS, city: 'Potsdam' } }, tag)).status).toBe(200);
    const written = await audits('entity_type, entity_id, action, actor_id, previous_version, new_version, metadata');
    expect(written).toEqual([
      {
        entity_type: 'MreProperty',
        entity_id: A1,
        action: 'AMENDED_IN_MRE',
        actor_id: 'anna@example.com',
        previous_version: null,
        new_version: null,
        metadata: { mreRealmId: REALM_A, fields: ['type', 'name', 'address'], typeBefore: 'apartment', typeAfter: 'house' },
      },
    ]);
    const keys = await rows(`SELECT scope, key, resource_id, result FROM idempotency_key`);
    expect(keys).toMatchObject([{ scope: 'mre-property.amend', key: 'k-1', resource_id: A1 }]);
    const everything = JSON.stringify([written, keys]);
    expect(everything).not.toContain(TENANT_NAME);
    expect(everything).not.toContain('030 0000000');
    // Free text stays in MRE: the AuditRecord holds no name or address value (question 8).
    expect(JSON.stringify(written)).not.toMatch(/Haus A|Potsdam|Wohnung A/);
  });

  it('the same key again answers the recorded result without an MRE call; another body is 409', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    const first = await amend({ name: 'Haus A' }, tag);
    // The Realm check asks MRE for every request (`GET /realms`); the replay itself makes no property call.
    const propertyCalls = () => mre.requests.filter((r) => r.path.startsWith('/api/v2/properties')).length;
    const calls = propertyCalls();
    const replay = await amend({ name: 'Haus A' }, tag);
    expect(replay.status).toBe(200);
    expect(replay.headers.get('etag')).toBe(first.headers.get('etag'));
    expect(propertyCalls()).toBe(calls);
    const conflict = await amend({ name: 'Haus B' }, tag);
    expect(conflict.status).toBe(409);
    expect(mre.propertyPatches).toHaveLength(1);
  });

  it('a no-op answers 200 without a PATCH, whatever If-Match says', async () => {
    const res = await amend({ type: 'apartment', surface: '70.25' }, '"mp-00000000000000000000000000000000"');
    expect(res.status).toBe(200);
    expect(mre.propertyPatches).toEqual([]);
    expect(await audits('id')).toEqual([]);
  });

  it('a lost answer: MRE saved, the second read confirms it, success with one PATCH', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    mre.propertyFaults.push('DROP_ANSWER');
    const res = await amend({ name: 'Neu' }, tag);
    expect(res.status).toBe(200);
    expect(mre.propertyPatches).toHaveLength(1);
  });

  it('an error answer with nothing saved: 503 MRE_WRITE_REFUSED, nothing recorded, and the same key may run again', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    mre.propertyFaults.push('FAIL');
    const failed = await amend({ name: 'Neu' }, tag);
    expect(failed.status).toBe(503);
    expect(((await failed.json()) as { error: { details: unknown } }).error.details).toEqual({ reason: 'MRE_WRITE_REFUSED' });
    expect(await rows('SELECT * FROM idempotency_key')).toEqual([]);
    expect(stored()?.['name']).toBe('Wohnung A');
    const retry = await amend({ name: 'Neu' }, tag);
    expect(retry.status).toBe(200);
    expect(stored()?.['name']).toBe('Neu');
  });

  it('a change in MRE’s form between DE’s read and its PATCH of the same field is overwritten (the accepted residual risk)', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    mre.beforePropertyPatch.push(() => {
      const p = stored();
      if (p !== undefined) p['name'] = 'Im Formular';
    });
    expect((await amend({ name: 'Aus DE' }, tag)).status).toBe(200);
    expect(stored()?.['name']).toBe('Aus DE');
  });

  it('updates the linked PropertyReference’s cache with its version and AuditRecord (question 6)', async () => {
    const link = await fetch(`${base}/api/v1/property-references/link`, {
      method: 'POST',
      headers: { ...headers(), 'content-type': 'application/json' },
      body: JSON.stringify({ mreRealmId: REALM_A, mrePropertyId: A1 }),
    });
    expect(link.status).toBe(201);
    const tag = (await read()).headers.get('etag') ?? '';
    expect((await amend({ name: 'Haus A', surface: '120', address: { ...ADDRESS, city: 'Potsdam' } }, tag)).status).toBe(200);
    const [reference] = await rows(`SELECT display_name, cached_address, cached_surface, version FROM property_reference`);
    expect(reference).toEqual({
      display_name: 'Haus A',
      cached_address: { street1: 'Musterweg 1', zipCode: '10115', city: 'Potsdam', country: 'DE' },
      cached_surface: '120',
      version: 2,
    });
    const actions = await audits('entity_type, action, previous_version, new_version');
    expect(actions).toEqual(
      expect.arrayContaining([
        { entity_type: 'PropertyReference', action: 'LINKED', previous_version: null, new_version: 1 },
        { entity_type: 'PropertyReference', action: 'REFRESHED', previous_version: 1, new_version: 2 },
        { entity_type: 'MreProperty', action: 'AMENDED_IN_MRE', previous_version: null, new_version: null },
      ]),
    );
  });

  it('Realm isolation: another Realm’s property is 404 in this Realm, both for the read and the command, and nothing changes', async () => {
    expect((await read(B1)).status).toBe(404);
    expect((await amend({ name: 'X' }, '"mp-00000000000000000000000000000000"', 'k-1', B1)).status).toBe(404);
    expect(realms[1]?.properties?.[0]?.['name']).toBe('Laden B');
    expect(mre.propertyPatches).toEqual([]);
  });

  it('a property without a type can be set to house; MRE’s own list then answers house', async () => {
    const tag = (await read(A2)).headers.get('etag') ?? '';
    expect((await amend({ type: 'house' }, tag, 'k-1', A2)).status).toBe(200);
    const list = (await (await fetch(`${mre.apiBaseUrl}/properties`, { headers: headers() })).json()) as { _id: string; type: string }[];
    expect(list.find((p) => p._id === A2)?.type).toBe('house');
  });

  it('two concurrent requests with one key answer one result', async () => {
    const tag = (await read()).headers.get('etag') ?? '';
    const [a, b] = await Promise.all([amend({ name: 'Gleich' }, tag), amend({ name: 'Gleich' }, tag)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.headers.get('etag')).toBe(b.headers.get('etag'));
    expect(await rows('SELECT key FROM idempotency_key')).toHaveLength(1);
    expect(stored()?.['name']).toBe('Gleich');
  });
});
