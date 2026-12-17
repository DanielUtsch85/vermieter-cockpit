import { migrateToLatest } from './infrastructure/postgres/migrate.js';
import { createPool } from './infrastructure/postgres/index.js';
import { setUpServiceRole, validateServiceRoleName } from './infrastructure/postgres/service-role.js';

/**
 * `de-migrate` (api-design.md §58Z rule 2, VC-X-63): the one-shot step before `de-backend`, as the owner. Applies the
 * migrations, then the service role, its grants and the self-check; exits non-zero on any failure, so `de-backend`
 * (`depends_on: condition: service_completed_successfully`) does not start. Prints one line per stage and no secret.
 */
const ownerUrl = process.env['DATABASE_OWNER_URL'];
const role = process.env['DE_DB_APP_USER'] ?? '';
const password = process.env['DE_DB_APP_PASSWORD'] ?? '';
if (ownerUrl === undefined || ownerUrl === '') {
  console.error('DATABASE_OWNER_URL fehlt');
  process.exit(2);
}
const url = new URL(ownerUrl);
const owner = decodeURIComponent(url.username);
const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
try {
  validateServiceRoleName(role, owner);
  // Before any migration: an empty password would otherwise surface only after the migrations ran.
  if (password.length === 0) throw new Error('DE_DB_APP_PASSWORD is empty');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const pool = createPool(ownerUrl);
try {
  const applied = await migrateToLatest(pool);
  console.log(`database migrations applied: ${applied.length === 0 ? 'none pending' : applied.map((r) => r.migrationName).join(', ')}`);
  const client = await pool.connect();
  try {
    const result = await setUpServiceRole(client, { role, database, schema: 'public' }, password);
    console.log(`service role ${role}: ${result.role}`);
    console.log(`grants applied: ${result.tables} tables, ${result.sequences} sequences`);
  } finally {
    client.release();
  }
} catch (error) {
  // pg's error messages never carry a statement's text or parameters; the password is not in any statement anyway.
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await pool.end();
}
