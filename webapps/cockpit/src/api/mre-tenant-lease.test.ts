import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { TENANT } from '../rent/fixtures.test-support';
import { DRIFT_ID, DRIFT_ID_2, drift, lease, LEASE_PROPERTY, LEASE_TAG, LEASE_TAG_2 } from '../rent/lease-fixtures.test-support';
import { REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch } from './fetch.test-support';
import { amendMreTenantLease, checkMreLeaseDrift, leaseConflictOf, listMreLeaseDrifts, newerDriftOf, readMreTenantLease } from './mre-tenant-lease';

/** The lease editor's and the drift task's DE routes (api-design.md §37.13 rules 4, 7 and the drift task) through the API client. Synthetic data only. */

const client = (...answers: Parameters<typeof scriptedFetch>) => {
  const { fetch, calls } = scriptedFetch(...answers);
  return { de: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
};
const amended = (extra: Record<string, unknown> = {}) => ({ ...lease(), affectedTerms: { dueChanged: 3, withDeMatch: 1, withMrePayment: 2 }, ...extra });
const change = { change: 'AMOUNTS_FROM', mrePropertyId: LEASE_PROPERTY, effectiveMonth: '2026-04', rent: '750.00' } as const;
const drifts = (items: unknown[], total = items.length, paging = { page: 1, pageSize: 50 }) => json(200, { items, ...paging, total });

describe('readMreTenantLease (§37.13 rule 4)', () => {
  it('GET with the Realm; the lease and the quoted ETag', async () => {
    const { de, calls } = client(json(200, lease(), { etag: LEASE_TAG }));
    expect(await readMreTenantLease(de, TENANT)).toEqual({ lease: lease(), etag: LEASE_TAG });
    expect(calls[0]).toMatchObject({ method: 'GET', url: `/api/v1/mre-tenants/${TENANT}/lease` });
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
  });

  it('another Tenant, no or another ETag, or another shape is refused, never shown', async () => {
    const bad = [
      json(200, lease({ mreTenantId: 'other' }), { etag: LEASE_TAG }),
      json(200, lease()),
      json(200, lease(), { etag: '"mp-1"' }),
      json(200, lease(), { etag: `W/${LEASE_TAG}` }),
      json(200, { ...lease(), endDate: '28/02/2034' }, { etag: LEASE_TAG }),
      json(200, { ...lease(), lines: [{ ...lease().lines[0], rent: 700 }] }, { etag: LEASE_TAG }),
      json(200, { ...lease(), lines: [{ ...lease().lines[0], rent: '700.5' }] }, { etag: LEASE_TAG }),
      json(200, { ...lease(), editable: { terminate: { possible: true } } }, { etag: LEASE_TAG }),
    ];
    for (const answer of bad) {
      const { de } = client(answer);
      await expect(readMreTenantLease(de, TENANT)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    }
  });

  it('the id is one encoded path segment', async () => {
    const { de, calls } = client(envelope(404, 'NOT_FOUND'));
    await expect(readMreTenantLease(de, '../x')).rejects.toMatchObject({ status: 404 });
    expect(calls[0]?.url).toBe('/api/v1/mre-tenants/..%2Fx/lease');
  });
});

describe('amendMreTenantLease (§37.13 rule 7)', () => {
  it('POST with If-Match, Idempotency-Key and the change; the lease, the ETag, the counts, no drift', async () => {
    const { de, calls } = client(json(200, amended(), { etag: LEASE_TAG_2 }));
    const result = await amendMreTenantLease(de, TENANT, { ifMatch: LEASE_TAG, idempotencyKey: 'key-1', change });
    expect(result).toEqual({ lease: lease(), etag: LEASE_TAG_2, affectedTerms: { dueChanged: 3, withDeMatch: 1, withMrePayment: 2 }, driftedTerms: [] });
    expect(calls[0]).toMatchObject({ method: 'POST', url: `/api/v1/mre-tenants/${TENANT}/lease/amend`, body: JSON.stringify(change) });
    expect(calls[0]?.headers.get('if-match')).toBe(LEASE_TAG);
    expect(calls[0]?.headers.get('idempotency-key')).toBe('key-1');
  });

  it('the drift warning: its terms (rule 7 step 9)', async () => {
    const warnings = { warnings: [{ code: 'MRE_LEASE_DRIFT', terms: ['2026010100', '2026020100'] }] };
    const { de } = client(json(200, amended({ details: warnings }), { etag: LEASE_TAG_2 }));
    expect((await amendMreTenantLease(de, TENANT, { ifMatch: LEASE_TAG, idempotencyKey: 'k', change })).driftedTerms).toEqual(['2026010100', '2026020100']);
  });

  it('an answer without counts, with an unknown warning or malformed terms is refused', async () => {
    const bad = [
      amended({ affectedTerms: undefined }),
      amended({ affectedTerms: { dueChanged: -1, withDeMatch: 0, withMrePayment: 0 } }),
      amended({ details: { warnings: [{ code: 'OTHER', terms: [] }] } }),
      amended({ details: { warnings: [{ code: 'MRE_LEASE_DRIFT', terms: ['2026-01'] }] } }),
      amended({ details: {} }),
    ];
    for (const body of bad) {
      const { de } = client(json(200, body, { etag: LEASE_TAG_2 }));
      await expect(amendMreTenantLease(de, TENANT, { ifMatch: LEASE_TAG, idempotencyKey: 'k', change })).rejects.toMatchObject({
        code: CLIENT_CODES.unexpected,
      });
    }
  });

  it('a 412 is read as MRE’s state now with its ETag; any other error is not', async () => {
    const { de } = client(envelope(412, 'VERSION_CONFLICT', { currentETag: LEASE_TAG_2.slice(1, -1), current: lease({ endDate: '2035-02-28' }) }));
    const error = await amendMreTenantLease(de, TENANT, { ifMatch: LEASE_TAG, idempotencyKey: 'k', change }).catch((e: unknown) => e);
    expect(leaseConflictOf(error, TENANT)).toEqual({ lease: lease({ endDate: '2035-02-28' }), etag: LEASE_TAG_2 });
    expect(leaseConflictOf(error, 'other')).toBeUndefined();
    expect(leaseConflictOf(new ApiError(412, 'VERSION_CONFLICT', '', { currentETag: 'mp-1', current: lease() }), TENANT)).toBeUndefined();
    expect(leaseConflictOf(new ApiError(409, 'CONFLICT', '', { reason: 'AMBIGUOUS_LINE' }), TENANT)).toBeUndefined();
  });
});

describe('listMreLeaseDrifts (the drift task)', () => {
  it('GET with paging and the Tenant; the items checked', async () => {
    const { de, calls } = client(drifts([drift()]));
    expect((await listMreLeaseDrifts(de, { mreTenantId: TENANT })).items).toEqual([drift()]);
    expect(calls[0]?.url).toBe(`/api/v1/mre-lease-drifts?page=1&pageSize=50&mreTenantId=${TENANT}`);
  });

  it('another Realm, another Tenant, another page, a bad item or total is refused', async () => {
    const refused = [
      [drifts([drift({ mreRealmId: REALM_B })]), CLIENT_CODES.realmMismatch],
      [drifts([drift({ mreTenantId: 'other' })]), CLIENT_CODES.unexpected],
      [drifts([drift()], 1, { page: 2, pageSize: 50 }), CLIENT_CODES.unexpected],
      [drifts([drift({ auditRecordId: 'not-a-uuid' })]), CLIENT_CODES.unexpected],
      [drifts([drift({ terms: ['2026-01-01'] })]), CLIENT_CODES.unexpected],
      [drifts([drift({ driftAt: 'gestern' })]), CLIENT_CODES.unexpected],
      [drifts([drift()], 0), CLIENT_CODES.unexpected],
    ] as const;
    for (const [answer, code] of refused) {
      const { de } = client(answer);
      await expect(listMreLeaseDrifts(de, { mreTenantId: TENANT }), code).rejects.toMatchObject({ code });
    }
  });
});

describe('checkMreLeaseDrift (the drift task)', () => {
  it('POST with Idempotency-Key and the record named; the answer checked', async () => {
    const { de, calls } = client(json(200, { mreTenantId: TENANT, checkedAuditRecordId: DRIFT_ID, recorded: true }));
    expect(await checkMreLeaseDrift(de, TENANT, { auditRecordId: DRIFT_ID, idempotencyKey: 'key-9' })).toEqual({
      mreTenantId: TENANT,
      checkedAuditRecordId: DRIFT_ID,
      recorded: true,
    });
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `/api/v1/mre-tenants/${TENANT}/lease/drift-checked`,
      body: JSON.stringify({ auditRecordId: DRIFT_ID }),
    });
    expect(calls[0]?.headers.get('idempotency-key')).toBe('key-9');
    const { de: other } = client(json(200, { mreTenantId: TENANT, checkedAuditRecordId: DRIFT_ID_2, recorded: true }));
    await expect(checkMreLeaseDrift(other, TENANT, { auditRecordId: DRIFT_ID, idempotencyKey: 'k' })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('409 NEWER_DRIFT names the newer drift of this Realm; nothing else is read as one', async () => {
    const { de } = client(envelope(409, 'CONFLICT', { reason: 'NEWER_DRIFT', current: drift({ auditRecordId: DRIFT_ID_2 }) }));
    const error = await checkMreLeaseDrift(de, TENANT, { auditRecordId: DRIFT_ID, idempotencyKey: 'k' }).catch((e: unknown) => e);
    expect(newerDriftOf(error, REALM_A)).toEqual(drift({ auditRecordId: DRIFT_ID_2 }));
    expect(newerDriftOf(error, REALM_B)).toBeUndefined();
    expect(newerDriftOf(new ApiError(409, 'CONFLICT', '', { reason: 'IDEMPOTENCY_CONFLICT' }), REALM_A)).toBeUndefined();
    expect(newerDriftOf(new ApiError(409, 'CONFLICT', '', { reason: 'NEWER_DRIFT', current: { auditRecordId: DRIFT_ID_2 } }), REALM_A)).toBeUndefined();
  });

  it('every route is in the pinned inventory', () => {
    const used = new Set(USED_ROUTES.map(([method, path]) => `${method} ${path}`));
    for (const route of [
      'GET /api/v1/mre-tenants/:mreTenantId/lease',
      'POST /api/v1/mre-tenants/:mreTenantId/lease/amend',
      'GET /api/v1/mre-lease-drifts',
      'POST /api/v1/mre-tenants/:mreTenantId/lease/drift-checked',
    ]) {
      expect(used.has(route), route).toBe(true);
    }
  });
});
