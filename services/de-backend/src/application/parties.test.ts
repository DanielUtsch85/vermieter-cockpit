import { describe, expect, it } from 'vitest';
import { createFingerprint, type Party, type PartyRefusal, type PartyRepository } from '../domains/party/index.js';
import type { RealmPrincipal } from './access.js';
import { amendParty, createParty, deactivateParty, getParty } from './parties.js';

/**
 * VC-2-01 use cases (api-design.md §19.1): Realm, actor, fingerprint, and each refusal as its value (VC-X-142): the
 * repository's refusal passed on unchanged, the create's type check and the read's not-found made here.
 */
const REALM = '64b0c0ffee0000000000000a';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const data = { displayName: 'X GmbH', firstName: null, lastName: null, legalName: 'X GmbH', registrationNumber: null, email: null, phone: null };
const refusal = (r: PartyRefusal) => ({ ok: false, refusal: r });

const repository = (overrides: Partial<PartyRepository>): PartyRepository => ({
  create: () => Promise.reject(new Error('unused')),
  findById: async () => undefined,
  findWithUses: async () => undefined,
  list: () => Promise.reject(new Error('unused')),
  amend: () => Promise.reject(new Error('unused')),
  deactivate: () => Promise.reject(new Error('unused')),
  ...overrides,
});

describe('Party use cases', () => {
  it('create: in the caller Realm with the fingerprint of the normalized payload; refuses the other type before the repository', async () => {
    const calls: unknown[][] = [];
    const create = createParty({
      repository: repository({
        create: async (...args) => {
          calls.push(args);
          return { kind: 'REFUSED', refusal: { reason: 'IDEMPOTENCY_CONFLICT', details: {} } };
        },
      }),
    });
    expect(await create({ principal, partyType: 'ORGANIZATION', ...data, idempotencyKey: 'k' })).toEqual(
      refusal({ reason: 'IDEMPOTENCY_CONFLICT', details: {} }),
    );
    const party = { mreRealmId: REALM, partyType: 'ORGANIZATION' as const, ...data };
    expect(calls).toEqual([[party, { actorType: 'USER', actorId: 'anna@example.com' }, { key: 'k', fingerprint: createFingerprint(party) }]]);
    expect(await create({ principal, partyType: 'PERSON', ...data })).toEqual(
      refusal({ reason: 'NOT_ALLOWED_FOR_TYPE', details: { partyType: 'PERSON', fields: ['legalName'] } }),
    );
    expect(calls).toHaveLength(1);
  });

  it('get refuses an unknown Party with its id; amend and deactivate pass the repository refusal on unchanged', async () => {
    expect(await getParty({ repository: repository({}) })({ principal, partyId: 'p' })).toEqual(
      refusal({ reason: 'PARTY_NOT_FOUND', details: { partyId: 'p' } }),
    );
    const amend = (outcome: Awaited<ReturnType<PartyRepository['amend']>>) =>
      amendParty({ repository: repository({ amend: async () => outcome }) })({ principal, partyId: 'p', changes: {} });
    const deactivate = (outcome: Awaited<ReturnType<PartyRepository['deactivate']>>) =>
      deactivateParty({ repository: repository({ deactivate: async () => outcome }) })({ principal, partyId: 'p', reason: 'x' });
    const refusals: readonly PartyRefusal[] = [
      { reason: 'PARTY_NOT_FOUND', details: { partyId: 'p' } },
      { reason: 'VERSION_CONFLICT', details: { expectedVersions: [1], currentVersion: 2 } },
      { reason: 'NOT_ALLOWED_FOR_TYPE', details: { partyType: 'PERSON', fields: ['legalName'] } },
      { reason: 'PARTY_IN_USE', details: { partyId: 'p' } },
    ];
    for (const r of refusals) {
      expect(await amend({ kind: 'REFUSED', refusal: r })).toEqual(refusal(r));
      expect(await deactivate({ kind: 'REFUSED', refusal: r })).toEqual(refusal(r));
    }
  });

  it('the written outcomes answer ok with the Party: a replay marked, changed passed on', async () => {
    const party = { id: 'p', version: 2 } as unknown as Party;
    const create = (kind: 'CREATED' | 'REPLAYED') =>
      createParty({ repository: repository({ create: async () => ({ kind, party }) }) })({ principal, partyType: 'ORGANIZATION', ...data });
    expect(await create('CREATED')).toEqual({ ok: true, value: { party, replayed: false } });
    expect(await create('REPLAYED')).toEqual({ ok: true, value: { party, replayed: true } });
    const withUses = { ...party, uses: { roles: [], inUse: false } };
    expect(await getParty({ repository: repository({ findWithUses: async () => withUses }) })({ principal, partyId: 'p' })).toEqual({
      ok: true,
      value: withUses,
    });
    expect(
      await amendParty({ repository: repository({ amend: async () => ({ kind: 'AMENDED', party, changed: false }) }) })({
        principal,
        partyId: 'p',
        changes: {},
      }),
    ).toEqual({ ok: true, value: { party, changed: false } });
    expect(
      await deactivateParty({ repository: repository({ deactivate: async () => ({ kind: 'DEACTIVATED', party, changed: true }) }) })({
        principal,
        partyId: 'p',
        reason: 'x',
      }),
    ).toEqual({ ok: true, value: { party, changed: true } });
  });
});
