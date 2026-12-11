import { describe, expect, it } from 'vitest';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { CLIENT_CODES } from './errors';
import { listMreTenantNames } from './tenant-names';

/** §37.9 rule 2 (VC-X-94): MRE's tenant list read in the browser; only id, name and the first property's name kept. */
const A = '64b7f0c2a1b2c3d4e5f60720';
const B = '64b7f0c2a1b2c3d4e5f60721';

describe('listMreTenantNames', () => {
  it('reads GET /api/v2/tenants of the Realm with the token; keeps id, name, first property and the count of the others', async () => {
    const { fetch, calls } = scriptedFetch(
      json(200, [
        {
          _id: A,
          name: ' Erika Muster ',
          contacts: [{ email: 'e@example.com' }],
          properties: [{ property: { name: 'Wohnung 1' } }, { property: { name: 'Garage' } }],
        },
        { _id: B, properties: [{ propertyId: 'x' }] },
        { _id: 'not-an-object-id', name: 'X' },
        null,
      ]),
    );
    const names = await listMreTenantNames(countingTokens(), 'realm-1', fetch);
    expect(names).toEqual([
      { id: A, name: 'Erika Muster', firstProperty: 'Wohnung 1', moreProperties: 1 },
      { id: B, name: '', firstProperty: null, moreProperties: 0 },
    ]);
    expect(JSON.stringify(names)).not.toContain('e@example.com');
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]?.url ?? '', 'https://x').pathname).toBe('/api/v2/tenants');
    expect(calls[0]?.headers.get('organizationid')).toBe('realm-1');
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
  });

  it('an answer that is not a list is refused', async () => {
    const { fetch } = scriptedFetch(json(200, { tenants: [] }));
    await expect(listMreTenantNames(countingTokens(), 'realm-1', fetch)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});
