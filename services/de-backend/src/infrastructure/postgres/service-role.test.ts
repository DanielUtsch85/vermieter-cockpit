import { createHmac } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NOW_2037, databaseUrl, useAuditDatabase } from './audit-retention.test-support.js';
import { createDatabase } from './database.js';
import { pseudonymiseDueAuditRecords } from './audit-retention.js';
import { migrateToLatest } from './migrate.js';
import {
  applyServiceGrants,
  checkServiceRole,
  ensureServiceRole,
  scramKeys,
  scramSha256Verifier,
  setUpServiceRole,
  validateServiceRoleName,
} from './service-role.js';
import { checkDatabaseRole, checkMigrationState, exitUnlessFitToStart, newestMigration } from './start-checks.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * api-design.md §58Z (VC-X-63): the service role `de-migrate` sets up, its rights against the migrated schema, the
 * self-check, and the backend's start checks. The role is a cluster object: named per test run, dropped after the file.
 * Synthetic data only.
 */

describe('the SCRAM-SHA-256 verifier (§58Z rule 2.2)', () => {
  it('matches the test vector of RFC 7677 §3 (password "pencil"): the keys give its ClientProof and ServerSignature', () => {
    const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');
    const { clientKey, storedKey, serverKey } = scramKeys('pencil', salt, 4096);
    const authMessage =
      'n=user,r=rOprNGfwEbeRWgbNEkqO,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0';
    const signature = createHmac('sha256', storedKey).update(authMessage).digest();
    const proof = Buffer.from(clientKey.map((byte, i) => byte ^ (signature[i] as number)));
    expect(proof.toString('base64')).toBe('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=');
    expect(createHmac('sha256', serverKey).update(authMessage).digest('base64')).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=');
  });

  it("has PostgreSQL's format with the salt given, and a fresh 16-byte salt by default", () => {
    const salt = Buffer.alloc(16, 7);
    const k = scramKeys('x', salt, 4096);
    expect(scramSha256Verifier('x', salt)).toBe(
      `SCRAM-SHA-256$4096:${salt.toString('base64')}$${k.storedKey.toString('base64')}:${k.serverKey.toString('base64')}`,
    );
    const [a, b] = [scramSha256Verifier('x'), scramSha256Verifier('x')];
    expect(a).not.toBe(b);
    expect(Buffer.from(a.split(':')[1]?.split('$')[0] ?? '', 'base64')).toHaveLength(16);
  });

  it('refuses a role name equal to the owner, and a name that is not a plain lower-case identifier (test 7)', () => {
    expect(() => validateServiceRoleName('de', 'de')).toThrow('DE_DB_APP_USER must differ from DE_DB_USER');
    for (const bad of ['', 'De_app', 'de-app', '1app', 'x'.repeat(64), 'de_app;drop']) expect(() => validateServiceRoleName(bad, 'de')).toThrow();
    expect(() => validateServiceRoleName('de_app', 'de')).not.toThrow();
  });
});

describe.skipIf(databaseUrl === undefined)('the service role against the migrated schema (§58Z rules 1 to 5)', () => {
  const { ctx, person, amend, backdate } = useAuditDatabase('service_role_test');
  const schema = testSchemaName('service_role_test');
  const role = `de_app_${schema.split('_').at(-1) ?? ''}`;
  const database = new URL(databaseUrl ?? 'postgres://x/x').pathname.slice(1);
  const target = { role, database, schema };
  const password = 'c0ffee5ecret' + 'a1b2c3d4e5f60718'.repeat(3);
  const pools: pg.Pool[] = [];

  const asRole = (pw = password, search = schema): pg.Pool => {
    const url = new URL(databaseUrl ?? '');
    url.username = role;
    url.password = pw;
    const pool = new pg.Pool({ connectionString: url.toString(), options: `-c search_path=${search}`, max: 2 });
    pools.push(pool);
    return pool;
  };
  /** The step on its own connection, every statement and parameter recorded (test 8). */
  const sent: string[] = [];
  // `inside` runs on the step's connection right after its `BEGIN`: what it creates goes with the step's ROLLBACK and never
  // outlives the test (test 6), even when the test is aborted while the step waits for the lock.
  const step = async (pw = password, inside?: string) => {
    // A connection of its own, outside the pool: its `query` is wrapped, which the pool's callback calls would not survive.
    const client = new pg.Client({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await client.connect();
    const original = client.query.bind(client) as (text: string, values?: unknown[]) => Promise<pg.QueryResult>;
    (client as unknown as { query: unknown }).query = (text: string, values?: unknown[]) => {
      sent.push(text, ...(values ?? []).map(String));
      if (text === 'BEGIN' && inside !== undefined) return original(text).then(async (r) => (await original(inside), r));
      return original(text, values);
    };
    try {
      return await setUpServiceRole(client, target, pw);
    } finally {
      await client.end();
    }
  };
  /** The SQLSTATE of a statement as the role, or `accepted`; always rolled back. */
  const attempt = async (pool: pg.Pool, statement: string): Promise<string> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(statement);
      return 'accepted';
    } catch (error) {
      return (error as { code?: string }).code ?? String(error);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  };
  /** As the owner, in a rolled-back transaction: `setup`, then the self-check's findings. */
  const findingsAfter = async (setup: readonly string[]): Promise<string[]> => {
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of setup) await client.query(s);
      return await checkServiceRole((text, values) => client.query(text, values as unknown[] | undefined), target);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };

  /** coding-guidelines §12: the step takes MIGRATION_ADVISORY_LOCK and waits behind the other workers' migrations. */
  const UNDER_LOCK = { timeout: 30_000 };

  beforeAll(async () => {
    // PostgreSQL's default, which an earlier run against this database revoked: the step must revoke it itself.
    await ctx.pool.query(`GRANT TEMPORARY ON DATABASE "${database}" TO PUBLIC`);
    await step();
  });
  afterAll(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => undefined)));
    await ctx.pool.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await ctx.pool.query(`DROP ROLE IF EXISTS ${role}`);
  });

  it('test 1: the role has rule 1 attributes, logs in, and a second run changes nothing and passes', UNDER_LOCK, async () => {
    const r = (
      await ctx.pool.query(
        'SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit FROM pg_roles WHERE rolname = $1',
        [role],
      )
    ).rows[0];
    expect(r).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolreplication: false,
      rolbypassrls: false,
      rolinherit: false,
    });
    const again = await step();
    expect(again.role).toBe('updated');
    expect(again.sequences).toBe(0);
    expect(again.tables).toBeGreaterThan(50);
    expect((await asRole().query('SELECT current_user AS u')).rows[0].u).toBe(role);
  });

  it('test 1: another password replaces the old one; only the new one logs in', UNDER_LOCK, async () => {
    const other = 'feedface' + '0123456789abcdef'.repeat(3);
    await step(other);
    expect((await asRole(other).query('SELECT 1 AS one')).rows[0].one).toBe(1);
    await expect(asRole().query('SELECT 1')).rejects.toThrow(/password authentication failed/);
    await step();
  });

  it('test 2: rights granted by hand beyond rule 3 are gone after the next run', UNDER_LOCK, async () => {
    await ctx.pool.query(`GRANT TRUNCATE ON transaction_split TO ${role}`);
    await ctx.pool.query(`GRANT UPDATE, DELETE ON audit_record TO ${role}`);
    await ctx.pool.query(`GRANT CREATE ON SCHEMA "${schema}" TO ${role}`);
    await ctx.pool.query(`ALTER ROLE ${role} SUPERUSER INHERIT CREATEDB`);
    expect(await findingsAfter([])).toEqual(
      expect.arrayContaining(['TRUNCATE, REFERENCES or TRIGGER on transaction_split', 'DELETE on audit_record', `CREATE on schema ${schema}`]),
    );
    await step();
    expect(await findingsAfter([])).toEqual([]);
    expect((await ctx.pool.query('SELECT rolsuper, rolinherit, rolcreatedb FROM pg_roles WHERE rolname = $1', [role])).rows[0]).toEqual({
      rolsuper: false,
      rolinherit: false,
      rolcreatedb: false,
    });
  });

  it('test 3: as the role, the audit is append-only except the pseudonymisation; triggers and temp tables are out of reach', async () => {
    const pool = asRole();
    expect(
      await attempt(
        pool,
        `INSERT INTO audit_record (entity_type, entity_id, action, occurred_at, actor_type, actor_id, metadata)
         VALUES ('Party', gen_random_uuid(), 'CREATED', '2025-01-01T00:00:00Z', 'USER', 'verwalterin@example.org', '{}')`,
      ),
    ).toBe('accepted');
    expect(await attempt(pool, `UPDATE audit_record SET action = 'AMENDED'`)).toBe('42501');
    // The erasure's columns (§58U Part 2, migration 0091): granted; the guard decides the rows.
    expect(await attempt(pool, 'UPDATE audit_record SET metadata = metadata, contact_erased_at = now() WHERE false')).toBe('accepted');
    expect(await attempt(pool, 'UPDATE audit_record SET metadata = metadata, identity_erased_at = now() WHERE false')).toBe('accepted');
    expect(await attempt(pool, 'DELETE FROM audit_record')).toBe('42501');
    expect(await attempt(pool, 'TRUNCATE audit_record')).toBe('42501');
    // The holds (rule 5): the role may write them, their guard refuses removal.
    expect(await attempt(pool, 'DELETE FROM audit_retention_hold WHERE false')).toBe('accepted');
    expect(await attempt(pool, 'ALTER TABLE audit_record DISABLE TRIGGER ALL')).toBe('42501');
    expect(await attempt(pool, 'DELETE FROM transaction_split WHERE false')).toBe('accepted');
    expect(await attempt(pool, 'DELETE FROM idempotency_key WHERE false')).toBe('accepted');
    expect(await attempt(pool, 'SELECT id FROM audit_record ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED')).toBe('accepted');
    expect(await attempt(pool, `INSERT INTO kysely_migration (name, timestamp) VALUES ('9999_x', 'x')`)).toBe('42501');
    expect(await attempt(pool, 'CREATE TEMP TABLE t (x int)')).toBe('42501');
    expect(await attempt(pool, 'CREATE TABLE t (x int)')).toBe('42501');
  });

  it("test 3: the erasure runs under the role (§58U's job, column grants and guard, both classes)", async () => {
    const party = await person('Erika Beispiel');
    const id = await amend(party, { email: 'erika.neu@example.org', lastName: 'Muster' });
    await backdate([id], '2026-03-05T09:00:00Z');
    expect(await pseudonymiseDueAuditRecords(createDatabase(asRole()), NOW_2037)).toEqual({ erased: 2, contact: 1, identity: 1, holds: 0 });
  });

  it('test 4: a schema restored without privileges has no rights for the role until the step runs', UNDER_LOCK, async () => {
    const restored = testSchemaName('service_role_restore_test');
    await ctx.pool.query(`CREATE SCHEMA "${restored}"`);
    const owner = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${restored}`, max: 4 });
    pools.push(owner);
    await migrateToLatest(owner, { migrationTableSchema: restored });
    await ctx.pool.query(`GRANT USAGE ON SCHEMA "${restored}" TO ${role}`);
    const pool = asRole(password, restored);
    expect(await attempt(pool, 'SELECT 1 FROM party LIMIT 1')).toBe('42501');
    const client = await owner.connect();
    try {
      await setUpServiceRole(client, { ...target, schema: restored }, password);
    } finally {
      client.release();
    }
    expect(await attempt(pool, 'SELECT 1 FROM party LIMIT 1')).toBe('accepted');
    expect(await attempt(pool, 'DELETE FROM audit_record')).toBe('42501');
  });

  it('test 5: the start refuses a superuser and an owner of the schema, with the remedy; the service role starts', async () => {
    expect(await checkDatabaseRole(ctx.pool)).toEqual([
      expect.stringMatching(/^database role \S+ must not be a superuser or own the schema \(api-design §58Z\); start refused$/),
      'DE_DB_APP_USER setzen, siehe betrieb.md §9.5',
    ]);
    expect(await checkDatabaseRole(asRole())).toBeNull();
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`ALTER TABLE transaction_split OWNER TO ${role}`);
      await client.query(`SET LOCAL ROLE ${role}`);
      expect(await checkDatabaseRole(client)).toEqual([
        `database role ${role} must not be a superuser or own the schema (api-design §58Z); start refused`,
        'DE_DB_APP_USER setzen, siehe betrieb.md §9.5',
      ]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('test 5: the start refuses an unmigrated database, naming both names', async () => {
    expect(await checkMigrationState(asRole())).toBeNull();
    expect(await checkMigrationState(asRole(), '9999_future')).toEqual([
      `database not migrated (expected 9999_future, found ${newestMigration()}); run de-migrate`,
    ]);
    const empty = testSchemaName('service_role_empty_test');
    await ctx.pool.query(`CREATE SCHEMA "${empty}"`);
    expect(await checkMigrationState(asRole(password, empty))).toEqual([`database not migrated (expected ${newestMigration()}, found none); run de-migrate`]);
  });

  it('test 5: at start, a refusal is logged line by line, the pool ended and the process exited with 1; fit, nothing', async () => {
    const run = async (pool: pg.Pool) => {
      const lines: string[] = [];
      const exits: number[] = [];
      await exitUnlessFitToStart(
        pool,
        (line) => lines.push(line),
        (code) => exits.push(code),
      );
      return { lines, exits, ended: (pool as unknown as { ending: boolean }).ending };
    };
    const superuser = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 1 });
    expect(await run(superuser)).toEqual({
      lines: [expect.stringContaining('must not be a superuser or own the schema'), 'DE_DB_APP_USER setzen, siehe betrieb.md §9.5'],
      exits: [1],
      ended: true,
    });
    const empty = testSchemaName('service_role_unmigrated_test');
    await ctx.pool.query(`CREATE SCHEMA "${empty}"`);
    await ctx.pool.query(`GRANT USAGE ON SCHEMA "${empty}" TO ${role}`);
    expect(await run(asRole(password, empty))).toEqual({
      lines: [`database not migrated (expected ${newestMigration()}, found none); run de-migrate`],
      exits: [1],
      ended: true,
    });
    expect(await run(asRole())).toEqual({ lines: [], exits: [], ended: false });
  });

  it('test 6: the self-check fails on a SECURITY DEFINER function, an owned table, CREATE or TEMPORARY through PUBLIC', UNDER_LOCK, async () => {
    expect(await findingsAfter([])).toEqual([]);
    expect(await findingsAfter(['CREATE FUNCTION f() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$'])).toEqual(['SECURITY DEFINER function f']);
    expect(await findingsAfter([`ALTER TABLE transaction_split OWNER TO ${role}`])).toContain('role owns an object');
    expect(await findingsAfter([`GRANT CREATE ON SCHEMA "${schema}" TO PUBLIC`])).toEqual([`CREATE on schema ${schema}`]);
    expect(await findingsAfter([`GRANT TEMPORARY ON DATABASE "${database}" TO PUBLIC`])).toEqual([`TEMPORARY on database ${database}`]);
    expect(await findingsAfter([`ALTER ROLE ${role} INHERIT`])).toEqual(['role has INHERIT']);
    expect(await findingsAfter([`GRANT pg_read_all_data TO ${role}`])).toEqual(['role is a member of another role']);
    // A failing self-check fails the whole step: nothing of it is committed, the probe function included.
    await expect(step(password, 'CREATE FUNCTION definer_probe() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$')).rejects.toThrow(
      'failed the self-check (api-design §58Z rule 4): SECURITY DEFINER function definer_probe',
    );
    expect((await ctx.pool.query(`SELECT 1 FROM pg_proc WHERE proname = 'definer_probe'`)).rowCount).toBe(0);
  });

  it('test 8: no statement and no parameter of the step carried the password; the role holds a SCRAM verifier', async () => {
    expect(sent.length).toBeGreaterThan(20);
    for (const text of sent) expect(text).not.toContain(password);
    expect(sent.some((text) => text.includes('PASSWORD') && text.includes("'SCRAM-SHA-256$4096:"))).toBe(true);
    const stored = (await ctx.pool.query('SELECT rolpassword FROM pg_authid WHERE rolname = $1', [role])).rows[0].rolpassword as string;
    expect(stored).toMatch(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}:[A-Za-z0-9+/=]{44}$/);
  });

  it('the step refuses an empty password; the role step alone leaves no membership', async () => {
    const client = await ctx.pool.connect();
    try {
      const q = (text: string, values?: readonly unknown[]) => client.query(text, values as unknown[] | undefined);
      await expect(ensureServiceRole(q, role, '')).rejects.toThrow('DE_DB_APP_PASSWORD is empty');
      await client.query('BEGIN');
      await client.query(`GRANT pg_read_all_data TO ${role}`);
      await ensureServiceRole(q, role, password);
      await applyServiceGrants(q, target);
      expect(await checkServiceRole(q, target)).toEqual([]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
