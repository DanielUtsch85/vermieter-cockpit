import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './api/index.js';
import { commandsWith } from './api/app.test-support.js';
import { confirmTransaction, createFinancialAccount, createManualTransaction, createReconciliation, setTransactionSplits } from './application/index.js';
import {
  PostgresFinancialAccountRepository,
  PostgresRentReconciliationRepository,
  PostgresTransactionRepository,
  PostgresTransactionSplitRepository,
  createDatabase,
  migrateToLatest,
} from './infrastructure/postgres/index.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './integrations/mre/fake-mre.test-support.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';
import { rentTenantTermCommands } from './rent-tenant-terms.test-support.js';
import { mrePrincipalVerifier, mreRentTermLookup } from './wiring.js';

/**
 * §37.8 end to end (#440, VC-X-86), wired as in main.ts, against a fake MRE and PostgreSQL: every term of a month from
 * one MRE month read beside DE's matches, a term without any match, a term paid in two transfers, an overpayment, the
 * order of decision 5, `UNAVAILABLE` with DE's side, Realm isolation, and no name in an answer. Synthetic data only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM_A = '64b0c0ffee00000000000040';
const REALM_B = '64b0c0ffee00000000000041';
const PAID = '6512f0c2a1b2c3d4e5f62a01';
const OPEN = '6512f0c2a1b2c3d4e5f62a02';
const OVER = '6512f0c2a1b2c3d4e5f62a03';
const TENANT_B = '6512f0c2a1b2c3d4e5f62b01';
const NAME = 'Mieter Synthetisch';
const member = [{ name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true }];
const realmA: FakeRealm = {
  _id: REALM_A,
  name: 'A',
  members: member,
  applications: [],
  tenants: [
    { _id: PAID, name: NAME, contacts: [{ email: 'mieter@example.com' }] },
    { _id: OPEN, name: 'Ohne Zuordnung' },
    { _id: OVER, name: 'Zu viel' },
  ],
  rents: { [PAID]: [2027010100, 2027020100], [OPEN]: [2027020100], [OVER]: [2027020100] },
  // OPEN's term is paid in MRE through a carried credit while DE matched nothing (§37.9 edge case 2).
  rentTerms: {
    [`${OPEN}/2027020100`]: { totalWithoutBalanceAmount: 650, balance: -650 },
    // A reminder MRE recorded as sent to PAID (§37.12 rule 2): DE keeps the template and the time, never `sentTo`.
    [`${PAID}/2027020100`]: {
      emailStatus: {
        status: { rentcall_reminder: true },
        last: { rentcall_reminder: { sentTo: 'mieter@example.com', sentDate: '2027-02-10T08:00:00.000Z' } },
        count: { rentcall_reminder: 1 },
        rentcall_reminder: [{ sentTo: 'mieter@example.com', sentDate: '2027-02-10T08:00:00.000Z' }],
      },
    },
  },
};
const REMINDED = { notices: [{ document: 'rentcall_reminder', sentAt: '2027-02-10T08:00:00.000Z' }] };
const realmB: FakeRealm = { _id: REALM_B, name: 'B', members: member, applications: [], tenants: [{ _id: TENANT_B }], rents: { [TENANT_B]: [2027020100] } };

describe.skipIf(databaseUrl === undefined)('the month overview end to end (§37.8)', () => {
  const schema = testSchemaName('rent_month_terms_e2e');
  let pool: pg.Pool;
  let mre: FakeMre;
  let server: Server;
  let downServer: Server;
  let base: string;
  let downBase: string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    mre = await startFakeMre([realmA, realmB]);
    const db = createDatabase(pool);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    const transactions = new PostgresTransactionRepository(db);
    const commands = (readClient: HttpMreClient) => ({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...commandsWith({
        rentReconciliations: {
          create: createReconciliation({ repository: new PostgresRentReconciliationRepository(db), lookupMreRentTerm: mreRentTermLookup(client) }),
          ...rentTenantTermCommands(db, readClient),
        },
        financialAccounts: { create: createFinancialAccount({ repository: new PostgresFinancialAccountRepository(db) }) },
        transactions: {
          createManual: createManualTransaction({ repository: transactions }),
          confirm: confirmTransaction({ repository: transactions }),
          setSplits: setTransactionSplits({ repository: new PostgresTransactionSplitRepository(db) }),
        },
      }),
    });
    server = createApp(commands(client)).listen(0, '127.0.0.1');
    // The same app, but the month read asks an MRE that is down (nothing listens on port 1).
    downServer = createApp(commands(new HttpMreClient({ apiBaseUrl: 'http://127.0.0.1:1/api/v2', timeoutMs: 500 }))).listen(0, '127.0.0.1');
    await Promise.all([server, downServer].map((s) => new Promise<void>((resolve) => s.once('listening', () => resolve()))));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    downBase = `http://127.0.0.1:${(downServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await Promise.all([server, downServer].map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
    await mre.close();
    await pool.end();
  });

  const token = signJwt({ account: { email: 'anna@example.com' } }, undefined, 300);
  const call = (realm: string, method: string, path: string, body?: unknown, at = base) =>
    fetch(`${at}/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, organizationid: realm, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const audits = async () => Number((await pool.query(`SELECT count(*) FROM audit_record`)).rows[0].count);

  /** A confirmed rent inflow of `amount`, matched in DE to the Tenant's term with `matchedAmount`. */
  async function matched(realm: string, tenant: string, term: string, matchedAmount: string, amount = matchedAmount) {
    const account = (await (await call(realm, 'POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' })).json()) as {
      financialAccountId: string;
    };
    const tx = (await (
      await call(realm, 'POST', '/transactions', {
        financialAccountId: account.financialAccountId,
        amount: eur(amount),
        direction: 'INFLOW',
        bookingDate: '2027-02-03',
      })
    ).json()) as { transactionId: string };
    expect(
      (await call(realm, 'PUT', `/transactions/${tx.transactionId}/splits`, { splits: [{ amount: eur(amount), financialCategoryCode: 'RENT_BASE' }] })).status,
    ).toBe(200);
    expect((await call(realm, 'POST', `/transactions/${tx.transactionId}/confirm`)).status).toBe(200);
    const created = await call(realm, 'POST', '/rent-reconciliations', {
      transactionId: tx.transactionId,
      mreTenantId: tenant,
      mreRentTerm: term,
      matchedAmount: eur(matchedAmount),
    });
    expect(created.status).toBe(201);
  }

  /** MRE's own state of a term with nothing carried in and nothing paid in MRE (§37.9). */
  const notPaid = (amount: string) => ({ state: 'NOT_PAID', totalAmount: eur(amount), balance: eur('0.00'), payment: eur('0.00') });
  const term = (mreTenantId: string, mreRentTerm: string, over: Record<string, unknown>) => ({
    mreTenantId,
    mreRentTerm,
    inMre: true,
    amountDue: eur('800.00'),
    matchedTotal: eur('0.00'),
    reconciliationCount: 0,
    coverage: 'UNMATCHED',
    openAmount: eur('800.00'),
    mre: notPaid('800.00'),
    notices: [],
    returnHints: [],
    ...over,
  });
  const openByCredit = {
    amountDue: eur('650.00'),
    openAmount: eur('650.00'),
    mre: { state: 'PAID', totalAmount: eur('0.00'), balance: eur('-650.00'), payment: eur('0.00') },
  };
  const totals = (amountDue: string, matchedTotal: string, openAmount: string, overpaidAmount: string) => ({
    amountDue: eur(amountDue),
    matchedTotal: eur(matchedTotal),
    openAmount: eur(openAmount),
    overpaidAmount: eur(overpaidAmount),
  });

  it('a month without any match: every MRE term open, no write; one MRE month read and no Tenant list', async () => {
    const [requests, writes] = [mre.requests.length, await audits()];
    const res = await call(REALM_A, 'GET', '/rent-reconciliations/months/2027-02');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      month: '2027-02',
      mreStatus: 'AVAILABLE',
      items: [term(PAID, '2027020100', REMINDED), term(OPEN, '2027020100', openByCredit), term(OVER, '2027020100', {})],
      totals: totals('2250.00', '0.00', '2250.00', '0.00'),
    });
    expect(await audits()).toBe(writes);
    const asked = mre.requests.slice(requests).filter((r) => r.path !== '/api/v2/realms');
    expect(asked).toEqual([{ path: '/api/v2/rents/2027/02', authorization: `Bearer ${token}`, organizationid: REALM_A }]);
  });

  it('two transfers MATCHED, a term without match UNMATCHED, an overpayment OVERPAID; open terms first; no name in the answer', async () => {
    await matched(REALM_A, PAID, '2027020100', '500.00');
    await matched(REALM_A, PAID, '2027020100', '300.00');
    await matched(REALM_A, OVER, '2027020100', '900.00');
    const res = await call(REALM_A, 'GET', '/rent-reconciliations/months/2027-02');
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      month: '2027-02',
      mreStatus: 'AVAILABLE',
      items: [
        // Paid laut MRE, open laut Bankabgleich: MRE's state never feeds the coverage.
        term(OPEN, '2027020100', openByCredit),
        term(OVER, '2027020100', { matchedTotal: eur('900.00'), reconciliationCount: 1, coverage: 'OVERPAID', openAmount: eur('-100.00') }),
        term(PAID, '2027020100', { matchedTotal: eur('800.00'), reconciliationCount: 2, coverage: 'MATCHED', openAmount: eur('0.00'), ...REMINDED }),
      ],
      // The overpayment of 100.00 is shown on its own and never offsets OPEN's 650.00.
      totals: totals('2250.00', '1700.00', '650.00', '100.00'),
    });
    for (const secret of [NAME, 'mieter@example.com', 'not read by DE', 'tenant@example.com', 'occupant']) expect(text).not.toContain(secret);
    // January only has PAID's term in MRE; the February matches are not in January.
    expect(await (await call(REALM_A, 'GET', '/rent-reconciliations/months/2027-01')).json()).toEqual({
      month: '2027-01',
      mreStatus: 'AVAILABLE',
      items: [term(PAID, '2027010100', {})],
      totals: totals('800.00', '0.00', '800.00', '0.00'),
    });
  });

  it('UNAVAILABLE when MRE is down: no MRE term, DE matched terms with null figures; Realm B sees neither A terms nor A matches', async () => {
    const down = await call(REALM_A, 'GET', '/rent-reconciliations/months/2027-02', undefined, downBase);
    expect(down.status).toBe(200);
    const unknown = { inMre: null, amountDue: null, coverage: null, openAmount: null, mre: null, notices: null };
    expect(await down.json()).toEqual({
      month: '2027-02',
      mreStatus: 'UNAVAILABLE',
      items: [
        // Both open (null coverage) with a reconciliation: group 2, by Tenant id.
        term(PAID, '2027020100', { ...unknown, matchedTotal: eur('800.00'), reconciliationCount: 2 }),
        term(OVER, '2027020100', { ...unknown, matchedTotal: eur('900.00'), reconciliationCount: 1 }),
      ],
      totals: null,
    });
    expect(await (await call(REALM_B, 'GET', '/rent-reconciliations/months/2027-02')).json()).toEqual({
      month: '2027-02',
      mreStatus: 'AVAILABLE',
      items: [term(TENANT_B, '2027020100', {})],
      totals: totals('800.00', '0.00', '800.00', '0.00'),
    });
    expect(await (await call(REALM_B, 'GET', '/rent-reconciliations/months/2027-02', undefined, downBase)).json()).toEqual({
      month: '2027-02',
      mreStatus: 'UNAVAILABLE',
      items: [],
      totals: null,
    });
  });
});
