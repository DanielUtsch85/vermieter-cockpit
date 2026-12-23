import { describe, expect, it } from 'vitest';
import { deposit, DEPOSIT, DEPOSIT_OTHER, TENANT_A, TENANT_B } from '../deposits/fixtures.test-support';
import { page, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { amendDeposit, closeDeposit, createDeposit, getDeposit, listDeposits, reopenDeposit, voidDeposit } from './security-deposits';

/**
 * The client contract of „Kautionen“ (VC-X-125 rules 2–5 and 7; tests 1–4): path, query, body, `If-Match` and
 * `Idempotency-Key` as they leave the browser, and the answers the client accepts. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: { url: string; method: string; headers: Headers; body: string | undefined } | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return {
    method: call?.method,
    path: url.pathname,
    search: url.search,
    ifMatch: call?.headers.get('if-match'),
    key: call?.headers.get('idempotency-key'),
    body: JSON.parse(call?.body ?? 'null') as unknown,
  };
};

describe('the reads (§47.1, §47.4)', () => {
  it('the list sends its query; a row of another Realm is refused', async () => {
    const { client: de, calls } = client(json(200, page([deposit()])), json(200, page([deposit({ mreRealmId: REALM_B })])));
    await listDeposits(de, { status: 'ACTIVE,CLOSED', page: '1', pageSize: '50' });
    expect(request(calls[0]).search).toBe('?status=ACTIVE%2CCLOSED&page=1&pageSize=50');
    await expect(listDeposits(de, {})).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
  });

  it('the single read asks MRE only on request (mutation 4) and keeps the ETag', async () => {
    const { client: de, calls } = client(json(200, deposit(), { etag: '"4"' }), json(200, deposit({ version: 5 })));
    expect((await getDeposit(de, DEPOSIT, false)).etag).toBe('"4"');
    // Without an ETag the version stands for it.
    expect((await getDeposit(de, DEPOSIT, true)).etag).toBe('"5"');
    expect(calls.map((call) => request(call).search)).toEqual(['', '?checkMre=true']);
  });

  it('an answer for another deposit is refused, never shown', async () => {
    const { client: de } = client(json(200, deposit({ securityDepositId: DEPOSIT_OTHER })));
    await expect(getDeposit(de, DEPOSIT, false)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});

describe('the create and the commands', () => {
  it('the create sends the Idempotency-Key of the intent and no If-Match; an answer for another Tenant is refused', async () => {
    const { client: de, calls } = client(json(201, deposit()), json(201, deposit({ mreTenantId: TENANT_B })));
    await createDeposit(de, { mreTenantId: TENANT_A, interestBearing: true }, 'key-1');
    expect(request(calls[0])).toEqual({
      method: 'POST',
      path: '/api/v1/security-deposits',
      search: '',
      ifMatch: null,
      key: 'key-1',
      body: { mreTenantId: TENANT_A, interestBearing: true },
    });
    await expect(createDeposit(de, { mreTenantId: TENANT_A }, 'key-2')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('amend, close, reopen and void send their body with If-Match and no key (mutation 1)', async () => {
    const answer = () => json(200, deposit({ version: 2 }));
    const { client: de, calls } = client(answer(), answer(), answer(), answer());
    await amendDeposit(de, DEPOSIT, { notes: 'Neu' }, '"1"');
    await closeDeposit(de, DEPOSIT, { closingDate: '2026-12-31', reason: 'RETURNED' }, '"2"');
    await reopenDeposit(de, DEPOSIT, '"3"');
    await voidDeposit(de, DEPOSIT, { reason: 'Doppelt' }, '"4"');
    expect(calls.map(request).map(({ path, ifMatch, key, body }) => ({ path, ifMatch, key, body }))).toEqual([
      { path: `/api/v1/security-deposits/${DEPOSIT}/amend`, ifMatch: '"1"', key: null, body: { notes: 'Neu' } },
      { path: `/api/v1/security-deposits/${DEPOSIT}/close`, ifMatch: '"2"', key: null, body: { closingDate: '2026-12-31', reason: 'RETURNED' } },
      { path: `/api/v1/security-deposits/${DEPOSIT}/reopen`, ifMatch: '"3"', key: null, body: {} },
      { path: `/api/v1/security-deposits/${DEPOSIT}/void`, ifMatch: '"4"', key: null, body: { reason: 'Doppelt' } },
    ]);
  });
});
