import type pg from 'pg';
import { migrations } from './migrations/index.js';

/**
 * The start checks of `de-backend` (api-design.md §58Z rule 5, VC-X-63): before it serves, the backend refuses to run
 * as a superuser or as an owner of the schema, and refuses an unmigrated database. It never applies a migration; that
 * is the one-shot step `de-migrate`. Each refusal is a list of lines for the log, the last one the remedy.
 */
export const START_REMEDY = 'DE_DB_APP_USER setzen, siehe betrieb.md §9.5';

/** A pool or one connection (the tests check under `SET ROLE`). */
type Queryable = pg.Pool | pg.ClientBase;

export async function checkDatabaseRole(pool: Queryable): Promise<string[] | null> {
  const { rows } = await pool.query<{ name: string; superuser: boolean; owns: boolean }>(
    `SELECT current_user AS name, r.rolsuper AS superuser,
            EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                     WHERE n.nspname = current_schema() AND c.relowner = r.oid)
            OR EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname = current_schema() AND n.nspowner = r.oid) AS owns
       FROM pg_roles r WHERE r.rolname = current_user`,
  );
  const row = rows[0];
  if (row === undefined || (!row.superuser && !row.owns)) return null;
  return [`database role ${row.name} must not be a superuser or own the schema (api-design §58Z); start refused`, START_REMEDY];
}

/** The newest registered migration; migration names sort by their four-digit prefix. */
export function newestMigration(names: readonly string[] = Object.keys(migrations)): string {
  return [...names].sort().at(-1) ?? '';
}

export async function checkMigrationState(pool: Queryable, expected: string = newestMigration()): Promise<string[] | null> {
  const exists = await pool.query<{ ok: boolean }>(`SELECT to_regclass(quote_ident(current_schema()) || '.kysely_migration') IS NOT NULL AS ok`);
  let found = 'none';
  if (exists.rows[0]?.ok === true) {
    const { rows } = await pool.query<{ name: string | null }>('SELECT max(name) AS name FROM kysely_migration');
    found = rows[0]?.name ?? 'none';
  }
  if (found === expected) return null;
  return [`database not migrated (expected ${expected}, found ${found}); run de-migrate`];
}

/**
 * Rule 5 at the start of `main.ts`: both checks in order; on a refusal each line goes to `log`, the pool is ended and
 * the process exits 1. Returns only when the role and the migration state are fit to serve.
 */
export async function exitUnlessFitToStart(
  pool: pg.Pool,
  log: (line: string) => void = console.error,
  exit: (code: number) => void = (code) => process.exit(code),
): Promise<void> {
  for (const check of [checkDatabaseRole, checkMigrationState]) {
    const refusal = await check(pool);
    if (refusal === null) continue;
    for (const line of refusal) log(line);
    await pool.end();
    exit(1);
    return;
  }
}
