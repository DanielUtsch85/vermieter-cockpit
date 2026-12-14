import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './api/index.js';
import { commandsWith } from './api/app.test-support.js';
import { sha256Fingerprinter } from './infrastructure/hashing/index.js';
import { createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './integrations/mre/fake-mre.test-support.js';
import { mrePrincipalVerifier, rentNoticeCommands } from './wiring.js';

/**
 * §37.12 rule 4 end to end (VC-X-100), wired as in main.ts: the HTTP app, the MRE client and PostgreSQL against the fake
 * MRE that mirrors #489's contract test. The DE switch, the claim, the replay, two dialogs of the same notice truly in
 * parallel, a lease that runs out while MRE is slow, and no Tenant data in any answer, row or log line. Synthetic values.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000000a';
const OTHER_REALM = '64b0c0ffee0000000000000b';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const TERM = '2027020100';
/** The MRE timeout of the app under test: the lease is 4 × it (rule 4). The client's own timeout is longer. */
const MRE_TIMEOUT_MS = 250;
const LEASE_MS = 4 * MRE_TIMEOUT_MS;

describe.skipIf(databaseUrl === undefined)('sending a rent notice through the DE backend (§37.12 rule 4)', () => {
  const schema = testSchemaName('rent_notice_send_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let on: Server;
  let off: Server;
  let baseOn: string;
  let baseOff: string;
  let logs: string[];
  let seenAudits: unknown[] = [];
  const spies: { mockRestore(): void }[] = [];

  const listen = async (enabled: boolean, client: HttpMreClient, db: ReturnType<typeof createDatabase>) => {
    const server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...commandsWith({
        rentNotices: rentNoticeCommands(client, db, { DE_ALLOW_SENDING_EMAILS: enabled, MRE_TIMEOUT_MS }, sha256Fingerprinter),
      }),
    }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const anna = { name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true };
    const realms: FakeRealm[] = [
      { _id: REALM, name: 'A', members: [anna], applications: [], rents: { [TENANT]: [Number(TERM)] } },
      { _id: OTHER_REALM, name: 'B', members: [anna], applications: [], rents: {} },
    ];
    mre = await startFakeMre(realms);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 5000 });
    const db = createDatabase(pool);
    ({ server: on, base: baseOn } = await listen(true, client, db));
    ({ server: off, base: baseOff } = await listen(false, client, db));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => on.close(() => resolve()));
    await new Promise<void>((resolve) => off.close(() => resolve()));
    await mre.close();
    await pool.end();
  });

  beforeEach(async () => {
    mre.emailSending.on = true;
    mre.emails.length = 0;
    mre.emailFaults.length = 0;
    mre.beforeEmailAnswer.length = 0;
    logs = [];
    // AuditRecords cannot be removed (VC-X-24): each test reads only the ones it wrote.
    seenAudits = (await rows('SELECT id FROM audit_record')).map((r) => r['id']);
    await pool.query('TRUNCATE idempotency_key');
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' '))));
    }
  });
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
    // No Tenant's name or address in any log line.
    expect(logs.join('\n')).not.toContain('not read by DE');
    expect(logs.join('\n')).not.toContain('tenant@example.com');
  });

  const token = signJwt({ account: { email: 'anna@example.com' } }, undefined, 300);
  const headers = { authorization: `Bearer ${signJwt({ account: { email: 'anna@example.com' } }, undefined, 300)}`, organizationid: REALM };
  const body = { mreTenantId: TENANT, term: TERM, document: 'rentcall' };
  const send = (key: string | null = 'k-1', payload: unknown = body, base = baseOn) =>
    fetch(`${base}/api/v1/mre-rent-notices/send`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json', ...(key === null ? {} : { 'idempotency-key': key }) },
      body: JSON.stringify(payload),
    });
  const rows = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows as Record<string, unknown>[];
  const audits = () =>
    rows(`SELECT entity_type, entity_id, action, metadata FROM audit_record WHERE NOT (id = ANY($1)) ORDER BY occurred_at, id`, [seenAudits]);
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('switch off: GET /sending answers false; the send is 409 SENDING_DISABLED with no claim and no MRE call', async () => {
    const sending = await fetch(`${baseOff}/api/v1/mre-rent-notices/sending`, { headers });
    expect(sending.status).toBe(200);
    expect(await sending.json()).toEqual({ enabled: false });
    const refused = await send('k-1', body, baseOff);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('SENDING_DISABLED');
    expect(mre.emails).toEqual([]);
    expect(await rows('SELECT * FROM idempotency_key')).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('switch on: SENT, recorded and audited; the same key replays without sending again', async () => {
    expect(await (await fetch(`${baseOn}/api/v1/mre-rent-notices/sending`, { headers })).json()).toEqual({ enabled: true });
    const first = await send();
    expect(first.status).toBe(200);
    const answer = (await first.json()) as Record<string, unknown>;
    expect(answer).toEqual({ mreTenantId: TENANT, term: TERM, document: 'rentcall', sentAt: expect.any(String), outcome: 'SENT' });
    const again = await send();
    expect(again.status).toBe(200);
    expect(again.headers.get('idempotent-replayed')).toBe('true');
    expect(await again.json()).toEqual(answer);
    expect(mre.emails).toHaveLength(1);
    expect(await audits()).toEqual([
      {
        entity_type: 'MreRentNotice',
        entity_id: TENANT,
        action: 'SEND',
        metadata: { mreRealmId: REALM, mreTenantId: TENANT, term: TERM, document: 'rentcall', outcome: 'SENT' },
      },
    ]);
    // No name and no address of the Tenant in a row.
    const stored = JSON.stringify(await rows('SELECT * FROM idempotency_key'));
    expect(stored).not.toContain('not read by DE');
    expect(stored).not.toContain('tenant@example.com');
  });

  it('MRE’s own switch off: NOT_SENT', async () => {
    mre.emailSending.on = false;
    expect(await (await send()).json()).toMatchObject({ outcome: 'NOT_SENT' });
  });

  it('MRE’s failure: 502 MRE_SEND_FAILED, replayed under the key without sending again', async () => {
    mre.emailFaults.push('ERROR_ENTRY');
    const failed = await send();
    expect(failed.status).toBe(502);
    const error = (await failed.json()) as { error: { code: string } };
    expect(error.error.code).toBe('MRE_SEND_FAILED');
    expect(JSON.stringify(error)).not.toContain('not read by DE');
    expect((await send()).status).toBe(502);
    expect(mre.emails).toHaveLength(1);
  });

  it('an unknown term: 404 and nothing sent; the key is free again', async () => {
    const missing = await send('k-1', { ...body, term: '2027030100' });
    expect(missing.status).toBe(404);
    expect(mre.emails).toEqual([]);
    expect(await rows('SELECT * FROM idempotency_key')).toEqual([]);
  });

  it('MRE’s 500: 502 with no Tenant data, a replay sends nothing', async () => {
    mre.emailFaults.push('FAIL');
    const failed = await send();
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain('Internal Server Error');
    expect((await send()).status).toBe(502);
    expect(mre.emails).toHaveLength(1);
  });

  it('MRE’s 500 after one contact was sent and recorded: UNKNOWN, not 502; a replay sends nothing', async () => {
    mre.emailFaults.push('FAIL_RECORDED');
    const unclear = await send();
    expect(unclear.status).toBe(200);
    expect(await unclear.json()).toMatchObject({ outcome: 'UNKNOWN' });
    const replay = await send();
    expect(replay.status).toBe(200);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect(await replay.json()).toMatchObject({ outcome: 'UNKNOWN' });
    expect(mre.emails).toHaveLength(1);
  });

  it('the Tenant of another Realm: 404 and nothing sent', async () => {
    const other = await fetch(`${baseOn}/api/v1/mre-rent-notices/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, organizationid: OTHER_REALM, 'content-type': 'application/json', 'idempotency-key': 'k-1' },
      body: JSON.stringify(body),
    });
    expect(other.status).toBe(404);
    expect(mre.emails).toEqual([]);
  });

  it('the body is strict and the key required', async () => {
    expect((await send(null)).status).toBe(400);
    expect((await send('k-1', { ...body, document: 'otp' })).status).toBe(400);
    expect((await send('k-1', { ...body, term: '202702' })).status).toBe(400);
    expect((await send('k-1', { ...body, email: 'x@example.org' })).status).toBe(400);
    expect(mre.emails).toEqual([]);
  });

  it('the same notice under two keys truly in parallel: one MRE call and one 409 SEND_IN_PROGRESS', async () => {
    let release = () => {};
    mre.beforeEmailAnswer.push(() => new Promise<void>((resolve) => (release = resolve)));
    const first = send('k-1');
    while (mre.emails.length === 0) await sleep(5);
    const second = await send('k-2');
    expect(second.status).toBe(409);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe('SEND_IN_PROGRESS');
    release();
    expect((await first).status).toBe(200);
    expect(mre.emails).toHaveLength(1);
  });

  it('two requests started at the same moment under two keys: one MRE call', async () => {
    // MRE takes a moment, as a real sending does: the others arrive while the first is inside it.
    mre.beforeEmailAnswer.push(async () => void (await sleep(200)));
    const answers = await Promise.all([send('k-1'), send('k-2'), send('k-3')]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409]);
    expect(mre.emails).toHaveLength(1);
  });

  it('a retry while the first is inside MRE for 3 × the timeout is still 409: the lease covers the three MRE calls', async () => {
    let release = () => {};
    mre.beforeEmailAnswer.push(() => new Promise<void>((resolve) => (release = resolve)));
    const first = send('k-1');
    while (mre.emails.length === 0) await sleep(5);
    await sleep(3 * MRE_TIMEOUT_MS);
    expect((await send('k-1')).status).toBe(409);
    release();
    expect(await (await first).json()).toMatchObject({ outcome: 'SENT' });
    expect(mre.emails).toHaveLength(1);
  });

  it('a lease that runs out while MRE is slow: the retry answers UNKNOWN, the first its real result with lateResult', async () => {
    let release = () => {};
    mre.beforeEmailAnswer.push(() => new Promise<void>((resolve) => (release = resolve)));
    const first = send('k-1');
    while (mre.emails.length === 0) await sleep(5);
    await sleep(LEASE_MS + 100);
    const retry = await send('k-1');
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ outcome: 'UNKNOWN' });
    release();
    const late = await first;
    expect(late.status).toBe(200);
    expect(await late.json()).toMatchObject({ outcome: 'SENT' });
    expect(mre.emails).toHaveLength(1);
    // A later replay answers what the retry answered.
    expect(await (await send('k-1')).json()).toMatchObject({ outcome: 'UNKNOWN' });
    expect((await audits()).map((a) => a['metadata'])).toEqual([
      expect.objectContaining({ outcome: 'UNKNOWN' }),
      expect.objectContaining({ outcome: 'SENT', lateResult: true }),
    ]);
  });
});
