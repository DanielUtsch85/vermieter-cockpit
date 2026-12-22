import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Loan } from '../../domains/financing/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { createDatabase } from './database.js';
import { PostgresLoanAllocationRepository } from './loan-allocation-repository.js';
import { PostgresLoanRepository } from './loan-repository.js';
import { migrateToLatest } from './migrate.js';
import { PostgresOwnershipRepository } from './ownership-repository.js';
import { PostgresPartyRepository } from './party-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * Rule 11 of the §58V amendment of 2026-12-22 (VC-X-115; Entscheidung des Projektinhabers, 2026-12-22, question 7 with
 * its condition): the append of a set wholly outside letting takes the Loan's row `FOR UPDATE` (as today), then the
 * `VALID` Ownerships of the PropertyReferences the set it follows names `FOR SHARE` by `property_reference_id`, `id`; an
 * ownership writer takes them `FOR UPDATE` and never the Loan. So the append either sees the writer's committed change
 * or the writer waits for the append; never is a set from `E` accepted on a tenure that ends only after `E`.
 *
 * The append is `PostgresLoanAllocationRepository.create` itself (READ COMMITTED), and in REPEATABLE READ its statements
 * replicated in raw SQL (the Loan `FOR UPDATE`, then the Ownerships `FOR SHARE`). The writer is an ownership change in
 * raw SQL (the Ownerships `FOR UPDATE` in id order, then the buyer's Ownership voided and the seller's end moved a month later), in
 * a connection whose commit the test controls, under both levels. To hold the append between its Ownership read and its
 * commit without a hook in the code, a third connection holds `audit_record` in SHARE mode: the append's AuditRecord
 * insert (its last write) waits there, with every lock of rule 11 taken. Synthetic Parties and dates only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000115a';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const day = (value: string) => value as BusinessDate;
const E = '2028-04-01';
const EVIDENCE = ['Notarvertrag Verkauf, Übergang 2028-04-01 (synthetisch)'];
const LEVELS = ['READ COMMITTED', 'REPEATABLE READ'] as const;

describe.skipIf(databaseUrl === undefined)('rule 11: the append of a set wholly outside letting against an ownership change (§58V amendment)', () => {
  const schema = testSchemaName('loan_letting_end_locks_test');
  let pool: pg.Pool;
  let loans: PostgresLoanRepository;
  let allocations: PostgresLoanAllocationRepository;
  let parties: PostgresPartyRepository;
  let ownerships: PostgresOwnershipRepository;
  let counter = 0;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 8 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const db = createDatabase(pool);
    loans = new PostgresLoanRepository(db);
    allocations = new PostgresLoanAllocationRepository(db);
    parties = new PostgresPartyRepository(db);
    ownerships = new PostgresOwnershipRepository(db);
  }, 30_000);

  afterAll(async () => {
    await pool.end();
  });

  const party = async (displayName: string) => {
    const outcome = await parties.create(
      {
        mreRealmId: REALM,
        partyType: 'PERSON',
        displayName,
        firstName: null,
        lastName: null,
        legalName: null,
        registrationNumber: null,
        email: null,
        phone: null,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.party.id as string;
  };

  /**
   * P owned by the borrower A from 2026-01-01, L's set naming P from 2027-01-01. `recorded`: A's sale to C is recorded
   * (A's Ownership ends E − 1, C's starts E); else A still holds P.
   */
  async function scenario(recorded: boolean, withBuyer = true): Promise<{ loan: Loan; p: string; a: string; c: string; seller: string; buyer: string | null }> {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5f61150n + BigInt(++counter)).toString(16).padStart(24, '0');
    const p = (
      await pool.query(
        `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
        [REALM, mrePropertyId],
      )
    ).rows[0].id as string;
    const [a, c, bank] = [await party('Verkäuferin A'), await party('Käufer C'), await party('Bank Beispiel')];
    const seller = await ownership(p, a, '2026-01-01', recorded ? '2028-03-31' : null);
    const buyer = recorded && withBuyer ? await ownership(p, c, E, null) : null;
    const created = await loans.create(
      {
        mreRealmId: REALM,
        lenderPartyId: bank,
        borrowerPartyIds: [a],
        principalOriginal: Money.of('180000.00', 'EUR'),
        startDate: day('2027-01-01'),
        disbursementDate: null,
        maturityDate: null,
        contractNumber: null,
        acquisitionId: null,
        sourceReferences: [],
        notes: null,
      },
      actor,
    );
    if (created.kind !== 'CREATED') throw new Error(created.kind);
    const first = await allocations.create(
      created.loan.id,
      REALM,
      {
        validFrom: day('2027-01-01'),
        basis: 'MANUAL',
        allocations: [{ propertyReferenceId: p, share: { numerator: 1n, denominator: 1n }, acquisitionId: null }],
        notes: null,
      },
      actor,
    );
    if (first.kind !== 'CREATED') throw new Error(first.kind);
    return { loan: created.loan, p, a, c, seller, buyer };
  }
  const ownership = async (p: string, owner: string, from: string, until: string | null, client: pg.Pool | pg.PoolClient = pool) =>
    (
      await client.query(
        `INSERT INTO ownership (mre_realm_id, property_reference_id, owner_party_id, share_numerator, share_denominator, valid_from, valid_until, status, created_by)
         VALUES ($1, $2, $3, 1, 1, $4, $5, 'VALID', 'x') RETURNING id`,
        [REALM, p, owner, from, until],
      )
    ).rows[0].id as string;

  const appendFromE = (loanId: string) =>
    allocations.create(
      loanId,
      REALM,
      { validFrom: day(E), basis: 'MANUAL', allocations: [], outsideLetting: { numerator: 1n, denominator: 1n }, useEvidence: EVIDENCE, notes: null },
      actor,
    );

  /** §26.2's sale in raw SQL, left open: A's Ownership `FOR UPDATE`, closed on E − 1, C's created from E. */
  async function recordSale(client: pg.PoolClient, level: string, s: { p: string; c: string; seller: string }): Promise<void> {
    await client.query(`BEGIN ISOLATION LEVEL ${level}`);
    await client.query(`SELECT id FROM ownership WHERE id = $1 FOR UPDATE`, [s.seller]);
    await client.query(`UPDATE ownership SET valid_until = '2028-03-31', version = version + 1 WHERE id = $1`, [s.seller]);
    await ownership(s.p, s.c, E, null, client);
  }

  /**
   * A correction in raw SQL, left open (§26.1: an end is never extended, so void and create instead): both Ownerships
   * `FOR UPDATE` in id order, voided, and A's tenure recreated to 2028-04-30, C's from 2028-05-01: the end of letting moves
   * from E to 2028-05-01.
   */
  async function moveTransfer(
    client: pg.PoolClient,
    level: string,
    s: { p: string; a: string; c: string; seller: string; buyer: string | null },
  ): Promise<void> {
    await client.query(`BEGIN ISOLATION LEVEL ${level}`);
    await client.query(`SELECT id FROM ownership WHERE id IN ($1, $2) ORDER BY id FOR UPDATE`, [s.seller, s.buyer]);
    await client.query(
      `UPDATE ownership SET status = 'VOID', voided_at = now(), void_reason = 'Übergang verschoben (synthetisch)', version = version + 1 WHERE id IN ($1, $2)`,
      [s.seller, s.buyer],
    );
    await ownership(s.p, s.a, '2026-01-01', '2028-04-30', client);
    await ownership(s.p, s.c, '2028-05-01', null, client);
  }

  /** The backend pid of a connection, and whether it waits on another session's transaction (pg_locks). */
  const pidOf = async (client: pg.PoolClient) => (await client.query(`SELECT pg_backend_pid() AS pid`)).rows[0].pid as number;
  async function waitsOn(waiter: number | 'any', holder: number): Promise<boolean> {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const { rows } = await pool.query(
        `SELECT w.pid FROM pg_locks w JOIN pg_locks h ON h.locktype = w.locktype AND h.transactionid IS NOT DISTINCT FROM w.transactionid
            AND h.relation IS NOT DISTINCT FROM w.relation AND h.page IS NOT DISTINCT FROM w.page AND h.tuple IS NOT DISTINCT FROM w.tuple AND h.granted
          WHERE NOT w.granted AND h.pid = $1`,
        [holder],
      );
      if (rows.some((r: { pid: number }) => waiter === 'any' || r.pid === waiter)) return true;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return false;
  }
  /** The pid of the one session of this schema that waits on a lock (the repository's connection). */
  async function waitingPid(): Promise<number> {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const { rows } = await pool.query(
        `SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND application_name = current_setting('application_name')`,
      );
      if (rows.length === 1) return rows[0].pid as number;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('no session of this schema waits on a lock');
  }
  const relationLocks = async (pid: number) =>
    (
      await pool.query(
        `SELECT c.relname, l.mode FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = $1 AND l.granted AND l.mode = 'RowShareLock' AND c.relname IN ('loan', 'ownership') ORDER BY c.relname`,
        [pid],
      )
    ).rows;
  /** A row lock probe from another connection: `lock_not_available` while a conflicting row lock is held. */
  async function probe(table: 'loan' | 'ownership', id: string, mode: 'FOR UPDATE' | 'FOR SHARE'): Promise<string> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT id FROM ${table} WHERE id = $1 ${mode} NOWAIT`, [id]);
      return 'free';
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  for (const level of LEVELS) {
    it(`the sale first (writer ${level}): the append waits for it, then sees the end of letting E and is accepted`, { timeout: 30_000 }, async () => {
      const s = await scenario(false);
      const writer = await pool.connect();
      try {
        await recordSale(writer, level, s);
        const appended = appendFromE(s.loan.id);
        const appender = await waitingPid();
        // The append holds the Loan's row and waits on the writer's transaction at the Ownerships.
        expect(await waitsOn(appender, await pidOf(writer))).toBe(true);
        expect(await relationLocks(appender)).toEqual(expect.arrayContaining([{ relname: 'loan', mode: 'RowShareLock' }]));
        expect(await probe('loan', s.loan.id, 'FOR UPDATE')).toBe('55P03');
        await writer.query('COMMIT');
        expect(await appended).toMatchObject({ kind: 'CREATED', set: { validFrom: E, allocations: [] } });
      } finally {
        await writer.query('ROLLBACK').catch(() => undefined);
        writer.release();
      }
    });

    it(
      `a later end first (writer ${level}): the append waits for it and is refused, never a set from E on a tenure ending after E`,
      { timeout: 30_000 },
      async () => {
        const s = await scenario(true);
        const writer = await pool.connect();
        try {
          await moveTransfer(writer, level, s);
          const appended = appendFromE(s.loan.id);
          expect(await waitsOn(await waitingPid(), await pidOf(writer))).toBe(true);
          await writer.query('COMMIT');
          // READ COMMITTED re-reads the locked rows (now VOID); the recreated ones are newer than the statement, so DE
          // knows no end in this attempt (lettingEndedOn null) and refuses; a retry reads 2028-05-01.
          expect(await appended).toMatchObject({ kind: 'LETTING_NOT_ENDED', propertyReferenceId: s.p });
          expect(await appendFromE(s.loan.id)).toEqual({ kind: 'LETTING_NOT_ENDED', propertyReferenceId: s.p, lettingEndedOn: '2028-05-01' });
        } finally {
          await writer.query('ROLLBACK').catch(() => undefined);
          writer.release();
        }
        expect((await pool.query(`SELECT count(*)::int AS n FROM loan_allocation_set WHERE loan_id = $1`, [s.loan.id])).rows[0].n).toBe(1);
      },
    );

    it(
      `a later end first, the append in REPEATABLE READ (writer ${level}): the Ownerships FOR SHARE fail to serialise (40001)`,
      { timeout: 30_000 },
      async () => {
        const s = await scenario(true);
        const [writer, appender] = [await pool.connect(), await pool.connect()];
        try {
          await moveTransfer(writer, level, s);
          // A client runs one query at a time: the pids before the blocking read.
          const [writerPid, appenderPid] = [await pidOf(writer), await pidOf(appender)];
          // The repository's statements in order: the Loan's row FOR UPDATE, then the Ownerships FOR SHARE.
          await appender.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
          await appender.query(`SELECT id FROM loan WHERE id = $1 FOR UPDATE`, [s.loan.id]);
          const read = appender
            .query(`SELECT id FROM ownership WHERE property_reference_id = $1 AND status = 'VALID' ORDER BY property_reference_id, id FOR SHARE`, [s.p])
            .then(
              () => 'read',
              (e: { code?: string }) => e.code ?? 'unknown',
            );
          expect(await waitsOn(appenderPid, writerPid)).toBe(true);
          await writer.query('COMMIT');
          expect(await read).toBe('40001');
        } finally {
          await appender.query('ROLLBACK').catch(() => undefined);
          await writer.query('ROLLBACK').catch(() => undefined);
          appender.release();
          writer.release();
        }
      },
    );

    it(
      `the append first (writer ${level}): it holds the Ownerships FOR SHARE with the Loan's row; the change waits for its commit`,
      { timeout: 30_000 },
      async () => {
        const s = await scenario(true);
        const [gate, writer] = [await pool.connect(), await pool.connect()];
        try {
          // Holds the append between its Ownership read and its commit (its AuditRecord insert waits here).
          await gate.query('BEGIN');
          await gate.query('LOCK TABLE audit_record IN SHARE MODE');
          const appended = appendFromE(s.loan.id);
          const appender = await waitingPid();
          expect(await waitsOn(appender, await pidOf(gate))).toBe(true);
          // pg_locks: the appending transaction holds the Loan's and the Ownerships' rows (relation level), and the row
          // locks themselves, probed: the Loan FOR UPDATE, both Ownerships FOR SHARE (a FOR UPDATE refused, a FOR SHARE free).
          expect(await relationLocks(appender)).toEqual([
            { relname: 'loan', mode: 'RowShareLock' },
            { relname: 'ownership', mode: 'RowShareLock' },
          ]);
          expect(await probe('loan', s.loan.id, 'FOR UPDATE')).toBe('55P03');
          for (const id of [s.seller, s.buyer as string]) {
            expect(await probe('ownership', id, 'FOR UPDATE')).toBe('55P03');
            expect(await probe('ownership', id, 'FOR SHARE')).toBe('free');
          }
          const writerPid = await pidOf(writer);
          const moved = moveTransfer(writer, level, s).then(
            () => 'moved',
            (e: { code?: string }) => e.code ?? 'unknown',
          );
          expect(await waitsOn(writerPid, appender)).toBe(true);
          await gate.query('COMMIT');
          // The append read the tenure as committed before it (end E) and is accepted; the change waited and follows it.
          expect(await appended).toMatchObject({ kind: 'CREATED', set: { validFrom: E, allocations: [] } });
          expect(await moved).toBe('moved');
          await writer.query('COMMIT');
        } finally {
          await gate.query('ROLLBACK').catch(() => undefined);
          await writer.query('ROLLBACK').catch(() => undefined);
          gate.release();
          writer.release();
        }
      },
    );
  }
  /*
   * Slice B's deviation (VC-X-115, the implementer's decision to close a race of slice A): the append takes the named
   * PropertyReferences `FOR SHARE` (id order) after the Loan's row and before the Ownerships. A writer that only inserts
   * a borrower's Ownership closes nothing, so it conflicts with no Ownership's `FOR SHARE`; but every Ownership writer
   * writes the PropertyReference's row first (the API's create, and 0019's `ownership_invariants` on any insert). Here A
   * held P until E − 1 with nobody after (E derived); the writer gives A P again from E, so P stays let on E.
   */
  for (const level of LEVELS) {
    it(
      `an insert-only Ownership writer first (${level}): the append waits on the PropertyReference, then sees it and refuses`,
      { timeout: 30_000 },
      async () => {
        const s = await scenario(true, false);
        const writer = await pool.connect();
        try {
          await writer.query(`BEGIN ISOLATION LEVEL ${level}`);
          // A raw insert only: 0019's trigger writes the PropertyReference's row (no Ownership is locked or closed).
          await ownership(s.p, s.a, E, null, writer);
          const appended = appendFromE(s.loan.id);
          expect(await waitsOn(await waitingPid(), await pidOf(writer))).toBe(true);
          await writer.query('COMMIT');
          expect(await appended).toEqual({ kind: 'LETTING_NOT_ENDED', propertyReferenceId: s.p, lettingEndedOn: null });
        } finally {
          await writer.query('ROLLBACK').catch(() => undefined);
          writer.release();
        }
        expect((await pool.query(`SELECT count(*)::int AS n FROM loan_allocation_set WHERE loan_id = $1`, [s.loan.id])).rows[0].n).toBe(1);
      },
    );
  }

  it('the append first: it holds the PropertyReference FOR SHARE; the Ownership create (§26.1) waits for its commit', { timeout: 30_000 }, async () => {
    const s = await scenario(true, false);
    const gate = await pool.connect();
    try {
      await gate.query('BEGIN');
      await gate.query('LOCK TABLE audit_record IN SHARE MODE');
      const appended = appendFromE(s.loan.id);
      const appender = await waitingPid();
      expect(await waitsOn(appender, await pidOf(gate))).toBe(true);
      const prLocks = await pool.query(
        `SELECT l.mode FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = $1 AND l.granted AND c.relname = 'property_reference'`,
        [appender],
      );
      expect(prLocks.rows).toEqual([{ mode: 'RowShareLock' }]);
      const created = ownerships.create(
        {
          mreRealmId: REALM,
          propertyReferenceId: s.p,
          ownerPartyId: s.a,
          share: { numerator: 1, denominator: 1 },
          validFrom: day(E),
          validUntil: null,
          acquisitionId: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      );
      // The create's PropertyReference write waits on the appending transaction.
      expect(await waitsOn('any', appender)).toBe(true);
      await gate.query('COMMIT');
      expect(await appended).toMatchObject({ kind: 'CREATED', set: { validFrom: E, allocations: [] } });
      expect(await created).toMatchObject({ kind: 'CREATED' });
    } finally {
      await gate.query('ROLLBACK').catch(() => undefined);
      gate.release();
    }
  });
});
