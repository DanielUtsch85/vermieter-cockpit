import pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import { migrations } from './migrations/index.js';
import { PostgresRentReturnHints } from './rent-return-hint-store.js';
import { actor, databaseUrl, eur, OTHER_REALM, REALM, split, TENANT, useRentReconciliationDatabase } from './rent-reconciliation.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';
import { withMigrationLock } from './tax-weg.test-support.js';

/**
 * §37.15 (VC-X-137, migration 0089; Entscheidung des Projektinhabers, 2026-12-27) against PostgreSQL: the hint computed
 * on read (counted return with a rent split, the same IBAN and total, within 60 days, only `CONFIRMED`), its end by a
 * release, a correction of the return or the acknowledgement, the acknowledgement stored with its AuditRecord and
 * append-only, Realm isolation, and `down` refused while an acknowledgement exists. Synthetic data only.
 */
const IBAN = 'DE00000000000000000002';
const OTHER_IBAN = 'DE00000000000000000003';

describe.skipIf(databaseUrl === undefined)('a returned rent against PostgreSQL (§37.15, VC-X-137)', () => {
  const { ctx, transaction, match, created } = useRentReconciliationDatabase('rent_return_hint_store_test');
  let pool: pg.Pool;
  let hints: PostgresRentReturnHints;
  beforeAll(() => {
    pool = ctx.pool;
    hints = new PostgresRentReturnHints(createDatabase(pool));
  });

  /** A confirmed inflow of `amount` with `iban`, matched to `term`; returns the reconciliation id. */
  async function paid(bookingDate: string, term: string, options: { amount?: string; iban?: string; rent?: string } = {}) {
    const amount = options.amount ?? '800.00';
    const rent = options.rent ?? amount;
    const set = rent === amount ? [split(amount)] : [split(rent), split(eur(amount).subtract(eur(rent)).amount, 'OTHER_INCOME')];
    const t = await transaction(set, { bookingDate, iban: options.iban ?? IBAN });
    return { transactionId: t, reconciliationId: (await created(match(t, rent, term))).id };
  }
  const returned = (bookingDate: string, options: { amount?: string; iban?: string; category?: string; realm?: string } = {}) =>
    transaction([split(options.amount ?? '800.00', options.category ?? 'RENT_BASE')], {
      direction: 'OUTFLOW',
      bookingDate,
      realm: options.realm ?? REALM,
      ...(options.iban === 'none' ? {} : { iban: options.iban ?? IBAN }),
    });
  const hintOf = async (reconciliationId: string, realm = REALM) => (await hints.hintsFor(realm, [reconciliationId])).get(reconciliationId) ?? null;
  const audits = async (reconciliationId: string) =>
    Number((await pool.query(`SELECT count(*) FROM audit_record WHERE entity_id = $1 AND action = 'RETURN_ACKNOWLEDGED'`, [reconciliationId])).rows[0].count);

  it('the return of the newest of three monthly rents: only May carries the hint, with the return and its date', async () => {
    const iban = 'DE00000000000000000101';
    const march = await paid('2027-03-01', '2027030100', { iban });
    const april = await paid('2027-04-01', '2027040100', { iban });
    const may = await paid('2027-05-01', '2027050100', { iban });
    const out = await returned('2027-05-05', { iban });
    expect(await hintOf(may.reconciliationId)).toEqual({ reconciliationId: may.reconciliationId, returnTransactionId: out, returnBookingDate: '2027-05-05' });
    expect(await hintOf(april.reconciliationId)).toBeNull();
    expect(await hintOf(march.reconciliationId)).toBeNull();
    // Another Realm's id gives nothing: the same ids asked for in Realm B.
    expect(await hintOf(may.reconciliationId, OTHER_REALM)).toBeNull();
  });

  it('no IBAN on the return or on the inflow, another IBAN, a cent apart, 61 days, an outflow outside rent: no hint', async () => {
    const a = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000102' });
    await returned('2027-05-05', { iban: 'none' });
    await returned('2027-05-05', { iban: OTHER_IBAN });
    await returned('2027-05-05', { iban: 'DE00000000000000000102', amount: '799.99' });
    await returned('2027-05-05', { iban: 'DE00000000000000000102', category: 'OTHER_EXPENSE' });
    await returned('2027-07-01', { iban: 'DE00000000000000000102' });
    expect(await hintOf(a.reconciliationId)).toBeNull();
    const noIban = await transaction([split('800.00')], { bookingDate: '2027-05-01' });
    const b = (await created(match(noIban, '800.00', '2027050100'))).id;
    await returned('2027-05-05');
    expect(await hintOf(b)).toBeNull();
  });

  it('the mixed inflow of 1,000.00 € (800.00 € rent): returned in full it carries the hint, returned with 800.00 € not', async () => {
    const full = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000103', amount: '1000.00', rent: '800.00' });
    await returned('2027-05-05', { iban: 'DE00000000000000000103', amount: '800.00' });
    expect(await hintOf(full.reconciliationId)).toBeNull();
    const out = await returned('2027-05-06', { iban: 'DE00000000000000000103', amount: '1000.00' });
    expect((await hintOf(full.reconciliationId))?.returnTransactionId).toBe(out);
  });

  it('a return split into rent and another category counts with its total; only one rent split is needed', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000106', amount: '1000.00', rent: '800.00' });
    const out = await transaction([split('800.00', 'RENT_BASE'), split('200.00', 'OTHER_EXPENSE')], {
      direction: 'OUTFLOW',
      bookingDate: '2027-05-07',
      iban: 'DE00000000000000000106',
    });
    expect((await hintOf(may.reconciliationId))?.returnTransactionId).toBe(out);
  });

  it('a released match makes no candidate: the older confirmed inflow keeps the hint', async () => {
    const iban = 'DE00000000000000000117';
    const april = await paid('2027-04-01', '2027040100', { iban });
    const may = await paid('2027-05-01', '2027050100', { iban });
    expect((await ctx.repository.release(may.reconciliationId, REALM, 'Falscher Monat', new Date(), actor)).kind).toBe('RELEASED');
    const out = await returned('2027-05-05', { iban });
    expect(await hintOf(april.reconciliationId)).toEqual({
      reconciliationId: april.reconciliationId,
      returnTransactionId: out,
      returnBookingDate: '2027-05-05',
    });
  });

  it('one transfer matched to two months: both carry the hint; released, the hint ends', async () => {
    const t = await transaction([split('800.00')], { bookingDate: '2027-05-01', iban: 'DE00000000000000000104' });
    const april = (await created(match(t, '400.00', '2027040100'))).id;
    const may = (await created(match(t, '400.00', '2027050100'))).id;
    const out = await returned('2027-05-05', { iban: 'DE00000000000000000104' });
    expect([...(await hints.hintsFor(REALM, [april, may])).keys()].sort()).toEqual([april, may].sort());
    const released = await ctx.repository.release(april, REALM, 'Rücklastschrift', new Date(), actor);
    expect(released.kind).toBe('RELEASED');
    expect(await hintOf(april)).toBeNull();
    expect((await hintOf(may))?.returnTransactionId).toBe(out);
  });

  it('the return reversed later is no longer counted: the hint ends', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000105' });
    const out = await returned('2027-05-05', { iban: 'DE00000000000000000105' });
    expect((await hintOf(may.reconciliationId))?.returnTransactionId).toBe(out);
    await ctx.corrections.correct(out, REALM, { reason: 'Fehlbuchung', replacement: null }, actor);
    expect(await hintOf(may.reconciliationId)).toBeNull();
  });

  it('a return in Realm B with the same IBAN and amount gives no hint in Realm A', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000106' });
    await returned('2027-05-05', { iban: 'DE00000000000000000106', realm: OTHER_REALM });
    expect(await hintOf(may.reconciliationId)).toBeNull();
  });

  it('acknowledged: stored with its AuditRecord, the hint ends, the reconciliation is unchanged; again: nothing written', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000107' });
    const out = await returned('2027-05-05', { iban: 'DE00000000000000000107' });
    const before = await ctx.repository.findById(may.reconciliationId, REALM);
    expect(await hints.acknowledge(REALM, may.reconciliationId, out, actor)).toEqual({ kind: 'ACKNOWLEDGED', changed: true });
    expect(await hintOf(may.reconciliationId)).toBeNull();
    expect(await audits(may.reconciliationId)).toBe(1);
    const row = (await pool.query(`SELECT mre_realm_id, acknowledged_by FROM rent_return_acknowledgement WHERE reconciliation_id = $1`, [may.reconciliationId]))
      .rows;
    expect(row).toEqual([{ mre_realm_id: REALM, acknowledged_by: actor.actorId }]);
    expect(await ctx.repository.findById(may.reconciliationId, REALM)).toEqual(before);
    expect(await hints.acknowledge(REALM, may.reconciliationId, out, actor)).toEqual({ kind: 'ACKNOWLEDGED', changed: false });
    expect(await audits(may.reconciliationId)).toBe(1);
    // A later return of the same transfer gives a new hint.
    const second = await returned('2027-05-20', { iban: 'DE00000000000000000107' });
    expect((await hintOf(may.reconciliationId))?.returnTransactionId).toBe(second);
  });

  it('only the hint it carries now: another return, no hint, an unknown or foreign reconciliation', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000108' });
    const other = await returned('2027-05-05', { iban: OTHER_IBAN });
    expect(await hints.acknowledge(REALM, may.reconciliationId, other, actor)).toEqual({ kind: 'NO_RETURN_HINT', current: null });
    const out = await returned('2027-05-06', { iban: 'DE00000000000000000108' });
    expect(await hints.acknowledge(REALM, may.reconciliationId, other, actor)).toMatchObject({ kind: 'NO_RETURN_HINT', current: { returnTransactionId: out } });
    expect(await hints.acknowledge(OTHER_REALM, may.reconciliationId, out, actor)).toEqual({ kind: 'NOT_FOUND' });
    expect(await hints.acknowledge(REALM, 'not-a-uuid', out, actor)).toEqual({ kind: 'NOT_FOUND' });
    expect(await audits(may.reconciliationId)).toBe(0);
  });

  it('append-only: an acknowledgement is never changed or removed; the composite keys keep it in its Realm', async () => {
    const may = await paid('2027-05-01', '2027050100', { iban: 'DE00000000000000000109' });
    const out = await returned('2027-05-05', { iban: 'DE00000000000000000109' });
    await hints.acknowledge(REALM, may.reconciliationId, out, actor);
    await expect(
      pool.query(`UPDATE rent_return_acknowledgement SET acknowledged_by = 'y' WHERE reconciliation_id = $1`, [may.reconciliationId]),
    ).rejects.toThrow(/never changed or removed/);
    await expect(pool.query(`DELETE FROM rent_return_acknowledgement WHERE reconciliation_id = $1`, [may.reconciliationId])).rejects.toThrow(
      /never changed or removed/,
    );
    // A row naming the reconciliation from another Realm is refused by the composite key; the counter-check passes.
    const foreignReturn = await returned('2027-05-05', { realm: OTHER_REALM });
    await expect(
      pool.query(`INSERT INTO rent_return_acknowledgement (mre_realm_id, reconciliation_id, return_transaction_id, acknowledged_by) VALUES ($1, $2, $3, 'x')`, [
        OTHER_REALM,
        may.reconciliationId,
        foreignReturn,
      ]),
    ).rejects.toThrow(/rent_return_acknowledgement_reconciliation_fk/);
    const later = await returned('2027-05-07', { iban: 'DE00000000000000000109' });
    expect(
      (
        await pool.query(
          `INSERT INTO rent_return_acknowledgement (mre_realm_id, reconciliation_id, return_transaction_id, acknowledged_by) VALUES ($1, $2, $3, 'x')`,
          [REALM, may.reconciliationId, later],
        )
      ).rowCount,
    ).toBe(1);
    expect(TENANT).toBeDefined();
  });

  // A fresh schema runs every migration under the migration lock, which the files running in parallel hold too: under the
  // load of the full suite that takes longer than 30 s (review on #645, K1). The same limit and pool as 0088's test.
  it('down of 0089 refused while an acknowledgement exists; on a fresh schema down then up', { timeout: 120_000 }, async () => {
    const m0089 = migrations['0089_rent_return_acknowledgement'] as { up: (db: never) => Promise<void>; down: (db: never) => Promise<void> };
    await expect(withMigrationLock(() => m0089.down(createDatabase(pool) as never))).rejects.toThrow(/down of 0089 refused/);
    const schema = testSchemaName('rent_return_ack_down_test');
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    const fresh = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 2 });
    try {
      await migrateToLatest(fresh, { migrationTableSchema: schema });
      await withMigrationLock(() => m0089.down(createDatabase(fresh) as never));
      expect((await fresh.query(`SELECT to_regclass('rent_return_acknowledgement') AS t`)).rows[0].t).toBeNull();
      await withMigrationLock(() => m0089.up(createDatabase(fresh) as never));
      expect((await fresh.query(`SELECT to_regclass('rent_return_acknowledgement') AS t`)).rows[0].t).toBe('rent_return_acknowledgement');
    } finally {
      await fresh.end();
      // Under the migration lock: Kysely's Migrator in a parallel file introspects every schema and fails when one is
      // dropped meanwhile (migrate.ts, MIGRATION_ADVISORY_LOCK).
      await withMigrationLock(async () => {
        const drop = new pg.Client({ connectionString: databaseUrl });
        await drop.connect();
        await drop.query(`DROP SCHEMA "${schema}" CASCADE`);
        await drop.end();
      });
    }
  });
});
