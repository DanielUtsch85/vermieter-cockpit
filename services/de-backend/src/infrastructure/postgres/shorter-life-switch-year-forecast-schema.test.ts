import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';
import { databaseUrl, REALM, withMigrationLock } from './tax-weg.test-support.js';

/**
 * Migration 0095 (VC-X-154, api-design.md §59I "Amendment: the release also confirms the forecast for the switch year",
 * "Tests") past the repository, each guard with its counter-check: the forecast is `NULL` or `true`, `true` only with
 * the released months; released months without it stay allowed (a release from before, no backfill); `down` refused
 * while a forecast is stored, then the column and its CHECK dropped; `up`, `down`, `up` again. The asset and entry rows
 * are written past their own triggers and foreign keys (they are not what is checked here). Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0095: the forecast for the switch year (§59I Amendment, VC-X-154)', () => {
  it('the CHECK with its counter-checks; a release from before stays; down refused while a forecast is stored; up again', { timeout: 120_000 }, async () => {
    const schema = testSchemaName('shorter_life_switch_year_forecast_schema_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    const migration = migrations['0095_shorter_life_switch_year_forecast'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
    const step = async (name: 'up' | 'down') => {
      let error: unknown;
      await withMigrationLock(async () => {
        error = await migration[name](createDatabase(pool) as never).then(
          () => undefined,
          (e: unknown) => e,
        );
      });
      const e = error as { code?: string; message?: string } | undefined;
      return e === undefined ? 'accepted' : /never dropped silently/.test(e.message ?? '') ? `${e.code}: refused` : (e.code ?? 'error');
    };
    const run = (text: string, values: unknown[] = []) =>
      pool.query(text, values).then(
        () => 'accepted',
        (e: { constraint?: string; code?: string }) => e.constraint ?? e.code ?? 'error',
      );
    const columns = async () =>
      (
        await pool.query(
          `SELECT column_name AS c FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'depreciation_asset_useful_life'
             AND column_name = 'released_switch_year_forecast'`,
          [schema],
        )
      ).rows.map((r) => r.c as string);
    try {
      await migrateToLatest(pool, { migrationTableSchema: schema });
      for (const t of ['depreciation_asset']) await pool.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
      const own = (await pool.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = 'depreciation_asset_useful_life'::regclass AND NOT tgisinternal`)).rows.map(
        (r) => r.tgname as string,
      );
      for (const name of own) await pool.query(`ALTER TABLE depreciation_asset_useful_life DISABLE TRIGGER ${name}`);
      await pool.query(`ALTER TABLE depreciation_asset DROP CONSTRAINT depreciation_asset_property_reference_fk`);
      await pool.query(`ALTER TABLE depreciation_asset_useful_life DROP CONSTRAINT depreciation_asset_useful_life_acquisition_fk`);
      const asset = (
        await pool.query(
          `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, building_completion_year, depreciation_method, review_state, created_by)
           VALUES ($1, gen_random_uuid(), 'BUILDING', 'ACTIVE', 1990, 'LINEAR_7_4', 'CONFIRMED', 'test') RETURNING id, property_reference_id`,
          [REALM],
        )
      ).rows[0] as { id: string; property_reference_id: string };
      const entry = async () =>
        (
          await pool.query(
            `INSERT INTO depreciation_asset_useful_life (asset_id, mre_realm_id, property_reference_id, acquisition_id, useful_life_years, evidence_source, evidence_date,
               valuation_date, review_state)
             VALUES ($1, $2, $3, gen_random_uuid(), 30, 'Gutachten (synthetisch)', '2024-07-01', '2024-07-01', 'ADVISOR_CONFIRMED') RETURNING acquisition_id`,
            [asset.id, REALM, asset.property_reference_id],
          )
        ).rows[0].acquisition_id as string;
      const set = (acquisitionId: string, s: string | null, l: string | null, forecast: boolean | null) =>
        run(
          `UPDATE depreciation_asset_useful_life SET released_switch_month = $2, released_last_month = $3, released_switch_year_forecast = $4 WHERE acquisition_id = $1`,
          [acquisitionId, s, l, forecast],
        );
      const check = 'depreciation_asset_useful_life_released_forecast';

      // The forecast only together with the released months, and only true.
      const w = await entry();
      expect(await set(w, null, null, true)).toBe(check);
      expect(await set(w, '2024-07', '2054-06', false)).toBe(check);
      // Counter-checks: released with the forecast; a release from before (months, no forecast); nothing released.
      expect(await set(w, '2024-07', '2054-06', true)).toBe('accepted');
      const legacy = await entry();
      expect(await set(legacy, '2024-07', '2054-06', null)).toBe('accepted');
      expect(await set(legacy, null, null, null)).toBe('accepted');
      // The months cannot go while the forecast stands (the CHECK, counter-check above).
      expect(await set(w, null, null, true)).toBe(check);

      // down refused while a forecast is stored; nothing dropped. A release from before does not hold it.
      expect(await set(legacy, '2024-07', '2054-06', null)).toBe('accepted');
      expect(await step('down')).toBe('23514: refused');
      expect(await columns()).toEqual(['released_switch_year_forecast']);
      expect(await set(w, '2024-07', '2054-06', null)).toBe('accepted');
      expect(await step('down')).toBe('accepted');
      expect(await columns()).toEqual([]);
      expect(
        (await pool.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conname = $1 AND connamespace = $2::regnamespace`, [check, schema])).rows[0].n,
      ).toBe(0);
      // The release from before is untouched by down and up (no backfill).
      expect(await step('up')).toBe('accepted');
      expect(await columns()).toEqual(['released_switch_year_forecast']);
      expect(
        (
          await pool.query(`SELECT released_switch_month, released_switch_year_forecast FROM depreciation_asset_useful_life WHERE acquisition_id = $1`, [
            legacy,
          ])
        ).rows[0],
      ).toEqual({ released_switch_month: '2024-07', released_switch_year_forecast: null });
      expect(await set(w, null, null, true)).toBe(check);
      expect(await step('down')).toBe('accepted');
      expect(await step('up')).toBe('accepted');
    } finally {
      // The schema is not dropped here: another file's migration may be introspecting it at this
      // moment ("schema … does not exist"); vitest.global-setup.ts drops it after every file ran.
      await pool.end();
    }
  });
});
