import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { NewTaxClassification, Performance } from '../../domains/taxation/index.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { testSchemaName } from './test-schema.test-support.js';
import { actor, databaseUrl, day, eur, reasonOf, REALM, useTaxWegDatabase, withMigrationLock } from './tax-weg.test-support.js';

/**
 * VC-X-156, migration 0096 (api/depreciation.md §59F "Amendment: work across the transfer date, the split at the window's
 * start", "Migration"; Entscheidung des Projektinhabers, 2026-12-28, H1–H8, point 8, and 2026-12-29, questions 1–7 as
 * proposed, the advance rule and C1, C2): through the repository (a DEDUCTIBLE split without the link on the property's
 * one confirmed Acquisition, a CAPITALIZED one with it; the category; nothing written on a refusal), and each guard past
 * the repository with its counter-check: the part kinds and the category, the partial-treatment CHECK, the link guard for
 * the start and the split without the link, the parts the dates call for at commit; `down` refused while a part before the
 * transfer exists, else restoring 0062's, 0066's and 0083's objects; up again. Acquisition: transfer 2026-03-15, window to
 * 2029-03-15. Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('migration 0096: the part before the transfer (VC-X-156)', () => {
  const { ctx, split, booked, propertyReference, acquisition } = useTaxWegDatabase('partial_treatment_before_transfer_test');
  const UUID = /^[0-9a-f-]{36}$/;
  /** H4 (synthetic): 20,000.00, 8,000.00 performed by 2026-03-14 (S − 1), completed 2026-06-30. */
  const H4: Performance = {
    from: day('2026-01-10'),
    until: day('2026-06-30'),
    progress: [{ through: day('2026-03-14'), amount: eur('8000.00') }],
    progressEstimated: false,
  };
  const setup = async (confirmed = 1) => {
    const pr = await propertyReference();
    const acq = confirmed === 0 ? null : await acquisition(pr);
    if (confirmed > 1) {
      // A second confirmed Acquisition of the same property (a resale on 2026-09-01): the first buyer's Ownership ends the
      // day before, past its guards (the ownership rules are not what is checked here).
      await ctx.pool.query(`ALTER TABLE ownership DISABLE TRIGGER USER`);
      await ctx.pool.query(`UPDATE ownership SET valid_until = '2026-08-31' WHERE property_reference_id = $1`, [pr]);
      await ctx.pool.query(`ALTER TABLE ownership ENABLE TRIGGER USER`);
      await acquisition(pr, { transfer: '2026-09-01' });
    }
    const { splitIds } = await booked([split('20000.00', 'MAINTENANCE', pr)], '2026-06-30');
    return { pr, acq, splitId: splitIds[0] as string };
  };
  const request = (splitId: string, overrides: Partial<NewTaxClassification> = {}): NewTaxClassification => ({
    mreRealmId: REALM,
    sourceType: 'TRANSACTION_SPLIT',
    sourceId: splitId,
    taxCategory: 'MAINTENANCE',
    treatment: 'DEDUCTIBLE',
    reviewState: 'USER_CONFIRMED',
    supersedes: null,
    notes: null,
    sourceReferences: ['Aufmaß zum 14.03.2026 (synthetisch)'],
    performance: H4,
    partialTreatment: true,
    ...overrides,
  });
  const written = async () =>
    (
      await ctx.pool.query(
        `SELECT (SELECT count(*)::int FROM tax_classification) AS classifications, (SELECT count(*)::int FROM tax_classification_treatment_part) AS parts`,
      )
    ).rows[0];
  const storedParts = async (id: string) =>
    (
      await ctx.pool.query(
        `SELECT position, treatment, amount::text, category FROM tax_classification_treatment_part WHERE classification_id = $1 ORDER BY position`,
        [id],
      )
    ).rows;

  describe('through the repository', () => {
    it('DEDUCTIBLE without the link: parts 0 and 1 stored, the category on part 0; superseded by a classification with another category', async () => {
      const { splitId } = await setup();
      const created = await ctx.classifications.createClassification(request(splitId), actor);
      if (created.kind !== 'CREATED') throw new Error(JSON.stringify(created));
      expect(created.classification.treatmentRule).toBeNull();
      expect(await storedParts(created.classification.id)).toEqual([
        { position: 0, treatment: null, amount: '8000.00', category: null },
        { position: 1, treatment: 'DEDUCTIBLE', amount: '12000.00', category: null },
      ]);
      const next = await ctx.classifications.createClassification(
        request(splitId, { supersedes: created.classification.id, beforeTransferCategory: 'ADVANCE_WERBUNGSKOSTEN' }),
        actor,
      );
      if (next.kind !== 'CREATED') throw new Error(JSON.stringify(next));
      expect((await storedParts(next.classification.id))[0]).toEqual({ position: 0, treatment: null, amount: '8000.00', category: 'ADVANCE_WERBUNGSKOSTEN' });
      const read = await ctx.classifications.findClassification(next.classification.id, REALM);
      expect(read?.treatmentParts?.map((p) => [p.position, p.treatment, p.amount.amount, p.category ?? null])).toEqual([
        [0, null, '8000.00', 'ADVANCE_WERBUNGSKOSTEN'],
        [1, 'DEDUCTIBLE', '12000.00', null],
      ]);
      const audit = await ctx.pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [next.classification.id]);
      expect(audit.rows[0].metadata.treatmentParts[0]).toEqual({
        position: 0,
        kind: 'BEFORE_TRANSFER',
        treatment: null,
        category: 'ADVANCE_WERBUNGSKOSTEN',
        amount: { amount: '8000.00', currency: 'EUR' },
      });
    });

    it('no or several confirmed Acquisitions: refused ACQUISITION_MISSING / ACQUISITION_AMBIGUOUS, nothing written (C1)', async () => {
      const none = await setup(0);
      const before = await written();
      expect(await ctx.classifications.createClassification(request(none.splitId), actor)).toEqual({
        kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
        reason: 'ACQUISITION_MISSING',
        acquisitionId: null,
      });
      const two = await setup(2);
      expect(await ctx.classifications.createClassification(request(two.splitId), actor)).toMatchObject({
        reason: 'ACQUISITION_AMBIGUOUS',
        acquisitionId: null,
      });
      expect(await written()).toEqual(before);
    });

    it('CAPITALIZED with the link across the start: parts 0 and 1; across the end only DEDUCTIBLE: NOT_STRADDLING (C2)', async () => {
      const { acq, splitId } = await setup();
      const created = await ctx.classifications.createClassification(request(splitId, { treatment: 'CAPITALIZED', anschaffungsnaheAcquisitionId: acq }), actor);
      if (created.kind !== 'CREATED') throw new Error(JSON.stringify(created));
      expect(await storedParts(created.classification.id)).toEqual([
        { position: 0, treatment: null, amount: '8000.00', category: null },
        { position: 1, treatment: 'CAPITALIZED', amount: '12000.00', category: null },
      ]);
      const end = await setup();
      const { splitIds } = await booked([split('8400.00', 'MAINTENANCE', end.pr)], '2029-04-30');
      const endOnly: Performance = {
        from: day('2029-02-01'),
        until: day('2029-04-15'),
        progress: [{ through: day('2029-03-15'), amount: eur('5600.00') }],
        progressEstimated: false,
      };
      expect(await ctx.classifications.createClassification(request(splitIds[0] as string, { performance: endOnly }), actor)).toMatchObject({
        reason: 'PARTIAL_TREATMENT_NOT_APPLICABLE',
        cause: 'NOT_STRADDLING',
      });
    });
  });

  describe('the guards past the repository', () => {
    const insertSql = (columns: string[]) =>
      `INSERT INTO tax_classification (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`;
    const row = (values: Record<string, unknown>) => {
      const all: Record<string, unknown> = {
        mre_realm_id: REALM,
        source_type: 'TRANSACTION_SPLIT',
        tax_category: 'MAINTENANCE',
        treatment: 'DEDUCTIBLE',
        review_state: 'USER_CONFIRMED',
        rule_code: 'DE_CATEGORY_DEFAULTS',
        rule_version: 1,
        created_by: 'x',
        performed_from: '2026-01-10',
        performed_until: '2026-06-30',
        partial_treatment: true,
        ...values,
      };
      return { columns: Object.keys(all), values: Object.values(all) };
    };
    type Part = readonly [number, string | null, string, string?];
    /** One transaction: the classification and its parts, committed; the id, or the refusal's reason. */
    const classify = async (values: Record<string, unknown>, parts: readonly Part[]): Promise<string> => {
      const client = await ctx.pool.connect();
      try {
        await client.query('BEGIN');
        const { columns, values: params } = row(values);
        const id = (await client.query(insertSql(columns), params)).rows[0].id as string;
        for (const [position, treatment, amount, category] of parts) {
          await client.query(
            `INSERT INTO tax_classification_treatment_part (classification_id, position, treatment, amount, category) VALUES ($1, $2, $3, $4, $5)`,
            [id, position, treatment, amount, category ?? null],
          );
        }
        await client.query('COMMIT');
        return id;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        return reasonOf(error as { message?: string });
      } finally {
        client.release();
      }
    };
    /** The CHECKs alone: the guards (triggers) disabled inside a transaction that is rolled back. */
    const checkOnly = async (values: Record<string, unknown>): Promise<string> => {
      const client = await ctx.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('ALTER TABLE tax_classification DISABLE TRIGGER USER');
        const { columns, values: params } = row(values);
        await client.query(insertSql(columns), params);
        return 'accepted';
      } catch (error) {
        return reasonOf(error as { message?: string });
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    };
    const SPLIT: Part[] = [
      [0, null, '8000.00'],
      [1, 'DEDUCTIBLE', '12000.00'],
    ];
    const unlinked = async (confirmed = 1) => ({ transaction_split_id: (await setup(confirmed)).splitId });
    const linked = async () => {
      const { acq, splitId } = await setup();
      return {
        transaction_split_id: splitId,
        treatment: 'CAPITALIZED',
        anschaffungsnahe_acquisition_id: acq,
        treatment_rule_code: 'DE_ANSCHAFFUNGSNAHE',
        treatment_rule_version: 1,
      };
    };

    it('tax_classification_partial_treatment: DEDUCTIBLE only without the link and without an anschaffungsnahe treatment; counter-check accepted', async () => {
      const base = await unlinked();
      expect(await checkOnly(base)).toBe('accepted');
      const { acq } = await setup();
      expect(await checkOnly({ ...base, anschaffungsnahe_acquisition_id: acq })).not.toBe('accepted');
      expect(await checkOnly({ ...base, anschaffungsnahe_treatment: 'EXCLUDED', anschaffungsnahe_exclusion_reason: 'LATER_DAMAGE' })).toBe(
        'tax_classification_partial_treatment',
      );
      expect(
        await checkOnly({ ...base, anschaffungsnahe_treatment: 'EXCLUDED', anschaffungsnahe_exclusion_reason: 'LATER_DAMAGE', partial_treatment: false }),
      ).toBe('accepted');
    });

    it('the part kinds and the category: position 0 without a treatment, the category on position 0 only and one of the four', async () => {
      expect(await classify(await unlinked(), [[0, 'DEDUCTIBLE', '8000.00'], SPLIT[1] as Part])).toBe('tax_classification_treatment_part_kind');
      expect(
        await classify(await unlinked(), [
          [0, null, '8000.00'],
          [1, null, '12000.00'],
        ]),
      ).toBe('tax_classification_treatment_part_kind');
      expect(await classify(await unlinked(), [[0, null, '8000.00', 'PURCHASE'], SPLIT[1] as Part])).toBe('tax_classification_treatment_part_category');
      expect(await classify(await unlinked(), [SPLIT[0] as Part, [1, 'DEDUCTIBLE', '12000.00', 'PRODUCTION_COST']])).toBe(
        'tax_classification_treatment_part_category',
      );
      for (const category of ['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST', 'ADVANCE_WERBUNGSKOSTEN']) {
        expect(await classify(await unlinked(), [[0, null, '8000.00', category], SPLIT[1] as Part])).toMatch(UUID);
      }
    });

    it('the split without the link: exactly one confirmed Acquisition of the property, the work across its transfer date (C1)', async () => {
      expect(await classify(await unlinked(0), SPLIT)).toBe('(ANSCHAFFUNGSNAHE_NOT_APPLICABLE)');
      expect(await classify(await unlinked(2), SPLIT)).toBe('(ANSCHAFFUNGSNAHE_NOT_APPLICABLE)');
      expect(await classify({ ...(await unlinked()), performed_from: '2026-03-15' }, SPLIT)).toBe('(ANSCHAFFUNGSNAHE_NOT_APPLICABLE)');
      expect(await classify({ ...(await unlinked()), performed_until: '2026-03-14' }, SPLIT)).toBe('(ANSCHAFFUNGSNAHE_NOT_APPLICABLE)');
      // Counter-checks: across the transfer date, also completed on it.
      expect(await classify(await unlinked(), SPLIT)).toMatch(UUID);
      expect(await classify({ ...(await unlinked()), performed_until: '2026-03-15' }, SPLIT)).toMatch(UUID);
    });

    it('the parts the dates call for at commit: 0 exactly before the transfer, 2 exactly for CAPITALIZED after W, 1 with the treatment, the sum exact', async () => {
      const refused = '23000';
      // DEDUCTIBLE: no part before the transfer, an end split, the window part CAPITALIZED, a sum off by a cent.
      expect(await classify(await unlinked(), [[1, 'DEDUCTIBLE', '20000.00']])).toBe(refused);
      expect(
        await classify({ ...(await unlinked()), performed_until: '2029-04-15' }, [
          ...SPLIT.slice(0, 1),
          [1, 'DEDUCTIBLE', '6000.00'],
          [2, 'DEDUCTIBLE', '6000.00'],
        ]),
      ).toBe(refused);
      expect(await classify(await unlinked(), [SPLIT[0] as Part, [1, 'CAPITALIZED', '12000.00']])).toBe(refused);
      expect(await classify(await unlinked(), [SPLIT[0] as Part, [1, 'DEDUCTIBLE', '11999.99']])).toBe(refused);
      // CAPITALIZED with the link across the start: an end split's parts refused; across both edges part 2 needed.
      expect(
        await classify(await linked(), [
          [1, 'CAPITALIZED', '12000.00'],
          [2, 'DEDUCTIBLE', '8000.00'],
        ]),
      ).toBe(refused);
      expect(
        await classify({ ...(await linked()), performed_until: '2029-04-15' }, [
          [0, null, '8000.00'],
          [1, 'CAPITALIZED', '12000.00'],
        ]),
      ).toBe(refused);
      // Counter-checks: each shape as the repository writes it.
      expect(await classify(await unlinked(), SPLIT)).toMatch(UUID);
      expect(await classify({ ...(await unlinked()), performed_until: '2029-04-15' }, SPLIT)).toMatch(UUID);
      expect(
        await classify(await linked(), [
          [0, null, '8000.00'],
          [1, 'CAPITALIZED', '12000.00'],
        ]),
      ).toMatch(UUID);
      expect(
        await classify({ ...(await linked()), performed_until: '2029-04-15' }, [
          [0, null, '8000.00'],
          [1, 'CAPITALIZED', '10000.00'],
          [2, 'DEDUCTIBLE', '2000.00'],
        ]),
      ).toMatch(UUID);
    });
  });

  it(
    'down refused while a part before the transfer exists; counter-check: without one it restores 0062’s, 0066’s and 0083’s objects; up again',
    { timeout: 120_000 },
    async () => {
      const m0096 = migrations['0096_treatment_part_before_transfer'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
      const { splitId } = await setup();
      const created = await ctx.classifications.createClassification(request(splitId), actor);
      expect(created.kind).toBe('CREATED');
      let refused = '';
      await withMigrationLock(async () => {
        refused = await createDatabase(ctx.pool)
          .transaction()
          .execute(async (trx) => {
            await m0096.down(trx as never);
            throw new Error('accepted');
          })
          .then(
            () => 'accepted',
            (error: { message?: string }) => error.message ?? '',
          );
      });
      expect(refused).toContain('down 0096: a classification is split at the transfer date');
      expect((await written()).parts).toBeGreaterThan(0);

      const downSchema = testSchemaName('partial_treatment_before_transfer_down_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${downSchema}"`);
      await admin.end();
      const downPool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 2 });
      try {
        await migrateToLatest(downPool, { migrationTableSchema: downSchema });
        const db = createDatabase(downPool) as never;
        const definition = async (name: string) =>
          (
            await downPool.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = $1 AND connamespace = $2::regnamespace`, [
              name,
              downSchema,
            ])
          ).rows[0]?.d as string | undefined;
        const functionOf = async (name: string) =>
          (await downPool.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = $2::regnamespace`, [name, downSchema])).rows[0]
            ?.prosrc as string;
        const column = async (name: string) =>
          (
            await downPool.query(
              `SELECT is_nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'tax_classification_treatment_part' AND column_name = $2`,
              [downSchema, name],
            )
          ).rows[0]?.is_nullable as string | undefined;
        const latest = { kind: await definition('tax_classification_treatment_part_kind'), parts: await functionOf('tax_classification_treatment_parts') };
        expect([await column('treatment'), await column('category')]).toEqual(['YES', 'YES']);
        await withMigrationLock(() => m0096.down(db));
        expect([await column('treatment'), await column('category')]).toEqual(['NO', undefined]);
        expect(await definition('tax_classification_treatment_part_category')).toBeUndefined();
        expect(await definition('tax_classification_treatment_part_kind')).not.toContain('position = 0');
        expect(await definition('tax_classification_partial_treatment')).not.toContain('DEDUCTIBLE');
        expect(await functionOf('tax_classification_treatment_parts')).toContain('parts <> 2');
        expect(await functionOf('tax_classification_anschaffungsnahe')).not.toContain('ACQUISITION_AMBIGUOUS');
        await withMigrationLock(() => m0096.up(db));
        expect(await definition('tax_classification_treatment_part_kind')).toBe(latest.kind);
        expect(await functionOf('tax_classification_treatment_parts')).toBe(latest.parts);
        expect(await functionOf('tax_classification_anschaffungsnahe')).toContain('ACQUISITION_AMBIGUOUS');
      } finally {
        await downPool.end();
      }
    },
  );
});
