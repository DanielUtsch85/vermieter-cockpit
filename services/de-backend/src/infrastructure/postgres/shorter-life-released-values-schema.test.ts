import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';
import { databaseUrl, REALM, withMigrationLock } from './tax-weg.test-support.js';

/**
 * Migration 0084 (VC-X-111, api-design.md §59I "Amendment: the release confirms the three values", "Tests" 7) past the
 * repository, each guard with its counter-check: the released months (both or neither, `YYYY-MM`, `S <= L`, only on an
 * `ADVISOR_CONFIRMED` entry); one value per part referring to its entry with the Realm (never into another Realm), the
 * owner a Party of the same Realm, money with two decimals, `EUR`; no value without released months or on an asset not
 * `ACTIVE`; the months unchanged while values are stored; removed with the entry; a recorded version's released values
 * only beside a Stichtag; `down` refused while anything released is stored, then everything dropped; `up` again. The
 * asset and entry rows are written past their own triggers and foreign keys (they are not what is checked here).
 * Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0084: the released values of a shorter useful life (§59I Amendment, VC-X-111)', () => {
  it('the CHECKs, keys and guards with their counter-checks; down refused while released values are stored; up again', { timeout: 120_000 }, async () => {
    const schema = testSchemaName('shorter_life_released_values_schema_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    const migration = migrations['0084_shorter_life_released_values'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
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
    /** 'accepted', or the constraint, or the guard's code and the first words of its message. */
    const run = (text: string, values: unknown[] = []) =>
      pool.query(text, values).then(
        () => 'accepted',
        (e: { constraint?: string; code?: string; message?: string }) =>
          e.constraint ??
          (/ASSET_NOT_ACTIVE/.test(e.message ?? '') ? `${e.code}: not active` : /released/.test(e.message ?? '') ? `${e.code}: released` : (e.code ?? 'error')),
      );
    const OTHER = 'realm-other-0084';
    try {
      await migrateToLatest(pool, { migrationTableSchema: schema });
      // 0095 (VC-X-154, a column and a CHECK on the released months) sorts after 0084: its own down first (no forecast
      // here), not applied again.
      await withMigrationLock(() =>
        (migrations['0095_shorter_life_switch_year_forecast'] as { down: (db: never) => Promise<void> }).down(createDatabase(pool) as never),
      );
      // The asset, its entries and the parties past their own triggers and references; 0084's own guards stay on.
      for (const t of ['depreciation_asset', 'party']) await pool.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
      const own = (await pool.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = 'depreciation_asset_useful_life'::regclass AND NOT tgisinternal`)).rows.map(
        (r) => r.tgname as string,
      );
      for (const name of own.filter((n) => n !== 'depreciation_asset_useful_life_released_guard'))
        await pool.query(`ALTER TABLE depreciation_asset_useful_life DISABLE TRIGGER ${name}`);
      await pool.query(`ALTER TABLE depreciation_asset DROP CONSTRAINT depreciation_asset_property_reference_fk`);
      await pool.query(`ALTER TABLE depreciation_asset_useful_life DROP CONSTRAINT depreciation_asset_useful_life_acquisition_fk`);
      const party = async (realm: string) =>
        (
          await pool.query(
            `INSERT INTO party (mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, 'PERSON', 'Eigentümerin (synthetisch)', 'ACTIVE', 'test') RETURNING id`,
            [realm],
          )
        ).rows[0].id as string;
      const [a, b, foreign] = [await party(REALM), await party(REALM), await party(OTHER)];
      const asset = (
        await pool.query(
          `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, building_completion_year, depreciation_method, review_state, created_by)
           VALUES ($1, gen_random_uuid(), 'BUILDING', 'ACTIVE', 1990, 'LINEAR_7_4', 'CONFIRMED', 'test') RETURNING id, property_reference_id`,
          [REALM],
        )
      ).rows[0] as { id: string; property_reference_id: string };
      const entry = async (reviewState = 'ADVISOR_CONFIRMED') =>
        (
          await pool.query(
            `INSERT INTO depreciation_asset_useful_life (asset_id, mre_realm_id, property_reference_id, acquisition_id, useful_life_years, evidence_source, evidence_date,
               valuation_date, review_state)
             VALUES ($1, $2, $3, gen_random_uuid(), 30, 'Gutachten (synthetisch)', '2024-07-01', '2024-07-01', $4) RETURNING acquisition_id`,
            [asset.id, REALM, asset.property_reference_id, reviewState],
          )
        ).rows[0].acquisition_id as string;
      const months = (acquisitionId: string, s: string | null, l: string | null) =>
        run(`UPDATE depreciation_asset_useful_life SET released_switch_month = $2, released_last_month = $3 WHERE acquisition_id = $1`, [acquisitionId, s, l]);
      const value = (acquisitionId: string, partKey: string, owner: string | null, amount = '273000.00', extra: { realm?: string; currency?: string } = {}) =>
        run(
          `INSERT INTO depreciation_asset_useful_life_release_value (asset_id, acquisition_id, mre_realm_id, part_key, owner_party_id, amount, currency)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [asset.id, acquisitionId, extra.realm ?? REALM, partKey, owner, amount, extra.currency ?? 'EUR'],
        );
      const count = async () => (await pool.query(`SELECT count(*)::int AS n FROM depreciation_asset_useful_life_release_value`)).rows[0].n as number;

      // The released months: both or neither, YYYY-MM, S <= L, only on an ADVISOR_CONFIRMED entry.
      const w = await entry();
      const monthsCheck = 'depreciation_asset_useful_life_released_months';
      expect(await months(w, '2024-07', null)).toBe(monthsCheck);
      expect(await months(w, null, '2054-06')).toBe(monthsCheck);
      expect(await months(w, '2024-13', '2054-06')).toBe(monthsCheck);
      expect(await months(w, '2024-7', '2054-06')).toBe(monthsCheck);
      expect(await months(w, '2054-07', '2054-06')).toBe(monthsCheck);
      const confirmed = await entry('CONFIRMED');
      expect(await months(confirmed, '2024-07', '2054-06')).toBe('depreciation_asset_useful_life_released_state');
      expect(await months(w, '2054-06', '2054-06')).toBe('accepted');
      expect(await months(w, '2024-07', '2054-06')).toBe('accepted');
      // An entry released with months cannot be lowered while they are set (the state CHECK, counter-check above).
      expect(await run(`UPDATE depreciation_asset_useful_life SET review_state = 'CONFIRMED' WHERE acquisition_id = $1`, [w])).toBe(
        'depreciation_asset_useful_life_released_state',
      );

      // A value per part: no value of an entry without released months; the part key matches the owner.
      expect(await value(confirmed, `OWNER:${a}`, a)).toBe('23514: released');
      expect(await value(w, `OWNER:${b}`, a)).toBe('depreciation_asset_useful_life_release_value_part');
      expect(await value(w, 'NOT_OWNED', a)).toBe('depreciation_asset_useful_life_release_value_part');
      expect(await value(w, `OWNER:${a}`, null)).toBe('depreciation_asset_useful_life_release_value_part');
      // Money: two decimals at most, not negative, EUR.
      expect(await value(w, `OWNER:${a}`, a, '273000.001')).toBe('depreciation_asset_useful_life_release_value_amount_check');
      expect(await value(w, `OWNER:${a}`, a, '-0.01')).toBe('depreciation_asset_useful_life_release_value_amount_check');
      expect(await value(w, `OWNER:${a}`, a, '273000.00', { currency: 'USD' })).toBe('depreciation_asset_useful_life_release_value_currency_check');
      // The Realm: never an entry or an owner of another Realm.
      expect(await value(w, `OWNER:${a}`, a, '273000.00', { realm: OTHER })).toBe('depreciation_asset_useful_life_release_value_entry_fk');
      expect(await value(w, `OWNER:${foreign}`, foreign)).toBe('depreciation_asset_useful_life_release_value_owner_fk');
      expect(await value(w, `OWNER:${a}`, a, '273000.00', { realm: '' })).toBe('depreciation_asset_useful_life_release_value_mre_realm_id_check');
      // Counter-checks: an owner's value, a part not owned (0.00 allowed), one row per part.
      expect(await value(w, `OWNER:${a}`, a, '182000.00')).toBe('accepted');
      expect(await value(w, 'NOT_OWNED', null, '0.00')).toBe('accepted');
      expect(await value(w, `OWNER:${a}`, a, '182000.00')).toBe('depreciation_asset_useful_life_release_value_key');
      expect(await count()).toBe(2);

      // The months stay while values of their release are stored; once removed, they change.
      expect(await months(w, '2024-08', '2054-06')).toBe('23514: released');
      expect(await months(w, null, null)).toBe('23514: released');
      expect(await run(`UPDATE depreciation_asset_useful_life SET useful_life_years = 29 WHERE acquisition_id = $1`, [w])).toBe('accepted');

      // An asset not ACTIVE takes no change of its values, neither insert nor delete.
      await pool.query(`UPDATE depreciation_asset SET status = 'VOID', voided_at = now(), void_reason = 'Test (synthetisch)' WHERE id = $1`, [asset.id]);
      expect(await value(w, `OWNER:${b}`, b)).toBe('23000: not active');
      expect(await run(`DELETE FROM depreciation_asset_useful_life_release_value WHERE acquisition_id = $1`, [w])).toBe('23000: not active');
      expect(await count()).toBe(2);
      await pool.query(`UPDATE depreciation_asset SET status = 'ACTIVE', voided_at = NULL, void_reason = NULL WHERE id = $1`, [asset.id]);

      // A recorded version's released values: an object, only beside a Stichtag.
      expect(
        (await pool.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'depreciation_schedule_version_component_released_values'`))
          .rows[0].d,
      ).toMatch(/shorter_life_valuation_date IS NOT NULL.*jsonb_typeof\(shorter_life_released_values\) = 'object'/s);

      // down refused while values are stored, and while only the months are; nothing dropped.
      expect(await step('down')).toBe('23514: refused');
      expect(await count()).toBe(2);
      // Removed with the entry (ON DELETE CASCADE; the asset ACTIVE).
      expect(await run(`DELETE FROM depreciation_asset_useful_life WHERE acquisition_id = $1`, [w])).toBe('accepted');
      expect(await count()).toBe(0);
      const w2 = await entry();
      expect(await months(w2, '2024-07', '2054-06')).toBe('accepted');
      expect(await step('down')).toBe('23514: refused');
      expect(await months(w2, null, null)).toBe('accepted');
      expect(await step('down')).toBe('accepted');
      const columns = async () =>
        (
          await pool.query(
            `SELECT table_name || '.' || column_name AS c FROM information_schema.columns WHERE table_schema = $1
               AND (column_name IN ('released_switch_month', 'released_last_month', 'shorter_life_released_values')
                 OR table_name = 'depreciation_asset_useful_life_release_value' AND column_name = 'part_key') ORDER BY 1`,
            [schema],
          )
        ).rows.map((r) => r.c as string);
      expect(await columns()).toEqual([]);
      expect(await step('up')).toBe('accepted');
      expect(await columns()).toEqual([
        'depreciation_asset_useful_life.released_last_month',
        'depreciation_asset_useful_life.released_switch_month',
        'depreciation_asset_useful_life_release_value.part_key',
        'depreciation_schedule_version_component.shorter_life_released_values',
      ]);
    } finally {
      // The schema is not dropped here: another file's migration may be introspecting it at this
      // moment ("schema … does not exist"); vitest.global-setup.ts drops it after every file ran.
      await pool.end();
    }
  });
});
