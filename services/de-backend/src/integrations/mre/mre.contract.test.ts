import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { dePayment, markerIn, removalBody, storedPayments, verifyRemoved, verifyWritten, writeBody } from '../../domains/rent-reconciliation/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { HttpMreClient } from './http-mre-client.js';

/**
 * VC-0-09 — contract test against the REAL MRE landlord API of the pinned
 * baseline (479d0ad, ADR-036), started by docker-compose.yml. It pins the
 * upstream shapes and behaviours DE relies on (mre-integration.md §47.1, §21):
 * if a change of the MRE images (digest or overlay, VC-X-06) changes them, this suite fails before DE code does.
 *
 * Runs only when MRE_CONTRACT_API_URL is set (CI job compose-smoke); with
 * REQUIRE_MRE_CONTRACT=1 a missing URL is an error, so it cannot be skipped there.
 *
 * The suite creates accounts, Realms and properties: never point
 * MRE_CONTRACT_API_URL at a shared or production MRE — only at a throwaway stack.
 */
const apiUrl = process.env['MRE_CONTRACT_API_URL'];
if (apiUrl === undefined && process.env['REQUIRE_MRE_CONTRACT'] === '1') {
  throw new Error('MRE_CONTRACT_API_URL must be set when REQUIRE_MRE_CONTRACT=1');
}

/** Fields of an MRE Property that DE reads (PropertyReference cache, data-model.md §9). */
const propertyContract = z.object({
  _id: z.string().regex(/^[0-9a-f]{24}$/),
  name: z.string(),
  surface: z.number().optional(),
  address: z
    .object({
      street1: z.string().optional(),
      zipCode: z.string().optional(),
      city: z.string().optional(),
      country: z.string().optional(),
    })
    .optional(),
});

const realmContract = z.object({
  _id: z.string().regex(/^[0-9a-f]{24}$/),
  name: z.string(),
  members: z.array(z.object({ email: z.string(), role: z.enum(['administrator', 'renter']) })),
});

describe.skipIf(apiUrl === undefined)('MRE landlord API contract (pinned baseline)', () => {
  const base = apiUrl ?? '';
  const run = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const email = `contract-${run}@example.com`;
  const password = `Contract-${run}`;
  let realmA = '';
  let realmB = '';

  async function call(path: string, init: { method?: string; token?: string; realm?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (init.token !== undefined) headers['authorization'] = `Bearer ${init.token}`;
    if (init.realm !== undefined) headers['organizationid'] = init.realm;
    const res = await fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const text = await res.text();
    let json: unknown;
    try {
      json = text === '' ? undefined : JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json };
  }

  /** Access tokens live 30 s; fetch a fresh one per step. */
  async function token(): Promise<string> {
    const { status, json } = await call('/authenticator/landlord/signin', { method: 'POST', body: { email, password } });
    expect(status).toBe(200);
    return z.object({ accessToken: z.string() }).parse(json).accessToken;
  }

  const realmBody = (name: string) => ({
    name,
    currency: 'EUR',
    locale: 'de-DE',
    members: [{ name: 'Contract', email, role: 'administrator', registered: true }],
  });

  beforeAll(async () => {
    const signup = await call('/authenticator/landlord/signup', {
      method: 'POST',
      body: { firstname: 'Contract', lastname: 'Test', email, password },
    });
    expect(signup.status).toBe(201);
    const t = await token();
    realmA = realmContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`A ${run}`) })).json)._id;
    realmB = realmContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`B ${run}`) })).json)._id;
  });

  it('access token: HS256 JWT with { account: { email } }, no role, 30 s lifetime', async () => {
    const [headerPart = '', payloadPart = ''] = (await token()).split('.');
    const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());
    const header = decode(headerPart);
    const payload = decode(payloadPart);
    expect(header).toMatchObject({ alg: 'HS256' });
    expect(payload.account.email).toBe(email);
    expect(payload.account.role).toBeUndefined();
    expect(payload.account.password).toBeUndefined();
    expect(payload.exp - payload.iat).toBe(30);
  });

  it("GET /realms lists exactly the caller's Realms with member roles (what HttpMreClient reads)", async () => {
    const { status, json } = await call('/realms', { token: await token() });
    expect(status).toBe(200);
    const realms = z.array(realmContract).parse(json);
    expect(realms.map((r) => r._id).sort()).toEqual([realmA, realmB].sort());
    expect(realms[0]?.members).toContainEqual({ email, role: 'administrator' });

    const viaClient = await new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 }).listRealms(await token());
    expect(viaClient.find((r) => r.mreRealmId === realmA)?.members).toEqual([{ email, role: 'administrator' }]);
  });

  it('a forged token is rejected with 401', async () => {
    const [h, p] = (await token()).split('.');
    expect((await call('/realms', { token: `${h}.${p}.forged-signature` })).status).toBe(401);
  });

  describe('properties (needed for PropertyReference link/refresh, VC-1-01/02)', () => {
    let propertyId = '';

    beforeAll(async () => {
      const { status, json } = await call('/properties', {
        method: 'POST',
        token: await token(),
        realm: realmA,
        body: {
          type: 'apartment',
          name: 'Wohnung 1',
          surface: 64.5,
          address: { street1: 'Musterstraße 1', zipCode: '10115', city: 'Berlin', country: 'DE' },
        },
      });
      expect(status).toBe(200);
      propertyId = propertyContract.parse(json)._id;
    });

    it('GET /properties/:id returns the fields DE caches', async () => {
      const { status, json } = await call(`/properties/${propertyId}`, { token: await token(), realm: realmA });
      expect(status).toBe(200);
      expect(propertyContract.parse(json)).toMatchObject({
        _id: propertyId,
        name: 'Wohnung 1',
        surface: 64.5,
        address: { street1: 'Musterstraße 1', zipCode: '10115', city: 'Berlin', country: 'DE' },
      });
    });

    it("GET /properties lists the Realm's properties", async () => {
      const { status, json } = await call('/properties', { token: await token(), realm: realmA });
      expect(status).toBe(200);
      expect(
        z
          .array(propertyContract)
          .parse(json)
          .map((p) => p._id),
      ).toContain(propertyId);
    });

    it('Realm isolation: the property is not visible in another Realm of the same user', async () => {
      const list = await call('/properties', { token: await token(), realm: realmB });
      expect(list.status).toBe(200);
      expect(
        z
          .array(propertyContract)
          .parse(list.json)
          .map((p) => p._id),
      ).not.toContain(propertyId);
    });

    it('HttpMreClient.listProperties (used by link, VC-1-01) finds the property only in its Realm', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const inA = await client.listProperties(await token(), realmA);
      expect(inA.find((p) => p.mrePropertyId === propertyId)?.surface?.toString()).toBe('64.5');
      expect(inA.find((p) => p.mrePropertyId === propertyId)).toMatchObject({
        mrePropertyId: propertyId,
        name: 'Wohnung 1',
        address: { street1: 'Musterstraße 1', zipCode: '10115', city: 'Berlin', country: 'DE' },
      });
      const inB = await client.listProperties(await token(), realmB);
      expect(inB.map((p) => p.mrePropertyId)).not.toContain(propertyId);
    });

    // Pinned quirk: MRE does not answer 404 for an unknown or foreign-Realm id on
    // GET /properties/:id — the handler fails on the missing document. DE must not
    // treat this status as "not found"; resolve existence via GET /properties.
    it('quirk: GET /properties/:id for a foreign-Realm id is a server error, not 404', async () => {
      const { status } = await call(`/properties/${propertyId}`, { token: await token(), realm: realmB });
      expect(status).toBe(500);
    });

    it('a missing organizationid header is answered with 404', async () => {
      expect((await call(`/properties/${propertyId}`, { token: await token() })).status).toBe(404);
    });
  });

  // api-design §37.11 rule 2 (VC-X-98, VC-X-91): the first MRE write of way C gets its contract test before any code
  // uses it (ADR-046 point 5 and the addendum to its amendment). Each case restores what it changed, and `afterEach`
  // puts the seed back whatever a case left.
  describe('PATCH /properties/:id (the property editor, api-design §37.11 rule 2, VC-X-98): pinned before any code uses it', () => {
    const editableContract = z.object({
      _id: z.string().regex(/^[0-9a-f]{24}$/),
      type: z.string().optional(),
      name: z.string(),
      description: z.string().optional(),
      surface: z.number().optional(),
      price: z.number().optional(),
      phone: z.string().optional(),
      digicode: z.string().optional(),
      address: z
        .object({
          street1: z.string().optional(),
          street2: z.string().optional(),
          zipCode: z.string().optional(),
          city: z.string().optional(),
          state: z.string().optional(),
          country: z.string().optional(),
        })
        .strict()
        .optional(),
    });
    const seed = {
      type: 'apartment',
      name: 'Editor A',
      description: 'Erdgeschoss links',
      surface: 70.25,
      price: 650,
      phone: '030 0000000',
      digicode: '0000',
      address: { street1: 'Teststraße 3', street2: 'Hinterhaus', zipCode: '10115', city: 'Berlin', state: 'BE', country: 'DE' },
    };
    let idA = '';
    let idA2 = '';
    let idB = '';

    const create = async (realm: string, body: object) => {
      const { status, json } = await call('/properties', { method: 'POST', token: await token(), realm, body });
      expect(status).toBe(200);
      return editableContract.parse(json)._id;
    };
    const patch = async (realm: string, id: string, body: object) => call(`/properties/${id}`, { method: 'PATCH', token: await token(), realm, body });
    /** The fields of every property of the Realm, by id: what a PATCH may change. */
    const stored = async (realm: string) => {
      const { status, json } = await call('/properties', { token: await token(), realm });
      expect(status).toBe(200);
      return Object.fromEntries(
        z
          .array(editableContract.passthrough())
          .parse(json)
          .map((p) => {
            const { _id, type, name, description, surface, price, phone, digicode, address } = p;
            return [_id, { type, name, description, surface, price, phone, digicode, address }];
          }),
      );
    };
    const both = async () => ({ a: await stored(realmA), b: await stored(realmB) });
    const restore = async () => {
      const { status } = await patch(realmA, idA, { _id: idA, ...seed });
      expect(status).toBe(200);
    };

    beforeAll(async () => {
      idA = await create(realmA, seed);
      idA2 = await create(realmA, { type: 'garage', name: 'Editor A2', surface: 15, price: 80 });
      idB = await create(realmB, { type: 'office', name: 'Editor B', surface: 40, price: 900 });
      expect((await stored(realmA))[idA]).toEqual(seed);
    });
    // Review hint on #479: every case leaves the seed behind, also when it fails half-way (PR (2), VC-X-98).
    afterEach(restore);

    it('case 1: { _id, type: "house" } → 200; the answer and the list show house, every other field unchanged', async () => {
      const before = await both();
      const { status, json } = await patch(realmA, idA, { _id: idA, type: 'house' });
      expect(status).toBe(200);
      expect(editableContract.passthrough().parse(json)).toMatchObject({ _id: idA, type: 'house' });
      const after = await both();
      expect(after.a[idA]).toEqual({ ...seed, type: 'house' });
      expect(after.a[idA2]).toEqual(before.a[idA2]);
      expect(after.b).toEqual(before.b);
    });

    it('case 2: name, description, surface and a whole address → each as sent; type, price, phone and digicode unchanged', async () => {
      const address = { street1: 'Neue Straße 9', street2: 'Vorderhaus', zipCode: '20095', city: 'Hamburg', state: 'HH', country: 'DE' };
      const { status } = await patch(realmA, idA, { _id: idA, name: 'Editor A neu', description: '', surface: 71.5, address });
      expect(status).toBe(200);
      expect((await stored(realmA))[idA]).toEqual({ ...seed, name: 'Editor A neu', description: '', surface: 71.5, address });
    });

    it('case 3: an address without street2 is set as a whole: the stored address has no street2', async () => {
      const { street2: _dropped, ...partial } = seed.address;
      const { status } = await patch(realmA, idA, { _id: idA, address: partial });
      expect(status).toBe(200);
      expect((await stored(realmA))[idA]?.address).toEqual(partial);
      await restore();
      expect((await stored(realmA))[idA]).toEqual(seed);
    });

    it('case 4: a property of another Realm of the same account → 500, nothing changes in either Realm', async () => {
      const before = await both();
      expect((await patch(realmB, idA, { _id: idA, name: 'Fremd' })).status).toBe(500);
      expect((await patch(realmA, idB, { _id: idB, name: 'Fremd' })).status).toBe(500);
      expect(await both()).toEqual(before);
    });

    it('case 5: an unknown id → 500, nothing in the Realm changes', async () => {
      const before = await both();
      const unknown = '000000000000000000000000';
      expect((await patch(realmA, unknown, { _id: unknown, name: 'Unbekannt' })).status).toBe(500);
      expect(await both()).toEqual(before);
    });

    // §37.11 question 10 (Entscheidung des Projektinhabers, 2026-12-13): DE always sends _id. This case pins what MRE
    // does without it. A change in the same Realm would be point 8 of #400; a change in another Realm stops the write path.
    it('case 6: a body without _id → 500, and no property of either Realm changes', async () => {
      const before = await both();
      expect((await patch(realmA, idA, { type: 'house', name: 'Ohne _id' })).status).toBe(500);
      expect(await both()).toEqual(before);
    });

    it('case 7: realmId in the body is dropped by the overlay; a top-level $set is 422', async () => {
      const before = await both();
      const moved = await patch(realmA, idA, { _id: idA, realmId: realmB, name: 'Editor A realmId' });
      expect(moved.status).toBe(200);
      const after = await both();
      expect(after.a[idA]).toEqual({ ...seed, name: 'Editor A realmId' });
      expect(after.b).toEqual(before.b);
      await restore();
      const operator = await patch(realmA, idA, { _id: idA, $set: { name: 'Operator' } });
      expect(operator.status).toBe(422);
      expect(await both()).toEqual(before);
    });

    it('case 8: the answer carries the fields DE keeps and those it drops unread (phone, digicode, occupantLabel, occupancyHistory)', async () => {
      const { status, json } = await patch(realmA, idA, { _id: idA, name: seed.name });
      expect(status).toBe(200);
      const answer = z.record(z.string(), z.unknown()).parse(json);
      expect(Object.keys(answer)).toEqual(
        expect.arrayContaining(['_id', 'type', 'name', 'description', 'surface', 'price', 'address', 'phone', 'digicode', 'occupantLabel', 'occupancyHistory']),
      );
      expect(editableContract.passthrough().parse(answer)).toMatchObject({ _id: idA, ...seed });
    });

    // Code PR (2) (VC-X-98): DE's own client against the image, so its body and its drop are tested against reality.
    it("DE's client: amendProperty sends _id and the fields, readEditableProperty reads them back without phone or digicode", async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const result = await client.amendProperty(await token(), realmA, idA, { type: 'house', surface: '71.5', address: { ...seed.address, street2: '' } });
      expect(result).toMatchObject({ kind: 'ANSWERED', property: { mrePropertyId: idA, type: 'house', surface: '71.5', price: '650' } });
      const read = await client.readEditableProperty(await token(), realmA, idA);
      expect(read).toEqual({
        mrePropertyId: idA,
        type: 'house',
        name: seed.name,
        description: seed.description,
        surface: '71.5',
        price: '650',
        address: { ...seed.address, street2: '' },
      });
      expect(JSON.stringify([result, read])).not.toMatch(/030 0000000|"0000"/);
      expect((await stored(realmA))[idA]).toMatchObject({ phone: seed.phone, digicode: seed.digicode, price: seed.price });
      // Another Realm's property under this Realm is not in its list, and MRE refuses the PATCH with 500.
      expect(await client.readEditableProperty(await token(), realmA, idB)).toBeUndefined();
      expect(await client.amendProperty(await token(), realmA, idB, { name: 'Fremd' })).toEqual({ kind: 'REFUSED', status: 500 });
    });
  });

  describe('tenants (needed for the Party external reference, VC-2-02)', () => {
    let tenantId = '';

    beforeAll(async () => {
      const { status, json } = await call('/tenants', { method: 'POST', token: await token(), realm: realmA, body: { name: 'Mieterin Contract' } });
      expect(status).toBe(200);
      tenantId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(json)._id;
    });

    it("GET /tenants lists the Realm's Tenants by _id and ignores a filter: every Tenant comes back (mre-integration.md §20.1)", async () => {
      const { status, json } = await call('/tenants?_id=000000000000000000000000', { token: await token(), realm: realmA });
      expect(status).toBe(200);
      expect(
        z
          .array(z.object({ _id: z.string() }).passthrough())
          .parse(json)
          .map((t) => t._id),
      ).toContain(tenantId);
    });

    it('HttpMreClient.listTenantIds (used by the reference check) finds the Tenant only in its Realm', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const inA = await client.listTenantIds(await token(), realmA);
      expect(inA).toContain(tenantId);
      // A valid but unknown id in a Realm WITH Tenants is not in the list: DE answers 404 (§20.1).
      expect(inA).not.toContain('000000000000000000000000');
      expect(await client.listTenantIds(await token(), realmB)).not.toContain(tenantId);
    });

    // Pinned quirk, as for properties: GET /tenants/:id answers no 404 for an unknown id.
    it('quirk: GET /tenants/:id for an unknown id is not a 404', async () => {
      const { status } = await call('/tenants/000000000000000000000000', { token: await token(), realm: realmA });
      expect(status).not.toBe(404);
      expect(status).toBeGreaterThanOrEqual(500);
    });
  });

  describe("a Tenant's deposit fields (needed for the SecurityDeposit, VC-5-01)", () => {
    let withGuaranty = '';
    let withoutGuaranty = '';

    beforeAll(async () => {
      const id = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) });
      const a = await call('/tenants', { method: 'POST', token: await token(), realm: realmA, body: { name: 'Mieter Kaution', guaranty: 1500.5 } });
      expect(a.status).toBe(200);
      withGuaranty = id.parse(a.json)._id;
      const b = await call('/tenants', { method: 'POST', token: await token(), realm: realmA, body: { name: 'Mieter ohne Kaution' } });
      expect(b.status).toBe(200);
      withoutGuaranty = id.parse(b.json)._id;
    });

    it('HttpMreClient.readTenantDeposit reads guaranty from the Tenant list; an unset payback is null (P5-D1/D7)', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const deposit = await client.readTenantDeposit(await token(), realmA, withGuaranty);
      expect(deposit?.guaranty?.toJSON()).toEqual({ amount: '1500.50', currency: 'EUR' });
      expect(deposit?.guarantyPayback).toBeNull();
    });

    it("a Tenant without guaranty (MRE's default 0) has none; an unknown id and another Realm's Tenant are undefined", async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect((await client.readTenantDeposit(await token(), realmA, withoutGuaranty))?.guaranty).toBeNull();
      expect(await client.readTenantDeposit(await token(), realmA, '000000000000000000000000')).toBeUndefined();
      expect(await client.readTenantDeposit(await token(), realmB, withGuaranty)).toBeUndefined();
    });
  });

  describe("a Tenant's lease in the list (needed for the rent split proposal, #126, api-design §37.6)", () => {
    let tenantId = '';
    let propertyId = '';

    beforeAll(async () => {
      const t = await token();
      const property = await call('/properties', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: { type: 'apartment', name: 'Wohnung Aufteilung', price: 650 },
      });
      expect(property.status).toBe(200);
      propertyId = propertyContract.parse(property.json)._id;
      // Rent 650 and charges 150 from the lease start: computeRent's preTaxAmounts and charges (tasks/1_base.js).
      const { status, json } = await call('/tenants', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: {
          name: 'Mieter Aufteilung',
          beginDate: '01/01/2027',
          endDate: '31/12/2027',
          properties: [{ propertyId, rent: 650, expenses: [{ title: 'Nebenkosten', amount: 150, beginDate: '01/01/2027', endDate: '31/12/2027' }] }],
        },
      });
      expect(status).toBe(200);
      tenantId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(json)._id;
    });

    it('GET /tenants drops the stored rents[] but keeps the properties with rent, dates (DD/MM/YYYY) and expenses; toRentData has no separate charges', async () => {
      const { status, json } = await call('/tenants', { token: await token(), realm: realmA });
      expect(status).toBe(200);
      const tenant = z
        .array(z.object({ _id: z.string() }).passthrough())
        .parse(json)
        .find((t) => t._id === tenantId);
      // toOccupantData: `delete occupant.rents` (review of #138's first CI run).
      expect(tenant).not.toHaveProperty('rents');
      // §37.9: the cockpit labels a row with the Tenant's `name` and the `name` of its first property's record,
      // read in the browser only (webapps/cockpit/src/api/tenant-names.ts); the DE backend never reads either.
      expect(tenant).toMatchObject({ name: 'Mieter Aufteilung', properties: [{ property: expect.objectContaining({ name: 'Wohnung Aufteilung' }) }] });
      expect(tenant).toMatchObject({
        frequency: 'months',
        properties: [
          {
            // #368: the populated record's `_id` is the MRE property id, an ObjectId.
            property: expect.objectContaining({ _id: propertyId }),
            rent: 650,
            entryDate: '01/01/2027',
            exitDate: '31/12/2027',
            expenses: [expect.objectContaining({ amount: 150, beginDate: '01/01/2027', endDate: '31/12/2027' })],
          },
        ],
      });
      const single = await call(`/rents/tenant/${tenantId}/2027020100`, { token: await token(), realm: realmA });
      expect(Object.keys(z.object({}).passthrough().parse(single.json))).not.toContain('charges');
    });

    it('HttpMreClient.readRentBreakdown reads the term of its Tenant and Realm only', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const breakdown = await client.readRentBreakdown(await token(), realmA, tenantId, '2027020100');
      expect([breakdown?.rent.amount, breakdown?.charges.amount, breakdown?.due.amount]).toEqual(['650.00', '150.00', '800.00']);
      expect(breakdown?.mrePropertyIds).toEqual([propertyId]);
      expect(await client.readRentBreakdown(await token(), realmA, tenantId, '2028010100')).toBeUndefined();
      expect(await client.readRentBreakdown(await token(), realmB, tenantId, '2027020100')).toBeUndefined();
    });
  });

  describe('rent terms (needed for the rent reconciliation, VC-4-01)', () => {
    let tenantId = '';

    beforeAll(async () => {
      const t = await token();
      const property = await call('/properties', { method: 'POST', token: t, realm: realmA, body: { type: 'apartment', name: 'Wohnung Miete', price: 800 } });
      expect(property.status).toBe(200);
      const propertyId = propertyContract.parse(property.json)._id;
      // A Tenant with a lease from 01/01/2027 to 31/12/2027: MRE generates its monthly rent terms (`Contract.create`).
      const { status, json } = await call('/tenants', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: { name: 'Mieter Miete', beginDate: '01/01/2027', endDate: '31/12/2027', properties: [{ propertyId, rent: 800, expenses: [] }] },
      });
      expect(status).toBe(200);
      tenantId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(json)._id;
    });

    it('GET /rents/tenant/:id/:term returns the term with its key as a number', async () => {
      const { status, json } = await call(`/rents/tenant/${tenantId}/2027010100`, { token: await token(), realm: realmA });
      expect(status).toBe(200);
      expect(z.object({ term: z.number() }).parse(json).term).toBe(2027010100);
    });

    it('an unknown term, an unknown Tenant and a Tenant of another Realm are all 404 (api-design.md §37.1)', async () => {
      const t = await token();
      expect((await call(`/rents/tenant/${tenantId}/2028010100`, { token: t, realm: realmA })).status).toBe(404);
      expect((await call('/rents/tenant/000000000000000000000000/2027010100', { token: t, realm: realmA })).status).toBe(404);
      expect((await call(`/rents/tenant/${tenantId}/2027010100`, { token: t, realm: realmB })).status).toBe(404);
    });

    it('HttpMreClient.rentTermExists (used by the manual match) finds the term only for its Tenant and Realm', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect(await client.rentTermExists(await token(), realmA, tenantId, '2027010100')).toBe(true);
      expect(await client.rentTermExists(await token(), realmA, tenantId, '2027120100')).toBe(true);
      expect(await client.rentTermExists(await token(), realmA, tenantId, '2028010100')).toBe(false);
      expect(await client.rentTermExists(await token(), realmB, tenantId, '2027010100')).toBe(false);
    });

    it('the term carries totalWithoutBalanceAmount and payments; a payment written through MRE comes back with date, amount, type and reference (VC-4-02)', async () => {
      const t = await token();
      const raw = await call(`/rents/tenant/${tenantId}/2027030100`, { token: t, realm: realmA });
      expect(raw.status).toBe(200);
      expect(z.object({ totalWithoutBalanceAmount: z.number(), payments: z.array(z.unknown()) }).parse(raw.json)).toMatchObject({
        totalWithoutBalanceAmount: 800,
        payments: [],
      });
      // MRE's own form writes a payment this way (PaymentTabs.js): the Tenant in the body's _id (review on #75).
      const paid = await call('/rents/payment/' + tenantId + '/2027030100', {
        method: 'PATCH',
        token: t,
        realm: realmA,
        body: { _id: tenantId, payments: [{ date: '05/03/2027', amount: 800, type: 'transfer', reference: 'DE-RPR-contract' }] },
      });
      expect(paid.status).toBe(200);
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect(await client.readRentTerm(await token(), realmA, tenantId, '2027030100')).toEqual({
        amountDue: Money.of('800.00', 'EUR'),
        payments: [{ date: '2027-03-05', amount: Money.of('800.00', 'EUR'), type: 'transfer', reference: 'DE-RPR-contract' }],
      });
      expect(await client.readRentTerm(await token(), realmA, tenantId, '2028010100')).toBeUndefined();
    });

    it("GET /rents/:year/:month lists the Tenant's rent of that month with _id, term and totalWithoutBalanceAmount; another Realm's month does not (VC-4-03)", async () => {
      const { status, json } = await call('/rents/2027/04', { token: await token(), realm: realmA });
      expect(status).toBe(200);
      const rents = z
        .object({ rents: z.array(z.object({ _id: z.string(), term: z.number(), totalWithoutBalanceAmount: z.number() }).passthrough()) })
        .parse(json).rents;
      expect(rents.find((r) => r._id === tenantId)).toMatchObject({ term: 2027040100, totalWithoutBalanceAmount: 800 });
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      // `mre` depends on today's date for a 2027 term; the §37.9 block below pins it on terms that do not.
      expect(await client.listRentTerms(await token(), realmA, 2027, 4)).toContainEqual(
        expect.objectContaining({ mreTenantId: tenantId, term: '2027040100', amountDue: Money.of('800.00', 'EUR') }),
      );
      expect((await client.listRentTerms(await token(), realmB, 2027, 4)).map((r) => r.mreTenantId)).not.toContain(tenantId);
    });

    it("PATCH /rents/payment/:id/:term replaces the settlement: DE's payment next to an existing one, the promo and description kept; without _id or for another Realm a 500 and no change (VC-4-04)", async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const term = '2027050100';
      // MRE's own form first: a cash payment, a settlement discount and a description (no VAT).
      const seeded = await call(`/rents/payment/${tenantId}/${term}`, {
        method: 'PATCH',
        token: await token(),
        realm: realmA,
        body: {
          _id: tenantId,
          payments: [{ date: '02/05/2027', amount: 100, type: 'cash', reference: '', description: 'Bar' }],
          promo: 10,
          notepromo: 'Rabatt',
          description: 'Mai',
        },
      });
      expect(seeded.status).toBe(200);
      const read = await client.readRentTermForWriteBack(await token(), realmA, tenantId, term);
      expect(read).toMatchObject({ mreTenantId: tenantId, term, vatRatio: 0, promo: 10, notepromo: 'Rabatt\n', extracharge: 0, description: 'Mai' });
      if (read === undefined) throw new Error('term not read');
      expect(storedPayments(read.payments)).toEqual([{ date: '02/05/2027', amount: 100, type: 'cash', reference: '', description: 'Bar' }]);
      const payment = dePayment('0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b', Money.of('700.10', 'EUR'), '2027-05-03' as BusinessDate);
      const written = await client.writeRentTermPayments(await token(), realmA, tenantId, term, writeBody(read, payment));
      expect(written.kind).toBe('ANSWERED');
      if (written.kind !== 'ANSWERED') throw new Error(written.kind);
      expect(verifyWritten(read, written.term, payment)).toBe('OK');
      const after = await client.readRentTermForWriteBack(await token(), realmA, tenantId, term);
      if (after === undefined) throw new Error('term not read');
      expect(verifyWritten(read, after, payment)).toBe('OK');
      expect(markerIn(after, payment)).toBe('PRESENT');
      // Quirk: the Tenant comes from the body's _id; without it findOne finds nothing and MRE answers 500 (review on #75).
      const withoutId = await call(`/rents/payment/${tenantId}/${term}`, { method: 'PATCH', token: await token(), realm: realmA, body: { payments: [] } });
      expect(withoutId.status).toBe(500);
      // The same user's other Realm: the Tenant is not found there either.
      expect(await client.writeRentTermPayments(await token(), realmB, tenantId, term, { ...writeBody(read, payment), payments: [] })).toEqual({
        kind: 'REFUSED',
        status: 500,
      });
      expect(await client.readRentTermForWriteBack(await token(), realmA, tenantId, term)).toEqual(after);
      // Restore the term as MRE's form left it.
      const restored = await client.writeRentTermPayments(await token(), realmA, tenantId, term, {
        ...writeBody(read, payment),
        payments: storedPayments(read.payments),
      });
      expect(restored.kind === 'ANSWERED' && markerIn(restored.term, payment)).toBe('ABSENT');
    });

    it("the removal PATCH removes only DE's payment: the existing one, the promo and the description kept (VC-4-05)", async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const term = '2027060100';
      const payment = dePayment('1b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b', Money.of('650.00', 'EUR'), '2027-06-03' as BusinessDate);
      const seeded = await call(`/rents/payment/${tenantId}/${term}`, {
        method: 'PATCH',
        token: await token(),
        realm: realmA,
        body: {
          _id: tenantId,
          payments: [{ date: '01/06/2027', amount: 150, type: 'cash', reference: '', description: 'Bar' }, payment],
          promo: 5,
          notepromo: 'Rabatt',
          description: 'Juni',
        },
      });
      expect(seeded.status).toBe(200);
      const read = await client.readRentTermForWriteBack(await token(), realmA, tenantId, term);
      if (read === undefined) throw new Error('term not read');
      expect(markerIn(read, payment)).toBe('PRESENT');
      const removed = await client.writeRentTermPayments(await token(), realmA, tenantId, term, removalBody(read, payment));
      if (removed.kind !== 'ANSWERED') throw new Error(removed.kind);
      expect(verifyRemoved(read, removed.term, payment)).toBe('OK');
      const after = await client.readRentTermForWriteBack(await token(), realmA, tenantId, term);
      if (after === undefined) throw new Error('term not read');
      expect(verifyRemoved(read, after, payment)).toBe('OK');
      expect(storedPayments(after.payments)).toEqual([{ date: '01/06/2027', amount: 150, type: 'cash', reference: '', description: 'Bar' }]);
      expect(after).toMatchObject({ promo: 5, notepromo: 'Rabatt\n', description: 'Juni' });
    });
  });

  describe("the month read for the rents month view (§37.9, VC-X-94): MRE's status, totalAmount, balance and payment", () => {
    // Terms in 2025 are always at or before the current month and terms in 2099 always after it, whatever day the
    // suite runs, so MRE's date-dependent `status` is pinned without a clock.
    let pastId = '';
    let futureId = '';

    beforeAll(async () => {
      const t = await token();
      const property = await call('/properties', { method: 'POST', token: t, realm: realmA, body: { type: 'apartment', name: 'Wohnung Monat', price: 800 } });
      expect(property.status).toBe(200);
      const propertyId = propertyContract.parse(property.json)._id;
      const tenant = async (name: string, beginDate: string, endDate: string) => {
        const { status, json } = await call('/tenants', {
          method: 'POST',
          token: t,
          realm: realmA,
          body: { name, beginDate, endDate, properties: [{ propertyId, rent: 800, expenses: [] }] },
        });
        expect(status).toBe(200);
        return z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(json)._id;
      };
      pastId = await tenant('Mieter Vergangen', '01/01/2025', '31/03/2025');
      futureId = await tenant('Mieter Zukunft', '01/01/2099', '31/01/2099');
      // 1000.00 paid on January's 800.00: February starts with a credit (balance < 0) and has no payment of its own.
      const paid = await call(`/rents/payment/${pastId}/2025010100`, {
        method: 'PATCH',
        token: t,
        realm: realmA,
        body: { _id: pastId, payments: [{ date: '03/01/2025', amount: 1000, type: 'transfer', reference: 'contract-month' }] },
      });
      expect(paid.status).toBe(200);
    });

    const raw = async (year: number, month: number, tenantId: string) => {
      const { status, json } = await call(`/rents/${year}/${String(month).padStart(2, '0')}`, { token: await token(), realm: realmA });
      expect(status).toBe(200);
      const rents = z.object({ rents: z.array(z.object({ _id: z.string() }).passthrough()) }).parse(json).rents;
      return rents.find((r) => r._id === tenantId);
    };
    const eur = (amount: string) => Money.of(amount, 'EUR');

    it("status '' for a term after the current month, with totalAmount, balance and payment still sent; read as NOT_DUE", async () => {
      expect(await raw(2099, 1, futureId)).toMatchObject({ status: '', totalAmount: 800, balance: 0, payment: 0, totalWithoutBalanceAmount: 800 });
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect((await client.listRentTerms(await token(), realmA, 2099, 1)).find((r) => r.mreTenantId === futureId)).toEqual({
        mreTenantId: futureId,
        term: '2099010100',
        amountDue: eur('800.00'),
        mre: { state: 'NOT_DUE', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('0.00') },
      });
    });

    it('a term paid in full is paid; the next term carries the credit (balance < 0) with an empty payments[]; the one after carries a debit', async () => {
      expect(await raw(2025, 1, pastId)).toMatchObject({ status: 'paid', totalAmount: 800, balance: 0, payment: 1000 });
      expect(await raw(2025, 2, pastId)).toMatchObject({ status: 'notpaid', totalAmount: 600, balance: -200, payment: 0, payments: [] });
      expect(await raw(2025, 3, pastId)).toMatchObject({ status: 'notpaid', totalAmount: 1400, balance: 600, payment: 0 });
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const read = async (month: number) => (await client.listRentTerms(await token(), realmA, 2025, month)).find((r) => r.mreTenantId === pastId)?.mre;
      expect(await read(1)).toEqual({ state: 'PAID', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('1000.00') });
      expect(await read(2)).toEqual({ state: 'NOT_PAID', totalAmount: eur('600.00'), balance: eur('-200.00'), payment: eur('0.00') });
      expect(await read(3)).toEqual({ state: 'NOT_PAID', totalAmount: eur('1400.00'), balance: eur('600.00'), payment: eur('0.00') });
    });

    it('a part payment is partiallypaid and read as PARTIALLY_PAID', async () => {
      const paid = await call(`/rents/payment/${pastId}/2025030100`, {
        method: 'PATCH',
        token: await token(),
        realm: realmA,
        body: { _id: pastId, payments: [{ date: '03/03/2025', amount: 100, type: 'transfer', reference: 'contract-month' }] },
      });
      expect(paid.status).toBe(200);
      expect(await raw(2025, 3, pastId)).toMatchObject({ status: 'partiallypaid', totalAmount: 1400, payment: 100 });
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect((await client.listRentTerms(await token(), realmA, 2025, 3)).find((r) => r.mreTenantId === pastId)?.mre.state).toBe('PARTIALLY_PAID');
    });
  });

  describe("a Tenant's rent history for the tenant detail (§37.10 rule 4, VC-X-97): GET /rents/tenant/:id", () => {
    // As above: 2025 terms are always at or before the current month and 2099 terms always after it.
    let pastId = '';
    let futureId = '';
    /** The six fields DE reads of each rent; MRE sends more (the payments, `newBalance`, `vatRatio`, …), dropped unread. */
    const rentContract = z
      .object({
        term: z.number().int(),
        status: z.enum(['', 'paid', 'partiallypaid', 'notpaid']),
        totalAmount: z.number(),
        balance: z.number(),
        payment: z.number(),
        totalWithoutBalanceAmount: z.number(),
      })
      .passthrough();
    const historyContract = z.object({ occupant: z.object({ _id: z.string() }).passthrough(), rents: z.array(rentContract) });

    beforeAll(async () => {
      const t = await token();
      const property = await call('/properties', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: { type: 'apartment', name: 'Wohnung Historie', price: 700 },
      });
      expect(property.status).toBe(200);
      const propertyId = propertyContract.parse(property.json)._id;
      const tenant = async (name: string, beginDate: string, endDate: string) => {
        const { status, json } = await call('/tenants', {
          method: 'POST',
          token: t,
          realm: realmA,
          body: { name, beginDate, endDate, properties: [{ propertyId, rent: 700, expenses: [] }] },
        });
        expect(status).toBe(200);
        return z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(json)._id;
      };
      pastId = await tenant('Mieter Historie', '01/01/2025', '31/03/2025');
      futureId = await tenant('Mieter Historie Zukunft', '01/01/2099', '28/02/2099');
      const paid = await call(`/rents/payment/${pastId}/2025020100`, {
        method: 'PATCH',
        token: t,
        realm: realmA,
        body: { _id: pastId, payments: [{ date: '03/02/2025', amount: 300, type: 'transfer', reference: 'contract-history' }] },
      });
      expect(paid.status).toBe(200);
    });

    it('answers { occupant, rents } with every term of the lease and the six fields per term', async () => {
      const { status, json } = await call(`/rents/tenant/${pastId}`, { token: await token(), realm: realmA });
      expect(status).toBe(200);
      const { occupant, rents } = historyContract.parse(json);
      expect(occupant._id).toBe(pastId);
      expect(rents.map((r) => r.term).sort()).toEqual([2025010100, 2025020100, 2025030100]);
      const byTerm = (term: number) => rents.find((r) => r.term === term);
      expect(byTerm(2025010100)).toMatchObject({ status: 'notpaid', totalAmount: 700, balance: 0, payment: 0, totalWithoutBalanceAmount: 700 });
      expect(byTerm(2025020100)).toMatchObject({ status: 'partiallypaid', totalAmount: 1400, balance: 700, payment: 300, totalWithoutBalanceAmount: 700 });
      expect(byTerm(2025030100)).toMatchObject({ status: 'notpaid', totalAmount: 1800, balance: 1100, payment: 0, totalWithoutBalanceAmount: 700 });
    });

    it("future terms are listed too, with status ''", async () => {
      const { status, json } = await call(`/rents/tenant/${futureId}`, { token: await token(), realm: realmA });
      expect(status).toBe(200);
      const { rents } = historyContract.parse(json);
      expect(rents.map((r) => [r.term, r.status]).sort()).toEqual([
        [2099010100, ''],
        [2099020100, ''],
      ]);
    });

    it('an unknown Tenant and a Tenant of another Realm are 404', async () => {
      const t = await token();
      expect((await call('/rents/tenant/000000000000000000000000', { token: t, realm: realmA })).status).toBe(404);
      expect((await call(`/rents/tenant/${pastId}`, { token: t, realm: realmB })).status).toBe(404);
    });

    it('HttpMreClient.listTenantRents reads the six fields of every term and nothing of the occupant; undefined for 404', async () => {
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const eur = (amount: string) => Money.of(amount, 'EUR');
      const rents = await client.listTenantRents(await token(), realmA, pastId);
      expect([...(rents ?? [])].sort((a, b) => (a.term < b.term ? -1 : 1))).toEqual([
        { term: '2025010100', amountDue: eur('700.00'), mre: { state: 'NOT_PAID', totalAmount: eur('700.00'), balance: eur('0.00'), payment: eur('0.00') } },
        {
          term: '2025020100',
          amountDue: eur('700.00'),
          mre: { state: 'PARTIALLY_PAID', totalAmount: eur('1400.00'), balance: eur('700.00'), payment: eur('300.00') },
        },
        {
          term: '2025030100',
          amountDue: eur('700.00'),
          mre: { state: 'NOT_PAID', totalAmount: eur('1800.00'), balance: eur('1100.00'), payment: eur('0.00') },
        },
      ]);
      expect((await client.listTenantRents(await token(), realmA, futureId))?.map((r) => r.mre.state)).toEqual(['NOT_DUE', 'NOT_DUE']);
      expect(await client.listTenantRents(await token(), realmA, '000000000000000000000000')).toBeUndefined();
      expect(await client.listTenantRents(await token(), realmB, pastId)).toBeUndefined();
    });
  });
  describe("a Tenant's PDFs (§37.12 rule 6, VC-X-100 code PR (1)): GET /documents/:document/:id/:term, pinned before any code uses it", () => {
    // A synthetic Tenant with an umlaut in the name, so the file name shows the overlay's character set (#458): letters,
    // digits, `.`, `_`, `-` and space are kept, everything else becomes `_`. The Cockpit builds its own file name with the
    // same set (§37.12 rule 3), so this pins what MRE does with the same name.
    const term = '2025020100';
    const tenantName = 'Erika Müller-Lüdenscheidt';
    const documents = ['rentcall', 'rentcall_reminder', 'rentcall_last_reminder', 'invoice'] as const;
    let tenantId = '';

    /** The PDF route answers a binary body; read it as bytes with the headers DE's browser code will rely on. */
    async function pdf(path: string, init: { token?: string; realm?: string } = {}) {
      const headers: Record<string, string> = {};
      if (init.token !== undefined) headers['authorization'] = `Bearer ${init.token}`;
      if (init.realm !== undefined) headers['organizationid'] = init.realm;
      const res = await fetch(`${base}/documents/${path}`, { headers });
      const body = Buffer.from(await res.arrayBuffer());
      return { status: res.status, type: res.headers.get('content-type') ?? '', disposition: res.headers.get('content-disposition') ?? '', body };
    }

    beforeAll(async () => {
      const t = await token();
      const lease = await call('/leases', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: { name: 'Vertrag PDF', numberOfTerms: 12, timeRange: 'months', active: true },
      });
      expect(lease.status).toBe(200);
      const leaseId = z.object({ _id: z.string() }).parse(lease.json)._id;
      const property = await call('/properties', { method: 'POST', token: t, realm: realmA, body: { type: 'apartment', name: 'Wohnung PDF', price: 650 } });
      expect(property.status).toBe(200);
      const propertyId = propertyContract.parse(property.json)._id;
      const tenant = await call('/tenants', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: {
          name: tenantName,
          isCompany: false,
          leaseId,
          beginDate: '01/01/2025',
          endDate: '31/12/2025',
          frequency: 'months',
          properties: [{ propertyId, rent: 650, entryDate: '01/01/2025', exitDate: '31/12/2025', expenses: [] }],
        },
      });
      expect(tenant.status).toBe(200);
      tenantId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(tenant.json)._id;
    });

    it.each(documents)(
      '%s: 200, application/pdf, a body that starts with %%PDF-, and a download with a plain file name from the name and the term',
      async (document) => {
        const res = await pdf(`${document}/${tenantId}/${term}`, { token: await token(), realm: realmA });
        expect(res.status).toBe(200);
        expect(res.type).toMatch(/^application\/pdf/);
        expect(res.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        expect(res.disposition).toBe(`attachment; filename="Erika M_ller-L_denscheidt-${term}.pdf"`);
      },
      60_000,
    );

    it('a Tenant of another Realm is 404 for every type', async () => {
      const t = await token();
      for (const document of documents) {
        expect((await pdf(`${document}/${tenantId}/${term}`, { token: t, realm: realmB })).status).toBe(404);
      }
    }, 60_000);

    it("the overlay's input check: an unknown type, a malformed id or term and an unknown Tenant are 404", async () => {
      const t = await token();
      for (const path of [
        `unknown/${tenantId}/${term}`,
        `rentcall/not-a-tenant-id/${term}`,
        `rentcall/${tenantId}/2025-02`,
        `rentcall/${tenantId}/20250201000`,
        `rentcall/000000000000000000000000/${term}`,
      ]) {
        expect((await pdf(path, { token: t, realm: realmA })).status, path).toBe(404);
      }
    }, 60_000);

    it('without a token: 401, and no PDF', async () => {
      const res = await pdf(`rentcall/${tenantId}/${term}`, { realm: realmA });
      expect(res.status).toBe(401);
      expect(res.body.subarray(0, 5).toString('latin1')).not.toBe('%PDF-');
    });
  });
});
