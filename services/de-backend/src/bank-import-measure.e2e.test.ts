import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './api/index.js';
import { MAX_IMPORT_FILE_BYTES } from './api/imports.js';
import { testCommands } from './composition.test-support.js';
import { createDatabase, migrateToLatest } from './infrastructure/postgres/index.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { signJwt, startFakeMre, type FakeMre } from './integrations/mre/fake-mre.test-support.js';
import { MAX_ROWS } from './integrations/bank-import/index.js';
import { mrePrincipalVerifier } from './wiring.js';
import { testSchemaName } from './infrastructure/postgres/test-schema.test-support.js';

/**
 * VC-X-13, measure first (backlog): how long a large bank import holds its transaction and the account lock, and how
 * long a manual booking into the same account waits meanwhile. Opt-in, skipped by default and in CI:
 *
 *   VC_X13_MEASURE=1 DE_TEST_DATABASE_URL=… yarn workspace @vermieter-cockpit/de-backend vitest run bank-import-measure
 *
 * VC_X13_SIZES (default 1000,2500,5000,10000; generic-csv v1 refuses more than MAX_ROWS = 10,000 data rows) sets the row counts, VC_X13_OUT a JSON file for the results. Wired as
 * main.ts wires it: a synthetic generic-csv v1 file through the HTTP route into PostgreSQL. The figures are written to
 * the console; docs/development/vc-x-13-import-messung.md records one run. Synthetic data only.
 *
 * Method (decided under standing authorization, AGENTS.md §33A): a probe connection polls the account row with
 * `FOR SHARE NOWAIT` every 2 ms; the first refusal (55P03) marks the moment the import holds `FOR UPDATE`. Then a
 * manual booking into the same account is sent over HTTP and a blocking `FOR SHARE` is issued on the probe; when the
 * probe returns, the import has committed. Lock held = that span (± one poll interval). No production code is timed
 * from inside.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const enabled = databaseUrl !== undefined && process.env['VC_X13_MEASURE'] === '1';
const SIZES = (process.env['VC_X13_SIZES'] ?? '1000,2500,5000,10000').split(',').map((s) => Number(s.trim()));
const REALM = '64b0c0ffee0000000000000a';
const HEADER = ['Kontoauszug Girokonto', 'Buchungstag;Wertstellung;Betrag;Empfaenger;Verwendungszweck'];

/** n distinct synthetic rows across one year, so that every row is created (no duplicate, no review). */
function syntheticCsv(n: number, year = 2026): string {
  const lines = [...HEADER];
  for (let i = 0; i < n; i += 1) {
    const day = new Date(Date.UTC(year, 0, 1 + (i % 365)));
    const date = `${String(day.getUTCDate()).padStart(2, '0')}.${String(day.getUTCMonth() + 1).padStart(2, '0')}.${day.getUTCFullYear()}`;
    const cents = 100 + i;
    const amount = `${i % 3 === 0 ? '-' : ''}${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
    lines.push(`${date};${date};${amount};Testpartei ${i % 97};Testbuchung ${i}`);
  }
  return lines.join('\r\n');
}

interface Measurement {
  readonly scenario: string;
  readonly rows: number;
  readonly fileBytes: number;
  readonly totalMs: number;
  readonly beforeLockMs: number;
  readonly lockHeldMs: number;
  readonly rowsPerSecond: number;
  readonly manualBookingMs: number;
  readonly manualBookingStatus: number;
  readonly retryTotalMs: number;
  readonly retryDuplicates: number;
  readonly heapDeltaMb: number;
}

describe.skipIf(!enabled)('VC-X-13: bank import measurement (opt-in)', () => {
  const schema = testSchemaName('vcx13_e2e');
  let pool: pg.Pool;
  let probe: pg.Client;
  let mre: FakeMre;
  let server: Server;
  let base: string;
  const results: Measurement[] = [];

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    probe = new pg.Client({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await probe.connect();
    const member = [{ name: 'Anna', email: 'anna@example.com', role: 'administrator' as const, registered: true }];
    mre = await startFakeMre([{ _id: REALM, name: 'A', members: member, applications: [] }]);
    const client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
    server = createApp({
      isReady: async () => true,
      verifyPrincipal: mrePrincipalVerifier(client),
      ...testCommands({ db: createDatabase(pool), mre: client }),
    }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    console.table(results);
    const out = process.env['VC_X13_OUT'];
    if (out !== undefined) writeFileSync(out, JSON.stringify({ maxImportFileBytes: MAX_IMPORT_FILE_BYTES, results }, null, 2));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mre.close();
    await probe.end();
    await pool.end();
  });

  const auth = { authorization: `Bearer ${signJwt({ account: { email: 'anna@example.com' } })}`, organizationid: REALM };
  const json = (path: string, body: unknown) =>
    fetch(`${base}/api/v1${path}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const upload = (financialAccountId: string, file: string) => {
    const form = new FormData();
    const columnMapping = {
      bookingDate: 'Buchungstag',
      valueDate: 'Wertstellung',
      amount: 'Betrag',
      counterpartyName: 'Empfaenger',
      description: 'Verwendungszweck',
    };
    form.append('metadata', JSON.stringify({ financialAccountId, adapterId: 'generic-csv', adapterVersion: '1', skipLines: 1, columnMapping }));
    form.append('file', new Blob([file]), 'synthetisch.csv');
    return fetch(`${base}/api/v1/imports/bank-transactions`, { method: 'POST', headers: auth, body: form });
  };
  const lockedNow = async (accountId: string): Promise<boolean> => {
    try {
      await probe.query('SELECT 1 FROM financial_account WHERE id = $1 FOR SHARE NOWAIT', [accountId]);
      return false;
    } catch (error) {
      if ((error as { code?: string }).code === '55P03') return true;
      throw error;
    }
  };

  const newAccount = async (name: string) =>
    (
      (await (await json('/financial-accounts', { accountType: 'BANK', displayName: name, currency: 'EUR' })).json()) as {
        financialAccountId: string;
      }
    ).financialAccountId;

  it.each(SIZES)('%i rows into an empty account', { timeout: 900_000 }, async (rows) => {
    results.push(await measure(await newAccount(`Giro ${rows}`), rows, 2026, 'empty'));
  });

  it('four yearly files of MAX_ROWS rows into one account: the prefetch grows with the history', { timeout: 900_000 }, async () => {
    const accountId = await newAccount('Giro Verlauf');
    for (const year of [2023, 2024, 2025, 2026]) results.push(await measure(accountId, MAX_ROWS, year, `history before ${year}`));
  });

  it('the first cap: one row above MAX_ROWS is refused as a whole, before any lock', async () => {
    const response = await upload(await newAccount('Giro Grenze'), syntheticCsv(MAX_ROWS + 1));
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain('TOO_MANY_ROWS');
  });

  async function measure(accountId: string, rows: number, year: number, scenario: string): Promise<Measurement> {
    const file = syntheticCsv(rows, year);
    const fileBytes = Buffer.byteLength(file);
    if (fileBytes > MAX_IMPORT_FILE_BYTES) throw new Error(`${rows} rows are ${fileBytes} bytes, above the upload limit`);
    const account = { financialAccountId: accountId };
    const heapBefore = process.memoryUsage().heapUsed;
    const started = performance.now();
    let ended = 0;
    const pending = upload(account.financialAccountId, file).then((response) => {
      ended = performance.now();
      return response;
    });

    while (ended === 0 && !(await lockedNow(account.financialAccountId))) await new Promise((r) => setTimeout(r, 2));
    const lockSeen = performance.now();
    const booking = (async () => {
      const t = performance.now();
      const response = await json('/transactions', {
        financialAccountId: account.financialAccountId,
        amount: { amount: '12.34', currency: 'EUR' },
        direction: 'INFLOW',
        bookingDate: '2026-12-31',
        description: 'Manuelle Testbuchung',
      });
      return { ms: performance.now() - t, status: response.status };
    })();
    await probe.query('SELECT 1 FROM financial_account WHERE id = $1 FOR SHARE', [account.financialAccountId]);
    const lockReleased = performance.now();
    const response = await pending;
    const batch = (await response.json()) as { status: string; transactionCount: number };
    const manual = await booking;
    const heapDeltaMb = (process.memoryUsage().heapUsed - heapBefore) / 1024 / 1024;
    expect(response.status).toBe(201);
    expect(batch.transactionCount).toBe(rows);
    expect(manual.status).toBe(201);

    const retryStart = performance.now();
    const retry = (await (await upload(account.financialAccountId, file)).json()) as { duplicateCount: number };
    const retryTotalMs = performance.now() - retryStart;

    const totalMs = ended - started;
    const lockHeldMs = lockReleased - lockSeen;
    return {
      scenario,
      rows,
      fileBytes,
      totalMs: Math.round(totalMs),
      beforeLockMs: Math.round(lockSeen - started),
      lockHeldMs: Math.round(lockHeldMs),
      rowsPerSecond: Math.round(rows / (totalMs / 1000)),
      manualBookingMs: Math.round(manual.ms),
      manualBookingStatus: manual.status,
      retryTotalMs: Math.round(retryTotalMs),
      retryDuplicates: retry.duplicateCount,
      heapDeltaMb: Math.round(heapDeltaMb),
    };
  }
});
