import { sql } from 'kysely';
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
 * VC-X-138 Part 2 persistence (api/taxation.md §58B „Amendment of 2026-12-27: the anschaffungsnahe treatment of a
 * source“, „Migration“; Entscheidung des Projektinhabers, 2026-12-28, questions 2, 3 and 6): the treatment through the
 * repository (stored, audited, read by the check), migration 0093 past the repository (the CHECK with its counter-checks,
 * the frozen fields both ways), the backfill of 0090's marker, `down` refused, and `down` then `up` (with 0090's own
 * `down`/`up` in between; this file replaces 0090's schema test, whose column 0093 drops). Figures are synthetic.
 */
type Migration = { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const m0090 = migrations['0090_anschaffungsnahe_extension'] as Migration;
const m0093 = migrations['0093_anschaffungsnahe_treatment'] as Migration;
/** 0096 (VC-X-156): its partial-treatment CHECK names `anschaffungsnahe_treatment`, so it is rolled back before 0093 and applied again after. */
const m0096 = migrations['0096_treatment_part_before_transfer'] as Migration;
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
const EXCLUDED_EXTENSION = { anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' } as const;

function fixtures(name: `${string}_test`) {
  const { ctx, split, booked, propertyReference, acquisition, member, statement } = useTaxWegDatabase(name);
  const h = {} as { pool: pg.Pool; classifications: PostgresTaxClassificationRepository };
  beforeAll(() => {
    Object.assign(h, { pool: ctx.pool, classifications: ctx.classifications });
  });
  const created = async (r: NewTaxClassification) => {
    const outcome = await h.classifications.createClassification(r, actor);
    if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
    return outcome.classification;
  };
  /** A source of 24,000.00 booked in May 2027 on a PropertyReference with an Acquisition (transfer 2026-03-15). */
  const raise = async () => {
    const pr = await propertyReference();
    const acq = await acquisition(pr);
    const { splitIds } = await booked([split('24000.00', 'MAINTENANCE', pr)], '2027-05-20');
    return { acq, sourceId: splitIds[0] as string };
  };
  const audit = async (id: string) =>
    (await h.pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [id])).rows[0].metadata;
  /**
   * The migration's `down` (and `up`) in a transaction rolled back either way; the error's message, or `accepted`. The
   * caller holds the migration lock around it (`withMigrationLock(() => rolledBack(…, set))`, migration-lock-discipline).
   */
  const rolledBack = async (work: (trx: never) => Promise<void>, set: (outcome: string) => void) => {
    set(
      await createDatabase(h.pool)
        .transaction()
        .execute(async (trx) => {
          await work(trx as never);
          throw new Error('accepted');
        })
        .then(
          () => 'accepted',
          (error: { message?: string }) => error.message ?? '',
        ),
    );
  };
  return { h, created, raise, audit, rolledBack, member, statement };
}

describe.skipIf(databaseUrl === undefined)('the anschaffungsnahe treatment (§58B Amendment of 2026-12-27, VC-X-138 Part 2, migration 0093)', () => {
  const { h, created, raise, audit, rolledBack, member, statement } = fixtures('anschaffungsnahe_treatment_schema_test');
  const today = day('2029-08-01');

  describe('through the repository', () => {
    it('each value stored and read back, in TAX_CLASSIFIED only when set; the check sums COUNTS, lists EXCLUDED in excluded, OPEN in unlinkedCapitalized', async () => {
      const { acq, sourceId } = await raise();
      const plain = await created(request(sourceId));
      expect(plain).not.toHaveProperty('anschaffungsnaheTreatment');
      expect(await audit(plain.id)).not.toHaveProperty('anschaffungsnaheTreatment');
      const check = () => h.classifications.anschaffungsnaheCheck(acq, REALM, today);
      expect((await check())?.unlinkedCapitalized.map((e) => [e.sourceId, e.reason])).toEqual([[sourceId, 'CAPITALIZED_NOT_LINKED']]);
      const counts = await created(request(sourceId, { anschaffungsnaheTreatment: 'COUNTS', supersedes: plain.id }));
      expect([counts.anschaffungsnaheTreatment, counts.anschaffungsnaheExclusionReason]).toEqual(['COUNTS', undefined]);
      expect([(await audit(counts.id)).anschaffungsnaheTreatment, await audit(counts.id)]).toEqual([
        'COUNTS',
        expect.not.objectContaining({ anschaffungsnaheExclusionReason: expect.anything() }),
      ]);
      const summed = await check();
      expect([summed?.sources.map((e) => e.sourceId), summed?.unlinkedCapitalized, summed?.sum.amount]).toEqual([[sourceId], [], '24000.00']);
      const excluded = await created(request(sourceId, { ...EXCLUDED_EXTENSION, supersedes: counts.id }));
      expect([excluded.anschaffungsnaheTreatment, excluded.anschaffungsnaheExclusionReason]).toEqual(['EXCLUDED', 'EXTENSION']);
      expect(await audit(excluded.id)).toMatchObject({ anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' });
      const listed = await check();
      expect([listed?.sources, listed?.unlinkedCapitalized, listed?.sum.amount]).toEqual([[], [], '0.00']);
      expect(listed?.excluded.map((e) => [e.sourceId, e.reason, e.exclusionReason])).toEqual([[sourceId, 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
      const open = await created(request(sourceId, { anschaffungsnaheTreatment: 'OPEN', supersedes: excluded.id }));
      expect(open.anschaffungsnaheTreatment).toBe('OPEN');
      expect((await check())?.unlinkedCapitalized.map((e) => e.sourceId)).toEqual([sourceId]);
      const rows = await h.pool.query(
        `SELECT anschaffungsnahe_treatment AS t, anschaffungsnahe_exclusion_reason AS r FROM tax_classification WHERE id = ANY($1) ORDER BY created_at`,
        [[plain.id, counts.id, excluded.id, open.id]],
      );
      expect(rows.rows.map((r) => [r.t, r.r])).toEqual([
        [null, null],
        ['COUNTS', null],
        ['EXCLUDED', 'EXTENSION'],
        ['OPEN', null],
      ]);
    });

    it('a deductible source EXCLUDED/LATER_DAMAGE with evidence is stored; without evidence EXCLUSION_EVIDENCE_REQUIRED, nothing stored', async () => {
      const { sourceId } = await raise();
      const deductible = { treatment: 'DEDUCTIBLE', anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'LATER_DAMAGE' } as const;
      const refused = await h.classifications.createClassification(request(sourceId, { ...deductible, sourceReferences: [] }), actor);
      expect(refused).toEqual({ kind: 'EXCLUSION_EVIDENCE_REQUIRED' });
      expect((await h.pool.query(`SELECT count(*)::int AS n FROM tax_classification WHERE transaction_split_id = $1`, [sourceId])).rows[0].n).toBe(0);
      const stored = await created(request(sourceId, deductible));
      expect([stored.treatment, stored.anschaffungsnaheTreatment, stored.anschaffungsnaheExclusionReason]).toEqual(['DEDUCTIBLE', 'EXCLUDED', 'LATER_DAMAGE']);
    });
  });

  describe('0093 past the repository', () => {
    /** A copy of the stored row with `values` changed (`created_txid` left to the insert), past the repository; the id or the refusal. */
    const copy = async (id: string, values: Record<string, unknown>) => {
      const names = (
        await h.pool.query(
          `SELECT column_name AS c FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'tax_classification' AND column_name <> 'created_txid' ORDER BY ordinal_position`,
        )
      ).rows.map((r) => `"${r.c as string}"`);
      const list = names.join(', ');
      return h.pool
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
    const fit = 'tax_classification_anschaffungsnahe_treatment_fit';

    it('the CHECK (rules 2 and 4), each refusal past the repository; the counter-checks through it', async () => {
      const { acq, sourceId } = await raise();
      const capitalized = await created(request(sourceId));
      const t = (treatment: string | null, reason: string | null = null) => ({
        anschaffungsnahe_treatment: treatment,
        anschaffungsnahe_exclusion_reason: reason,
      });
      // The values and the reason exactly with EXCLUDED.
      expect(await copy(capitalized.id, t('COUNTED'))).toBe(fit);
      expect(await copy(capitalized.id, t('EXCLUDED', 'OTHER'))).toBe(fit);
      expect(await copy(capitalized.id, t('EXCLUDED'))).toBe(fit);
      expect(await copy(capitalized.id, t('COUNTS', 'EXTENSION'))).toBe(fit);
      expect(await copy(capitalized.id, t(null, 'EXTENSION'))).toBe(fit);
      // Only on an Erhaltung line without the link.
      expect(await copy(capitalized.id, { ...t('COUNTS'), tax_category: 'OTHER_EXPENSE' })).toBe(fit);
      expect(
        await copy(capitalized.id, {
          ...t('COUNTS'),
          anschaffungsnahe_acquisition_id: acq,
          treatment_rule_code: 'DE_ANSCHAFFUNGSNAHE',
          treatment_rule_version: 1,
        }),
      ).toBe(fit);
      // DEDUCTIBLE: only EXCLUDED with LATER_DAMAGE or NOT_BUILDING_WORK.
      for (const values of [t('COUNTS'), t('OPEN'), t('EXCLUDED', 'EXTENSION'), t('EXCLUDED', 'ANNUAL_MAINTENANCE')]) {
        expect(await copy(capitalized.id, { ...values, treatment: 'DEDUCTIBLE' })).toBe(fit);
      }
      // ANNUAL_MAINTENANCE only with annually_recurring; with annually_recurring only EXCLUDED/ANNUAL_MAINTENANCE.
      expect(await copy(capitalized.id, t('EXCLUDED', 'ANNUAL_MAINTENANCE'))).toBe(fit);
      for (const values of [t('COUNTS'), t('OPEN'), t('EXCLUDED', 'EXTENSION'), t('EXCLUDED', 'LATER_DAMAGE')]) {
        expect(await copy(capitalized.id, { ...values, annually_recurring: true })).toBe(fit);
      }
      // Counter-checks: each allowed combination as the repository writes it.
      const recurring = await created(
        request((await raise()).sourceId, {
          annuallyRecurring: true,
          anschaffungsnaheTreatment: 'EXCLUDED',
          anschaffungsnaheExclusionReason: 'ANNUAL_MAINTENANCE',
        }),
      );
      expect(recurring.anschaffungsnaheExclusionReason).toBe('ANNUAL_MAINTENANCE');
      for (const reason of ['LATER_DAMAGE', 'NOT_BUILDING_WORK'] as const) {
        const d = await created(
          request((await raise()).sourceId, { treatment: 'DEDUCTIBLE', anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: reason }),
        );
        expect(d.anschaffungsnaheExclusionReason).toBe(reason);
      }
      for (const value of ['COUNTS', 'OPEN'] as const) {
        expect((await created(request((await raise()).sourceId, { anschaffungsnaheTreatment: value }))).anschaffungsnaheTreatment).toBe(value);
      }
    });

    it('a WEG statement cost line never takes the field, past the API: DEDUCTIBLE EXCLUDED/LATER_DAMAGE refused by the CHECK; without it accepted', async () => {
      const line = {
        position: 3,
        account: 'Instandsetzung Fassade',
        group: 'NON_RECOVERABLE',
        allocationKey: 'MEA',
        allocationTotal: null,
        allocationShare: null,
        totalAmount: eur('2000.00'),
        unitShare: eur('2000.00'),
        classification: null,
      } as const;
      const st = await statement((await member()).membershipId, {
        financialYear: 2027,
        periodFrom: day('2027-01-01'),
        periodUntil: day('2027-12-31'),
        costLines: [line],
      });
      const insert = (values: Record<string, unknown>) => {
        const row: Record<string, unknown> = {
          mre_realm_id: REALM,
          source_type: 'WEG_STATEMENT_COST_LINE',
          tax_category: 'MAINTENANCE',
          treatment: 'DEDUCTIBLE',
          review_state: 'USER_CONFIRMED',
          rule_code: 'DE_ANSCHAFFUNGSNAHE',
          rule_version: 1,
          created_by: 'x',
          weg_annual_statement_id: st,
          weg_cost_line_position: 3,
          weg_cost_line_unit_share: '2000.00',
          ...values,
        };
        const columns = Object.keys(row);
        return h.pool
          .query(
            `INSERT INTO tax_classification (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
            Object.values(row),
          )
          .then(
            (r) => r.rows[0].id as string,
            (error) => reasonOf(error),
          );
      };
      for (const reason of ['LATER_DAMAGE', 'NOT_BUILDING_WORK']) {
        expect(await insert({ anschaffungsnahe_treatment: 'EXCLUDED', anschaffungsnahe_exclusion_reason: reason })).toBe(fit);
      }
      // Counter-check: the same line without the field is accepted.
      expect(await insert({})).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('the two fields never change (0083’s frozen guard, extended by 0093), either way', async () => {
      const { sourceId } = await raise();
      const excluded = await created(request(sourceId, EXCLUDED_EXTENSION));
      const change = (id: string, treatment: string | null, reason: string | null) =>
        h.pool
          .query(`UPDATE tax_classification SET anschaffungsnahe_treatment = $2, anschaffungsnahe_exclusion_reason = $3, version = version + 1 WHERE id = $1`, [
            id,
            treatment,
            reason,
          ])
          .then(
            () => 'accepted',
            (error: { message?: string }) => error.message ?? '',
          );
      const frozen = 'the WEG source and the fields of §58B and §59F never change';
      expect(await change(excluded.id, null, null)).toContain(frozen);
      expect(await change(excluded.id, 'EXCLUDED', 'LATER_DAMAGE')).toContain(frozen);
      const plain = await created(request((await raise()).sourceId));
      expect(await change(plain.id, 'OPEN', null)).toContain(frozen);
    });

    it('down refuses while a classification carries another value than EXCLUDED/EXTENSION (rolled back either way)', { timeout: 120_000 }, async () => {
      await created(request((await raise()).sourceId, { anschaffungsnaheTreatment: 'COUNTS' }));
      let refused = '';
      await withMigrationLock(() =>
        rolledBack(
          (trx) => m0093.down(trx),
          (o) => (refused = o),
        ),
      );
      expect(refused).toContain('down 0093: a classification carries an anschaffungsnahe treatment other than EXCLUDED/EXTENSION');
      expect((await h.pool.query(`SELECT count(*)::int AS n FROM tax_classification WHERE anschaffungsnahe_treatment = 'COUNTS'`)).rows[0].n).toBeGreaterThan(
        0,
      );
    });
  });
});

describe.skipIf(databaseUrl === undefined)('the backfill of 0090’s marker (VC-X-138 Part 2, decided question 6, edge case 11)', () => {
  const { h, created, raise, audit, rolledBack } = fixtures('anschaffungsnahe_treatment_backfill_test');

  it(
    'down sets the marker on EXCLUDED/EXTENSION rows; up converts them back (true → EXCLUDED/EXTENSION) and leaves the others; the AuditRecord as written',
    { timeout: 120_000 },
    async () => {
      const { acq, sourceId } = await raise();
      const marked = await created(request(sourceId, EXCLUDED_EXTENSION));
      const other = await created(request((await raise()).sourceId));
      const before = await audit(marked.id);
      const marker = async () =>
        (
          await h.pool.query(`SELECT id, anschaffungsnahe_extension AS e FROM tax_classification WHERE id = ANY($1) ORDER BY created_at`, [
            [marked.id, other.id],
          ])
        ).rows.map((r) => r.e);
      // Each in one transaction, as the Migrator runs it (ALTER TABLE after the UPDATE needs no pending trigger event).
      const inTransaction = (step: Migration['up']) =>
        withMigrationLock(() =>
          createDatabase(h.pool)
            .transaction()
            .execute((trx) => step(trx as never)),
        );
      await inTransaction(m0096.down);
      await inTransaction(m0093.down);
      expect(await marker()).toEqual([true, false]);
      await inTransaction(m0093.up);
      await inTransaction(m0096.up);
      const read = await h.classifications.findClassification(marked.id, REALM);
      expect([read?.anschaffungsnaheTreatment, read?.anschaffungsnaheExclusionReason, read?.version]).toEqual(['EXCLUDED', 'EXTENSION', marked.version]);
      const untouched = await h.classifications.findClassification(other.id, REALM);
      expect(untouched).not.toHaveProperty('anschaffungsnaheTreatment');
      expect(await audit(marked.id)).toEqual(before);
      const check = await h.classifications.anschaffungsnaheCheck(acq, REALM, day('2029-08-01'));
      expect(check?.excluded.map((e) => [e.sourceId, e.reason, e.exclusionReason])).toEqual([[sourceId, 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
    },
  );

  it('up refuses a marked row that is annually recurring (0090 allowed it, rule 4 does not; its conversion is not decided)', { timeout: 120_000 }, async () => {
    // Recurring without the field (so 0093's down accepts the schema), then marked past the repository after down.
    const recurring = await created(request((await raise()).sourceId, { annuallyRecurring: true }));
    let outcome = '';
    await withMigrationLock(() =>
      rolledBack(
        async (trx) => {
          await m0093.down(trx);
          // Past the repository, as 0090 let it be written: the marker beside annually_recurring (its own row).
          // Its guards off for this one statement, in the rolled-back transaction (the row as 0090's CHECK lets it be).
          await sql`ALTER TABLE tax_classification DISABLE TRIGGER tax_classification_frozen`.execute(trx);
          await sql`ALTER TABLE tax_classification DISABLE TRIGGER tax_classification_weg_source_fixed`.execute(trx);
          await sql`UPDATE tax_classification SET anschaffungsnahe_extension = true WHERE id = ${recurring.id}`.execute(trx);
          // The deferred checks of that UPDATE run now, so the ALTER TABLE after it finds no pending trigger event.
          await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx);
          await sql`SET CONSTRAINTS ALL DEFERRED`.execute(trx);
          await sql`ALTER TABLE tax_classification ENABLE TRIGGER tax_classification_weg_source_fixed`.execute(trx);
          await sql`ALTER TABLE tax_classification ENABLE TRIGGER tax_classification_frozen`.execute(trx);
          await m0093.up(trx);
        },
        (o) => (outcome = o),
      ),
    );
    expect(outcome).toContain('up 0093: a classification marked as an anschaffungsnahe extension is annually recurring');
  });
});

describe.skipIf(databaseUrl === undefined)('0093 and 0090 down then up (VC-X-138 Part 2)', () => {
  it('0093 down restores 0090’s column, CHECK and guard; 0090 down drops them; both up again', { timeout: 120_000 }, async () => {
    const downSchema = testSchemaName('anschaffungsnahe_treatment_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${downSchema}"`);
    const downPool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 2 });
    try {
      await migrateToLatest(downPool, { migrationTableSchema: downSchema });
      const db = createDatabase(downPool) as never;
      const columns = async () =>
        (
          await downPool.query(
            `SELECT column_name AS c FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'tax_classification' AND column_name LIKE 'anschaffungsnahe\\_%' AND column_name <> 'anschaffungsnahe_acquisition_id' ORDER BY column_name`,
            [downSchema],
          )
        ).rows.map((r) => r.c as string);
      const constraints = async () =>
        (
          await downPool.query(
            `SELECT conname FROM pg_constraint WHERE conname LIKE 'tax_classification_anschaffungsnahe_%_fit' AND connamespace = $1::regnamespace ORDER BY conname`,
            [downSchema],
          )
        ).rows.map((r) => r.conname as string);
      const guard = async () =>
        (
          await downPool.query(`SELECT prosrc FROM pg_proc WHERE proname = 'tax_classification_weg_source_fixed' AND pronamespace = $1::regnamespace`, [
            downSchema,
          ])
        ).rows[0]?.prosrc as string;
      const latest = async () => {
        expect(await columns()).toEqual(['anschaffungsnahe_exclusion_reason', 'anschaffungsnahe_treatment']);
        expect(await constraints()).toEqual(['tax_classification_anschaffungsnahe_treatment_fit']);
        expect(await guard()).toContain('NEW.anschaffungsnahe_treatment, NEW.anschaffungsnahe_exclusion_reason');
        expect(await guard()).not.toContain('anschaffungsnahe_extension');
      };
      await latest();
      await withMigrationLock(() => m0096.down(db));
      await withMigrationLock(() => m0093.down(db));
      expect([await columns(), await constraints()]).toEqual([['anschaffungsnahe_extension'], ['tax_classification_anschaffungsnahe_extension_fit']]);
      expect(await guard()).toContain('NEW.anschaffungsnahe_extension');
      expect(await guard()).not.toContain('anschaffungsnahe_treatment');
      await withMigrationLock(() => m0090.down(db));
      expect([await columns(), await constraints()]).toEqual([[], []]);
      expect(await guard()).toContain('cost_line_itemized');
      await withMigrationLock(() => m0090.up(db));
      await withMigrationLock(() => m0093.up(db));
      await withMigrationLock(() => m0096.up(db));
      await latest();
    } finally {
      await downPool.end();
      await withMigrationLock(() => admin.query(`DROP SCHEMA "${downSchema}" CASCADE`));
      await admin.end();
    }
  });
});
