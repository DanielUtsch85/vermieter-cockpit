import { describe, expect, it } from 'vitest';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { listMreTenants, mreAmount, mreDate, tenantOf } from './tenants';

/** §37.10 rules 2 and 3 (VC-X-97): MRE's tenant list read in the browser, kept as the list and the detail need it. Synthetic data. */
const A = '64b7f0c2a1b2c3d4e5f60720';
const P = '64b7f0c2a1b2c3d4e5f60730';
const EUR = (amount: string) => ({ amount, currency: 'EUR' });

/** An entry as MRE 479d0ad's `toOccupantData` answers it, with fields the cockpit must not keep. */
const entry = {
  _id: A,
  name: ' Erika Muster ',
  reference: 'M-01',
  contract: 'Wohnraum',
  beginDate: '01/03/2025',
  endDate: '28/02/2034',
  terminationDate: '',
  frequency: 'months',
  status: 'inprogress',
  guaranty: 1500,
  discount: 0,
  total: 850.005,
  legalForm: 'SARL',
  siret: '00000000000000',
  vatRatio: 0.2,
  street1: 'Musterweg 1',
  street2: '',
  zipCode: '00000',
  city: 'Musterstadt',
  country: '',
  contacts: [{ contact: 'Erika Muster', email: 'erika@example.com', phone1: '0000 1', phone2: '0000 1', phone: '0000 2' }, {}],
  properties: [
    {
      propertyId: P,
      rent: 700,
      expenses: [{ title: 'Nebenkosten', amount: 150 }],
      entryDate: '01/03/2025',
      exitDate: '28/02/2034',
      property: { name: 'Wohnung 1', phone: '0000 3', digicode: '4711', price: 999 },
    },
  ],
};

describe('mreDate', () => {
  it('a real DD/MM/YYYY day as YYYY-MM-DD; anything else null, no date computed', () => {
    expect(mreDate('29/02/2024')).toBe('2024-02-29');
    expect(mreDate('31/12/2025')).toBe('2025-12-31');
    for (const bad of ['29/02/2025', '29/02/1900', '31/04/2025', '00/01/2025', '01/13/2025', '2025-03-01', '1/3/2025', '', null, 20250301]) {
      expect(mreDate(bad)).toBeNull();
    }
    expect(mreDate('29/02/2000')).toBe('2000-02-29');
  });
});

describe('mreAmount', () => {
  it('rounds half up to the cent from the decimal text, never through float arithmetic', () => {
    expect(mreAmount(850)).toEqual(EUR('850.00'));
    expect(mreAmount(850.005)).toEqual(EUR('850.01'));
    expect(mreAmount(850.004)).toEqual(EUR('850.00'));
    expect(mreAmount(1.005)).toEqual(EUR('1.01'));
    expect(mreAmount(0.1 + 0.2)).toEqual(EUR('0.30'));
    expect(mreAmount(-12.345)).toEqual(EUR('-12.35'));
    expect(mreAmount(-0.001)).toEqual(EUR('0.00'));
    expect(mreAmount(1e-7)).toEqual(EUR('0.00'));
    expect(mreAmount(0.05)).toEqual(EUR('0.05'));
  });

  it('anything that is not a finite number, or a huge exponent form, is null', () => {
    for (const bad of ['850', null, undefined, Number.NaN, Number.POSITIVE_INFINITY, 1e21, {}]) expect(mreAmount(bad)).toBeNull();
  });
});

describe('tenantOf', () => {
  it('keeps what list and detail show; legalForm, siret, vatRatio, the copy’s phone, digicode and price are not kept', () => {
    const t = tenantOf(entry);
    expect(t).toEqual({
      id: A,
      name: 'Erika Muster',
      reference: 'M-01',
      leaseName: 'Wohnraum',
      beginDate: '2025-03-01',
      endDate: '2034-02-28',
      terminationDate: null,
      frequency: 'months',
      status: 'inprogress',
      guaranty: EUR('1500.00'),
      discount: null,
      total: EUR('850.01'),
      properties: [
        {
          id: P,
          copyName: 'Wohnung 1',
          rent: EUR('700.00'),
          expenses: [{ title: 'Nebenkosten', amount: EUR('150.00') }],
          entryDate: '2025-03-01',
          exitDate: '2034-02-28',
        },
      ],
      contacts: [{ name: 'Erika Muster', email: 'erika@example.com', phones: ['0000 1', '0000 2'] }],
      address: ['Musterweg 1', '00000 Musterstadt'],
    });
    const kept = JSON.stringify(t);
    for (const dropped of ['SARL', '00000000000000', '0.2', '0000 3', '4711', '999']) expect(kept).not.toContain(dropped);
  });

  it('a discount other than zero is kept; a guaranty of zero is none; an unknown status is null; no valid id is no entry', () => {
    expect(tenantOf({ ...entry, discount: 25, guaranty: 0, status: 'draft' })).toMatchObject({ discount: EUR('25.00'), guaranty: null, status: null });
    expect(tenantOf({ ...entry, status: 'stopped' })?.status).toBe('stopped');
    expect(tenantOf({ ...entry, _id: 'x' })).toBeUndefined();
    expect(tenantOf(null)).toBeUndefined();
    expect(tenantOf({ _id: A })).toMatchObject({ name: '', properties: [], contacts: [], address: [], total: null });
  });

  it('a property id that is no ObjectId is null', () => {
    expect(tenantOf({ ...entry, properties: [{ propertyId: 'x', property: { name: 'Garage' } }] })?.properties[0]).toMatchObject({
      id: null,
      copyName: 'Garage',
      rent: null,
    });
  });
});

describe('listMreTenants', () => {
  it('reads GET /api/v2/tenants of the Realm with the token, once; entries without an id are left out', async () => {
    const { fetch, calls } = scriptedFetch(json(200, [entry, { _id: 'not-an-object-id' }, null]));
    const tenants = await listMreTenants(countingTokens(), 'realm-1', fetch);
    expect(tenants.map((t) => t.id)).toEqual([A]);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]?.url ?? '', 'https://x').pathname).toBe('/api/v2/tenants');
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.headers.get('organizationid')).toBe('realm-1');
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
  });

  it('no partial list: an answer that is not a list is an error, never an empty list (§37.10 edge case 8)', async () => {
    const { fetch } = scriptedFetch(json(200, { tenants: [entry] }));
    await expect(listMreTenants(countingTokens(), 'realm-1', fetch)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});
