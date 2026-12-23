import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { ItemLink, ItemRef } from '../../domains/depreciation/index.js';
import { createDatabase } from './database.js';
import { codeOf, databaseUrl, withMigrationLock } from './depreciation-asset.test-support.js';
import { REALM, actor, day, useSeparateAssetDatabase } from './depreciation-separate-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-101 persistence (api-design.md §59H, migration 0081): a link's role, the refusal of an addition in the year of
 * `acquiredOn` on create and amend, the role change as a difference with its AuditRecord, the guard of 0081 past the
 * repository (each with a counter-check), and `up`/`down`. Figures, names and texts are synthetic.
 */
describe.skipIf(databaseUrl === undefined)('a link’s role (§59H, migration 0081)', () => {
  const { ctx, propertyReference, capitalizedSplit, split, kitchen, created, audits } = useSeparateAssetDatabase('depreciation_item_role_test');
  const addition = (ref: ItemRef): ItemLink => ({ ...ref, role: 'ADDITION' });
  const roles = async (assetId: string) =>
    (await ctx.pool.query(`SELECT source_id, role, asset_status FROM depreciation_asset_item WHERE asset_id = $1 ORDER BY source_id`, [assetId])).rows as {
      source_id: string;
      role: string;
      asset_status: string;
    }[];

  describe('create and amend (§59H rule 4, "Refusal")', () => {
    it('refuses an ADDITION whose item lies in the year of acquiredOn; a later year is accepted and stored', async () => {
      const pr = await propertyReference();
      const kitchenItem = await capitalizedSplit(pr, '6000.00', '2027-04-28');
      const sameYear = await capitalizedSplit(pr, '900.00', '2027-09-10');
      const refused = await ctx.assets.create(kitchen(pr, [split(kitchenItem), addition(split(sameYear))]), actor);
      expect(refused).toEqual({
        kind: 'ADDITION_IN_ACQUISITION_YEAR',
        item: addition(split(sameYear)),
        decisiveDate: day('2027-09-10'),
        acquiredOn: day('2027-04-20'),
      });
      // Counter-check: the same item as acquisition cost is linked.
      expect((await ctx.assets.create(kitchen(pr, [split(sameYear)]), actor)).kind).toBe('CREATED');

      const pr2 = await propertyReference();
      const base = await capitalizedSplit(pr2, '6000.00', '2027-04-28');
      const later = await capitalizedSplit(pr2, '900.00', '2027-10-15');
      const id = await created(kitchen(pr2, [split(base)], { acquiredOn: day('2026-11-20') }));
      expect(await roles(id)).toEqual([{ source_id: base, role: 'ACQUISITION_COST', asset_status: 'ACTIVE' }]);
      const amended = await ctx.assets.amend(id, REALM, { items: [split(base), addition(split(later))] }, actor);
      expect(amended).toMatchObject({ kind: 'AMENDED', changed: true });
      expect((await roles(id)).find((r) => r.source_id === later)?.role).toBe('ADDITION');
    });

    it('amend: a role change is a difference (ROLE_CHANGED with fromRole), refused into the year of acquiredOn, and resets the review', async () => {
      const pr = await propertyReference();
      const base = await capitalizedSplit(pr, '6000.00', '2027-04-28');
      const sameYear = await capitalizedSplit(pr, '900.00', '2027-08-01');
      const id = await created(kitchen(pr, [split(base), split(sameYear)], { reviewState: 'CONFIRMED' }));
      const xminBefore = (await ctx.pool.query(`SELECT xmin::text AS x FROM depreciation_asset_item WHERE source_id = $1`, [base])).rows[0].x as string;
      expect(await ctx.assets.amend(id, REALM, { items: [split(base), addition(split(sameYear))] }, actor)).toMatchObject({
        kind: 'ADDITION_IN_ACQUISITION_YEAR',
        decisiveDate: day('2027-08-01'),
      });
      // Moved to the year before, the same item is a later addition: the role changes, the other row is not touched.
      expect(await ctx.assets.amend(id, REALM, { acquiredOn: day('2026-12-01'), items: [split(base), addition(split(sameYear))] }, actor)).toMatchObject({
        kind: 'AMENDED',
        changed: true,
        asset: { reviewState: 'UNREVIEWED' },
      });
      expect(await roles(id)).toEqual(
        [
          { source_id: base, role: 'ACQUISITION_COST', asset_status: 'ACTIVE' },
          { source_id: sameYear, role: 'ADDITION', asset_status: 'ACTIVE' },
        ].sort((a, b) => a.source_id.localeCompare(b.source_id)),
      );
      expect((await ctx.pool.query(`SELECT xmin::text AS x FROM depreciation_asset_item WHERE source_id = $1`, [base])).rows[0].x).toBe(xminBefore);
      const amendedAudit = (await audits(id)).filter((a) => a.action === 'AMENDED').at(-1);
      expect(amendedAudit?.metadata['changedItems']).toEqual([{ item: addition(split(sameYear)), change: 'ROLE_CHANGED', fromRole: 'ACQUISITION_COST' }]);
      // A role left out keeps the stored ADDITION (owner 2026-12-19, #527 point 1): no ROLE_CHANGED, no write.
      const { role: _r, ...bare } = addition(split(sameYear));
      expect(await ctx.assets.amend(id, REALM, { items: [split(base), bare], description: 'Küche (synthetisch)' }, actor)).toMatchObject({
        kind: 'AMENDED',
        changed: true,
      });
      expect((await roles(id)).find((r) => r.source_id === sameYear)?.role).toBe('ADDITION');
      expect((await audits(id)).filter((a) => a.action === 'AMENDED').at(-1)?.metadata['changedItems']).toBeUndefined();
      // A later change of acquiredOn is judged on read (rule 1), never refused here.
      expect(await ctx.assets.amend(id, REALM, { acquiredOn: day('2027-05-01') }, actor)).toMatchObject({ kind: 'AMENDED', changed: true });
      // And back: ADDITION → ACQUISITION_COST is never refused.
      expect(await ctx.assets.amend(id, REALM, { items: [split(base), split(sameYear)] }, actor)).toMatchObject({ kind: 'AMENDED', changed: true });
      expect((await roles(id)).every((r) => r.role === 'ACQUISITION_COST')).toBe(true);
    });

    it('the read gives each link its role', async () => {
      const pr = await propertyReference();
      const base = await capitalizedSplit(pr, '6000.00', '2027-04-28');
      const later = await capitalizedSplit(pr, '900.00', '2027-10-15');
      const id = await created(kitchen(pr, [split(base), addition(split(later))], { acquiredOn: day('2026-11-20') }));
      const read = await ctx.assets.find(id, REALM);
      expect(read?.asset.items.find((i) => i.sourceId === later)?.role).toBe('ADDITION');
      expect(read?.asset.items.find((i) => i.sourceId === base)?.role).toBe('ACQUISITION_COST');
    });
  });

  describe('the schema past the repository (0081)', () => {
    it('the role CHECK; only the role of an ACTIVE link changes; the void keeps the role; nothing else changes', async () => {
      const pr = await propertyReference();
      const base = await capitalizedSplit(pr, '6000.00', '2027-04-28');
      const id = await created(kitchen(pr, [split(base)]));
      const update = (set: string) => codeOf(ctx.pool.query(`UPDATE depreciation_asset_item SET ${set} WHERE asset_id = $1`, [id]));
      expect(await update(`role = 'SOMETHING'`)).toBe('23514');
      expect(await update(`role = 'ADDITION'`)).toBe('accepted');
      expect(await update(`role = 'ADDITION', created_by = 'y'`)).toBe('23000');
      expect(await update(`created_by = 'y'`)).toBe('23000');
      expect(await update(`role = 'ACQUISITION_COST'`)).toBe('accepted');
      // The void's cascade keeps the role; a role change during it is refused.
      expect(await update(`asset_status = 'VOID', role = 'ADDITION'`)).toBe('23000');
      await ctx.pool.query(`UPDATE depreciation_asset_item SET role = 'ADDITION' WHERE asset_id = $1`, [id]);
      expect((await ctx.assets.void(id, REALM, 'falsch erfasst', new Date('2027-10-30T10:00:00Z'), actor)).kind).toBe('VOIDED');
      expect(await roles(id)).toEqual([{ source_id: base, role: 'ADDITION', asset_status: 'VOID' }]);
      // A VOID link never changes its role.
      expect(await update(`role = 'ACQUISITION_COST'`)).toBe('23000');
    });

    it(
      'up and down under MIGRATION_ADVISORY_LOCK: down refused while a link is an ADDITION, then restores 0051’s guard and drops the column',
      { timeout: 120_000 },
      async () => {
        const schema = testSchemaName('depreciation_item_role_down_test');
        const admin = new pg.Client({ connectionString: databaseUrl });
        await admin.connect();
        await admin.query(`CREATE SCHEMA "${schema}"`);
        await admin.end();
        const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
        try {
          await migrateToLatest(pool, { migrationTableSchema: schema });
          const migration = migrations['0081_depreciation_asset_item_role'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
          const hasRole = async () =>
            (
              await pool.query(
                `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'depreciation_asset_item' AND column_name = 'role'`,
                [schema],
              )
            ).rows[0].n === 1;
          const { rows } = await pool.query(
            `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5ff0081', 'ACTIVE', 'x') RETURNING id`,
            [REALM],
          );
          const pr = rows[0].id as string;
          const asset = (
            await pool.query(
              `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description, useful_life_years, useful_life_basis, acquired_on, created_by)
               VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Küche', 10, 'B8', '2027-04-20', 'x') RETURNING id`,
              [REALM, pr],
            )
          ).rows[0].id as string;
          // A link without its source: the insert check of the guard is switched off for the fixture only.
          await pool.query(`ALTER TABLE depreciation_asset_item DISABLE TRIGGER USER`);
          await pool.query(
            `INSERT INTO depreciation_asset_item (asset_id, mre_realm_id, property_reference_id, source_type, source_id, source_position, asset_status, role, created_by)
             VALUES ($1, $2, $3, 'TRANSACTION_SPLIT', gen_random_uuid(), NULL, 'ACTIVE', 'ADDITION', 'x')`,
            [asset, REALM, pr],
          );
          await pool.query(`ALTER TABLE depreciation_asset_item ENABLE TRIGGER USER`);
          let refused: unknown;
          await withMigrationLock(async () => {
            refused = await migration.down(createDatabase(pool) as never).catch((e: unknown) => e);
          });
          expect(refused).toMatchObject({ code: '23514' });
          expect(await hasRole()).toBe(true);
          await pool.query(`UPDATE depreciation_asset_item SET role = 'ACQUISITION_COST' WHERE asset_id = $1`, [asset]);
          await withMigrationLock(() => migration.down(createDatabase(pool) as never));
          expect(await hasRole()).toBe(false);
          // 0051's guard again: no field of an ACTIVE link changes.
          expect(await codeOf(pool.query(`UPDATE depreciation_asset_item SET created_by = 'y' WHERE asset_id = $1`, [asset]))).toBe('23000');
          await withMigrationLock(() => migration.up(createDatabase(pool) as never));
          expect(await hasRole()).toBe(true);
          expect((await pool.query(`SELECT role FROM depreciation_asset_item WHERE asset_id = $1`, [asset])).rows).toEqual([{ role: 'ACQUISITION_COST' }]);
          expect(await codeOf(pool.query(`UPDATE depreciation_asset_item SET role = 'ADDITION' WHERE asset_id = $1`, [asset]))).toBe('accepted');
        } finally {
          await pool.end();
        }
      },
    );
  });
});
