import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import type { PostgresRentReconciliationRepository } from './rent-reconciliation-repository.js';
import { actor, databaseUrl, eur, REALM, TENANT, useRentReconciliationDatabase } from './rent-reconciliation.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';
import { withMigrationLock } from './tax-weg.test-support.js';

/**
 * Migration 0088 (VC-X-136, api/rent-reconciliation.md §37.14 rule 3, Frage 4; Entscheidung des Projektinhabers,
 * 2026-12-27) past the repository, each guard with its counter-check: `suggestion_hint` and `older_open_term` both or
 * none, only `OLDER_TERM_OPEN`, only on a row created as a suggestion, the older term earlier than the row's own; fixed
 * after creation while a confirm step still passes; the repository writes and reads the hint; `down` refused while a
 * row carries one, and on an empty table `down` then `up` again. Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0088: the hint of a suggestion (§37.14, VC-X-136)', () => {
  const { ctx, transaction } = useRentReconciliationDatabase('rent_suggestion_hint_schema_test');
  let pool: pg.Pool;
  let repository: PostgresRentReconciliationRepository;
  beforeAll(() => {
    ({ pool, repository } = ctx);
  });
  const insert = (transactionId: string, values: { status?: string; hint?: string | null; older?: string | null; term?: string }) =>
    pool.query(
      `INSERT INTO rent_payment_reconciliation (mre_realm_id, status, transaction_id, mre_tenant_id, mre_rent_term, matched_amount, currency,
         confidence, suggestion_reason, suggestion_hint, older_open_term, confirmed_at, confirmed_by, created_by)
       VALUES ($1, $2, $3, $4, $5, 800, 'EUR', $6, $7, $8, $9, $10, $11, 'x') RETURNING id`,
      [
        REALM,
        values.status ?? 'SUGGESTED',
        transactionId,
        TENANT,
        values.term ?? '2027020100',
        values.status === 'CONFIRMED' ? null : 'MEDIUM',
        values.status === 'CONFIRMED' ? null : 'EXACT_AMOUNT',
        values.hint ?? null,
        values.older ?? null,
        values.status === 'CONFIRMED' ? new Date() : null,
        values.status === 'CONFIRMED' ? 'x' : null,
      ],
    );
  const refused = async (work: Promise<unknown>, message: RegExp) => {
    await expect(work).rejects.toThrow(message);
  };

  it('the CHECK with its counter-checks', async () => {
    const t = await transaction();
    await refused(insert(t, { hint: 'OLDER_TERM_OPEN' }), /rent_payment_reconciliation_suggestion_hint/);
    await refused(insert(t, { older: '2027010100' }), /rent_payment_reconciliation_suggestion_hint/);
    await refused(insert(t, { hint: 'SOMETHING_ELSE', older: '2027010100' }), /rent_payment_reconciliation_suggestion_hint/);
    await refused(insert(t, { hint: 'OLDER_TERM_OPEN', older: '2027020100' }), /rent_payment_reconciliation_suggestion_hint/);
    await refused(insert(t, { hint: 'OLDER_TERM_OPEN', older: '202701' }), /rent_payment_reconciliation_suggestion_hint/);
    await refused(insert(t, { status: 'CONFIRMED', hint: 'OLDER_TERM_OPEN', older: '2027010100' }), /rent_payment_reconciliation_suggestion_hint/);
    // Counter-checks: a suggestion with both, and one without either.
    expect((await insert(t, { hint: 'OLDER_TERM_OPEN', older: '2027010100' })).rowCount).toBe(1);
    expect((await insert(await transaction(), {})).rowCount).toBe(1);
  });

  it('fixed after creation; a confirm step that keeps the hint passes', async () => {
    const t = await transaction();
    const id = (await insert(t, { hint: 'OLDER_TERM_OPEN', older: '2027010100' })).rows[0].id as string;
    // Each change rides a valid step (0033's trigger refuses anything else first): only the hint trigger can refuse it.
    const rejectStep = `status = 'REJECTED', rejected_at = now(), rejected_by = 'x', reject_reason = 'x', version = version + 1`;
    await refused(
      pool.query(`UPDATE rent_payment_reconciliation SET suggestion_hint = NULL, older_open_term = NULL, ${rejectStep} WHERE id = $1`, [id]),
      /hint is fixed after creation/,
    );
    await refused(
      pool.query(`UPDATE rent_payment_reconciliation SET older_open_term = '2026120100', ${rejectStep} WHERE id = $1`, [id]),
      /hint is fixed after creation/,
    );
    const step = await pool.query(
      `UPDATE rent_payment_reconciliation SET status = 'REJECTED', rejected_at = now(), rejected_by = 'x', reject_reason = 'x', version = version + 1 WHERE id = $1`,
      [id],
    );
    expect(step.rowCount).toBe(1);
    const row = (await pool.query(`SELECT suggestion_hint, older_open_term FROM rent_payment_reconciliation WHERE id = $1`, [id])).rows[0];
    expect(row).toEqual({ suggestion_hint: 'OLDER_TERM_OPEN', older_open_term: '2027010100' });
  });

  it('the repository writes the hint and reads it back; without a hint both stay null', async () => {
    const t = await transaction(undefined, { bookingDate: '2027-02-02' });
    const u = await transaction(undefined, { bookingDate: '2027-02-03' });
    const base = { mreTenantId: TENANT, matchedAmount: eur('800.00'), confidence: 'MEDIUM' as const, suggestionReason: 'EXACT_AMOUNT_IBAN_HISTORY' as const };
    const [hinted] = await repository.writeSuggestions(
      REALM,
      [{ ...base, transactionId: t, mreRentTerm: '2027020100', suggestionHint: 'OLDER_TERM_OPEN', olderOpenTerm: '2027010100' }],
      actor,
    );
    expect(hinted).toMatchObject({ suggestionHint: 'OLDER_TERM_OPEN', olderOpenTerm: '2027010100', confidence: 'MEDIUM' });
    const [plain] = await repository.writeSuggestions(
      REALM,
      [{ ...base, transactionId: u, mreRentTerm: '2027030100', suggestionHint: null, olderOpenTerm: null }],
      actor,
    );
    expect(plain).toMatchObject({ suggestionHint: null, olderOpenTerm: null });
  });

  it('down refused while a row carries a hint; on an empty table down, then up again', { timeout: 120_000 }, async () => {
    const t = await transaction();
    await insert(t, { hint: 'OLDER_TERM_OPEN', older: '2027010100' });
    const migration = migrations['0088_rent_suggestion_hint'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
    await expect(withMigrationLock(() => migration.down(createDatabase(pool) as never))).rejects.toThrow(/down of 0088 refused/);

    const schema = testSchemaName('rent_suggestion_hint_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const fresh = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    const columns = async () =>
      (
        await fresh.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'rent_payment_reconciliation'
             AND column_name IN ('suggestion_hint', 'older_open_term') ORDER BY column_name`,
          [schema],
        )
      ).rows.map((r) => r.column_name as string);
    const triggers = async () =>
      (
        await fresh.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'rent_payment_reconciliation_hint_frozen' AND tgrelid = $1::regclass`, [
          `"${schema}".rent_payment_reconciliation`,
        ])
      ).rows[0].n as number;
    try {
      await migrateToLatest(fresh, { migrationTableSchema: schema });
      expect(await columns()).toEqual(['older_open_term', 'suggestion_hint']);
      await withMigrationLock(() => migration.down(createDatabase(fresh) as never));
      expect(await columns()).toEqual([]);
      expect(await triggers()).toBe(0);
      await withMigrationLock(() => migration.up(createDatabase(fresh) as never));
      expect(await columns()).toEqual(['older_open_term', 'suggestion_hint']);
      expect(await triggers()).toBe(1);
    } finally {
      await fresh.end();
      // Under the migration lock: Kysely's Migrator in a parallel file introspects every schema and fails when one is
      // dropped meanwhile (migrate.ts, MIGRATION_ADVISORY_LOCK).
      await withMigrationLock(async () => {
        const drop = new pg.Client({ connectionString: databaseUrl });
        await drop.connect();
        await drop.query(`DROP SCHEMA "${schema}" CASCADE`);
        await drop.end();
      });
    }
  });
});
