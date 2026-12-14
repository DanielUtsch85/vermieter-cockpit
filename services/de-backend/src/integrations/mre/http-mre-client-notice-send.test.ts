import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpMreClient } from './http-mre-client.js';
import { MreClientError } from './mre-client.js';
import { signJwt, startFakeMre, type FakeMre, type FakeRealm } from './fake-mre.test-support.js';

/**
 * `sendNotice` (api-design.md §37.12 rule 4, VC-X-100): `POST /emails` for one Tenant and one term, and the reading of
 * MRE's answer in the shape #489 measured. DE reads only `"<n>".status.id` and whether `error` exists. Synthetic values.
 */
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const OTHER = '6512f0c2a1b2c3d4e5f60a02';
const TERM = '2027020100';
const anna = () => signJwt({ account: { email: 'anna@example.com' } });

let mre: FakeMre;
let client: HttpMreClient;

beforeAll(async () => {
  const realms: FakeRealm[] = [
    {
      _id: 'realm-a',
      name: 'A',
      members: [{ name: 'Anna', email: 'anna@example.com', role: 'administrator', registered: true }],
      applications: [],
      rents: { [TENANT]: [Number(TERM)] },
    },
  ];
  mre = await startFakeMre(realms);
  client = new HttpMreClient({ apiBaseUrl: mre.apiBaseUrl, timeoutMs: 2000 });
});
afterAll(() => mre.close());
beforeEach(() => {
  mre.emailSending.on = false;
  mre.emails.length = 0;
  mre.emailFaults.length = 0;
});

describe('HttpMreClient.sendNotice against the fake MRE', () => {
  it('sends one Tenant and one term with the year and month of the term', async () => {
    await client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall');
    expect(mre.emails).toEqual([{ document: 'rentcall', tenantIds: [TENANT], terms: [TERM], year: 2027, month: 2 }]);
    expect(mre.requests.at(-1)).toMatchObject({ path: '/api/v2/emails', organizationid: 'realm-a' });
  });

  it('reads <devid> as NOT_SENT: MRE’s own switch is off', async () => {
    await expect(client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall')).resolves.toEqual({ kind: 'NOT_SENT' });
  });

  it('reads a real message id as SENT', async () => {
    mre.emailSending.on = true;
    await expect(client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'invoice')).resolves.toEqual({ kind: 'SENT' });
  });

  it('reads MRE’s error entry as FAILED without keeping its text', async () => {
    mre.emailFaults.push('ERROR_ENTRY');
    const result = await client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall');
    expect(result).toEqual({ kind: 'FAILED', status: 200 });
    expect(JSON.stringify(result)).not.toContain('not read by DE');
  });

  it('reads a 500 as FAILED', async () => {
    mre.emailFaults.push('FAIL');
    await expect(client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall')).resolves.toEqual({ kind: 'FAILED', status: 500 });
  });

  it('reads a dropped answer as NO_ANSWER', async () => {
    mre.emailFaults.push('DROP_ANSWER');
    await expect(client.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall')).resolves.toEqual({ kind: 'NO_ANSWER' });
  });

  it('throws an access error when MRE refuses the caller or the Realm', async () => {
    await expect(client.sendNotice('not-a-token', 'realm-a', TENANT, TERM, 'rentcall')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(client.sendNotice(anna(), 'realm-b', TENANT, TERM, 'rentcall')).rejects.toBeInstanceOf(MreClientError);
    await expect(client.sendNotice(anna(), 'realm-b', TENANT, TERM, 'rentcall')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('HttpMreClient.sendNotice reading other shapes', () => {
  const answering = (status: number, body: string) =>
    new HttpMreClient({ apiBaseUrl: 'http://mre.invalid/api/v2', timeoutMs: 2000, fetch: () => Promise.resolve(new Response(body, { status })) });
  const send = (status: number, body: unknown) =>
    answering(status, typeof body === 'string' ? body : JSON.stringify(body)).sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall');
  const entry = (extra: Record<string, unknown>) => [{ name: 'x', tenantId: TENANT, document: 'rentcall', term: Number(TERM), ...extra }];

  it.each([
    ['one real id among the contact keys', entry({ '0': { status: { id: '<devid>' } }, '1': { status: { id: '<a@b>' } } }), { kind: 'SENT' }],
    ['a real id next to a key without one', entry({ '0': { status: {} }, '1': { status: { id: '<a@b>' } } }), { kind: 'SENT' }],
    ['<devid> on every key', entry({ '0': { status: { id: '<devid>' } }, '1': { status: { id: '<devid>' } } }), { kind: 'NOT_SENT' }],
    ['no contact key', entry({}), { kind: 'FAILED', status: 200 }],
    ['an empty id', entry({ '0': { status: { id: '' } } }), { kind: 'FAILED', status: 200 }],
    ['a top-level status only', entry({ status: { id: '<a@b>' } }), { kind: 'FAILED', status: 200 }],
    ['an error next to an id', entry({ '0': { status: { id: '<a@b>' } }, error: { status: 500 } }), { kind: 'FAILED', status: 200 }],
    ['another Tenant', [{ tenantId: OTHER, '0': { status: { id: '<a@b>' } } }], { kind: 'FAILED', status: 200 }],
    ['no entry', [], { kind: 'FAILED', status: 200 }],
    ['two entries', [...entry({ '0': { status: { id: '<a@b>' } } }), ...entry({ '0': { status: { id: '<c@d>' } } })], { kind: 'FAILED', status: 200 }],
    ['not a list', { '0': { status: { id: '<a@b>' } } }, { kind: 'FAILED', status: 200 }],
  ])('%s', async (_name, body, expected) => {
    await expect(send(200, body)).resolves.toEqual(expected);
  });

  it('reads a body that is no JSON as NO_ANSWER', async () => {
    await expect(send(200, '<html>')).resolves.toEqual({ kind: 'NO_ANSWER' });
  });

  it('reads 422 (no recipient) as FAILED without reading the body', async () => {
    await expect(send(422, 'not read')).resolves.toEqual({ kind: 'FAILED', status: 422 });
  });

  it('reads a network failure as NO_ANSWER', async () => {
    const failing = new HttpMreClient({ apiBaseUrl: 'http://mre.invalid/api/v2', timeoutMs: 2000, fetch: () => Promise.reject(new Error('reset')) });
    await expect(failing.sendNotice(anna(), 'realm-a', TENANT, TERM, 'rentcall')).resolves.toEqual({ kind: 'NO_ANSWER' });
  });
});
