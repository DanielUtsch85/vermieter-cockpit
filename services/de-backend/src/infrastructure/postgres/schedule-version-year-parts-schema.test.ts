import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';
import { databaseUrl, REALM, withMigrationLock } from './tax-weg.test-support.js';

/**
 * Migration 0082 (VC-X-110, api-design.md §59F "Amendment: work across a year end, and the owner's start", rule item 11)
 * past the repository, each guard with its counter-check: the year parts and the amount used set together, exactly with
 * `PERFORMANCE_YEAR_END_PROGRESS`, only on an item, 2–6 entries, the amount positive with at most two decimals; 0058's
 * performance CHECK widened to the new source (start on 31 December of the first year, the work across a year end);
 * `down` refused while a recorded version stores year parts, then 0058's CHECK restored; `up` again. The version and
 * component rows are written past their triggers and the asset reference (they are not what is checked here). Synthetic
 * data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0082: the year parts of a recorded item (§59F, VC-X-110)', () => {
  it('the CHECKs with their counter-checks; down refused with stored year parts, then 0058 restored; up again', { timeout: 120_000 }, async () => {
    const schema = testSchemaName('schedule_version_year_parts_schema_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    const migration = migrations['0082_schedule_version_year_parts'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
    const step = async (name: 'up' | 'down') => {
      let error: unknown;
      await withMigrationLock(async () => {
        error = await migration[name](createDatabase(pool) as never).then(
          () => undefined,
          (e: unknown) => e,
        );
      });
      const e = error as { code?: string; message?: string } | undefined;
      // The refusal of 0082 itself, not a CHECK of 0058 failing on the restored row (both are 23514).
      return e === undefined ? 'accepted' : /stores the year parts of an item/.test(e.message ?? '') ? `${e.code}: refused` : (e.code ?? 'error');
    };
    const columns = async () =>
      (
        await pool.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'depreciation_schedule_version_component'
             AND column_name IN ('item_year_parts', 'item_amount_used') ORDER BY column_name`,
          [schema],
        )
      ).rows.map((r) => r.column_name as string);
    try {
      await migrateToLatest(pool, { migrationTableSchema: schema });
      await pool.query(`ALTER TABLE depreciation_schedule_version DISABLE TRIGGER USER`);
      await pool.query(`ALTER TABLE depreciation_schedule_version DROP CONSTRAINT depreciation_schedule_version_asset_fk`);
      await pool.query(`ALTER TABLE depreciation_schedule_version_component DISABLE TRIGGER USER`);
      const version = (
        await pool.query(
          `INSERT INTO depreciation_schedule_version (mre_realm_id, asset_id, property_reference_id, version_number, status, from_year, through_year, computed_on,
             calculation_version, currency, asset_type, depreciation_method, asset_review_state, asset_version, input_fingerprint, output_fingerprint, reason, recorded_by)
           VALUES ($1, gen_random_uuid(), gen_random_uuid(), 1, 'CURRENT', 2027, 2028, '2029-01-20', 1, 'EUR', 'BUILDING', 'LINEAR_7_4', 'CONFIRMED', 1, repeat('a', 64), repeat('b', 64), 'x', 'x')
           RETURNING id, property_reference_id`,
          [REALM],
        )
      ).rows[0] as { id: string; property_reference_id: string };
      const twoYears = JSON.stringify([
        { year: 2027, through: '2027-12-31', shareNumerator: '2', shareDenominator: '5' },
        { year: 2028, through: '2028-03-31', shareNumerator: '3', shareDenominator: '5' },
      ]);
      const valid: Record<string, unknown> = {
        start_date: '2027-12-31',
        start_date_source: 'PERFORMANCE_YEAR_END_PROGRESS',
        item_performed_from: '2027-10-01',
        item_performed_until: '2028-03-31',
        item_year_parts: twoYears,
        item_amount_used: '35700.00',
      };
      let position = 0;
      /** One item component; 'accepted' or the name of the CHECK that refused it. */
      const component = async (values: Record<string, unknown>) => {
        position += 1;
        const row: Record<string, unknown> = {
          version_id: version.id,
          mre_realm_id: REALM,
          property_reference_id: version.property_reference_id,
          component_id: `TRANSACTION_SPLIT:c${position}`,
          kind: 'CAPITALIZED_ITEM',
          position,
          basis_amount: '35700.00',
          start_method: 'START_OF_YEAR',
          start_month: '2027-01-01',
          rate_kind: 'BAND',
          source_type: 'TRANSACTION_SPLIT',
          source_id: '00000000-0000-4000-8000-000000000082',
          classification_review_state: 'USER_CONFIRMED',
          tax_category: 'MAINTENANCE',
          item_date: '2028-04-15',
          item_date_source: 'BOOKING_DATE',
          item_tax_year: 2028,
          ...values,
        };
        const names = Object.keys(row);
        return pool
          .query(
            `INSERT INTO depreciation_schedule_version_component (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
            Object.values(row),
          )
          .then(
            () => 'accepted',
            (e: { constraint?: string; code?: string }) => e.constraint ?? e.code ?? 'error',
          );
      };
      const yearParts = 'depreciation_schedule_version_component_year_parts';
      const performance = 'depreciation_schedule_version_component_performance';
      const array = (n: number) =>
        JSON.stringify(
          Array.from({ length: n }, (_, i) => ({ year: 2027 + i, through: `${2027 + i}-12-31`, shareNumerator: '1', shareDenominator: String(n) })),
        );

      // The year parts and the amount used: together, exactly with the new source, 2–6 entries, the amount > 0 with two decimals.
      expect(await component({ ...valid, item_amount_used: null })).toBe(yearParts);
      expect(await component({ ...valid, item_year_parts: null })).toBe(yearParts);
      expect(await component({ ...valid, item_year_parts: null, item_amount_used: null })).toBe(yearParts);
      expect(await component({ ...valid, start_date: '2028-03-31', start_date_source: 'PERFORMANCE_UNTIL' })).toBe(yearParts);
      expect(await component({ ...valid, item_year_parts: array(1) })).toBe(yearParts);
      expect(await component({ ...valid, item_year_parts: array(7) })).toBe(yearParts);
      expect(await component({ ...valid, item_year_parts: JSON.stringify({ year: 2027 }) })).toBe(yearParts);
      expect(await component({ ...valid, item_amount_used: '0' })).toBe(yearParts);
      expect(await component({ ...valid, item_amount_used: '-35700.00' })).toBe(yearParts);
      expect(await component({ ...valid, item_amount_used: '35700.001' })).toBe(yearParts);
      // The widened performance CHECK: the start on 31 December of the first year, the work across a year end, with its period.
      expect(await component({ ...valid, start_date: '2027-12-30' })).toBe(performance);
      expect(await component({ ...valid, start_date: '2028-12-31', item_performed_from: '2028-01-10' })).toBe(performance);
      expect(await component({ ...valid, item_performed_from: null, item_performed_until: null })).toBe(performance);
      // Counter-checks: the valid row, six years, and 0058's PERFORMANCE_UNTIL item unchanged.
      expect(await component(valid)).toBe('accepted');
      expect(await component({ ...valid, item_year_parts: array(6), item_performed_until: '2032-06-30' })).toBe('accepted');
      const untilItem = {
        start_date: '2028-03-31',
        start_date_source: 'PERFORMANCE_UNTIL',
        item_performed_from: '2028-01-10',
        item_performed_until: '2028-03-31',
      };
      expect(await component(untilItem)).toBe('accepted');
      expect(await component({ ...untilItem, start_date: '2028-03-30' })).toBe(performance);

      // down refused while a recorded version stores year parts; nothing dropped.
      expect(await step('down')).toBe('23514: refused');
      expect(await columns()).toEqual(['item_amount_used', 'item_year_parts']);
      expect((await pool.query(`SELECT count(*)::int AS n FROM depreciation_schedule_version_component WHERE item_year_parts IS NOT NULL`)).rows[0].n).toBe(2);
      await pool.query(`DELETE FROM depreciation_schedule_version_component WHERE item_year_parts IS NOT NULL`);
      expect(await step('down')).toBe('accepted');
      expect(await columns()).toEqual([]);
      // 0058's CHECK again: only PERFORMANCE_UNTIL carries a period; the PERFORMANCE_UNTIL row is kept.
      const { item_year_parts: _p, item_amount_used: _a, ...valid0058 } = valid;
      expect(await component(valid0058)).toBe(performance);
      expect(await component(untilItem)).toBe('accepted');
      expect((await pool.query(`SELECT count(*)::int AS n FROM depreciation_schedule_version_component`)).rows[0].n).toBe(2);
      // up again: the year parts are accepted once more.
      expect(await step('up')).toBe('accepted');
      expect(await columns()).toEqual(['item_amount_used', 'item_year_parts']);
      expect(await component(valid)).toBe('accepted');
    } finally {
      await pool.end();
    }
  });
});
