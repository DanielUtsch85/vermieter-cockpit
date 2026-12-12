import { describe, expect, it } from 'vitest';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { listMreRealmProperties, realmPropertyOf } from './properties';

/** §37.10 rules 5 and 6 (VC-X-97): MRE's property list read in the browser, kept as the list and the detail need it. Synthetic data. */
const P = '64b7f0c2a1b2c3d4e5f60730';
const T = '64b7f0c2a1b2c3d4e5f60720';
const EUR = (amount: string) => ({ amount, currency: 'EUR' });

/** An entry as MRE 479d0ad's `toProperty` answers it, with fields the cockpit must not keep. */
const entry = {
  _id: P,
  type: 'apartment',
  name: ' Wohnung 1 ',
  description: 'Zweites Obergeschoss',
  surface: 60.5,
  phone: '0000 3',
  digicode: '4711',
  address: { street1: 'Testweg 2', street2: '', zipCode: '00000', city: 'Teststadt', state: '', country: 'DE' },
  price: 700.005,
  beginDate: '01/03/2025',
  endDate: '28/02/2034',
  lastBusyDay: '28/02/2034',
  occupantLabel: ' Erika Muster ',
  available: false,
  status: 'occupied',
  location: { lat: 1 },
  occupancyHistory: [
    { id: T, name: 'Erika Muster', beginDate: '01/03/2025', endDate: '28/02/2034' },
    { id: 'kein-id', name: 'Otto Probe', beginDate: '2024-01-01', endDate: '' },
  ],
};

describe('realmPropertyOf', () => {
  it('keeps what list and detail show; phone, digicode and the rest of the answer are not kept (decision 8)', () => {
    const property = realmPropertyOf(entry);
    expect(property).toEqual({
      id: P,
      name: 'Wohnung 1',
      type: 'apartment',
      description: 'Zweites Obergeschoss',
      surface: 60.5,
      price: EUR('700.01'),
      address: ['Testweg 2', '00000 Teststadt', 'DE'],
      status: 'occupied',
      occupantLabel: 'Erika Muster',
      occupancyHistory: [
        { mreTenantId: T, name: 'Erika Muster', beginDate: '2025-03-01', endDate: '2034-02-28' },
        // An id not in MRE's form is no link; a date in another form is „–“ (edge case 5).
        { mreTenantId: null, name: 'Otto Probe', beginDate: null, endDate: null },
      ],
    });
    const kept = JSON.stringify(property);
    for (const hidden of ['4711', '0000 3', 'lat', 'lastBusyDay', 'available']) expect(kept).not.toContain(hidden);
  });

  it('an entry without a valid id is left out; missing or odd values are empty, never guessed', () => {
    for (const bad of [{}, { _id: 'x' }, { _id: P.toUpperCase() }, null, 'text']) expect(realmPropertyOf(bad)).toBeUndefined();
    expect(realmPropertyOf({ _id: P, surface: 0, status: 'busy', type: 'house', occupancyHistory: 'none' })).toEqual({
      id: P,
      name: '',
      type: 'house',
      description: '',
      surface: null,
      price: null,
      address: [],
      status: null,
      occupantLabel: '',
      occupancyHistory: [],
    });
  });
});

describe('listMreRealmProperties', () => {
  it('reads GET /api/v2/properties of the Realm with its organizationid', async () => {
    const { fetch, calls } = scriptedFetch(json(200, [entry, { _id: 'x' }]));
    const list = await listMreRealmProperties(countingTokens(), 'realm-1', fetch);
    expect(list.map((p) => p.id)).toEqual([P]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('/api/v2/properties');
    expect(calls[0]?.headers.get('organizationid')).toBe('realm-1');
  });

  it('an answer that is not a list is an error, never an empty list (edge case 8)', async () => {
    const { fetch } = scriptedFetch(json(200, { properties: [entry] }));
    await expect(listMreRealmProperties(countingTokens(), 'realm-1', fetch)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});
