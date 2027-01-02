import { describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-142 (Issue #624), step 1 for the Party area: every refusal of `application/parties.ts` (create, read, amend,
 * deactivate; §19.1, §19.2 rule 2) through the HTTP API and the database, wired as in main.ts, each answer pinned whole:
 * status, `code`, `message`, `details`. The repository, the application and the error table together, so a later change
 * of how a refusal travels between them must leave each answer as it is. One `it` per refusal. Nothing here depends on
 * today's date. Synthetic Parties, ids and texts only.
 */
const UNKNOWN = '0000c142-0000-4000-8000-0000000000ff';

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the refusals of the Party commands over HTTP (VC-X-142, §19.1, §19.2)', () => {
  const { call, json, eur } = usePhase2App('party_refusals_e2e');

  /** The whole answer: status and body. */
  const answerOf = async (res: Response) => ({ status: res.status, body: (await res.json()) as Json });
  const refused = (status: number, code: string, message: string, details?: Json) => ({
    status,
    body: { error: { code, message, ...(details === undefined ? {} : { details }) } },
  });
  const notFound = (partyId: string) => refused(404, 'NOT_FOUND', 'Party not found.', { partyId });
  const notAllowed = (...fields: string[]) =>
    refused(400, 'VALIDATION_ERROR', 'Validation failed.', { fields: fields.map((field) => ({ field, code: 'NOT_ALLOWED_FOR_TYPE' })) });
  const versionConflict = (expectedVersions: number[], currentVersion: number) =>
    refused(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', { expectedVersions, currentVersion });

  const create = (body: Json, extra: Record<string, string> = {}) => call(REALM_A, 'POST', '/parties', body, extra);
  const person = async (displayName = 'Eigentümerin A') =>
    (await json<Json>(await create({ partyType: 'PERSON', displayName, firstName: 'A', lastName: 'Beispiel' }), 201))['partyId'] as string;
  const organization = async (displayName = 'Bank Beispiel') =>
    (await json<Json>(await create({ partyType: 'ORGANIZATION', displayName, legalName: displayName }), 201))['partyId'] as string;
  /** A Party named as the lender of a Loan of its Realm: in use (§19.2 rule 1). */
  const inUse = async () => {
    const bank = await organization('Bank in Gebrauch');
    const borrower = await person('Darlehensnehmerin B');
    await json(
      await call(REALM_A, 'POST', '/loans', { lenderPartyId: bank, borrowerPartyIds: [borrower], principalOriginal: eur('1000.00'), startDate: '2027-01-01' }),
      201,
    );
    return bank;
  };

  describe('POST /parties (createParty)', () => {
    it('NOT_ALLOWED_FOR_TYPE: organization fields on a PERSON → 400 VALIDATION_ERROR, each field NOT_ALLOWED_FOR_TYPE', async () => {
      expect(await answerOf(await create({ partyType: 'PERSON', displayName: 'X', legalName: 'X GmbH', registrationNumber: 'HRB 1' }))).toEqual(
        notAllowed('legalName', 'registrationNumber'),
      );
    });

    it('NOT_ALLOWED_FOR_TYPE: person fields on an ORGANIZATION → 400 VALIDATION_ERROR, each field NOT_ALLOWED_FOR_TYPE', async () => {
      expect(await answerOf(await create({ partyType: 'ORGANIZATION', displayName: 'X GmbH', firstName: 'A', lastName: 'B' }))).toEqual(
        notAllowed('firstName', 'lastName'),
      );
    });

    it('IDEMPOTENCY_CONFLICT: the same Idempotency-Key with another payload → 409 CONFLICT without details', async () => {
      await json(await create({ partyType: 'PERSON', displayName: 'Erste C' }, { 'idempotency-key': 'vc-x-142-party' }), 201);
      expect(await answerOf(await create({ partyType: 'PERSON', displayName: 'Andere C' }, { 'idempotency-key': 'vc-x-142-party' }))).toEqual(
        refused(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
      );
    });
  });

  describe('GET /parties/{partyId} (getParty)', () => {
    it('NOT_FOUND: unknown, and a Party of another Realm alike → 404 with details.partyId', async () => {
      const id = await person();
      expect(await answerOf(await call(REALM_A, 'GET', `/parties/${UNKNOWN}`))).toEqual(notFound(UNKNOWN));
      expect(await answerOf(await call(REALM_B, 'GET', `/parties/${id}`))).toEqual(notFound(id));
    });

    it('NOT_FOUND: an upper-case unknown id → 404 with the id lower-cased in details.partyId', async () => {
      expect(await answerOf(await call(REALM_A, 'GET', `/parties/${UNKNOWN.toUpperCase()}`))).toEqual(notFound(UNKNOWN));
    });
  });

  describe('POST /parties/{partyId}/amend (amendParty)', () => {
    const amend = (id: string, body: Json, extra: Record<string, string> = {}, realm = REALM_A) => call(realm, 'POST', `/parties/${id}/amend`, body, extra);

    it('NOT_FOUND: unknown, and a Party of another Realm alike → 404 with details.partyId', async () => {
      const id = await person();
      expect(await answerOf(await amend(UNKNOWN, { phone: '0171' }))).toEqual(notFound(UNKNOWN));
      expect(await answerOf(await amend(id, { phone: '0171' }, {}, REALM_B))).toEqual(notFound(id));
    });

    it('NOT_ALLOWED_FOR_TYPE: organization fields on a PERSON → 400 VALIDATION_ERROR, each field NOT_ALLOWED_FOR_TYPE', async () => {
      expect(await answerOf(await amend(await person(), { registrationNumber: 'HRB 1', legalName: 'X GmbH' }))).toEqual(
        notAllowed('legalName', 'registrationNumber'),
      );
    });

    it('NOT_ALLOWED_FOR_TYPE: person fields on an ORGANIZATION, with a stale If-Match too (the type is checked first) → 400', async () => {
      expect(await answerOf(await amend(await organization(), { lastName: 'B' }, { 'if-match': '"9"' }))).toEqual(notAllowed('lastName'));
    });

    it('VERSION_CONFLICT: a stale If-Match → 412 with expectedVersions and currentVersion', async () => {
      expect(await answerOf(await amend(await person(), { phone: '0171' }, { 'if-match': '"7", "8"' }))).toEqual(versionConflict([7, 8], 1));
    });
  });

  describe('POST /parties/{partyId}/deactivate (deactivateParty)', () => {
    const deactivate = (id: string, extra: Record<string, string> = {}, realm = REALM_A) =>
      call(realm, 'POST', `/parties/${id}/deactivate`, { reason: 'Verstorben (synthetisch)' }, extra);

    it('NOT_FOUND: unknown, and a Party of another Realm alike → 404 with details.partyId', async () => {
      const id = await person();
      expect(await answerOf(await deactivate(UNKNOWN))).toEqual(notFound(UNKNOWN));
      expect(await answerOf(await deactivate(id, {}, REALM_B))).toEqual(notFound(id));
    });

    it('VERSION_CONFLICT: a stale If-Match → 412 with expectedVersions and currentVersion', async () => {
      expect(await answerOf(await deactivate(await person(), { 'if-match': '"2"' }))).toEqual(versionConflict([2], 1));
    });

    it('VERSION_CONFLICT: a stale If-Match on a Party in use (the version is checked first) → 412', async () => {
      expect(await answerOf(await deactivate(await inUse(), { 'if-match': '"3"' }))).toEqual(versionConflict([3], 1));
    });

    it('PARTY_IN_USE: a Loan names the Party → 409 CONFLICT with reason and partyId', async () => {
      const id = await inUse();
      expect(await answerOf(await deactivate(id, { 'if-match': '"1"' }))).toEqual(
        refused(409, 'CONFLICT', 'The Party is in use and is not deactivated.', { reason: 'PARTY_IN_USE', partyId: id }),
      );
    });
  });
});
