import { describe, expect, it } from 'vitest';
import { REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch, type Call } from './fetch.test-support';
import { amendMreProperty, propertyConflictOf, readMreProperty, type MrePropertyDto } from './mre-property-edit';
import { USED_ROUTES } from '../gate/backend-pin';

/** The property editor's two DE routes (api-design.md §37.11 rules 4 to 6) through the API client. Synthetic data only. */

const ID = 'prop-1';
const TAG = `mp-${'a'.repeat(32)}`;
const TAG_2 = `mp-${'b'.repeat(32)}`;

function dto(overrides: Partial<MrePropertyDto> = {}): MrePropertyDto {
  return {
    mrePropertyId: ID,
    type: 'apartment',
    name: 'Musterweg 1, Whg. 2',
    description: '',
    surface: '54.5',
    price: '700',
    address: { street1: 'Musterweg 1', street2: '', zipCode: '12345', city: 'Musterstadt', state: '', country: 'Deutschland' },
    ...overrides,
  };
}

const client = (...answers: Parameters<typeof scriptedFetch>) => {
  const { fetch, calls } = scriptedFetch(...answers);
  return { de: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
};

describe('readMreProperty (§37.11 rule 4)', () => {
  it('GET with the Realm and the token; the state and the quoted ETag', async () => {
    const { de, calls } = client(json(200, dto(), { etag: `"${TAG}"` }));
    expect(await readMreProperty(de, ID)).toEqual({ property: dto(), etag: `"${TAG}"` });
    expect(calls[0]).toMatchObject({ method: 'GET', url: `/api/v1/mre-properties/${ID}` });
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
  });

  it('an answer for another property, without the ETag, or of another shape is refused, never shown', async () => {
    const { de } = client(
      json(200, dto({ mrePropertyId: 'other' }), { etag: `"${TAG}"` }),
      json(200, dto()),
      json(200, dto(), { etag: 'W/"mp-1"' }),
      json(200, { ...dto(), surface: 54.5 }, { etag: `"${TAG}"` }),
      json(200, { ...dto(), address: { street1: 'x' } }, { etag: `"${TAG}"` }),
    );
    for (let i = 0; i < 5; i += 1) await expect(readMreProperty(de, ID)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('the id is one encoded path segment', async () => {
    const { de, calls } = client(envelope(404, 'NOT_FOUND'));
    await expect(readMreProperty(de, '../x')).rejects.toMatchObject({ status: 404 });
    expect(calls[0]?.url).toBe('/api/v1/mre-properties/..%2Fx');
  });
});

describe('amendMreProperty (§37.11 rules 5 and 6)', () => {
  it('POST with If-Match, Idempotency-Key and only the changed fields; answers the new state and ETag', async () => {
    const { de, calls } = client(json(200, dto({ type: 'house' }), { etag: `"${TAG_2}"` }));
    const result = await amendMreProperty(de, ID, { ifMatch: `"${TAG}"`, idempotencyKey: 'key-1', amendment: { type: 'house' } });
    expect(result).toEqual({ property: dto({ type: 'house' }), etag: `"${TAG_2}"` });
    const call = calls[0];
    expect(call).toMatchObject({ method: 'POST', url: `/api/v1/mre-properties/${ID}/amend`, body: JSON.stringify({ type: 'house' }) });
    expect(call?.headers.get('if-match')).toBe(`"${TAG}"`);
    expect(call?.headers.get('idempotency-key')).toBe('key-1');
    expect(call?.headers.get('content-type')).toBe('application/json');
  });

  it('no answer is status 0 (outcome unknown), not repeated by the client', async () => {
    const { de, calls } = client(new TypeError('network down'));
    await expect(amendMreProperty(de, ID, { ifMatch: `"${TAG}"`, idempotencyKey: 'key-1', amendment: { name: 'Neu' } })).rejects.toMatchObject({
      status: 0,
      code: CLIENT_CODES.network,
    });
    expect(calls).toHaveLength(1);
  });

  it('a weak or unquoted entity tag is never sent', async () => {
    const { de, calls } = client();
    await expect(amendMreProperty(de, ID, { ifMatch: `W/"${TAG}"`, idempotencyKey: 'k', amendment: {} })).rejects.toThrow(TypeError);
    expect(calls).toHaveLength(0);
  });
});

describe('propertyConflictOf (§37.11 rule 5 step 6)', () => {
  const conflict = (details: Record<string, unknown>) => new ApiError(412, 'VERSION_CONFLICT', 'conflict', details);

  it('a 412 VERSION_CONFLICT of this property: MRE now and its ETag, quoted for If-Match', () => {
    expect(propertyConflictOf(conflict({ currentETag: TAG_2, current: dto({ name: 'Anders' }) }), ID)).toEqual({
      property: dto({ name: 'Anders' }),
      etag: `"${TAG_2}"`,
    });
  });

  it('anything else is no conflict state: other codes, another property, a broken tag', () => {
    expect(propertyConflictOf(new ApiError(409, 'VERSION_CONFLICT', 'x', { currentETag: TAG, current: dto() }), ID)).toBeUndefined();
    expect(propertyConflictOf(new ApiError(412, 'PRECONDITION_FAILED', 'x'), ID)).toBeUndefined();
    expect(propertyConflictOf(conflict({ currentETag: TAG, current: dto({ mrePropertyId: 'other' }) }), ID)).toBeUndefined();
    expect(propertyConflictOf(conflict({ currentETag: 'mp-1', current: dto() }), ID)).toBeUndefined();
    expect(propertyConflictOf(new Error('x'), ID)).toBeUndefined();
  });
});

describe('integration gate: the editor calls only its two routes of the pinned inventory', () => {
  it('both requests are routes of USED_ROUTES, and both routes are used; nothing goes to MRE (/api/v2)', async () => {
    const { de, calls } = client(json(200, dto(), { etag: `"${TAG}"` }), json(200, dto({ name: 'Neu' }), { etag: `"${TAG_2}"` }));
    await readMreProperty(de, ID);
    await amendMreProperty(de, ID, { ifMatch: `"${TAG}"`, idempotencyKey: 'key-1', amendment: { name: 'Neu' } });
    const routeOf = (call: Call) => {
      const path = new URL(call.url, 'https://cockpit.internal').pathname;
      const used = USED_ROUTES.find(([method, t]) => method === call.method && new RegExp(`^${t.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
      return used === undefined ? undefined : `${used[0]} ${used[1]}`;
    };
    expect(calls.map(routeOf)).toEqual(['GET /api/v1/mre-properties/:mrePropertyId', 'POST /api/v1/mre-properties/:mrePropertyId/amend']);
    expect(USED_ROUTES.filter(([, path]) => path.startsWith('/api/v1/mre-properties')).map(([m, p]) => `${m} ${p}`)).toEqual([
      'GET /api/v1/mre-properties/:mrePropertyId',
      'POST /api/v1/mre-properties/:mrePropertyId/amend',
    ]);
    expect(calls.some((call) => call.url.startsWith('/api/v2'))).toBe(false);
  });
});
