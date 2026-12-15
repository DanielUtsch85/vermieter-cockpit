import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * api-design §37.13 rule 2, VC-X-103 code PR (1): the contract of MRE's `PATCH /api/v2/tenants/:id` against the REAL
 * pinned stack (MIT base 479d0ad with the `api` overlay), pinned before any code uses it (ADR-046 point 5). A file of its
 * own next to `mre.contract.test.ts` (same runner, same rules: only when MRE_CONTRACT_API_URL is set, in CI's
 * compose-smoke; never against a shared or production MRE). Each case works on Tenants it creates for itself, with
 * synthetic names; the terms are in 2025, so they lie before the current month whenever this runs.
 *
 * What MRE's handler does (occupantmanager.js `update`, contract.js): the body is the whole Tenant; the rent schedule is
 * rebuilt from the lease lines, and the paid terms get their payments back (`payTerm`). The cases pin what DE's lease
 * editor (§37.13 rules 5 to 7) relies on: the round trip of the list record, the line split from the first of a month,
 * new advance payments from a month, termination and its withdrawal, extension, Realm isolation and the answer's shape.
 */
const apiUrl = process.env['MRE_CONTRACT_API_URL'];
if (apiUrl === undefined && process.env['REQUIRE_MRE_CONTRACT'] === '1') {
  throw new Error('MRE_CONTRACT_API_URL must be set when REQUIRE_MRE_CONTRACT=1');
}

const idContract = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) });
/** A Tenant as `GET /tenants` answers it (`toOccupantData`): the lease DE reads, the rest passed through. */
const expenseContract = z.object({ title: z.string(), amount: z.number(), beginDate: z.string(), endDate: z.string() }).passthrough();
const lineContract = z
  .object({
    propertyId: z.string(),
    rent: z.number(),
    entryDate: z.string(),
    exitDate: z.string(),
    expenses: z.array(expenseContract),
  })
  .passthrough();
const tenantContract = z
  .object({
    _id: z.string(),
    name: z.string(),
    reference: z.string(),
    beginDate: z.string(),
    endDate: z.string(),
    terminationDate: z.string().nullable().optional(),
    properties: z.array(lineContract),
  })
  .passthrough();
type Tenant = z.infer<typeof tenantContract>;
/** One term of `GET /rents/tenant/:id`: what DE compares before and after a write. */
const termContract = z
  .object({
    term: z.number().int(),
    totalAmount: z.number(),
    totalWithoutBalanceAmount: z.number(),
    payment: z.number(),
    payments: z.array(z.object({ amount: z.number() }).passthrough()).optional(),
  })
  .passthrough();

/**
 * The fields `toOccupantData` adds to the stored Tenant, and the stored fields DE never sends (api-design §37.13 rule 6):
 * the body is the list record without them. Each line keeps only its lease fields, never the copy `property`.
 */
const NOT_SENT = [
  'realmId',
  'rents',
  'documents',
  'stepperMode',
  '__v',
  'frequency',
  'status',
  'terminated',
  'lease',
  'office',
  'parking',
  'contactEmails',
  'hasContactEmails',
  'rental',
  'expenses',
  'preTaxTotal',
  'vat',
  'total',
  'filesToUpload',
  'hasPayments',
];

function leaseBody(record: Tenant, change: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  const body: Record<string, unknown> = Object.fromEntries(Object.entries(record).filter(([key]) => !NOT_SENT.includes(key)));
  body['properties'] = record.properties.map(({ propertyId, rent, entryDate, exitDate, expenses }) => ({
    propertyId,
    rent,
    entryDate,
    exitDate,
    expenses: expenses.map(({ title, amount, beginDate, endDate }) => ({ title, amount, beginDate, endDate })),
  }));
  return { ...body, ...change };
}

/** A record for comparison: the computed fields left out, and a field that is null the same as one that is absent. */
function comparable(record: Tenant): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key, value]) => value !== null && value !== undefined && !['status', 'terminated'].includes(key)));
}

describe.skipIf(apiUrl === undefined)('MRE PATCH /tenants/:id contract (pinned baseline with the api overlay)', () => {
  const base = apiUrl ?? '';
  const run = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const email = `contract-lease-${run}@example.com`;
  const password = `Contract-${run}`;
  let realmA = '';
  let realmB = '';
  let propertyA = '';
  let propertyB = '';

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

  /** A Tenant of 2025 on one line of `propertyA`: rent 700, advance payments 100 for the whole lease. */
  async function createTenant(name: string, endDate = '31/12/2025', realm = realmA, propertyId = propertyA): Promise<string> {
    const { status, json } = await call('/tenants', {
      method: 'POST',
      token: await token(),
      realm,
      body: {
        name,
        contacts: [{ contact: name, email: `${name.toLowerCase().replace(/[^a-z]/g, '')}@example.com`, phone: '030 0000000' }],
        street1: 'Teststraße 1',
        zipCode: '10115',
        city: 'Berlin',
        beginDate: '01/01/2025',
        endDate,
        properties: [
          {
            propertyId,
            rent: 700,
            entryDate: '01/01/2025',
            exitDate: endDate,
            expenses: [{ title: 'Nebenkosten', amount: 100, beginDate: '01/01/2025', endDate }],
          },
        ],
      },
    });
    expect(status).toBe(200);
    return idContract.parse(json)._id;
  }

  async function pay(realm: string, tenantId: string, term: string, amount: number): Promise<void> {
    const { status } = await call(`/rents/payment/${tenantId}/${term}`, {
      method: 'PATCH',
      token: await token(),
      realm,
      body: {
        _id: tenantId,
        payments: [{ date: `05/${term.slice(4, 6)}/${term.slice(0, 4)}`, amount, type: 'transfer', reference: `contract-lease-${term}` }],
      },
    });
    expect(status).toBe(200);
  }

  /** The Tenant as `GET /tenants` of the Realm lists it (the read DE uses, never `GET /tenants/:id`). */
  async function record(realm: string, tenantId: string): Promise<Tenant | undefined> {
    const { status, json } = await call('/tenants', { token: await token(), realm });
    expect(status).toBe(200);
    const found = z
      .array(z.object({ _id: z.string() }).passthrough())
      .parse(json)
      .find((t) => t._id === tenantId);
    return found === undefined ? undefined : tenantContract.parse(found);
  }

  async function mustRecord(realm: string, tenantId: string): Promise<Tenant> {
    const found = await record(realm, tenantId);
    expect(found).toBeDefined();
    return found as Tenant;
  }

  /** Every term with its amounts and payments, by term. */
  async function terms(realm: string, tenantId: string): Promise<Map<number, z.infer<typeof termContract>>> {
    const { status, json } = await call(`/rents/tenant/${tenantId}`, { token: await token(), realm });
    expect(status).toBe(200);
    const rents = z.object({ rents: z.array(termContract) }).parse(json).rents;
    return new Map(rents.map((r) => [r.term, r]));
  }

  const amounts = (term: z.infer<typeof termContract> | undefined) =>
    term === undefined
      ? undefined
      : {
          totalAmount: term.totalAmount,
          totalWithoutBalanceAmount: term.totalWithoutBalanceAmount,
          payment: term.payment,
          payments: (term.payments ?? []).map((p) => p.amount),
        };

  const patch = async (realm: string, tenantId: string, body: unknown) => call(`/tenants/${tenantId}`, { method: 'PATCH', token: await token(), realm, body });

  const months = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => 2025000000 + (from + i) * 10000 + 100);

  beforeAll(async () => {
    const signup = await call('/authenticator/landlord/signup', {
      method: 'POST',
      body: { firstname: 'Contract', lastname: 'Test', email, password },
    });
    expect(signup.status).toBe(201);
    const t = await token();
    realmA = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`A ${run}`) })).json)._id;
    realmB = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`B ${run}`) })).json)._id;
    const property = async (realm: string, name: string) => {
      const { status, json } = await call('/properties', { method: 'POST', token: t, realm, body: { type: 'apartment', name, price: 700 } });
      expect(status).toBe(200);
      return idContract.parse(json)._id;
    };
    propertyA = await property(realmA, 'Wohnung Vertrag A');
    propertyB = await property(realmB, 'Wohnung Vertrag B');
  });

  it('case 1: the list record sent back as the body (rule 6) → 200, and the Tenant, its terms and payments are unchanged', async () => {
    const id = await createTenant('Mieterin Rundweg');
    await pay(realmA, id, '2025020100', 800);
    await pay(realmA, id, '2025080100', 300);
    const before = await mustRecord(realmA, id);
    const termsBefore = await terms(realmA, id);
    const { status } = await patch(realmA, id, leaseBody(before));
    expect(status).toBe(200);
    const after = await mustRecord(realmA, id);
    expect(comparable(after)).toEqual(comparable(before));
    expect(after.reference).toBe(before.reference);
    const termsAfter = await terms(realmA, id);
    expect([...termsAfter.keys()].sort()).toEqual(months(1, 12));
    for (const term of months(1, 12)) expect(amounts(termsAfter.get(term))).toEqual(amounts(termsBefore.get(term)));
    expect(amounts(termsAfter.get(2025080100))?.payments).toEqual([300]);
  });

  it('case 2: a body without reference → MRE stores a new random reference (DE always sends it)', async () => {
    const id = await createTenant('Mieter Referenz');
    const before = await mustRecord(realmA, id);
    const { reference: _dropped, ...withoutReference } = leaseBody(before);
    expect((await patch(realmA, id, withoutReference)).status).toBe(200);
    const after = await mustRecord(realmA, id);
    expect(after.reference).not.toBe(before.reference);
    expect(after.reference).toMatch(/^[0-9A-Z]{12}$/);
  });

  it('case 3: a second line of the same property from the first of a month → terms before it unchanged, terms from it with the new rent, payments kept', async () => {
    const id = await createTenant('Mieter Zeilenteilung');
    await pay(realmA, id, '2025030100', 800);
    await pay(realmA, id, '2025080100', 300);
    const before = await mustRecord(realmA, id);
    const termsBefore = await terms(realmA, id);
    const body = leaseBody(before, {
      properties: [
        {
          propertyId: propertyA,
          rent: 700,
          entryDate: '01/01/2025',
          exitDate: '30/06/2025',
          expenses: [{ title: 'Nebenkosten', amount: 100, beginDate: '01/01/2025', endDate: '30/06/2025' }],
        },
        {
          propertyId: propertyA,
          rent: 750,
          entryDate: '01/07/2025',
          exitDate: '31/12/2025',
          expenses: [{ title: 'Nebenkosten', amount: 100, beginDate: '01/07/2025', endDate: '31/12/2025' }],
        },
      ],
    });
    expect((await patch(realmA, id, body)).status).toBe(200);
    const after = await mustRecord(realmA, id);
    expect(after.properties.map((l) => [l.propertyId, l.rent, l.entryDate, l.exitDate])).toEqual([
      [propertyA, 700, '01/01/2025', '30/06/2025'],
      [propertyA, 750, '01/07/2025', '31/12/2025'],
    ]);
    expect(after.reference).toBe(before.reference);
    const termsAfter = await terms(realmA, id);
    expect([...termsAfter.keys()].sort()).toEqual(months(1, 12));
    for (const term of months(1, 6)) expect(amounts(termsAfter.get(term))).toEqual(amounts(termsBefore.get(term)));
    for (const term of months(7, 12)) expect(termsAfter.get(term)?.totalWithoutBalanceAmount).toBe(850);
    expect(amounts(termsAfter.get(2025030100))?.payments).toEqual([800]);
    expect(amounts(termsAfter.get(2025080100))?.payments).toEqual([300]);
  });

  it('case 4: new advance payments from a month (the old expense closed, a new one in the same line) → the same checks as case 3', async () => {
    const id = await createTenant('Mieterin Vorauszahlung');
    await pay(realmA, id, '2025040100', 800);
    await pay(realmA, id, '2025090100', 820);
    const before = await mustRecord(realmA, id);
    const termsBefore = await terms(realmA, id);
    const body = leaseBody(before, {
      properties: [
        {
          propertyId: propertyA,
          rent: 700,
          entryDate: '01/01/2025',
          exitDate: '31/12/2025',
          expenses: [
            { title: 'Nebenkosten', amount: 100, beginDate: '01/01/2025', endDate: '30/06/2025' },
            { title: 'Nebenkosten', amount: 120, beginDate: '01/07/2025', endDate: '31/12/2025' },
          ],
        },
      ],
    });
    expect((await patch(realmA, id, body)).status).toBe(200);
    const termsAfter = await terms(realmA, id);
    for (const term of months(1, 6)) expect(amounts(termsAfter.get(term))).toEqual(amounts(termsBefore.get(term)));
    for (const term of months(7, 12)) expect(termsAfter.get(term)?.totalWithoutBalanceAmount).toBe(820);
    expect(amounts(termsAfter.get(2025040100))?.payments).toEqual([800]);
    expect(amounts(termsAfter.get(2025090100))?.payments).toEqual([820]);
  });

  it('case 5: a line split in the middle of a month → that month carries both rents (why DE splits only on the first)', async () => {
    const id = await createTenant('Mieter Monatsmitte');
    const before = await mustRecord(realmA, id);
    const body = leaseBody(before, {
      properties: [
        { propertyId: propertyA, rent: 700, entryDate: '01/01/2025', exitDate: '14/07/2025', expenses: [] },
        { propertyId: propertyA, rent: 750, entryDate: '15/07/2025', exitDate: '31/12/2025', expenses: [] },
      ],
    });
    expect((await patch(realmA, id, body)).status).toBe(200);
    const termsAfter = await terms(realmA, id);
    expect(termsAfter.get(2025060100)?.totalWithoutBalanceAmount).toBe(700);
    expect(termsAfter.get(2025070100)?.totalWithoutBalanceAmount).toBe(1450);
    expect(termsAfter.get(2025080100)?.totalWithoutBalanceAmount).toBe(750);
  });

  it('case 6: termination before a paid term → 409 and nothing changes; inside the lease → the terms after it are gone, the terms before unchanged', async () => {
    const id = await createTenant('Mieterin Kündigung');
    await pay(realmA, id, '2025030100', 800);
    const before = await mustRecord(realmA, id);
    const termsBefore = await terms(realmA, id);

    const refused = await patch(realmA, id, leaseBody(before, { terminationDate: '28/02/2025' }));
    expect(refused.status).toBe(409);
    expect(comparable(await mustRecord(realmA, id))).toEqual(comparable(before));
    const termsUnchanged = await terms(realmA, id);
    for (const term of months(1, 12)) expect(amounts(termsUnchanged.get(term))).toEqual(amounts(termsBefore.get(term)));

    expect((await patch(realmA, id, leaseBody(before, { terminationDate: '31/05/2025' }))).status).toBe(200);
    expect((await mustRecord(realmA, id)).terminationDate).toBe('31/05/2025');
    const termsAfter = await terms(realmA, id);
    expect([...termsAfter.keys()].sort()).toEqual(months(1, 5));
    for (const term of months(1, 5)) expect(amounts(termsAfter.get(term))).toEqual(amounts(termsBefore.get(term)));
  });

  it('case 7: extension of endDate → new terms at the end, every existing term unchanged', async () => {
    const id = await createTenant('Mieter Verlängerung', '31/03/2025');
    await pay(realmA, id, '2025020100', 800);
    const before = await mustRecord(realmA, id);
    const termsBefore = await terms(realmA, id);
    const [line] = before.properties;
    const body = leaseBody(before, {
      endDate: '30/06/2025',
      properties: [
        {
          propertyId: line?.propertyId,
          rent: line?.rent,
          entryDate: line?.entryDate,
          exitDate: '30/06/2025',
          expenses: line?.expenses.map(({ title, amount, beginDate }) => ({ title, amount, beginDate, endDate: '30/06/2025' })),
        },
      ],
    });
    expect((await patch(realmA, id, body)).status).toBe(200);
    const termsAfter = await terms(realmA, id);
    expect([...termsAfter.keys()].sort()).toEqual(months(1, 6));
    for (const term of months(1, 3)) expect(amounts(termsAfter.get(term))).toEqual(amounts(termsBefore.get(term)));
    for (const term of months(4, 6)) expect(termsAfter.get(term)?.totalWithoutBalanceAmount).toBe(800);
  });

  // Finding (PR 1): MRE cannot withdraw a termination through PATCH. _formatTenant maps null, '' and a missing
  // terminationDate all to undefined, Mongoose leaves undefined out of $set, so the stored termination stays;
  // Contract.update gets no termination and rebuilds the full schedule. The record is inconsistent afterwards.
  // '' is what MRE's own lease form sends when the termination date is cleared (LeaseContractForm, 479d0ad).
  it("case 8: withdrawing a termination: null, '' and a left-out terminationDate keep the stored termination, the schedule goes back to the end date", async () => {
    const id = await createTenant('Mieterin Rücknahme');
    const before = await mustRecord(realmA, id);
    const terminate = async () => {
      expect((await patch(realmA, id, leaseBody(before, { terminationDate: '30/09/2025' }))).status).toBe(200);
      expect([...(await terms(realmA, id)).keys()].sort()).toEqual(months(1, 9));
    };

    await terminate();
    expect((await patch(realmA, id, leaseBody(before, { terminationDate: null }))).status).toBe(200);
    expect((await mustRecord(realmA, id)).terminationDate).toBe('30/09/2025');
    expect([...(await terms(realmA, id)).keys()].sort()).toEqual(months(1, 12));

    await terminate();
    expect((await patch(realmA, id, leaseBody(before, { terminationDate: '' }))).status).toBe(200);
    expect((await mustRecord(realmA, id)).terminationDate).toBe('30/09/2025');
    expect([...(await terms(realmA, id)).keys()].sort()).toEqual(months(1, 12));

    await terminate();
    const { terminationDate: _left, ...withoutTermination } = leaseBody(await mustRecord(realmA, id));
    expect((await patch(realmA, id, withoutTermination)).status).toBe(200);
    expect((await mustRecord(realmA, id)).terminationDate).toBe('30/09/2025');
    expect([...(await terms(realmA, id)).keys()].sort()).toEqual(months(1, 12));
  });

  it('case 9: another Realm and an unknown id → 404 and no change; a malformed id → 500', async () => {
    const idB = await createTenant('Mieter Fremd', '31/12/2025', realmB, propertyB);
    const beforeB = await mustRecord(realmB, idB);
    const foreign = await patch(realmA, idB, leaseBody(beforeB, { endDate: '31/12/2026' }));
    expect(foreign.status).toBe(404);
    expect(comparable(await mustRecord(realmB, idB))).toEqual(comparable(beforeB));
    expect(await record(realmA, idB)).toBeUndefined();

    const unknown = await patch(realmA, '000000000000000000000000', leaseBody(beforeB, { _id: '000000000000000000000000' }));
    expect(unknown.status).toBe(404);
    expect(await record(realmA, '000000000000000000000000')).toBeUndefined();

    expect((await patch(realmA, 'not-an-id', leaseBody(beforeB, { _id: 'not-an-id' }))).status).toBe(500);
  });

  it('case 10: without name → 422; realmId in the body is dropped (the overlay); a top-level $set → 422 (the overlay)', async () => {
    const id = await createTenant('Mieterin Pflichtfeld');
    const before = await mustRecord(realmA, id);
    const { name: _name, ...withoutName } = leaseBody(before);
    expect((await patch(realmA, id, withoutName)).status).toBe(422);
    expect(comparable(await mustRecord(realmA, id))).toEqual(comparable(before));

    expect((await patch(realmA, id, leaseBody(before, { realmId: realmB }))).status).toBe(200);
    expect(await record(realmA, id)).toBeDefined();
    expect(await record(realmB, id)).toBeUndefined();

    expect((await patch(realmA, id, { $set: { endDate: '31/12/2026' } })).status).toBe(422);
    expect((await mustRecord(realmA, id)).endDate).toBe('31/12/2025');
  });

  it('case 11: the answer is the saved Tenant through toOccupantData: the lease DE keeps, and the names and contacts DE drops unread', async () => {
    const id = await createTenant('Mieter Antwort');
    const before = await mustRecord(realmA, id);
    const { status, json } = await patch(realmA, id, leaseBody(before));
    expect(status).toBe(200);
    const answer = tenantContract
      .extend({
        contacts: z.array(z.object({ contact: z.string(), email: z.string(), phone: z.string() }).passthrough()),
        street1: z.string(),
        contactEmails: z.array(z.string()),
      })
      .parse(json);
    expect(answer._id).toBe(id);
    expect(answer.name).toBe('Mieter Antwort');
    expect(answer.contacts[0]?.contact).toBe('Mieter Antwort');
    expect(answer.contactEmails).toEqual(['mieterantwort@example.com']);
    expect(answer.properties.map((l) => [l.propertyId, l.rent, l.entryDate, l.exitDate])).toEqual([[propertyA, 700, '01/01/2025', '31/12/2025']]);
    expect(answer).not.toHaveProperty('rents');
  });
});
