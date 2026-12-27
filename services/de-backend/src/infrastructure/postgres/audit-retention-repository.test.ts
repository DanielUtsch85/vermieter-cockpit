import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { AUDIT_MARKER, berlinStartOfYear } from '../../domains/audit/index.js';
import { pseudonymiseDueAuditRecords, startAuditPseudonymisation } from './audit-retention.js';
import { NOW_2037, OTHER_REALM, REALM, databaseUrl, useAuditDatabase } from './audit-retention.test-support.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-24 persistence (api/audit.md §58U rules 3–5 and 9, as amended by Part 2 of 2026-12-27; Entscheidungen des
 * Projektinhabers, 2026-11-06 and 2026-12-27, Abend): the job on a migrated schema with Parties amended through the
 * repository. The contact values (e-mail, phone) are erased two calendar years after the change (Berlin wall clock), the
 * names and the registration number from `01.01.(Y + 11)` unless an unreleased hold covers (Party, `Y`); each class once,
 * with its column and its own `AUDIT_VALUES_ERASED` record. A record not due, a `CREATED`/`DEACTIVATED` record, another
 * entity's `AMENDED` record and every column but the metadata stay; the boundaries in Europe/Berlin; edge cases 1, 2, 5
 * and 8 of the amendment; Realm isolation; idempotency; two runs at once; 1,201 records in batches of 500, each batch one
 * transaction; the restore of an older copy. Synthetic data only.
 */
const M = AUDIT_MARKER;
const ms = (d: Date, delta: number) => new Date(d.getTime() + delta);
const at = (iso: string) => new Date(iso);

describe.skipIf(databaseUrl === undefined)('the erasure job (VC-X-24)', () => {
  const { ctx, person, amend, raw, record, documenting, backdate, checksum, hold, release } = useAuditDatabase('audit_retention_job_test');
  const run = (now: Date, batchSize?: number) => pseudonymiseDueAuditRecords(ctx.db, now, batchSize === undefined ? {} : { batchSize });
  const erased = async (now: Date, batchSize?: number) => (await run(now, batchSize)).erased;

  it('the contact example: changed 2027-03-05T09:00 Berlin, erased from 2029-03-05T09:00 Berlin, not one millisecond before', async () => {
    const party = await person('Erika Kontakt');
    const id = await amend(party, { email: 'erika.neu@example.org' });
    await backdate([id], '2027-03-05T09:00:00+01:00');
    const before = await record(id);
    expect(before.metadata).toEqual({ changes: { email: { from: 'erika.alt@example.org', to: 'erika.neu@example.org' } } });
    const due = at('2029-03-05T09:00:00+01:00');
    expect(await erased(ms(due, -1))).toBe(0);
    expect(await record(id)).toEqual(before);
    expect(await run(due)).toMatchObject({ erased: 1, contact: 1, identity: 0 });
    expect(await record(id)).toEqual({ ...before, metadata: { changes: { email: { from: M, to: M } } }, contact_erased_at: due });
    expect(await documenting(party)).toEqual([
      {
        entity_type: 'Party',
        entity_id: party,
        actor_type: 'SYSTEM',
        actor_id: 'audit-retention',
        previous_version: null,
        new_version: null,
        metadata: {
          auditRecordId: id,
          class: 'CONTACT',
          paths: ['changes.email.from', 'changes.email.to'],
          marker: M,
          basis: 'RETENTION_EXPIRED',
          dueSince: due.toISOString(),
        },
      },
    ]);
    // The Party's current values are untouched (only the history).
    const current = (await ctx.pool.query(`SELECT display_name, email, phone, version FROM party WHERE id = $1`, [party])).rows[0];
    expect(current).toEqual({ display_name: 'Erika Kontakt', email: 'erika.neu@example.org', phone: '+49 30 0000000', version: 2 });
  });

  it('the identity example: a name changed on 2026-03-05 stays until 31.12.2036 and is erased from 01.01.2037 Berlin', async () => {
    const party = await person('Erika Beispiel');
    const id = await amend(party, { displayName: 'Erika Muster' });
    await backdate([id], '2026-03-05T09:00:00Z');
    expect(await erased(ms(NOW_2037, -1))).toBe(0);
    expect(await run(NOW_2037)).toMatchObject({ contact: 0, identity: 1 });
    const after = await record(id);
    expect([after.metadata, after.identity_erased_at, after.contact_erased_at]).toEqual([{ changes: { displayName: { from: M, to: M } } }, NOW_2037, null]);
    expect((await documenting(party)).map((d) => d.metadata)).toEqual([
      {
        auditRecordId: id,
        class: 'IDENTITY',
        paths: ['changes.displayName.from', 'changes.displayName.to'],
        marker: M,
        basis: 'RETENTION_EXPIRED',
        dueSince: NOW_2037.toISOString(),
      },
    ]);
  });

  it('edge case 1: a record with both classes gets two writes and two documenting records, years apart', async () => {
    const party = await person('Erika Beides');
    const id = await amend(party, { lastName: 'Neumann', phone: '+49 30 0000011' });
    await backdate([id], '2027-06-01T10:00:00Z');
    await run(at('2029-06-01T10:00:00Z'));
    const mid = await record(id);
    expect([mid.metadata, mid.contact_erased_at, mid.identity_erased_at]).toEqual([
      { changes: { lastName: { from: 'Beispiel', to: 'Neumann' }, phone: { from: M, to: M } } },
      at('2029-06-01T10:00:00Z'),
      null,
    ]);
    const y2038 = at('2038-01-01T00:00:00+01:00');
    await run(y2038);
    const end = await record(id);
    expect([end.metadata, end.contact_erased_at, end.identity_erased_at]).toEqual([
      { changes: { lastName: { from: M, to: M }, phone: { from: M, to: M } } },
      at('2029-06-01T10:00:00Z'),
      y2038,
    ]);
    expect((await documenting(party)).map((d) => [d.metadata.class, d.metadata.paths])).toEqual([
      ['CONTACT', ['changes.phone.from', 'changes.phone.to']],
      ['IDENTITY', ['changes.lastName.from', 'changes.lastName.to']],
    ]);
  });

  it('edge case 1, both due in one run: contact first, then identity, two records', async () => {
    const party = await person('Erika Spät');
    const id = await amend(party, { firstName: 'Erna', email: 'erna@example.org' });
    await backdate([id], '2026-02-01T00:00:00Z');
    expect(await run(NOW_2037)).toMatchObject({ contact: 1, identity: 1 });
    expect((await record(id)).metadata).toEqual({ changes: { firstName: { from: M, to: M }, email: { from: M, to: M } } });
    expect((await documenting(party)).map((d) => d.metadata.class)).toEqual(['CONTACT', 'IDENTITY']);
  });

  it('edge case 5: a record with only displayName never gets contact_erased_at', async () => {
    const party = await person('Erika Nurname');
    const id = await amend(party, { displayName: 'Erika Nurname Neu' });
    await backdate([id], '2025-01-10T00:00:00Z');
    await run(at('2050-01-01T00:00:00Z'));
    const after = await record(id);
    expect([after.contact_erased_at, after.identity_erased_at !== null]).toEqual([null, true]);
    expect((await documenting(party)).map((d) => d.metadata.class)).toEqual(['IDENTITY']);
  });

  it('edge case 4: a null value stays null', async () => {
    const party = await person('Erika Null');
    const id = await amend(party, { email: null });
    await backdate([id], '2025-01-10T00:00:00Z');
    await run(at('2028-01-01T00:00:00Z'));
    expect((await record(id)).metadata).toEqual({ changes: { email: { from: M, to: null } } });
  });

  it('edge case 8, the year boundary: 2026-12-31T23:30Z is contact 2029-01-01T00:30 Berlin and identity 01.01.2038', async () => {
    const party = await person('Grenzfall Silvester');
    const id = await amend(party, { displayName: 'Silvester Neu', phone: '+49 30 0000002' });
    const early = await amend(party, { displayName: 'Silvester Früher' });
    await backdate([id], '2026-12-31T23:30:00Z');
    await backdate([early], '2026-12-31T22:30:00Z');
    const contactDue = at('2029-01-01T00:30:00+01:00');
    await run(ms(contactDue, -1));
    expect((await record(id)).contact_erased_at).toBeNull();
    await run(contactDue);
    expect((await record(id)).contact_erased_at).toEqual(contactDue);
    // Identity: 22:30 UTC is still of 2026 (due 01.01.2037), 23:30 UTC of 2027 (due 01.01.2038).
    await run(NOW_2037);
    expect([(await record(early)).identity_erased_at, (await record(id)).identity_erased_at]).toEqual([NOW_2037, null]);
    const y2038 = at('2038-01-01T00:00:00+01:00');
    await run(ms(y2038, -1));
    expect((await record(id)).identity_erased_at).toBeNull();
    await run(y2038);
    expect((await record(id)).identity_erased_at).toEqual(y2038);
  });

  it('29 February: a contact changed on 29.02.2028 is due from 28.02.2030 at the same Berlin time', async () => {
    const party = await person('Schalttag');
    const id = await amend(party, { email: 'schalttag@example.org' });
    await backdate([id], '2028-02-29T12:00:00Z');
    const due = at('2030-02-28T12:00:00Z');
    await run(ms(due, -1));
    expect((await record(id)).contact_erased_at).toBeNull();
    await run(due);
    expect((await record(id)).contact_erased_at).toEqual(due);
  });

  it('edge case 2: a hold of 2027 set in 2037 keeps the names, not the contact values; after release the next run erases them', async () => {
    const party = await person('Erika Gesperrt');
    const other = await person('Erika Frei');
    const held = await amend(party, { lastName: 'Gesperrt', email: 'gesperrt@example.org' });
    const otherYear = await amend(party, { firstName: 'Erna' });
    const otherParty = await amend(other, { lastName: 'Frei' });
    await backdate([held, otherParty], '2027-04-01T00:00:00Z');
    await backdate([otherYear], '2026-04-01T00:00:00Z');
    const holdId = await hold(party, 2027);
    const y2038 = at('2038-01-01T00:00:00+01:00');
    expect(await run(y2038)).toMatchObject({ holds: 1 });
    const kept = await record(held);
    // The hold blocks only IDENTITY: the contact values are erased, the names kept.
    expect([kept.contact_erased_at, kept.identity_erased_at]).toEqual([y2038, null]);
    expect(kept.metadata.changes.lastName).toEqual({ from: 'Beispiel', to: 'Gesperrt' });
    // Another year of the same Party, and the same year of another Party, are not held.
    expect([(await record(otherYear)).identity_erased_at, (await record(otherParty)).identity_erased_at]).toEqual([y2038, y2038]);
    // Released: the next run erases what is due.
    await release(holdId);
    const next = at('2038-01-02T00:00:00+01:00');
    expect(await run(next)).toMatchObject({ identity: 1, holds: 0 });
    const done = await record(held);
    expect([done.identity_erased_at, done.metadata.changes.lastName]).toEqual([next, { from: M, to: M }]);
  });

  it('a released hold blocks nothing; a new hold after release blocks again', async () => {
    const party = await person('Erika Wieder');
    const a = await amend(party, { firstName: 'Anna' });
    const b = await amend(party, { firstName: 'Berta' });
    await backdate([a, b], '2025-05-01T00:00:00Z');
    await release(await hold(party, 2025));
    await hold(party, 2025);
    await run(at('2036-01-02T00:00:00+01:00'));
    expect([(await record(a)).identity_erased_at, (await record(b)).identity_erased_at]).toEqual([null, null]);
  });

  it('the code boundary equals make_timestamptz(Y, 1, 1, 0, 0, 0, Europe/Berlin) for 2000 to 2100', async () => {
    const { rows } = await ctx.pool.query(
      `SELECT y, make_timestamptz(y, 1, 1, 0, 0, 0, 'Europe/Berlin') AS start FROM generate_series(2000, 2100) y ORDER BY y`,
    );
    expect(rows.map((r) => [r.y, berlinStartOfYear(r.y as number).toISOString()])).toEqual(rows.map((r) => [r.y, (r.start as Date).toISOString()]));
  });

  it('the hold year in SQL is the Berlin creation year: 31.12.2026 23:30 UTC is held by a hold of 2027, not of 2026', async () => {
    const party = await person('Erika Sperrjahr');
    const id = await amend(party, { lastName: 'Sperrjahr' });
    await backdate([id], '2026-12-31T23:30:00Z');
    const wrong = await hold(party, 2026);
    await run(at('2040-01-01T00:00:00+01:00'));
    expect((await record(id)).identity_erased_at).not.toBeNull();
    const party2 = await person('Erika Sperrjahr Zwei');
    const id2 = await amend(party2, { lastName: 'Sperrjahr' });
    await backdate([id2], '2026-12-31T23:30:00Z');
    await hold(party2, 2027);
    await run(at('2040-01-01T00:00:00+01:00'));
    expect((await record(id2)).identity_erased_at).toBeNull();
    expect(wrong).toBeTypeOf('string');
  });

  it('history semantics unchanged: other fields, CREATED and DEACTIVATED records and other entities stay, even when due', async () => {
    const party = await person('Erika Bleibt');
    const amended = await amend(party, { displayName: 'Erika Geändert', email: null });
    const created = (await ctx.pool.query(`SELECT id FROM audit_record WHERE entity_id = $1 AND action = 'CREATED'`, [party])).rows[0].id as string;
    const outcome = await ctx.parties.deactivate(party, REALM, 'Vertrag beendet, Erika Beispiel (synthetisch)', new Date('2026-03-06T00:00:00Z'), {
      actorType: 'USER',
      actorId: 'verwalterin@example.org',
    });
    expect(outcome.kind).toBe('DEACTIVATED');
    const deactivated = (await ctx.pool.query(`SELECT id FROM audit_record WHERE entity_id = $1 AND action = 'DEACTIVATED'`, [party])).rows[0].id as string;
    const others = [
      await raw({
        entityType: 'Loan',
        entityId: party,
        action: 'AMENDED',
        occurredAt: '2025-01-01T00:00:00Z',
        metadata: { changes: { notes: { from: 'Erika', to: null } } },
      }),
      await raw({
        entityType: 'RentalContractReference',
        entityId: party,
        action: 'AMENDED',
        occurredAt: '2025-01-01T00:00:00Z',
        metadata: { changedFields: ['evidence'], changedEvidence: [{ from: 'Mietvertrag Erika', to: 'Nachtrag Erika' }] },
      }),
      await raw({
        entityType: 'Weg',
        entityId: party,
        action: 'AMENDED',
        occurredAt: '2025-01-01T00:00:00Z',
        metadata: { changes: { displayName: { from: 'WEG A', to: 'WEG B' } } },
      }),
      // A Party record without a personal value (only nulls) is left unchanged and not marked.
      await raw({
        entityType: 'Party',
        entityId: party,
        action: 'AMENDED',
        occurredAt: '2025-01-01T00:00:00Z',
        metadata: { changes: { email: { from: null, to: null } } },
      }),
    ];
    await backdate([amended, created, deactivated], '2025-06-01T00:00:00Z');
    const untouched = await Promise.all([created, deactivated, ...others].map(record));
    await run(NOW_2037);
    expect(await Promise.all([created, deactivated, ...others].map(record))).toEqual(untouched);
    expect((await record(amended)).metadata).toEqual({ changes: { displayName: { from: M, to: M }, email: { from: M, to: null } } });
    expect((await documenting(party)).map((d) => d.metadata.paths)).toEqual([['changes.email.from'], ['changes.displayName.from', 'changes.displayName.to']]);
    expect((await record(deactivated)).metadata).toMatchObject({ reason: 'Vertrag beendet, Erika Beispiel (synthetisch)' });
  });

  it('idempotent: a second run writes nothing, the table is byte for byte the same', async () => {
    await run(NOW_2037);
    const before = await checksum();
    expect(await erased(NOW_2037)).toBe(0);
    await run(new Date('2050-01-01T00:00:00Z'));
    const later = await checksum();
    expect(await erased(new Date('2050-01-01T00:00:00Z'))).toBe(0);
    expect(await checksum()).toEqual(later);
    expect(before.n).toBeLessThanOrEqual(later.n);
  });

  it('Realm isolation: each record keeps its entity; its AUDIT_VALUES_ERASED record lies in the Party s own Realm; a record not due stays', async () => {
    await run(new Date('2050-01-01T00:00:00Z'));
    const a = await person('Gleicher Name', REALM);
    const b = await person('Gleicher Name', OTHER_REALM);
    const recA = await amend(a, { email: 'gleich@example.org' }, REALM);
    const recB = await amend(b, { email: 'gleich@example.org' }, OTHER_REALM);
    const recBNew = await amend(b, { email: 'neuer@example.org' }, OTHER_REALM);
    await backdate([recA, recB], '2026-05-01T00:00:00Z');
    await backdate([recBNew], '2035-05-01T00:00:00Z');
    expect(await erased(NOW_2037)).toBe(2);
    const realms = await ctx.pool.query(
      `SELECT a.metadata->>'auditRecordId' AS original, p.mre_realm_id FROM audit_record a JOIN party p ON p.id::text = a.entity_id
       WHERE a.action = 'AUDIT_VALUES_ERASED' AND a.entity_id = ANY($1) ORDER BY p.mre_realm_id`,
      [[a, b]],
    );
    expect(realms.rows).toEqual([
      { original: recA, mre_realm_id: REALM },
      { original: recB, mre_realm_id: OTHER_REALM },
    ]);
    expect((await record(recBNew)).metadata).toEqual({ changes: { email: { from: 'gleich@example.org', to: 'neuer@example.org' } } });
  });

  it('a hold in one Realm does not hold a Party of the same name in the other', async () => {
    const a = await person('Gleiche Sperre', REALM);
    const b = await person('Gleiche Sperre', OTHER_REALM);
    const recA = await amend(a, { lastName: 'Sperre' }, REALM);
    const recB = await amend(b, { lastName: 'Sperre' }, OTHER_REALM);
    await backdate([recA, recB], '2026-05-01T00:00:00Z');
    await hold(a, 2026, REALM);
    await run(NOW_2037);
    expect([(await record(recA)).identity_erased_at, (await record(recB)).identity_erased_at]).toEqual([null, NOW_2037]);
  });

  it('two runs at once erase each record exactly once; a record locked by another transaction waits for the next run', async () => {
    await run(new Date('2050-01-01T00:00:00Z'));
    const party = await person('Gleichzeitig');
    const ids: string[] = [];
    for (let i = 0; i < 30; i += 1) ids.push(await amend(party, { phone: `+49 30 10000${String(i).padStart(2, '0')}` }));
    await backdate(ids, '2026-02-01T00:00:00Z');
    const counts = await Promise.all([run(NOW_2037, 7), run(NOW_2037, 7), run(NOW_2037, 7), run(NOW_2037, 7)]);
    expect(counts.reduce((s, n) => s + n.erased, 0)).toBe(30);
    const per = await ctx.pool.query(
      `SELECT metadata->>'auditRecordId' AS id, count(*)::int AS n FROM audit_record WHERE action = 'AUDIT_VALUES_ERASED' AND entity_id = $1 GROUP BY 1`,
      [party],
    );
    expect(per.rows.map((r) => r.n)).toEqual(ids.map(() => 1));
    const locked = await amend(party, { phone: '+49 30 2000000' });
    await backdate([locked], '2026-02-01T00:00:00Z');
    const holder = await ctx.pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(`SELECT 1 FROM audit_record WHERE id = $1 FOR UPDATE`, [locked]);
      expect(await erased(NOW_2037)).toBe(0);
      await holder.query('COMMIT');
    } finally {
      holder.release();
    }
    expect(await erased(NOW_2037)).toBe(1);
  });
});

describe.skipIf(databaseUrl === undefined)('the batches of the job (VC-X-24)', () => {
  const { ctx, record } = useAuditDatabase('audit_retention_batch_test');
  const PARTY = '0c000000-0000-4000-8000-0000000024aa';
  const metadata = { changes: { email: { from: 'alt@example.org', to: 'neu@example.org' } } };

  it('1201 due records in batches of 500: all erased, each with its own record', { timeout: 120_000 }, async () => {
    await ctx.pool.query(
      `INSERT INTO audit_record (entity_type, entity_id, action, occurred_at, actor_type, actor_id, metadata)
       SELECT 'Party', $1, 'AMENDED', '2026-04-01T00:00:00Z', 'USER', 'verwalterin@example.org', $2 FROM generate_series(1, 1201)`,
      [PARTY, JSON.stringify(metadata)],
    );
    expect((await pseudonymiseDueAuditRecords(ctx.db, NOW_2037)).erased).toBe(1201);
    const counts = (
      await ctx.pool.query(
        `SELECT count(*) FILTER (WHERE action = 'AMENDED' AND contact_erased_at IS NOT NULL)::int AS done, count(*) FILTER (WHERE action = 'AUDIT_VALUES_ERASED')::int AS docs,
           count(DISTINCT metadata->>'auditRecordId') FILTER (WHERE action = 'AUDIT_VALUES_ERASED')::int AS distinct_docs FROM audit_record WHERE entity_id = $1`,
        [PARTY],
      )
    ).rows[0];
    expect(counts).toEqual({ done: 1201, docs: 1201, distinct_docs: 1201 });
  });

  it('each batch is one transaction: a failure in the second batch keeps the first and rolls back the whole second', async () => {
    const ids = ['0a000000-0000-4000-8000-000000002401', '0a000000-0000-4000-8000-000000002402', '0a000000-0000-4000-8000-000000002403'];
    const fourth = '0a000000-0000-4000-8000-000000002404';
    const fifth = '0a000000-0000-4000-8000-000000002405';
    for (const id of [...ids, fourth, fifth]) {
      await ctx.pool.query(
        `INSERT INTO audit_record (id, entity_type, entity_id, action, occurred_at, actor_type, metadata) VALUES ($1, 'Party', 'p-batch', 'AMENDED', '2026-04-01T00:00:00Z', 'USER', $2)`,
        [id, JSON.stringify(metadata)],
      );
    }
    await ctx.pool.query(`
      CREATE FUNCTION audit_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action = 'AUDIT_VALUES_ERASED' AND NEW.metadata->>'auditRecordId' = '${fourth}' THEN RAISE EXCEPTION 'synthetic failure'; END IF;
        RETURN NEW;
      END $$`);
    await ctx.pool.query(`CREATE TRIGGER audit_test_fail BEFORE INSERT ON audit_record FOR EACH ROW EXECUTE FUNCTION audit_test_fail()`);
    try {
      await expect(pseudonymiseDueAuditRecords(ctx.db, NOW_2037, { batchSize: 2 })).rejects.toThrow('synthetic failure');
      const state = await Promise.all([...ids, fourth, fifth].map(async (id) => (await record(id)).contact_erased_at !== null));
      expect(state).toEqual([true, true, false, false, false]);
    } finally {
      await ctx.pool.query(`DROP TRIGGER audit_test_fail ON audit_record`);
      await ctx.pool.query(`DROP FUNCTION audit_test_fail()`);
    }
    expect((await pseudonymiseDueAuditRecords(ctx.db, NOW_2037, { batchSize: 2 })).erased).toBe(3);
  });
});

describe.skipIf(databaseUrl === undefined)('a restore of an older copy (VC-X-24, rule 10)', () => {
  const { ctx, person, amend, record, backdate } = useAuditDatabase('audit_retention_source_test');

  it('brings readable due values back; the run on start replaces them before it settles, with the same markers as before', { timeout: 120_000 }, async () => {
    const party = await person('Erika Restore');
    const id = await amend(party, { email: 'erika.neu@example.org', phone: '+49 30 0000009', lastName: 'Restore' });
    await backdate([id], '2026-03-05T09:00:00Z');
    const copy = (await ctx.pool.query(`SELECT * FROM audit_record ORDER BY id`)).rows;
    await pseudonymiseDueAuditRecords(ctx.db, NOW_2037);
    const erasedRecord = await record(id);
    expect([erasedRecord.contact_erased_at, erasedRecord.identity_erased_at]).toEqual([NOW_2037, NOW_2037]);

    const schema = testSchemaName('audit_retention_restore_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const restored = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    try {
      await migrateToLatest(restored, { migrationTableSchema: schema });
      for (const r of copy) {
        await restored.query(
          `INSERT INTO audit_record (id, entity_type, entity_id, action, occurred_at, actor_type, actor_id, metadata, previous_version, new_version, contact_erased_at, identity_erased_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            r.id,
            r.entity_type,
            r.entity_id,
            r.action,
            r.occurred_at,
            r.actor_type,
            r.actor_id,
            JSON.stringify(r.metadata),
            r.previous_version,
            r.new_version,
            r.contact_erased_at,
            r.identity_erased_at,
          ],
        );
      }
      const readable = (await restored.query(`SELECT metadata FROM audit_record WHERE id = $1`, [id])).rows[0].metadata;
      expect(readable.changes.email.from).toBe('erika.alt@example.org');
      const lines: string[] = [];
      const job = startAuditPseudonymisation({
        pseudonymise: (now) => pseudonymiseDueAuditRecords(createDatabase(restored), now),
        log: (line) => lines.push(line),
        logError: (line) => lines.push(line),
        now: () => NOW_2037,
        timers: { setInterval: () => ({ unref: () => undefined }), clearInterval: () => undefined },
      });
      await job.firstRun;
      expect(lines).toEqual(['audit erasure: 2 value set(s) erased (contact 2 years, identity 10 years, 0 hold(s))']);
      const after = (await restored.query(`SELECT metadata, contact_erased_at, identity_erased_at FROM audit_record WHERE id = $1`, [id])).rows[0];
      expect(after).toEqual({ metadata: erasedRecord.metadata, contact_erased_at: NOW_2037, identity_erased_at: NOW_2037 });
    } finally {
      await restored.end();
    }
  });
});
