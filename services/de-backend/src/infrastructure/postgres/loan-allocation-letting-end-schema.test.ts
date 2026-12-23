import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { withMigrationLock } from './depreciation-asset.test-support.js';
import { databaseUrl, EVIDENCE, REALM, createSchema, useOutsideLettingDatabase } from './loan-outside-letting.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { COMPLETE_0077, SET_FROZEN_0077 } from './migrations/0077_loan_allocation_outside_letting.js';
import { COMPLETE_0085 } from './migrations/0085_loan_allocation_letting_end.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migration 0085 (VC-X-115, api-design.md §58V "Amendment of 2026-12-22", rule 3 and "Migration"; Entscheidung des
 * Projektinhabers, 2026-12-22, questions 4 and 7) past the repository, each rule with a counter-check in a rolled-back
 * transaction: a set wholly outside letting (one `OUTSIDE_LETTING` row of `1/1`, `MANUAL`, with `use_evidence`) accepted,
 * and refused without evidence, on `PURCHASE_PRICE`, with a second outside row and with a share below `1/1`; `letting_end`
 * only `SELF_USE` and only on a set wholly outside letting; `letting_end` frozen; then `down` (refused with a set wholly
 * outside letting, else 0077's schema restored verbatim) and `up` again. Synthetic rows only.
 */
const migration = migrations['0085_loan_allocation_letting_end'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const replaced = (name: string, body: string) => `CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$${body}$$`;
/** 0085's sum function without one of its blocks (the text from `IF <condition>` to its `END IF;`). */
const without = (condition: string) => {
  const at = COMPLETE_0085.indexOf(`IF ${condition}`);
  if (at < 0) throw new Error(condition);
  return replaced('loan_allocation_complete', COMPLETE_0085.slice(0, at) + COMPLETE_0085.slice(COMPLETE_0085.indexOf('END IF;', at) + 'END IF;'.length));
};
const texts = (values: readonly string[]) => `ARRAY[${values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')}]::text[]`;
const SALE = ['Notarvertrag über den Verkauf vom 2028-02-01 (synthetisch)'];

describe.skipIf(databaseUrl === undefined)('the schema of 0085 (§58V amendment of 2026-12-22)', () => {
  const { ctx, loan, properties, acquisition } = useOutsideLettingDatabase('loan_letting_end_schema_test');

  /** Statements in a rolled-back transaction after `setup`, the deferred triggers fired: `accepted`, else the reason. */
  async function attempt(statements: readonly string[], setup: readonly string[] = []): Promise<string> {
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of setup) await client.query(s);
      for (const s of statements) await client.query(s);
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      return 'accepted';
    } catch (error) {
      const e = error as { constraint?: string; code?: string; message?: string };
      return e.constraint ?? /\(([A-Z_]+)[,)]/.exec(e.message ?? '')?.[1] ?? /never (updated|edited|deleted)/.exec(e.message ?? '')?.[0] ?? e.code ?? 'unknown';
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }
  const setRow = (id: string, loanId: string, o: { basis?: string; evidence?: string; lettingEnd?: string; validFrom?: string } = {}) =>
    `INSERT INTO loan_allocation_set (id, mre_realm_id, loan_id, status, valid_from, basis, use_evidence, letting_end, created_by)
     VALUES ('${id}', '${REALM}', '${loanId}', 'VALID', '${o.validFrom ?? '2027-01-01'}', '${o.basis ?? 'MANUAL'}', ${o.evidence ?? texts(SALE)}, ${o.lettingEnd === undefined ? 'NULL' : `'${o.lettingEnd}'`}, 'x')`;
  const row = (setId: string, position: number, share: string, o: { pr?: string; acq?: string } = {}) => {
    const [n, d] = share.split('/');
    const named = o.pr !== undefined;
    return `INSERT INTO loan_allocation (set_id, mre_realm_id, position, property_reference_id, use, share_numerator, share_denominator, acquisition_id)
            VALUES ('${setId}', '${REALM}', ${position}, ${named ? `'${o.pr}'` : 'NULL'}, '${named ? 'LETTING' : 'OUTSIDE_LETTING'}', ${n}, ${d}, ${o.acq === undefined ? 'NULL' : `'${o.acq}'`})`;
  };
  /** A set wholly outside letting: one outside row of `1/1`. */
  async function whole(o: { basis?: string; evidence?: string; lettingEnd?: string } = {}) {
    const l = await loan();
    const id = randomUUID();
    return { l, id, rows: [setRow(id, l.id, o), row(id, 0, '1/1')] };
  }

  it('a set wholly outside letting (1/1 outside, MANUAL, with evidence) is accepted; counter-check: 0077 s function refuses it (OUTSIDE_LETTING_ONLY)', async () => {
    const { rows } = await whole();
    expect(await attempt(rows)).toBe('accepted');
    expect(await attempt(rows, [replaced('loan_allocation_complete', COMPLETE_0077)])).toBe('OUTSIDE_LETTING_ONLY');
  });

  it('refused without use_evidence (USE_EVIDENCE_REQUIRED); counter-check: without the evidence rule, accepted', async () => {
    const { rows } = await whole({ evidence: 'NULL' });
    expect(await attempt(rows)).toBe('USE_EVIDENCE_REQUIRED');
    expect(await attempt(rows, [without('outside > 0 AND set_evidence IS NULL')])).toBe('accepted');
  });

  it('refused on PURCHASE_PRICE (OUTSIDE_LETTING_NOT_ALLOWED_FOR_BASIS); counter-check: the same rows MANUAL, accepted', async () => {
    expect(await attempt((await whole({ basis: 'PURCHASE_PRICE' })).rows)).toBe('OUTSIDE_LETTING_NOT_ALLOWED_FOR_BASIS');
    expect(await attempt((await whole({ basis: 'MANUAL' })).rows)).toBe('accepted');
  });

  it('refused with a second outside row (the index; without it, the function: OUTSIDE_LETTING_ONLY); counter-check: one row of 1/1, accepted', async () => {
    const l = await loan();
    const id = randomUUID();
    const twice = [setRow(id, l.id), row(id, 0, '1/2'), row(id, 1, '1/2')];
    expect(await attempt(twice)).toBe('loan_allocation_outside_letting_once');
    expect(await attempt(twice, ['DROP INDEX loan_allocation_outside_letting_once'])).toBe('OUTSIDE_LETTING_ONLY');
    expect(await attempt([setRow(id, l.id), row(id, 0, '1/1')])).toBe('accepted');
  });

  it('refused with a share below 1/1 and no LETTING row (SHARE_SUM_NOT_ONE); counter-check: 1/1, accepted', async () => {
    const l = await loan();
    const id = randomUUID();
    expect(await attempt([setRow(id, l.id), row(id, 0, '4/5')])).toBe('SHARE_SUM_NOT_ONE');
    expect(await attempt([setRow(id, l.id), row(id, 0, '1/1')])).toBe('accepted');
  });

  it('letting_end: SELF_USE accepted on a set wholly outside letting; refused on a set with a LETTING row (NOT_ALLOWED_FOR_SET) and as another value (the CHECK); counter-checks', async () => {
    expect(await attempt((await whole({ lettingEnd: 'SELF_USE' })).rows)).toBe('accepted');
    const l = await loan();
    const [p] = (await properties(1)) as [string];
    const id = randomUUID();
    const partial = [setRow(id, l.id, { lettingEnd: 'SELF_USE' }), row(id, 0, '1/6', { pr: p }), row(id, 1, '5/6')];
    expect(await attempt(partial)).toBe('NOT_ALLOWED_FOR_SET');
    expect(await attempt(partial, [without('set_letting_end IS NOT NULL AND letting > 0')])).toBe('accepted');
    const plain = [setRow(id, l.id, { lettingEnd: 'SELF_USE', evidence: 'NULL' }), row(id, 0, '1/1', { pr: p })];
    expect(await attempt(plain)).toBe('NOT_ALLOWED_FOR_SET');
    // Counter-check: the same rows without the marking, accepted.
    expect(await attempt([setRow(id, l.id, { evidence: 'NULL' }), row(id, 0, '1/1', { pr: p })])).toBe('accepted');
    const other = (await whole({ lettingEnd: 'SALE' })).rows;
    expect(await attempt(other)).toBe('loan_allocation_set_letting_end');
    expect(await attempt(other, ['ALTER TABLE loan_allocation_set DROP CONSTRAINT loan_allocation_set_letting_end'])).toBe('accepted');
  });

  it('letting_end is frozen like every field of a set (counter-check: 0077 s column list); the void stays the one step', async () => {
    const l = await loan();
    const [p] = (await properties(1)) as [string];
    const acq = await acquisition(p);
    expect(acq).toBeTruthy();
    const first = randomUUID();
    const second = randomUUID();
    // Committed past the repository (its end-of-letting check is the API's, rule 7 of the decision).
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of [
        setRow(first, l.id, { evidence: 'NULL' }),
        row(first, 0, '1/1', { pr: p }),
        setRow(second, l.id, { validFrom: '2028-04-01', lettingEnd: 'SELF_USE' }),
        row(second, 0, '1/1'),
      ])
        await client.query(s);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const voided = `status = 'VOID', voided_at = now(), void_reason = 'x', version = 2`;
    for (const change of ['letting_end = NULL', `letting_end = 'SELF_USE', use_evidence = ${texts(EVIDENCE)}`]) {
      const update = `UPDATE loan_allocation_set SET ${change}, ${voided} WHERE id = '${second}'`;
      expect(await attempt([update]), change).toBe('never edited');
      if (change === 'letting_end = NULL') expect(await attempt([update], [replaced('loan_allocation_set_frozen', SET_FROZEN_0077)]), change).toBe('accepted');
    }
    expect(await attempt([`UPDATE loan_allocation_set SET letting_end = 'SELF_USE', ${voided} WHERE id = '${first}'`])).toBe('never edited');
    expect(await attempt([`UPDATE loan_allocation_set SET ${voided} WHERE id = '${second}'`])).toBe('accepted');
    // A row added to the committed set wholly outside letting exceeds 1/1.
    expect(await attempt([row(second, 1, '1/6', { pr: p })])).toBe('SHARE_SUM_NOT_ONE');
  });
});

describe.skipIf(databaseUrl === undefined)('the down of 0085 (§58V amendment of 2026-12-22)', () => {
  it('refused with a set wholly outside letting (also VOID); else 0077 s schema verbatim; up again', { timeout: 120_000 }, async () => {
    const downSchema = testSchemaName('loan_letting_end_down_test');
    const beforeSchema = testSchemaName('loan_letting_end_before_test');
    await createSchema(downSchema);
    await createSchema(beforeSchema);
    const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema}`, max: 2 });
    const before = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${beforeSchema}`, max: 2 });
    try {
      await migrateToLatest(down, { migrationTableSchema: downSchema });
      const upTo0084 = Object.fromEntries(Object.entries(migrations).filter(([n]) => n !== '0085_loan_allocation_letting_end'));
      await migrateToLatest(before, { migrationTableSchema: beforeSchema, migrations: upTo0084 });
      const db = () => createDatabase(down) as never;
      const defs = async (pool: pg.Pool, schema: string) => ({
        columns: (
          await pool.query(
            `SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
              WHERE table_schema = $1 AND table_name IN ('loan_allocation', 'loan_allocation_set') ORDER BY table_name, column_name`,
            [schema],
          )
        ).rows,
        constraints: (
          await pool.query(
            `SELECT conname, pg_get_constraintdef(c.oid) AS def FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
              WHERE nspname = $1 AND relname IN ('loan_allocation', 'loan_allocation_set') ORDER BY conname`,
            [schema],
          )
        ).rows,
        functions: (
          await pool.query(
            `SELECT proname, prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE nspname = $1 AND proname LIKE 'loan_allocation%' ORDER BY proname`,
            [schema],
          )
        ).rows,
      });
      const original = await defs(before, beforeSchema);
      expect(original.functions.map((r: { prosrc: string }) => r.prosrc)).toContain(COMPLETE_0077);
      // Counter-check of the comparison: under 0085 the definitions differ.
      expect(await defs(down, downSchema)).not.toEqual(original);

      const pr = (
        await down.query(
          `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5f43e01', 'ACTIVE', 'x') RETURNING id`,
          [REALM],
        )
      ).rows[0].id as string;
      const party = async (displayName: string) =>
        (
          await down.query(
            `INSERT INTO party (mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, 'PERSON', $2, 'ACTIVE', 'x') RETURNING id`,
            [REALM, displayName],
          )
        ).rows[0].id as string;
      const loanId = (
        await down.query(
          `INSERT INTO loan (mre_realm_id, lender_party_id, borrower_party_ids, principal_original, currency, start_date, status, created_by)
           VALUES ($1, $2, ARRAY[$3]::uuid[], 1000, 'EUR', '2027-01-01', 'ACTIVE', 'x') RETURNING id`,
          [REALM, await party('Bank Beispiel'), await party('Anna Beispiel')],
        )
      ).rows[0].id as string;
      const insertSet = async (validFrom: string, wholly: boolean) => {
        const client = await down.connect();
        try {
          await client.query('BEGIN');
          const id = (
            await client.query(
              `INSERT INTO loan_allocation_set (mre_realm_id, loan_id, status, valid_from, basis, use_evidence, letting_end, created_by) VALUES ($1, $2, 'VALID', $3, 'MANUAL', $4, $5, 'x') RETURNING id`,
              [REALM, loanId, validFrom, wholly ? SALE : null, wholly ? 'SELF_USE' : null],
            )
          ).rows[0].id as string;
          await client.query(
            `INSERT INTO loan_allocation (set_id, mre_realm_id, position, property_reference_id, use, share_numerator, share_denominator) VALUES ($1, $2, 0, $3, $4, 1, 1)`,
            [id, REALM, wholly ? null : pr, wholly ? 'OUTSIDE_LETTING' : 'LETTING'],
          );
          await client.query('COMMIT');
          return id;
        } finally {
          client.release();
        }
      };
      const plain = await insertSet('2027-01-01', false);
      const outside = await insertSet('2028-04-01', true);
      const refused = async () => {
        let error: unknown;
        await withMigrationLock(async () => {
          error = await migration.down(db()).catch((e: unknown) => e);
        });
        return error;
      };
      expect(await refused()).toMatchObject({ code: '23514' });
      // VOID, it still refuses (0077's function would refuse the set).
      await down.query(`UPDATE loan_allocation_set SET status = 'VOID', voided_at = now(), void_reason = 'x', version = 2 WHERE id = $1`, [outside]);
      expect(await refused()).toMatchObject({ code: '23514' });
      // Counter-check: the set removed (triggers off), down runs.
      for (const t of ['loan_allocation', 'loan_allocation_set']) await down.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
      await down.query(`DELETE FROM loan_allocation WHERE set_id = $1`, [outside]);
      await down.query(`DELETE FROM loan_allocation_set WHERE id = $1`, [outside]);
      for (const t of ['loan_allocation', 'loan_allocation_set']) await down.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
      const rows = async () => (await down.query(`SELECT set_id, position, property_reference_id, use FROM loan_allocation ORDER BY set_id, position`)).rows;
      const kept = await rows();
      await withMigrationLock(() => migration.down(db()));
      expect(await defs(down, downSchema)).toEqual(original);
      expect(await rows()).toEqual(kept);
      expect(kept.map((r: { set_id: string }) => r.set_id)).toEqual([plain]);
      await withMigrationLock(() => migration.up(db()));
      expect(await defs(down, downSchema)).not.toEqual(original);
      expect((await down.query(`SELECT letting_end FROM loan_allocation_set`)).rows).toEqual([{ letting_end: null }]);
    } finally {
      await down.end();
      await before.end();
    }
  });
});
