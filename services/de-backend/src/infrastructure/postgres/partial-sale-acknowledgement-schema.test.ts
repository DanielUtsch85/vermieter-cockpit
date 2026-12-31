import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { withMigrationLock } from './tax-year.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';
import { REALM, databaseUrl, useAlignSchema } from './align-ownerships.test-support.js';

/**
 * Migration 0094 (VC-X-157, api-design.md §58C Amendment "§ 82b, an owner reduces their share during a distribution",
 * "Migration"; Entscheidung des Projektinhabers, 2026-12-29, question 4) past the repository: the kind
 * `DISTRIBUTION_82B_PARTIAL_SALE` on the entity `Ownership` accepted, either alone refused (the kind-entity CHECK, its
 * counter-checks), no item; `down` refused while an acknowledgement of the kind exists, else every CHECK and the shape
 * guard back verbatim against a schema migrated to 0093, then `up` again. Synthetic values only.
 */
const KIND = 'DISTRIBUTION_82B_PARTIAL_SALE';
type Migration = { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const m0094 = migrations['0094_distribution_82b_partial_sale_acknowledgement'] as Migration;
const ackRow = (pr: string, o: Record<string, string> = {}) => {
  const v = {
    mre_realm_id: `'${REALM}'`,
    property_reference_id: `'${pr}'`,
    tax_year: '2027',
    audit_record_id: 'gen_random_uuid()',
    change_kind: `'${KIND}'`,
    change_entity_type: `'Ownership'`,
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

describe.skipIf(databaseUrl === undefined)('the schema of 0094 past the repository (VC-X-157)', () => {
  const t = useAlignSchema('partial_sale_acknowledgement_schema_test');
  /** The statements in one transaction, rolled back; `committed` or the SQLSTATE and message of the refusal. */
  const attempt = async (statements: readonly string[]) => {
    const client = await t.ctx.pool.connect();
    try {
      await client.query('BEGIN');
      let last: pg.QueryResult | undefined;
      for (const statement of statements) last = await client.query(statement);
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      return { outcome: 'committed', rows: last?.rows ?? [] };
    } catch (e) {
      const error = e as { code?: string; message?: string };
      return { outcome: `${error.code ?? ''} ${error.message ?? ''}`, rows: [] };
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };

  it('the kind on Ownership accepted; the kind on another entity, or Ownership with another kind, refused by the CHECK', async () => {
    const pr = await t.propertyReference();
    expect((await attempt([ackRow(pr)])).outcome).toBe('committed');
    expect((await attempt([ackRow(pr, { change_entity_type: `'Acquisition'` })])).outcome).toMatch(/^23514 .*tax_year_acknowledgement_kind_entity/);
    expect((await attempt([ackRow(pr, { change_kind: `'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER'` })])).outcome).toMatch(
      /^23514 .*tax_year_acknowledgement_kind_entity/,
    );
    expect((await attempt([ackRow(pr, { change_kind: `'DISTRIBUTION_82B_SOMETHING_ELSE'` })])).outcome).toMatch(/^23514 .*change_kind_check/);
    // Counter-check: §58Q's kind on Acquisition stays accepted.
    expect((await attempt([ackRow(pr, { change_kind: `'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER'`, change_entity_type: `'Acquisition'` })])).outcome).toBe(
      'committed',
    );
  });

  it('the kind takes no item (the shape guard); a year kind’s item still accepted on its own kind (counter-check)', async () => {
    const pr = await t.propertyReference();
    const client = await t.ctx.pool.connect();
    try {
      await client.query('BEGIN');
      const id = (await client.query(ackRow(pr))).rows[0].id as string;
      const item = await client.query(`INSERT INTO tax_year_acknowledgement_item VALUES ($1, '${REALM}', gen_random_uuid(), 2027, 2028)`, [id]).then(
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
    'down refused with an acknowledgement of the kind; else every CHECK and the shape guard of 0093 back verbatim; then up again',
    { timeout: 120_000 },
    async () => {
      const downSchema = testSchemaName('partial_sale_acknowledgement_down_test');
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
          return [fn, ...rows.map((r) => `${r.conname}: ${r.d}`)];
        };
        await migrateToLatest(down, {
          migrationTableSchema: downSchema,
          migrations: Object.fromEntries(Object.entries(migrations).filter(([name]) => name < '0094')),
        });
        const original = await defs();
        // Up to 0097: 0098 (VC-X-134) widens these CHECKs and this guard again; its own down/up test is in
        // use-statement-schema.test.ts.
        await migrateToLatest(down, {
          migrationTableSchema: downSchema,
          migrations: Object.fromEntries(Object.entries(migrations).filter(([name]) => name < '0098')),
        });
        const after = await defs();
        expect(after).not.toEqual(original);
        expect(after[0]).toContain(`'${KIND}') THEN`);
        const pr = (
          await down.query(
            `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5f5f157', 'ACTIVE', 'x') RETURNING id`,
            [REALM],
          )
        ).rows[0].id as string;
        const ack = (await down.query(ackRow(pr))).rows[0].id as string;
        let refused: unknown;
        await withMigrationLock(async () => {
          refused = await m0094.down(createDatabase(down) as never).catch((e: unknown) => e);
        });
        expect(refused).toMatchObject({ code: '23514' });
        expect(await defs()).toEqual(after);
        // Counter-check: the acknowledgement removed (triggers off), down runs and restores 0093's state verbatim.
        await down.query(`ALTER TABLE tax_year_acknowledgement DISABLE TRIGGER USER`);
        await down.query(`DELETE FROM tax_year_acknowledgement WHERE id = $1`, [ack]);
        await down.query(`ALTER TABLE tax_year_acknowledgement ENABLE TRIGGER USER`);
        await withMigrationLock(() => m0094.down(createDatabase(down) as never));
        expect(await defs()).toEqual(original);
        // up again: the same state; up on the patched function fails and changes nothing.
        await withMigrationLock(() => m0094.up(createDatabase(down) as never));
        expect(await defs()).toEqual(after);
        let again: unknown;
        await withMigrationLock(async () => {
          again = await createDatabase(down)
            .transaction()
            .execute((trx) => m0094.up(trx as never))
            .catch((e: unknown) => e);
        });
        expect(String(again)).toMatch(/holds the passage to replace 0 times/);
        expect(await defs()).toEqual(after);
      } finally {
        await down.end();
      }
    },
  );
});
