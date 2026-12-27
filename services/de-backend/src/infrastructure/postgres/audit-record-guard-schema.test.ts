import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { AUDIT_FIELD_CLASSES, AUDIT_MARKER, AUDIT_PERSONAL_FIELDS } from '../../domains/audit/index.js';
import { stageAudit } from './audit-stage.test-support.js';
import { OTHER_REALM, REALM, databaseUrl, useAuditDatabase } from './audit-retention.test-support.js';
import { createDatabase } from './database.js';
import { withMigrationLock } from './depreciation-asset.test-support.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { PostgresPartyRepository } from './party-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Migrations 0076 and 0091 (VC-X-24, api/audit.md §58U rule 6 and Part 2 rule 4) past the repository: the guard of
 * 0091 on `audit_record`, one write per class. Each statement runs in a rolled-back transaction; every refusal has its
 * counter-check (the trigger dropped in the same rolled-back transaction, the same statement accepted), and the allowed
 * shape is accepted for each of the fourteen listed paths alone under its own class and refused under the other. The
 * hold table's CHECKs, composite key and append-and-release guard. `down` of 0091 is refused while a record has its
 * contact values erased without its identity values, or while a hold exists, then restores 0076 verbatim; `up` again;
 * `down` of 0076 below it. Synthetic rows only.
 */
type Migration = { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
const migration = migrations['0076_audit_record_pseudonymisation'] as Migration;
const m0091 = migrations['0091_audit_value_classes_and_holds'] as Migration;
const M = AUDIT_MARKER;
const json = (value: unknown) => `'${JSON.stringify(value)}'::jsonb`;
const drop = (trigger: string) => `DROP TRIGGER ${trigger} ON audit_record`;

describe.skipIf(databaseUrl === undefined)('the guard of 0091 on audit_record (§58U)', () => {
  const { ctx, person, amend, raw } = useAuditDatabase('audit_guard_schema_test');
  let party: string;
  let amended: string;
  let created: string;
  let contactDone: string;
  let identityDone: string;
  let loan: string;
  const original = {
    changes: { displayName: { from: 'Erika Beispiel', to: 'Erika Muster' }, email: { from: 'erika.alt@example.org', to: 'erika.neu@example.org' } },
  };
  /** The contact write of `original`. */
  const contactMarkers = { changes: { displayName: original.changes.displayName, email: { from: M, to: M } } };
  /** The identity write of `original`. */
  const identityMarkers = { changes: { displayName: { from: M, to: M }, email: original.changes.email } };
  const both = { changes: { displayName: { from: M, to: M }, email: { from: M, to: M } } };

  beforeAll(async () => {
    party = await person('Erika Beispiel');
    amended = await amend(party, { displayName: 'Erika Muster', email: 'erika.neu@example.org' });
    created = (await ctx.pool.query(`SELECT id FROM audit_record WHERE entity_id = $1 AND action = 'CREATED'`, [party])).rows[0].id as string;
    contactDone = await raw({ entityType: 'Party', entityId: party, action: 'AMENDED', occurredAt: '2025-03-05T09:00:00Z', metadata: original });
    await ctx.pool.query(`UPDATE audit_record SET metadata = $2, contact_erased_at = now() WHERE id = $1`, [contactDone, JSON.stringify(contactMarkers)]);
    identityDone = await raw({ entityType: 'Party', entityId: party, action: 'AMENDED', occurredAt: '2025-03-05T09:00:00Z', metadata: original });
    await ctx.pool.query(`UPDATE audit_record SET metadata = $2, identity_erased_at = now() WHERE id = $1`, [identityDone, JSON.stringify(identityMarkers)]);
    loan = await raw({
      entityType: 'Loan',
      entityId: party,
      action: 'AMENDED',
      occurredAt: '2025-03-05T09:00:00Z',
      metadata: { changes: { notes: { from: 'a', to: 'b' } } },
    });
  });

  /** The statement in a rolled-back transaction after `setup`: `accepted`, else the SQLSTATE. */
  async function attempt(statement: string, setup: readonly string[] = []): Promise<string> {
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of setup) await client.query(s);
      await client.query(statement);
      return 'accepted';
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }
  type Column = 'contact_erased_at' | 'identity_erased_at';
  const erase = (id: string, metadata: unknown, column: Column, extra = '') =>
    `UPDATE audit_record SET metadata = ${json(metadata)}, ${column} = now()${extra} WHERE id = '${id}'`;
  /** Refused by the guard, and accepted with the update trigger dropped. */
  const refused = async (statement: string) => [await attempt(statement), await attempt(statement, [drop('audit_record_update_guard')])];

  it('the guard holds the code lists: CONTACT = email, phone; IDENTITY = the five names; their union the personal fields', () => {
    expect(AUDIT_FIELD_CLASSES['Party']).toEqual({
      CONTACT: ['email', 'phone'],
      IDENTITY: ['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber'],
    });
    expect([...(AUDIT_FIELD_CLASSES['Party']?.CONTACT ?? []), ...(AUDIT_FIELD_CLASSES['Party']?.IDENTITY ?? [])].sort()).toEqual(
      [...(AUDIT_PERSONAL_FIELDS['Party'] ?? [])].sort(),
    );
  });

  it('one write per class by the allowed shape is accepted, in either order', async () => {
    expect(await attempt(erase(amended, contactMarkers, 'contact_erased_at'))).toBe('accepted');
    expect(await attempt(erase(amended, identityMarkers, 'identity_erased_at'))).toBe('accepted');
    expect(await attempt(erase(contactDone, both, 'identity_erased_at'))).toBe('accepted');
    expect(await attempt(erase(identityDone, both, 'contact_erased_at'))).toBe('accepted');
    // A later marker version is the same pattern.
    expect(
      await attempt(erase(amended, { changes: { displayName: original.changes.displayName, email: { from: '[entfernt:v2]', to: M } } }, 'contact_erased_at')),
    ).toBe('accepted');
  });

  it('each of the fourteen listed paths alone is accepted under its class and refused under the other', async () => {
    const classes = AUDIT_FIELD_CLASSES['Party'];
    if (classes === undefined) throw new Error('no classes');
    for (const [valueClass, column, otherColumn] of [
      ['CONTACT', 'contact_erased_at', 'identity_erased_at'],
      ['IDENTITY', 'identity_erased_at', 'contact_erased_at'],
    ] as const) {
      for (const field of classes[valueClass]) {
        const id = await raw({
          entityType: 'Party',
          entityId: party,
          action: 'AMENDED',
          occurredAt: '2025-03-05T09:00:00Z',
          metadata: { changes: { [field]: { from: 'alt (synthetisch)', to: 'neu (synthetisch)' } } },
        });
        for (const side of ['from', 'to']) {
          const with_ = (c: string) =>
            `UPDATE audit_record SET metadata = jsonb_set(metadata, '{changes,${field},${side}}', '"${M}"'), ${c} = now() WHERE id = '${id}'`;
          expect([field, side, await attempt(with_(column)), await attempt(with_(otherColumn))]).toEqual([field, side, 'accepted', '23000']);
        }
      }
    }
  });

  it('a second write of the same class is refused; counter-check: without the trigger it passes', async () => {
    expect(await refused(erase(contactDone, contactMarkers, 'contact_erased_at'))).toEqual(['23000', 'accepted']);
    expect(await refused(erase(identityDone, identityMarkers, 'identity_erased_at'))).toEqual(['23000', 'accepted']);
    // A first write of only `email.from` (the guard does not require all at once; the job always replaces all): the remaining
    // contact value can no longer be written, and the identity class still can (counter-check).
    const partial = await raw({ entityType: 'Party', entityId: party, action: 'AMENDED', occurredAt: '2025-03-05T09:00:00Z', metadata: original });
    await ctx.pool.query(`UPDATE audit_record SET metadata = jsonb_set(metadata, '{changes,email,from}', $2), contact_erased_at = now() WHERE id = $1`, [
      partial,
      JSON.stringify(M),
    ]);
    const rest = (c: Column) => `UPDATE audit_record SET metadata = jsonb_set(metadata, '{changes,email,to}', '"${M}"'), ${c} = now() WHERE id = '${partial}'`;
    expect(await refused(rest('contact_erased_at'))).toEqual(['23000', 'accepted']);
    expect(
      await attempt(
        `UPDATE audit_record SET metadata = jsonb_set(metadata, '{changes,displayName}', '{"from":"${M}","to":"${M}"}'), identity_erased_at = now() WHERE id = '${partial}'`,
      ),
    ).toBe('accepted');
    // Also a later value of the column alone, or a reset to NULL.
    expect(await refused(`UPDATE audit_record SET contact_erased_at = now() + interval '1 day' WHERE id = '${contactDone}'`)).toEqual(['23000', 'accepted']);
    expect(await refused(`UPDATE audit_record SET contact_erased_at = NULL WHERE id = '${contactDone}'`)).toEqual(['23000', 'accepted']);
  });

  it('mixed classes are refused: both columns at once, identity paths in a contact write, contact paths in an identity write', async () => {
    expect(
      await refused(`UPDATE audit_record SET metadata = ${json(both)}, contact_erased_at = now(), identity_erased_at = now() WHERE id = '${amended}'`),
    ).toEqual(['23000', 'accepted']);
    expect(await refused(erase(amended, both, 'contact_erased_at'))).toEqual(['23000', 'accepted']);
    expect(await refused(erase(amended, both, 'identity_erased_at'))).toEqual(['23000', 'accepted']);
    // The other column moved alongside.
    expect(await refused(erase(contactDone, both, 'identity_erased_at', ', contact_erased_at = NULL'))).toEqual(['23000', 'accepted']);
  });

  it('a change of occurred_at, action, entity, actor or versions alongside is refused; counter-check without the trigger', async () => {
    for (const extra of [
      `, occurred_at = '2020-01-01T00:00:00Z'`,
      `, action = 'CREATED'`,
      `, entity_id = 'x'`,
      `, entity_type = 'Weg'`,
      `, actor_id = 'x'`,
      `, actor_type = 'SYSTEM'`,
      `, previous_version = 9`,
      `, new_version = 9`,
      `, id = gen_random_uuid()`,
    ]) {
      expect([extra, ...(await refused(erase(amended, contactMarkers, 'contact_erased_at', extra)))]).toEqual([extra, '23000', 'accepted']);
    }
  });

  it('a non-listed path changed, a key added or removed, an array length changed: refused; counter-check without the trigger', async () => {
    const withSource = await raw({
      entityType: 'Party',
      entityId: party,
      action: 'AMENDED',
      occurredAt: '2025-03-05T09:00:00Z',
      metadata: { ...original, source: 'API', list: [1, 2] },
    });
    for (const metadata of [
      { ...contactMarkers, source: M, list: [1, 2] },
      { ...contactMarkers, source: 'API', list: [1, 2], extra: M },
      { changes: contactMarkers.changes, list: [1, 2] },
      { ...contactMarkers, source: 'API', list: [1] },
      { changes: { displayName: original.changes.displayName, email: { from: M } }, source: 'API', list: [1, 2] },
      { changes: { displayName: original.changes.displayName, email: { from: M, to: M, note: M } }, source: 'API', list: [1, 2] },
    ]) {
      expect([metadata, ...(await refused(erase(withSource, metadata, 'contact_erased_at')))]).toEqual([metadata, '23000', 'accepted']);
    }
    expect(await attempt(erase(withSource, { ...contactMarkers, source: 'API', list: [1, 2] }, 'contact_erased_at'))).toBe('accepted');
  });

  it('a plain value, JSON null, a marker without version or a marker for a null value instead of the marker: refused', async () => {
    const withNull = await raw({
      entityType: 'Party',
      entityId: party,
      action: 'AMENDED',
      occurredAt: '2025-03-05T09:00:00Z',
      metadata: { changes: { email: { from: null, to: 'x@example.org' } } },
    });
    const name = original.changes.displayName;
    for (const [id, metadata] of [
      [amended, { changes: { displayName: name, email: { from: 'anders@example.org', to: M } } }],
      [amended, { changes: { displayName: name, email: { from: null, to: M } } }],
      [amended, { changes: { displayName: name, email: { from: '[entfernt]', to: M } } }],
      [amended, { changes: { displayName: name, email: { from: 1, to: M } } }],
      [withNull, { changes: { email: { from: M, to: M } } }],
    ] as const) {
      expect([metadata, ...(await refused(erase(id, metadata, 'contact_erased_at')))]).toEqual([metadata, '23000', 'accepted']);
    }
    expect(await attempt(erase(withNull, { changes: { email: { from: null, to: M } } }, 'contact_erased_at'))).toBe('accepted');
  });

  it('a record not AMENDED, of another entity type, without a change of its class, or without the column: refused', async () => {
    expect(await refused(erase(created, { partyType: M }, 'identity_erased_at'))).toEqual(['23000', 'accepted']);
    expect(await refused(erase(loan, { changes: { notes: { from: M, to: M } } }, 'contact_erased_at'))).toEqual(['23000', 'accepted']);
    expect(await refused(`UPDATE audit_record SET contact_erased_at = now() WHERE id = '${amended}'`)).toEqual(['23000', 'accepted']);
    expect(await refused(`UPDATE audit_record SET metadata = ${json(contactMarkers)} WHERE id = '${amended}'`)).toEqual(['23000', 'accepted']);
    expect(await refused(`UPDATE audit_record SET occurred_at = occurred_at - interval '1 day' WHERE id = '${created}'`)).toEqual(['23000', 'accepted']);
  });

  it('an insert with either column set is refused, one without accepted; counter-check without the insert trigger', async () => {
    for (const column of ['contact_erased_at', 'identity_erased_at']) {
      const insert = (value: string) =>
        `INSERT INTO audit_record (entity_type, entity_id, action, actor_type, metadata, ${column}) VALUES ('Party', '${party}', 'AMENDED', 'USER', '{}', ${value})`;
      expect([
        column,
        await attempt(insert('now()')),
        await attempt(insert('now()'), [drop('audit_record_insert_guard')]),
        await attempt(insert('NULL')),
      ]).toEqual([column, '23000', 'accepted', 'accepted']);
    }
  });

  it('DELETE and TRUNCATE are refused; counter-check: without their trigger each passes', async () => {
    const del = `DELETE FROM audit_record WHERE id = '${created}'`;
    expect([await attempt(del), await attempt(del, [drop('audit_record_delete_guard')])]).toEqual(['23000', 'accepted']);
    expect([await attempt('TRUNCATE audit_record'), await attempt('TRUNCATE audit_record', [drop('audit_record_truncate_guard')])]).toEqual([
      '23000',
      'accepted',
    ]);
    expect(Number((await ctx.pool.query(`SELECT count(*) AS n FROM audit_record WHERE id = $1`, [created])).rows[0].n)).toBe(1);
  });

  it('the job indexes cover the due records of each class: AMENDED, not erased, by occurred_at; 0076 s index and column are gone', async () => {
    const { rows } = await ctx.pool.query(
      `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'audit_record' AND indexname LIKE 'audit_record_%_idx' AND schemaname = current_schema() ORDER BY indexname`,
    );
    expect(rows.map((r) => r.indexname)).toEqual(['audit_record_contact_due_idx', 'audit_record_entity_idx', 'audit_record_identity_due_idx']);
    expect(rows[0].indexdef).toMatch(/\(occurred_at\) WHERE \(\(action = 'AMENDED'::text\) AND \(contact_erased_at IS NULL\)\)$/);
    expect(rows[2].indexdef).toMatch(/\(occurred_at\) WHERE \(\(action = 'AMENDED'::text\) AND \(identity_erased_at IS NULL\)\)$/);
    const columns = await ctx.pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'audit_record'`,
    );
    expect(columns.rows.map((r) => r.column_name)).not.toContain('pseudonymised_at');
  });

  it('stageAudit runs its update with the guard off and re-enables it: a plain update afterwards is refused', async () => {
    const enabled = async () =>
      (await ctx.pool.query(`SELECT tgenabled FROM pg_trigger WHERE tgrelid = to_regclass('audit_record') AND tgname = 'audit_record_update_guard'`)).rows[0]
        .tgenabled as string;
    const staged = await stageAudit(ctx.pool, `UPDATE audit_record SET occurred_at = '2025-01-02T00:00:00Z' WHERE id = $1`, [created]);
    expect(staged.rowCount).toBe(1);
    expect(await enabled()).toBe('O');
    const plain = `UPDATE audit_record SET occurred_at = '2025-01-03T00:00:00Z' WHERE id = '${created}'`;
    expect(await attempt(plain)).toBe('23000');
    expect(await attempt(plain, [drop('audit_record_update_guard')])).toBe('accepted');
  });

  it('the service writes its records unchanged: a Party amendment is accepted with the guard on', async () => {
    const id = await amend(party, { phone: '+49 30 0000001' }, REALM);
    expect((await ctx.pool.query(`SELECT contact_erased_at, identity_erased_at FROM audit_record WHERE id = $1`, [id])).rows[0]).toEqual({
      contact_erased_at: null,
      identity_erased_at: null,
    });
  });
});

describe.skipIf(databaseUrl === undefined)('the hold table of 0091 (§58U rule 5)', () => {
  const { ctx, person } = useAuditDatabase('audit_hold_schema_test');
  let party: string;
  let other: string;
  let holdId: string;
  let released: string;

  beforeAll(async () => {
    party = await person('Erika Sperre');
    other = await person('Erika Anderer Realm', OTHER_REALM);
    holdId = (
      await ctx.pool.query(`INSERT INTO audit_retention_hold (mre_realm_id, party_id, year, reason) VALUES ($1, $2, 2027, 'Frist offen') RETURNING id`, [
        REALM,
        party,
      ])
    ).rows[0].id as string;
    released = (
      await ctx.pool.query(`INSERT INTO audit_retention_hold (mre_realm_id, party_id, year, reason) VALUES ($1, $2, 2026, 'Frist offen') RETURNING id`, [
        REALM,
        party,
      ])
    ).rows[0].id as string;
    await ctx.pool.query(`UPDATE audit_retention_hold SET released_at = now() WHERE id = $1`, [released]);
  });

  async function attempt(statement: string, setup: readonly string[] = []): Promise<string> {
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of setup) await client.query(s);
      await client.query(statement);
      return 'accepted';
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }
  const insert = (values: { realm?: string; party?: string; year?: string; reason?: string; released?: string }) =>
    `INSERT INTO audit_retention_hold (mre_realm_id, party_id, year, reason, released_at) VALUES ('${values.realm ?? REALM}', '${values.party ?? party}', ${values.year ?? '2030'}, ${values.reason ?? "'Frist offen'"}, ${values.released ?? 'NULL'})`;
  const dropHold = (trigger: string) => `DROP TRIGGER ${trigger} ON audit_retention_hold`;

  it('the CHECKs: year 2000 to 2100, reason 1 to 500 characters and not blank; counter-check at the bounds', async () => {
    expect(await attempt(insert({ year: '1999' }))).toBe('23514');
    expect(await attempt(insert({ year: '2101' }))).toBe('23514');
    expect(await attempt(insert({ reason: "''" }))).toBe('23514');
    expect(await attempt(insert({ reason: "'   '" }))).toBe('23514');
    expect(await attempt(insert({ reason: `'${'x'.repeat(501)}'` }))).toBe('23514');
    expect(await attempt(insert({ reason: 'NULL' }))).toBe('23502');
    expect(await attempt(insert({ year: '2000' }))).toBe('accepted');
    expect(await attempt(insert({ year: '2100', reason: `'${'x'.repeat(500)}'` }))).toBe('accepted');
  });

  it('the composite key: a hold on another Realm s Party, or a Party that does not exist, is refused; counter-check in its own Realm', async () => {
    expect(await attempt(insert({ party: other }))).toBe('23503');
    expect(await attempt(insert({ party: '0c000000-0000-4000-8000-000000009999' }))).toBe('23503');
    expect(await attempt(insert({ party: other, realm: OTHER_REALM }))).toBe('accepted');
  });

  it('at most one unreleased hold per (Party, year); a released one does not count', async () => {
    expect(await attempt(insert({ year: '2027' }))).toBe('23505');
    expect(await attempt(insert({ year: '2026' }))).toBe('accepted');
  });

  it('append and release only: written released, a second release, any other change, DELETE and TRUNCATE refused; counter-checks', async () => {
    const asReleased = insert({ released: 'now()' });
    expect([await attempt(asReleased), await attempt(asReleased, [dropHold('audit_retention_hold_insert_guard')])]).toEqual(['23000', 'accepted']);
    expect(await attempt(`UPDATE audit_retention_hold SET released_at = now() WHERE id = '${holdId}'`)).toBe('accepted');
    for (const statement of [
      `UPDATE audit_retention_hold SET released_at = now() + interval '1 day' WHERE id = '${released}'`,
      `UPDATE audit_retention_hold SET released_at = NULL WHERE id = '${released}'`,
      `UPDATE audit_retention_hold SET reason = 'anders' WHERE id = '${holdId}'`,
      `UPDATE audit_retention_hold SET year = 2028 WHERE id = '${holdId}'`,
      `UPDATE audit_retention_hold SET released_at = now(), year = 2028 WHERE id = '${holdId}'`,
      `UPDATE audit_retention_hold SET created_at = now() - interval '1 day' WHERE id = '${holdId}'`,
    ]) {
      expect([statement, await attempt(statement), await attempt(statement, [dropHold('audit_retention_hold_update_guard')])]).toEqual([
        statement,
        '23000',
        'accepted',
      ]);
    }
    const del = `DELETE FROM audit_retention_hold WHERE id = '${released}'`;
    expect([await attempt(del), await attempt(del, [dropHold('audit_retention_hold_delete_guard')])]).toEqual(['23000', 'accepted']);
    const trunc = 'TRUNCATE audit_retention_hold';
    expect([await attempt(trunc), await attempt(trunc, [dropHold('audit_retention_hold_truncate_guard')])]).toEqual(['23000', 'accepted']);
  });
});

describe.skipIf(databaseUrl === undefined)('the up and down of 0091 (§58U)', () => {
  it('up moves pseudonymised_at; down is refused on a partial write or a hold, then restores 0076 verbatim; up again', { timeout: 120_000 }, async () => {
    const schema = testSchemaName('audit_guard_0091_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    try {
      // Up to 0090 first: 0076's shape as it is, to compare after the down of 0091.
      const upTo0090 = Object.fromEntries(Object.entries(migrations).filter(([name]) => name < '0091'));
      await migrateToLatest(pool, { migrationTableSchema: schema, migrations: upTo0090 });
      const db = () => createDatabase(pool) as never;
      const definitions = async () =>
        (
          await pool.query(
            `SELECT proname, pg_get_functiondef(p.oid) AS def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE nspname = $1 AND proname LIKE 'audit_%' ORDER BY proname`,
            [schema],
          )
        ).rows.map((r) => [r.proname as string, r.def as string]);
      const indexes = async () =>
        (
          await pool.query(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = 'audit_record' ORDER BY indexname`, [schema])
        ).rows.map((r) => [r.indexname as string, r.indexdef as string]);
      const columns = async () =>
        (
          await pool.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'audit_record' ORDER BY ordinal_position`,
            [schema],
          )
        ).rows.map((r) => r.column_name as string);
      const tableExists = async () => (await pool.query(`SELECT to_regclass('audit_retention_hold') IS NOT NULL AS t`)).rows[0].t as boolean;
      const base = ['id', 'entity_type', 'entity_id', 'action', 'occurred_at', 'actor_type', 'actor_id', 'metadata', 'previous_version', 'new_version'];

      const shape0076 = { columns: await columns(), functions: await definitions(), indexes: await indexes() };
      expect(shape0076.columns).toEqual([...base, 'pseudonymised_at']);
      expect(await tableExists()).toBe(false);
      // Records as 0076 left them: one pseudonymised with a contact marker, one with names only, one not.
      const insert = async (metadata: unknown) =>
        (
          await pool.query(
            `INSERT INTO audit_record (entity_type, entity_id, action, actor_type, metadata) VALUES ('Party', 'p', 'AMENDED', 'USER', $1) RETURNING id`,
            [JSON.stringify(metadata)],
          )
        ).rows[0].id as string;
      const withContact = await insert({ changes: { email: { from: 'a@example.org', to: null }, lastName: { from: 'A', to: 'B' } } });
      const namesOnly = await insert({ changes: { lastName: { from: 'A', to: 'B' } } });
      const open = await insert({ changes: { phone: { from: '1', to: '2' } } });
      await pool.query(`UPDATE audit_record SET metadata = $2, pseudonymised_at = '2037-01-01T00:00:00+01'::timestamptz WHERE id = $1`, [
        withContact,
        JSON.stringify({ changes: { email: { from: M, to: null }, lastName: { from: M, to: M } } }),
      ]);
      await pool.query(`UPDATE audit_record SET metadata = $2, pseudonymised_at = '2037-01-01T00:00:00+01'::timestamptz WHERE id = $1`, [
        namesOnly,
        JSON.stringify({ changes: { lastName: { from: M, to: M } } }),
      ]);
      await migrateToLatest(pool, { migrationTableSchema: schema });
      expect(await columns()).toEqual([...base, 'contact_erased_at', 'identity_erased_at']);
      const moved = (
        await pool.query(`SELECT id, contact_erased_at, identity_erased_at FROM audit_record WHERE id = ANY($1::uuid[]) ORDER BY id`, [
          [withContact, namesOnly, open],
        ])
      ).rows;
      const at2037 = new Date('2037-01-01T00:00:00+01:00');
      expect(Object.fromEntries(moved.map((r) => [r.id, [r.contact_erased_at, r.identity_erased_at]]))).toEqual({
        [withContact]: [at2037, at2037],
        [namesOnly]: [null, at2037],
        [open]: [null, null],
      });

      // Refused: a contact write without an identity write.
      await pool.query(`UPDATE audit_record SET metadata = $2, contact_erased_at = now() WHERE id = $1`, [
        open,
        JSON.stringify({ changes: { phone: { from: M, to: M } } }),
      ]);
      const refusal = async () => {
        let caught: unknown;
        await withMigrationLock(async () => {
          caught = await m0091.down(db()).catch((e: unknown) => e);
        });
        return caught;
      };
      expect(await refusal()).toMatchObject({ code: '23514' });
      expect(await columns()).toContain('contact_erased_at');
      // Counter-check: the partial write removed (guard off), a hold refuses next.
      await pool.query(`ALTER TABLE audit_record DISABLE TRIGGER audit_record_update_guard`);
      await pool.query(`UPDATE audit_record SET contact_erased_at = NULL WHERE id = $1`, [open]);
      await pool.query(`ALTER TABLE audit_record ENABLE TRIGGER audit_record_update_guard`);
      const created = await new PostgresPartyRepository(createDatabase(pool)).create(
        {
          mreRealmId: REALM,
          partyType: 'PERSON',
          displayName: 'Erika Down',
          firstName: 'Erika',
          lastName: 'Down',
          legalName: null,
          registrationNumber: null,
          email: null,
          phone: null,
        },
        { actorType: 'USER', actorId: 'verwalterin@example.org' },
      );
      if (created.kind !== 'CREATED') throw new Error(created.kind);
      const partyId = created.party.id;
      await pool.query(`INSERT INTO audit_retention_hold (mre_realm_id, party_id, year, reason) VALUES ($1, $2, 2027, 'Frist offen')`, [REALM, partyId]);
      expect(await refusal()).toMatchObject({ code: '23514' });
      expect(await tableExists()).toBe(true);
      // Counter-check: the hold removed (guard off), down runs and restores 0076 verbatim.
      await pool.query(`ALTER TABLE audit_retention_hold DISABLE TRIGGER audit_retention_hold_delete_guard`);
      await pool.query(`DELETE FROM audit_retention_hold`);
      await withMigrationLock(() => m0091.down(db()));
      expect({ columns: await columns(), functions: await definitions(), indexes: await indexes() }).toEqual(shape0076);
      expect(await tableExists()).toBe(false);
      expect(
        (await pool.query(`SELECT id, pseudonymised_at FROM audit_record WHERE id = ANY($1::uuid[]) ORDER BY id`, [[withContact, namesOnly, open]])).rows.map(
          (r) => [r.id, r.pseudonymised_at],
        ),
      ).toEqual([withContact, namesOnly, open].sort().map((id) => [id, id === open ? null : at2037]));
      await withMigrationLock(() => m0091.up(db()));
      expect(await tableExists()).toBe(true);
    } finally {
      await pool.end();
    }
  });
});

describe.skipIf(databaseUrl === undefined)('the down of 0076 (§58U)', () => {
  it('refused while a record is pseudonymised; then restores 0075 audit_record and drops all of 0076; up again', { timeout: 120_000 }, async () => {
    const schema = testSchemaName('audit_guard_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const down = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    try {
      await migrateToLatest(down, { migrationTableSchema: schema });
      const db = () => createDatabase(down) as never;
      // 0091 (VC-X-24 Part 2) replaces 0076's column and guard: its own down first (nothing erased here).
      await withMigrationLock(() => m0091.down(db()));
      const shape = async () => ({
        columns: (
          await down.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'audit_record' ORDER BY ordinal_position`,
            [schema],
          )
        ).rows.map((r) => r.column_name as string),
        triggers: (await down.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = to_regclass('audit_record') AND NOT tgisinternal ORDER BY tgname`)).rows.map(
          (r) => r.tgname as string,
        ),
        indexes: (
          await down.query(`SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'audit_record' ORDER BY indexname`, [schema])
        ).rows.map((r) => r.indexname as string),
        functions: (
          await down.query(
            `SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE nspname = $1 AND proname LIKE 'audit_%' ORDER BY proname`,
            [schema],
          )
        ).rows.map((r) => r.proname as string),
      });
      const before = ['id', 'entity_type', 'entity_id', 'action', 'occurred_at', 'actor_type', 'actor_id', 'metadata', 'previous_version', 'new_version'];
      expect(await shape()).toEqual({
        columns: [...before, 'pseudonymised_at'],
        triggers: ['audit_record_delete_guard', 'audit_record_insert_guard', 'audit_record_truncate_guard', 'audit_record_update_guard'],
        indexes: ['audit_record_entity_idx', 'audit_record_pkey', 'audit_record_retention_idx'],
        functions: ['audit_metadata_pseudonymised', 'audit_record_guard'],
      });
      const id = (
        await down.query(
          `INSERT INTO audit_record (entity_type, entity_id, action, actor_type, metadata) VALUES ('Party', 'p', 'AMENDED', 'USER', '{"changes":{"email":{"from":"a@example.org","to":null}}}') RETURNING id`,
        )
      ).rows[0].id as string;
      await down.query(`UPDATE audit_record SET metadata = '{"changes":{"email":{"from":"${M}","to":null}}}', pseudonymised_at = now() WHERE id = $1`, [id]);
      let refusal: unknown;
      await withMigrationLock(async () => {
        refusal = await migration.down(db()).catch((e: unknown) => e);
      });
      expect(refusal).toMatchObject({ code: '23514' });
      expect((await shape()).columns).toContain('pseudonymised_at');
      // Counter-check: the mark removed (update guard off), down runs.
      await down.query(`ALTER TABLE audit_record DISABLE TRIGGER audit_record_update_guard`);
      await down.query(`UPDATE audit_record SET pseudonymised_at = NULL WHERE id = $1`, [id]);
      await down.query(`ALTER TABLE audit_record ENABLE TRIGGER audit_record_update_guard`);
      await withMigrationLock(() => migration.down(db()));
      expect(await shape()).toEqual({ columns: before, triggers: [], indexes: ['audit_record_entity_idx', 'audit_record_pkey'], functions: [] });
      // 0075's table is free again: the row of before stays and can be deleted.
      expect((await down.query(`DELETE FROM audit_record WHERE id = $1`, [id])).rowCount).toBe(1);
      await withMigrationLock(() => migration.up(db()));
      expect((await shape()).triggers).toHaveLength(4);
    } finally {
      await down.end();
    }
  });
});
