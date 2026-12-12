import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
 * §37.10 rule 4 end to end (VC-X-97), wired as in main.ts, against a fake MRE and PostgreSQL: a Tenant's every term from
 * one MRE call beside DE's matches, a DE match on a term MRE no longer lists, `NOT_RETURNED` and `UNAVAILABLE` with DE's
 * side, Realm isolation, and no name, contact or address in an answer or a log. Synthetic data only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM_A = '64b0c0ffee00000000000050';
const REALM_B = '64b0c0ffee00000000000051';
const TENANT = '6512f0c2a1b2c3d4e5f63a01';
const OTHER = '6512f0c2a1b2c3d4e5f63a02';
const GONE = '6512f0c2a1b2c3d4e5f63a03';
const TENANT_B = '6512f0c2a1b2c3d4e5f63b01';
const member = [{ name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true }];
const realmA: FakeRealm = {
  _id: REALM_A,
  name: 'A',
  members: member,
  applications: [],
  tenants: [{ _id: TENANT }, { _id: OTHER }, { _id: GONE }],
  // TENANT's lease has three terms; 2027020100 is listed for the DE match below, then dropped from MRE's lease.
  rents: { [TENANT]: [2027010100, 2027020100, 2027030100], [OTHER]: [2027020100], [GONE]: [2027020100] },
  rentTerms: { [`${TENANT}/2027030100`]: { totalWithoutBalanceAmount: 800, status: '' } },
};
const realmB: FakeRealm = { _id: REALM_B, name: 'B', members: member, applications: [], tenants: [{ _id: TENANT_B }], rents: { [TENANT_B]: [2027020100] } };

describe.skipIf(databaseUrl === undefined)('the rent history end to end (§37.10 rule 4)', () => {
  const schema = testSchemaName('rent_tenant_history_e2e');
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
    // The same app, but the history asks an MRE that is down (nothing listens on port 1).
    downServer = createApp(commands(new HttpMreClient({ apiBaseUrl: 'http://127.0.0.1:1/api/v2', timeoutMs: 500 }))).listen(0, '127.0.0.1');
    await Promise.all([server, downServer].map((s) => new Promise<void>((resolve) => s.once('listening', () => resolve()))));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    downBase = `http://127.0.0.1:${(downServer.address() as AddressInfo).port}`;

    await matched(REALM_A, TENANT, '2027010100', '800.00');
    await matched(REALM_A, TENANT, '2027020100', '300.00');
    await matched(REALM_A, OTHER, '2027020100', '800.00');
    await matched(REALM_A, GONE, '2027020100', '500.00');
    // After the matches: MRE's lease of TENANT no longer has February, and GONE is deleted in MRE.
    realmA.rents = { [TENANT]: [2027010100, 2027030100], [OTHER]: [2027020100] };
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
  const history = (realm: string, tenant: string, at = base) => call(realm, 'GET', `/rent-reconciliations/tenants/${tenant}/history`, undefined, at);

  /** A confirmed rent inflow of `amount`, matched in DE to the Tenant's term with `matchedAmount`. */
  async function matched(realm: string, tenant: string, term: string, matchedAmount: string) {
    const account = (await (await call(realm, 'POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' })).json()) as {
      financialAccountId: string;
    };
    const tx = (await (
      await call(realm, 'POST', '/transactions', {
        financialAccountId: account.financialAccountId,
        amount: eur(matchedAmount),
        direction: 'INFLOW',
        bookingDate: '2027-02-03',
      })
    ).json()) as { transactionId: string };
    expect(
      (await call(realm, 'PUT', `/transactions/${tx.transactionId}/splits`, { splits: [{ amount: eur(matchedAmount), financialCategoryCode: 'RENT_BASE' }] }))
        .status,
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

  const notPaid = (amount: string) => ({ state: 'NOT_PAID', totalAmount: eur(amount), balance: eur('0.00'), payment: eur('0.00') });
  const item = (mreRentTerm: string, over: Record<string, unknown>) => ({
    mreRentTerm,
    month: `${mreRentTerm.slice(0, 4)}-${mreRentTerm.slice(4, 6)}`,
    inMre: true,
    amountDue: eur('800.00'),
    matchedTotal: eur('0.00'),
    reconciliationCount: 0,
    coverage: 'UNMATCHED',
    openAmount: eur('800.00'),
    mre: notPaid('800.00'),
    ...over,
  });
  const unknown = { inMre: null, amountDue: null, coverage: null, openAmount: null, mre: null };

  it('AVAILABLE: every term of the lease newest first, the future one NOT_DUE, a DE match on a term MRE no longer lists; one MRE call, no write, no personal data', async () => {
    const [requests, writes] = [mre.requests.length, await audits()];
    const logged: string[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...args) => void logged.push(args.map(String).join(' '))),
    );
    try {
      const res = await history(REALM_A, TENANT);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({
        mreTenantId: TENANT,
        mreStatus: 'AVAILABLE',
        items: [
          item('2027030100', { mre: { ...notPaid('800.00'), state: 'NOT_DUE' } }),
          item('2027020100', {
            inMre: false,
            amountDue: null,
            matchedTotal: eur('300.00'),
            reconciliationCount: 1,
            coverage: null,
            openAmount: null,
            mre: null,
          }),
          item('2027010100', { matchedTotal: eur('800.00'), reconciliationCount: 1, coverage: 'MATCHED', openAmount: eur('0.00') }),
        ],
      });
      for (const secret of ['not read by DE', 'tenant@example.com', '+49', 'Musterweg', 'occupant']) {
        expect(text).not.toContain(secret);
        expect(logged.join('\n')).not.toContain(secret);
      }
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(await audits()).toBe(writes);
    const asked = mre.requests.slice(requests).filter((r) => r.path !== '/api/v2/realms');
    expect(asked).toEqual([{ path: `/api/v2/rents/tenant/${TENANT}`, authorization: `Bearer ${token}`, organizationid: REALM_A }]);
  });

  it('NOT_RETURNED for a Tenant deleted in MRE, with its DE match', async () => {
    expect(await (await history(REALM_A, GONE)).json()).toEqual({
      mreTenantId: GONE,
      mreStatus: 'NOT_RETURNED',
      items: [item('2027020100', { ...unknown, matchedTotal: eur('500.00'), reconciliationCount: 1 })],
    });
  });

  it('UNAVAILABLE when MRE is down, with the DE side', async () => {
    const down = await history(REALM_A, TENANT, downBase);
    expect(down.status).toBe(200);
    expect(await down.json()).toEqual({
      mreTenantId: TENANT,
      mreStatus: 'UNAVAILABLE',
      items: [
        item('2027020100', { ...unknown, matchedTotal: eur('300.00'), reconciliationCount: 1 }),
        item('2027010100', { ...unknown, matchedTotal: eur('800.00'), reconciliationCount: 1 }),
      ],
    });
  });

  it("Realm isolation: Realm B sees neither A's Tenant in MRE nor A's matches", async () => {
    expect(await (await history(REALM_B, TENANT)).json()).toEqual({ mreTenantId: TENANT, mreStatus: 'NOT_RETURNED', items: [] });
    expect(await (await history(REALM_B, TENANT_B)).json()).toEqual({ mreTenantId: TENANT_B, mreStatus: 'AVAILABLE', items: [item('2027020100', {})] });
  });
});
