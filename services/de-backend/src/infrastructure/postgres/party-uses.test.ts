import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NewParty } from '../../domains/party/index.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { PostgresPartyRepository } from './party-repository.js';
import { PARTY_REFERENCES, type PartyReference } from './party-uses.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-167 (api-design §19.2; Entscheidung des Projektinhabers, 2027-01-01): `uses` on the Party's two reads and the
 * refusal of `deactivate` for a Party in use, for every reference to `party` one by one (tests 1, 2, 4, 5 and 7 of
 * "Tests the implementation needs").
 *
 * The rows that refer to a Party are written past every other rule of their table, since only the reference matters
 * here: in this file's own schema the CHECK constraints of the referencing tables are dropped, and each row is
 * inserted with `session_replication_role = replica` (no triggers, so no foreign key checks either), its other
 * required columns filled with neutral values. The rules of those tables are tested where they are written; the
 * concurrency of rule 2 with a real writer is in `party-repository.test.ts`, the plan in `party-uses-plan.test.ts`.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000000a';
const OTHER_REALM = '64b0c0ffee0000000000000b';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const person = (displayName: string, mreRealmId = REALM): NewParty => ({
  mreRealmId,
  partyType: 'PERSON',
  displayName,
  firstName: null,
  lastName: null,
  legalName: null,
  registrationNumber: null,
  email: null,
  phone: null,
});

const LENDER: PartyReference = { table: 'loan', column: 'lender_party_id' };
const BORROWER: PartyReference = { table: 'loan', column: 'borrower_party_ids', array: true };
const ADMINISTRATOR: PartyReference = { table: 'weg', column: 'administrator_party_id' };
const OWNER: PartyReference = { table: 'ownership', column: 'owner_party_id' };
const isRole = (r: PartyReference) => [LENDER, BORROWER, ADMINISTRATOR, OWNER].some((role) => role.table === r.table && role.column === r.column);
/** The references other than the four roles ("As the code stands" 4); each makes `inUse` with `roles` empty. */
const OTHERS = PARTY_REFERENCES.filter((r) => !isRole(r));
const label = (r: PartyReference) => `${r.table}.${r.column}`;

/** A neutral value for a required column of the given type (only its presence matters here). */
const NEUTRAL: Record<string, string> = {
  uuid: 'gen_random_uuid()',
  text: `'x'`,
  varchar: `'x'`,
  date: `date '2026-01-01'`,
  timestamptz: `timestamptz '2026-01-01T00:00:00Z'`,
  timestamp: `timestamp '2026-01-01T00:00:00'`,
  numeric: '1',
  int2: '1',
  int4: '1',
  int8: '1',
  bool: 'false',
  jsonb: `'{}'`,
  json: `'{}'`,
};

describe.skipIf(databaseUrl === undefined)('where a Party is used (§19.2, VC-X-167)', () => {
  const schema = testSchemaName('party_uses_test');
  let pool: pg.Pool;
  let repository: PostgresPartyRepository;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 5 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    repository = new PostgresPartyRepository(createDatabase(pool));
    const tables = [...new Set(PARTY_REFERENCES.map((r) => r.table))];
    const checks = await pool.query<{ t: string; c: string }>(
      `SELECT conrelid::regclass::text AS t, conname AS c FROM pg_constraint
        WHERE contype = 'c' AND connamespace = $1::regnamespace AND conrelid::regclass::text = ANY ($2)`,
      [schema, tables],
    );
    for (const { t, c } of checks.rows) await pool.query(`ALTER TABLE "${t}" DROP CONSTRAINT "${c}"`);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function party(displayName: string, mreRealmId = REALM) {
    const outcome = await repository.create(person(displayName, mreRealmId), actor);
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.party;
  }

  /** One row of `reference`'s table that names the Party, in `mreRealmId`; `set` gives further columns as SQL. */
  async function refer(reference: PartyReference, partyId: string, mreRealmId = REALM, set: Record<string, string> = {}) {
    const columns = await pool.query<{ name: string; udt: string }>(
      `SELECT column_name AS name, udt_name AS udt FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2 AND is_nullable = 'NO' AND column_default IS NULL AND is_generated = 'NEVER'`,
      [schema, reference.table],
    );
    const values: Record<string, string> = {};
    for (const { name, udt } of columns.rows) {
      values[name] = udt.startsWith('_') ? `'{}'` : (NEUTRAL[udt] ?? `'x'`);
    }
    values['mre_realm_id'] = `'${mreRealmId}'`;
    values[reference.column] = reference.array === true ? `ARRAY['${partyId}']::uuid[]` : `'${partyId}'`;
    Object.assign(values, set);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const names = Object.keys(values);
      await client.query(`INSERT INTO "${reference.table}" (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${names.map((n) => values[n]).join(', ')})`);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const usesOf = async (id: string) => (await repository.findWithUses(id, REALM))?.uses;
  const audits = async (id: string) =>
    (await pool.query(`SELECT action FROM audit_record WHERE entity_type = 'Party' AND entity_id = $1 ORDER BY occurred_at, id`, [id])).rows.map(
      (r) => r.action as string,
    );

  it('the references are every foreign key to party, and the borrower array', async () => {
    const foreignKeys = await pool.query<{ t: string; c: string }>(
      `SELECT c.conrelid::regclass::text AS t, a.attname AS c
         FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND c.confrelid = 'party'::regclass`,
    );
    const expected = [...foreignKeys.rows.map((r) => `${r.t}.${r.c}`), label(BORROWER)].sort();
    expect(PARTY_REFERENCES.map(label).sort()).toEqual(expected);
    expect(new Set(PARTY_REFERENCES.map(label)).size).toBe(PARTY_REFERENCES.length);
  });

  it('an unused Party: no roles, not in use, on both reads', async () => {
    const p = await party('Unbenutzt');
    expect(await usesOf(p.id)).toEqual({ roles: [], inUse: false });
    const listed = await repository.list(REALM, { name: 'Unbenutzt' }, { page: 1, pageSize: 50 });
    expect(listed.items.map((i) => [i.id, i.uses])).toEqual([[p.id, { roles: [], inUse: false }]]);
    // findById (used by the exports) stays without `uses`.
    expect(await repository.findById(p.id, REALM)).not.toHaveProperty('uses');
  });

  it.each([
    ['LENDER', LENDER, {}],
    ['BORROWER', BORROWER, {}],
    ['WEG_ADMINISTRATOR', ADMINISTRATOR, {}],
    ['OWNER', OWNER, { status: `'VALID'` }],
  ] as const)('test 1: the role %s alone', async (role, reference, set) => {
    const p = await party(`Rolle ${role}`);
    await refer(reference, p.id, REALM, set);
    expect(await usesOf(p.id)).toEqual({ roles: [role], inUse: true });
  });

  it('test 1: all four roles together, in the fixed order, on both reads', async () => {
    const p = await party('Alle Rollen');
    // Written in the reverse order, so the answer's order is not the rows' order.
    await refer(OWNER, p.id, REALM, { status: `'VALID'` });
    await refer(ADMINISTRATOR, p.id);
    await refer(BORROWER, p.id);
    await refer(LENDER, p.id);
    const uses = { roles: ['LENDER', 'BORROWER', 'WEG_ADMINISTRATOR', 'OWNER'], inUse: true };
    expect(await usesOf(p.id)).toEqual(uses);
    expect((await repository.list(REALM, { name: 'Alle Rollen' }, { page: 1, pageSize: 50 })).items[0]?.uses).toEqual(uses);
  });

  it.each(OTHERS.map((r) => [label(r), r] as const))('test 2: %s alone makes inUse without a role', async (_name, reference) => {
    const p = await party(`Sonst ${label(reference)}`);
    await refer(reference, p.id);
    expect(await usesOf(p.id)).toEqual({ roles: [], inUse: true });
  });

  it('test 4 (edge case 2): a VOID Ownership makes inUse but no OWNER', async () => {
    const p = await party('Nur VOID');
    await refer(OWNER, p.id, REALM, { status: `'VOID'` });
    expect(await usesOf(p.id)).toEqual({ roles: [], inUse: true });
  });

  it.each(PARTY_REFERENCES.map((r) => [label(r), r] as const))(
    'test 5: a row of another Realm naming the Party never counts (%s)',
    async (_name, reference) => {
      const p = await party(`Fremd ${label(reference)}`);
      await refer(reference, p.id, OTHER_REALM, reference === OWNER ? { status: `'VALID'` } : {});
      expect(await usesOf(p.id)).toEqual({ roles: [], inUse: false });
      expect(await repository.deactivate(p.id, REALM, 'Dublette', new Date('2026-06-01T00:00:00Z'), actor)).toMatchObject({
        kind: 'DEACTIVATED',
        changed: true,
      });
    },
  );

  it.each(PARTY_REFERENCES.map((r) => [label(r), r] as const))(
    'test 7: deactivate refuses a Party in use by %s with PARTY_IN_USE, without a new version or AuditRecord',
    async (_name, reference) => {
      const p = await party(`Verwendet ${label(reference)}`);
      await refer(reference, p.id);
      expect(await repository.deactivate(p.id, REALM, 'Dublette', new Date('2026-06-01T00:00:00Z'), actor, [1])).toEqual({
        kind: 'REFUSED',
        refusal: { reason: 'PARTY_IN_USE', details: { partyId: p.id } },
      });
      expect(await repository.findById(p.id, REALM)).toMatchObject({ status: 'ACTIVE', version: 1, deactivatedAt: null });
      expect(await audits(p.id)).toEqual(['CREATED']);
    },
  );

  it('test 7: a VOID Ownership is a use too; 404, 412 and the no-op of an INACTIVE Party in use come first', async () => {
    const p = await party('VOID verwendet');
    await refer(OWNER, p.id, REALM, { status: `'VOID'` });
    const at = new Date('2026-06-01T00:00:00Z');
    expect(await repository.deactivate(p.id, REALM, 'Dublette', at, actor)).toEqual({
      kind: 'REFUSED',
      refusal: { reason: 'PARTY_IN_USE', details: { partyId: p.id } },
    });
    expect(await repository.deactivate(p.id, OTHER_REALM, 'Dublette', at, actor)).toEqual({
      kind: 'REFUSED',
      refusal: { reason: 'PARTY_NOT_FOUND', details: { partyId: p.id } },
    });
    expect(await repository.deactivate(p.id, REALM, 'Dublette', at, actor, [7])).toEqual({
      kind: 'REFUSED',
      refusal: { reason: 'VERSION_CONFLICT', details: { expectedVersions: [7], currentVersion: 1 } },
    });

    // Deactivated before it was used (or before VC-X-167): the repeat stays the 200 no-op, whatever it is used for.
    const earlier = await party('Früher ungültig');
    expect(await repository.deactivate(earlier.id, REALM, 'verstorben', at, actor)).toMatchObject({ kind: 'DEACTIVATED', changed: true });
    await refer(LENDER, earlier.id);
    expect(await repository.deactivate(earlier.id, REALM, 'anderer Grund', new Date(), actor, [1])).toMatchObject({
      kind: 'DEACTIVATED',
      changed: false,
      party: { status: 'INACTIVE', deactivationReason: 'verstorben', version: 2 },
    });
    // Edge case 3: inactive, it keeps its uses.
    expect(await usesOf(earlier.id)).toEqual({ roles: ['LENDER'], inUse: true });
    expect(await audits(earlier.id)).toEqual(['CREATED', 'DEACTIVATED']);
  });
});
