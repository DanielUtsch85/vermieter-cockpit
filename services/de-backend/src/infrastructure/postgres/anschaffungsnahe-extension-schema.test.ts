import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import type { NewTaxClassification } from '../../domains/taxation/index.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import type { PostgresTaxClassificationRepository } from './tax-classification-repository.js';
import { actor, databaseUrl, day, eur, reasonOf, REALM, useTaxWegDatabase, withMigrationLock } from './tax-weg.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-138 persistence (api/taxation.md §58B „Amendment of 2026-12-26: a capitalised source in the window without a
 * link“, „Migration“; Entscheidung des Projektinhabers, 2026-12-27, open questions 3 and 5): the extension marker through
 * the repository (stored, audited, read by the check) and migration 0090 past the repository (the fit with its
 * counter-check, the frozen field, `down` refused and `down` then `up`). Figures are synthetic.
 */
describe.skipIf(databaseUrl === undefined)('the extension marker (§58B Amendment of 2026-12-26, VC-X-138, migration 0090)', () => {
  const { ctx, split, booked, propertyReference, acquisition } = useTaxWegDatabase('anschaffungsnahe_extension_schema_test');
  let pool: pg.Pool;
  let classifications: PostgresTaxClassificationRepository;
  beforeAll(() => {
    ({ pool, classifications } = ctx);
  });
  const april = { from: day('2027-04-01'), until: day('2027-04-30'), progress: [], progressEstimated: null };
  const request = (sourceId: string, overrides: Partial<NewTaxClassification> = {}): NewTaxClassification => ({
    mreRealmId: REALM,
    sourceType: 'TRANSACTION_SPLIT',
    sourceId,
    taxCategory: 'MAINTENANCE',
    treatment: 'CAPITALIZED',
    reviewState: 'USER_CONFIRMED',
    supersedes: null,
    notes: null,
    sourceReferences: ['Rechnung (synthetisch)'],
    netAmount: eur('24000.00'),
    performance: april,
    ...overrides,
  });
  const created = async (r: NewTaxClassification) => {
    const outcome = await classifications.createClassification(r, actor);
    if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
    return outcome.classification;
  };
  /** A raise of 24,000.00 booked in May 2027 on a PropertyReference with an Acquisition (transfer 2026-03-15). */
  const raise = async () => {
    const pr = await propertyReference();
    const acq = await acquisition(pr);
    const { splitIds } = await booked([split('24000.00', 'MAINTENANCE', pr)], '2027-05-20');
    return { acq, sourceId: splitIds[0] as string };
  };

  describe('through the repository', () => {
    it('stored, in TAX_CLASSIFIED only when marked; the check lists the unlinked source, skips the marked one', async () => {
      const { acq, sourceId } = await raise();
      const today = day('2029-08-01');
      const unlinked = await created(request(sourceId));
      expect(unlinked).not.toHaveProperty('anschaffungsnaheExtension');
      const listed = await classifications.anschaffungsnaheCheck(acq, REALM, today);
      expect(listed?.unlinkedCapitalized.map((e) => [e.sourceId, e.reason])).toEqual([[sourceId, 'CAPITALIZED_NOT_LINKED']]);
      const marked = await created(request(sourceId, { anschaffungsnaheExtension: true, supersedes: unlinked.id }));
      expect(marked.anschaffungsnaheExtension).toBe(true);
      const row = await pool.query(`SELECT anschaffungsnahe_extension AS e FROM tax_classification WHERE id = ANY($1) ORDER BY created_at`, [
        [unlinked.id, marked.id],
      ]);
      expect(row.rows.map((r) => r.e)).toEqual([false, true]);
      const audit = async (id: string) =>
        (await pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [id])).rows[0].metadata;
      expect((await audit(marked.id)).anschaffungsnaheExtension).toBe(true);
      expect(await audit(unlinked.id)).not.toHaveProperty('anschaffungsnaheExtension');
      const skipped = await classifications.anschaffungsnaheCheck(acq, REALM, today);
      expect([skipped?.unlinkedCapitalized, skipped?.sources]).toEqual([[], []]);
    });
  });

  describe('0090 past the repository', () => {
    /** A copy of the stored row with `values` changed (`created_txid` left to the insert), past the repository; the id or the refusal. */
    const copy = async (id: string, values: Record<string, unknown>) => {
      const names = (
        await pool.query(
          `SELECT column_name AS c FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'tax_classification' AND column_name <> 'created_txid' ORDER BY ordinal_position`,
        )
      ).rows.map((r) => `"${r.c as string}"`);
      const list = names.join(', ');
      return pool
        .query(
          `INSERT INTO tax_classification (${list})
             SELECT ${list} FROM jsonb_populate_record(NULL::tax_classification, (SELECT to_jsonb(t) FROM tax_classification t WHERE t.id = $1) || $2::jsonb)
           RETURNING id`,
          [id, JSON.stringify({ id: crypto.randomUUID(), ...values })],
        )
        .then(
          (r) => r.rows[0].id as string,
          (error) => reasonOf(error),
        );
    };

    it('the fit: only CAPITALIZED, only MAINTENANCE or WEG_SPENDING, never with the link; the counter-check through the repository', async () => {
      const { acq, sourceId } = await raise();
      const deductible = await created(request(sourceId, { treatment: 'DEDUCTIBLE' }));
      const fit = 'tax_classification_anschaffungsnahe_extension_fit';
      expect(await copy(deductible.id, { anschaffungsnahe_extension: true })).toBe(fit);
      expect(await copy(deductible.id, { anschaffungsnahe_extension: true, treatment: 'CAPITALIZED', tax_category: 'OTHER_EXPENSE' })).toBe(fit);
      expect(
        await copy(deductible.id, {
          anschaffungsnahe_extension: true,
          treatment: 'CAPITALIZED',
          anschaffungsnahe_acquisition_id: acq,
          treatment_rule_code: 'DE_ANSCHAFFUNGSNAHE',
          treatment_rule_version: 1,
        }),
      ).toBe(fit);
      // Counter-check: the marker as the repository writes it, on CAPITALIZED MAINTENANCE without the link.
      const marked = await created(request(sourceId, { anschaffungsnaheExtension: true, supersedes: deductible.id }));
      expect(marked.anschaffungsnaheExtension).toBe(true);
      // The marker never changes (0083's frozen guard, extended by 0090), either way.
      const change = (id: string, value: boolean) =>
        pool.query(`UPDATE tax_classification SET anschaffungsnahe_extension = $2, version = version + 1 WHERE id = $1`, [id, value]).then(
          () => 'accepted',
          (error: { message?: string }) => error.message ?? '',
        );
      expect(await change(marked.id, false)).toContain('the WEG source and the fields of §58B and §59F never change');
      const plain = await created(request((await raise()).sourceId));
      expect(await change(plain.id, true)).toContain('the WEG source and the fields of §58B and §59F never change');
    });

    it('down refuses while a classification carries the marker (in a transaction rolled back either way)', { timeout: 120_000 }, async () => {
      const { sourceId } = await raise();
      await created(request(sourceId, { anschaffungsnaheExtension: true }));
      const migration = migrations['0090_anschaffungsnahe_extension'] as { down: (db: never) => Promise<void> };
      let outcome = '';
      await withMigrationLock(async () => {
        outcome = await createDatabase(pool)
          .transaction()
          .execute(async (trx) => {
            await migration.down(trx as never);
            throw new Error('accepted');
          })
          .then(
            () => 'accepted',
            (error: { message?: string }) => error.message ?? '',
          );
      });
      expect(outcome).toContain('down 0090: a classification is marked as an anschaffungsnahe extension');
      expect((await pool.query(`SELECT count(*)::int AS n FROM tax_classification WHERE anschaffungsnahe_extension`)).rows[0].n).toBeGreaterThan(0);
    });

    it('down without one restores 0083’s guard and drops the column and its CHECK; up again', { timeout: 120_000 }, async () => {
      const downSchema = testSchemaName('anschaffungsnahe_extension_down_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${downSchema}"`);
      const downPool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 2 });
      try {
        await migrateToLatest(downPool, { migrationTableSchema: downSchema });
        const migration = migrations['0090_anschaffungsnahe_extension'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
        const db = createDatabase(downPool) as never;
        const column = async () =>
          (
            await downPool.query(
              `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'tax_classification' AND column_name = 'anschaffungsnahe_extension'`,
              [downSchema],
            )
          ).rows.length;
        const constraint = async () =>
          (
            await downPool.query(
              `SELECT 1 FROM pg_constraint WHERE conname = 'tax_classification_anschaffungsnahe_extension_fit' AND connamespace = $1::regnamespace`,
              [downSchema],
            )
          ).rows.length;
        const guard = async () =>
          (
            await downPool.query(`SELECT prosrc FROM pg_proc WHERE proname = 'tax_classification_weg_source_fixed' AND pronamespace = $1::regnamespace`, [
              downSchema,
            ])
          ).rows[0]?.prosrc as string;
        expect([await column(), await constraint(), await guard()]).toEqual([1, 1, expect.stringContaining('anschaffungsnahe_extension')]);
        await withMigrationLock(() => migration.down(db));
        expect([await column(), await constraint()]).toEqual([0, 0]);
        expect(await guard()).toContain('cost_line_itemized');
        expect(await guard()).not.toContain('anschaffungsnahe_extension');
        await withMigrationLock(() => migration.up(db));
        expect([await column(), await constraint(), await guard()]).toEqual([1, 1, expect.stringContaining('anschaffungsnahe_extension')]);
      } finally {
        await downPool.end();
        await withMigrationLock(() => admin.query(`DROP SCHEMA "${downSchema}" CASCADE`));
        await admin.end();
      }
    });
  });
});
