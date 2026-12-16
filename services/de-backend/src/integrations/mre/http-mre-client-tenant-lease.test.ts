import { inspect } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpMreClient } from './http-mre-client.js';
import { MreClientError } from './mre-client.js';
import { applyChange, type LeaseChange } from '../../domains/rental-contract-reference/index.js';
import { MreTenantRecord, NOT_SENT_FIELDS, leaseWriteBody, readTenantLease } from './mre-tenant-lease-body.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './fake-mre.test-support.js';

/**
 * The lease editor's MRE calls (api-design.md §37.13 rules 4, 6 and 7, VC-X-103): the lease from the Realm's list, the
 * terms with their payments, and the PATCH body built from the list record, against the fake MRE that mirrors the
 * contract test. Synthetic values only.
 */
const T1 = '6512f0c2a1b2c3d4e5f60a01';
const T2 = '6512f0c2a1b2c3d4e5f60a02';
const B1 = '6512f0c2a1b2c3d4e5f60a11';
const P1 = '6512f0c2a1b2c3d4e5f60b01';
const anna = () => signJwt({ account: { email: 'anna@example.com' } });

const tenant = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: T1,
  realmId: 'realm-a',
  name: 'Synthetische Mieterin',
  isCompany: false,
  reference: 'T-0001',
  contacts: [{ contact: 'Synthetische Mieterin', email: 'tenant@example.com', phone: '+49 30 0000000' }],
  street1: 'Musterweg 1',
  zipCode: '10115',
  city: 'Berlin',
  beginDate: '01/01/2025',
  endDate: '31/12/2027',
  terminationDate: null,
  leaseId: '6512f0c2a1b2c3d4e5f60c01',
  guaranty: 1400,
  vatRatio: 0,
  properties: [
    {
      propertyId: P1,
      property: { _id: P1, name: 'copy, never sent' },
      rent: 850.1,
      entryDate: '01/01/2025',
      exitDate: '31/12/2027',
      expenses: [{ title: 'Nebenkosten', amount: 150, beginDate: '01/01/2025', endDate: '31/12/2027' }],
    },
  ],
  // What toOccupantData adds, and MRE's own fields DE never sends back.
  rents: [{ term: 2025010100 }],
  documents: [],
  stepperMode: false,
  status: 'enabled',
  terminated: false,
  contactEmails: ['tenant@example.com'],
  hasContactEmails: true,
  total: 1000.1,
  ...over,
});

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
      tenants: [],
      rents: { [T1]: [2026030100, 2026040100] },
      rentTerms: {
        [`${T1}/2026030100`]: { totalWithoutBalanceAmount: 1000.1, payments: [{ amount: 1000.1, type: 'transfer' }] },
        [`${T1}/2026040100`]: { totalWithoutBalanceAmount: 1000.1 },
      },
    },
    {
      _id: 'realm-b',
      name: 'B',
      members: [{ name: 'Bert', email: 'bert@example.com', role: 'administrator', registered: true }],
      applications: [],
      tenants: [{ ...tenant(), _id: B1 }],
    },
  ];
  mre = await startFakeMre(realms);
  client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
});
afterAll(() => mre.close());
beforeEach(() => {
  (realms[0] as FakeRealm).tenants = [tenant(), tenant({ _id: T2, reference: 'T-0002', properties: [] })];
  mre.tenantPatches.length = 0;
  mre.tenantFaults.length = 0;
});

describe('readTenantLease (rule 4)', () => {
  it('reads the lease fields from the Realm’s list, amounts as MRE holds them, and nothing else', async () => {
    const read = await client.readTenantLease(anna(), 'realm-a', T1);
    expect(read?.lease).toEqual({
      mreTenantId: T1,
      beginDate: '2025-01-01',
      endDate: '2027-12-31',
      terminationDate: null,
      leaseTypeId: '6512f0c2a1b2c3d4e5f60c01',
      lines: [
        {
          mrePropertyId: P1,
          entryDate: '2025-01-01',
          exitDate: '2027-12-31',
          rent: '850.1',
          expenses: [{ title: 'Nebenkosten', amount: '150', beginDate: '2025-01-01', endDate: '2027-12-31' }],
        },
      ],
    });
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/tenants', organizationid: 'realm-a' });
  });

  it('holds the record opaquely: it prints, serialises and inspects as a marker', async () => {
    const read = await client.readTenantLease(anna(), 'realm-a', T1);
    const shown = [JSON.stringify(read), String(read?.record), inspect(read, { depth: 5 }), `${JSON.stringify({ error: read?.record })}`].join(' ');
    expect(shown).not.toMatch(/Synthetische|tenant@example|Musterweg|0000000/);
    expect(shown).toContain('[MRE tenant record]');
  });

  it('answers undefined for a Tenant the Realm does not list (another Realm’s included)', async () => {
    expect(await client.readTenantLease(anna(), 'realm-a', B1)).toBeUndefined();
    expect(await client.readTenantLease(anna(), 'realm-a', '6512f0c2a1b2c3d4e5f60aff')).toBeUndefined();
  });

  it('reads a Tenant without reference as unavailable, never as a lease to write', async () => {
    (realms[0] as FakeRealm).tenants = [tenant({ reference: undefined })];
    await expect(client.readTenantLease(anna(), 'realm-a', T1)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

describe('listTenantLeaseTerms (rule 7 steps 4 and 9)', () => {
  it('reads each term’s due amount (MRE’s totalAmount) and its payments', async () => {
    expect(await client.listTenantLeaseTerms(anna(), 'realm-a', T1)).toEqual([
      { term: '2026030100', grandTotal: '1000.10', payments: ['1000.10'] },
      { term: '2026040100', grandTotal: '1000.10', payments: [] },
    ]);
  });

  it('answers undefined for a Tenant MRE does not know', async () => {
    expect(await client.listTenantLeaseTerms(anna(), 'realm-a', T2)).toBeUndefined();
  });
});

describe('leaseWriteBody (rule 6)', () => {
  const read = () => {
    const r = readTenantLease(tenant());
    if (r === undefined) throw new Error('unreadable');
    return r;
  };

  it('sends every field as read but those MRE adds, reference always, lines without the property copy', () => {
    const { lease, record } = read();
    const body = leaseWriteBody(record, lease);
    for (const field of NOT_SENT_FIELDS) expect(body).not.toHaveProperty(field);
    expect(body).toMatchObject({
      _id: T1,
      reference: 'T-0001',
      name: 'Synthetische Mieterin',
      contacts: tenant()['contacts'],
      street1: 'Musterweg 1',
      guaranty: 1400,
      beginDate: '01/01/2025',
      endDate: '31/12/2027',
    });
    expect(body['properties']).toEqual([
      {
        propertyId: P1,
        rent: 850.1,
        entryDate: '01/01/2025',
        exitDate: '31/12/2027',
        expenses: [{ title: 'Nebenkosten', amount: 150, beginDate: '01/01/2025', endDate: '31/12/2027' }],
      },
    ]);
    expect(JSON.stringify(body)).not.toContain('copy, never sent');
  });

  it('sends terminationDate with every change, as the lease holds it (contract case 8)', () => {
    const { lease, record } = read();
    const none = leaseWriteBody(record, { ...lease, endDate: '2028-12-31' });
    expect(Object.keys(none)).toContain('terminationDate');
    expect(none['terminationDate']).toBeNull();
    expect(leaseWriteBody(record, { ...lease, terminationDate: '2026-06-30' })['terminationDate']).toBe('30/06/2026');
    // A list record that holds no such field (MRE leaves an unset field out) still gets it in the body.
    const { terminationDate: _left, ...withoutField } = tenant();
    const sparse = leaseWriteBody(new MreTenantRecord(withoutField), { ...lease, endDate: '2028-12-31' });
    expect(Object.keys(sparse)).toContain('terminationDate');
    expect(sparse['terminationDate']).toBeNull();
  });

  it('sends amounts as numbers from their decimal text', () => {
    const { lease, record } = read();
    for (const [text, number] of [
      ['850.10', 850.1],
      ['0.01', 0.01],
      ['1234567.89', 1234567.89],
    ] as const) {
      const body = leaseWriteBody(record, { ...lease, lines: [{ ...lease.lines[0]!, rent: text }] });
      expect((body['properties'] as { rent: number }[])[0]?.rent).toBe(number);
    }
  });

  it('sends every amount the change does not set as MRE holds it, never rounded (a rounded one rebuilds past terms)', () => {
    const P2 = '6512f0c2a1b2c3d4e5f60b02';
    const line = (propertyId: string, rent: number, amount: number) => ({
      propertyId,
      rent,
      entryDate: '01/01/2025',
      exitDate: '31/12/2027',
      expenses: [{ title: 'Nebenkosten', amount, beginDate: '01/01/2025', endDate: '31/12/2027' }],
    });
    const r = readTenantLease(tenant({ properties: [line(P1, 700.005, 33.333), line(P2, 500, 12.345)] }));
    if (r === undefined) throw new Error('unreadable');
    expect(r.lease.lines.map((l) => [l.rent, l.expenses[0]?.amount])).toEqual([
      ['700.005', '33.333'],
      ['500', '12.345'],
    ]);
    type Sent = { propertyId: string; rent: number; expenses: { amount: number }[] };
    const sent = (change: LeaseChange) => leaseWriteBody(r.record, applyChange(r.lease, change))['properties'] as Sent[];
    for (const change of [
      { change: 'TERMINATE', terminationDate: '2026-06-30' },
      { change: 'EXTEND', endDate: '2028-12-31' },
      { change: 'AMOUNTS_FROM', mrePropertyId: P2, effectiveMonth: '2026-04', rent: '520.00' },
    ] as const) {
      const p1 = sent(change).find((l) => l.propertyId === P1);
      expect(p1?.rent, change.change).toBe(700.005);
      expect(p1?.expenses[0]?.amount, change.change).toBe(33.333);
    }
    // The line the change splits: its earlier part keeps MRE's numbers, the new part takes the rent asked for and keeps
    // the expenses it carries over.
    const split = sent({ change: 'AMOUNTS_FROM', mrePropertyId: P2, effectiveMonth: '2026-04', rent: '520.00' }).filter((l) => l.propertyId === P2);
    expect(split.map((l) => [l.rent, l.expenses.map((e) => e.amount)])).toEqual([
      [500, [12.345]],
      [520, [12.345]],
    ]);
  });

  it('never sends a $ key, and refuses a record without reference or of another Tenant', () => {
    const { lease } = read();
    expect(Object.keys(leaseWriteBody(new MreTenantRecord({ ...tenant(), $set: { name: 'x' } }), lease))).not.toContain('$set');
    expect(() => leaseWriteBody(new MreTenantRecord({ ...tenant(), reference: '' }), lease)).toThrow(/reference/);
    expect(() => leaseWriteBody(new MreTenantRecord({ ...tenant(), _id: T2 }), lease)).toThrow();
  });
});

describe('amendTenantLease (rule 6, edge case 11)', () => {
  it('PATCHes the Tenant and reads only the lease fields of the answer', async () => {
    const read = await client.readTenantLease(anna(), 'realm-a', T1);
    if (read === undefined) throw new Error('not read');
    const result = await client.amendTenantLease(anna(), 'realm-a', read.record, { ...read.lease, endDate: '2028-12-31' });
    expect(result).toEqual({ kind: 'ANSWERED', lease: { ...read.lease, endDate: '2028-12-31' } });
    expect(JSON.stringify(result)).not.toMatch(/Synthetische|tenant@example/);
    expect(mre.tenantPatches).toHaveLength(1);
    expect(mre.tenantPatches[0]).toMatchObject({ reference: 'T-0001', name: 'Synthetische Mieterin', terminationDate: null });
    expect(mre.requests.at(-1)).toMatchObject({ path: `/api/v2/tenants/${T1}`, organizationid: 'realm-a' });
  });

  it('answers MRE’s refusal by its status only, a lost answer as NO_ANSWER, and throws for a refused caller', async () => {
    const read = await client.readTenantLease(anna(), 'realm-a', T1);
    if (read === undefined) throw new Error('not read');
    mre.tenantFaults.push('REFUSE_409', 'DROP_ANSWER');
    const refused = await client.amendTenantLease(anna(), 'realm-a', read.record, read.lease);
    expect(refused).toEqual({ kind: 'REFUSED', status: 409 });
    expect((await client.amendTenantLease(anna(), 'realm-a', read.record, read.lease)).kind).toBe('NO_ANSWER');
    await expect(client.amendTenantLease('not-a-token', 'realm-a', read.record, read.lease)).rejects.toBeInstanceOf(MreClientError);
  });
});
