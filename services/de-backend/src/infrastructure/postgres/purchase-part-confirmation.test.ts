import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MovablePart, NewAllocation } from '../../domains/acquisition/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { PostgresAcquisitionCostClassificationRepository } from './acquisition-cost-classification-repository.js';
import { entered } from './acquisition-cost-classification.test-support.js';
import { PostgresAcquisitionCostRepository } from './acquisition-cost-repository.js';
import { PostgresAcquisitionRepository } from './acquisition-repository.js';
import { createDatabase } from './database.js';
import { PostgresDepreciationScheduleSource } from './depreciation-schedule-source.js';
import { withMigrationLock } from './depreciation-asset.test-support.js';
import { PostgresLandBuildingAllocationRepository } from './land-building-allocation-repository.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { PostgresPartyRepository } from './party-repository.js';
import { PostgresPurchasePartConfirmationRepository, purchasePartFingerprint } from './purchase-part-confirmation-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0092 and the repository (VC-X-147, api-design.md §59J amendment of 2026-12-27, rule 1, rule 4 and
 * "Migration"; Entscheidung des Projektinhabers, 2026-12-27, Abend): the kind of a cost classification (its default, CHECK
 * and freeze), the confirmation per Acquisition through the repository (the answers, the no-op, the audit, the key, the
 * withdrawal), its guards past the repository with their counter-checks, and `down` and `up`. Synthetic data only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000092a';
const OTHER_REALM = '64b0c0ffee0000000000092b';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const eur = (amount: string) => Money.of(amount, 'EUR');
const day = (value: string) => value as BusinessDate;
const migration = migrations['0092_purchase_part_confirmation'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
let counter = 0;

/** Repositories and fixtures on one pool (the test's schema, or the down/up schema). */
function world(pool: pg.Pool) {
  const db = createDatabase(pool);
  const parties = new PostgresPartyRepository(db);
  const acquisitions = new PostgresAcquisitionRepository(db);
  const costs = new PostgresAcquisitionCostRepository(db);
  const classifications = new PostgresAcquisitionCostClassificationRepository(db);
  const allocations = new PostgresLandBuildingAllocationRepository(db);
  const confirmations = new PostgresPurchasePartConfirmationRepository(db);

  async function party(realm: string): Promise<string> {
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
  /** G4a's purchase (synthetic): price 200,000.00, a kitchen asset on its PropertyReference, two costs. */
  async function purchase(realm = REALM, on?: { readonly pr: string; readonly kitchen: string }) {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5fd0000n + BigInt(++counter)).toString(16).padStart(24, '0');
    const pr =
      on?.pr ??
      ((
        await pool.query(
          `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
          [realm, mrePropertyId],
        )
      ).rows[0].id as string);
    const created = await acquisitions.create(
      {
        mreRealmId: realm,
        propertyReferenceId: pr,
        purchasePrice: eur('200000.00'),
        acquiredShare: { numerator: 1, denominator: 1 },
        contractDate: day('2031-05-01'),
        economicTransferDate: day('2031-07-01'),
        landRegistryTransferDate: null,
        buyerPartyIds: [await party(realm)],
        sellerPartyIds: [],
        sourceReferences: [],
        notes: null,
      },
      actor,
    );
    if (created.kind !== 'CREATED') throw new Error(created.kind);
    const acquisitionId = created.acquisition.id;
    const kitchen =
      on?.kitchen ??
      ((
        await pool.query(
          `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description,
           useful_life_years, useful_life_basis, acquired_on, created_by)
         VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Einbauküche (synthetisch)', 10, 'AfA-Tabelle (synthetisch)', '2027-04-01', 'x')
         RETURNING id`,
          [realm, pr],
        )
      ).rows[0].id as string);
    const cost = async (category: 'REAL_ESTATE_TRANSFER_TAX' | 'NOTARY', amount: string) => {
      const outcome = await costs.createCost(
        { mreRealmId: realm, acquisitionId, category, amount: eur(amount), incurredDate: null, counterpartyPartyId: null, sourceReferences: [], notes: null },
        actor,
      );
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      return outcome.cost.id;
    };
    return { acquisitionId, pr, kitchen, rett: await cost('REAL_ESTATE_TRANSFER_TAX', '12000.00'), notary: await cost('NOTARY', '8000.00') };
  }
  const part = (depreciationAssetId: string, amount = '6000.00', months = 54): MovablePart => ({
    depreciationAssetId,
    amount: eur(amount),
    remainingUsefulLifeMonths: months,
    remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung des Verkäufers (synthetisch)',
  });
  async function allocate(acquisitionId: string, supersedes: string | null, parts: readonly MovablePart[], realm = REALM): Promise<string> {
    const total = parts.length === 0 ? '200000.00' : '200000.00';
    const allocation: NewAllocation = {
      mreRealmId: realm,
      acquisitionId,
      totalAllocableAmount: eur(total),
      landAmount: eur('38800.00'),
      buildingAmount: eur(
        parts.length === 0 ? '161200.00' : Money.of('161200.00', 'EUR').subtract(parts.reduce((s, p) => s.add(p.amount), eur('0.00'))).amount,
      ),
      method: 'PURCHASE_CONTRACT',
      reviewState: 'CONFIRMED',
      effectiveDate: null,
      advisorPartyId: null,
      sourceReferences: [],
      notes: null,
      supersedes,
      movableParts: parts,
    };
    const outcome = await allocations.create(allocation, actor);
    if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
    return outcome.allocation.id;
  }
  async function classify(
    acquisitionId: string,
    costId: string,
    amount: string,
    share: 'SHARED' | 'PROPERTY_ONLY',
    supersedes: string | null = null,
    realm = REALM,
  ) {
    const outcome = await classifications.create(
      { ...entered(acquisitionId, costId, supersedes, { movablePartShare: share }, amount), mreRealmId: realm },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.classification;
  }
  return { db, confirmations, classifications, purchase, part, allocate, classify };
}

describe.skipIf(databaseUrl === undefined)('0092: incidental costs per kind and the purchase-part confirmation', () => {
  const schema = testSchemaName('purchase_part_confirmation_test');
  let pool: pg.Pool;
  let w: ReturnType<typeof world>;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 10 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    w = world(pool);
  }, 30_000);

  afterAll(async () => {
    await pool.end();
  });

  describe('acquisition_cost_classification.movable_part_share', () => {
    it('stored and read back by the repository; a row written without it reads SHARED (the default); the CHECK refuses a third value', async () => {
      const p = await w.purchase();
      const c = await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY');
      expect(c.movablePartShare).toBe('PROPERTY_ONLY');
      expect((await pool.query(`SELECT movable_part_share FROM acquisition_cost_classification WHERE id = $1`, [c.id])).rows[0].movable_part_share).toBe(
        'PROPERTY_ONLY',
      );
      const columns = await pool.query(
        `SELECT column_default, is_nullable FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'acquisition_cost_classification' AND column_name = 'movable_part_share'`,
      );
      expect(columns.rows).toEqual([{ column_default: "'SHARED'::text", is_nullable: 'NO' }]);
      // A raw insert without the column (as every row of before): SHARED. Inside a transaction the parts are added.
      const raw = await pool.connect();
      try {
        await raw.query('BEGIN');
        const id = (
          await raw.query(
            `INSERT INTO acquisition_cost_classification (mre_realm_id, acquisition_id, cost_id, description, review_state, created_by)
             VALUES ($1, $2, $3, 'x', 'CONFIRMED', 'x') RETURNING id, movable_part_share`,
            [REALM, p.acquisitionId, p.notary],
          )
        ).rows[0];
        expect(id.movable_part_share).toBe('SHARED');
        await raw.query('ROLLBACK');
        await raw.query('BEGIN');
        await expect(
          raw.query(
            `INSERT INTO acquisition_cost_classification (mre_realm_id, acquisition_id, cost_id, description, review_state, created_by, movable_part_share)
             VALUES ($1, $2, $3, 'x', 'CONFIRMED', 'x', 'MOVABLE_PART_ONLY')`,
            [REALM, p.acquisitionId, p.notary],
          ),
        ).rejects.toThrow(/acquisition_cost_classification_movable_part_share/);
        await raw.query('ROLLBACK');
      } finally {
        raw.release();
      }
    });

    it('frozen with the classification (0054): a change of the kind is refused; counter-check: superseding still sets superseded_at', async () => {
      const p = await w.purchase();
      const c = await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY');
      await expect(pool.query(`UPDATE acquisition_cost_classification SET movable_part_share = 'SHARED' WHERE id = $1`, [c.id])).rejects.toThrow();
      const next = await w.classify(p.acquisitionId, p.rett, '12000.00', 'SHARED', c.id);
      expect(next.movablePartShare).toBe('SHARED');
      expect(
        (await pool.query(`SELECT superseded_at IS NOT NULL AS done, movable_part_share FROM acquisition_cost_classification WHERE id = $1`, [c.id])).rows[0],
      ).toEqual({
        done: true,
        movable_part_share: 'PROPERTY_ONLY',
      });
    });
  });

  describe('the repository', () => {
    it('201 with the fingerprint over parts and classifications, its AuditRecord; the no-op; a key replayed; list newest first', async () => {
      const p = await w.purchase();
      const rett = await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY');
      const notary = await w.classify(p.acquisitionId, p.notary, '8000.00', 'SHARED');
      const parts = [w.part(p.kitchen)];
      const allocationId = await w.allocate(p.acquisitionId, null, parts);
      const created = await w.confirmations.confirm({
        acquisitionId: p.acquisitionId,
        allocationId,
        mreRealmId: REALM,
        actor,
        reason: 'geprüft (synthetisch)',
        idempotency: { key: 'k-92-1', fingerprint: 'f1' },
      });
      if (created.kind !== 'CREATED') throw new Error(created.kind);
      const expected = purchasePartFingerprint(allocationId, parts, [
        { id: p.rett, classification: rett },
        { id: p.notary, classification: notary },
      ]);
      expect(created.confirmation).toMatchObject({
        acquisitionId: p.acquisitionId,
        allocationId,
        fingerprint: expected,
        status: 'ACTIVE',
        version: 1,
        reason: 'geprüft (synthetisch)',
        confirmedBy: 'anna@example.com',
      });
      const audit = await pool.query(`SELECT entity_type, action, metadata FROM audit_record WHERE entity_id = $1`, [created.confirmation.id]);
      expect(audit.rows).toMatchObject([
        {
          entity_type: 'AcquisitionPurchasePartConfirmation',
          action: 'PURCHASE_PART_CONFIRMED',
          metadata: { acquisitionId: p.acquisitionId, allocationId, fingerprint: expected },
        },
      ]);
      // The same inputs again: the no-op, no row and no record.
      const again = await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null });
      expect(again).toMatchObject({ kind: 'UNCHANGED', confirmation: { id: created.confirmation.id } });
      expect(
        (
          await pool.query(`SELECT count(*)::int AS n FROM audit_record WHERE entity_type = 'AcquisitionPurchasePartConfirmation' AND entity_id = $1`, [
            created.confirmation.id,
          ])
        ).rows[0].n,
      ).toBe(1);
      const replay = await w.confirmations.confirm({
        acquisitionId: p.acquisitionId,
        allocationId,
        mreRealmId: REALM,
        actor,
        reason: 'geprüft (synthetisch)',
        idempotency: { key: 'k-92-1', fingerprint: 'f1' },
      });
      expect(replay).toMatchObject({ kind: 'CREATED', replayed: true, confirmation: { id: created.confirmation.id } });
      expect(
        await w.confirmations.confirm({
          acquisitionId: p.acquisitionId,
          allocationId,
          mreRealmId: REALM,
          actor,
          reason: null,
          idempotency: { key: 'k-92-1', fingerprint: 'f2' },
        }),
      ).toEqual({
        kind: 'IDEMPOTENCY_CONFLICT',
      });
      // A superseded classification (same kind): another fingerprint, a second ACTIVE confirmation (edge case 6).
      const reclassified = await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY', rett.id);
      const second = await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null });
      if (second.kind !== 'CREATED') throw new Error(second.kind);
      expect(second.confirmation.fingerprint).toBe(
        purchasePartFingerprint(allocationId, parts, [
          { id: p.rett, classification: reclassified },
          { id: p.notary, classification: notary },
        ]),
      );
      expect(second.confirmation.fingerprint).not.toBe(expected);
      expect((await w.confirmations.list(p.acquisitionId, REALM))?.map((c) => c.id)).toEqual([second.confirmation.id, created.confirmation.id]);
      expect(await w.confirmations.list(p.acquisitionId, OTHER_REALM)).toBeUndefined();
    });

    it('the refusals: another Realm (not found), a superseded allocation (CURRENT_ALLOCATION_CHANGED), no movable part (NO_MOVABLE_PARTS)', async () => {
      const p = await w.purchase();
      const plain = await w.allocate(p.acquisitionId, null, []);
      expect(await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId: plain, mreRealmId: OTHER_REALM, actor, reason: null })).toEqual({
        kind: 'ACQUISITION_NOT_FOUND',
      });
      expect(await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId: plain, mreRealmId: REALM, actor, reason: null })).toEqual({
        kind: 'NO_MOVABLE_PARTS',
        allocationId: plain,
      });
      const current = await w.allocate(p.acquisitionId, plain, [w.part(p.kitchen)]);
      expect(await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId: plain, mreRealmId: REALM, actor, reason: null })).toEqual({
        kind: 'CURRENT_ALLOCATION_CHANGED',
        currentAllocationId: current,
      });
      expect((await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId: current, mreRealmId: REALM, actor, reason: null })).kind).toBe(
        'CREATED',
      );
      expect(
        (await pool.query(`SELECT count(*)::int AS n FROM acquisition_purchase_part_confirmation WHERE acquisition_id = $1`, [p.acquisitionId])).rows[0].n,
      ).toBe(1);
    });

    it('withdraw: If-Match, WITHDRAWN with its AuditRecord, a second withdrawal is the no-op; another Realm not found', async () => {
      const p = await w.purchase();
      const allocationId = await w.allocate(p.acquisitionId, null, [w.part(p.kitchen)]);
      const created = await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null });
      if (created.kind !== 'CREATED') throw new Error(created.kind);
      const id = created.confirmation.id;
      expect(await w.confirmations.withdraw({ acquisitionId: p.acquisitionId, confirmationId: id, mreRealmId: OTHER_REALM, actor, reason: 'x' })).toEqual({
        kind: 'NOT_FOUND',
      });
      expect(
        await w.confirmations.withdraw({ acquisitionId: p.acquisitionId, confirmationId: id, mreRealmId: REALM, actor, reason: 'x', expectedVersions: [2] }),
      ).toEqual({
        kind: 'VERSION_CONFLICT',
        currentVersion: 1,
      });
      const withdrawn = await w.confirmations.withdraw({
        acquisitionId: p.acquisitionId,
        confirmationId: id,
        mreRealmId: REALM,
        actor,
        reason: 'Küche anders zugeordnet',
        expectedVersions: [1],
      });
      expect(withdrawn).toMatchObject({
        kind: 'WITHDRAWN',
        confirmation: { status: 'WITHDRAWN', version: 2, withdrawReason: 'Küche anders zugeordnet', withdrawnBy: 'anna@example.com' },
      });
      expect((await pool.query(`SELECT action FROM audit_record WHERE entity_id = $1 ORDER BY occurred_at, id`, [id])).rows.map((r) => r.action)).toEqual([
        'PURCHASE_PART_CONFIRMED',
        'PURCHASE_PART_WITHDRAWN',
      ]);
      expect(await w.confirmations.withdraw({ acquisitionId: p.acquisitionId, confirmationId: id, mreRealmId: REALM, actor, reason: 'y' })).toMatchObject({
        kind: 'WITHDRAWN',
        confirmation: { version: 2 },
      });
      // After the withdrawal the same inputs are confirmed anew (the unique key holds only ACTIVE ones).
      expect((await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null })).kind).toBe('CREATED');
    });
  });

  describe('the schedule source (rule 4: what the flag compares)', () => {
    it('passes the current fingerprint and the ACTIVE confirmations of the Acquisition only: equal after confirming, moved after a change, none after withdrawal', async () => {
      const p = await w.purchase();
      const rett = await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY');
      await w.classify(p.acquisitionId, p.notary, '8000.00', 'SHARED');
      const allocationId = await w.allocate(p.acquisitionId, null, [w.part(p.kitchen)]);
      // Another Acquisition with a part on the same asset, confirmed: never mixed in (edge case 7, mutation 6).
      const other = await w.purchase(REALM, p);
      const otherAllocation = await w.allocate(other.acquisitionId, null, [w.part(p.kitchen, '3000.00', 48)]);
      const otherConfirmation = await w.confirmations.confirm({
        acquisitionId: other.acquisitionId,
        allocationId: otherAllocation,
        mreRealmId: REALM,
        actor,
        reason: null,
      });
      if (otherConfirmation.kind !== 'CREATED') throw new Error(otherConfirmation.kind);
      const source = new PostgresDepreciationScheduleSource(
        createDatabase(pool),
        async () => [],
        () => new Date('2032-01-15T10:00:00Z'),
      );
      const stateOf = async () => (await source.read(p.kitchen, REALM, null))?.acquisitions.find((x) => x.id === p.acquisitionId)?.purchasePartConfirmation;
      const before = await stateOf();
      expect(before).toEqual({ currentFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), active: [] });
      expect((await source.read(p.kitchen, REALM, null))?.acquisitions.find((x) => x.id === other.acquisitionId)?.purchasePartConfirmation?.active).toEqual([
        { id: otherConfirmation.confirmation.id, fingerprint: otherConfirmation.confirmation.fingerprint },
      ]);
      const created = await w.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null });
      if (created.kind !== 'CREATED') throw new Error(created.kind);
      expect(await stateOf()).toEqual({
        currentFingerprint: created.confirmation.fingerprint,
        active: [{ id: created.confirmation.id, fingerprint: created.confirmation.fingerprint }],
      });
      // The basis read for the part: land comes with the allocation now.
      const read = await source.read(p.kitchen, REALM, null);
      expect(read?.acquisitions.find((x) => x.id === p.acquisitionId)?.allocation?.landAmount?.amount).toBe('38800.00');
      // A superseded classification moves the current fingerprint: the stored one no longer matches (CHANGED).
      await w.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY', rett.id);
      const changed = await stateOf();
      expect(changed?.active).toEqual([{ id: created.confirmation.id, fingerprint: created.confirmation.fingerprint }]);
      expect(changed?.currentFingerprint).not.toBe(created.confirmation.fingerprint);
      await w.confirmations.withdraw({ acquisitionId: p.acquisitionId, confirmationId: created.confirmation.id, mreRealmId: REALM, actor, reason: 'x' });
      expect((await stateOf())?.active).toEqual([]);
      // Another Realm reads nothing of it.
      expect(await source.read(p.kitchen, OTHER_REALM, null)).toBeUndefined();
    });
  });

  describe('the guards past the repository', () => {
    const insert = (c: pg.Pool | pg.PoolClient, acquisitionId: string, allocationId: string, extra = '', values: unknown[] = []) =>
      c.query(
        `INSERT INTO acquisition_purchase_part_confirmation (mre_realm_id, acquisition_id, allocation_id, fingerprint, confirmed_by, status${extra === '' ? '' : `, ${extra}`})
         VALUES ($1, $2, $3, $4, 'x', 'ACTIVE'${values.map((_, i) => `, $${i + 5}`).join('')}) RETURNING id`,
        [REALM, acquisitionId, allocationId, 'c'.repeat(64), ...values],
      );

    it('insert: only ACTIVE, version 1, of the current allocation with a part; Realm and Acquisition by composite keys; one ACTIVE per fingerprint', async () => {
      const p = await w.purchase();
      const plain = await w.allocate(p.acquisitionId, null, []);
      await expect(insert(pool, p.acquisitionId, plain)).rejects.toThrow(/only the current allocation with a movable part/);
      const current = await w.allocate(p.acquisitionId, plain, [w.part(p.kitchen)]);
      await expect(insert(pool, p.acquisitionId, plain)).rejects.toThrow(/only the current allocation with a movable part/);
      await expect(insert(pool, p.acquisitionId, current, 'version', [2])).rejects.toThrow(/only inserted ACTIVE with version 1/);
      await expect(
        pool.query(
          `INSERT INTO acquisition_purchase_part_confirmation (mre_realm_id, acquisition_id, allocation_id, fingerprint, confirmed_by, status) VALUES ($1, $2, $3, $4, 'x', 'WITHDRAWN')`,
          [REALM, p.acquisitionId, current, 'c'.repeat(64)],
        ),
      ).rejects.toThrow();
      await expect(
        pool.query(
          `INSERT INTO acquisition_purchase_part_confirmation (mre_realm_id, acquisition_id, allocation_id, fingerprint, confirmed_by, status) VALUES ($1, $2, $3, $4, 'x', 'ACTIVE')`,
          [OTHER_REALM, p.acquisitionId, current, 'c'.repeat(64)],
        ),
      ).rejects.toThrow(/acquisition_purchase_part_confirmation_acquisition_fk/);
      const other = await w.purchase();
      const otherAllocation = await w.allocate(other.acquisitionId, null, [w.part(other.kitchen)]);
      await expect(insert(pool, p.acquisitionId, otherAllocation)).rejects.toThrow(/allocation_fk|only the current allocation/);
      await expect(
        pool.query(
          `INSERT INTO acquisition_purchase_part_confirmation (mre_realm_id, acquisition_id, allocation_id, fingerprint, confirmed_by, status) VALUES ($1, $2, $3, 'nope', 'x', 'ACTIVE')`,
          [REALM, p.acquisitionId, current],
        ),
      ).rejects.toThrow();
      // Counter-check: the valid row is accepted; the same fingerprint a second time is refused while ACTIVE.
      const ok = (await insert(pool, p.acquisitionId, current)).rows[0].id as string;
      expect(ok).toMatch(/^[0-9a-f-]{36}$/);
      await expect(insert(pool, p.acquisitionId, current)).rejects.toThrow(/acquisition_purchase_part_confirmation_active/);
    });

    it('frozen: only ACTIVE → WITHDRAWN with its three fields and version + 1; never another change, never deleted', async () => {
      const p = await w.purchase();
      const current = await w.allocate(p.acquisitionId, null, [w.part(p.kitchen)]);
      const id = (await insert(pool, p.acquisitionId, current)).rows[0].id as string;
      await expect(pool.query(`UPDATE acquisition_purchase_part_confirmation SET fingerprint = $2 WHERE id = $1`, [id, 'd'.repeat(64)])).rejects.toThrow();
      await expect(
        pool.query(
          `UPDATE acquisition_purchase_part_confirmation SET status = 'WITHDRAWN', withdrawn_at = now(), withdrawn_by = 'x', withdraw_reason = 'x' WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow();
      await expect(pool.query(`DELETE FROM acquisition_purchase_part_confirmation WHERE id = $1`, [id])).rejects.toThrow();
      // Counter-check: the withdrawal itself is accepted, and then nothing more.
      await pool.query(
        `UPDATE acquisition_purchase_part_confirmation SET status = 'WITHDRAWN', withdrawn_at = now(), withdrawn_by = 'x', withdraw_reason = 'x', version = 2 WHERE id = $1`,
        [id],
      );
      await expect(pool.query(`UPDATE acquisition_purchase_part_confirmation SET withdraw_reason = 'y', version = 3 WHERE id = $1`, [id])).rejects.toThrow();
    });
  });

  it(
    'down refuses while a confirmation or a PROPERTY_ONLY classification exists; without them down restores the schema, up again',
    { timeout: 60_000 },
    async () => {
      const downSchema = testSchemaName('purchase_part_confirmation_down_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${downSchema}"`);
      await admin.end();
      const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 4 });
      try {
        await migrateToLatest(down, { migrationTableSchema: downSchema });
        const d = world(down);
        const run = (direction: 'up' | 'down') => withMigrationLock(() => migration[direction](createDatabase(down) as never));
        const defs = async () =>
          (
            await down.query(
              `SELECT (SELECT count(*)::int FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'acquisition_cost_classification' AND column_name = 'movable_part_share') AS columns,
                    (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'acquisition_purchase_part_confirmation') AS tables,
                    (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = current_schema() AND p.proname = 'acquisition_purchase_part_confirmation_insert') AS functions`,
            )
          ).rows[0];
        expect(await defs()).toEqual({ columns: 1, tables: 1, functions: 1 });
        const p = await d.purchase();
        const allocationId = await d.allocate(p.acquisitionId, null, [d.part(p.kitchen)]);
        const created = await d.confirmations.confirm({ acquisitionId: p.acquisitionId, allocationId, mreRealmId: REALM, actor, reason: null });
        if (created.kind !== 'CREATED') throw new Error(created.kind);
        await expect(run('down')).rejects.toThrow(/never dropped silently/);
        await down.query(`ALTER TABLE acquisition_purchase_part_confirmation DISABLE TRIGGER acquisition_purchase_part_confirmation_frozen`);
        await down.query(`DELETE FROM acquisition_purchase_part_confirmation`);
        const c = await d.classify(p.acquisitionId, p.rett, '12000.00', 'PROPERTY_ONLY');
        await expect(run('down')).rejects.toThrow(/never dropped silently/);
        expect(await defs()).toEqual({ columns: 1, tables: 1, functions: 1 });
        // A SHARED classification only: down passes, the column, table and function are gone; up restores them.
        await down.query(`ALTER TABLE acquisition_cost_classification DISABLE TRIGGER acquisition_cost_classification_frozen`);
        await down.query(`UPDATE acquisition_cost_classification SET movable_part_share = 'SHARED' WHERE id = $1`, [c.id]);
        await down.query(`ALTER TABLE acquisition_cost_classification ENABLE TRIGGER acquisition_cost_classification_frozen`);
        await run('down');
        expect(await defs()).toEqual({ columns: 0, tables: 0, functions: 0 });
        await run('up');
        expect(await defs()).toEqual({ columns: 1, tables: 1, functions: 1 });
        expect((await down.query(`SELECT movable_part_share FROM acquisition_cost_classification WHERE id = $1`, [c.id])).rows[0].movable_part_share).toBe(
          'SHARED',
        );
      } finally {
        // The schema is dropped by vitest.global-setup.ts after every file ran.
        await down.end();
      }
    },
  );
});
