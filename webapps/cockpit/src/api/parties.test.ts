import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { NORA, organization, person } from '../financing/fixtures.test-support';
import { REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch } from './fetch.test-support';
import { createParty, type CreatePartyInputDto } from './parties';

/**
 * Client contract of „Person anlegen“ in „Darlehen anlegen“ (Issue #409; Entscheidung des Projektinhabers, 2026-12-06;
 * api-design.md §19.1): the request as it leaves the browser, and the answers the client accepts. The Party must belong
 * to the Realm asked for, be the type and name sent and be active. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const BANK_BODY: CreatePartyInputDto = { partyType: 'ORGANIZATION', displayName: 'Testbank Nord eG', legalName: 'Testbank Nord eG' };
const NORA_BODY: CreatePartyInputDto = { partyType: 'PERSON', displayName: 'Nora Nehmer', firstName: 'Nora', lastName: 'Nehmer' };

describe('POST /parties (api-design.md §19.1)', () => {
  it('one JSON request with the Realm, the token and the Idempotency-Key of the intent, no If-Match; a replay is the Party', async () => {
    const { client: de, calls } = client(json(201, organization(), { etag: '"1"' }), json(201, organization(), { 'idempotent-replayed': 'true' }));
    expect(await createParty(de, BANK_BODY, 'key-1')).toEqual(organization());
    expect(await createParty(de, BANK_BODY, 'key-1')).toEqual(organization());
    const call = calls[0];
    expect([call?.method, call?.url, call?.body]).toEqual(['POST', '/api/v1/parties', JSON.stringify(BANK_BODY)]);
    expect(call?.headers.get('idempotency-key')).toBe('key-1');
    expect(call?.headers.get('content-type')).toBe('application/json');
    expect(call?.headers.get('organizationid')).toBe(REALM_A);
    expect(call?.headers.get('authorization')).toBe('Bearer token-1');
    expect(call?.headers.has('if-match')).toBe(false);
    expect(calls[1]?.headers.get('idempotency-key')).toBe('key-1');
  });

  it('a person is sent with first and last name and accepted', async () => {
    const { client: de, calls } = client(json(201, person()));
    expect((await createParty(de, NORA_BODY, 'k')).partyId).toBe(NORA);
    expect(JSON.parse(calls[0]?.body ?? 'null')).toEqual(NORA_BODY);
  });

  it('an answer of another Realm, type or name, an inactive Party or one without id is refused, never chosen', async () => {
    const { client: de } = client(
      json(201, organization({ mreRealmId: REALM_B })),
      json(201, organization({ partyType: 'PERSON' })),
      json(201, organization({ displayName: 'Andere Bank AG' })),
      json(201, organization({ status: 'INACTIVE' })),
      json(201, { ...organization(), partyId: null }),
    );
    await expect(createParty(de, BANK_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
    for (let i = 0; i < 4; i += 1) await expect(createParty(de, BANK_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('refusals keep their status, code and field errors; no answer is a network error', async () => {
    const { client: de } = client(
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'legalName', code: 'NOT_ALLOWED_FOR_TYPE' }] }),
      envelope(409, 'CONFLICT'),
      new TypeError('network down'),
    );
    await expect(createParty(de, NORA_BODY, 'k')).rejects.toMatchObject({ status: 400, fields: [{ field: 'legalName', code: 'NOT_ALLOWED_FOR_TYPE' }] });
    await expect(createParty(de, NORA_BODY, 'k')).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    await expect(createParty(de, NORA_BODY, 'k')).rejects.toMatchObject({ status: 0, code: CLIENT_CODES.network });
  });

  it('the route is in USED_ROUTES (gate/backend-pin.ts); the other Party commands are not', () => {
    const used = (method: string, path: string) => USED_ROUTES.some(([m, p]) => m === method && p === path);
    expect(used('POST', '/api/v1/parties')).toBe(true);
    expect(used('POST', '/api/v1/parties/:partyId/amend')).toBe(false);
    expect(used('POST', '/api/v1/parties/:partyId/deactivate')).toBe(false);
  });
});
