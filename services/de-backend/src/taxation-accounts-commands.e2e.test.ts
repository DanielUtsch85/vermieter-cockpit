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
 * VC-X-141 follow-up (api-design.md §96A rule 5, "Tests the implementation needs" (1); Entscheidung des
 * Projektinhabers, 2026-12-27, question 5): the pairs of commands with the same signature in the groups `taxation`
 * and `financialAccounts`, each through the API on the wiring of `createCommands`, each command ending in its own
 * state. The pairs, found by reading the command types (TypeScript accepts either command of a pair in the other's
 * place):
 * - `taxation.withdrawalTaxMeaning` / `taxation.useTaxMeaning` (both `GetWegTaxMeaning`): each reads its own WEG
 *   source; neither writes an audit event;
 * - `financialAccounts.close` / `financialAccounts.get`: `close` ends in `CLOSED` with its own audit event `CLOSED`,
 *   `get` changes nothing and writes none.
 * Synthetic values only.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];

const REALM = '64b0c0ffee00000000000142';

describe.skipIf(databaseUrl === undefined)('the taxation and account commands of one signature are told apart (§96A rule 5)', () => {
  const schema = testSchemaName('tax_account_commands_e2e');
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
        tenants: [],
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
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, organizationid: REALM, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const json = async <T>(res: Response, status: number): Promise<T> => {
    expect(res.status, await res.clone().text()).toBe(status);
    return (await res.json()) as T;
  };
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  /** The audit actions of one entity, oldest first. */
  const actions = async (id: string) =>
    (await pool.query(`SELECT action FROM audit_record WHERE entity_id = $1 ORDER BY occurred_at, id`, [id])).rows.map((r: { action: string }) => r.action);
  const audits = async () => Number((await pool.query('SELECT count(*) FROM audit_record')).rows[0].count);

  it('withdrawalTaxMeaning reads the reserve withdrawal and useTaxMeaning the Sonderumlage use, each its own source; neither writes', async () => {
    const { rows } = await pool.query(
      `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
      [REALM, '6512f0c2a1b2c3d4e5f7e142'],
    );
    const pr = rows[0].id as string;
    const weg = await json<{ wegId: string }>(await call('POST', '/wegs', { displayName: 'WEG Paar' }), 201);
    const membership = (
      await json<{ membershipId: string }>(
        await call('POST', `/wegs/${weg.wegId}/memberships`, { propertyReferenceId: pr, miteigentumsanteil: '125/1000', validFrom: '2020-01-01' }),
        201,
      )
    ).membershipId;
    const statement = (
      await json<{ statementId: string }>(
        await call('POST', `/weg-memberships/${membership}/annual-statements`, {
          financialYear: 2026,
          periodFrom: '2026-01-01',
          periodUntil: '2026-12-31',
          supersedes: null,
          costLines: [
            { position: 1, account: 'Instandhaltung', group: 'NON_RECOVERABLE', allocationKey: 'MEA', totalAmount: eur('8000.00'), unitShare: eur('1000.00') },
          ],
          recoverableSubtotal: eur('0.00'),
          nonRecoverableSubtotal: eur('1000.00'),
          totalCosts: eur('1000.00'),
          hausgeldRequested: eur('1000.00'),
          hausgeldPaid: eur('1000.00'),
          settlementPeak: eur('0.00'),
          reserve: {
            source: 'ANNUAL_STATEMENT',
            lines: [{ position: 1, description: 'Entnahme Dach', kind: 'WITHDRAWAL', withdrawal: eur('8000.00'), date: '2026-06-15' }],
          },
        }),
        201,
      )
    ).statementId;
    await json(await call('POST', `/weg-annual-statements/${statement}/confirm`), 200);
    const assessment = (
      await json<{ assessmentId: string }>(
        await call('POST', `/weg-memberships/${membership}/special-assessments`, {
          description: 'Fassadensanierung',
          resolutionDate: '2027-01-20',
          purpose: 'MAINTENANCE',
          unitShare: eur('1480.00'),
          instalments: [{ position: 1, dueDate: '2027-03-01', amount: eur('1480.00') }],
        }),
        201,
      )
    ).assessmentId;
    await json(
      await call('PUT', `/weg-special-assessments/${assessment}/uses`, {
        uses: [{ position: 1, date: '2027-06-10', description: 'Fassade', unitShare: eur('1480.00') }],
      }),
      200,
    );
    const before = await audits();

    // withdrawalTaxMeaning: the withdrawal of the statement, never a use of an assessment.
    const withdrawal = await json<{ sourceType: string; sourceId: string; sourcePosition: number; dateSource: string; amount: { amount: string } }>(
      await call('GET', `/weg-annual-statements/${statement}/reserve-withdrawals/1/tax-meaning`),
      200,
    );
    expect(withdrawal).toMatchObject({
      sourceType: 'WEG_RESERVE_WITHDRAWAL',
      sourceId: statement,
      sourcePosition: 1,
      dateSource: 'WITHDRAWAL',
      amount: eur('1000.00'),
    });

    // useTaxMeaning: the use of the assessment, never a withdrawal of a statement.
    const use = await json<{ sourceType: string; sourceId: string; sourcePosition: number; amount: { amount: string } }>(
      await call('GET', `/weg-special-assessments/${assessment}/uses/1/tax-meaning`),
      200,
    );
    expect(use).toMatchObject({ sourceType: 'WEG_ASSESSMENT_USE', sourceId: assessment, sourcePosition: 1, amount: eur('1480.00') });

    // Both are reads: no audit event.
    expect(await audits()).toBe(before);
  });

  it('close ends in CLOSED with its own audit event; get answers the account as it is and writes none', async () => {
    const account = await json<{ financialAccountId: string; status: string }>(
      await call('POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro Paar', currency: 'EUR' }),
      201,
    );
    const id = account.financialAccountId;
    expect(account.status).toBe('OPEN');
    expect(await actions(id)).toEqual(['CREATED']);

    // get: the open account, unchanged; no audit event.
    expect(await json(await call('GET', `/financial-accounts/${id}`), 200)).toMatchObject({ status: 'OPEN', version: 1 });
    expect(await actions(id)).toEqual(['CREATED']);

    // close: the account is closed, with its audit event.
    expect(await json(await call('POST', `/financial-accounts/${id}/close`), 200)).toMatchObject({ status: 'CLOSED', version: 2 });
    expect(await actions(id)).toEqual(['CREATED', 'CLOSED']);

    // get after close: the closed account; still no audit event of its own.
    expect(await json(await call('GET', `/financial-accounts/${id}`), 200)).toMatchObject({ status: 'CLOSED', version: 2 });
    expect(await actions(id)).toEqual(['CREATED', 'CLOSED']);
  });
});
