import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpMreClient, propertyWriteBody } from './http-mre-client.js';
import { MreClientError } from './mre-client.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './fake-mre.test-support.js';

/**
 * The property editor's MRE calls (api-design.md §37.11 rules 3 and 4, VC-X-98): `readEditableProperty` from the Realm's
 * list and `amendProperty`'s PATCH, against the fake MRE that mirrors the contract test. Synthetic values only.
 */
const A1 = '6512f0c2a1b2c3d4e5f60b01';
const A2 = '6512f0c2a1b2c3d4e5f60b02';
const B1 = '6512f0c2a1b2c3d4e5f60b11';
const ADDRESS = { street1: 'Musterweg 1', street2: 'Hinterhaus', zipCode: '10115', city: 'Berlin', state: 'BE', country: 'DE' };
const anna = () => signJwt({ account: { email: 'anna@example.com' } });

const seed = (): Record<string, unknown>[] => [
  {
    _id: A1,
    type: 'apartment',
    name: 'Wohnung A',
    description: 'Synthetisch',
    surface: 70.25,
    price: 650,
    phone: '030 0000000',
    digicode: '0000',
    address: { ...ADDRESS },
    occupantLabel: 'not read by DE',
    occupancyHistory: [{ name: 'not read by DE' }],
  },
  // A property MRE's form saved with little: no type, no address, a float artefact.
  { _id: A2, name: 'Keller', surface: 0.1 + 0.2, price: 99.99000000001 },
];
let mre: FakeMre;
let realms: FakeRealm[];
let client: HttpMreClient;

beforeAll(async () => {
  realms = [
    {
      _id: 'realm-a',
      name: 'A',
      members: [{ name: 'Anna', email: 'anna@example.com', role: 'administrator', registered: true }],
      applications: [],
      properties: seed(),
    },
    {
      _id: 'realm-b',
      name: 'B',
      members: [{ name: 'Bert', email: 'bert@example.com', role: 'administrator', registered: true }],
      applications: [],
      properties: [{ _id: B1, type: 'store', name: 'Laden B' }],
    },
  ];
  mre = await startFakeMre(realms);
  client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
});
afterAll(() => mre.close());
beforeEach(() => {
  (realms[0] as FakeRealm).properties = seed();
  mre.propertyPatches.length = 0;
});

describe('readEditableProperty (rule 4)', () => {
  it('reads the seven fields from the Realm’s list and drops phone, digicode and the occupancy unread', async () => {
    const read = await client.readEditableProperty(anna(), 'realm-a', A1);
    expect(read).toEqual({
      mrePropertyId: A1,
      type: 'apartment',
      name: 'Wohnung A',
      description: 'Synthetisch',
      surface: '70.25',
      price: '650',
      address: ADDRESS,
    });
    expect(JSON.stringify(read)).not.toMatch(/0000|not read by DE/);
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/properties', organizationid: 'realm-a' });
  });

  it('reads a missing text as "", a missing address as six empty keys, and floats to 15 significant digits (edge cases 5, 6)', async () => {
    expect(await client.readEditableProperty(anna(), 'realm-a', A2)).toEqual({
      mrePropertyId: A2,
      type: '',
      name: 'Keller',
      description: '',
      surface: '0.3',
      price: '99.99000000001',
      address: { street1: '', street2: '', zipCode: '', city: '', state: '', country: '' },
    });
  });

  it('is undefined for a property not in the Realm’s list, another Realm’s included (edge case 1)', async () => {
    expect(await client.readEditableProperty(anna(), 'realm-a', B1)).toBeUndefined();
    expect(await client.readEditableProperty(anna(), 'realm-a', '6512f0c2a1b2c3d4e5f60bff')).toBeUndefined();
  });

  it('a Realm the caller is not a member of is FORBIDDEN; a bad token UNAUTHENTICATED', async () => {
    await expect(client.readEditableProperty(anna(), 'realm-b', B1)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(client.readEditableProperty(signJwt({ account: { email: 'anna@example.com' } }, 'wrong'), 'realm-a', A1)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });
});

describe('amendProperty (rule 3)', () => {
  it('PATCHes the path and the body with _id, only the fields given, the address whole, the surface a number', async () => {
    const result = await client.amendProperty(anna(), 'realm-a', A1, { type: 'house', surface: '71.5', address: { ...ADDRESS, street2: '' } });
    expect(mre.propertyPatches).toEqual([{ _id: A1, type: 'house', surface: 71.5, address: { ...ADDRESS, street2: '' } }]);
    expect(mre.requests.at(-1)).toMatchObject({ path: `/api/v2/properties/${A1}`, organizationid: 'realm-a' });
    expect(result).toEqual({
      kind: 'ANSWERED',
      property: {
        mrePropertyId: A1,
        type: 'house',
        name: 'Wohnung A',
        description: 'Synthetisch',
        surface: '71.5',
        price: '650',
        address: { ...ADDRESS, street2: '' },
      },
    });
    // The answer's phone, digicode and occupancy never reach the result.
    expect(JSON.stringify(result)).not.toMatch(/0000|not read by DE|vacant/);
  });

  it('the body never holds realmId, phone, digicode, price or a $ key, whatever the write object carries', () => {
    const smuggled = { name: 'X', price: '1', phone: '1', digicode: '1', realmId: 'realm-b', $set: { name: 'Y' } } as never;
    expect(propertyWriteBody(A1, smuggled)).toEqual({ _id: A1, name: 'X' });
    expect(propertyWriteBody(A1, { surface: null })).toEqual({ _id: A1, surface: null });
  });

  it('refuses to build a body without a valid _id (question 10: DE always sends _id)', () => {
    expect(() => propertyWriteBody('', { name: 'X' })).toThrow(/_id/);
  });

  it('another Realm’s property under this Realm: MRE answers 500, REFUSED, nothing changes', async () => {
    expect(await client.amendProperty(anna(), 'realm-a', B1, { name: 'X' })).toEqual({ kind: 'REFUSED', status: 500 });
    expect(mre.propertyPatches).toEqual([]);
    expect(realms[1]?.properties?.[0]?.['name']).toBe('Laden B');
  });

  it('a dropped answer is NO_ANSWER although MRE saved; a refusal is REFUSED; 401 and 404 throw', async () => {
    mre.propertyFaults.push('DROP_ANSWER');
    expect(await client.amendProperty(anna(), 'realm-a', A1, { name: 'Neu' })).toMatchObject({ kind: 'NO_ANSWER' });
    expect(realms[0]?.properties?.[0]?.['name']).toBe('Neu');
    mre.propertyFaults.push('FAIL');
    expect(await client.amendProperty(anna(), 'realm-a', A1, { name: 'Neuer' })).toEqual({ kind: 'REFUSED', status: 500 });
    await expect(client.amendProperty(anna(), 'realm-b', B1, { name: 'X' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(client.amendProperty(signJwt({ account: { email: 'anna@example.com' } }, 'wrong'), 'realm-a', A1, { name: 'X' })).rejects.toBeInstanceOf(
      MreClientError,
    );
  });
});

describe('amendProperty against an answer of an unexpected shape', () => {
  async function stub(status: number, body: string): Promise<{ url: string; close: () => void }> {
    const server = createServer((_req, res) => res.writeHead(status, { 'content-type': 'application/json' }).end(body));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v2`, close: () => server.close() };
  }

  it.each([
    ['not JSON', 'nope'],
    ['another property', JSON.stringify({ _id: A2, name: 'X' })],
    ['a name that is no text', JSON.stringify({ _id: A1, name: 7 })],
  ])('%s is NO_ANSWER, so the caller reads again', async (_label, body) => {
    const server = await stub(200, body);
    try {
      const result = await new HttpMreClient({ apiBaseUrl: server.url, timeoutMs: 2000 }).amendProperty(anna(), 'realm-a', A1, { name: 'X' });
      expect(result.kind).toBe('NO_ANSWER');
    } finally {
      server.close();
    }
  });

  it('a list with a property of an unexpected shape is UNAVAILABLE, and the message holds no value of it', async () => {
    const server = await stub(200, JSON.stringify([{ _id: A1, name: 7, occupantLabel: 'Tina Mieterin' }]));
    try {
      const read = new HttpMreClient({ apiBaseUrl: server.url, timeoutMs: 2000 }).readEditableProperty(anna(), 'realm-a', A1);
      await expect(read).rejects.toMatchObject({ code: 'UNAVAILABLE' });
      await expect(read).rejects.not.toMatchObject({ message: expect.stringMatching(/Tina/) });
    } finally {
      server.close();
    }
  });
});
