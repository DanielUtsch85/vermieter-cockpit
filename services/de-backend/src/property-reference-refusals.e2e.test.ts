import { describe, expect, it } from 'vitest';
import { databaseUrl, PROPERTY, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-142 (Issue #624), step 1 for the PropertyReference area: every refusal of `application/link-property-reference.ts`,
 * `refresh-property-reference.ts` and `property-reference-queries.ts` (link, refresh, read; api-design.md §22–23) that
 * HTTP can reach deterministically, through the HTTP API, the database and the fake MRE, wired as in main.ts, each answer
 * pinned whole: status, `code`, `message`, `details`, and that a refusal sends no version `ETag` (Express' weak body
 * `ETag` follows the body) and no `Retry-After`. The repository, the application and the error table together, so a
 * later change of how a refusal travels between them must leave each answer as it is. One `it` per refusal; each links
 * what it needs itself (a link is idempotent), so no test depends on another. Where a refusal ends before anything is
 * written, the test also reads the database and the fake MRE's requests: nothing written, MRE asked as before. The
 * refresh's re-check under the row lock (the reference gone between the read and the lock) is not reachable here without
 * a race; its answer is the same row. Nothing here depends on today's date. Synthetic ids and texts only.
 */
const UNKNOWN = '0000c142-0000-4000-8000-0000000000fc';
/** A well-formed MRE `_id` the fake MRE does not list in Realm A. */
const UNLISTED = '6512f0c2a1b2c3d4e5f60aff';

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the refusals of the PropertyReference commands and read over HTTP (VC-X-142, §22–23)', () => {
  const { ctx, call, json } = usePhase2App('property_reference_refusals_e2e');

  /** The whole answer: status, the headers a success or a retry would set, and body. */
  const answerOf = async (res: Response) => ({
    status: res.status,
    versionEtag: /^"\d+"$/.test(res.headers.get('etag') ?? ''),
    retryAfter: res.headers.get('retry-after'),
    body: (await res.json()) as Json,
  });
  const refused = (status: number, code: string, message: string, details?: Json) => ({
    status,
    versionEtag: false,
    retryAfter: null,
    body: { error: { code, message, ...(details === undefined ? {} : { details }) } },
  });
  const referenceNotFound = (propertyReferenceId: string) => refused(404, 'NOT_FOUND', 'PropertyReference not found.', { propertyReferenceId });

  const link = (body: Json, realm = REALM_A) => call(realm, 'POST', '/property-references/link', body);
  /** Realm A's reference of `PROPERTY` (201 the first time, 200 after). */
  const linked = async () => {
    const res = await link({ mreRealmId: REALM_A, mrePropertyId: PROPERTY });
    return (await json<Json>(res, res.status === 201 ? 201 : 200))['propertyReferenceId'] as string;
  };
  const refresh = (id: string, realm = REALM_A) => call(realm, 'POST', `/property-references/${id}/refresh`);
  /** MRE's property list reads so far. */
  const propertyReads = () => ctx.mre.requests.filter((r) => r.path === '/api/v2/properties').length;
  /** The stored references of an MRE Property, and the stored row of a reference, to show that a refusal wrote nothing. */
  const linksOf = async (mrePropertyId: string) =>
    Number((await ctx.pool.query('SELECT count(*)::int AS n FROM property_reference WHERE mre_property_id = $1', [mrePropertyId])).rows[0].n);
  const stored = async (id: string) =>
    (await ctx.pool.query('SELECT external_reference_state, version, last_observed_at FROM property_reference WHERE id = $1', [id])).rows[0] as
      Json | undefined;
  const audits = async (id: string) => Number((await ctx.pool.query('SELECT count(*)::int AS n FROM audit_record WHERE entity_id = $1', [id])).rows[0].n);

  describe('POST /property-references/link (linkPropertyReference)', () => {
    it('FORBIDDEN: another Realm in the body than the verified one → 403 FORBIDDEN without details; MRE not asked, nothing written', async () => {
      const before = propertyReads();
      expect(await answerOf(await link({ mreRealmId: REALM_B, mrePropertyId: UNLISTED }))).toEqual(refused(403, 'FORBIDDEN', 'No access to this Realm.'));
      expect([propertyReads() - before, await linksOf(UNLISTED)]).toEqual([0, 0]);
    });

    it('MRE_PROPERTY_NOT_FOUND: a well-formed id MRE does not list in the Realm → 404 with mreRealmId and mrePropertyId; MRE asked once, nothing written', async () => {
      const before = propertyReads();
      expect(await answerOf(await link({ mreRealmId: REALM_A, mrePropertyId: UNLISTED }))).toEqual(
        refused(404, 'NOT_FOUND', 'MRE Property not found in this Realm.', { mreRealmId: REALM_A, mrePropertyId: UNLISTED }),
      );
      expect([propertyReads() - before, await linksOf(UNLISTED)]).toEqual([1, 0]);
    });

    it('MRE_PROPERTY_NOT_FOUND: a Property of Realm A asked for in Realm B (MRE lists none there) → 404 with Realm B; nothing written', async () => {
      const before = await linksOf(PROPERTY);
      expect(await answerOf(await link({ mreRealmId: REALM_B, mrePropertyId: PROPERTY }, REALM_B))).toEqual(
        refused(404, 'NOT_FOUND', 'MRE Property not found in this Realm.', { mreRealmId: REALM_B, mrePropertyId: PROPERTY }),
      );
      expect(await linksOf(PROPERTY)).toBe(before);
    });
  });

  describe('GET /property-references/{propertyReferenceId} (getPropertyReference)', () => {
    it('PROPERTY_REFERENCE_NOT_FOUND: unknown, and a reference of another Realm alike → 404 with details.propertyReferenceId', async () => {
      const id = await linked();
      expect(await answerOf(await call(REALM_A, 'GET', `/property-references/${UNKNOWN}`))).toEqual(referenceNotFound(UNKNOWN));
      expect(await answerOf(await call(REALM_B, 'GET', `/property-references/${id}`))).toEqual(referenceNotFound(id));
    });

    it('PROPERTY_REFERENCE_NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.propertyReferenceId', async () => {
      expect(await answerOf(await call(REALM_A, 'GET', `/property-references/${UNKNOWN.toUpperCase()}`))).toEqual(referenceNotFound(UNKNOWN));
    });
  });

  describe('POST /property-references/{propertyReferenceId}/refresh (refreshPropertyReference)', () => {
    it('PROPERTY_REFERENCE_NOT_FOUND: unknown → 404 with details.propertyReferenceId; MRE not asked', async () => {
      const before = propertyReads();
      expect(await answerOf(await refresh(UNKNOWN))).toEqual(referenceNotFound(UNKNOWN));
      expect(propertyReads() - before).toBe(0);
    });

    it('PROPERTY_REFERENCE_NOT_FOUND: a reference of another Realm → 404 like an unknown one; MRE not asked, the reference unchanged', async () => {
      const id = await linked();
      const [row, audited, before] = [await stored(id), await audits(id), propertyReads()];
      expect(await answerOf(await refresh(id, REALM_B))).toEqual(referenceNotFound(id));
      expect([await stored(id), await audits(id), propertyReads() - before]).toEqual([row, audited, 0]);
    });

    it('PROPERTY_REFERENCE_NOT_FOUND: an upper-case id → 404 with the id as given (not lower-cased) in details.propertyReferenceId', async () => {
      const id = await linked();
      const row = await stored(id);
      expect(await answerOf(await refresh(UNKNOWN.toUpperCase()))).toEqual(referenceNotFound(UNKNOWN.toUpperCase()));
      expect(await answerOf(await refresh(id.toUpperCase(), REALM_B))).toEqual(referenceNotFound(id.toUpperCase()));
      expect(await stored(id)).toEqual(row);
    });
  });
});
