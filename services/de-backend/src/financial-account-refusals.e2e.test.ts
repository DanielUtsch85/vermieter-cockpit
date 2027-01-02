import { describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-142 (Issue #624), step 1 for the FinancialAccount area: every refusal of `application/financial-accounts.ts`
 * (create, read, close; api-design.md §29) through the HTTP API and the database, wired as in main.ts, each answer pinned
 * whole: status, `code`, `message`, `details`, and that a refusal sends no version `ETag` (Express' weak body `ETag`
 * follows the body), no `Idempotent-Replayed` and no `Retry-After`. The repository, the application and the error table
 * together, so a later change of how a refusal travels between them must leave each answer as it is. One `it` per
 * refusal; each makes its own accounts under its own key, so no test depends on another. Where a refusal ends a
 * transaction without writing, the test also reads the database: nothing was written. Nothing here depends on today's
 * date. Synthetic accounts, ids and texts only.
 */
const UNKNOWN = '0000c142-0000-4000-8000-0000000000fa';

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the refusals of the FinancialAccount commands over HTTP (VC-X-142, §29)', () => {
  const { ctx, call, json } = usePhase2App('financial_account_refusals_e2e');

  /** The whole answer: status, the headers a success or a retry would set, and body. */
  const answerOf = async (res: Response) => ({
    status: res.status,
    versionEtag: /^"\d+"$/.test(res.headers.get('etag') ?? ''),
    replayed: res.headers.get('idempotent-replayed'),
    retryAfter: res.headers.get('retry-after'),
    body: (await res.json()) as Json,
  });
  const refused = (status: number, code: string, message: string, details?: Json) => ({
    status,
    versionEtag: false,
    replayed: null,
    retryAfter: null,
    body: { error: { code, message, ...(details === undefined ? {} : { details }) } },
  });
  const notFound = (financialAccountId: string) => refused(404, 'NOT_FOUND', 'FinancialAccount not found.', { financialAccountId });

  const create = (body: Json, extra: Record<string, string> = {}, realm = REALM_A) => call(realm, 'POST', '/financial-accounts', body, extra);
  const account = async (displayName: string, realm = REALM_A) =>
    (await json<Json>(await create({ accountType: 'BANK', displayName, currency: 'EUR' }, {}, realm), 201))['financialAccountId'] as string;
  const close = (id: string, realm = REALM_A) => call(realm, 'POST', `/financial-accounts/${id}/close`);
  /** The stored row, to show that a refusal wrote nothing. */
  const stored = async (id: string) =>
    (await ctx.pool.query('SELECT status, version, closed_at FROM financial_account WHERE id = $1', [id])).rows[0] as Json | undefined;
  const named = async (displayName: string) =>
    Number((await ctx.pool.query('SELECT count(*)::int AS n FROM financial_account WHERE display_name = $1', [displayName])).rows[0].n);

  describe('POST /financial-accounts (createFinancialAccount)', () => {
    it('IDEMPOTENCY_CONFLICT: the same Idempotency-Key with another payload → 409 CONFLICT without details; nothing written', async () => {
      const key = { 'idempotency-key': 'vc-x-142-finacc-conflict' };
      await json(await create({ accountType: 'BANK', displayName: 'Girokonto Erst', currency: 'EUR' }, key), 201);
      expect(await answerOf(await create({ accountType: 'BANK', displayName: 'Girokonto Anders', currency: 'EUR' }, key))).toEqual(
        refused(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
      );
      expect([await named('Girokonto Erst'), await named('Girokonto Anders')]).toEqual([1, 0]);
    });

    it('IDEMPOTENCY_CONFLICT: the same key with another IBAN (normalized payload differs) → 409 CONFLICT without details', async () => {
      const key = { 'idempotency-key': 'vc-x-142-finacc-iban' };
      await json(await create({ accountType: 'BANK', displayName: 'Girokonto IBAN', currency: 'EUR', iban: 'DE89 3704 0044 0532 0130 00' }, key), 201);
      expect(await answerOf(await create({ accountType: 'BANK', displayName: 'Girokonto IBAN', currency: 'EUR' }, key))).toEqual(
        refused(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
      );
      expect(await named('Girokonto IBAN')).toBe(1);
    });
  });

  describe('GET /financial-accounts/{financialAccountId} (getFinancialAccount)', () => {
    it('FINANCIAL_ACCOUNT_NOT_FOUND: unknown, and an account of another Realm alike → 404 with details.financialAccountId', async () => {
      const id = await account('Konto Lesen');
      expect(await answerOf(await call(REALM_A, 'GET', `/financial-accounts/${UNKNOWN}`))).toEqual(notFound(UNKNOWN));
      expect(await answerOf(await call(REALM_B, 'GET', `/financial-accounts/${id}`))).toEqual(notFound(id));
    });

    it('FINANCIAL_ACCOUNT_NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.financialAccountId', async () => {
      expect(await answerOf(await call(REALM_A, 'GET', `/financial-accounts/${UNKNOWN.toUpperCase()}`))).toEqual(notFound(UNKNOWN));
    });
  });

  describe('POST /financial-accounts/{financialAccountId}/close (closeFinancialAccount)', () => {
    it('FINANCIAL_ACCOUNT_NOT_FOUND: unknown → 404 with details.financialAccountId', async () => {
      expect(await answerOf(await close(UNKNOWN))).toEqual(notFound(UNKNOWN));
    });

    it('FINANCIAL_ACCOUNT_NOT_FOUND: an account of another Realm → 404 like an unknown one; the account stays OPEN, version 1', async () => {
      const id = await account('Konto Fremd');
      expect(await answerOf(await close(id, REALM_B))).toEqual(notFound(id));
      expect(await stored(id)).toEqual({ status: 'OPEN', version: 1, closed_at: null });
    });

    it('FINANCIAL_ACCOUNT_NOT_FOUND: an upper-case id → 404 with the id as given (not lower-cased) in details.financialAccountId', async () => {
      const id = await account('Konto Gross');
      expect(await answerOf(await close(UNKNOWN.toUpperCase()))).toEqual(notFound(UNKNOWN.toUpperCase()));
      expect(await answerOf(await close(id.toUpperCase(), REALM_B))).toEqual(notFound(id.toUpperCase()));
      expect(await stored(id)).toEqual({ status: 'OPEN', version: 1, closed_at: null });
    });
  });
});
