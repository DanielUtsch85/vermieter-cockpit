import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NewAcquisition } from '../../domains/acquisition/index.js';
import { changeFingerprint, type NewOwner, type OwnershipChange } from '../../domains/ownership/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { PostgresAcquisitionRepository } from './acquisition-repository.js';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { PostgresOwnershipRepository } from './ownership-repository.js';
import { PostgresPartyRepository } from './party-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-31 persistence (api-design.md §26.2A): an Acquisition per created row of the §26.2 change. The seller keeping a
 * part in one change and its confirmation (§28.1, 5a/5b), two Acquisitions in one change, the refusals per named
 * Acquisition in `id` order with nothing written, and the locks against a confirm (READ COMMITTED through the
 * repository, REPEATABLE READ past it) and against a writer of two Acquisitions in `id` order. Synthetic data only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee0000000000000a';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const day = (value: string) => value as BusinessDate;
const AT = new Date('2029-10-26T10:00:00Z');
/** The day of every change and the transfer date of every Acquisition here. */
const D = '2030-01-01';
let counter = 0;

async function waitUntil(condition: () => Promise<boolean>, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('condition not reached');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe.skipIf(databaseUrl === undefined)('PostgresOwnershipRepository.change with an Acquisition per row (§26.2A)', () => {
  const schema = testSchemaName('ownership_change_acq_test');
  let pool: pg.Pool;
  let parties: PostgresPartyRepository;
  let ownerships: PostgresOwnershipRepository;
  let acquisitions: PostgresAcquisitionRepository;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 10 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const db = createDatabase(pool);
    parties = new PostgresPartyRepository(db);
    ownerships = new PostgresOwnershipRepository(db);
    acquisitions = new PostgresAcquisitionRepository(db);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function propertyReference(): Promise<string> {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5fb0000n + BigInt(++counter)).toString(16).padStart(24, '0');
    const { rows } = await pool.query(
      `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
      [REALM, mrePropertyId],
    );
    return rows[0].id as string;
  }
  async function party(name: string): Promise<string> {
    const outcome = await parties.create(
      {
        mreRealmId: REALM,
        partyType: 'PERSON',
        displayName: name,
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
    return outcome.party.id;
  }
  async function acquisition(pr: string, buyers: string[], overrides: Partial<NewAcquisition> = {}): Promise<string> {
    const outcome = await acquisitions.create(
      {
        mreRealmId: REALM,
        propertyReferenceId: pr,
        purchasePrice: Money.of('100000.00', 'EUR'),
        acquiredShare: { numerator: 1, denominator: 2 },
        contractDate: day('2029-11-15'),
        economicTransferDate: day(D),
        landRegistryTransferDate: null,
        buyerPartyIds: buyers,
        sellerPartyIds: [],
        sourceReferences: [],
        notes: null,
        ...overrides,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.acquisition.id;
  }
  /** Two Acquisitions of the PropertyReference, as `[lower id, higher id]`. */
  async function twoAcquisitions(pr: string, buyers: [string, string]): Promise<[string, string]> {
    const ids = [await acquisition(pr, [buyers[0]], { acquiredShare: { numerator: 1, denominator: 4 } })];
    ids.push(await acquisition(pr, [buyers[1]], { acquiredShare: { numerator: 1, denominator: 4 } }));
    return [...ids].sort() as [string, string];
  }
  async function holding(pr: string, owner: string, numerator: number, denominator: number): Promise<string> {
    const outcome = await ownerships.create(
      {
        mreRealmId: REALM,
        propertyReferenceId: pr,
        ownerPartyId: owner,
        share: { numerator, denominator },
        validFrom: day('2026-08-01'),
        validUntil: null,
        acquisitionId: null,
        sourceReferences: [],
        notes: null,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.ownership.id;
  }
  const row = (ownerPartyId: string, numerator: number, denominator: number, acquisitionId?: string | null): NewOwner => ({
    ownerPartyId,
    share: { numerator, denominator },
    sourceReferences: [],
    notes: null,
    ...(acquisitionId === undefined ? {} : { acquisitionId }),
  });
  const change = (pr: string, close: string[], create: NewOwner[], acquisitionId: string | null): OwnershipChange => ({
    mreRealmId: REALM,
    propertyReferenceId: pr,
    effectiveDate: day(D),
    reason: 'Teilverkauf',
    close,
    create,
    acquisitionId,
  });
  const rowsOf = async (pr: string) =>
    (
      await pool.query(
        `SELECT owner_party_id, share_numerator || '/' || share_denominator AS share, valid_from::text, valid_until::text, acquisition_id
           FROM ownership WHERE property_reference_id = $1 ORDER BY valid_from, owner_party_id`,
        [pr],
      )
    ).rows;
  const createdAudits = async (pr: string) =>
    (
      await pool.query(
        `SELECT r.metadata->>'ownerPartyId' AS owner, r.metadata->'acquisitionId' AS "acquisitionId", o.acquisition_id
           FROM audit_record r JOIN ownership o ON o.id = r.entity_id::uuid
          WHERE r.action = 'CREATED' AND o.property_reference_id = $1 AND o.valid_from = $2 ORDER BY owner`,
        [pr, D],
      )
    ).rows;
  const acquisitionVersions = async (ids: readonly string[]) =>
    (await pool.query(`SELECT id, status, version FROM acquisition WHERE id = ANY($1) ORDER BY id`, [ids])).rows;
  const waitForLock = (text: string) =>
    waitUntil(
      async () =>
        Number(
          (
            await pool.query(
              `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND application_name = current_setting('application_name') AND query LIKE $1`,
              [`%${text}%`],
            )
          ).rows[0].count,
        ) >= 1,
    );

  /** Ben holds 3/4 and Anna 1/4; Anna buys 1/2 of Ben's (X), Ben keeps 1/4. */
  async function sellerKeepsAPart() {
    const pr = await propertyReference();
    const [anna, ben] = [await party('Anna'), await party('Ben')];
    const b = await holding(pr, ben, 3, 4);
    const a = await holding(pr, anna, 1, 4);
    const x = await acquisition(pr, [anna], { sellerPartyIds: [ben] });
    return { pr, anna, ben, a, b, x, c: change(pr, [b, a], [row(ben, 1, 4, null), row(anna, 3, 4)], x) };
  }

  it('the seller keeps a part in one change: Ben’s new row carries none, Anna’s carries X; never INCOMPLETE; X then confirms', async () => {
    const { pr, anna, ben, x, c } = await sellerKeepsAPart();
    const outcome = await ownerships.change(c, actor, { key: 'seller-x31', fingerprint: changeFingerprint(c) });
    expect(outcome).toMatchObject({
      kind: 'CHANGED',
      result: {
        created: [
          { ownerPartyId: ben, acquisitionId: null },
          { ownerPartyId: anna, acquisitionId: x },
        ],
        completeness: 'COMPLETE',
      },
    });
    const created = (await rowsOf(pr)).filter((r) => r.valid_from === D);
    expect(created).toHaveLength(2);
    expect(created).toEqual(
      expect.arrayContaining([
        { owner_party_id: ben, share: '1/4', valid_from: D, valid_until: null, acquisition_id: null },
        { owner_party_id: anna, share: '3/4', valid_from: D, valid_until: null, acquisition_id: x },
      ]),
    );
    // Each CREATED AuditRecord names its own row's value, not the top level.
    const audits = await createdAudits(pr);
    expect(audits).toHaveLength(2);
    expect(audits).toEqual(
      expect.arrayContaining([
        { owner: ben, acquisitionId: null, acquisition_id: null },
        { owner: anna, acquisitionId: x, acquisition_id: x },
      ]),
    );
    for (const date of ['2029-12-31', D]) expect((await ownerships.on(pr, REALM, day(date)))?.completeness).toBe('COMPLETE');
    // The replay answers the recorded change.
    expect(await ownerships.change(c, actor, { key: 'seller-x31', fingerprint: changeFingerprint(c) })).toMatchObject({ kind: 'CHANGED', replayed: true });
    // §28.1: only the buyer holds X's rows (3), Anna's share rises by 3/4 − 1/4 = 1/2 = acquiredShare (5a/5b).
    expect(await acquisitions.confirm(x, REALM, AT, actor)).toMatchObject({ kind: 'CONFIRMED', changed: true });
  });

  it('two Acquisitions in one change, both DRAFT: each row carries its own, both are written once', async () => {
    const pr = await propertyReference();
    const [anna, carl, dora] = [await party('Anna'), await party('Carl'), await party('Dora')];
    const a = await holding(pr, anna, 1, 1);
    const [low, high] = await twoAcquisitions(pr, [carl, dora]);
    const outcome = await ownerships.change(change(pr, [a], [row(anna, 1, 2, null), row(carl, 1, 4, high), row(dora, 1, 4, low)], null), actor);
    expect(outcome).toMatchObject({
      kind: 'CHANGED',
      result: { created: [{ acquisitionId: null }, { ownerPartyId: carl, acquisitionId: high }, { ownerPartyId: dora, acquisitionId: low }] },
    });
    // The no-op write leaves the version as it is.
    expect(await acquisitionVersions([low, high])).toEqual([
      { id: low, status: 'DRAFT', version: 1 },
      { id: high, status: 'DRAFT', version: 1 },
    ]);
  });

  it('the refusals per named Acquisition: foreign, CONFIRMED, CANCELLED; the first in id order answers; nothing is written', async () => {
    const pr = await propertyReference();
    const otherPr = await propertyReference();
    const [anna, carl, dora] = [await party('Anna'), await party('Carl'), await party('Dora')];
    const a = await holding(pr, anna, 1, 1);
    const foreign = await acquisition(otherPr, [carl]);
    const cancelled = await acquisition(pr, [carl]);
    await acquisitions.cancel(cancelled, REALM, 'x', AT, actor);
    const draft = await acquisition(pr, [dora]);
    const refused = (c: OwnershipChange) => ownerships.change(c, actor, { key: `refused-x31-${++counter}`, fingerprint: changeFingerprint(c) });
    const sale = (carlsAcquisition: string | null, dorasAcquisition: string | null, top: string | null = null) =>
      change(pr, [a], [row(anna, 1, 2, null), row(carl, 1, 4, carlsAcquisition), row(dora, 1, 4, dorasAcquisition)], top);

    expect(await refused(sale(foreign, draft))).toEqual({ kind: 'ACQUISITION_NOT_FOUND', acquisitionId: foreign });
    expect(await refused(sale(cancelled, draft))).toEqual({ kind: 'ACQUISITION_NOT_DRAFT', acquisitionId: cancelled, status: 'CANCELLED' });
    // A refused Acquisition named only after a DRAFT one in id order is still checked (each is, not only the first).
    const [low, high] = await twoAcquisitions(pr, [carl, dora]);
    await pool.query(`UPDATE acquisition SET status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'x', version = version + 1 WHERE id = $1`, [
      high,
    ]);
    expect(await refused(sale(low, high))).toEqual({ kind: 'ACQUISITION_NOT_DRAFT', acquisitionId: high, status: 'CANCELLED' });
    expect(await refused(sale(high, low))).toEqual({ kind: 'ACQUISITION_NOT_DRAFT', acquisitionId: high, status: 'CANCELLED' });
    // Two refused: the lower id answers, whatever the request order.
    await pool.query(`UPDATE acquisition SET status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'x', version = version + 1 WHERE id = $1`, [
      low,
    ]);
    expect(await refused(sale(high, low))).toEqual({ kind: 'ACQUISITION_NOT_DRAFT', acquisitionId: low, status: 'CANCELLED' });
    // A top level that every item overrides is still checked (decision 7).
    expect(await refused(sale(null, draft, foreign))).toEqual({ kind: 'ACQUISITION_NOT_FOUND', acquisitionId: foreign });

    // A CONFIRMED one: Dora buys the whole of a fresh PropertyReference from 2031, confirmed past the repository.
    const pr2 = await propertyReference();
    const e = await holding(pr2, anna, 1, 1);
    const confirmed = await acquisition(pr2, [dora], { acquiredShare: { numerator: 1, denominator: 1 }, economicTransferDate: day('2031-01-01') });
    await pool.query(`UPDATE ownership SET valid_until = '2030-12-31', version = version + 1 WHERE id = $1`, [e]);
    await pool.query(
      `INSERT INTO ownership (mre_realm_id, property_reference_id, owner_party_id, share_numerator, share_denominator, valid_from, status, acquisition_id, created_by)
       VALUES ($1, $2, $3, 1, 1, '2031-01-01', 'VALID', $4, 'x')`,
      [REALM, pr2, dora, confirmed],
    );
    await pool.query(`UPDATE acquisition SET status = 'CONFIRMED', confirmed_at = now(), version = version + 1 WHERE id = $1`, [confirmed]);
    expect(await refused(change(pr2, [e], [row(anna, 1, 2), row(carl, 1, 2, confirmed)], null))).toEqual({
      kind: 'ACQUISITION_NOT_DRAFT',
      acquisitionId: confirmed,
      status: 'CONFIRMED',
    });

    expect((await rowsOf(pr)).map((r) => r.owner_party_id)).toEqual([anna]);
    expect((await pool.query(`SELECT count(*)::int AS n FROM audit_record WHERE entity_id = $1`, [pr])).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT count(*)::int AS n FROM idempotency_key WHERE scope = 'ownership.change' AND key LIKE 'refused-x31-%'`)).rows[0].n).toBe(
      0,
    );
  });

  describe('locks', () => {
    /** Anna holds the whole; Carl and Dora each buy a quarter (`low`, `high` in id order); Anna keeps a half. */
    async function twoPurchases() {
      const pr = await propertyReference();
      const [anna, carl, dora] = [await party('Anna'), await party('Carl'), await party('Dora')];
      const a = await holding(pr, anna, 1, 1);
      const [low, high] = await twoAcquisitions(pr, [carl, dora]);
      const buyerOf = new Map<string, string>();
      for (const id of [low, high]) {
        const { rows } = await pool.query(`SELECT party_id FROM acquisition_party WHERE acquisition_id = $1 AND role = 'BUYER'`, [id]);
        buyerOf.set(id, rows[0].party_id as string);
      }
      // Items in the reverse of id order, so a check in request order would take `high` first.
      const c = change(pr, [a], [row(anna, 1, 2, null), row(buyerOf.get(high) as string, 1, 4, high), row(buyerOf.get(low) as string, 1, 4, low)], null);
      return { pr, low, high, c };
    }

    it('READ COMMITTED: a status step of one named Acquisition in flight (here a cancel) is waited for; the change then answers 422 for it', async () => {
      const { low, high, c } = await twoPurchases();
      const holder = await pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          `UPDATE acquisition SET status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'x', version = version + 1 WHERE id = $1`,
          [high],
        );
        const changing = ownerships.change(c, actor);
        await waitForLock('');
        await holder.query('COMMIT');
        expect(await changing).toEqual({ kind: 'ACQUISITION_NOT_DRAFT', acquisitionId: high, status: 'CANCELLED' });
        expect(await acquisitionVersions([low])).toEqual([{ id: low, status: 'DRAFT', version: 1 }]);
      } finally {
        holder.release();
      }
    });

    it('READ COMMITTED: a confirm through the repository after the change sees the new rows of its Acquisition', async () => {
      const { high, c } = await twoPurchases();
      const changing = ownerships.change(c, actor);
      const confirming = acquisitions.confirm(high, REALM, AT, actor);
      const [changed, confirmed] = await Promise.all([changing, confirming]);
      // Serialised on the PropertyReference: either the confirm ran first (no row of its own yet: blocked) or after (confirmed).
      expect(changed.kind).toBe('CHANGED');
      expect(['CONFIRMED', 'CONFIRMATION_BLOCKED']).toContain(confirmed.kind);
      expect((await acquisitions.confirm(high, REALM, AT, actor)).kind).toBe('CONFIRMED');
    });

    it('REPEATABLE READ past the repository: a stale confirm of a named Acquisition fails to serialise once the change commits', async () => {
      const { high, c } = await twoPurchases();
      const stale = await pool.connect();
      try {
        await stale.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await stale.query('SELECT 1 FROM acquisition WHERE id = $1', [high]);
        expect(await ownerships.change(c, actor)).toMatchObject({ kind: 'CHANGED' });
        await expect(
          stale.query(`UPDATE acquisition SET status = 'CONFIRMED', confirmed_at = now(), version = version + 1 WHERE id = $1`, [high]),
        ).rejects.toMatchObject({
          code: '40001',
        });
        await stale.query('ROLLBACK');
      } finally {
        stale.release();
      }
    });

    it('no deadlock with a writer of both Acquisitions in id order: the change waits for the lower one, then commits', async () => {
      const { low, high, c } = await twoPurchases();
      const writer = await pool.connect();
      try {
        await writer.query('BEGIN');
        await writer.query(`UPDATE acquisition SET version = version WHERE id = $1`, [low]);
        const changing = ownerships.change(c, actor);
        await waitForLock('');
        // In request order the change would now hold `high` and this write would close a cycle (40P01).
        await writer.query(`UPDATE acquisition SET version = version WHERE id = $1`, [high]);
        await writer.query('COMMIT');
        expect(await changing).toMatchObject({ kind: 'CHANGED' });
      } finally {
        writer.release();
      }
    });
  });
});
