import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import type { NewTaxClassification } from '../../domains/taxation/index.js';
import type { NewStatementCostLine } from '../../domains/weg/index.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import type { PostgresTaxClassificationRepository } from './tax-classification-repository.js';
import { actor, databaseUrl, day, eur, OTHER_REALM, reasonOf, REALM, useTaxWegDatabase, withMigrationLock } from './tax-weg.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-56 persistence (api-design.md §58M "Amendment: the Hausgeld maintenance share above 15 %", migration 0083;
 * Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20): a cost line capitalised on the anschaffungsnahe check
 * through the repository (itemised, the evidence, the link, the audit), and 0083 past the repository (the fit with its
 * counter-checks, the frozen fact, the parts of a partial treatment, `down`). Figures and names are synthetic.
 */

const cost = (position: number, account: string, unitShare: string): NewStatementCostLine => ({
  position,
  account,
  group: 'NON_RECOVERABLE',
  allocationKey: 'MEA',
  allocationTotal: null,
  allocationShare: null,
  totalAmount: eur(unitShare),
  unitShare: eur(unitShare),
  classification: null,
});
const LINES = [cost(3, 'Instandsetzung Fassade', '2000.00'), cost(4, 'Verwaltervergütung', '600.00'), cost(6, 'Gutschrift', '-119.00')];
const YEAR_2027 = { financialYear: 2027, periodFrom: day('2027-01-01'), periodUntil: day('2027-12-31'), costLines: LINES } as const;
const YEAR_2029 = {
  financialYear: 2029,
  periodFrom: day('2029-01-01'),
  periodUntil: day('2029-12-31'),
  costLines: [cost(2, 'Dachrinnen', '3000.00')],
} as const;
const UUID_RE = /^[0-9a-f-]{36}$/;

describe.skipIf(databaseUrl === undefined)('a cost line capitalised on the check (§58M Amendment, VC-X-56, migration 0083)', () => {
  const { ctx, member, statement, acquisition } = useTaxWegDatabase('tax_hausgeld_capitalized_test');
  let pool: pg.Pool;
  let classifications: PostgresTaxClassificationRepository;
  beforeAll(() => {
    ({ pool, classifications } = ctx);
  });

  /** A statement of 2027 and a confirmed Acquisition (transfer 2026-03-15) of the same PropertyReference. */
  const setup = async (year: typeof YEAR_2027 | typeof YEAR_2029 = YEAR_2027) => {
    const { membershipId, pr } = await member();
    return { st: await statement(membershipId, year), acq: await acquisition(pr), pr };
  };
  const request = (sourceId: string, sourcePosition: number, overrides: Partial<NewTaxClassification> = {}): NewTaxClassification => ({
    mreRealmId: REALM,
    sourceType: 'WEG_STATEMENT_COST_LINE',
    sourceId,
    sourcePosition,
    taxCategory: 'MAINTENANCE',
    treatment: 'DEDUCTIBLE',
    reviewState: 'USER_CONFIRMED',
    supersedes: null,
    notes: null,
    sourceReferences: [],
    ...overrides,
  });
  const performance = { from: day('2027-06-01'), until: day('2027-07-15'), progress: [], progressEstimated: null };
  const capitalise = (acq: string) =>
    ({ treatment: 'CAPITALIZED', anschaffungsnaheAcquisitionId: acq, itemized: true, sourceReferences: ['Rechnung der Verwaltung'], performance }) as const;
  const create = (r: NewTaxClassification) => classifications.createClassification(r, actor);

  describe('through the repository', () => {
    it('CAPITALIZED, itemised, with the link: treatmentRule DE_ANSCHAFFUNGSNAHE@1, cost_line_itemized stored, costLineItemized in the audit', async () => {
      const { st, acq } = await setup();
      const outcome = await create(request(st, 3, { ...capitalise(acq), netAmount: eur('1680.67') }));
      if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
      expect(outcome.classification).toMatchObject({
        treatment: 'CAPITALIZED',
        anschaffungsnaheAcquisitionId: acq,
        treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
        costLine: { unitShare: eur('2000.00'), itemized: true },
      });
      const row = await pool.query(`SELECT cost_line_itemized FROM tax_classification WHERE id = $1`, [outcome.classification.id]);
      expect(row.rows).toEqual([{ cost_line_itemized: true }]);
      const audit = await pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1`, [outcome.classification.id]);
      expect(audit.rows[0].metadata).toMatchObject({ costLineItemized: true });
      // A DEDUCTIBLE line not itemised: no key in the audit, false stored and read.
      const plain = await create(request(st, 4, { netAmount: eur('504.20') }));
      if (plain.kind !== 'CREATED') throw new Error(plain.kind);
      expect(plain.classification.costLine).toEqual({ unitShare: eur('600.00'), itemized: false });
      expect((await pool.query(`SELECT metadata FROM audit_record WHERE entity_id = $1`, [plain.classification.id])).rows[0].metadata).not.toHaveProperty(
        'costLineItemized',
      );
      // Read back through the history (toDomain).
      expect((await classifications.listHistory('WEG_STATEMENT_COST_LINE', st, REALM, 3))?.map((c) => c.costLine)).toEqual([
        { unitShare: eur('2000.00'), itemized: true },
      ]);
    });

    it('the refusals in order, nothing written: TREATMENT_NOT_ALLOWED (no link), ITEMIZED_EVIDENCE_REQUIRED, HAUSGELD_LINE_NOT_ITEMIZED; another Realm’s Acquisition', async () => {
      const { st, acq } = await setup();
      const before = (await pool.query(`SELECT count(*)::int AS n FROM tax_classification`)).rows[0].n;
      expect((await create(request(st, 3, { ...capitalise(acq), anschaffungsnaheAcquisitionId: null }))).kind).toBe('TREATMENT_NOT_ALLOWED');
      expect((await create(request(st, 3, { ...capitalise(acq), sourceReferences: [] }))).kind).toBe('ITEMIZED_EVIDENCE_REQUIRED');
      expect(await create(request(st, 3, { ...capitalise(acq), itemized: false }))).toMatchObject({
        kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
        reason: 'HAUSGELD_LINE_NOT_ITEMIZED',
      });
      const { pr: otherPr } = await member({ realm: OTHER_REALM });
      const foreign = await acquisition(otherPr, { realm: OTHER_REALM });
      expect((await create(request(st, 3, capitalise(foreign)))).kind).toBe('ACQUISITION_NOT_FOUND');
      expect((await pool.query(`SELECT count(*)::int AS n FROM tax_classification`)).rows[0].n).toBe(before);
    });

    it('a line across the window’s end partially treated: two parts summing to the printed share; superseded by DEDUCTIBLE (the „Rückabwicklung“)', async () => {
      const { st, acq } = await setup(YEAR_2029);
      const across = {
        from: day('2029-02-15'),
        until: day('2029-04-14'),
        progress: [{ through: day('2029-03-15'), amount: eur('1500.00') }],
        progressEstimated: false,
      };
      const outcome = await create(request(st, 2, { ...capitalise(acq), performance: across, partialTreatment: true }));
      if (outcome.kind !== 'CREATED') throw new Error(JSON.stringify(outcome));
      const parts = await pool.query(`SELECT treatment, amount::text FROM tax_classification_treatment_part WHERE classification_id = $1 ORDER BY position`, [
        outcome.classification.id,
      ]);
      expect(parts.rows).toEqual([
        { treatment: 'CAPITALIZED', amount: '1500.00' },
        { treatment: 'DEDUCTIBLE', amount: '1500.00' },
      ]);
      const back = await create(request(st, 2, { supersedes: outcome.classification.id, netAmount: eur('2521.01') }));
      expect(back).toMatchObject({ kind: 'CREATED', classification: { treatment: 'DEDUCTIBLE', costLine: { itemized: false } } });
    });
  });

  describe('0083 past the repository', () => {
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
        ...values,
      };
      const columns = Object.keys(row);
      return pool
        .query(
          `INSERT INTO tax_classification (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
          Object.values(row),
        )
        .then(
          (r) => r.rows[0].id as string,
          (error) => reasonOf(error),
        );
    };
    const lineRow = (st: string, position: number, share: string, extra: Record<string, unknown> = {}) =>
      insert({ weg_annual_statement_id: st, weg_cost_line_position: position, weg_cost_line_unit_share: share, ...extra });
    const capitalisedRow = (acq: string) => ({
      treatment: 'CAPITALIZED',
      cost_line_itemized: true,
      anschaffungsnahe_acquisition_id: acq,
      treatment_rule_code: 'DE_ANSCHAFFUNGSNAHE',
      treatment_rule_version: 1,
      performed_from: '2027-06-01',
      performed_until: '2027-07-15',
    });

    it('the fit: CAPITALIZED only itemised, with the link and DE_ANSCHAFFUNGSNAHE; itemised only on MAINTENANCE and on a cost line; each with its counter-check', async () => {
      const { st, acq } = await setup();
      const fit = 'tax_classification_cost_line_fit';
      expect(await lineRow(st, 3, '2000.00', { ...capitalisedRow(acq), cost_line_itemized: false })).toBe(fit);
      expect(await lineRow(st, 3, '2000.00', { ...capitalisedRow(acq), anschaffungsnahe_acquisition_id: null })).not.toMatch(UUID_RE);
      expect(await lineRow(st, 3, '2000.00', { ...capitalisedRow(acq), treatment_rule_code: null, treatment_rule_version: null })).not.toMatch(UUID_RE);
      expect(await lineRow(st, 3, '2000.00', { ...capitalisedRow(acq), treatment_rule_code: 'DE_CONSTRUCTION_PERIOD_INTEREST' })).not.toMatch(UUID_RE);
      expect(await lineRow(st, 3, '2000.00', { ...capitalisedRow(acq), tax_year: 2027 })).toBe(fit);
      expect(await lineRow(st, 4, '600.00', { tax_category: 'NOT_RELEVANT', treatment: 'NOT_RELEVANT', cost_line_itemized: true })).toBe(fit);
      const linked = { anschaffungsnahe_acquisition_id: acq, treatment_rule_code: 'DE_ANSCHAFFUNGSNAHE', treatment_rule_version: 1 };
      expect(await lineRow(st, 4, '600.00', { ...linked, performed_from: '2027-06-01', performed_until: '2027-07-15' })).not.toMatch(UUID_RE);
      // Itemised on another source type: refused.
      const withdrawal = await insert({
        source_type: 'WEG_RESERVE_WITHDRAWAL',
        tax_category: 'WEG_SPENDING',
        rule_code: 'DE_WEG_SPENDING',
        weg_annual_statement_id: st,
        weg_reserve_position: 1,
        weg_withdrawal_unit_share: '1000.00',
        cost_line_itemized: true,
      });
      expect(withdrawal).toBe(fit);
      // Counter-checks: the capitalisation as the repository writes it, and an itemised DEDUCTIBLE line, are accepted.
      expect(await lineRow(st, 3, '2000.00', capitalisedRow(acq))).toMatch(UUID_RE);
      expect(await lineRow(st, 4, '600.00', { cost_line_itemized: true })).toMatch(UUID_RE);
      // The fact never changes (0069's frozen guard, extended).
      const id = (await pool.query(`SELECT id FROM tax_classification WHERE weg_annual_statement_id = $1 AND weg_cost_line_position = 4`, [st])).rows[0].id;
      const changed = await pool.query(`UPDATE tax_classification SET cost_line_itemized = false, version = version + 1 WHERE id = $1`, [id]).then(
        () => 'accepted',
        (error: { message?: string }) => error.message ?? '',
      );
      expect(changed).toContain('the WEG source and the fields of §58B and §59F never change');
    });

    it('a cost line’s partial treatment: its two parts must sum to the printed share (0062’s deferred trigger, the share by its absolute value)', async () => {
      const { st, acq } = await setup(YEAR_2029);
      const partial = { ...capitalisedRow(acq), partial_treatment: true, performed_from: '2029-02-15', performed_until: '2029-04-14' };
      const write = async (amounts: [string, string]) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const cols = Object.entries({
            mre_realm_id: REALM,
            source_type: 'WEG_STATEMENT_COST_LINE',
            tax_category: 'MAINTENANCE',
            review_state: 'USER_CONFIRMED',
            rule_code: 'DE_ANSCHAFFUNGSNAHE',
            rule_version: 1,
            created_by: 'x',
            weg_annual_statement_id: st,
            weg_cost_line_position: 2,
            weg_cost_line_unit_share: '3000.00',
            ...partial,
          });
          const { rows } = await client.query(
            `INSERT INTO tax_classification (${cols.map(([k]) => k).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
            cols.map(([, v]) => v),
          );
          const id = rows[0].id as string;
          await client.query(
            `INSERT INTO tax_classification_treatment_part (classification_id, position, treatment, amount) VALUES ($1, 1, 'CAPITALIZED', $2), ($1, 2, 'DEDUCTIBLE', $3)`,
            [id, amounts[0], amounts[1]],
          );
          await client.query('COMMIT');
          return 'accepted';
        } catch (error) {
          await client.query('ROLLBACK');
          return (error as { message?: string }).message ?? '';
        } finally {
          client.release();
        }
      };
      // VC-X-156 (0096) words the refusal anew: the parts its dates call for, summing to the source's amount.
      expect(await write(['1500.00', '1499.99'])).toContain("summing to the source's amount");
      // Counter-check: the parts summing to the printed share.
      expect(await write(['1500.00', '1500.00'])).toBe('accepted');
    });

    it('the recorded component’s source type takes a cost line', async () => {
      const def = await pool.query(
        `SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'depreciation_schedule_version_component_source_type_check' AND connamespace = current_schema()::regnamespace`,
      );
      expect(def.rows[0].d).toContain('WEG_STATEMENT_COST_LINE');
    });

    it('down refuses while a cost line is CAPITALIZED or itemised (in a transaction rolled back either way)', { timeout: 120_000 }, async () => {
      const { st, acq } = await setup();
      expect(await lineRow(st, 3, '2000.00', capitalisedRow(acq))).toMatch(UUID_RE);
      const migration = migrations['0083_hausgeld_cost_line_capitalized'] as { down: (db: never) => Promise<void> };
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
      expect(outcome).toContain('down 0083: a WEG statement cost line is classified CAPITALIZED, itemised or partially treated');
      expect((await pool.query(`SELECT count(*)::int AS n FROM tax_classification WHERE cost_line_itemized`)).rows[0].n).toBeGreaterThan(0);
    });

    it(
      'down without one restores 0068’s fit, 0062’s function, 0069’s guard and 0052’s CHECK; a DEDUCTIBLE row stays; up again',
      { timeout: 120_000 },
      async () => {
        const downSchema = testSchemaName('tax_hausgeld_capitalized_down_test');
        const admin = new pg.Client({ connectionString: databaseUrl });
        await admin.connect();
        await admin.query(`CREATE SCHEMA "${downSchema}"`);
        await admin.end();
        const downPool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema} -c application_name=${downSchema}`, max: 2 });
        try {
          await migrateToLatest(downPool, { migrationTableSchema: downSchema });
          const migration = migrations['0083_hausgeld_cost_line_capitalized'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
          const db = createDatabase(downPool) as never;
          const definition = async (name: string) =>
            (
              await downPool.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = $1 AND connamespace = $2::regnamespace`, [
                name,
                downSchema,
              ])
            ).rows[0]?.d as string;
          const functionOf = async (name: string) =>
            (await downPool.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = $2::regnamespace`, [name, downSchema])).rows[0]
              ?.prosrc as string;
          // 0096 (VC-X-156) replaces 0083's parts function: its own down first (no split at the transfer date here), up again after.
          const before = migrations['0096_treatment_part_before_transfer'] as typeof migration;
          await withMigrationLock(() => before.down(db));
          await withMigrationLock(() => migration.down(db));
          const columns = await downPool.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'tax_classification' AND column_name = 'cost_line_itemized'`,
            [downSchema],
          );
          expect(columns.rows).toEqual([]);
          expect(await definition('tax_classification_cost_line_fit')).not.toContain('CAPITALIZED');
          expect(await definition('depreciation_schedule_version_component_source_type_check')).not.toContain('WEG_STATEMENT_COST_LINE');
          expect(await functionOf('tax_classification_treatment_parts')).not.toContain('weg_cost_line_unit_share');
          expect(await functionOf('tax_classification_weg_source_fixed')).not.toContain('cost_line_itemized');
          await withMigrationLock(() => migration.up(db));
          expect(await definition('tax_classification_cost_line_fit')).toContain('cost_line_itemized');
          expect(await functionOf('tax_classification_treatment_parts')).toContain('abs(c.weg_cost_line_unit_share)');
          expect(await functionOf('tax_classification_weg_source_fixed')).toContain('cost_line_itemized');
          await withMigrationLock(() => before.up(db));
          expect(await functionOf('tax_classification_treatment_parts')).toContain('expected');
        } finally {
          await downPool.end();
        }
      },
    );
  });
});
