import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './api/index.js';
import { testCommands } from './composition.test-support.js';
import { createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre } from './integrations/mre/fake-mre.test-support.js';
import { mrePrincipalVerifier } from './wiring.js';

/**
 * VC-X-141 (api-design.md §96A rule 5, "Tests the implementation needs" (1); Entscheidung des Projektinhabers,
 * 2026-12-27, question 5): every pair of commands with the same signature in the group `rentReconciliations`, each
 * through the API on the wiring of `createCommands`, each command ending in its own state and its own audit event.
 * The pairs, found by reading the command types (TypeScript accepts either command of a pair in the other's place):
 * - `release` / `reject`;
 * - `confirm` / `writeBack`, `confirm` / `removeFromMre`, `writeBack` / `removeFromMre`.
 * `rentNotices` (`sending`, `send`) has no such pair. Synthetic values only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee00000000000141';
const TENANT_1 = '6512f0c2a1b2c3d4e5f60e41';
const TENANT_2 = '6512f0c2a1b2c3d4e5f60e42';
const MAY = '2027050100';
const JUNE = '2027060100';

describe.skipIf(databaseUrl === undefined)('the rent commands of one signature are told apart (§96A rule 5)', () => {
  const schema = testSchemaName('rent_commands_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    mre = await startFakeMre([
      {
        _id: REALM,
        name: 'R',
        members: [{ name: 'Anna', email: 'anna@example.com', role: 'administrator', registered: true }],
        applications: [],
        rents: { [TENANT_1]: [Number(MAY), Number(JUNE)], [TENANT_2]: [Number(MAY)] },
        rentTerms: { [`${TENANT_2}/${MAY}`]: { totalWithoutBalanceAmount: 650 } },
      },
    ]);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...testCommands({ db: createDatabase(pool), mre: client }),
    }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 30_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mre.close();
    await pool.end();
  });

  const token = signJwt({ account: { email: 'anna@example.com' } }, undefined, 300);
  const call = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
    fetch(`${base}/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, organizationid: REALM, 'content-type': 'application/json', ...extra },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  type Reconciliation = { reconciliationId: string; transactionId: string; status: string; mreWriteBackState: string };
  const ok = async (res: Response) => {
    expect(res.status).toBe(200);
    return (await res.json()) as Reconciliation;
  };
  /** The audit actions of one reconciliation, oldest first. */
  const actions = async (id: string) =>
    (await pool.query(`SELECT action FROM audit_record WHERE entity_id = $1 ORDER BY occurred_at, id`, [id])).rows.map((r: { action: string }) => r.action);

  /** A confirmed INFLOW split as rent. */
  async function rent(amount: string, bookingDate: string): Promise<string> {
    const account = (await (await call('POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' })).json()) as {
      financialAccountId: string;
    };
    const tx = (await (
      await call('POST', '/transactions', { financialAccountId: account.financialAccountId, amount: eur(amount), direction: 'INFLOW', bookingDate })
    ).json()) as { transactionId: string };
    expect(
      (await call('PUT', `/transactions/${tx.transactionId}/splits`, { splits: [{ amount: eur(amount), financialCategoryCode: 'RENT_BASE' }] })).status,
    ).toBe(200);
    expect((await call('POST', `/transactions/${tx.transactionId}/confirm`)).status).toBe(200);
    return tx.transactionId;
  }

  it('release ends in RELEASED and reject in REJECTED, each with its own audit event; confirm, write-back and removal each in their own state', async () => {
    const forConfirm = await rent('800.00', '2027-05-03');
    const forReject = await rent('650.00', '2027-05-05');
    const forRelease = await rent('800.00', '2027-06-02');
    const suggested = (await (await call('POST', '/rent-reconciliations/suggest', { from: '2027-05', to: '2027-05' })).json()) as { items: Reconciliation[] };
    const of = (t: string) => suggested.items.find((i) => i.transactionId === t)?.reconciliationId ?? '';
    expect(suggested.items.map((i) => i.status)).toEqual(['SUGGESTED', 'SUGGESTED']);

    // reject: a suggestion is rejected, never released.
    const rejected = await ok(await call('POST', `/rent-reconciliations/${of(forReject)}/reject`, { reason: 'anderer Mieter' }));
    expect(rejected).toMatchObject({ status: 'REJECTED' });
    expect(await actions(of(forReject))).toEqual(['SUGGESTED', 'REJECTED']);

    // confirm: a suggestion is confirmed; nothing is written to MRE.
    const patches = mre.patches.length;
    const confirmed = await ok(await call('POST', `/rent-reconciliations/${of(forConfirm)}/confirm`, undefined, { 'if-match': '"1"' }));
    expect(confirmed).toMatchObject({ status: 'CONFIRMED', mreWriteBackState: 'NOT_WRITTEN' });
    expect(mre.patches.length).toBe(patches);
    expect(await actions(of(forConfirm))).toEqual(['SUGGESTED', 'CONFIRMED']);

    // writeBack: the confirmed match is written to MRE once; the status stays CONFIRMED.
    const written = await ok(await call('POST', `/rent-reconciliations/${of(forConfirm)}/write-back-to-mre`));
    expect(written).toMatchObject({ status: 'CONFIRMED', mreWriteBackState: 'WRITTEN' });
    expect(mre.patches.length).toBe(patches + 1);
    expect((await actions(of(forConfirm))).at(-1)).toBe('WRITE_BACK_WRITTEN');

    // release: a manual (confirmed) match is released, never rejected.
    const manual = (await (
      await call('POST', '/rent-reconciliations', { transactionId: forRelease, mreTenantId: TENANT_1, mreRentTerm: JUNE, matchedAmount: eur('800.00') })
    ).json()) as Reconciliation;
    expect(manual).toMatchObject({ status: 'CONFIRMED' });
    const released = await ok(await call('POST', `/rent-reconciliations/${manual.reconciliationId}/release`, { reason: 'falscher Monat' }));
    expect(released).toMatchObject({ status: 'RELEASED', mreWriteBackState: 'NOT_WRITTEN' });
    expect(await actions(manual.reconciliationId)).toEqual(['CONFIRMED', 'RELEASED']);

    // removeFromMre: the written match, released, is removed from MRE after the lease and the margin.
    expect(await ok(await call('POST', `/rent-reconciliations/${of(forConfirm)}/release`, { reason: 'falscher Monat' }))).toMatchObject({
      status: 'RELEASED',
      mreWriteBackState: 'REMOVAL_REQUIRED',
    });
    await pause(500);
    const removed = await ok(await call('POST', `/rent-reconciliations/${of(forConfirm)}/remove-from-mre`));
    expect(removed).toMatchObject({ status: 'RELEASED', mreWriteBackState: 'REMOVED' });
    expect(mre.patches.length).toBe(patches + 2);
    expect((await actions(of(forConfirm))).at(-1)).toBe('REMOVED');
  });
});
