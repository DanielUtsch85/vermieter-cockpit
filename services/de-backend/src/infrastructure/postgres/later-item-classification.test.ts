import { Kysely, PostgresDialect, type CompiledQuery } from 'kysely';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { DepreciationSchedule, ItemComponent, ItemRef } from '../../domains/depreciation/index.js';
import { createDatabase } from './database.js';
import { codeOf, databaseUrl, waitUntil, withMigrationLock } from './depreciation-asset.test-support.js';
import { PostgresDepreciationScheduleSource } from './depreciation-schedule-source.js';
import { actor, day, NOW, OTHER_REALM, REALM, useSeparateAssetDatabase } from './depreciation-separate-asset.test-support.js';
import { PostgresLaterItemClassificationRepository } from './later-item-classification-repository.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import type { Database } from './schema.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0100 and the repository (VC-X-158, api-design.md §59H amendment of 2027-01-01, rules 2 and 3 and
 * "Migration"; Entscheidung des Projektinhabers, 2026-12-28, point 7; decided 2027-01-02): the documented classification
 * of a later item through the repository (the answers, the no-op, the audit, the key, the withdrawal), the schedule
 * source's read (the flag swapped, `CHANGED`, another item and another asset), the guards past the repository with their
 * counter-checks, and `down` and `up`. Synthetic data only; the clock is fixed (`NOW`, 2027-10-30).
 */
const migration = migrations['0100_depreciation_later_item_classification'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };

describe.skipIf(databaseUrl === undefined)('the documented classification of a later item (§59H amendment, VC-X-158, migration 0100)', () => {
  const { ctx, propertyReference, purchase, capitalizedSplit, splitOf, split, kitchen, building, created, schedule, blockedBy } =
    useSeparateAssetDatabase('later_item_classification_test');
  const repo = () => new PostgresLaterItemClassificationRepository(ctx.db, ctx.classifications.capitalizedSources, NOW);
  const ref = (sourceId: string): ItemRef => ({ sourceType: 'TRANSACTION_SPLIT', sourceId, sourcePosition: null });
  const reason = 'Rechnung Januar für Lieferung Dezember; Prüffragen beantwortet (synthetisch)';
  const componentOf = (s: DepreciationSchedule, id: string) =>
    s.components.find((c): c is ItemComponent => c.componentId === `TRANSACTION_SPLIT:${id}`) as ItemComponent;
  const flagOf = (c: ItemComponent, code: string) => c.flags.find((f) => f.code === code);
  const figures = (c: ItemComponent) =>
    JSON.stringify({ start: c.start, end: c.end, basis: c.basis, years: c.years.map((y) => [y.year, y.months, y.amount, y.owners.map((o) => o.amount)]) });
  const audits = async (id: string) =>
    (
      await ctx.pool.query(
        `SELECT action, metadata FROM audit_record WHERE entity_type = 'DepreciationLaterItemClassification' AND entity_id = $1 ORDER BY occurred_at, id`,
        [id],
      )
    ).rows as { action: string; metadata: Record<string, unknown> }[];

  /** A kitchen of 2026-11-20 (its own item of 2026-11-25) with a later item of 2027-04-28 (synthetic). */
  async function kitchenWithLaterItem() {
    const pr = await propertyReference();
    await purchase(pr);
    const own = await capitalizedSplit(pr, '6000.00', '2026-11-25');
    const later = await capitalizedSplit(pr, '1200.00', '2027-04-28');
    const assetId = await created(kitchen(pr, [split(own), split(later)], { acquiredOn: day('2026-11-20') }));
    return { pr, own, later, assetId };
  }
  const record = (assetId: string, item: ItemRef, extra: Partial<Parameters<PostgresLaterItemClassificationRepository['record']>[0]> = {}) =>
    repo().record({ assetId, mreRealmId: REALM, actor, item, classification: 'ACQUISITION_COST', reason, sourceReferences: [], ...extra });

  describe('the repository and the schedule source', () => {
    it('201 with its fingerprint and AuditRecord; the flag swapped, the figures byte for byte; the no-op; a key replayed; list newest first', async () => {
      const k = await kitchenWithLaterItem();
      const before = componentOf(await schedule(k.assetId, 2026, 2036), k.later);
      expect(flagOf(before, 'LATER_ITEM_TO_VERIFY')?.details).toEqual({ date: '2027-04-28', acquiredOn: '2026-11-20' });
      const outcome = await record(k.assetId, ref(k.later), {
        sourceReferences: ['Rechnung 2027-04-28 (synthetisch)'],
        idempotency: { key: 'k1', fingerprint: 'f1' },
      });
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      expect(outcome.record).toMatchObject({
        assetId: k.assetId,
        item: ref(k.later),
        classification: 'ACQUISITION_COST',
        reason,
        sourceReferences: ['Rechnung 2027-04-28 (synthetisch)'],
        classifiedBy: actor.actorId,
        status: 'ACTIVE',
        withdrawnAt: null,
        version: 1,
      });
      expect(outcome.record.fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(await audits(outcome.record.id)).toEqual([
        {
          action: 'LATER_ITEM_CLASSIFICATION_RECORDED',
          metadata: {
            assetId: k.assetId,
            item: `TRANSACTION_SPLIT:${k.later}`,
            classification: 'ACQUISITION_COST',
            fingerprint: outcome.record.fingerprint,
            date: '2027-04-28',
            acquiredOn: '2026-11-20',
            reason,
            sourceReferences: ['Rechnung 2027-04-28 (synthetisch)'],
          },
        },
      ]);
      const after = componentOf(await schedule(k.assetId, 2026, 2036), k.later);
      expect(flagOf(after, 'LATER_ITEM_TO_VERIFY')).toBeUndefined();
      expect(flagOf(after, 'LATER_ITEM_CLASSIFIED')?.details).toEqual({
        date: '2027-04-28',
        acquiredOn: '2026-11-20',
        laterItemClassificationId: outcome.record.id,
      });
      expect(figures(after)).toBe(figures(before));
      // The no-op (200): an ACTIVE record of the same fingerprint, whatever the reason; no second AuditRecord.
      const again = await record(k.assetId, ref(k.later), { reason: 'noch einmal (synthetisch)' });
      expect(again).toMatchObject({ kind: 'UNCHANGED', record: { id: outcome.record.id }, replayed: false });
      // The key: replayed, and refused with another payload.
      expect(await record(k.assetId, ref(k.later), { idempotency: { key: 'k1', fingerprint: 'f1' } })).toMatchObject({
        kind: 'CREATED',
        record: { id: outcome.record.id },
        replayed: true,
      });
      expect(await record(k.assetId, ref(k.later), { idempotency: { key: 'k1', fingerprint: 'f2' } })).toEqual({ kind: 'IDEMPOTENCY_CONFLICT' });
      expect(await audits(outcome.record.id)).toHaveLength(1);
      const listed = await repo().list(k.assetId, REALM);
      expect(listed?.map((r) => r.id)).toEqual([outcome.record.id]);
      expect(await repo().list(k.assetId, OTHER_REALM)).toBeUndefined();
    });

    it('the refusals: another Realm (404), an item of acquiredOn’s year, an unlinked item, a building, a VOID asset, an ADDITION', async () => {
      const k = await kitchenWithLaterItem();
      expect(
        await repo().record({
          assetId: k.assetId,
          mreRealmId: OTHER_REALM,
          actor,
          item: ref(k.later),
          classification: 'ACQUISITION_COST',
          reason,
          sourceReferences: [],
        }),
      ).toEqual({
        kind: 'ASSET_NOT_FOUND',
      });
      expect(await record('0000dddd-0000-4000-8000-0000000000ff', ref(k.later))).toEqual({ kind: 'ASSET_NOT_FOUND' });
      expect(await record(k.assetId, ref(k.own))).toEqual({ kind: 'NOT_A_LATER_ITEM', item: ref(k.own), date: '2026-11-25', acquiredOn: '2026-11-20' });
      const loose = await capitalizedSplit(k.pr, '300.00', '2027-05-02');
      expect(await record(k.assetId, ref(loose))).toEqual({ kind: 'ITEM_NOT_LINKED', item: ref(loose) });
      // An ADDITION link: §59H decides (rule 4).
      const pr = await propertyReference();
      await purchase(pr);
      const own = await capitalizedSplit(pr, '6000.00', '2026-11-25');
      const addition = await capitalizedSplit(pr, '900.00', '2027-05-10');
      const withAddition = await created(kitchen(pr, [split(own), { ...split(addition), role: 'ADDITION' }], { acquiredOn: day('2026-11-20') }));
      expect(await record(withAddition, ref(addition))).toEqual({ kind: 'ITEM_IS_ADDITION', item: ref(addition) });
      // A building has no links; a VOID asset's links are VOID.
      const b = await created(building(await propertyReference()));
      expect(await record(b, ref(k.later))).toEqual({ kind: 'ITEM_NOT_LINKED', item: ref(k.later) });
      if ((await ctx.assets.void(withAddition, REALM, 'falsch angelegt (synthetisch)', NOW(), actor)).kind !== 'VOIDED') throw new Error('void');
      expect(await record(withAddition, ref(own))).toEqual({ kind: 'ITEM_NOT_LINKED', item: ref(own) });
      expect(
        (await ctx.pool.query(`SELECT count(*)::int AS n FROM depreciation_later_item_classification WHERE asset_id IN ($1, $2)`, [k.assetId, withAddition]))
          .rows[0].n,
      ).toBe(0);
    });

    it('withdraw: If-Match, WITHDRAWN with its AuditRecord, the flag open again exactly as before; a second withdrawal the no-op; another Realm not found', async () => {
      const k = await kitchenWithLaterItem();
      const outcome = await record(k.assetId, ref(k.later));
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      const id = outcome.record.id;
      const withdraw = (extra: Partial<Parameters<PostgresLaterItemClassificationRepository['withdraw']>[0]> = {}) =>
        repo().withdraw({ assetId: k.assetId, laterItemClassificationId: id, mreRealmId: REALM, actor, reason: 'anders eingeordnet (synthetisch)', ...extra });
      expect(await withdraw({ mreRealmId: OTHER_REALM })).toEqual({ kind: 'NOT_FOUND' });
      expect(await withdraw({ expectedVersions: [2] })).toEqual({ kind: 'VERSION_CONFLICT', currentVersion: 1 });
      const withdrawn = await withdraw({ expectedVersions: [1] });
      expect(withdrawn).toMatchObject({
        kind: 'WITHDRAWN',
        record: { id, status: 'WITHDRAWN', withdrawnBy: actor.actorId, withdrawReason: 'anders eingeordnet (synthetisch)', version: 2 },
      });
      expect((await audits(id)).map((a) => [a.action, a.metadata])).toEqual([
        ['LATER_ITEM_CLASSIFICATION_RECORDED', expect.any(Object)],
        ['LATER_ITEM_CLASSIFICATION_WITHDRAWN', { assetId: k.assetId, reason: 'anders eingeordnet (synthetisch)' }],
      ]);
      expect(await withdraw()).toMatchObject({ kind: 'WITHDRAWN', record: { version: 2 } });
      expect(await audits(id)).toHaveLength(2);
      // Edge case 7 and mutation 4: the withdrawn record is not counted.
      const c = componentOf(await schedule(k.assetId, 2026, 2030), k.later);
      expect(flagOf(c, 'LATER_ITEM_TO_VERIFY')).toEqual({ code: 'LATER_ITEM_TO_VERIFY', details: { date: '2027-04-28', acquiredOn: '2026-11-20' } });
      // A new record after the withdrawal is allowed (the unique index is on ACTIVE only).
      expect((await record(k.assetId, ref(k.later))).kind).toBe('CREATED');
      expect((await repo().list(k.assetId, REALM))?.map((r) => r.status)).toEqual(['ACTIVE', 'WITHDRAWN']);
    });

    it('rule 3: acquiredOn amended (same year) → CHANGED naming the record; a second record for the new state informative again', async () => {
      const k = await kitchenWithLaterItem();
      const first = await record(k.assetId, ref(k.later));
      if (first.kind !== 'CREATED') throw new Error(first.kind);
      const amended = await ctx.assets.amend(k.assetId, REALM, { acquiredOn: day('2026-11-10') }, actor);
      if (amended.kind !== 'AMENDED') throw new Error(JSON.stringify(amended));
      const changed = componentOf(await schedule(k.assetId, 2026, 2030), k.later);
      expect(flagOf(changed, 'LATER_ITEM_TO_VERIFY')?.details).toEqual({
        date: '2027-04-28',
        acquiredOn: '2026-11-10',
        classification: 'CHANGED',
        laterItemClassificationId: first.record.id,
      });
      const second = await record(k.assetId, ref(k.later));
      if (second.kind !== 'CREATED') throw new Error(second.kind);
      expect(second.record.fingerprint).not.toBe(first.record.fingerprint);
      expect(flagOf(componentOf(await schedule(k.assetId, 2026, 2030), k.later), 'LATER_ITEM_CLASSIFIED')?.details).toMatchObject({
        laterItemClassificationId: second.record.id,
      });
    });

    it('mutation 5: a record ends only its own item’s flag, on its own asset only (the fingerprint names no asset)', async () => {
      const k = await kitchenWithLaterItem();
      const second = await capitalizedSplit(k.pr, '700.00', '2027-06-01');
      const amended = await ctx.assets.amend(k.assetId, REALM, { items: [split(k.own), split(k.later), split(second)] }, actor);
      if (amended.kind !== 'AMENDED') throw new Error(JSON.stringify(amended));
      const outcome = await record(k.assetId, ref(k.later));
      if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
      const s = await schedule(k.assetId, 2026, 2030);
      expect(flagOf(componentOf(s, k.later), 'LATER_ITEM_CLASSIFIED')).toBeDefined();
      expect(flagOf(componentOf(s, second), 'LATER_ITEM_TO_VERIFY')?.details).toEqual({ date: '2027-06-01', acquiredOn: '2026-11-20' });
      // The asset voided, the same items linked to a new one of the same acquiredOn: the record of the old asset is not read.
      if ((await ctx.assets.void(k.assetId, REALM, 'neu angelegt (synthetisch)', NOW(), actor)).kind !== 'VOIDED') throw new Error('void');
      const next = await created(kitchen(k.pr, [split(k.own), split(k.later)], { acquiredOn: day('2026-11-20') }));
      const moved = componentOf(await schedule(next, 2026, 2030), k.later);
      expect(flagOf(moved, 'LATER_ITEM_TO_VERIFY')).toEqual({ code: 'LATER_ITEM_TO_VERIFY', details: { date: '2027-04-28', acquiredOn: '2026-11-20' } });
      expect((await ctx.source.read(next, REALM, null))?.laterItemClassifications).toBeUndefined();
    });
  });

  describe('concurrency and plan', () => {
    it('two records of one item, RC: both wait on the PropertyReference row; one CREATED, the other UNCHANGED, one row', async () => {
      const k = await kitchenWithLaterItem();
      const holder = await ctx.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(`UPDATE property_reference SET version = version WHERE id = $1`, [k.pr]);
        const both = Promise.all([record(k.assetId, ref(k.later)), record(k.assetId, ref(k.later))]);
        // The first waits on the holder, the second on the first (or both on the holder): two sessions behind the holder.
        const pid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid as number;
        const waitingOnLock = async () =>
          (
            await ctx.pool.query(
              `WITH RECURSIVE w(pid) AS (
                 SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))
                 UNION SELECT a.pid FROM pg_stat_activity a JOIN w ON w.pid = ANY(pg_blocking_pids(a.pid)))
               SELECT count(*)::int AS n FROM w`,
              [pid],
            )
          ).rows[0].n as number;
        await waitUntil(async () => (await waitingOnLock()) === 2);
        await holder.query('COMMIT');
        expect((await both).map((o) => o.kind).sort()).toEqual(['CREATED', 'UNCHANGED']);
        expect((await ctx.pool.query(`SELECT count(*)::int AS n FROM depreciation_later_item_classification WHERE asset_id = $1`, [k.assetId])).rows[0].n).toBe(
          1,
        );
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        holder.release();
      }
    });

    it('a record waits for an amend of the asset holding the PropertyReference row, then reads its new acquiredOn (NOT_A_LATER_ITEM)', async () => {
      const k = await kitchenWithLaterItem();
      const holder = await ctx.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(`UPDATE property_reference SET version = version WHERE id = $1`, [k.pr]);
        await holder.query(`UPDATE depreciation_asset SET acquired_on = '2027-03-01', version = version + 1 WHERE id = $1`, [k.assetId]);
        const blocked = await blockedBy(holder);
        const waiting = record(k.assetId, ref(k.later));
        await waitUntil(async () => (await blocked()).some((q) => q.startsWith('update "property_reference"')));
        await holder.query('COMMIT');
        expect(await waiting).toEqual({ kind: 'NOT_A_LATER_ITEM', item: ref(k.later), date: '2027-04-28', acquiredOn: '2027-03-01' });
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        holder.release();
      }
    });

    it('the plan of the schedule source’s read: the asset index of 0101', async () => {
      const k = await kitchenWithLaterItem();
      if ((await record(k.assetId, ref(k.later))).kind !== 'CREATED') throw new Error('record');
      const sent: CompiledQuery[] = [];
      const logged = new Kysely<Database>({
        dialect: new PostgresDialect({ pool: ctx.pool }),
        log: (event) => {
          if (event.level === 'query') sent.push(event.query);
        },
      });
      await new PostgresDepreciationScheduleSource(logged, ctx.classifications.capitalizedSources, NOW).read(k.assetId, REALM, null);
      const query = sent.find((q) => q.sql.includes('from "depreciation_later_item_classification"'));
      if (query === undefined) throw new Error('no later item classification query');
      const client = await ctx.pool.connect();
      try {
        await client.query('SET enable_seqscan = off');
        const { rows } = await client.query(`EXPLAIN (FORMAT JSON) ${query.sql}`, [...query.parameters]);
        expect(JSON.stringify(rows[0]['QUERY PLAN'])).toMatch(/depreciation_later_item_classification_(asset_idx|active)/);
      } finally {
        client.release();
      }
    });
  });

  describe('the guards past the repository (0100)', () => {
    const FP = 'c'.repeat(64);
    const insert = (assetId: string, pr: string, sourceId: string, extra: Record<string, unknown> = {}, realm = REALM) => {
      const row: Record<string, unknown> = {
        mre_realm_id: realm,
        asset_id: assetId,
        property_reference_id: pr,
        source_type: 'TRANSACTION_SPLIT',
        source_id: sourceId,
        source_position: null,
        classification: 'ACQUISITION_COST',
        reason: 'x',
        fingerprint: FP,
        classified_by: 'x',
        status: 'ACTIVE',
        ...extra,
      };
      const keys = Object.keys(row);
      return ctx.pool.query(
        `INSERT INTO depreciation_later_item_classification (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        keys.map((key) => row[key]),
      );
    };

    it('insert: only an ACTIVE link of an ACTIVE separate asset in the Realm, ACTIVE, version 1; the CHECKs; one ACTIVE per item and fingerprint', async () => {
      const k = await kitchenWithLaterItem();
      const loose = await splitOf(k.pr, '50.00', '2027-05-03');
      // The guard: an unlinked item, another Realm (the composite key), a building.
      expect(await codeOf(insert(k.assetId, k.pr, loose))).toBe('23000');
      expect(await codeOf(insert(k.assetId, k.pr, k.later, {}, OTHER_REALM))).not.toBe('accepted');
      const b = await created(building(await propertyReference()));
      const bPr = (await ctx.pool.query(`SELECT property_reference_id FROM depreciation_asset WHERE id = $1`, [b])).rows[0].property_reference_id as string;
      expect(await codeOf(insert(b, bPr, k.later))).toBe('23000');
      // Only inserted ACTIVE, version 1, not withdrawn.
      expect(await codeOf(insert(k.assetId, k.pr, k.later, { version: 2 }))).toBe('23000');
      expect(await codeOf(insert(k.assetId, k.pr, k.later, { status: 'WITHDRAWN', withdrawn_at: NOW(), withdrawn_by: 'x', withdraw_reason: 'x' }))).toBe(
        '23000',
      );
      // The CHECKs.
      for (const extra of [
        { classification: 'ADDITION' },
        { reason: '' },
        { reason: ' x' },
        { reason: 'x'.repeat(501) },
        { fingerprint: 'nope' },
        { source_position: 1 },
        { source_references: Array.from({ length: 21 }, (_, i) => `R${i}`) },
        { source_references: [''] },
        { mre_realm_id: '' },
      ]) {
        expect(await codeOf(insert(k.assetId, k.pr, k.later, extra)), JSON.stringify(extra)).toMatch(/^23/);
      }
      // Counter-check: the allowed write passes; the same fingerprint again is refused, another passes.
      expect(await codeOf(insert(k.assetId, k.pr, k.later, { source_references: ['Rechnung (synthetisch)'] }))).toBe('accepted');
      expect(await codeOf(insert(k.assetId, k.pr, k.later))).toBe('23505');
      expect(await codeOf(insert(k.assetId, k.pr, k.later, { fingerprint: 'd'.repeat(64) }))).toBe('accepted');
      // A VOID asset's link is refused.
      if ((await ctx.assets.void(k.assetId, REALM, 'falsch (synthetisch)', NOW(), actor)).kind !== 'VOIDED') throw new Error('void');
      expect(await codeOf(insert(k.assetId, k.pr, k.later, { fingerprint: 'e'.repeat(64) }))).toBe('23000');
    });

    it('frozen: only ACTIVE → WITHDRAWN with its three fields and version + 1; never another change, never deleted', async () => {
      const k = await kitchenWithLaterItem();
      const id = (await insert(k.assetId, k.pr, k.later)).rows[0].id as string;
      expect(await codeOf(ctx.pool.query(`UPDATE depreciation_later_item_classification SET fingerprint = $2 WHERE id = $1`, [id, 'd'.repeat(64)]))).toBe(
        '23000',
      );
      expect(await codeOf(ctx.pool.query(`UPDATE depreciation_later_item_classification SET reason = 'y' WHERE id = $1`, [id]))).toBe('23000');
      expect(await codeOf(ctx.pool.query(`DELETE FROM depreciation_later_item_classification WHERE id = $1`, [id]))).toBe('23000');
      expect(
        await codeOf(
          ctx.pool.query(
            `UPDATE depreciation_later_item_classification SET status = 'WITHDRAWN', withdrawn_at = now(), withdrawn_by = 'x', withdraw_reason = 'x' WHERE id = $1`,
            [id],
          ),
        ),
      ).toBe('23000');
      // Counter-check: the withdrawal with version + 1 passes; after it nothing changes.
      expect(
        await codeOf(
          ctx.pool.query(
            `UPDATE depreciation_later_item_classification SET status = 'WITHDRAWN', withdrawn_at = now(), withdrawn_by = 'x', withdraw_reason = 'x', version = 2 WHERE id = $1`,
            [id],
          ),
        ),
      ).toBe('accepted');
      expect(await codeOf(ctx.pool.query(`UPDATE depreciation_later_item_classification SET withdraw_reason = 'y', version = 3 WHERE id = $1`, [id]))).toBe(
        '23000',
      );
    });
  });

  it('down refuses while a record exists; without one down drops the table and its function, up again', { timeout: 60_000 }, async () => {
    const downSchema = testSchemaName('later_item_classification_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${downSchema}"`);
    await admin.end();
    const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 4 });
    try {
      await migrateToLatest(down, { migrationTableSchema: downSchema });
      const run = (direction: 'up' | 'down') => withMigrationLock(() => migration[direction](createDatabase(down) as never));
      const defs = async () =>
        (
          await down.query(
            `SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'depreciation_later_item_classification') AS tables,
                    (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = current_schema() AND p.proname = 'depreciation_later_item_classification_insert') AS functions`,
          )
        ).rows[0];
      expect(await defs()).toEqual({ tables: 1, functions: 1 });
      const pr = (
        await down.query(
          `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5fd0101', 'ACTIVE', 'x') RETURNING id`,
          [REALM],
        )
      ).rows[0].id as string;
      const asset = (
        await down.query(
          `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description, useful_life_years, useful_life_basis, acquired_on, created_by)
           VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', 'Küche (synthetisch)', 10, 'B8', '2026-11-20', 'x') RETURNING id`,
          [REALM, pr],
        )
      ).rows[0].id as string;
      // The record's row as a fixture, past its guards: down must refuse it whatever wrote it.
      await down.query(`ALTER TABLE depreciation_later_item_classification DISABLE TRIGGER USER`);
      await down.query(
        `INSERT INTO depreciation_later_item_classification (mre_realm_id, asset_id, property_reference_id, source_type, source_id, classification, reason, fingerprint, classified_by, status)
         VALUES ($1, $2, $3, 'TRANSACTION_SPLIT', gen_random_uuid(), 'ACQUISITION_COST', 'x', $4, 'x', 'ACTIVE')`,
        [REALM, asset, pr, 'a'.repeat(64)],
      );
      await expect(run('down')).rejects.toThrow(/never dropped silently/);
      expect(await defs()).toEqual({ tables: 1, functions: 1 });
      await down.query(`DELETE FROM depreciation_later_item_classification`);
      await down.query(`ALTER TABLE depreciation_later_item_classification ENABLE TRIGGER USER`);
      await run('down');
      expect(await defs()).toEqual({ tables: 0, functions: 0 });
      // The asset and its PropertyReference untouched.
      expect((await down.query(`SELECT count(*)::int AS n FROM depreciation_asset WHERE id = $1`, [asset])).rows[0].n).toBe(1);
      await run('up');
      expect(await defs()).toEqual({ tables: 1, functions: 1 });
    } finally {
      // The schema is dropped by vitest.global-setup.ts after every file ran.
      await down.end();
    }
  });
});
