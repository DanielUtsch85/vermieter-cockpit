import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { withMigrationLock } from './depreciation-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0101 (VC-X-149, `financing.md` "Amendment of 2027-01-01: a dated history of a Loan's borrowers", rules 1–5,
 * 9 and "Migration"; Entscheidung des Projektinhabers, 2027-01-02: „Migration legt nur an“) past the repository, each
 * guard with its counter-check in a rolled-back transaction whose deferred checks run first (`SET CONSTRAINTS ALL
 * IMMEDIATE`): the first period from `start_date` exactly; a change only after the latest start, with a reason, 1–20
 * borrowers, no `NULL`, no duplicate, never the lender, only on an `ACTIVE` Loan, a new Party of the Realm and `ACTIVE`;
 * never edited or deleted; a void only of the latest `VALID` period and never of the first; the mirror at commit; a Party
 * of an earlier period never deleted. Then the migration itself: the backfill of one period per Loan (1 and 20
 * borrowers, `VOID` and `CLOSED`) equal to the column, from `start_date` with a later disbursement; `down` refused with a
 * dated change, else the schema before 0101 verbatim; `up` again. Synthetic rows only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000000a';
const OTHER_REALM = '64b0c0ffee0000000000000b';
const migration = migrations['0101_loan_borrower_period'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const uuids = (ids: readonly string[]) => `ARRAY[${ids.map((i) => `'${i}'`).join(', ')}]::uuid[]`;

async function createSchema(name: string): Promise<void> {
  const admin = new pg.Client({ connectionString: databaseUrl });
  await admin.connect();
  await admin.query(`CREATE SCHEMA "${name}"`);
  await admin.end();
}

function helpers(pool: () => pg.Pool) {
  const party = async (name: string, realm = REALM, status = 'ACTIVE') =>
    (
      await pool().query(
        `INSERT INTO party (mre_realm_id, party_type, display_name, status, deactivated_at, deactivation_reason, created_by)
         VALUES ($1, 'PERSON', $2, $3, CASE WHEN $3 = 'ACTIVE' THEN NULL ELSE now() END, CASE WHEN $3 = 'ACTIVE' THEN NULL ELSE 'x' END, 'x') RETURNING id`,
        [realm, name, status],
      )
    ).rows[0].id as string;
  const loan = async (lender: string, borrowers: readonly string[], startDate = '2024-03-01', disbursementDate: string | null = null) =>
    (
      await pool().query(
        `INSERT INTO loan (mre_realm_id, lender_party_id, borrower_party_ids, principal_original, currency, start_date, disbursement_date, status, created_by)
         VALUES ($1, $2, ${uuids(borrowers)}, 100000, 'EUR', $3, $4, 'ACTIVE', 'x') RETURNING id`,
        [REALM, lender, startDate, disbursementDate],
      )
    ).rows[0].id as string;
  /** The statements in one transaction: committed (`commit`) or, after the deferred checks ran, rolled back. */
  const attempt = async (statements: readonly string[], commit = false): Promise<string> => {
    const client = await pool().connect();
    try {
      await client.query('BEGIN');
      try {
        for (const s of statements) await client.query(s);
        if (commit) await client.query('COMMIT');
        else {
          await client.query('SET CONSTRAINTS ALL IMMEDIATE');
          await client.query('ROLLBACK');
        }
        return 'accepted';
      } catch (error) {
        await client.query('ROLLBACK');
        return (error as { code: string }).code;
      }
    } finally {
      client.release();
    }
  };
  const insertPeriod = (loanId: string, validFrom: string, ids: readonly string[], reason: string | null = 'Schuldnerwechsel (synthetisch)') =>
    `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by)
     VALUES ('${REALM}', '${loanId}', 'VALID', '${validFrom}', ${ids === null ? 'NULL' : uuids(ids)}, ${reason === null ? 'NULL' : `'${reason}'`}, 'x')`;
  const mirror = (loanId: string, ids: readonly string[]) =>
    `UPDATE loan SET borrower_party_ids = ${uuids(ids)}, version = version + 1, updated_at = now() WHERE id = '${loanId}'`;
  /** Rule 3 past the repository: the period, then the mirror. */
  const change = (loanId: string, validFrom: string, ids: readonly string[], reason?: string | null) => [
    insertPeriod(loanId, validFrom, ids, reason),
    mirror(loanId, ids),
  ];
  const voidOf = (periodId: string) =>
    `UPDATE loan_borrower_period SET status = 'VOID', voided_at = now(), void_reason = 'falsch erfasst', version = version + 1, updated_at = now() WHERE id = '${periodId}'`;
  const periods = async (loanId: string) =>
    (
      await pool().query(
        `SELECT id, status, to_char(valid_from, 'YYYY-MM-DD') AS valid_from, borrower_party_ids, reason, version FROM loan_borrower_period
          WHERE loan_id = $1 ORDER BY valid_from, created_at`,
        [loanId],
      )
    ).rows as { id: string; status: string; valid_from: string; borrower_party_ids: string[]; reason: string | null; version: number }[];
  return { party, loan, attempt, insertPeriod, mirror, change, voidOf, periods };
}

describe.skipIf(databaseUrl === undefined)('loan_borrower_period (0101, VC-X-149)', () => {
  const schema = testSchemaName('loan_borrower_period_schema_test');
  let pool: pg.Pool;
  const h = helpers(() => pool);

  beforeAll(async () => {
    await createSchema(schema);
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 5 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('a new Loan writes its first period from start_date with its list, reason NULL (rule 2)', async () => {
    const [bank, a, b] = [await h.party('Bank'), await h.party('A'), await h.party('B')];
    const loanId = await h.loan(bank, [a, b], '2024-03-01', '2024-04-15');
    expect(await h.periods(loanId)).toEqual([
      expect.objectContaining({ status: 'VALID', valid_from: '2024-03-01', borrower_party_ids: [a, b], reason: null, version: 1 }),
    ]);
  });

  it('a change: after the latest start, with a reason, 1–20 borrowers, no NULL, no duplicate, never the lender; each with its counter-check', async () => {
    const [bank, a, b] = [await h.party('Bank'), await h.party('A'), await h.party('B')];
    const loanId = await h.loan(bank, [a, b]);
    const many = await Promise.all(Array.from({ length: 21 }, (_, i) => h.party(`P${i}`)));
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a]))).toBe('accepted');
    // On the latest start and before it (also before start_date): BORROWER_CHANGE_NOT_APPENDED.
    expect(await h.attempt(h.change(loanId, '2024-03-01', [a]))).toBe('23000');
    expect(await h.attempt(h.change(loanId, '2024-02-01', [a]))).toBe('23000');
    expect(await h.attempt(h.change(loanId, '2024-03-02', [a]))).toBe('accepted');
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a], null))).toBe('23000');
    expect(await h.attempt(h.change(loanId, '2025-07-01', []))).toBe('23514');
    expect(await h.attempt(h.change(loanId, '2025-07-01', many))).toBe('23514');
    expect(await h.attempt(h.change(loanId, '2025-07-01', many.slice(0, 20)))).toBe('accepted');
    expect(
      await h.attempt([
        `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by)
         VALUES ('${REALM}', '${loanId}', 'VALID', '2025-07-01', ARRAY['${a}', NULL]::uuid[], 'x', 'x')`,
      ]),
    ).toBe('23514');
    expect(await h.attempt([h.insertPeriod(loanId, '2025-07-01', [a, a])])).toBe('23000');
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a, bank]))).toBe('23000');
    // Only inserted VALID with version 1.
    expect(await h.attempt([h.insertPeriod(loanId, '2025-07-01', [a]).replace("'VALID'", "'VOID'")])).not.toBe('accepted');
  });

  it('a new borrower of the Realm and ACTIVE; a kept one may be INACTIVE; only on an ACTIVE Loan', async () => {
    const [bank, a, b] = [await h.party('Bank'), await h.party('A'), await h.party('B')];
    const loanId = await h.loan(bank, [a, b]);
    const foreign = await h.party('Fremd', OTHER_REALM);
    const inactive = await h.party('Inaktiv', REALM, 'INACTIVE');
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a, foreign]))).toBe('23503');
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a, inactive]))).toBe('23000');
    await pool.query(`UPDATE party SET status = 'INACTIVE', deactivated_at = now(), deactivation_reason = 'x', version = version + 1 WHERE id = $1`, [b]);
    expect(await h.attempt(h.change(loanId, '2025-07-01', [b]))).toBe('accepted');
    const closed = await h.loan(bank, [a]);
    await pool.query(
      `UPDATE loan SET status = 'CLOSED', closing_date = '2025-01-31', closing_reason = 'OTHER', closing_note = 'Vergleich (synthetisch)', version = version + 1 WHERE id = $1`,
      [closed],
    );
    expect(await h.attempt(h.change(closed, '2025-07-01', [a]))).toBe('23000');
  });

  it('never edited or deleted; a void only of the latest VALID period and never of the first; a VOID period is final', async () => {
    const [bank, a, b] = [await h.party('Bank'), await h.party('A'), await h.party('B')];
    const loanId = await h.loan(bank, [a, b]);
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a]), true)).toBe('accepted');
    expect(await h.attempt(h.change(loanId, '2026-01-01', [a, b]), true)).toBe('accepted');
    const [first, second, third] = (await h.periods(loanId)).map((p) => p.id) as [string, string, string];
    expect(await h.attempt([`DELETE FROM loan_borrower_period WHERE id = '${third}'`])).toBe('23000');
    expect(await h.attempt([`UPDATE loan_borrower_period SET valid_from = '2026-02-01', version = version + 1 WHERE id = '${third}'`])).toBe('23000');
    expect(await h.attempt([`UPDATE loan_borrower_period SET reason = 'anders', version = version + 1 WHERE id = '${third}'`])).toBe('23000');
    expect(await h.attempt([h.voidOf(second), h.mirror(loanId, [a, b])])).toBe('23000');
    expect(await h.attempt([h.voidOf(third), h.mirror(loanId, [a])])).toBe('accepted');
    expect(await h.attempt([h.voidOf(third), h.mirror(loanId, [a]), h.voidOf(second), h.mirror(loanId, [a, b])], true)).toBe('accepted');
    expect(await h.attempt([h.voidOf(first)])).toBe('23000');
    expect(await h.attempt([`UPDATE loan_borrower_period SET void_reason = 'anders', version = version + 1 WHERE id = '${third}'`])).toBe('23000');
    // After the void a change from the same day again (edge case 5: one VALID period per start day).
    expect(await h.attempt(h.change(loanId, '2025-07-01', [b]))).toBe('accepted');
  });

  it('the mirror at commit: the loan list is the latest VALID period’s; an amend of the list corrects the latest period (rule 5)', async () => {
    const [bank, a, b, c] = [await h.party('Bank'), await h.party('A'), await h.party('B'), await h.party('C')];
    const loanId = await h.loan(bank, [a, b]);
    expect(await h.attempt([h.insertPeriod(loanId, '2025-07-01', [a])])).toBe('23000');
    expect(await h.attempt([h.insertPeriod(loanId, '2025-07-01', [a]), h.mirror(loanId, [a])])).toBe('accepted');
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a]), true)).toBe('accepted');
    // The amend (a write of the loan list alone) corrects the latest period, never an earlier one.
    expect(await h.attempt([h.mirror(loanId, [c])], true)).toBe('accepted');
    expect((await h.periods(loanId)).map((p) => [p.valid_from, p.borrower_party_ids, p.version])).toEqual([
      ['2024-03-01', [a, b], 1],
      ['2025-07-01', [c], 2],
    ]);
    // The lender never a borrower of a VALID period: the amend of the lender to A (a borrower of the first period).
    expect(await h.attempt([`UPDATE loan SET lender_party_id = '${a}', version = version + 1 WHERE id = '${loanId}'`])).toBe('23000');
    expect(await h.attempt([`UPDATE loan SET lender_party_id = '${b}', version = version + 1 WHERE id = '${loanId}'`])).toBe('23000');
    const other = await h.party('Bank 2');
    expect(await h.attempt([`UPDATE loan SET lender_party_id = '${other}', version = version + 1 WHERE id = '${loanId}'`])).toBe('accepted');
  });

  it('a Party of an earlier period (VALID or VOID) is never deleted (rule 9)', async () => {
    const [bank, a, b, c] = [await h.party('Bank'), await h.party('A'), await h.party('B'), await h.party('C')];
    const loanId = await h.loan(bank, [a, b]);
    expect(await h.attempt(h.change(loanId, '2025-07-01', [a]), true)).toBe('accepted');
    expect(await h.attempt(h.change(loanId, '2026-01-01', [a, c]), true)).toBe('accepted');
    const third = (await h.periods(loanId))[2]?.id as string;
    expect(await h.attempt([h.voidOf(third), h.mirror(loanId, [a])], true)).toBe('accepted');
    expect(await h.attempt([`DELETE FROM party WHERE id = '${b}'`])).toBe('23503');
    expect(await h.attempt([`DELETE FROM party WHERE id = '${c}'`])).toBe('23503');
    expect(await h.attempt([`DELETE FROM party WHERE id = '${await h.party('Niemand')}'`])).toBe('accepted');
  });
});

describe.skipIf(databaseUrl === undefined)('the up and down of 0101', () => {
  it(
    'backfill: one VALID period per Loan equal to its column from start_date; down refused with a dated change, else the schema before 0101; up again',
    { timeout: 120_000 },
    async () => {
      const downSchema = testSchemaName('loan_borrower_period_down_test');
      const beforeSchema = testSchemaName('loan_borrower_period_before_test');
      await createSchema(downSchema);
      await createSchema(beforeSchema);
      const before0101 = Object.fromEntries(Object.entries(migrations).filter(([n]) => n !== '0101_loan_borrower_period'));
      const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema}`, max: 3 });
      const before = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${beforeSchema}`, max: 2 });
      const h = helpers(() => down);
      try {
        await migrateToLatest(down, { migrationTableSchema: downSchema, migrations: before0101 });
        await migrateToLatest(before, { migrationTableSchema: beforeSchema, migrations: before0101 });
        const db = () => createDatabase(down) as never;
        const defs = async (pool: pg.Pool, schema: string) => ({
          tables: (
            await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name LIKE 'loan%' ORDER BY 1`, [schema])
          ).rows,
          functions: (
            await pool.query(
              `SELECT proname, prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE nspname = $1 AND (proname LIKE 'loan%' OR proname LIKE 'party%') ORDER BY proname`,
              [schema],
            )
          ).rows,
          triggers: (
            await pool.query(
              `SELECT tgname, relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE nspname = $1 AND NOT tgisinternal ORDER BY 1, 2`,
              [schema],
            )
          ).rows,
        });
        const original = await defs(before, beforeSchema);

        // Loans as before 0101: 1 and 20 borrowers, a later disbursement, VOID and CLOSED.
        const bank = await h.party('Bank');
        const a = await h.party('A');
        const twenty = await Promise.all(Array.from({ length: 20 }, (_, i) => h.party(`P${i}`)));
        const one = await h.loan(bank, [a], '2024-03-01', '2024-06-01');
        const full = await h.loan(bank, twenty, '2023-01-15');
        const voided = await h.loan(bank, [a, twenty[0] as string], '2022-05-01');
        await down.query(`UPDATE loan SET status = 'VOID', voided_at = now(), void_reason = 'x', version = version + 1 WHERE id = $1`, [voided]);
        const closed = await h.loan(bank, [twenty[1] as string], '2021-02-01');
        await down.query(
          `UPDATE loan SET status = 'CLOSED', closing_date = '2024-12-31', closing_reason = 'OTHER', closing_note = 'Vergleich (synthetisch)', version = version + 1 WHERE id = $1`,
          [closed],
        );
        const columns = (
          await down.query(
            `SELECT id, to_char(start_date, 'YYYY-MM-DD') AS start_date, borrower_party_ids, created_at, created_by, updated_at, version FROM loan ORDER BY id`,
          )
        ).rows;

        await withMigrationLock(() => migration.up(db()));
        const backfilled = (
          await down.query(
            `SELECT loan_id AS id, to_char(valid_from, 'YYYY-MM-DD') AS start_date, borrower_party_ids, created_at, created_by, status, reason, version
             FROM loan_borrower_period ORDER BY loan_id`,
          )
        ).rows;
        expect(backfilled).toEqual(
          columns.map((l: Record<string, unknown>) => ({
            id: l['id'],
            start_date: l['start_date'],
            borrower_party_ids: l['borrower_party_ids'],
            created_at: l['created_at'],
            created_by: l['created_by'],
            status: 'VALID',
            reason: null,
            version: 1,
          })),
        );
        expect(backfilled.find((p: { id: string }) => p.id === one)?.start_date).toBe('2024-03-01');
        expect(backfilled.find((p: { id: string }) => p.id === full)?.borrower_party_ids).toEqual(twenty);
        // It only adds: the loans are untouched.
        expect(
          (
            await down.query(
              `SELECT id, to_char(start_date, 'YYYY-MM-DD') AS start_date, borrower_party_ids, created_at, created_by, updated_at, version FROM loan ORDER BY id`,
            )
          ).rows,
        ).toEqual(columns);

        // down refused while a Loan has a dated change (VALID or VOID).
        expect(await h.attempt(h.change(one, '2025-07-01', [twenty[2] as string]), true)).toBe('accepted');
        const refused = async () => {
          let error: unknown;
          await withMigrationLock(async () => {
            error = await migration.down(db()).catch((e: unknown) => e);
          });
          return error;
        };
        expect(await refused()).toMatchObject({ code: '23000' });
        const dated = (await h.periods(one))[1]?.id as string;
        expect(await h.attempt([h.voidOf(dated), h.mirror(one, [a])], true)).toBe('accepted');
        expect(await refused()).toMatchObject({ code: '23000' });
        // Counter-check: the change removed (triggers off), down runs and leaves the schema as before 0101.
        await down.query(`ALTER TABLE loan_borrower_period DISABLE TRIGGER USER`);
        await down.query(`DELETE FROM loan_borrower_period WHERE id = $1`, [dated]);
        await down.query(`ALTER TABLE loan_borrower_period ENABLE TRIGGER USER`);
        expect(await defs(down, downSchema)).not.toEqual(original);
        await withMigrationLock(() => migration.down(db()));
        expect(await defs(down, downSchema)).toEqual(original);
        await withMigrationLock(() => migration.up(db()));
        expect(await defs(down, downSchema)).not.toEqual(original);
        expect((await down.query(`SELECT count(*)::int AS n FROM loan_borrower_period`)).rows).toEqual([{ n: 4 }]);
      } finally {
        await down.end();
        await before.end();
      }
    },
  );
});
