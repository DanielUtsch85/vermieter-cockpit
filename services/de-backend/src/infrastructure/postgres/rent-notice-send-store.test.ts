import type { Kysely } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RENT_NOTICE_SEND_SCOPE, type RentNoticeSendRequest, type RentNoticeSendResult } from '../../domains/rent-reconciliation/index.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { PostgresRentNoticeSendStore } from './rent-notice-send-store.js';
import type { Database } from './schema.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * §37.12 rule 4's claim against PostgreSQL (VC-X-100): the key's row is the claim; the advisory lock on (Realm, scope,
 * fingerprint) makes two keys of the same notice, truly in parallel, one claim and one 409; an expired claim answers
 * UNKNOWN once; a late first request is recorded as such; the AuditRecord holds ids, term, template and outcome only.
 * Synthetic data only, in an isolated, migrated schema.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000000a';
const OTHER_REALM = '64b0c0ffee0000000000000b';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const request: RentNoticeSendRequest = { mreTenantId: TENANT, term: '2027020100', document: 'rentcall' };
const answer = (outcome: 'SENT' | 'UNKNOWN'): RentNoticeSendResult => ({
  kind: 'ANSWER',
  answer: { ...request, sentAt: '2027-02-03T10:00:00.000Z', outcome },
});
const LEASE = 20_000;

describe.skipIf(databaseUrl === undefined)('PostgresRentNoticeSendStore (§37.12 rule 4)', () => {
  const schema = testSchemaName('rent_notice_send_test');
  let pool: pg.Pool;
  let db: Kysely<Database>;
  let store: PostgresRentNoticeSendStore;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 24 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    db = createDatabase(pool);
    store = new PostgresRentNoticeSendStore(db);
  });
  afterAll(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM idempotency_key WHERE scope = $1`, [RENT_NOTICE_SEND_SCOPE]);
    // AuditRecords cannot be deleted (VC-X-24): each test reads only those written after it started.
    seen = (await pool.query(`SELECT count(*)::int AS n FROM audit_record WHERE entity_type = 'MreRentNotice'`)).rows[0].n;
  });
  let seen = 0;

  const claim = (key: string, options: { fingerprint?: string; realm?: string; leaseMs?: number } = {}) =>
    store.claim({
      mreRealmId: options.realm ?? REALM,
      key,
      fingerprint: options.fingerprint ?? 'fp-1',
      request,
      leaseMs: options.leaseMs ?? LEASE,
      unknown: answer('UNKNOWN'),
      actor,
    });
  const record = (key: string, result: RentNoticeSendResult = answer('SENT')) => store.record({ mreRealmId: REALM, key, request, result, actor });
  const age = (key: string, ms: number) =>
    pool.query(`UPDATE idempotency_key SET created_at = now() - make_interval(secs => $2::double precision) WHERE key = $1`, [key, ms / 1000]);
  const audits = async () =>
    (
      await pool.query(`SELECT entity_id, action, actor_id, metadata FROM audit_record WHERE entity_type = 'MreRentNotice' ORDER BY occurred_at, id`)
    ).rows.slice(seen);

  it('claims a new key, then answers IN_PROGRESS, then REPLAY once recorded', async () => {
    await expect(claim('k1')).resolves.toEqual({ kind: 'CLAIMED' });
    await expect(claim('k1')).resolves.toEqual({ kind: 'IN_PROGRESS' });
    await expect(record('k1')).resolves.toBe('RECORDED');
    await expect(claim('k1')).resolves.toEqual({ kind: 'REPLAY', result: answer('SENT') });
    await expect(claim('k1', { fingerprint: 'fp-2' })).resolves.toEqual({ kind: 'CONFLICT' });
  });

  it('a live claim of another key with the same notice is IN_PROGRESS; another notice or Realm is not', async () => {
    await claim('k1');
    await expect(claim('k2')).resolves.toEqual({ kind: 'IN_PROGRESS' });
    await expect(claim('k3', { fingerprint: 'fp-2' })).resolves.toEqual({ kind: 'CLAIMED' });
    await expect(claim('k4', { realm: OTHER_REALM })).resolves.toEqual({ kind: 'CLAIMED' });
    // Once the first has its result, the same notice may be sent again under a new key (a second reminder).
    await record('k1');
    await expect(claim('k2')).resolves.toEqual({ kind: 'CLAIMED' });
  });

  /** Opens `n` connections at once, so the claims below start together instead of one per new connection. */
  const warm = async (n: number) => {
    const clients = await Promise.all(Array.from({ length: n }, () => pool.connect()));
    for (const client of clients) client.release();
  };

  it('two keys of the same notice truly in parallel: one claim, the others IN_PROGRESS (20 rounds)', async () => {
    await warm(12);
    for (let round = 0; round < 20; round++) {
      await pool.query(`DELETE FROM idempotency_key WHERE scope = $1`, [RENT_NOTICE_SEND_SCOPE]);
      const results = await Promise.all(Array.from({ length: 12 }, (_, i) => claim(`p${i}`, { fingerprint: `fp-round-${round}` })));
      expect(results.filter((r) => r.kind === 'CLAIMED')).toHaveLength(1);
      expect(results.filter((r) => r.kind === 'IN_PROGRESS')).toHaveLength(11);
      expect((await pool.query(`SELECT count(*)::int AS n FROM idempotency_key WHERE scope = $1`, [RENT_NOTICE_SEND_SCOPE])).rows[0].n).toBe(1);
    }
  });

  it('two keys of the same notice, two connections started together: one claim (50 rounds)', async () => {
    await warm(2);
    for (let round = 0; round < 50; round++) {
      await pool.query(`DELETE FROM idempotency_key WHERE scope = $1`, [RENT_NOTICE_SEND_SCOPE]);
      const results = await Promise.all([claim('a', { fingerprint: `fp-two-${round}` }), claim('b', { fingerprint: `fp-two-${round}` })]);
      expect(results.map((r) => r.kind).sort()).toEqual(['CLAIMED', 'IN_PROGRESS']);
    }
  });

  it('the same key truly in parallel: one claim', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => claim('same')));
    expect(results.filter((r) => r.kind === 'CLAIMED')).toHaveLength(1);
    expect(results.filter((r) => r.kind === 'IN_PROGRESS')).toHaveLength(7);
  });

  it('an expired claim: UNKNOWN recorded once with its AuditRecord, then replayed; a late first request is LATE', async () => {
    await claim('k1');
    await age('k1', LEASE + 1000);
    // Another key of the same notice does not wait for an expired claim.
    await expect(claim('k2')).resolves.toEqual({ kind: 'CLAIMED' });
    await expect(claim('k1')).resolves.toEqual({ kind: 'EXPIRED', result: answer('UNKNOWN') });
    await expect(claim('k1')).resolves.toEqual({ kind: 'REPLAY', result: answer('UNKNOWN') });
    await expect(record('k1')).resolves.toBe('LATE');
    // The row keeps UNKNOWN: a later replay answers what the retry answered.
    await expect(claim('k1')).resolves.toEqual({ kind: 'REPLAY', result: answer('UNKNOWN') });
    const rows = await audits();
    expect(rows.map((r) => r.metadata.outcome)).toEqual(['UNKNOWN', 'SENT']);
    expect(rows[1].metadata.lateResult).toBe(true);
    expect(rows[0].metadata).not.toHaveProperty('lateResult');
  });

  it('release frees a claim without a result only', async () => {
    await claim('k1');
    await store.release({ mreRealmId: REALM, key: 'k1' });
    await expect(claim('k2')).resolves.toEqual({ kind: 'CLAIMED' });
    await record('k2');
    await store.release({ mreRealmId: REALM, key: 'k2' });
    await expect(claim('k2')).resolves.toEqual({ kind: 'REPLAY', result: answer('SENT') });
  });

  it('records MRE_SEND_FAILED and replays it', async () => {
    await claim('k1');
    await record('k1', { kind: 'MRE_SEND_FAILED' });
    await expect(claim('k1')).resolves.toEqual({ kind: 'REPLAY', result: { kind: 'MRE_SEND_FAILED' } });
    expect((await audits())[0].metadata.outcome).toBe('MRE_SEND_FAILED');
  });

  it('the AuditRecord holds the MRE ids, term, template and outcome only', async () => {
    await claim('k1');
    await record('k1');
    const [row] = await audits();
    expect(row).toEqual({
      entity_id: TENANT,
      action: 'SEND',
      actor_id: 'anna@example.com',
      metadata: { mreRealmId: REALM, mreTenantId: TENANT, term: '2027020100', document: 'rentcall', outcome: 'SENT' },
    });
  });

  it('a key older than the retention is a new request', async () => {
    await claim('k1');
    await record('k1');
    await age('k1', 8 * 24 * 60 * 60 * 1000);
    await expect(claim('k1')).resolves.toEqual({ kind: 'CLAIMED' });
  });
});
