import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { MIGRATION_ADVISORY_LOCK } from './migrate.js';

/**
 * The service role of api-design.md §58Z (VC-X-63): the role `de-backend` connects as, created and granted by the
 * one-shot step `de-migrate` (rule 2) after the migrations, as the owner. Three parts, each run on every start:
 *
 * - {@link ensureServiceRole}: the role with rule 1's attributes and its password, sent only as a SCRAM-SHA-256
 *   verifier, never as cleartext (rule 2.2);
 * - {@link applyServiceGrants}: rule 3's rights, converging (everything revoked first, then granted), in one transaction;
 * - {@link checkServiceRole}: rule 4's self-check; any finding fails the step, so `de-backend` does not start.
 *
 * Every statement goes through one `query` function, so a test can prove that no statement and no parameter ever
 * carried the password (test 8).
 */

export interface ServiceRoleTarget {
  /** The service role's name (`DE_DB_APP_USER`, default `de_app`). */
  readonly role: string;
  /** The database the grants are for (the owner's connection's database). */
  readonly database: string;
  /** The schema the grants are for; `public` in operation, a schema of their own in the tests. */
  readonly schema: string;
}

/** A role name the step accepts: an unquoted PostgreSQL identifier in lower case, 1 to 63 characters. */
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

type Query = (text: string, values?: readonly unknown[]) => Promise<pg.QueryResult>;

const SCRAM_ITERATIONS = 4096;

/**
 * The SCRAM-SHA-256 verifier PostgreSQL stores in `pg_authid.rolpassword` (RFC 5802, RFC 7677):
 * `SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>`, base64. PostgreSQL stores a verifier it is given as it
 * is, so the cleartext never reaches the server. The password is used as given (PostgreSQL's SASLprep leaves ASCII
 * unchanged; `DE_DB_APP_PASSWORD` is hex, §9.5).
 */
export function scramSha256Verifier(password: string, salt: Buffer = randomBytes(16)): string {
  const keys = scramKeys(password, salt, SCRAM_ITERATIONS);
  return `SCRAM-SHA-256$${SCRAM_ITERATIONS}:${salt.toString('base64')}$${keys.storedKey.toString('base64')}:${keys.serverKey.toString('base64')}`;
}

/** The keys of RFC 5802 §3 for one password and salt; exported for the RFC 7677 test vector. */
export function scramKeys(password: string, salt: Buffer, iterations: number): { clientKey: Buffer; storedKey: Buffer; serverKey: Buffer } {
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', salted).update('Server Key').digest();
  return { clientKey, storedKey, serverKey };
}

function ident(name: string): string {
  return pg.Client.prototype.escapeIdentifier(name);
}

function literal(value: string): string {
  return pg.Client.prototype.escapeLiteral(value);
}

/** Refuses a role name the step does not accept, and the owner's own name (test 7). */
export function validateServiceRoleName(role: string, owner: string): void {
  if (!ROLE_NAME.test(role)) throw new Error(`DE_DB_APP_USER must be a lower-case identifier of 1 to 63 characters, got "${role}"`);
  if (role === owner) throw new Error(`DE_DB_APP_USER must differ from DE_DB_USER (both "${role}"); the service role must not be the owner`);
}

/**
 * Rule 2.2: creates the role if it does not exist, then sets rule 1's attributes and the password on every run, so a
 * changed `DE_DB_APP_PASSWORD` takes effect at the next start. The password goes as a verifier only.
 */
export async function ensureServiceRole(query: Query, role: string, password: string): Promise<'created' | 'updated'> {
  if (password.length === 0) throw new Error('DE_DB_APP_PASSWORD is empty');
  const exists = (await query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount === 1;
  if (!exists) await query(`CREATE ROLE ${ident(role)}`);
  await query(
    `ALTER ROLE ${ident(role)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD ${literal(scramSha256Verifier(password))}`,
  );
  // A member of no role (rule 1): memberships granted by hand are removed.
  const { rows } = await query(
    `SELECT g.rolname FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = $1`,
    [role],
  );
  for (const row of rows as { rolname: string }[]) await query(`REVOKE ${ident(row.rolname)} FROM ${ident(role)}`);
  return exists ? 'updated' : 'created';
}

/** The tables of the migration bookkeeping: read only for the service (rule 3; the start reads the state, rule 5). */
const MIGRATION_TABLES = ['kysely_migration', 'kysely_migration_lock'] as const;

/**
 * Rule 3, in this order, in the caller's transaction: everything revoked from the role first, so a right removed from
 * the list is also removed from an installation; then granted. Returns the counts for the step's log line.
 */
export async function applyServiceGrants(query: Query, target: ServiceRoleTarget): Promise<{ tables: number; sequences: number }> {
  const role = ident(target.role);
  const schema = ident(target.schema);
  const database = ident(target.database);
  const statements = [
    `REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${role}`,
    `REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${role}`,
    `REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${schema} FROM ${role}`,
    `REVOKE ALL ON SCHEMA ${schema} FROM ${role}`,
    `REVOKE ALL ON DATABASE ${database} FROM ${role}`,
    `GRANT CONNECT ON DATABASE ${database} TO ${role}`,
    `GRANT USAGE ON SCHEMA ${schema} TO ${role}`,
    // PostgreSQL grants TEMPORARY to PUBLIC by default (review on #515); the backend creates no temporary table.
    `REVOKE TEMPORARY ON DATABASE ${database} FROM PUBLIC`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${role}`,
  ];
  for (const statement of statements) await query(statement);
  const tables = await tableNames(query, target.schema);
  if (tables.includes('audit_record')) {
    await query(`REVOKE UPDATE, DELETE ON ${schema}.audit_record FROM ${role}`);
    // The erasure's columns only (§58U, migration 0091); its guard still decides which rows, classes and values.
    await query(`GRANT UPDATE (metadata, contact_erased_at, identity_erased_at) ON ${schema}.audit_record TO ${role}`);
  }
  for (const table of MIGRATION_TABLES) {
    if (tables.includes(table)) await query(`REVOKE INSERT, UPDATE, DELETE ON ${schema}.${ident(table)} FROM ${role}`);
  }
  // A precaution only: main has no sequence today (review on #515).
  await query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`);
  const sequences = (
    await query(`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'S'`, [
      target.schema,
    ])
  ).rows[0] as { n: number };
  return { tables: tables.length, sequences: sequences.n };
}

async function tableNames(query: Query, schema: string): Promise<string[]> {
  const { rows } = await query(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') ORDER BY c.relname`,
    [schema],
  );
  return (rows as { relname: string }[]).map((r) => r.relname);
}

/**
 * Rule 4: what must hold after the grants. Returns the findings, one line each; empty means the role is as specified.
 */
export async function checkServiceRole(query: Query, target: ServiceRoleTarget): Promise<string[]> {
  const findings: string[] = [];
  const roleRows = (
    await query(`SELECT oid, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit FROM pg_roles WHERE rolname = $1`, [
      target.role,
    ])
  ).rows as {
    oid: number;
    rolcanlogin: boolean;
    rolsuper: boolean;
    rolcreatedb: boolean;
    rolcreaterole: boolean;
    rolreplication: boolean;
    rolbypassrls: boolean;
    rolinherit: boolean;
  }[];
  const r = roleRows[0];
  if (r === undefined) return [`role ${target.role} does not exist`];
  if (!r.rolcanlogin) findings.push('role cannot log in');
  for (const [flag, on] of [
    ['SUPERUSER', r.rolsuper],
    ['CREATEDB', r.rolcreatedb],
    ['CREATEROLE', r.rolcreaterole],
    ['REPLICATION', r.rolreplication],
    ['BYPASSRLS', r.rolbypassrls],
    ['INHERIT', r.rolinherit],
  ] as const) {
    if (on) findings.push(`role has ${flag}`);
  }
  const memberships = (await query('SELECT count(*)::int AS n FROM pg_auth_members WHERE member = $1', [r.oid])).rows[0] as { n: number };
  if (memberships.n > 0) findings.push('role is a member of another role');
  const owned = (
    await query(
      `SELECT (SELECT count(*) FROM pg_class WHERE relowner = $1) + (SELECT count(*) FROM pg_namespace WHERE nspowner = $1)
            + (SELECT count(*) FROM pg_proc WHERE proowner = $1) + (SELECT count(*) FROM pg_database WHERE datdba = $1) AS n`,
      [r.oid],
    )
  ).rows[0] as { n: string };
  if (Number(owned.n) > 0) findings.push('role owns an object');
  const forbidden = (
    await query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $2 AND c.relkind IN ('r', 'p')
          AND (has_table_privilege($1, c.oid, 'TRUNCATE') OR has_table_privilege($1, c.oid, 'REFERENCES') OR has_table_privilege($1, c.oid, 'TRIGGER'))
        ORDER BY c.relname`,
      [target.role, target.schema],
    )
  ).rows as { relname: string }[];
  for (const t of forbidden) findings.push(`TRUNCATE, REFERENCES or TRIGGER on ${t.relname}`);
  const audit = `${ident(target.schema)}.audit_record`;
  const auditExists = (await query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [audit])).rows[0] as { ok: boolean };
  if (auditExists.ok) {
    const a = (
      await query(
        `SELECT has_table_privilege($1, $2, 'DELETE') AS del, has_table_privilege($1, $2, 'UPDATE') AS upd,
                has_column_privilege($1, $2, 'metadata', 'UPDATE') AS meta, has_column_privilege($1, $2, 'contact_erased_at', 'UPDATE')
                AND has_column_privilege($1, $2, 'identity_erased_at', 'UPDATE') AS pse`,
        [target.role, audit],
      )
    ).rows[0] as { del: boolean; upd: boolean; meta: boolean; pse: boolean };
    if (a.del) findings.push('DELETE on audit_record');
    if (a.upd) findings.push('table-level UPDATE on audit_record');
    if (!a.meta || !a.pse) findings.push('no UPDATE on audit_record (metadata, contact_erased_at, identity_erased_at)');
  }
  for (const table of MIGRATION_TABLES) {
    const name = `${ident(target.schema)}.${table}`;
    const exists = (await query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [name])).rows[0] as { ok: boolean };
    if (!exists.ok) continue;
    const w = (
      await query(`SELECT has_table_privilege($1, $2, 'INSERT') OR has_table_privilege($1, $2, 'UPDATE') OR has_table_privilege($1, $2, 'DELETE') AS w`, [
        target.role,
        name,
      ])
    ).rows[0] as { w: boolean };
    if (w.w) findings.push(`write right on ${table}`);
  }
  const d = (
    await query(
      `SELECT has_schema_privilege($1, $2, 'CREATE') AS schema_create, has_database_privilege($1, $3, 'CREATE') AS db_create,
              has_database_privilege($1, $3, 'TEMP') AS db_temp`,
      [target.role, target.schema, target.database],
    )
  ).rows[0] as { schema_create: boolean; db_create: boolean; db_temp: boolean };
  if (d.schema_create) findings.push(`CREATE on schema ${target.schema}`);
  if (d.db_create) findings.push(`CREATE on database ${target.database}`);
  if (d.db_temp) findings.push(`TEMPORARY on database ${target.database}`);
  const definers = (
    await query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.prosecdef ORDER BY p.proname`, [
      target.schema,
    ])
  ).rows as { proname: string }[];
  for (const f of definers) findings.push(`SECURITY DEFINER function ${f.proname}`);
  return findings;
}

/**
 * Rule 2 steps 2 to 4 on the owner's connection: role, grants and self-check in one transaction under the migration
 * lock, so two runs never interleave. Throws with every finding when the self-check fails (the transaction rolls back).
 */
export async function setUpServiceRole(
  client: pg.ClientBase,
  target: ServiceRoleTarget,
  password: string,
): Promise<{ role: 'created' | 'updated'; tables: number; sequences: number }> {
  const query: Query = (text, values) => client.query(text, values as unknown[] | undefined);
  await query('BEGIN');
  try {
    await query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_ADVISORY_LOCK]);
    const role = await ensureServiceRole(query, target.role, password);
    const counts = await applyServiceGrants(query, target);
    const findings = await checkServiceRole(query, target);
    if (findings.length > 0) throw new Error(`service role ${target.role} failed the self-check (api-design §58Z rule 4): ${findings.join('; ')}`);
    await query('COMMIT');
    return { role, ...counts };
  } catch (error) {
    await query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
