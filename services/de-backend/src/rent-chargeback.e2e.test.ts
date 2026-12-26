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
 * Reproduction of #616 (VC-X-137, spec PR B3; Anweisung des Projektinhabers, 2026-12-26, Grundsatz 1), wired as in
 * main.ts against a fake MRE and PostgreSQL: a rent of 800.00 € received on 1 May 2027 and matched to May, then
 * returned by the bank on 5 May 2027 (a confirmed outflow of 800.00 € in a rent category, the same synthetic IBAN on both). The month overview (§37.8)
 * still reports May as paid and says nothing. The case marked `it.fails` shows today's wrong answer and passes while it
 * lasts; the code PR of VC-X-137 turns it into `it`. Synthetic data only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee00000000000050';
const TENANT = '6512f0c2a1b2c3d4e5f63a01';
const IBAN = 'DE00000000000000000002';
const member = [{ name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true }];
const realm: FakeRealm = { _id: REALM, name: 'A', members: member, applications: [], tenants: [{ _id: TENANT }], rents: { [TENANT]: [2027050100] } };

describe.skipIf(databaseUrl === undefined)('a returned rent (#616)', () => {
  const schema = testSchemaName('rent_chargeback_e2e');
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
    mre = await startFakeMre([realm]);
    const db = createDatabase(pool);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    const transactions = new PostgresTransactionRepository(db);
    server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...commandsWith({
        rentReconciliations: {
          create: createReconciliation({ repository: new PostgresRentReconciliationRepository(db), lookupMreRentTerm: mreRentTermLookup(client) }),
          ...rentTenantTermCommands(db, client),
        },
        financialAccounts: { create: createFinancialAccount({ repository: new PostgresFinancialAccountRepository(db) }) },
        transactions: {
          createManual: createManualTransaction({ repository: transactions }),
          confirm: confirmTransaction({ repository: transactions }),
          setSplits: setTransactionSplits({ repository: new PostgresTransactionSplitRepository(db) }),
        },
      }),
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
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, organizationid: REALM, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const eur = (amount: string) => ({ amount, currency: 'EUR' });

  /** A confirmed Transaction of 800.00 € with one split in RENT_BASE. */
  async function confirmed(financialAccountId: string, direction: 'INFLOW' | 'OUTFLOW', bookingDate: string): Promise<string> {
    const tx = (await (await call('POST', '/transactions', { financialAccountId, amount: eur('800.00'), direction, bookingDate })).json()) as {
      transactionId: string;
    };
    // A manual Transaction has no IBAN; the bank's would (§37.15 rule 2 needs it on both sides). Set before confirming.
    await pool.query(`UPDATE ledger_transaction SET counterparty_iban_raw = $1 WHERE id = $2`, [IBAN, tx.transactionId]);
    expect(
      (await call('PUT', `/transactions/${tx.transactionId}/splits`, { splits: [{ amount: eur('800.00'), financialCategoryCode: 'RENT_BASE' }] })).status,
    ).toBe(200);
    expect((await call('POST', `/transactions/${tx.transactionId}/confirm`)).status).toBe(200);
    return tx.transactionId;
  }

  let may: Record<string, unknown>;

  beforeAll(async () => {
    const account = (await (await call('POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' })).json()) as {
      financialAccountId: string;
    };
    const inflow = await confirmed(account.financialAccountId, 'INFLOW', '2027-05-01');
    expect(
      (await call('POST', '/rent-reconciliations', { transactionId: inflow, mreTenantId: TENANT, mreRentTerm: '2027050100', matchedAmount: eur('800.00') }))
        .status,
    ).toBe(201);
    await confirmed(account.financialAccountId, 'OUTFLOW', '2027-05-05');
    const res = await call('GET', '/rent-reconciliations/months/2027-05');
    expect(res.status).toBe(200);
    may = ((await res.json()) as { items: Record<string, unknown>[] }).items[0] as Record<string, unknown>;
  }, 30_000);

  it('today: after the return, May is still MATCHED with nothing open, and the answer names no return', () => {
    expect(may).toMatchObject({ mreTenantId: TENANT, mreRentTerm: '2027050100', coverage: 'MATCHED', openAmount: eur('0.00'), reconciliationCount: 1 });
    expect(JSON.stringify(may)).not.toMatch(/RETURN|CHARGEBACK/i);
  });

  it.fails('expected (B3): the term carries the hint „Miete zurückgebucht, Zuordnung prüfen“ (the field is the spec’s question 3)', () => {
    expect(JSON.stringify(may)).toMatch(/RENT_RETURNED/);
  });
});
