import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { DeclaredAfa } from '../../domains/depreciation/index.js';
import { createDatabase } from './database.js';
import { REALM, actor, codeOf, databaseUrl, day, eur, evidence, useDepreciationAssetDatabase, withMigrationLock } from './depreciation-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0097 (VC-X-160, api-design.md §59K rule 5 and "Tests the implementation needs" 7; Entscheidung des
 * Projektinhabers, 2026-12-29) past the repository, each guard with its counter-check: 0080's guard of the declared AfA
 * also accepts one on an entry from the start (Stichtag and document in the contract year) whose first open year lies
 * after its contract year; without a first open year, or with one in the contract year, it is still refused; the rest of
 * the guard is 0080's. `down` refused while such a declared AfA exists, else 0080's function restored verbatim (compared
 * with a schema migrated without 0097); `up` again. Then the command (`422 DECLARED_AFA_NOT_APPLICABLE` narrowed the
 * same way). Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0097: a declared AfA on an entry from the start with closed years (§59K)', () => {
  const { ctx, propertyReference, party, acquisition, insertAsset, insertLife, life, building } = useDepreciationAssetDatabase('declared_afa_from_start_test');
  /** The fixture's Acquisition is contracted 2026-03-01; the entry's Stichtag and document lie in 2026 (from the start). */
  const fixture = async () => {
    const pr = await propertyReference();
    const acquisitionId = await acquisition(pr);
    const assetId = (await insertAsset({ property_reference_id: pr })).rows[0].id as string;
    const owner = await party('Käuferin A');
    return { pr, acquisitionId, assetId, owner };
  };
  const row = (partyId: string) => ({ partyId, throughYear: 2026, amount: '4500.00', evidenceReference: 'Steuerbescheid 2026 (synthetisch)' });
  const entry = (f: Awaited<ReturnType<typeof fixture>>, values: Record<string, unknown>) =>
    codeOf(
      insertLife({
        asset_id: f.assetId,
        property_reference_id: f.pr,
        acquisition_id: f.acquisitionId,
        evidence_date: '2026-06-15',
        valuation_date: '2026-06-15',
        declared_afa: JSON.stringify([row(f.owner)]),
        ...values,
      }),
    );

  it('the widened guard: from the start with a first open year after the contract year accepted; without one or in the contract year refused', async () => {
    const f = await fixture();
    expect(await entry(f, { first_open_year: 2027 })).toBe('accepted');
    // Counter-checks: without a first open year, and with one in the contract year, still refused (0080's case).
    expect(await entry(await fixture(), { first_open_year: null })).toBe('23514');
    expect(await entry(await fixture(), { first_open_year: 2026 })).toBe('23514');
    // A first open year before the contract year is no closed year after it either.
    expect(await entry(await fixture(), { first_open_year: 2025 })).toBe('23514');
    // The rest of the guard is 0080's: a negative amount and a foreign Party still refused on the accepted case.
    const g = await fixture();
    expect(await entry(g, { first_open_year: 2027, declared_afa: JSON.stringify([{ ...row(g.owner), amount: '-1.00' }]) })).toBe('23514');
    const h = await fixture();
    expect(await entry(h, { first_open_year: 2027, declared_afa: JSON.stringify([row('00000000-0000-4000-8000-000000000000')]) })).toBe('23503');
    // An entry without a declared AfA needs none of this (counter-check of the early return).
    expect(await entry(await fixture(), { first_open_year: null, declared_afa: '[]' })).toBe('accepted');
  });

  it(
    'down refused while a declared AfA only the widened guard allows exists; else 0080’s function restored verbatim; up again',
    { timeout: 120_000 },
    async () => {
      const schema = testSchemaName('declared_afa_from_start_down_test');
      const beforeSchema = testSchemaName('declared_afa_from_start_before_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      await admin.query(`CREATE SCHEMA "${beforeSchema}"`);
      await admin.end();
      const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
      const before = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${beforeSchema}`, max: 2 });
      const migration = migrations['0097_shorter_life_declared_afa_from_start'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
      const step = async (name: 'up' | 'down') => {
        let error: unknown;
        await withMigrationLock(async () => {
          error = await migration[name](createDatabase(pool) as never).then(
            () => undefined,
            (e: unknown) => e,
          );
        });
        const e = error as { code?: string; message?: string } | undefined;
        return e === undefined ? 'accepted' : /would refuse it/.test(e.message ?? '') ? `${e.code}: refused` : (e.code ?? 'error');
      };
      const prosrc = async (p: pg.Pool, s: string) =>
        (
          await p.query(`SELECT prosrc FROM pg_proc WHERE proname = 'depreciation_asset_useful_life_declared_afa' AND pronamespace = $1::regnamespace`, [s])
        ).rows.map((r) => r.prosrc as string);
      try {
        await migrateToLatest(pool, { migrationTableSchema: schema });
        // 0080's schema for the comparison: every migration but 0097.
        await migrateToLatest(before, {
          migrationTableSchema: beforeSchema,
          migrations: Object.fromEntries(Object.entries(migrations).filter(([n]) => n !== '0097_shorter_life_declared_afa_from_start')),
        });
        const of0080 = await prosrc(before, beforeSchema);
        const widened = await prosrc(pool, schema);
        expect(of0080).toHaveLength(1);
        expect(widened).not.toEqual(of0080);
        const ownerId = (
          await pool.query(
            `INSERT INTO party (mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, 'PERSON', 'Käuferin A', 'ACTIVE', 'x') RETURNING id`,
            [REALM],
          )
        ).rows[0].id as string;
        await pool.query(
          `WITH pr AS (INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by)
                      VALUES ($1, 'aaaaaaaaaaaaaaaaaaaa0097', 'ACTIVE', 'x') RETURNING id),
              acq AS (INSERT INTO acquisition (mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator,
                        acquired_share_denominator, contract_date, created_by)
                      SELECT $1, id, 'DRAFT', 1000, 'EUR', 1, 1, '2015-02-10', 'x' FROM pr RETURNING id, property_reference_id),
              asset AS (INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state,
                        building_completion_year, created_by)
                      SELECT $1, property_reference_id, 'BUILDING', 'ACTIVE', 'LINEAR_7_4', 'CONFIRMED', 1965, 'x' FROM acq RETURNING id, property_reference_id)
         INSERT INTO depreciation_asset_useful_life (asset_id, mre_realm_id, property_reference_id, acquisition_id, useful_life_years, evidence_source,
           evidence_date, valuation_date, review_state, first_open_year, declared_afa)
         SELECT asset.id, $1, asset.property_reference_id, acq.id, 30, 'Gutachten (synthetisch)', '2015-04-01', '2015-04-01', 'CONFIRMED', 2023, $2::jsonb FROM asset, acq`,
          [REALM, JSON.stringify([{ ...row(ownerId), throughYear: 2022, amount: '46500.00' }])],
        );
        // Such a declared AfA: down refused, the function unchanged.
        expect(await step('down')).toBe('23514: refused');
        expect(await prosrc(pool, schema)).toEqual(widened);
        // Counter-check: without it, down passes and restores 0080's function verbatim.
        await pool.query(`UPDATE depreciation_asset_useful_life SET declared_afa = '[]'::jsonb`);
        expect(await step('down')).toBe('accepted');
        expect(await prosrc(pool, schema)).toEqual(of0080);
        // 0080's guard is in force again: the same declared AfA refused.
        const stated = pool.query(`UPDATE depreciation_asset_useful_life SET declared_afa = $1::jsonb`, [
          JSON.stringify([{ ...row(ownerId), throughYear: 2022, amount: '46500.00' }]),
        ]);
        expect(
          await stated.then(
            () => 'accepted',
            (e: { code?: string }) => e.code,
          ),
        ).toBe('23514');
        // up again: the widened guard back, the declared AfA accepted; the row's other values untouched.
        expect(await step('up')).toBe('accepted');
        expect(await prosrc(pool, schema)).toEqual(widened);
        await pool.query(`UPDATE depreciation_asset_useful_life SET declared_afa = $1::jsonb`, [
          JSON.stringify([{ ...row(ownerId), throughYear: 2022, amount: '46500.00' }]),
        ]);
        expect((await pool.query(`SELECT first_open_year, valuation_date::text AS v FROM depreciation_asset_useful_life`)).rows).toEqual([
          { first_open_year: 2023, v: '2015-04-01' },
        ]);
      } finally {
        // The schemas are not dropped here: vitest.global-setup.ts drops them after every file ran.
        await pool.end();
        await before.end();
      }
    },
  );

  describe('the command (§59K rule 5: DECLARED_AFA_NOT_APPLICABLE narrowed)', () => {
    const fromStart = { ...evidence, date: day('2026-06-15'), valuationDate: day('2026-06-15') };
    const declaredOf = (partyId: string): DeclaredAfa => ({
      partyId,
      throughYear: 2026,
      amount: eur('4500.00'),
      evidenceReference: 'Steuerbescheid 2026 (synthetisch)',
    });

    it('create accepts a declared AfA on an entry from the start with a first open year after the contract year; refuses it without one or in the contract year', async () => {
      const create = async (firstOpenYear: number | null) => {
        const pr = await propertyReference();
        const acquisitionId = await acquisition(pr);
        const owner = await party('Käuferin A');
        return ctx.assets.create(
          building(pr, { shorterUsefulLives: [life(acquisitionId, { evidence: fromStart, declaredAfa: [declaredOf(owner)], firstOpenYear })] }),
          actor,
        );
      };
      const max = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 4)) + 1;
      expect((await create(Math.min(2027, max))).kind).toBe('CREATED');
      expect((await create(null)).kind).toBe('DECLARED_AFA_NOT_APPLICABLE');
      expect((await create(2026)).kind).toBe('DECLARED_AFA_NOT_APPLICABLE');
    });
  });
});
