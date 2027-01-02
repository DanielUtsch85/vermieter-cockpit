import { describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, TENANT, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-142 (Issue #624), step 1 for the Party external references area: every refusal of
 * `application/party-external-references.ts` (create, end, list; api-design.md §20.1) that HTTP can reach
 * deterministically, through the HTTP API, the database and the fake MRE, wired as in main.ts, each answer pinned whole:
 * status, `code`, `message`, `details`, and that a refusal sends no version `ETag` (Express' weak body `ETag` follows
 * the body) and no `Retry-After`. The repository, the
 * application and the error table together, so a later change of how a refusal travels between them must leave each
 * answer as it is. One `it` per refusal. The refusals a claim re-checks under the Party's lock (a race) and `CONTENDED`
 * are not reachable here without a race; their answers are the same rows. Nothing here depends on today's date.
 * Synthetic Parties, ids and texts only.
 */
const UNKNOWN = '0000c142-0000-4000-8000-0000000000fe';
/** A well-formed MRE `_id` the fake MRE does not list in Realm A. */
const UNLISTED = '6512f0c2a1b2c3d4e5f60aff';

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the refusals of the Party external reference commands over HTTP (VC-X-142, §20.1)', () => {
  const { call, json } = usePhase2App('party_external_reference_refusals_e2e');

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
  const partyNotFound = (partyId: string) => refused(404, 'NOT_FOUND', 'Party not found.', { partyId });
  const referenceNotFound = (externalReferenceId: string) => refused(404, 'NOT_FOUND', 'External reference not found.', { externalReferenceId });

  const person = async (displayName: string, realm = REALM_A) =>
    (await json<Json>(await call(realm, 'POST', '/parties', { partyType: 'PERSON', displayName }), 201))['partyId'] as string;
  const deactivated = async (displayName: string) => {
    const id = await person(displayName);
    await json(await call(REALM_A, 'POST', `/parties/${id}/deactivate`, { reason: 'Verstorben (synthetisch)' }), 200);
    return id;
  };
  const tenantRef = (externalId = TENANT, mreRealmId = REALM_A) => ({ system: 'MRE', entityType: 'tenant', mreRealmId, externalId });
  const create = (partyId: string, body: Json = tenantRef(), realm = REALM_A) => call(realm, 'POST', `/parties/${partyId}/external-references`, body);
  const end = (partyId: string, referenceId: string, extra: Record<string, string> = {}, realm = REALM_A) =>
    call(realm, 'POST', `/parties/${partyId}/external-references/${referenceId}/end`, undefined, extra);
  /** A Party of Realm A holding the MRE Tenant actively; `release` ends the reference, so the key is free again. */
  const holder = async (displayName: string) => {
    const partyId = await person(displayName);
    const referenceId = (await json<Json>(await create(partyId), 201))['externalReferenceId'] as string;
    return { partyId, referenceId, release: async () => json(await end(partyId, referenceId), 200) };
  };

  describe('POST /parties/{partyId}/external-references (createExternalReference)', () => {
    it('FORBIDDEN: another Realm in the body than the verified one → 403 FORBIDDEN without details', async () => {
      expect(await answerOf(await create(await person('Anna Realm'), tenantRef(TENANT, REALM_B)))).toEqual(
        refused(403, 'FORBIDDEN', 'No access to this Realm.'),
      );
    });

    it('PARTY_NOT_FOUND: unknown, and a Party of another Realm alike → 404 with details.partyId', async () => {
      const id = await person('Anna Fremd');
      expect(await answerOf(await create(UNKNOWN))).toEqual(partyNotFound(UNKNOWN));
      expect(await answerOf(await create(id, tenantRef(TENANT, REALM_B), REALM_B))).toEqual(partyNotFound(id));
    });

    it('PARTY_NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.partyId', async () => {
      expect(await answerOf(await create(UNKNOWN.toUpperCase()))).toEqual(partyNotFound(UNKNOWN));
    });

    it('REFERENCE_IN_USE: another Party holds the MRE Tenant actively → 409 CONFLICT with reason and the holder', async () => {
      const held = await holder('Anna Halterin');
      expect(await answerOf(await create(await person('Ben Zweiter')))).toEqual(
        refused(409, 'CONFLICT', 'Another Party holds this external reference.', { reason: 'REFERENCE_IN_USE', partyId: held.partyId }),
      );
      await held.release();
    });

    it('REFERENCE_IN_USE: held by another Party, asked for an INACTIVE Party (in use is checked first) → 409 REFERENCE_IN_USE', async () => {
      const held = await holder('Anna Halterin Zwei');
      expect(await answerOf(await create(await deactivated('Carl Inaktiv')))).toEqual(
        refused(409, 'CONFLICT', 'Another Party holds this external reference.', { reason: 'REFERENCE_IN_USE', partyId: held.partyId }),
      );
      await held.release();
    });

    it('PARTY_INACTIVE: a free key for an INACTIVE Party (refused before MRE is asked) → 409 CONFLICT with reason and partyId', async () => {
      const id = await deactivated('Dora Inaktiv');
      expect(await answerOf(await create(id, tenantRef(UNLISTED)))).toEqual(
        refused(409, 'CONFLICT', 'An inactive Party gets no new external reference.', { reason: 'PARTY_INACTIVE', partyId: id }),
      );
    });

    it('MRE_TENANT_NOT_FOUND: a well-formed id MRE does not list in the Realm → 404 NOT_FOUND with details.externalId', async () => {
      expect(await answerOf(await create(await person('Emil Aktiv'), tenantRef(UNLISTED)))).toEqual(
        refused(404, 'NOT_FOUND', 'MRE Tenant not found in this Realm.', { externalId: UNLISTED }),
      );
    });
  });

  describe('POST /parties/{partyId}/external-references/{externalReferenceId}/end (endExternalReference)', () => {
    it('EXTERNAL_REFERENCE_NOT_FOUND: unknown, of another Party, and of another Realm alike → 404 with details.externalReferenceId', async () => {
      const held = await holder('Fritz Halter');
      expect(await answerOf(await end(held.partyId, UNKNOWN))).toEqual(referenceNotFound(UNKNOWN));
      expect(await answerOf(await end(await person('Gina Andere'), held.referenceId))).toEqual(referenceNotFound(held.referenceId));
      expect(await answerOf(await end(held.partyId, held.referenceId, {}, REALM_B))).toEqual(referenceNotFound(held.referenceId));
      await held.release();
    });

    it('EXTERNAL_REFERENCE_NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.externalReferenceId', async () => {
      expect(await answerOf(await end(await person('Hana Gross'), UNKNOWN.toUpperCase()))).toEqual(referenceNotFound(UNKNOWN));
    });

    it('VERSION_CONFLICT: a stale If-Match on an active reference → 412 with expectedVersions and currentVersion', async () => {
      const held = await holder('Ida Version');
      expect(await answerOf(await end(held.partyId, held.referenceId, { 'if-match': '"7", "8"' }))).toEqual(
        refused(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', { expectedVersions: [7, 8], currentVersion: 1 }),
      );
      await held.release();
    });
  });

  describe('GET /parties/{partyId}/external-references (listExternalReferences)', () => {
    it('PARTY_NOT_FOUND: unknown, and a Party of another Realm alike → 404 with details.partyId', async () => {
      const id = await person('Jana Liste');
      expect(await answerOf(await call(REALM_A, 'GET', `/parties/${UNKNOWN}/external-references`))).toEqual(partyNotFound(UNKNOWN));
      expect(await answerOf(await call(REALM_B, 'GET', `/parties/${id}/external-references`))).toEqual(partyNotFound(id));
    });

    it('PARTY_NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.partyId', async () => {
      expect(await answerOf(await call(REALM_A, 'GET', `/parties/${UNKNOWN.toUpperCase()}/external-references`))).toEqual(partyNotFound(UNKNOWN));
    });
  });
});
