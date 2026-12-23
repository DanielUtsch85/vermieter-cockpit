import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allocationFingerprint, type MovablePart, type NewAllocation } from '../../domains/acquisition/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { PostgresAcquisitionRepository } from './acquisition-repository.js';
import { createDatabase } from './database.js';
import { PostgresDepreciationScheduleSource } from './depreciation-schedule-source.js';
import { PostgresLandBuildingAllocationRepository } from './land-building-allocation-repository.js';
import { withMigrationLock } from './depreciation-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { PostgresPartyRepository } from './party-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0086 and the repository (VC-X-114, api-design.md §59J rule 1, edge case 1, rule 8 and "Migration";
 * Entscheidung des Projektinhabers, 2026-12-22, questions 1 and 2): the movable parts of an allocation, the sum rule
 * over land, building and parts at commit, the parts frozen with their allocation, each guard with its counter-check.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000086a';
const OTHER_REALM = '64b0c0ffee0000000000086b';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const eur = (amount: string) => Money.of(amount, 'EUR');
const day = (value: string) => value as BusinessDate;
const migration = migrations['0086_land_building_allocation_movable_part'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
let counter = 0;

describe.skipIf(databaseUrl === undefined)('0086: the movable parts of a land/building allocation', () => {
  const schema = testSchemaName('movable_part_test');
  let pool: pg.Pool;
  let parties: PostgresPartyRepository;
  let acquisitions: PostgresAcquisitionRepository;
  let allocations: PostgresLandBuildingAllocationRepository;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 10 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const db = createDatabase(pool);
    parties = new PostgresPartyRepository(db);
    acquisitions = new PostgresAcquisitionRepository(db);
    allocations = new PostgresLandBuildingAllocationRepository(db);
  }, 30_000);

  afterAll(async () => {
    await pool.end();
  });

  async function party(realm = REALM): Promise<string> {
    const outcome = await parties.create(
      {
        mreRealmId: realm,
        partyType: 'PERSON',
        displayName: 'Käuferin (synthetisch)',
        firstName: null,
        lastName: null,
        legalName: null,
        registrationNumber: null,
        email: null,
        phone: null,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.party.id;
  }
  /** A DRAFT Acquisition on a new PropertyReference; its id and the PropertyReference's. */
  async function acquisition(realm = REALM): Promise<{ id: string; pr: string }> {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5fc0000n + BigInt(++counter)).toString(16).padStart(24, '0');
    const { rows } = await pool.query(
      `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
      [realm, mrePropertyId],
    );
    const pr = rows[0].id as string;
    const outcome = await acquisitions.create(
      {
        mreRealmId: realm,
        propertyReferenceId: pr,
        purchasePrice: eur('300000.00'),
        acquiredShare: { numerator: 1, denominator: 1 },
        contractDate: day('2026-06-15'),
        economicTransferDate: day('2026-08-01'),
        landRegistryTransferDate: null,
        buyerPartyIds: [await party(realm)],
        sellerPartyIds: [],
        sourceReferences: [],
        notes: null,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return { id: outcome.acquisition.id, pr };
  }
  async function asset(pr: string, type: 'SEPARATE_ASSET' | 'BUILDING' = 'SEPARATE_ASSET', realm = REALM): Promise<string> {
    const { rows } = await pool.query(
      type === 'SEPARATE_ASSET'
        ? `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description,
             useful_life_years, useful_life_basis, acquired_on, created_by)
           VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Einbauküche (synthetisch)', 10, 'AfA-Tabelle (synthetisch)', '2022-03-01', 'x')
           RETURNING id`
        : `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, building_completion_year, created_by)
           VALUES ($1, $2, 'BUILDING', 'ACTIVE', 'LINEAR_7_4', 'UNREVIEWED', 1990, 'x') RETURNING id`,
      [realm, pr],
    );
    return rows[0].id as string;
  }
  const part = (depreciationAssetId: string, amount = '5000.00', months = 54): MovablePart => ({
    depreciationAssetId,
    amount: eur(amount),
    remainingUsefulLifeMonths: months,
    remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung des Verkäufers (synthetisch)',
  });
  const entered = (acquisitionId: string, overrides: Partial<NewAllocation> = {}): NewAllocation => ({
    mreRealmId: REALM,
    acquisitionId,
    totalAllocableAmount: eur('330500.00'),
    landAmount: eur('66100.00'),
    buildingAmount: eur('259400.00'),
    method: 'BMF_TOOL',
    reviewState: 'UNREVIEWED',
    effectiveDate: null,
    advisorPartyId: null,
    sourceReferences: [],
    notes: null,
    supersedes: null,
    ...overrides,
  });
  async function inTransaction(body: (c: pg.PoolClient) => Promise<unknown>): Promise<void> {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await body(c);
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
  }
  const insertAllocation = (c: pg.PoolClient, acquisitionId: string, building: string) =>
    c
      .query(
        `INSERT INTO land_building_allocation (mre_realm_id, acquisition_id, total_allocable_amount, land_amount, building_amount, currency, method,
           review_state, effective_date, created_by)
         VALUES ($1, $2, 330500, 66100, $3, 'EUR', 'BMF_TOOL', 'UNREVIEWED', '2026-08-01', 'x') RETURNING id`,
        [REALM, acquisitionId, building],
      )
      .then((r) => r.rows[0].id as string);
  const insertPart = (c: pg.PoolClient | pg.Pool, allocationId: string, pr: string, assetId: string, amount = '5000', position = 1) =>
    c.query(
      `INSERT INTO land_building_allocation_movable_part (allocation_id, mre_realm_id, position, property_reference_id, depreciation_asset_id, amount, currency,
         remaining_useful_life_months, remaining_useful_life_basis)
       VALUES ($1, $2, $6, $3, $4, $5, 'EUR', 54, 'x')`,
      [allocationId, REALM, pr, assetId, amount, position],
    );

  describe('the repository', () => {
    it('stores the parts with the allocation, in their order, and reads them back (list, audit, replay)', async () => {
      const a = await acquisition();
      const [k1, k2] = [await asset(a.pr), await asset(a.pr)];
      const parts = [part(k2, '3000.00', 54), part(k1, '2000.00', 1188)];
      const allocation = entered(a.id, { buildingAmount: eur('259400.00'), movableParts: parts });
      const outcome = await allocations.create(allocation, actor, { key: 'k-86-1', fingerprint: allocationFingerprint(allocation) });
      if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
      expect(outcome.allocation.movableParts).toEqual(parts);
      expect((await allocations.list(a.id, REALM))?.current?.movableParts).toEqual(parts);
      const replay = await allocations.create(allocation, actor, { key: 'k-86-1', fingerprint: allocationFingerprint(allocation) });
      expect(replay).toEqual({ kind: 'REPLAYED', allocation: outcome.allocation });
      const audit = await pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'CREATED'`, [outcome.allocation.id]);
      expect(audit.rows[0].metadata.movableParts).toEqual(parts.map((p) => ({ ...p, amount: p.amount.toJSON() })));
    });

    it('an allocation without parts reads `[]` and keeps the fingerprint of before (absent and empty alike)', async () => {
      const a = await acquisition();
      const plain = entered(a.id, { buildingAmount: eur('264400.00') });
      expect(allocationFingerprint({ ...plain, movableParts: [] })).toBe(allocationFingerprint(plain));
      const outcome = await allocations.create(plain, actor);
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      expect(outcome.allocation.movableParts).toEqual([]);
      const audit = await pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'CREATED'`, [outcome.allocation.id]);
      expect(audit.rows[0].metadata.movableParts).toEqual([]);
    });

    it('refuses an asset unknown in the Realm (404), a building, another PropertyReference, a VOID asset (422), the first in order; nothing written', async () => {
      const a = await acquisition();
      const other = await acquisition();
      const k = await asset(a.pr);
      const building = await asset(a.pr, 'BUILDING');
      const foreign = await asset(other.pr);
      const elsewhere = await asset((await acquisition(OTHER_REALM)).pr, 'SEPARATE_ASSET', OTHER_REALM);
      const voided = await asset(a.pr);
      await pool.query(`UPDATE depreciation_asset SET status = 'VOID', void_reason = 'x', voided_at = now(), version = version + 1 WHERE id = $1`, [voided]);
      const refused = async (id: string) => allocations.create(entered(a.id, { movableParts: [part(k), part(id)] }), actor);
      expect(await refused(elsewhere)).toEqual({ kind: 'MOVABLE_PART_ASSET', reason: 'NOT_FOUND', position: 1, depreciationAssetId: elsewhere });
      expect(await refused(building)).toMatchObject({ reason: 'ASSET_NOT_SEPARATE', position: 1 });
      expect(await refused(foreign)).toMatchObject({ reason: 'ASSET_OTHER_PROPERTY', position: 1 });
      expect(await refused(voided)).toMatchObject({ reason: 'ASSET_VOID', position: 1 });
      expect((await allocations.list(a.id, REALM))?.items).toEqual([]);
      // Counter-check: the same allocation with only the valid part is written.
      expect((await allocations.create(entered(a.id, { movableParts: [part(k, '5000.00')] }), actor)).kind).toBe('CREATED');
    });

    it('a supersede keeps the old parts as history and gives the new allocation its own (or none)', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      const first = await allocations.create(entered(a.id, { movableParts: [part(k)] }), actor);
      if (first.kind !== 'CREATED') throw new Error(first.kind);
      const second = await allocations.create(entered(a.id, { buildingAmount: eur('264400.00'), supersedes: first.allocation.id }), actor);
      if (second.kind !== 'CREATED') throw new Error(second.kind);
      const list = await allocations.list(a.id, REALM);
      expect(list?.current?.movableParts).toEqual([]);
      expect(list?.items.find((i) => i.id === first.allocation.id)?.movableParts).toEqual([part(k)]);
    });

    it('a VOID asset later keeps the part as history (edge case 2)', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      const outcome = await allocations.create(entered(a.id, { movableParts: [part(k)] }), actor);
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      await pool.query(`UPDATE depreciation_asset SET status = 'VOID', void_reason = 'x', voided_at = now(), version = version + 1 WHERE id = $1`, [k]);
      expect((await allocations.list(a.id, REALM))?.current?.movableParts).toEqual([part(k)]);
    });
    it('the schedule read carries the current allocation’s parts, a superseded one’s not (§59J, the schedule source)', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      const first = await allocations.create(entered(a.id, { movableParts: [part(k, '4000.00', 60)], buildingAmount: eur('260400.00') }), actor);
      if (first.kind !== 'CREATED') throw new Error(first.kind);
      const read = async () => {
        const source = new PostgresDepreciationScheduleSource(
          createDatabase(pool),
          async () => [],
          () => new Date('2027-01-15T10:00:00Z'),
        );
        return (await source.read(k, REALM, null))?.acquisitions.find((x) => x.id === a.id)?.allocation?.movableParts;
      };
      expect(await read()).toEqual([part(k, '4000.00', 60)]);
      const second = await allocations.create(entered(a.id, { movableParts: [part(k)], supersedes: first.allocation.id }), actor);
      if (second.kind !== 'CREATED') throw new Error(second.kind);
      expect(await read()).toEqual([part(k)]);
    });
  });

  describe('the database past the repository', () => {
    it('the sum rule at commit: land + building + parts = total exactly; one cent off is refused, also without parts', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      // Counter-check: 66100 + 259400 + 5000 = 330500.
      await inTransaction(async (c) => insertPart(c, await insertAllocation(c, a.id, '259400'), a.pr, k));
      const b = await acquisition();
      const kb = await asset(b.pr);
      await expect(inTransaction(async (c) => insertPart(c, await insertAllocation(c, b.id, '259400'), b.pr, kb, '4999.99'))).rejects.toThrow(
        /land \+ building \+ movable parts must equal the total exactly/,
      );
      await expect(inTransaction(async (c) => insertAllocation(c, b.id, '259400'))).rejects.toThrow(/must equal the total exactly/);
      // Counter-check: without parts the sum of 0023 holds as before.
      await inTransaction(async (c) => insertAllocation(c, b.id, '264400'));
    });

    it('a part only with its allocation, on its PropertyReference, for an ACTIVE separate asset', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      let allocationId = '';
      await inTransaction(async (c) => {
        allocationId = await insertAllocation(c, a.id, '264400');
      });
      await expect(insertPart(pool, allocationId, a.pr, k)).rejects.toThrow(/only written with its allocation/);
      const b = await acquisition();
      const foreign = await asset((await acquisition()).pr);
      const foreignPr = (await pool.query(`SELECT property_reference_id FROM depreciation_asset WHERE id = $1`, [foreign])).rows[0].property_reference_id;
      await expect(inTransaction(async (c) => insertPart(c, await insertAllocation(c, b.id, '259400'), foreignPr as string, foreign))).rejects.toThrow(
        /another PropertyReference/,
      );
      const building = await asset(b.pr, 'BUILDING');
      await expect(inTransaction(async (c) => insertPart(c, await insertAllocation(c, b.id, '259400'), b.pr, building))).rejects.toThrow(
        /only an ACTIVE separate asset/,
      );
      const voided = await asset(b.pr);
      await pool.query(`UPDATE depreciation_asset SET status = 'VOID', void_reason = 'x', voided_at = now(), version = version + 1 WHERE id = $1`, [voided]);
      await expect(inTransaction(async (c) => insertPart(c, await insertAllocation(c, b.id, '259400'), b.pr, voided))).rejects.toThrow(
        /only an ACTIVE separate asset/,
      );
      // Counter-check: an ACTIVE separate asset of the PropertyReference, with its allocation.
      const kb = await asset(b.pr);
      await inTransaction(async (c) => insertPart(c, await insertAllocation(c, b.id, '259400'), b.pr, kb));
    });

    it('the composite keys: never another Realm, never an asset under a wrong PropertyReference; each asset once per allocation', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      const other = await acquisition();
      await expect(inTransaction(async (c) => insertPart(c, await insertAllocation(c, a.id, '259400'), other.pr, k))).rejects.toThrow(
        /land_building_allocation_movable_part_asset_fk|another PropertyReference/,
      );
      await expect(
        inTransaction(async (c) => {
          const id = await insertAllocation(c, a.id, '254400');
          await insertPart(c, id, a.pr, k, '5000', 1);
          await insertPart(c, id, a.pr, k, '5000', 2);
        }),
      ).rejects.toThrow(/land_building_allocation_movable_part_once/);
      await expect(
        inTransaction(async (c) => {
          const id = await insertAllocation(c, a.id, '259400');
          await c.query(
            `INSERT INTO land_building_allocation_movable_part (allocation_id, mre_realm_id, position, property_reference_id, depreciation_asset_id, amount, currency,
               remaining_useful_life_months, remaining_useful_life_basis)
             VALUES ($1, $2, 1, $3, $4, 5000, 'EUR', 54, 'x')`,
            [id, OTHER_REALM, a.pr, k],
          );
        }),
      ).rejects.toThrow(/land_building_allocation_movable_part_allocation_fk/);
    });

    it('the columns: remaining life 1–1188 months, amount > 0 with two places, a basis of 1–500 characters, positions 1–10', async () => {
      // [position, amount, months, basis] and the CHECK that refuses it.
      const cases: [number, string, number, string, RegExp][] = [
        [1, '5000', 0, 'x', /remaining_useful_life_months_check/],
        [1, '5000', 1189, 'x', /remaining_useful_life_months_check/],
        [1, '0', 54, 'x', /amount_check/],
        [1, '1.005', 54, 'x', /amount_check/],
        [1, '5000', 54, '', /remaining_useful_life_basis_check/],
        [1, '5000', 54, 'x'.repeat(501), /remaining_useful_life_basis_check/],
        [11, '5000', 54, 'x', /position_check/],
      ];
      for (const [position, amount, months, basis, error] of cases) {
        const a = await acquisition();
        const k = await asset(a.pr);
        await expect(
          inTransaction(async (c) => {
            const id = await insertAllocation(c, a.id, '259400');
            await c.query(
              `INSERT INTO land_building_allocation_movable_part (allocation_id, mre_realm_id, position, property_reference_id, depreciation_asset_id, amount, currency,
                 remaining_useful_life_months, remaining_useful_life_basis)
               VALUES ($1, $2, $5, $3, $4, $6, 'EUR', $7, $8)`,
              [id, REALM, a.pr, k, position, amount, months, basis],
            );
          }),
        ).rejects.toThrow(error);
      }
      // Counter-check: the bounds themselves are accepted.
      for (const months of [1, 1188]) {
        const a = await acquisition();
        const k = await asset(a.pr);
        await inTransaction(async (c) => {
          const id = await insertAllocation(c, a.id, '259400');
          await c.query(
            `INSERT INTO land_building_allocation_movable_part (allocation_id, mre_realm_id, position, property_reference_id, depreciation_asset_id, amount, currency,
               remaining_useful_life_months, remaining_useful_life_basis)
             VALUES ($1, $2, 10, $3, $4, 5000, 'EUR', $5, $6)`,
            [id, REALM, a.pr, k, months, 'x'.repeat(500)],
          );
        });
      }
    });

    it('a part is frozen: never updated, never deleted', async () => {
      const a = await acquisition();
      const k = await asset(a.pr);
      await inTransaction(async (c) => insertPart(c, await insertAllocation(c, a.id, '259400'), a.pr, k));
      await expect(
        pool.query(`UPDATE land_building_allocation_movable_part SET remaining_useful_life_months = 60 WHERE depreciation_asset_id = $1`, [k]),
      ).rejects.toThrow(/never changes and is never deleted/);
      await expect(pool.query(`DELETE FROM land_building_allocation_movable_part WHERE depreciation_asset_id = $1`, [k])).rejects.toThrow(
        /never changes and is never deleted/,
      );
    });
  });

  it('down refuses while a part exists; without one it restores 0023’s CHECK verbatim, and up works again', { timeout: 120_000 }, async () => {
    const downSchema = testSchemaName('movable_part_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${downSchema}"`);
    await admin.end();
    const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema}`, max: 2 });
    try {
      await migrateToLatest(down, { migrationTableSchema: downSchema });
      const run = (direction: 'up' | 'down') => withMigrationLock(() => migration[direction](createDatabase(down) as never));
      const check = async () =>
        (
          await down.query(
            `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'land_building_allocation_sum' AND contype = 'c' AND conrelid = 'land_building_allocation'::regclass`,
          )
        ).rows;
      expect(await check()).toEqual([]);
      const { rows } = await down.query(
        `WITH pr AS (INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by)
                      VALUES ($1, 'aaaaaaaaaaaaaaaaaaaa0086', 'ACTIVE', 'x') RETURNING id),
              acq AS (INSERT INTO acquisition (mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator,
                        acquired_share_denominator, contract_date, created_by)
                      SELECT $1, id, 'DRAFT', 1000, 'EUR', 1, 1, '2026-02-10', 'x' FROM pr RETURNING id, property_reference_id)
         SELECT acq.id, acq.property_reference_id AS pr FROM acq`,
        [REALM],
      );
      const { id, pr } = rows[0] as { id: string; pr: string };
      const k = (
        await down.query(
          `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description,
             useful_life_years, useful_life_basis, acquired_on, created_by)
           VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Küche', 10, 'x', '2022-03-01', 'x') RETURNING id`,
          [REALM, pr],
        )
      ).rows[0].id as string;
      const c = await down.connect();
      await c.query('BEGIN');
      const allocationId = (
        await c.query(
          `INSERT INTO land_building_allocation (mre_realm_id, acquisition_id, total_allocable_amount, land_amount, building_amount, currency, method,
             review_state, effective_date, created_by) VALUES ($1, $2, 1000, 200, 300, 'EUR', 'BMF_TOOL', 'UNREVIEWED', '2026-02-10', 'x') RETURNING id`,
          [REALM, id],
        )
      ).rows[0].id as string;
      await insertPart(c, allocationId, pr, k, '500');
      await c.query('COMMIT');
      c.release();
      await expect(run('down')).rejects.toThrow(/0086 down refused/);
      expect((await down.query(`SELECT count(*)::int AS n FROM land_building_allocation_movable_part`)).rows[0].n).toBe(1);
      // Without a part: down restores 0023's CHECK verbatim (it then holds for every remaining row), and up again.
      await down.query(`ALTER TABLE land_building_allocation_movable_part DISABLE TRIGGER land_building_allocation_movable_part_frozen`);
      await down.query(`DELETE FROM land_building_allocation_movable_part`);
      await down.query(`ALTER TABLE land_building_allocation DISABLE TRIGGER USER`);
      await down.query(`DELETE FROM land_building_allocation`);
      await down.query(`ALTER TABLE land_building_allocation ENABLE TRIGGER USER`);
      // 0087 (VC-X-119, a foreign key of the version component to this table) sorts after 0086: its own down first (no
      // recorded part here), and up again after 0086's.
      const m0087 = migrations['0087_schedule_version_purchase_part'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
      await withMigrationLock(() => m0087.down(createDatabase(down) as never));
      await run('down');
      expect(await check()).toEqual([{ def: 'CHECK (((land_amount + building_amount) = total_allocable_amount))' }]);
      await run('up');
      await withMigrationLock(() => m0087.up(createDatabase(down) as never));
      expect(await check()).toEqual([]);
    } finally {
      // The schema is not dropped here: another file's migration may be introspecting it at this
      // moment ("schema … does not exist"); vitest.global-setup.ts drops it after every file ran.
      await down.end();
    }
  });
});
