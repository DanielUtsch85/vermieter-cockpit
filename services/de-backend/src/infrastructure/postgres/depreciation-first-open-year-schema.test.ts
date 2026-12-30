import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { DeclaredAfa } from '../../domains/depreciation/index.js';
import { createDatabase } from './database.js';
import {
  OTHER_REALM,
  REALM,
  actor,
  codeOf,
  databaseUrl,
  day,
  eur,
  evidence,
  useDepreciationAssetDatabase,
  withMigrationLock,
} from './depreciation-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0080 (VC-X-102, api-design.md §59I; Entscheidung des Projektinhabers, 2026-12-15) past the repository, each
 * guard with its counter-check: the entry's first open year (`first_open_year`, a plain year 1900–2999 or none), the
 * relaxed guard of 0061 (a declared AfA on an entry whose document lies after its contract year), the version
 * component's two new columns only beside a Stichtag; up and down. Then the repository: the round trip, the review state
 * reset by a change, the AuditRecord, `FIRST_OPEN_YEAR_OUT_OF_RANGE` (contract year .. current year + 1). Synthetic.
 */
describe.skipIf(databaseUrl === undefined)('migration 0080: the first open year of a shorter-life entry (§59I)', () => {
  const { ctx, propertyReference, party, acquisition, insertAsset, insertLife, life, building, created, audit } =
    useDepreciationAssetDatabase('first_open_year_test');
  /** The fixture's Acquisition is contracted 2026-03-01. */
  const fixture = async () => {
    const pr = await propertyReference();
    const acquisitionId = await acquisition(pr);
    const assetId = (await insertAsset({ property_reference_id: pr })).rows[0].id as string;
    const owner = await party('Käuferin A');
    return { pr, acquisitionId, assetId, owner };
  };
  const entry = (f: Awaited<ReturnType<typeof fixture>>, values: Record<string, unknown> = {}) =>
    codeOf(
      insertLife({
        asset_id: f.assetId,
        property_reference_id: f.pr,
        acquisition_id: f.acquisitionId,
        evidence_date: '2026-06-15',
        valuation_date: '2026-06-15',
        ...values,
      }),
    );
  const row = (partyId: string) => ({ partyId, throughYear: 2026, amount: '1526.40', evidenceReference: 'Steuerbescheid 2026 (synthetisch)' });

  it('first_open_year: none or 1900–2999 accepted; 1899 and 3000 refused (23514)', async () => {
    for (const [value, code] of [
      [null, 'accepted'],
      [1900, 'accepted'],
      [2999, 'accepted'],
      [1899, '23514'],
      [3000, '23514'],
    ] as const) {
      expect(await entry(await fixture(), { first_open_year: value })).toBe(code);
    }
  });

  it('0061’s guard relaxed: a declared AfA on an early Stichtag with a document after the contract year accepted; both in the contract year still refused', async () => {
    const f = await fixture();
    expect(await entry(f, { evidence_date: '2026-12-31', valuation_date: '2026-06-15', declared_afa: JSON.stringify([row(f.owner)]) })).toBe('23514');
    const g = await fixture();
    expect(await entry(g, { evidence_date: '2027-03-01', valuation_date: '2026-06-15', declared_afa: JSON.stringify([row(g.owner)]) })).toBe('accepted');
    // Counter-check: the rest of the guard is unchanged (a negative amount still refused on the late document).
    const h = await fixture();
    expect(
      await entry(h, { evidence_date: '2027-03-01', valuation_date: '2026-06-15', declared_afa: JSON.stringify([{ ...row(h.owner), amount: '-1.00' }]) }),
    ).toBe('23514');
  });

  it(
    'up adds the columns without a value, refuses with a recorded version; down refuses while a first open year or a late-document declared AfA is stated',
    { timeout: 120_000 },
    async () => {
      const schema = testSchemaName('first_open_year_down_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      await admin.end();
      const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
      const migration = migrations['0080_shorter_life_first_open_year'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
      const failure = async (step: 'up' | 'down') => {
        let error: unknown;
        await withMigrationLock(async () => {
          error = await migration[step](createDatabase(pool) as never).then(
            () => undefined,
            (e: unknown) => e,
          );
        });
        return (error as { code?: string } | undefined)?.code;
      };
      const run = (step: 'up' | 'down') => withMigrationLock(() => migration[step](createDatabase(pool) as never));
      try {
        await migrateToLatest(pool, { migrationTableSchema: schema });
        // 0097 (VC-X-160, this guard widened again) sorts after 0080: its own down first (no declared AfA of an entry from
        // the start here), not applied again.
        await withMigrationLock(() =>
          (migrations['0097_shorter_life_declared_afa_from_start'] as { down: (db: never) => Promise<void> }).down(createDatabase(pool) as never),
        );
        await run('down');
        const ownerId = (
          await pool.query(
            `INSERT INTO party (mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, 'PERSON', 'Käuferin A', 'ACTIVE', 'x') RETURNING id`,
            [REALM],
          )
        ).rows[0].id as string;
        await pool.query(
          `WITH pr AS (INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by)
                        VALUES ($1, 'aaaaaaaaaaaaaaaaaaaa0080', 'ACTIVE', 'x') RETURNING id),
                acq AS (INSERT INTO acquisition (mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator,
                          acquired_share_denominator, contract_date, created_by)
                        SELECT $1, id, 'DRAFT', 1000, 'EUR', 1, 1, '2024-02-10', 'x' FROM pr RETURNING id, property_reference_id),
                asset AS (INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state,
                          building_completion_year, created_by)
                        SELECT $1, property_reference_id, 'BUILDING', 'ACTIVE', 'LINEAR_7_4', 'CONFIRMED', 1965, 'x' FROM acq RETURNING id, property_reference_id)
           INSERT INTO depreciation_asset_useful_life (asset_id, mre_realm_id, property_reference_id, acquisition_id, useful_life_years, evidence_source,
             evidence_date, valuation_date, review_state)
           SELECT asset.id, $1, asset.property_reference_id, acq.id, 33, 'Gutachten (synthetisch)', '2027-06-15', '2024-05-20', 'CONFIRMED' FROM asset, acq`,
          [REALM],
        );
        await run('up');
        expect((await pool.query(`SELECT first_open_year FROM depreciation_asset_useful_life`)).rows).toEqual([{ first_open_year: null }]);
        // A stated first open year: down refused, nothing dropped; counter-check: without it, down passes.
        await pool.query(`UPDATE depreciation_asset_useful_life SET first_open_year = 2026`);
        expect(await failure('down')).toBe('23514');
        await pool.query(`UPDATE depreciation_asset_useful_life SET first_open_year = NULL`);
        // A declared AfA only the relaxed guard allows (early Stichtag, late document): down refused too.
        await pool.query(`UPDATE depreciation_asset_useful_life SET declared_afa = $1::jsonb`, [JSON.stringify([row(ownerId)])]);
        expect(await failure('down')).toBe('23514');
        await pool.query(`UPDATE depreciation_asset_useful_life SET declared_afa = '[]'::jsonb`);
        await run('down');
        expect(
          (await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND column_name = 'first_open_year'`, [schema]))
            .rows[0].n,
        ).toBe(0);
        await pool.query(`ALTER TABLE depreciation_schedule_version DISABLE TRIGGER USER`);
        await pool.query(`ALTER TABLE depreciation_schedule_version DROP CONSTRAINT depreciation_schedule_version_asset_fk`);
        await pool.query(
          `INSERT INTO depreciation_schedule_version (mre_realm_id, asset_id, property_reference_id, version_number, status, from_year, through_year, computed_on,
           calculation_version, currency, asset_type, depreciation_method, asset_review_state, asset_version, input_fingerprint, output_fingerprint, reason, recorded_by)
         VALUES ($1, gen_random_uuid(), gen_random_uuid(), 1, 'CURRENT', 2026, 2026, '2028-01-20', 1, 'EUR', 'BUILDING', 'LINEAR_7_4', 'CONFIRMED', 1, repeat('a', 64), repeat('b', 64), 'x', 'x')`,
          [REALM],
        );
        expect(await failure('up')).toBe('23514');
        // Counter-check: without the version row, up passes.
        await pool.query(`DELETE FROM depreciation_schedule_version`);
        await run('up');
      } finally {
        await pool.end();
      }
    },
  );

  describe('the repository (create, amend, refusals)', () => {
    const lateEvidence = { ...evidence, date: day('2027-06-15'), valuationDate: day('2027-05-20') };
    const declaredOf = (partyId: string): DeclaredAfa => ({
      partyId,
      throughYear: 2026,
      amount: eur('1526.40'),
      evidenceReference: 'Steuerbescheid 2026 (synthetisch)',
    });

    it('create stores the first open year and reads it back; an amend changing it resets the review state and names it in the AuditRecord', async () => {
      const pr = await propertyReference();
      const acquisitionId = await acquisition(pr);
      const asset = await created(
        building(pr, { shorterUsefulLives: [life(acquisitionId, { evidence: lateEvidence, reviewState: 'CONFIRMED', firstOpenYear: 2026 })] }),
      );
      expect((await ctx.assets.find(asset.id, REALM))?.asset.shorterUsefulLives[0]?.firstOpenYear).toBe(2026);
      const amended = await ctx.assets.amend(
        asset.id,
        REALM,
        { shorterUsefulLives: [{ acquisitionId, usefulLifeYears: 30, evidence: lateEvidence, firstOpenYear: 2027 }] },
        actor,
      );
      expect(amended.kind).toBe('AMENDED');
      const after = (await ctx.assets.find(asset.id, REALM))?.asset.shorterUsefulLives[0];
      expect([after?.firstOpenYear, after?.reviewState]).toEqual([2027, 'UNREVIEWED']);
      const records = await audit(asset.id);
      const change = (records[1]?.metadata['changedEntries'] as { from: { firstOpenYear: unknown }; to: { firstOpenYear: unknown } }[])[0];
      expect([change?.from.firstOpenYear, change?.to.firstOpenYear]).toEqual([2026, 2027]);
    });

    it('FIRST_OPEN_YEAR_OUT_OF_RANGE before the contract year and after the current year + 1; the bounds accepted; nothing written; another Realm NOT_FOUND first', async () => {
      const pr = await propertyReference();
      const acquisitionId = await acquisition(pr);
      const max = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 4)) + 1;
      const count = async () => (await ctx.pool.query(`SELECT count(*)::int AS n FROM depreciation_asset WHERE property_reference_id = $1`, [pr])).rows[0].n;
      const create = (firstOpenYear: number) =>
        ctx.assets.create(building(pr, { shorterUsefulLives: [life(acquisitionId, { evidence: lateEvidence, firstOpenYear })] }), actor);
      expect(await create(2025)).toEqual({ kind: 'FIRST_OPEN_YEAR_OUT_OF_RANGE', index: 0, acquisitionId, firstOpenYear: 2025, min: 2026, max });
      expect(await create(max + 1)).toEqual({ kind: 'FIRST_OPEN_YEAR_OUT_OF_RANGE', index: 0, acquisitionId, firstOpenYear: max + 1, min: 2026, max });
      expect(await count()).toBe(0);
      const asset = (await create(2026)) as { kind: string; asset: { id: string } };
      expect(asset.kind).toBe('CREATED');
      expect((await ctx.assets.amend(asset.asset.id, OTHER_REALM, { shorterUsefulLives: [] }, actor)).kind).toBe('NOT_FOUND');
      const amend = (firstOpenYear: number) =>
        ctx.assets.amend(asset.asset.id, REALM, { shorterUsefulLives: [{ acquisitionId, usefulLifeYears: 30, evidence: lateEvidence, firstOpenYear }] }, actor);
      expect((await amend(max + 1)).kind).toBe('FIRST_OPEN_YEAR_OUT_OF_RANGE');
      expect((await amend(max)).kind).toBe('AMENDED');
    });

    it('§59I rule 2: a declared AfA on an early Stichtag with a late document is accepted by the command (DECLARED_AFA_NOT_APPLICABLE no more)', async () => {
      const pr = await propertyReference();
      const acquisitionId = await acquisition(pr);
      const owner = await party('Käuferin A');
      const lateDocument = { ...evidence, date: day('2027-06-15'), valuationDate: day('2026-06-15') };
      const outcome = await ctx.assets.create(
        building(pr, { shorterUsefulLives: [life(acquisitionId, { evidence: lateDocument, declaredAfa: [declaredOf(owner)], firstOpenYear: 2027 })] }),
        actor,
      );
      expect(outcome.kind).toBe('CREATED');
    });
  });
});
