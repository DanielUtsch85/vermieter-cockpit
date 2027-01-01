import { Kysely, PostgresDialect, type CompiledQuery } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { PostgresPartyRepository } from './party-repository.js';
import { PARTY_REFERENCES } from './party-uses.js';
import type { Database } from './schema.js';
import { withMigrationLock } from './tax-year.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-167 (api-design §19.2 test 6, migration 0099): the plan of `GET /parties` with `uses` at 200 Parties, and of
 * `deactivate`'s use check, read with `EXPLAIN` from the statements the repository actually sends. Sequential scans are
 * switched off, as `tax-year-depreciation.test.ts` does, so the plan does not depend on the tables' sizes: every `EXISTS`
 * must be answered from an index whose condition names its column. Counter-check: without one of migration 0099's
 * indexes (dropped in a rolled-back transaction) its column is reached by no index.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000000a';
const PARTIES = 200;
const REFERENCING_TABLES = new Set(PARTY_REFERENCES.map((r) => r.table));

interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Index Name'?: string;
  readonly 'Index Cond'?: string;
  readonly Plans?: readonly PlanNode[];
}
const nodes = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodes)];

/**
 * The references answered by an index on their own column: an index or index-only scan on the table, or a bitmap heap
 * scan on it over a bitmap index scan, whose index condition names the column. With sequential scans off the planner
 * still reaches an unindexed table through any other index (a full scan without a condition), so the condition, not
 * the node type, is the test.
 */
function indexedReferences(plan: readonly PlanNode[]): string[] {
  const conditions = new Map<string, string[]>();
  const add = (table: string | undefined, cond: string | undefined) => {
    if (table === undefined || cond === undefined) return;
    conditions.set(table, [...(conditions.get(table) ?? []), cond]);
  };
  for (const node of plan) {
    if (node['Node Type'] === 'Index Scan' || node['Node Type'] === 'Index Only Scan') add(node['Relation Name'], node['Index Cond']);
    if (node['Node Type'] === 'Bitmap Heap Scan') for (const child of nodes(node)) add(node['Relation Name'], child['Index Cond']);
  }
  return PARTY_REFERENCES.filter((r) => (conditions.get(r.table) ?? []).some((cond) => cond.includes(r.column))).map((r) => `${r.table}.${r.column}`);
}
const ALL_REFERENCES = PARTY_REFERENCES.map((r) => `${r.table}.${r.column}`);
/**
 * With no Loan in the schema the planner reaches the borrower array through `loan_realm_idx` and filters the array,
 * cheaper on an empty table than the GIN `loan_borrowers_idx` (0024); still no sequential scan. That the array has its
 * index is asserted on the catalog below.
 */
const BY_COLUMN_INDEX = ALL_REFERENCES.filter((r) => r !== 'loan.borrower_party_ids');

describe.skipIf(databaseUrl === undefined)('the plan of the Party reads with uses (§19.2 test 6, VC-X-167)', () => {
  const schema = testSchemaName('party_uses_plan_test');
  let pool: pg.Pool;
  let repository: PostgresPartyRepository;
  const sent: CompiledQuery[] = [];

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const db = new Kysely<Database>({
      dialect: new PostgresDialect({ pool }),
      log: (event) => {
        if (event.level === 'query') sent.push(event.query);
      },
    });
    repository = new PostgresPartyRepository(db);
    await pool.query(
      `INSERT INTO party (mre_realm_id, party_type, display_name, status, created_by)
       SELECT $1, 'PERSON', 'Person ' || lpad(g::text, 3, '0'), 'ACTIVE', 'x' FROM generate_series(1, $2::int) g`,
      [REALM, PARTIES],
    );
    await pool.query(`ANALYZE party`);
  });

  afterAll(async () => {
    await pool.end();
  });

  const planOf = async (client: pg.Pool | pg.PoolClient, query: CompiledQuery) => {
    const own = client instanceof pg.Pool ? await client.connect() : client;
    try {
      await own.query('SET enable_seqscan = off');
      const { rows } = await own.query(`EXPLAIN (FORMAT JSON) ${query.sql}`, [...query.parameters]);
      return nodes(rows[0]['QUERY PLAN'][0].Plan as PlanNode);
    } finally {
      await own.query('RESET enable_seqscan');
      if (own !== client) own.release();
    }
  };
  /** The scans of the referencing tables: each table at least once, none sequential. */
  const referenceScans = (plan: PlanNode[]) => plan.filter((n) => n['Relation Name'] !== undefined && REFERENCING_TABLES.has(n['Relation Name']));

  const listQuery = async () => {
    sent.length = 0;
    const page = await repository.list(REALM, {}, { page: 1, pageSize: PARTIES });
    expect(page.items).toHaveLength(PARTIES);
    const query = sent.find((q) => q.sql.includes('uses_in_use'));
    if (query === undefined) throw new Error('the page query was not sent');
    return query;
  };

  it('the list at 200 Parties: every EXISTS of uses is an index scan on its column', async () => {
    const plan = await planOf(pool, await listQuery());
    expect(new Set(referenceScans(plan).map((n) => n['Relation Name']))).toEqual(REFERENCING_TABLES);
    expect(referenceScans(plan).filter((n) => n['Node Type'] === 'Seq Scan')).toEqual([]);
    expect(indexedReferences(plan)).toEqual(BY_COLUMN_INDEX);
  });

  it('deactivate’s use check: every EXISTS is an index scan on its column', async () => {
    const { rows } = await pool.query(`SELECT id FROM party WHERE mre_realm_id = $1 ORDER BY id LIMIT 1`, [REALM]);
    sent.length = 0;
    await repository.deactivate(rows[0].id as string, REALM, 'Dublette', new Date('2026-06-01T00:00:00Z'), { actorType: 'USER', actorId: 'x' });
    const query = sent.find((q) => q.sql.includes('"in_use"'));
    if (query === undefined) throw new Error('the use check was not sent');
    const plan = await planOf(pool, query);
    expect(new Set(referenceScans(plan).map((n) => n['Relation Name']))).toEqual(REFERENCING_TABLES);
    expect(referenceScans(plan).filter((n) => n['Node Type'] === 'Seq Scan')).toEqual([]);
    expect(indexedReferences(plan)).toEqual(BY_COLUMN_INDEX);
  });

  it('counter-check: without one of migration 0099’s indexes its column is not reached by an index', async () => {
    const query = await listQuery();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DROP INDEX tax_classification_advisor_idx');
      const plan = await planOf(client, query);
      expect(BY_COLUMN_INDEX.filter((r) => !indexedReferences(plan).includes(r))).toEqual(['tax_classification.advisor_party_id']);
      expect(await unindexed(client)).toEqual(['tax_classification.advisor_party_id']);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  /** The references whose column is the first column of no index of its table (partial indexes count). */
  const unindexed = async (client: pg.Pool | pg.PoolClient) => {
    const { rows } = await client.query(
      `SELECT t.relname AS "table", a.attname AS "column"
         FROM pg_index i
         JOIN pg_class t ON t.oid = i.indrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = $1
         JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]`,
      [schema],
    );
    const led = new Set(rows.map((r) => `${r.table as string}.${r.column as string}`));
    return ALL_REFERENCES.filter((r) => !led.has(r));
  };

  it('every reference, the borrower array included, leads an index of its table (the catalog)', async () => {
    expect(await unindexed(pool)).toEqual([]);
  });

  it('0099 down drops exactly its twelve indexes and no row; up again restores them (db-migration skill §4)', { timeout: 30_000 }, async () => {
    const m0099 = migrations['0099_party_reference_indexes'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
    const db = new Kysely<unknown>({ dialect: new PostgresDialect({ pool }) });
    const indexes = async () =>
      (await pool.query(`SELECT indexname FROM pg_indexes WHERE schemaname = $1 ORDER BY 1`, [schema])).rows.map((r) => r.indexname as string);
    const parties = async () => (await pool.query(`SELECT count(*)::int AS n FROM party`)).rows[0].n as number;
    const before = await indexes();
    await withMigrationLock(() => m0099.down(db as never));
    const after = new Set(await indexes());
    expect(before.filter((name) => !after.has(name))).toEqual([
      'acquisition_cost_classification_advisor_idx',
      'acquisition_cost_counterparty_idx',
      'audit_retention_hold_party_idx',
      'construction_period_interest_advisor_idx',
      'depreciation_asset_advisor_idx',
      'depreciation_asset_purchase_method_advisor_idx',
      'depreciation_asset_useful_life_advisor_idx',
      'depreciation_asset_useful_life_release_value_owner_idx',
      'depreciation_schedule_version_part_owner_idx',
      'land_building_allocation_advisor_idx',
      'loan_allocation_tax_confirmation_advisor_idx',
      'tax_classification_advisor_idx',
    ]);
    expect([...after].every((name) => before.includes(name))).toBe(true);
    expect(await parties()).toBe(PARTIES);
    await withMigrationLock(() => m0099.up(db as never));
    expect(await indexes()).toEqual(before);
  });
});
