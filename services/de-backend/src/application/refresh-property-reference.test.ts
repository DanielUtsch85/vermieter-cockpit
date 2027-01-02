import { describe, expect, it } from 'vitest';
import { ExactDecimal } from '../shared/index.js';
import { AccessError, type RealmPrincipal } from './access.js';
import { MreUnavailableError } from './errors.js';
import { linkPropertyReference } from './link-property-reference.js';
import { lookupOf, memoryRepository } from './property-reference.test-support.js';
import { refreshPropertyReference, type RefreshPropertyReferenceDeps } from './refresh-property-reference.js';

const REALM = '64b0c0ffee0000000000000a';
const PROPERTY = '6512f0c2a1b2c3d4e5f60718';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const linkedAt = new Date('2026-10-19T08:00:00Z');
const refreshedAt = new Date('2026-10-20T09:00:00Z');
const wohnung = { mrePropertyId: PROPERTY, name: 'Wohnung 1', address: { city: 'Berlin' }, surface: ExactDecimal.of('64.5') };

async function linked() {
  const repository = memoryRepository();
  const result = await linkPropertyReference({ repository, lookupMreProperty: lookupOf(wohnung), now: () => linkedAt })({
    principal,
    authorizationHeader: 'Bearer a.b.c',
    mreRealmId: REALM,
    mrePropertyId: PROPERTY,
  });
  if (!result.ok) throw new Error(result.refusal.reason);
  return { repository, id: result.value.reference.id };
}

const input = (propertyReferenceId: string, caller: RealmPrincipal = principal) => ({
  principal: caller,
  authorizationHeader: 'Bearer a.b.c',
  propertyReferenceId,
});

/** The refreshed reference; a refusal fails the test. */
async function refreshedWith(deps: RefreshPropertyReferenceDeps, refreshInput: ReturnType<typeof input>) {
  const result = await refreshPropertyReference(deps)(refreshInput);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.value;
}

const notFound = (propertyReferenceId: string) => ({ ok: false, refusal: { reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId } } });

describe('refreshPropertyReference', () => {
  it('re-reads the Property with the caller token and takes over changed values, audited as the caller', async () => {
    const { repository, id } = await linked();
    const lookup = lookupOf({ ...wohnung, name: 'Wohnung 1 (EG)' });
    const refreshed = await refreshedWith({ repository, lookupMreProperty: lookup, now: () => refreshedAt }, input(id));

    expect(refreshed).toMatchObject({ displayName: 'Wohnung 1 (EG)', version: 2, lastRefreshedAt: refreshedAt });
    expect(lookup.calls).toEqual([['Bearer a.b.c', REALM, PROPERTY]]);
    expect(repository.audits.at(-1)).toEqual({ action: 'REFRESHED', actor: { actorType: 'USER', actorId: 'anna@example.com' } });
  });

  it('a Property no longer in MRE marks the reference MISSING instead of failing', async () => {
    const { repository, id } = await linked();
    const refreshed = await refreshedWith({ repository, lookupMreProperty: lookupOf(undefined), now: () => refreshedAt }, input(id));
    expect(refreshed).toMatchObject({
      externalReferenceState: 'MISSING',
      displayName: 'Wohnung 1',
      lastRefreshedAt: linkedAt,
      lastObservedAt: refreshedAt,
    });
    expect(repository.rows).toHaveLength(1);
  });

  it('takes observedAt before the MRE request, so a slow response cannot pass for a newer one', async () => {
    const { repository, id } = await linked();
    const clock = [new Date('2026-10-20T09:00:00Z'), new Date('2026-10-20T09:00:09Z')];
    const order: string[] = [];
    const lookup = async () => (order.push('lookup'), wohnung);
    const now = () => (order.push('now'), clock.shift() ?? new Date(0));
    const refreshed = await refreshedWith({ repository, lookupMreProperty: lookup, now }, input(id));
    expect(order).toEqual(['now', 'lookup']);
    expect(refreshed.lastObservedAt).toEqual(new Date('2026-10-20T09:00:00Z'));
  });

  it("another Realm's or an unknown reference is PROPERTY_REFERENCE_NOT_FOUND with the id as asked, and MRE is not asked", async () => {
    const { repository, id } = await linked();
    const lookup = lookupOf(wohnung);
    const other = { ...principal, mreRealmId: '64b0c0ffee0000000000000b' };
    const refresh = refreshPropertyReference({ repository, lookupMreProperty: lookup });
    expect(await refresh(input(id, other))).toEqual(notFound(id));
    expect(await refresh(input('ref-404'))).toEqual(notFound('ref-404'));
    expect(lookup.calls).toEqual([]);
    expect(repository.audits).toHaveLength(1);
  });

  it('gone between the read and the row lock: the repository refuses after MRE was asked, the answer names the id as asked', async () => {
    const { repository, id } = await linked();
    const lookup = lookupOf(wohnung);
    const asked = id.toUpperCase();
    // The read finds the reference under the id as asked; the repository (asked with the stored id) no longer does.
    const [row] = repository.rows.splice(0, 1);
    const racing = { ...repository, findById: async () => row };
    expect(await refreshPropertyReference({ repository: racing, lookupMreProperty: lookup })(input(asked))).toEqual(notFound(asked));
    expect(lookup.calls).toEqual([['Bearer a.b.c', REALM, PROPERTY]]);
  });

  it.each([
    ['MRE unavailable', new MreUnavailableError('down')],
    ['MRE refuses the caller', new AccessError('FORBIDDEN', 'refused')],
  ])('%s → the error propagates, the reference is unchanged', async (_label, error) => {
    const { repository, id } = await linked();
    const before = repository.rows[0];
    await expect(refreshPropertyReference({ repository, lookupMreProperty: lookupOf(error) })(input(id))).rejects.toBe(error);
    expect(repository.rows[0]).toBe(before);
    expect(repository.audits).toHaveLength(1);
  });
});
