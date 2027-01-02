import { describe, expect, it } from 'vitest';
import { ExactDecimal } from '../shared/index.js';
import { AccessError, type RealmPrincipal } from './access.js';
import { MreUnavailableError } from './errors.js';
import { linkPropertyReference, type LinkPropertyReferenceDeps } from './link-property-reference.js';
import { lookupOf, memoryRepository } from './property-reference.test-support.js';

const REALM = '64b0c0ffee0000000000000a';
const PROPERTY = '6512f0c2a1b2c3d4e5f60718';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const at = new Date('2026-10-19T08:00:00Z');

const input = { principal, authorizationHeader: 'Bearer a.b.c', mreRealmId: REALM, mrePropertyId: PROPERTY };
const wohnung = { mrePropertyId: PROPERTY, name: 'Wohnung 1', address: { city: 'Berlin' }, surface: ExactDecimal.of('64.5') };

/** The link's outcome; a refusal fails the test. */
async function linkedWith(deps: LinkPropertyReferenceDeps, linkInput = input) {
  const result = await linkPropertyReference(deps)(linkInput);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.value;
}

describe('linkPropertyReference', () => {
  it('creates a reference from the MRE Property, caching display data, audited as the caller', async () => {
    const repository = memoryRepository();
    const lookup = lookupOf(wohnung);
    const outcome = await linkedWith({ repository, lookupMreProperty: lookup, now: () => at });

    expect(outcome.created).toBe(true);
    expect(outcome.reference).toMatchObject({
      mreRealmId: REALM,
      mrePropertyId: PROPERTY,
      externalReferenceState: 'ACTIVE',
      displayName: 'Wohnung 1',
      cachedAddress: { city: 'Berlin' },
      lastRefreshedAt: at,
      version: 1,
    });
    expect(outcome.reference.cachedSurface?.toString()).toBe('64.5');
    expect(lookup.calls).toEqual([['Bearer a.b.c', REALM, PROPERTY]]);
    expect(repository.audits).toEqual([{ action: 'LINKED', actor: { actorType: 'USER', actorId: 'anna@example.com' } }]);
  });

  it('a repeat returns the existing reference without asking MRE — even if the Property is gone upstream', async () => {
    const repository = memoryRepository();
    await linkedWith({ repository, lookupMreProperty: lookupOf(wohnung) });
    const gone = lookupOf(undefined);
    const repeat = await linkedWith({ repository, lookupMreProperty: gone });

    expect(repeat.created).toBe(false);
    expect(repeat.reference).toBe(repository.rows[0]);
    expect(gone.calls).toEqual([]);
    expect(repository.rows).toHaveLength(1);
    expect(repository.audits).toHaveLength(1);
  });

  it('rejects a body Realm other than the verified one (403), before touching DE or MRE', async () => {
    const repository = memoryRepository();
    const lookup = lookupOf(wohnung);
    const result = linkPropertyReference({ repository, lookupMreProperty: lookup })({
      ...input,
      mreRealmId: '64b0c0ffee0000000000000b',
    });
    await expect(result).rejects.toBeInstanceOf(AccessError);
    await expect(result).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(lookup.calls).toEqual([]);
    expect(repository.rows).toEqual([]);
  });

  it('MRE does not know the Property in this Realm → MRE_PROPERTY_NOT_FOUND with Realm and id, MRE asked once, nothing written', async () => {
    const repository = memoryRepository();
    const lookup = lookupOf(undefined);
    expect(await linkPropertyReference({ repository, lookupMreProperty: lookup })(input)).toEqual({
      ok: false,
      refusal: { reason: 'MRE_PROPERTY_NOT_FOUND', details: { mreRealmId: REALM, mrePropertyId: PROPERTY } },
    });
    expect(lookup.calls).toEqual([['Bearer a.b.c', REALM, PROPERTY]]);
    expect(repository.rows).toEqual([]);
    expect(repository.audits).toEqual([]);
  });

  it.each([
    ['MRE unavailable', new MreUnavailableError('down')],
    ['MRE refuses the caller', new AccessError('FORBIDDEN', 'refused')],
  ])('%s → the error propagates, nothing written', async (_label, error) => {
    const repository = memoryRepository();
    await expect(linkPropertyReference({ repository, lookupMreProperty: lookupOf(error) })(input)).rejects.toBe(error);
    expect(repository.rows).toEqual([]);
  });
});
