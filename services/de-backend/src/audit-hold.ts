import { runAuditHoldCli } from './infrastructure/postgres/audit-hold.js';
import { createDatabase, createPool } from './infrastructure/postgres/index.js';

/**
 * VC-X-24 Part 2 (api/audit.md §58U Amendment of 2026-12-27 rule 5): the entry point of the project owner's holds,
 * `node dist/audit-hold.js <mreRealmId> <partyId> <year> --set "<reason>" | --release`, called by
 * `scripts/ops/audit-hold.sh` inside the de-backend container. Needs only `DATABASE_URL`; runs no migration and starts no
 * server.
 */
const url = process.env['DATABASE_URL'];
if (url === undefined || url === '') {
  console.error('DATABASE_URL fehlt');
  process.exit(2);
}
const pool = createPool(url);
try {
  process.exitCode = await runAuditHoldCli(process.argv.slice(2), {
    db: createDatabase(pool),
    now: new Date(),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
} finally {
  await pool.end();
}
