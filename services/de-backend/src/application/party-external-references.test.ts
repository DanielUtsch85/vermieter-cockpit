import { describe, expect, it } from 'vitest';
import type {
  ExternalReferenceId,
  ExternalReferenceRefusal,
  PartyExternalReference,
  PartyExternalReferenceRepository,
  PartyId,
} from '../domains/party/index.js';
import type { RealmPrincipal } from './access.js';
import { ConcurrentUpdateError } from './errors.js';
import { createExternalReference, endExternalReference, listExternalReferences } from './party-external-references.js';

/**
 * VC-2-02 use cases (api-design.md §20.1): the order of checks, when MRE is asked, and each refusal as a value (VC-X-142):
 * the repository's refusal passed on unchanged, the read's and the MRE lookup's made here.
 */
const REALM = '64b0c0ffee0000000000000a';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const reference = { id: 'r1' as ExternalReferenceId, partyId: 'p1' as PartyId } as PartyExternalReference;
const key = { system: 'MRE', mreRealmId: REALM, entityType: 'tenant', externalId: TENANT };
const refusedWith = (refusal: ExternalReferenceRefusal) => ({ kind: 'REFUSED', refusal }) as const;
const inUse: ExternalReferenceRefusal = { reason: 'REFERENCE_IN_USE', details: { partyId: 'p2' } };

const repository = (overrides: Partial<PartyExternalReferenceRepository>): PartyExternalReferenceRepository => ({
  checkClaim: () => Promise.reject(new Error('unused')),
  claim: () => Promise.reject(new Error('unused')),
  end: () => Promise.reject(new Error('unused')),
  list: () => Promise.reject(new Error('unused')),
  ...overrides,
});

describe('Party external reference use cases', () => {
  const input = { principal, authorizationHeader: 'Bearer t', partyId: 'p1', mreRealmId: REALM, externalId: TENANT };

  it('create: checks DE first, asks MRE only for a free key, then claims with the key and the actor', async () => {
    const asked: string[][] = [];
    const claims: unknown[][] = [];
    const create = createExternalReference({
      repository: repository({
        checkClaim: async () => ({ kind: 'CLAIM' }),
        claim: async (...args) => {
          claims.push(args);
          return { kind: 'CREATED', reference };
        },
      }),
      lookupMreTenant: async (...args) => {
        asked.push(args);
        return true;
      },
    });
    expect(await create(input)).toEqual({ ok: true, value: { reference, created: true } });
    expect(asked).toEqual([['Bearer t', REALM, TENANT]]);
    expect(claims).toEqual([['p1', key, { actorType: 'USER', actorId: 'anna@example.com' }]]);
  });

  it('create: a repeat or a refusal from DE never asks MRE and is passed on unchanged; an unlisted Tenant is MRE_TENANT_NOT_FOUND', async () => {
    const lookupMreTenant = async () => {
      throw new Error('MRE must not be asked');
    };
    const withCheck = (check: Awaited<ReturnType<PartyExternalReferenceRepository['checkClaim']>>) =>
      createExternalReference({ repository: repository({ checkClaim: async () => check }), lookupMreTenant })(input);
    expect(await withCheck({ kind: 'EXISTING', reference })).toEqual({ ok: true, value: { reference, created: false } });
    for (const refusal of [
      { reason: 'PARTY_NOT_FOUND', details: { partyId: 'p1' } },
      inUse,
      { reason: 'PARTY_INACTIVE', details: { partyId: 'p1' } },
    ] as const) {
      expect(await withCheck(refusedWith(refusal))).toEqual({ ok: false, refusal });
    }

    const unlisted = createExternalReference({ repository: repository({ checkClaim: async () => ({ kind: 'CLAIM' }) }), lookupMreTenant: async () => false });
    expect(await unlisted(input)).toEqual({ ok: false, refusal: { reason: 'MRE_TENANT_NOT_FOUND', details: { externalId: TENANT } } });
  });

  it('create: another Realm in the body is FORBIDDEN before anything is read; the claim re-check decides a race', async () => {
    const create = createExternalReference({ repository: repository({}), lookupMreTenant: async () => true });
    await expect(create({ ...input, mreRealmId: '64b0c0ffee0000000000000b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const raced = createExternalReference({
      repository: repository({ checkClaim: async () => ({ kind: 'CLAIM' }), claim: async () => refusedWith(inUse) }),
      lookupMreTenant: async () => true,
    });
    expect(await raced(input)).toEqual({ ok: false, refusal: inUse });
    // Lost every attempt (claimed and ended concurrently): a retryable refusal, not a server fault (review on #41).
    const contended = createExternalReference({
      repository: repository({ checkClaim: async () => ({ kind: 'CLAIM' }), claim: async () => ({ kind: 'CONTENDED' }) }),
      lookupMreTenant: async () => true,
    });
    await expect(contended(input)).rejects.toBeInstanceOf(ConcurrentUpdateError);
  });

  it('end passes its refusals on unchanged; list answers PARTY_NOT_FOUND for an unknown or foreign Party', async () => {
    const end = (outcome: Awaited<ReturnType<PartyExternalReferenceRepository['end']>>) =>
      endExternalReference({ repository: repository({ end: async () => outcome }) })({ principal, partyId: 'p1', externalReferenceId: 'r1' });
    expect(await end({ kind: 'ENDED', reference, changed: false })).toEqual({ ok: true, value: { reference, changed: false } });
    for (const refusal of [
      { reason: 'EXTERNAL_REFERENCE_NOT_FOUND', details: { externalReferenceId: 'r1' } },
      { reason: 'VERSION_CONFLICT', details: { expectedVersions: [1], currentVersion: 2 } },
    ] as const) {
      expect(await end(refusedWith(refusal))).toEqual({ ok: false, refusal });
    }
    const page = { items: [reference], page: 1, pageSize: 50, total: 1 };
    const list = (result: typeof page | undefined) =>
      listExternalReferences({ repository: repository({ list: async () => result }) })({
        principal,
        partyId: 'p1',
        filter: {},
        page: { page: 1, pageSize: 50 },
      });
    expect(await list(undefined)).toEqual({ ok: false, refusal: { reason: 'PARTY_NOT_FOUND', details: { partyId: 'p1' } } });
    expect(await list(page)).toEqual({ ok: true, value: page });
  });
});
