import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { batchSummary } from '../imports/fixtures.test-support';
import { confirmed, released, TENANT, written } from '../rent/fixtures.test-support';
import { drift } from '../rent/lease-fixtures.test-support';
import { listItem, page, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch } from './fetch.test-support';
import { countOpenImports, countOpenLeaseDrifts, countOpenRemovals, countOpenRent, countOpenTransactions, OPEN_REMOVAL, OPEN_RENT } from './open-tasks';

/**
 * Client contract of „Offene Aufgaben“ (Issue #439; the fourth count since the owner's decision of 2026-12-12): four GETs of existing lists with one item per page, the count from
 * `total`, and every answer checked (Realm, the page asked, `total` a count, the item of the filter asked).
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const one = <T>(item: T | undefined, total: number) => json(200, page(item === undefined ? [] : [item], { pageSize: 1, total }));

describe('the four counts of Offene Aufgaben (#439)', () => {
  it('each is one GET with exactly its filter and pageSize=1; the count is total', async () => {
    const { client: de, calls } = client(
      one(batchSummary({ status: 'NEEDS_REVIEW' }), 3),
      one(listItem({ status: 'IMPORTED' }), 12),
      one(confirmed(), 2),
      one(undefined, 0),
      one(released('REMOVAL_FAILED'), 4),
    );
    expect(await countOpenImports(de)).toBe(3);
    expect(await countOpenTransactions(de)).toBe(12);
    expect(await countOpenRent(de)).toBe(2);
    expect(await countOpenRent(de)).toBe(0);
    expect(await countOpenRemovals(de)).toBe(4);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET /api/v1/imports?page=1&pageSize=1&status=NEEDS_REVIEW',
      'GET /api/v1/transactions?reviewable=true&page=1&pageSize=1',
      'GET /api/v1/rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1&pageSize=1',
      'GET /api/v1/rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1&pageSize=1',
      'GET /api/v1/rent-reconciliations?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED%2CREMOVAL_FAILED&page=1&pageSize=1',
    ]);
    expect(calls.every((call) => call.headers.get('organizationid') === REALM_A && !call.headers.has('idempotency-key'))).toBe(true);
    // Only routes of the pinned inventory, and only reads.
    const used = new Set(USED_ROUTES.map(([method, path]) => `${method} ${path}`));
    expect(['GET /api/v1/imports', 'GET /api/v1/transactions', 'GET /api/v1/rent-reconciliations'].every((route) => used.has(route))).toBe(true);
  });

  it('the write-back states counted: NOT_WRITTEN and FAILED of a CONFIRMED match, nothing else', () => {
    expect(OPEN_RENT).toEqual({ status: 'CONFIRMED', mreWriteBackState: ['NOT_WRITTEN', 'FAILED'] });
  });

  it('the fourth count: REMOVAL_REQUIRED and REMOVAL_FAILED of a RELEASED match, nothing else (Entscheidung des Projektinhabers, 2026-12-12)', () => {
    expect(OPEN_REMOVAL).toEqual({ status: 'RELEASED', mreWriteBackState: ['REMOVAL_REQUIRED', 'REMOVAL_FAILED'] });
  });

  it('refused, not counted: another Realm, another page, a total that is not a count, an item outside the filter', async () => {
    const refused = [
      [() => countOpenImports, one(batchSummary({ status: 'NEEDS_REVIEW', mreRealmId: REALM_B }), 1), CLIENT_CODES.realmMismatch],
      [() => countOpenImports, json(200, page([], { pageSize: 50, total: 0 })), CLIENT_CODES.unexpected],
      [() => countOpenImports, json(200, page([], { page: 2, pageSize: 1, total: 0 })), CLIENT_CODES.unexpected],
      [() => countOpenImports, one(batchSummary({ status: 'COMPLETED' }), 1), CLIENT_CODES.unexpected],
      [() => countOpenTransactions, one(listItem({ status: 'CONFIRMED' }), 1), CLIENT_CODES.unexpected],
      [() => countOpenTransactions, one(undefined, -1), CLIENT_CODES.unexpected],
      [() => countOpenTransactions, one(undefined, 1.5), CLIENT_CODES.unexpected],
      [() => countOpenTransactions, one(undefined, 4), CLIENT_CODES.unexpected],
      [() => countOpenTransactions, one(listItem({ status: 'IMPORTED' }), 0), CLIENT_CODES.unexpected],
      [() => countOpenRent, one(written(), 1), CLIENT_CODES.unexpected],
      [() => countOpenRent, one({ ...confirmed(), status: 'RELEASED' }, 1), CLIENT_CODES.unexpected],
      [() => countOpenRemovals, one(released('REMOVED'), 1), CLIENT_CODES.unexpected],
      [() => countOpenRemovals, one(released('REMOVING'), 1), CLIENT_CODES.unexpected],
      [() => countOpenRemovals, one({ ...released('REMOVAL_REQUIRED'), status: 'CONFIRMED' }, 1), CLIENT_CODES.unexpected],
      [() => countOpenRemovals, one(released('REMOVAL_REQUIRED', { mreRealmId: REALM_B }), 1), CLIENT_CODES.realmMismatch],
    ] as const;
    for (const [count, answer, code] of refused) {
      const { client: de } = client(answer);
      await expect(count()(de), code).rejects.toMatchObject({ code });
    }
  });

  it('an error answer is the error of that read', async () => {
    const { client: de } = client(envelope(503, 'EXTERNAL_SYSTEM_ERROR'));
    await expect(countOpenRent(de)).rejects.toMatchObject({ status: 503 });
  });
});

describe('the count „Mietplan in MRE prüfen“ (§37.13, decision of 2026-12-16)', () => {
  it('one GET of the open drifts with pageSize=1; the count is total, with one the Tenant to link', async () => {
    const { client: de, calls } = client(one(drift(), 1), one(drift(), 3), one(undefined, 0));
    expect(await countOpenLeaseDrifts(de)).toEqual({ total: 1, onlyMreTenantId: TENANT });
    expect(await countOpenLeaseDrifts(de)).toEqual({ total: 3, onlyMreTenantId: undefined });
    expect(await countOpenLeaseDrifts(de)).toEqual({ total: 0, onlyMreTenantId: undefined });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual(Array(3).fill('GET /api/v1/mre-lease-drifts?page=1&pageSize=1'));
    expect(calls.every((call) => !call.headers.has('idempotency-key'))).toBe(true);
  });

  it('refused, not counted: another Realm, another page, a total that is not a count of its items', async () => {
    const refused = [
      [one(drift({ mreRealmId: REALM_B }), 1), CLIENT_CODES.realmMismatch],
      [json(200, page([], { pageSize: 50, total: 0 })), CLIENT_CODES.unexpected],
      [one(undefined, 2), CLIENT_CODES.unexpected],
      [one(drift(), 0), CLIENT_CODES.unexpected],
    ] as const;
    for (const [answer, code] of refused) {
      const { client: de } = client(answer);
      await expect(countOpenLeaseDrifts(de), code).rejects.toMatchObject({ code });
    }
  });
});
