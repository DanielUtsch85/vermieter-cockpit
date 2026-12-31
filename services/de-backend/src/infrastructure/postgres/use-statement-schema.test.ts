import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { withMigrationLock } from './tax-year.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';
import { OTHER_REALM, REALM, databaseUrl, useAlignSchema } from './align-ownerships.test-support.js';

/**
 * Migration 0098 (VC-X-134, api-design.md §58ZA "Migration"; Entscheidung des Projektinhabers, 2026-12-31: „die Migration
 * legt nur an, wandelt keine Daten“) past the repository, each guard with its counter-check: the Realm-bound keys, the
 * periods inside the year, ordered and without overlap (the deferred trigger at commit), the inputs of a reduced rent
 * exactly on `REDUCED_RENT`, the money pairs, the evidence, one `VALID` per property and year (also under two concurrent
 * writers), the freeze (only `VALID → VOID` with `version + 1`), periods only in their statement's transaction, the two
 * acknowledgement kinds; `down` refused while a statement or an acknowledgement of its kinds exists, else 0094's CHECKs and
 * shape guard back verbatim against a schema migrated to 0097, then `up` again. Synthetic values only.
 */
type Migration = { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const m0098 = migrations['0098_use_statement'] as Migration;

const statementRow = (pr: string, o: Record<string, string> = {}) => {
  const v = { mre_realm_id: `'${REALM}'`, property_reference_id: `'${pr}'`, tax_year: '2027', status: `'VALID'`, created_by: `'anna@example.com'`, ...o };
  return `INSERT INTO use_statement (${Object.keys(v).join(', ')}) VALUES (${Object.values(v).join(', ')}) RETURNING id`;
};
/** A period of the statement inserted just before (`currval` is not available for uuids: the CTE's id). */
const periodRow = (position: number, from: string, until: string, o: Record<string, string> = {}) => {
  const v = {
    statement_id: `(SELECT id FROM use_statement ORDER BY created_txid DESC, created_at DESC LIMIT 1)`,
    mre_realm_id: `'${REALM}'`,
    position: String(position),
    period_from: `'${from}'`,
    period_until: `'${until}'`,
    use: `'FULL_RENT'`,
    ...o,
  };
  return `INSERT INTO use_statement_period (${Object.keys(v).join(', ')}) VALUES (${Object.values(v).join(', ')})`;
};
const REDUCED = {
  use: `'REDUCED_RENT'`,
  agreed_rent_amount: '500.00',
  agreed_rent_currency: `'EUR'`,
  agreed_rent_evidence: `ARRAY['Mietvertrag (synthetisch)']`,
  local_rent_amount: '1200.00',
  local_rent_currency: `'EUR'`,
  local_rent_basis: `'MIETSPIEGEL'`,
  local_rent_evidence: `ARRAY['Mietspiegel (synthetisch)']`,
};
const ackRow = (pr: string, o: Record<string, string> = {}) => {
  const v = {
    mre_realm_id: `'${REALM}'`,
    property_reference_id: `'${pr}'`,
    tax_year: '2027',
    audit_record_id: 'gen_random_uuid()',
    change_kind: `'USE_STATEMENT_CREATED'`,
    change_entity_type: `'UseStatement'`,
    change_entity_id: 'gen_random_uuid()',
    change_recorded_at: 'now()',
    change_fingerprint: `repeat('c', 64)`,
    reason: `'Kanzlei hat bestätigt (synthetisch)'`,
    acknowledged_by: `'anna@example.com'`,
    status: `'ACTIVE'`,
    ...o,
  };
  return `INSERT INTO tax_year_acknowledgement (${Object.keys(v).join(', ')}) VALUES (${Object.values(v).join(', ')}) RETURNING id`;
};

describe.skipIf(databaseUrl === undefined)('the schema of 0098 past the repository (VC-X-134)', () => {
  const t = useAlignSchema('use_statement_schema_test');
  /** The statements in one transaction, checked at its end and rolled back; `committed` or the SQLSTATE and message. */
  const attempt = async (statements: readonly string[]) => {
    const client = await t.ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const statement of statements) await client.query(statement);
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      return 'committed';
    } catch (e) {
      const error = e as { code?: string; message?: string };
      return `${error.code ?? ''} ${error.message ?? ''}`;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** A committed statement of `pr` with one FULL_RENT period over 2027; its id. */
  const committed = async (pr: string, year = 2027) => {
    const client = await t.ctx.pool.connect();
    try {
      await client.query('BEGIN');
      const id = (await client.query(statementRow(pr, { tax_year: String(year) }))).rows[0].id as string;
      await client.query(periodRow(0, `${year}-01-01`, `${year}-12-31`).replace(/\(SELECT id FROM use_statement[^)]*\)/, `'${id}'`));
      await client.query('COMMIT');
      return id;
    } finally {
      client.release();
    }
  };

  it('a statement with ordered periods commits; periods outside the year, out of order, overlapping, none or 13 are refused', async () => {
    const pr = await t.propertyReference();
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-06-30'), periodRow(1, '2027-07-01', '2027-12-31', REDUCED)])).toBe('committed');
    expect(await attempt([statementRow(pr), periodRow(0, '2026-12-31', '2027-06-30')])).toMatch(/^23000 .*PERIOD_OUTSIDE_YEAR/);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2028-01-01')])).toMatch(/^23000 .*PERIOD_OUTSIDE_YEAR/);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-07-01', '2027-06-30')])).toMatch(/^23514 .*use_statement_period_order/);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-07-01', '2027-12-31'), periodRow(1, '2027-01-01', '2027-06-30')])).toMatch(
      /^23000 .*PERIOD_ORDER/,
    );
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-06-30'), periodRow(1, '2027-06-30', '2027-12-31')])).toMatch(
      /^23000 .*PERIODS_OVERLAP/,
    );
    expect(await attempt([statementRow(pr)])).toMatch(/^23000 .*0 periods, not 1–12/);
    expect(await attempt([statementRow(pr), periodRow(1, '2027-01-01', '2027-06-30')])).toMatch(/^23000 .*positions are not 0, 1/);
    expect(await attempt([statementRow(pr), periodRow(12, '2027-01-01', '2027-06-30')])).toMatch(/^23514 .*position_check/);
    // Counter-check: twelve periods, one per month.
    const months = Array.from({ length: 12 }, (_, m) => {
      const from = `2027-${String(m + 1).padStart(2, '0')}-01`;
      const until = new Date(Date.UTC(2027, m + 1, 0)).toISOString().slice(0, 10);
      return periodRow(m, from, until);
    });
    expect(await attempt([statementRow(pr), ...months])).toBe('committed');
  });

  it('the inputs of a reduced rent exactly on REDUCED_RENT; the money pairs, the forecast with its evidence, the evidence texts', async () => {
    const pr = await t.propertyReference();
    const one = (o: Record<string, string>) => attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-12-31', o)]);
    expect(await one(REDUCED)).toBe('committed');
    expect(await one({ ...REDUCED, use: `'FULL_RENT'` })).toMatch(/^23514 .*reduced_rent_inputs/);
    expect(await one({ ...REDUCED, local_rent_basis: 'NULL' })).toMatch(/^23514 .*reduced_rent_inputs/);
    expect(await one({ ...REDUCED, agreed_rent_currency: 'NULL' })).toMatch(/^23514 .*reduced_rent_inputs/);
    expect(await one({ forecast: `'POSITIVE'`, forecast_evidence: `ARRAY['x']` })).toMatch(/^23514 .*use_statement_period_forecast/);
    expect(await one({ ...REDUCED, forecast: `'POSITIVE'` })).toMatch(/^23514 .*use_statement_period_forecast/);
    expect(await one({ ...REDUCED, forecast: `'POSITIVE'`, forecast_evidence: `ARRAY['Prognose (synthetisch)']` })).toBe('committed');
    expect(await one({ ...REDUCED, agreed_rent_amount: '0.00' })).toMatch(/^23514 .*agreed_rent_amount_check/);
    expect(await one({ ...REDUCED, local_rent_amount: '1.001' })).toMatch(/^23514 .*local_rent_amount_check/);
    expect(await one({ ...REDUCED, local_rent_currency: `'USD'` })).toMatch(/^23514 .*local_rent_currency_check/);
    expect(await one({ ...REDUCED, agreed_rent_evidence: `ARRAY[]::text[]` })).toMatch(/^23514 .*agreed_rent_evidence_check/);
    expect(await one({ ...REDUCED, agreed_rent_evidence: `ARRAY['  ']` })).toMatch(/^23514 .*agreed_rent_evidence_check/);
    expect(await one({ ...REDUCED, local_rent_evidence: `ARRAY[repeat('x', 501)]` })).toMatch(/^23514 .*local_rent_evidence_check/);
    expect(await one({ ...REDUCED, local_rent_evidence: `array_fill('x'::text, ARRAY[11])` })).toMatch(/^23514 .*local_rent_evidence_check/);
    expect(await one({ ...REDUCED, local_rent_evidence: `array_fill('x'::text, ARRAY[10])` })).toBe('committed');
  });

  it('the Realm: a statement on another Realm’s PropertyReference and a period in another Realm than its statement are refused', async () => {
    const pr = await t.propertyReference();
    expect(await attempt([statementRow(pr, { mre_realm_id: `'${OTHER_REALM}'` })])).toMatch(/^23503 .*use_statement_property_reference_fk/);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-12-31', { mre_realm_id: `'${OTHER_REALM}'` })])).toMatch(
      /^23503 .*use_statement_period_statement_fk/,
    );
  });

  it('inserted VALID with version 1 only, created_txid never given; one VALID per property and year, a VOID one beside it', async () => {
    const pr = await t.propertyReference();
    expect(await attempt([statementRow(pr, { status: `'VOID'`, voided_at: 'now()', void_reason: `'x'` })])).toMatch(/only inserted VALID/);
    expect(await attempt([statementRow(pr, { version: '2' })])).toMatch(/only inserted VALID/);
    expect(await attempt([statementRow(pr, { created_txid: '1' })])).toMatch(/created_txid is the inserting transaction/);
    const first = await committed(pr);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-12-31')])).toMatch(/^23505 .*use_statement_valid/);
    // Counter-checks: another year; the same year once the first is VOID.
    expect(await attempt([statementRow(pr, { tax_year: '2028' }), periodRow(0, '2028-01-01', '2028-12-31')])).toBe('committed');
    await t.ctx.pool.query(`UPDATE use_statement SET status = 'VOID', voided_at = now(), void_reason = 'falsch', version = version + 1 WHERE id = $1`, [first]);
    expect(await attempt([statementRow(pr), periodRow(0, '2027-01-01', '2027-12-31')])).toBe('committed');
  });

  it('two concurrent creates of one property and year: the second waits on the PropertyReference row and is refused at the index', async () => {
    const pr = await t.propertyReference();
    const [a, b] = [await t.ctx.pool.connect(), await t.ctx.pool.connect()];
    try {
      const pidB = (await b.query('SELECT pg_backend_pid() AS pid')).rows[0].pid as number;
      await a.query('BEGIN');
      await b.query('BEGIN');
      const idA = (await a.query(statementRow(pr))).rows[0].id as string;
      await a.query(periodRow(0, '2027-01-01', '2027-12-31').replace(/\(SELECT id FROM use_statement[^)]*\)/, `'${idA}'`));
      const second = b.query(statementRow(pr)).then(
        () => 'inserted',
        (e: { code?: string; message?: string }) => `${e.code} ${e.message}`,
      );
      // b is blocked on the row a holds (the insert trigger's write of the PropertyReference).
      await new Promise((resolve) => setTimeout(resolve, 200));
      const waiting = await t.ctx.pool.query(`SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1`, [pidB]);
      expect(waiting.rows[0].wait_event_type).toBe('Lock');
      await a.query('COMMIT');
      expect(await second).toMatch(/^23505 .*use_statement_valid/);
    } finally {
      await b.query('ROLLBACK').catch(() => undefined);
      a.release();
      b.release();
    }
  });

  it('frozen: never deleted, never edited; only VALID → VOID with version + 1 and both void fields; periods never changed or added later', async () => {
    const pr = await t.propertyReference();
    const id = await committed(pr);
    const sql = (statement: string) =>
      t.ctx.pool.query(statement, [id]).then(
        () => 'done',
        (e: { code?: string; message?: string }) => `${e.code} ${e.message}`,
      );
    expect(await sql(`DELETE FROM use_statement WHERE id = $1`)).toMatch(/never deleted/);
    expect(await sql(`UPDATE use_statement SET notes = 'neu' WHERE id = $1`)).toMatch(/never edited/);
    expect(await sql(`UPDATE use_statement SET tax_year = 2028 WHERE id = $1`)).toMatch(/never edited/);
    expect(await sql(`UPDATE use_statement SET status = 'VOID', voided_at = now(), void_reason = 'x', version = version + 2 WHERE id = $1`)).toMatch(
      /VALID → VOID with version \+ 1/,
    );
    expect(await sql(`UPDATE use_statement SET status = 'VOID', version = version + 1 WHERE id = $1`)).toMatch(/^23514 .*status_fields/);
    expect(await sql(`UPDATE use_statement_period SET use = 'VACANT' WHERE statement_id = $1`)).toMatch(/never updated or deleted/);
    expect(await sql(`DELETE FROM use_statement_period WHERE statement_id = $1`)).toMatch(/never updated or deleted/);
    expect(await sql(periodRow(1, '2027-12-31', '2027-12-31').replace(/\(SELECT id FROM use_statement[^)]*\)/, '$1'))).toMatch(
      /only in its statement's own transaction/,
    );
    // Counter-check: the one step allowed, then nothing further.
    expect(await sql(`UPDATE use_statement SET status = 'VOID', voided_at = now(), void_reason = 'falsch erfasst', version = version + 1 WHERE id = $1`)).toBe(
      'done',
    );
    expect(await sql(`UPDATE use_statement SET status = 'VALID', voided_at = NULL, void_reason = NULL, version = version + 1 WHERE id = $1`)).toMatch(
      /VALID → VOID with version \+ 1/,
    );
  });

  it('the acknowledgement takes USE_STATEMENT_CREATED and _VOIDED on UseStatement only, without items; the kinds before stay (counter-check)', async () => {
    const pr = await t.propertyReference();
    expect(await attempt([ackRow(pr)])).toBe('committed');
    expect(await attempt([ackRow(pr, { change_kind: `'USE_STATEMENT_VOIDED'` })])).toBe('committed');
    expect(await attempt([ackRow(pr, { change_entity_type: `'Ownership'` })])).toMatch(/^23514 .*tax_year_acknowledgement_kind_entity/);
    expect(await attempt([ackRow(pr, { change_kind: `'DISTRIBUTION_82B_PARTIAL_SALE'` })])).toMatch(/^23514 .*tax_year_acknowledgement_kind_entity/);
    expect(await attempt([ackRow(pr, { change_kind: `'USE_STATEMENT_EDITED'` })])).toMatch(/^23514 .*change_kind_check/);
    expect(await attempt([ackRow(pr, { change_kind: `'DISTRIBUTION_82B_PARTIAL_SALE'`, change_entity_type: `'Ownership'` })])).toBe('committed');
    const client = await t.ctx.pool.connect();
    try {
      await client.query('BEGIN');
      const ack = (await client.query(ackRow(pr))).rows[0].id as string;
      const item = await client.query(`INSERT INTO tax_year_acknowledgement_item VALUES ($1, '${REALM}', gen_random_uuid(), 2027, 2028)`, [ack]).then(
        () => 'accepted',
        (e: Error) => e.message,
      );
      expect(item).toMatch(/takes no items/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it(
    'down refused with a statement or an acknowledgement of its kinds; else 0094’s CHECKs and shape guard back verbatim, the tables gone; then up again',
    { timeout: 120_000 },
    async () => {
      const downSchema = testSchemaName('use_statement_down_test');
      const admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await admin.query(`CREATE SCHEMA "${downSchema}"`);
      await admin.end();
      const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${downSchema}`, max: 2 });
      try {
        const defs = async () => {
          const fn = (await down.query(`SELECT pg_get_functiondef('tax_year_acknowledgement_item_shape()'::regprocedure) AS d`)).rows[0].d as string;
          const { rows } = await down.query(
            `SELECT conname, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'tax_year_acknowledgement'::regclass AND contype = 'c' ORDER BY 1`,
          );
          const objects = (
            await down.query(
              `SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'use_statement%')
                    + (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = current_schema() AND p.proname LIKE 'use_statement%') AS n`,
            )
          ).rows[0].n as number;
          return [fn, ...rows.map((r) => `${r.conname}: ${r.d}`), `objects: ${objects}`];
        };
        await migrateToLatest(down, {
          migrationTableSchema: downSchema,
          migrations: Object.fromEntries(Object.entries(migrations).filter(([name]) => name < '0098')),
        });
        const original = await defs();
        expect(original.at(-1)).toBe('objects: 0');
        await migrateToLatest(down, { migrationTableSchema: downSchema });
        const after = await defs();
        expect(after).not.toEqual(original);
        expect(after.at(-1)).toBe('objects: 8');
        const run = (direction: 'up' | 'down') => withMigrationLock(() => m0098[direction](createDatabase(down) as never));
        const pr = (
          await down.query(
            `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5f5f134', 'ACTIVE', 'x') RETURNING id`,
            [REALM],
          )
        ).rows[0].id as string;
        const client = await down.connect();
        try {
          await client.query('BEGIN');
          const id = (await client.query(statementRow(pr))).rows[0].id as string;
          await client.query(periodRow(0, '2027-01-01', '2027-12-31').replace(/\(SELECT id FROM use_statement[^)]*\)/, `'${id}'`));
          await client.query('COMMIT');
        } finally {
          client.release();
        }
        await expect(run('down')).rejects.toMatchObject({ code: '23514' });
        expect(await defs()).toEqual(after);
        await down.query(`ALTER TABLE use_statement DISABLE TRIGGER USER`);
        await down.query(`ALTER TABLE use_statement_period DISABLE TRIGGER USER`);
        await down.query(`DELETE FROM use_statement_period`);
        await down.query(`DELETE FROM use_statement`);
        await down.query(`ALTER TABLE use_statement_period ENABLE TRIGGER USER`);
        await down.query(`ALTER TABLE use_statement ENABLE TRIGGER USER`);
        const ack = (await down.query(ackRow(pr))).rows[0].id as string;
        await expect(run('down')).rejects.toMatchObject({ code: '23514' });
        expect(await defs()).toEqual(after);
        // Counter-check: nothing of 0098 left: down restores 0094's state verbatim, then up again.
        await down.query(`ALTER TABLE tax_year_acknowledgement DISABLE TRIGGER USER`);
        await down.query(`DELETE FROM tax_year_acknowledgement WHERE id = $1`, [ack]);
        await down.query(`ALTER TABLE tax_year_acknowledgement ENABLE TRIGGER USER`);
        await run('down');
        expect(await defs()).toEqual(original);
        await run('up');
        expect(await defs()).toEqual(after);
      } finally {
        await down.end();
      }
    },
  );
});
