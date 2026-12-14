import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ExactDecimal, Money } from '../../shared/index.js';
import { HttpMreClient, decimalText } from './http-mre-client.js';
import { MreClientError, type MreClientErrorCode } from './mre-client.js';
import { signJwt, startFakeMre, type FakeMre } from './fake-mre.test-support.js';

async function expectCode(promise: Promise<unknown>, code: MreClientErrorCode): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(MreClientError);
  await expect(promise).rejects.toMatchObject({ code });
}

/** Serves one fixed response for every request. */
async function startStub(status: number, body: string, delayMs = 0): Promise<{ url: string; close: () => void }> {
  const server = createServer((_req, res) => {
    setTimeout(() => res.writeHead(status, { 'content-type': 'application/json' }).end(body), delayMs);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/api/v2`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const PROPERTY_A = '6512f0c2a1b2c3d4e5f60718';
const PROPERTY_B = '6512f0c2a1b2c3d4e5f60719';
const TENANT_A = '6512f0c2a1b2c3d4e5f60a01';
/**
 * A term's `emailStatus` as MRE's `toRentData` answers it (§37.12 rule 2): its own `status`, `last` and `count`, then
 * the emailer's rows per template, newest first, each with `sentTo` (synthetic). One row without a time is skipped;
 * a template that is not one of the four (`otp`) is ignored.
 */
const SENT_NOTICES = {
  status: { rentcall: true, rentcall_reminder: true, rentcall_last_reminder: false, invoice: false },
  last: { rentcall: { sentTo: 'mieter@example.org', sentDate: '2027-02-01T08:00:00.000Z' } },
  count: { rentcall: 1, rentcall_reminder: 2, rentcall_last_reminder: 0, invoice: 0 },
  rentcall: [{ sentTo: 'mieter@example.org', sentDate: '2027-02-01T08:00:00.000Z' }],
  rentcall_reminder: [
    { sentTo: 'mieter@example.org', sentDate: '2027-02-20T09:30:00.000Z' },
    { sentTo: 'mieter@example.org', sentDate: '2027-02-12T10:00:00.000Z' },
    { sentTo: 'mieter@example.org', sentDate: 'gestern' },
  ],
  otp: [{ sentTo: 'mieter@example.org', sentDate: '2027-02-25T10:00:00.000Z' }],
};
/** `SENT_NOTICES` as DE keeps them: the template and the time only, newest first. */
const NOTICES_READ = [
  { document: 'rentcall_reminder', sentAt: '2027-02-20T09:30:00.000Z' },
  { document: 'rentcall_reminder', sentAt: '2027-02-12T10:00:00.000Z' },
  { document: 'rentcall', sentAt: '2027-02-01T08:00:00.000Z' },
];
/** A rent of MRE's month answer with its state (§37.9), the occupant included; a field set to undefined is left out. */
const monthRent = (over: Record<string, unknown>) =>
  JSON.stringify({
    _id: TENANT_A,
    term: 2027010100,
    totalWithoutBalanceAmount: 800,
    status: 'notpaid',
    totalAmount: 800,
    balance: 0,
    payment: 0,
    occupant: { name: 'Tina' },
    ...over,
  });
const CELLAR = '6512f0c2a1b2c3d4e5f6071a';
// Realm C for the lease's properties of a term (#368, §37.6), with its own member so realm-a's reads stay as they are.
const TENANT_C1 = '6512f0c2a1b2c3d4e5f60c01';
const TENANT_C2 = '6512f0c2a1b2c3d4e5f60c02';
const FLAT = '6a0000000000000000000001';
const OLD = '6a0000000000000000000003';
const LATER = '6a0000000000000000000004';
const lease = (property: unknown, entryDate: string, exitDate: string) => ({ property, rent: 100, entryDate, exitDate, expenses: [] });

describe('HttpMreClient against a fake MRE', () => {
  let mre: FakeMre;
  let client: HttpMreClient;

  beforeAll(async () => {
    mre = await startFakeMre([
      {
        _id: 'realm-a',
        name: 'Landlord A',
        members: [
          { name: 'Anna', email: 'anna@example.com', role: 'administrator', registered: true },
          { name: 'Ralf', email: 'ralf@example.com', role: 'renter', registered: true },
        ],
        applications: [{ clientId: 'x' }],
        bankInfo: { iban: 'DE00' },
        properties: [
          {
            _id: PROPERTY_A,
            name: 'Wohnung 1',
            surface: 64.5,
            price: 950,
            address: { street1: 'Musterstraße 1', street2: '', zipCode: '10115', city: 'Berlin', country: 'DE' },
          },
          { _id: PROPERTY_B, name: 'Stellplatz' },
        ],
        // A float `guaranty` and no `guarantyPayback`, as MRE keeps a Tenant before its lease ends (§47.1).
        tenants: [
          {
            _id: TENANT_A,
            name: 'Tina Mieterin',
            contacts: [{ email: 'tina@example.com' }],
            guaranty: 2999.995,
            // The lease as toOccupantData answers it (§37.6): the stored rents[] are dropped, the properties kept with
            // their dates formatted DD/MM/YYYY. The parking space and the garden charge join in February.
            frequency: 'months',
            properties: [
              {
                propertyId: PROPERTY_A,
                property: { _id: PROPERTY_A, name: 'Wohnung 1' },
                rent: 650.004,
                entryDate: '01/01/2027',
                exitDate: '31/12/2027',
                expenses: [
                  { title: 'Nebenkosten', amount: 150, beginDate: '01/01/2027', endDate: '31/12/2027' },
                  { title: 'Garten', amount: 20, beginDate: '01/02/2027', endDate: '31/12/2027' },
                ],
              },
              {
                propertyId: PROPERTY_B,
                property: { _id: PROPERTY_B, name: 'Stellplatz' },
                rent: 50,
                entryDate: '01/02/2027',
                exitDate: '31/12/2027',
                expenses: [],
              },
              // A cellar for the second half of January only: the month counts whole (the lease's frequency is months).
              { propertyId: CELLAR, property: { _id: CELLAR }, rent: 30, entryDate: '15/01/2027', exitDate: '31/01/2027', expenses: [] },
              // A property whose record is gone is skipped, as computeRent does.
              { propertyId: 'gone', rent: 999, entryDate: '01/01/2027', exitDate: '31/12/2027', expenses: [] },
            ],
          },
        ],
        rents: { [TENANT_A]: [2027010100, 2027020100] },
        rentTerms: {
          [`${TENANT_A}/2027020100`]: {
            totalWithoutBalanceAmount: 799.9999999999999,
            payments: [
              { date: '03/02/2027', amount: 500, type: 'transfer', reference: 'DE-RPR-x', description: 'Tina zahlt' },
              { date: 'gestern', amount: 0.1 + 0.2, type: 'cash' },
            ],
            emailStatus: SENT_NOTICES,
          },
        },
      },
      {
        _id: 'realm-b',
        name: 'Landlord B',
        members: [{ name: 'Bert', email: 'bert@example.com', role: 'administrator', registered: true }],
        applications: [],
      },
      {
        _id: 'realm-c',
        name: 'Landlord C',
        members: [{ name: 'Carla', email: 'carla@example.com', role: 'administrator', registered: true }],
        applications: [],
        tenants: [
          {
            _id: TENANT_C1,
            frequency: 'months',
            properties: [
              lease({ _id: OLD }, '01/01/2026', '31/12/2026'),
              lease({ _id: FLAT, name: 'Wohnung C', address: { street1: 'Musterweg 3' } }, '01/01/2027', '31/12/2027'),
              lease({ _id: LATER }, '01/03/2027', '30/06/2027'),
              lease(null, '01/01/2027', '31/12/2027'),
              lease({ _id: FLAT }, '01/02/2027', '31/12/2027'),
            ],
          },
          {
            _id: TENANT_C2,
            properties: [lease({ _id: 'Wohnung Geheim', name: 'Geheimname', address: { street1: 'Geheimweg 1' } }, '01/01/2027', '31/12/2027')],
          },
        ],
        rents: { [TENANT_C1]: [2027020100, 2027040100, 2028010100], [TENANT_C2]: [2027020100] },
      },
    ]);
    client = new HttpMreClient({ apiBaseUrl: `${mre.apiBaseUrl}/`, timeoutMs: 2000 });
  });

  afterAll(async () => {
    await mre.close();
  });

  it('forwards the bearer token to GET /api/v2/realms and maps only the needed fields', async () => {
    const token = signJwt({ account: { email: 'anna@example.com', firstname: 'Anna' } });
    const realms = await client.listRealms(token);
    expect(realms).toEqual([
      {
        mreRealmId: 'realm-a',
        name: 'Landlord A',
        members: [
          { email: 'anna@example.com', role: 'administrator' },
          { email: 'ralf@example.com', role: 'renter' },
        ],
      },
    ]);
    expect(mre.requests.at(-1)).toEqual({ path: '/api/v2/realms', authorization: `Bearer ${token}`, organizationid: undefined });
  });

  it('lists the Realm properties via GET /properties with organizationid, mapping only cached fields', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const properties = await client.listProperties(token, 'realm-a');
    expect(properties).toEqual([
      {
        mrePropertyId: PROPERTY_A,
        name: 'Wohnung 1',
        address: { street1: 'Musterstraße 1', zipCode: '10115', city: 'Berlin', country: 'DE' },
        surface: ExactDecimal.of('64.5'),
      },
      { mrePropertyId: PROPERTY_B, name: 'Stellplatz', address: null, surface: null },
    ]);
    expect(mre.requests.at(-1)).toEqual({ path: '/api/v2/properties', authorization: `Bearer ${token}`, organizationid: 'realm-a' });
  });

  it('listProperties maps 401 to UNAUTHENTICATED and a foreign Realm (404 upstream) to FORBIDDEN', async () => {
    await expectCode(client.listProperties(signJwt({ account: { email: 'anna@example.com' } }, 'wrong-secret'), 'realm-a'), 'UNAUTHENTICATED');
    await expectCode(client.listProperties(signJwt({ account: { email: 'anna@example.com' } }), 'realm-b'), 'FORBIDDEN');
  });

  it("listTenantIds returns only the Tenants' _id of the Realm; a foreign Realm is FORBIDDEN", async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    expect(await client.listTenantIds(token, 'realm-a')).toEqual([TENANT_A]);
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/tenants', organizationid: 'realm-a' });
    await expectCode(client.listTenantIds(token, 'realm-b'), 'FORBIDDEN');
  });

  it('readTenantDeposit reads the Realm list: guaranty half-up to the cent, a missing payback null, an unknown Tenant undefined', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    expect(await client.readTenantDeposit(token, 'realm-a', TENANT_A)).toEqual({ guaranty: Money.of('3000.00', 'EUR'), guarantyPayback: null });
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/tenants', organizationid: 'realm-a' });
    expect(await client.readTenantDeposit(token, 'realm-a', '6512f0c2a1b2c3d4e5f60aff')).toBeUndefined();
    await expectCode(client.readTenantDeposit(token, 'realm-b', TENANT_A), 'FORBIDDEN');
  });

  it.each([
    ["MRE's default guaranty 0 → null; a payback 0 is a value", '[{"_id":"6512f0c2a1b2c3d4e5f60a01","guaranty":0,"guarantyPayback":0}]', null, '0.00'],
    ['both present', '[{"_id":"6512f0c2a1b2c3d4e5f60a01","guaranty":1500,"guarantyPayback":1234.565}]', '1500.00', '1234.57'],
    ['text values are no values', '[{"_id":"6512f0c2a1b2c3d4e5f60a01","guaranty":"1500","guarantyPayback":"x"}]', null, null],
  ])('readTenantDeposit: %s', async (_label, body, guaranty, payback) => {
    const stub = await startStub(200, body);
    try {
      expect(await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readTenantDeposit('a.b.c', 'r', TENANT_A)).toEqual({
        guaranty: guaranty === null ? null : Money.of(guaranty, 'EUR'),
        guarantyPayback: payback === null ? null : Money.of(payback, 'EUR'),
      });
    } finally {
      stub.close();
    }
  });

  it('readTenantDeposit: an unexpected list shape → UNAVAILABLE, without the body in the message', async () => {
    const stub = await startStub(200, '[{"name":"Tina"}]');
    try {
      const read = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readTenantDeposit('a.b.c', 'r', TENANT_A);
      await expectCode(read, 'UNAVAILABLE');
      await expect(read).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  it('readRentBreakdown: the lease of the Realm list for the term, then the term’s amount due, half-up to the cent; an unknown term or Tenant undefined (§37.6)', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const eur = (a: string) => Money.of(a, 'EUR');
    const before = mre.requests.length;
    expect(await client.readRentBreakdown(token, 'realm-a', TENANT_A, '2027010100')).toEqual({
      rent: eur('680.00'),
      charges: eur('150.00'),
      due: eur('800.00'),
      mrePropertyIds: [PROPERTY_A, CELLAR],
    });
    expect(mre.requests.slice(before)).toMatchObject([
      { path: '/api/v2/tenants', organizationid: 'realm-a' },
      { path: `/api/v2/rents/tenant/${TENANT_A}/2027010100`, organizationid: 'realm-a' },
    ]);
    // February: the parking space and the garden join; the term's due is MRE's own (a float, rounded once), not the sum.
    expect(await client.readRentBreakdown(token, 'realm-a', TENANT_A, '2027020100')).toEqual({
      rent: eur('700.00'),
      charges: eur('170.00'),
      due: eur('800.00'),
      mrePropertyIds: [PROPERTY_A, PROPERTY_B],
    });
    expect(await client.readRentBreakdown(token, 'realm-a', TENANT_A, '2027030100')).toBeUndefined();
    expect(await client.readRentBreakdown(token, 'realm-a', '6512f0c2a1b2c3d4e5f60aff', '2027010100')).toBeUndefined();
    await expectCode(client.readRentBreakdown(token, 'realm-b', TENANT_A, '2027010100'), 'FORBIDDEN');
  });

  it('readRentBreakdown (#368): the properties enclosing the term, distinct, in lease order; ended, later and recordless entries left out', async () => {
    const token = signJwt({ account: { email: 'carla@example.com' } });
    const ids = async (term: string) => (await client.readRentBreakdown(token, 'realm-c', TENANT_C1, term))?.mrePropertyIds;
    // February: the old flat ended, the later one not begun, the entry without a record skipped, the flat twice kept once.
    expect(await ids('2027020100')).toEqual([FLAT]);
    expect(await ids('2027040100')).toEqual([FLAT, LATER]);
    expect(await ids('2028010100')).toEqual([]);
  });

  it('readRentBreakdown (#368): a property id that is not an ObjectId is UNAVAILABLE, and the record leaves no trace in the error', async () => {
    const token = signJwt({ account: { email: 'carla@example.com' } });
    const read = client.readRentBreakdown(token, 'realm-c', TENANT_C2, '2027020100');
    await expectCode(read, 'UNAVAILABLE');
    await expect(read).rejects.not.toThrow(/Geheim/);
  });

  it.each([
    ['a Tenant not in the list has no term, and the term is not asked', '[{"_id":"6512f0c2a1b2c3d4e5f60aff"}]', 'none'],
    [
      'an expense without an amount is an unexpected shape',
      '[{"_id":"6512f0c2a1b2c3d4e5f60a01","name":"Tina","properties":[{"rent":500,"expenses":[{"title":"x"}]}]}]',
      'UNAVAILABLE',
    ],
    [
      'a date not as toOccupantData formats it is an unexpected shape',
      '[{"_id":"6512f0c2a1b2c3d4e5f60a01","name":"Tina","properties":[{"rent":500,"entryDate":"2027-01-01T00:00:00Z"}]}]',
      'UNAVAILABLE',
    ],
  ])('readRentBreakdown: %s', async (_label, body, expected) => {
    const stub = await startStub(200, body);
    try {
      const read = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readRentBreakdown('a.b.c', 'r', TENANT_A, '2027010100');
      if (expected === 'UNAVAILABLE') {
        await expectCode(read, 'UNAVAILABLE');
        await expect(read).rejects.not.toThrow(/Tina/);
      } else {
        expect(await read).toBeUndefined();
      }
    } finally {
      stub.close();
    }
  });

  it('rentTermExists reads GET /rents/tenant/:id/:term of the Realm; an unknown term, Tenant or Realm is false', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    expect(await client.rentTermExists(token, 'realm-a', TENANT_A, '2027010100')).toBe(true);
    expect(mre.requests.at(-1)).toEqual({ path: `/api/v2/rents/tenant/${TENANT_A}/2027010100`, authorization: `Bearer ${token}`, organizationid: 'realm-a' });
    expect(await client.rentTermExists(token, 'realm-a', TENANT_A, '2027030100')).toBe(false);
    expect(await client.rentTermExists(token, 'realm-a', '6512f0c2a1b2c3d4e5f60aff', '2027010100')).toBe(false);
    expect(await client.rentTermExists(signJwt({ account: { email: 'bert@example.com' } }), 'realm-b', TENANT_A, '2027010100')).toBe(false);
    await expectCode(
      client.rentTermExists(signJwt({ account: { email: 'anna@example.com' } }, 'wrong-secret'), 'realm-a', TENANT_A, '2027010100'),
      'UNAUTHENTICATED',
    );
  });

  it('readRentTerm parses the amount due and the payments only; floats rounded half-up to the cent', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const read = await client.readRentTerm(token, 'realm-a', TENANT_A, '2027020100');
    expect(read).toEqual({
      amountDue: Money.of('800.00', 'EUR'),
      payments: [
        { date: '2027-02-03', amount: Money.of('500.00', 'EUR'), type: 'transfer', reference: 'DE-RPR-x' },
        { date: null, amount: Money.of('0.30', 'EUR'), type: 'cash', reference: null },
      ],
      notices: NOTICES_READ,
    });
    // The Tenant's name, contacts, the payment's description and the notices' recipient leave no trace.
    expect(JSON.stringify(read)).not.toMatch(/Tina|tenant@example.com|not read by DE|mieter@example.org/);
    expect(await client.readRentTerm(token, 'realm-a', TENANT_A, '2027030100')).toBeUndefined();
  });

  it('listRentTerms maps each MRE status and rounds each amount to the cent on its own, half up (§37.9 edge case 8)', async () => {
    const rents = [
      monthRent({ status: 'paid', totalAmount: 0, balance: -800, payment: 0 }),
      monthRent({ status: 'partiallypaid', totalAmount: 800.005, balance: 0.1 + 0.2, payment: 399.994 }),
      monthRent({ status: 'notpaid' }),
      monthRent({ status: '' }),
    ];
    const stub = await startStub(200, `{"rents":[${rents.join(',')}]}`);
    try {
      const read = await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listRentTerms('a.b.c', 'r', 2027, 1);
      expect(read.map((r) => [r.mre.state, r.mre.totalAmount.amount, r.mre.balance.amount, r.mre.payment.amount])).toEqual([
        ['PAID', '0.00', '-800.00', '0.00'],
        ['PARTIALLY_PAID', '800.01', '0.30', '399.99'],
        ['NOT_PAID', '800.00', '0.00', '0.00'],
        ['NOT_DUE', '800.00', '0.00', '0.00'],
      ]);
      expect(JSON.stringify(read)).not.toMatch(/Tina/);
    } finally {
      stub.close();
    }
  });

  it('listRentTerms reads GET /rents/:year/:month of the Realm: Tenant, term, amount due and MRE state only; a foreign Realm is FORBIDDEN', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const rents = await client.listRentTerms(token, 'realm-a', 2027, 2);
    const eur = (amount: string) => Money.of(amount, 'EUR');
    expect(rents).toEqual([
      {
        mreTenantId: TENANT_A,
        term: '2027020100',
        amountDue: eur('800.00'),
        // 500 + (0.1 + 0.2) paid of 799.9999999999999: each rounded on its own.
        mre: { state: 'PARTIALLY_PAID', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('500.30') },
        notices: NOTICES_READ,
      },
    ]);
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/rents/2027/02', organizationid: 'realm-a' });
    expect(JSON.stringify(rents)).not.toMatch(/not read by DE|tenant@example.com|mieter@example.org/);
    expect(await client.listRentTerms(token, 'realm-a', 2027, 3)).toEqual([]);
    await expectCode(client.listRentTerms(token, 'realm-b', 2027, 2), 'FORBIDDEN');
  });

  it('listTenantRents reads GET /rents/tenant/:id of the Realm: every term with amount due and MRE state, nothing of the occupant; 404 is undefined (§37.10)', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const rents = await client.listTenantRents(token, 'realm-a', TENANT_A);
    const eur = (amount: string) => Money.of(amount, 'EUR');
    expect(rents).toEqual([
      { term: '2027010100', amountDue: eur('800.00'), mre: { state: 'NOT_PAID', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('0.00') } },
      {
        term: '2027020100',
        amountDue: eur('800.00'),
        mre: { state: 'PARTIALLY_PAID', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('500.30') },
      },
    ]);
    expect(mre.requests.at(-1)).toMatchObject({ path: `/api/v2/rents/tenant/${TENANT_A}`, organizationid: 'realm-a' });
    expect(JSON.stringify(rents)).not.toMatch(/not read by DE|tenant@example.com|Musterweg|\+49|Tina zahlt|DE-RPR-x/);
    expect(await client.listTenantRents(token, 'realm-a', '6512f0c2a1b2c3d4e5f60aff')).toBeUndefined();
    expect(await client.listTenantRents(token, 'realm-b', TENANT_A)).toBeUndefined();
    await expectCode(client.listTenantRents(signJwt({ other: true }), 'realm-a', TENANT_A), 'UNAUTHENTICATED');
  });

  it('readRentTermForWriteBack keeps the raw values and drops the occupant; writeRentTermPayments PATCHes with _id in the body (§37.4)', async () => {
    const token = signJwt({ account: { email: 'anna@example.com' } });
    const read = await client.readRentTermForWriteBack(token, 'realm-a', TENANT_A, '2027020100');
    expect(read).toEqual({
      mreTenantId: TENANT_A,
      term: '2027020100',
      vatRatio: 0,
      payments: [
        { date: '03/02/2027', amount: 500, type: 'transfer', reference: 'DE-RPR-x', description: 'Tina zahlt' },
        { date: 'gestern', amount: 0.1 + 0.2, type: 'cash', reference: undefined, description: undefined },
      ],
      promo: 0,
      notepromo: '',
      extracharge: 0,
      noteextracharge: '',
      description: '',
    });
    expect(JSON.stringify(read)).not.toMatch(/not read by DE|tenant@example.com/);
    expect(await client.readRentTermForWriteBack(token, 'realm-a', TENANT_A, '2027030100')).toBeUndefined();
    const write = {
      payments: [{ date: '03/01/2027', amount: 800.1, type: 'transfer', reference: 'DE-RPR-y', description: '' }],
      promo: 20,
      notepromo: 'Rabatt',
      extracharge: 0,
      noteextracharge: '',
      description: 'Januar',
    };
    const result = await client.writeRentTermPayments(token, 'realm-a', TENANT_A, '2027010100', write);
    expect(mre.patches.at(-1)).toEqual({ _id: TENANT_A, ...write });
    expect(mre.requests.at(-1)).toEqual({ path: `/api/v2/rents/payment/${TENANT_A}/2027010100`, authorization: `Bearer ${token}`, organizationid: 'realm-a' });
    expect(result).toEqual({
      kind: 'ANSWERED',
      term: {
        mreTenantId: TENANT_A,
        term: '2027010100',
        vatRatio: 0,
        payments: write.payments,
        promo: 20,
        notepromo: 'Rabatt\n',
        extracharge: 0,
        noteextracharge: '',
        description: 'Januar',
      },
    });
    // A Realm the caller is not a member of: checkOrganization's 404, FORBIDDEN. A Tenant of another Realm under the
    // caller's own Realm: findOne finds nothing and MRE answers 500. Nothing is written either way.
    const before = mre.patches.length;
    await expectCode(client.writeRentTermPayments(signJwt({ account: { email: 'bert@example.com' } }), 'realm-a', TENANT_A, '2027010100', write), 'FORBIDDEN');
    expect(await client.writeRentTermPayments(signJwt({ account: { email: 'bert@example.com' } }), 'realm-b', TENANT_A, '2027010100', write)).toEqual({
      kind: 'REFUSED',
      status: 500,
    });
    expect(mre.patches.length).toBe(before);
    await expectCode(
      client.writeRentTermPayments(signJwt({ account: { email: 'anna@example.com' } }, 'wrong-secret'), 'realm-a', TENANT_A, '2027010100', write),
      'UNAUTHENTICATED',
    );
    // A dropped answer: MRE saved it, DE does not know.
    mre.faults.push('DROP_ANSWER');
    expect(await client.writeRentTermPayments(token, 'realm-a', TENANT_A, '2027010100', write)).toMatchObject({ kind: 'NO_ANSWER' });
    expect(mre.patches.length).toBe(before + 1);
    mre.faults.push('FAIL');
    expect(await client.writeRentTermPayments(token, 'realm-a', TENANT_A, '2027010100', write)).toEqual({ kind: 'REFUSED', status: 500 });
    expect(mre.patches.length).toBe(before + 1);
  });

  it('maps 401 (bad signature or expired) to UNAUTHENTICATED', async () => {
    await expectCode(client.listRealms(signJwt({ account: { email: 'anna@example.com' } }, 'wrong-secret')), 'UNAUTHENTICATED');
    await expectCode(client.listRealms(signJwt({ account: { email: 'anna@example.com' } }, undefined, -1)), 'UNAUTHENTICATED');
  });

  it('maps 403 (tenant session token) to FORBIDDEN', async () => {
    await expectCode(client.listRealms(signJwt({ account: { email: 'tom@example.com', role: 'tenant' } })), 'FORBIDDEN');
  });
});

describe('HttpMreClient failure handling', () => {
  it.each([
    [500, '{"status":500}'],
    [404, ''],
    [200, 'not json'],
    [200, '{"realms":[]}'],
    [200, '[{"_id":"","name":"n","members":[]}]'],
    [200, '[{"_id":"r","name":"n","members":{}}]'],
    [302, ''],
  ])('status %i with body %j → UNAVAILABLE', async (status, body) => {
    const stub = await startStub(status, body);
    try {
      await expectCode(new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listRealms('a.b.c'), 'UNAVAILABLE');
    } finally {
      stub.close();
    }
  });

  it.each([
    ['not an array', '{"properties":[]}'],
    ['a property without _id', '[{"_id":"6512f0c2a1b2c3d4e5f60718","name":"a"},{"name":"b"}]'],
    ['an empty _id', '[{"_id":""}]'],
  ])('listProperties: %s → UNAVAILABLE (never a silent "not found")', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      await expectCode(new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listProperties('a.b.c', 'r'), 'UNAVAILABLE');
    } finally {
      stub.close();
    }
  });

  it.each([
    ['not an array', '{"tenants":[]}'],
    ['a tenant without _id', '[{"_id":"6512f0c2a1b2c3d4e5f60a01"},{"name":"Tina"}]'],
    ['an empty _id', '[{"_id":""}]'],
  ])('listTenantIds: %s → UNAVAILABLE (never a silent "not found"), without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const listing = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listTenantIds('a.b.c', 'r');
      await expectCode(listing, 'UNAVAILABLE');
      await expect(listing).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  it.each([
    ['not an object', '[]'],
    ['no term', '{"month":1}'],
    ['another term', '{"term":2027020100}'],
    ['a term as text', '{"term":"2027010100"}'],
  ])('rentTermExists: %s → UNAVAILABLE (never a silent "found"), without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const reading = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).rentTermExists('a.b.c', 'r', TENANT_A, '2027010100');
      await expectCode(reading, 'UNAVAILABLE');
      await expect(reading).rejects.not.toThrow(/month/);
    } finally {
      stub.close();
    }
  });

  it.each([
    [799.9999999999999, '800.00'],
    [0.1 + 0.2, '0.30'],
    [2.831068712794149e-15, '0.00'],
    [-1e-14, '0.00'],
    [0.005, '0.01'],
    [-0.005, '-0.01'],
    [1e21, '1000000000000000000000.00'],
    [-120.5, '-120.50'],
  ])('readRentTerm takes the MRE float %j as %s (review on #78: exponent notation included, no -0.00)', async (amount, expected) => {
    const stub = await startStub(200, JSON.stringify({ term: 2027010100, totalWithoutBalanceAmount: amount, payments: [] }));
    try {
      const read = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readRentTerm('a.b.c', 'r', TENANT_A, '2027010100');
      if (expected.length > 22) await expectCode(read, 'UNAVAILABLE');
      else expect((await read)?.amountDue.amount).toBe(expected);
    } finally {
      stub.close();
    }
  });

  it.each([
    ['a missing amount due', '{"term":2027010100,"payments":[]}'],
    ['payments not an array', '{"term":2027010100,"totalWithoutBalanceAmount":800,"payments":{}}'],
    ['a payment without an amount', '{"term":2027010100,"totalWithoutBalanceAmount":800,"payments":[{"date":"01/01/2027","reference":"Tina"}]}'],
    ['an amount as text', '{"term":2027010100,"totalWithoutBalanceAmount":"800","payments":[]}'],
  ])('readRentTerm: %s → UNAVAILABLE, without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const read = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readRentTerm('a.b.c', 'r', TENANT_A, '2027010100');
      await expectCode(read, 'UNAVAILABLE');
      await expect(read).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  it.each([
    ['not an object with rents', '[]'],
    ['a rent without _id', '{"rents":[{"term":2027010100,"totalWithoutBalanceAmount":800,"occupant":{"name":"Tina"}}]}'],
    ['an amount as text', '{"rents":[{"_id":"6512f0c2a1b2c3d4e5f60a01","term":2027010100,"totalWithoutBalanceAmount":"800","occupant":{"name":"Tina"}}]}'],
    ['a non-finite amount', '{"rents":[{"_id":"6512f0c2a1b2c3d4e5f60a01","term":2027010100,"totalWithoutBalanceAmount":1e400,"occupant":{"name":"Tina"}}]}'],
    ['an unknown status (§37.9)', `{"rents":[${monthRent({ status: 'overdue' })}]}`],
    ['a status of another case', `{"rents":[${monthRent({ status: 'PAID' })}]}`],
    ['no status', `{"rents":[${monthRent({ status: undefined })}]}`],
    ['no totalAmount', `{"rents":[${monthRent({ totalAmount: undefined })}]}`],
    ['a balance as text', `{"rents":[${monthRent({ balance: '0' })}]}`],
    ['a null payment', `{"rents":[${monthRent({ payment: null })}]}`],
    ['a non-finite payment', `{"rents":[${monthRent({}).replace('"payment":0', '"payment":1e400')}]}`],
    ['one good rent and one with an unknown status: no partial list', `{"rents":[${monthRent({})},${monthRent({ status: 'x' })}]}`],
  ])('listRentTerms: %s → UNAVAILABLE, without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const listing = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listRentTerms('a.b.c', 'r', 2027, 1);
      await expectCode(listing, 'UNAVAILABLE');
      await expect(listing).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  /** A rent of `GET /rents/tenant/:id` (§37.10): the month rent's fields without the Tenant's `_id`. */
  const historyRent = (over: Record<string, unknown>) => monthRent({ _id: undefined, ...over });
  it.each([
    ['not an object with rents', '[]'],
    ['rents not an array', '{"occupant":{"name":"Tina"},"rents":{}}'],
    ['an unknown status', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ status: 'overdue' })}]}`],
    ['no status', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ status: undefined })}]}`],
    ['a missing amount due', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ totalWithoutBalanceAmount: undefined })}]}`],
    ['no totalAmount', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ totalAmount: undefined })}]}`],
    ['a balance as text', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ balance: '0' })}]}`],
    ['a null payment', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ payment: null })}]}`],
    ['a term as text', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ term: '2027010100' })}]}`],
    ['a malformed term key', `{"occupant":{"name":"Tina"},"rents":[${historyRent({ term: 202701 })}]}`],
    [
      'a non-finite amount',
      `{"occupant":{"name":"Tina"},"rents":[${historyRent({}).replace('"totalWithoutBalanceAmount":800', '"totalWithoutBalanceAmount":1e400')}]}`,
    ],
    [
      'one good rent and one with an unknown status: no partial list',
      `{"occupant":{"name":"Tina"},"rents":[${historyRent({})},${historyRent({ status: 'x' })}]}`,
    ],
  ])('listTenantRents: %s → UNAVAILABLE, without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const listing = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listTenantRents('a.b.c', 'r', TENANT_A);
      await expectCode(listing, 'UNAVAILABLE');
      await expect(listing).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  it('listTenantRents: an occupant of any shape is not read, and the history is still read', async () => {
    const stub = await startStub(200, `{"occupant":"not an object","rents":[${historyRent({ status: 'paid', payment: 800 })}]}`);
    try {
      const read = await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listTenantRents('a.b.c', 'r', TENANT_A);
      expect(read?.map((r) => [r.term, r.mre.state])).toEqual([['2027010100', 'PAID']]);
    } finally {
      stub.close();
    }
  });

  it.each([
    ['not an object', '[]'],
    [
      'another Tenant',
      '{"_id":"6512f0c2a1b2c3d4e5f60a09","term":2027010100,"payments":[],"promo":0,"notepromo":"","extracharge":0,"noteextracharge":"","occupant":{"name":"Tina"}}',
    ],
    [
      'another term',
      '{"_id":"6512f0c2a1b2c3d4e5f60a01","term":2027020100,"payments":[],"promo":0,"notepromo":"","extracharge":0,"noteextracharge":"","occupant":{"name":"Tina"}}',
    ],
    [
      'promo missing',
      '{"_id":"6512f0c2a1b2c3d4e5f60a01","term":2027010100,"payments":[],"notepromo":"","extracharge":0,"noteextracharge":"","occupant":{"name":"Tina"}}',
    ],
  ])('readRentTermForWriteBack: %s → UNAVAILABLE, without the body in the message', async (_label, body) => {
    const stub = await startStub(200, body);
    try {
      const read = new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).readRentTermForWriteBack('a.b.c', 'r', TENANT_A, '2027010100');
      await expectCode(read, 'UNAVAILABLE');
      await expect(read).rejects.not.toThrow(/Tina/);
    } finally {
      stub.close();
    }
  });

  it('writeRentTermPayments: an error status is REFUSED; no answer, a timeout or an unreadable body is NO_ANSWER; 403 throws', async () => {
    const write = { payments: [], promo: 0, notepromo: '', extracharge: 0, noteextracharge: '', description: '' };
    const outcome = async (status: number, body: string, delayMs = 0) => {
      const stub = await startStub(status, body, delayMs);
      try {
        return await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 200 }).writeRentTermPayments('a.b.c', 'r', TENANT_A, '2027010100', write);
      } finally {
        stub.close();
      }
    };
    expect(await outcome(500, '{}')).toEqual({ kind: 'REFUSED', status: 500 });
    expect(await outcome(200, 'not json')).toMatchObject({ kind: 'NO_ANSWER' });
    expect(await outcome(200, '{"term":1}')).toMatchObject({ kind: 'NO_ANSWER' });
    expect(await outcome(200, '{}', 500)).toMatchObject({ kind: 'NO_ANSWER' });
    await expectCode(outcome(403, ''), 'FORBIDDEN');
    expect(
      await new HttpMreClient({ apiBaseUrl: 'http://127.0.0.1:1/api/v2', timeoutMs: 200 }).writeRentTermPayments('a.b.c', 'r', TENANT_A, '2027010100', write),
    ).toMatchObject({
      kind: 'NO_ANSWER',
    });
  });

  it.each([
    [1e21, '1000000000000000000000'],
    [2.831068712794149e-15, '0.000000000000002831068712794149'],
    [-1.5e-7, '-0.00000015'],
    [1.25e25, '12500000000000000000000000'],
    [64.5, '64.5'],
  ])('decimalText(%j) is %s', (value, expected) => {
    expect(decimalText(value)).toBe(expected);
  });

  it('decimalText: not finite → undefined', () => {
    expect(decimalText(Number.NaN)).toBeUndefined();
    expect(decimalText(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it.each([
    [500, '{"status":500}'],
    [403, ''],
  ])('rentTermExists: status %i is no "not found"', async (status, body) => {
    const stub = await startStub(status, body);
    try {
      await expectCode(
        new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).rentTermExists('a.b.c', 'r', TENANT_A, '2027010100'),
        status === 403 ? 'FORBIDDEN' : 'UNAVAILABLE',
      );
    } finally {
      stub.close();
    }
  });

  it.each([
    [64.5, '64.5'],
    [0, '0'],
    [120, '120'],
    [0.1, '0.1'],
    [33.333333333333336, '33.333333333333336'],
    [-5, null],
    [1e-7, null],
    [1e21, null],
    ['64.5', null],
    [null, null],
  ])('listProperties takes surface %j exactly as %j (no float arithmetic)', async (surface, expected) => {
    const stub = await startStub(200, JSON.stringify([{ _id: 'p1', surface }]));
    try {
      const [property] = await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listProperties('a.b.c', 'r');
      expect(property?.surface?.toString() ?? null).toBe(expected);
    } finally {
      stub.close();
    }
  });

  it('listProperties keeps a property whose display fields are malformed, without them', async () => {
    const body = JSON.stringify([
      { _id: 'p1', name: 42, address: 'Berlin' },
      { _id: 'p2', name: 'ok', address: { street1: 7, city: 'Köln' } },
      { _id: 'p3', name: '' },
    ]);
    const stub = await startStub(200, body);
    try {
      expect(await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listProperties('a.b.c', 'r')).toEqual([
        { mrePropertyId: 'p1', name: null, address: null, surface: null },
        { mrePropertyId: 'p2', name: 'ok', address: { city: 'Köln' }, surface: null },
        { mrePropertyId: 'p3', name: null, address: null, surface: null },
      ]);
    } finally {
      stub.close();
    }
  });

  it('drops members with unknown roles or shape individually, keeping the rest', async () => {
    const body = JSON.stringify([
      {
        _id: 'r1',
        name: 'n',
        members: [{ email: 'a@b', role: 'owner' }, { email: '', role: 'administrator' }, 'garbage', { email: 'c@d', role: 'renter' }],
      },
      { _id: 'r2', name: 'm', members: [{ email: 'a@b', role: 'administrator' }] },
    ]);
    const stub = await startStub(200, body);
    try {
      const realms = await new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 2000 }).listRealms('a.b.c');
      expect(realms).toEqual([
        { mreRealmId: 'r1', name: 'n', members: [{ email: 'c@d', role: 'renter' }] },
        { mreRealmId: 'r2', name: 'm', members: [{ email: 'a@b', role: 'administrator' }] },
      ]);
    } finally {
      stub.close();
    }
  });

  it('does not follow redirects with the caller token', async () => {
    const target = await startStub(200, '[]');
    const server = createServer((_req, res) => res.writeHead(302, { location: `${target.url}/realms` }).end());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      await expectCode(new HttpMreClient({ apiBaseUrl: `http://127.0.0.1:${port}/api/v2`, timeoutMs: 2000 }).listRealms('a.b.c'), 'UNAVAILABLE');
    } finally {
      server.close();
      target.close();
    }
  });

  it('times out → UNAVAILABLE', async () => {
    const stub = await startStub(200, '[]', 500);
    try {
      await expectCode(new HttpMreClient({ apiBaseUrl: stub.url, timeoutMs: 50 }).listRealms('a.b.c'), 'UNAVAILABLE');
    } finally {
      stub.close();
    }
  });

  it('connection refused → UNAVAILABLE', async () => {
    await expectCode(new HttpMreClient({ apiBaseUrl: 'http://127.0.0.1:9/api/v2', timeoutMs: 2000 }).listRealms('a.b.c'), 'UNAVAILABLE');
  });
});
