import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';
import { databaseUrl, REALM, withMigrationLock } from './tax-weg.test-support.js';

/**
 * Migration 0087 (VC-X-119, api-design.md §60B rules 2, 3 and 10; Entscheidung des Projektinhabers, 2026-12-23,
 * question 1: columns on the component row with a CHECK) past the repository, each guard with its counter-check: a
 * part's four columns set exactly on a part, its rate `REMAINING_USEFUL_LIFE` and no years, the purchase columns on it
 * without `building_amount`, its cost classifications set, the foreign key to the allocation's movable part; an item
 * or a purchase with a part's column refused; `down` refused while a part is stored, then 0052's and 0054's CHECKs
 * restored verbatim; `up` again. The version row is written past its triggers and the asset reference (not what is
 * checked here). Synthetic data only.
 */
const CONSTRAINTS = [
  'depreciation_schedule_version_component_kind_check',
  'depreciation_schedule_version_component_rate_kind_check',
  'depreciation_schedule_version_component_acquisition_fields',
  'depreciation_schedule_version_component_cost_classifications',
  'depreciation_schedule_version_part_rate_kind_check',
];

describe.skipIf(databaseUrl === undefined)('migration 0087: a purchase part in a recorded version (§60B, VC-X-119)', () => {
  it(
    'the CHECKs and the foreign key with their counter-checks; down refused with a stored part, then 0052 and 0054 restored; up again',
    { timeout: 120_000 },
    async () => {
      const schema = testSchemaName('schedule_version_purchase_part_schema_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      await admin.end();
      const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
      const migration = migrations['0087_schedule_version_purchase_part'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
      const step = (name: 'up' | 'down') => withMigrationLock(() => migration[name](createDatabase(pool) as never));
      const defs = async () =>
        (
          await pool.query(
            `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE connamespace = $1::regnamespace AND conname = ANY($2) ORDER BY conname`,
            [schema, CONSTRAINTS],
          )
        ).rows;
      const columns = async () =>
        (
          await pool.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'depreciation_schedule_version_component'
             AND column_name IN ('movable_part_position', 'movable_part_amount', 'remaining_useful_life_months', 'remaining_useful_life_basis')
           ORDER BY column_name`,
            [schema],
          )
        ).rows.map((r) => r.column_name as string);
      try {
        const before = Object.fromEntries(Object.entries(migrations).filter(([name]) => name < '0087'));
        await migrateToLatest(pool, { migrationTableSchema: schema, migrations: before });
        const original = await defs();
        expect(original).toHaveLength(5);
        await migrateToLatest(pool, { migrationTableSchema: schema });
        expect(await columns()).toHaveLength(4);

        // The facts a part names: a PropertyReference, an Acquisition, a separate asset and an allocation with one part.
        const { rows } = await pool.query(
          `WITH pr AS (INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by)
                      VALUES ($1, 'aaaaaaaaaaaaaaaaaaaa0087', 'ACTIVE', 'x') RETURNING id),
              acq AS (INSERT INTO acquisition (mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator,
                        acquired_share_denominator, contract_date, created_by)
                      SELECT $1, id, 'DRAFT', 1000, 'EUR', 1, 1, '2031-05-01', 'x' FROM pr RETURNING id, property_reference_id)
         SELECT acq.id, acq.property_reference_id AS pr FROM acq`,
          [REALM],
        );
        const { id: acquisitionId, pr } = rows[0] as { id: string; pr: string };
        const kitchen = (
          await pool.query(
            `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description,
             useful_life_years, useful_life_basis, acquired_on, created_by)
           VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Küche', 10, 'x', '2027-04-20', 'x') RETURNING id`,
            [REALM, pr],
          )
        ).rows[0].id as string;
        const c = await pool.connect();
        await c.query('BEGIN');
        const allocationId = (
          await c.query(
            `INSERT INTO land_building_allocation (mre_realm_id, acquisition_id, total_allocable_amount, land_amount, building_amount, currency, method,
             review_state, effective_date, created_by) VALUES ($1, $2, 1000, 200, 300, 'EUR', 'BMF_TOOL', 'UNREVIEWED', '2031-05-01', 'x') RETURNING id`,
            [REALM, acquisitionId],
          )
        ).rows[0].id as string;
        await c.query(
          `INSERT INTO land_building_allocation_movable_part (allocation_id, mre_realm_id, position, property_reference_id, depreciation_asset_id, amount, currency,
           remaining_useful_life_months, remaining_useful_life_basis) VALUES ($1, $2, 1, $3, $4, 500, 'EUR', 54, 'x')`,
          [allocationId, REALM, pr, kitchen],
        );
        await c.query('COMMIT');
        c.release();

        await pool.query(`ALTER TABLE depreciation_schedule_version DISABLE TRIGGER USER`);
        await pool.query(`ALTER TABLE depreciation_schedule_version DROP CONSTRAINT depreciation_schedule_version_asset_fk`);
        await pool.query(`ALTER TABLE depreciation_schedule_version_component DISABLE TRIGGER USER`);
        await pool.query(`ALTER TABLE depreciation_schedule_version_part DISABLE TRIGGER USER`);
        const version = (
          await pool.query(
            `INSERT INTO depreciation_schedule_version (mre_realm_id, asset_id, property_reference_id, version_number, status, from_year, through_year, computed_on,
             calculation_version, currency, asset_type, depreciation_method, asset_review_state, asset_version, input_fingerprint, output_fingerprint, reason, recorded_by)
           VALUES ($1, $2, $3, 1, 'CURRENT', 2027, 2035, '2036-01-20', 1, 'EUR', 'SEPARATE_ASSET', 'LINEAR_7_1', 'CONFIRMED', 1, repeat('a', 64), repeat('b', 64), 'x', 'x')
           RETURNING id`,
            [REALM, kitchen, pr],
          )
        ).rows[0].id as string;

        const purchase = {
          acquisition_id: acquisitionId,
          purchase_price: '1000.00',
          counted_cost_ids: '{}',
          counted_costs_total: '0.00',
          excluded_cost_ids: '{}',
          excluded_costs_total: '0.00',
          allocation_id: allocationId,
          allocation_review_state: 'CONFIRMED',
          total_allocable_amount: '1000.00',
          cost_classification_ids: '{}',
        };
        const validPart: Record<string, unknown> = {
          kind: 'PURCHASE_PART',
          start_date: '2031-07-01',
          start_date_source: 'ECONOMIC_TRANSFER_DATE',
          start_method: 'MONTH_OF_ACQUISITION',
          start_month: '2031-07-01',
          rate_kind: 'REMAINING_USEFUL_LIFE',
          ...purchase,
          movable_part_position: 1,
          movable_part_amount: '500.00',
          remaining_useful_life_months: 54,
          remaining_useful_life_basis: 'Alter laut Rechnung (synthetisch)',
        };
        const validItem: Record<string, unknown> = {
          kind: 'CAPITALIZED_ITEM',
          start_date: '2027-04-20',
          start_date_source: 'BOOKING_DATE',
          start_method: 'MONTH_OF_DATE',
          start_month: '2027-04-01',
          rate_kind: 'USEFUL_LIFE',
          source_type: 'TRANSACTION_SPLIT',
          source_id: '00000000-0000-4000-8000-000000000087',
          classification_review_state: 'USER_CONFIRMED',
          tax_category: 'OTHER_EXPENSE',
          item_date: '2027-04-20',
          item_date_source: 'BOOKING_DATE',
          item_tax_year: 2027,
        };
        const validPurchase: Record<string, unknown> = {
          kind: 'ACQUISITION',
          start_date: '2031-07-01',
          start_date_source: 'ECONOMIC_TRANSFER_DATE',
          start_method: 'TRANSFER_DATE',
          start_month: '2031-07-01',
          rate_kind: 'BAND',
          ...purchase,
          building_amount: '300.00',
          method_consideration: 'PAID',
          method: 'LINEAR_7_4',
          method_special_depreciation: '{}',
          method_subsidies_received: false,
          method_new_building_by_conversion: false,
          method_other_special_case: false,
          method_review_state: 'CONFIRMED',
        };
        let position = 0;
        /** One component; 'accepted' or the name of the constraint that refused it. */
        const component = async (values: Record<string, unknown>) => {
          position += 1;
          const row: Record<string, unknown> = {
            version_id: version,
            mre_realm_id: REALM,
            property_reference_id: pr,
            component_id: `C:${position}`,
            position,
            basis_amount: '500.00',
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
        const fields = 'depreciation_schedule_version_component_purchase_part_fields';
        const purchaseFields = 'depreciation_schedule_version_component_acquisition_fields';

        // A part: its four columns, its rate without years, the purchase columns without building_amount, its classifications.
        for (const column of ['movable_part_position', 'movable_part_amount', 'remaining_useful_life_months', 'remaining_useful_life_basis']) {
          expect([column, await component({ ...validPart, [column]: null })]).toEqual([column, fields]);
        }
        expect(await component({ ...validPart, rate_kind: 'USEFUL_LIFE' })).toBe(fields);
        expect(await component({ ...validPart, useful_life_years: 5 })).toBe(fields);
        expect(await component({ ...validPart, building_amount: '300.00' })).toBe(purchaseFields);
        expect(await component({ ...validPart, shorter_life_review_state: 'CONFIRMED' })).toBe(purchaseFields);
        expect(await component({ ...validPart, purchase_price: null })).toBe(purchaseFields);
        expect(await component({ ...validPart, counted_cost_ids: null })).toBe(purchaseFields);
        expect(await component({ ...validPart, cost_classification_ids: null })).toBe('depreciation_schedule_version_component_cost_classifications');
        expect(await component({ ...validPart, remaining_useful_life_months: 1189 })).toBe('schedule_version_component_remaining_life_months');
        expect(await component({ ...validPart, movable_part_amount: '0.00' })).toBe('schedule_version_component_movable_part_amount');
        expect(await component({ ...validPart, movable_part_amount: '500.001' })).toBe('schedule_version_component_movable_part_amount');
        expect(await component({ ...validPart, movable_part_position: 11 })).toBe('schedule_version_component_movable_part_position');
        expect(await component({ ...validPart, remaining_useful_life_basis: '' })).toBe('schedule_version_component_remaining_life_basis');
        // The foreign key: the allocation has no part at position 2 (rule 3).
        expect(await component({ ...validPart, movable_part_position: 2 })).toBe('depreciation_schedule_version_component_movable_part_fk');
        // An item or a purchase with a part's column (mutation 5), and a part's rate on them.
        expect(await component({ ...validItem, remaining_useful_life_months: 54 })).toBe(fields);
        expect(await component({ ...validItem, rate_kind: 'REMAINING_USEFUL_LIFE' })).toBe(fields);
        expect(await component({ ...validPurchase, movable_part_position: 1 })).toBe(fields);
        expect(await component({ ...validItem, ...purchase })).toBe(purchaseFields);
        // Counter-checks: the valid part, item and purchase pass.
        expect(await component(validPart)).toBe('accepted');
        expect(await component(validItem)).toBe('accepted');
        expect(await component(validPurchase)).toBe('accepted');
        // The part row of a part takes the new rate kind.
        const partRow = (rateKind: string) =>
          pool
            .query(
              `INSERT INTO depreciation_schedule_version_part (version_id, mre_realm_id, component_id, part_key, owner_party_id, ownership_ids, share_numerator,
               share_denominator, weight_numerator, weight_denominator, basis_amount, first_month, rate_kind)
             SELECT $1, $2, component_id, 'NOT_OWNED', NULL, '{}', 2, 5, 1, 1, 500, '2031-07-01', $3 FROM depreciation_schedule_version_component
               WHERE version_id = $1 AND kind = 'PURCHASE_PART'`,
              [version, REALM, rateKind],
            )
            .then(
              () => 'accepted',
              (e: { constraint?: string }) => e.constraint ?? 'error',
            );
        expect(await partRow('REMAINING_USEFUL_LIFE_X')).toBe('depreciation_schedule_version_part_rate_kind_check');
        expect(await partRow('REMAINING_USEFUL_LIFE')).toBe('accepted');

        // down: refused while a part is stored (rule 10); nothing dropped.
        await expect(step('down')).rejects.toThrow(/0087 down refused/);
        expect(await columns()).toHaveLength(4);
        // Without one: 0052's and 0054's CHECKs back verbatim, the columns gone, the other rows untouched; up again.
        await pool.query(`DELETE FROM depreciation_schedule_version_part WHERE rate_kind = 'REMAINING_USEFUL_LIFE'`);
        await pool.query(`DELETE FROM depreciation_schedule_version_component WHERE kind = 'PURCHASE_PART'`);
        const kept = (await pool.query(`SELECT component_id, kind FROM depreciation_schedule_version_component ORDER BY component_id`)).rows;
        await step('down');
        expect(await defs()).toEqual(original);
        expect(await columns()).toEqual([]);
        expect((await pool.query(`SELECT component_id, kind FROM depreciation_schedule_version_component ORDER BY component_id`)).rows).toEqual(kept);
        await step('up');
        expect(await columns()).toHaveLength(4);
        expect(await component(validPart)).toBe('accepted');
      } finally {
        // The schema is not dropped here: vitest.global-setup.ts drops it after every file ran.
        await pool.end();
      }
    },
  );
});
