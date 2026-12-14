import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpMreClient } from './http-mre-client.js';

/**
 * api-design §37.12 rule 6, VC-X-100 code PR (2): the contract of MRE's `POST /api/v2/emails` against the REAL pinned
 * stack with the emailer overlay (deploy/mre-emailer), pinned before the sending path (code PR (4)) uses it. A file of
 * its own next to `mre.contract.test.ts` (same runner, same rules: only when MRE_CONTRACT_API_URL is set, in CI's
 * compose-smoke; never against a shared or production MRE).
 *
 * The Realm's mail account is the SMTP catcher of `docker-compose.mail-test.yml` (test only), never a real mail server.
 * MRE_CONTRACT_EMAILS names the state of the emailer's switch the step has set: `off` (docker-compose.yml's
 * ALLOW_SENDING_EMAILS 'false') runs the cases of the switch off, and is the gate case of the overlay: with a mail account
 * in the Realm and NODE_ENV production, nothing reaches the catcher (on the plain pinned emailer it does); `on`
 * (MRE_TEST_ALLOW_SENDING_EMAILS=true) runs the case of a real sending, caught by the catcher, and pins the sent notice
 * in MRE's reads as DE's client reads it (`notices`, §37.12 rule 2). Synthetic data only (@example.org addresses).
 */
const apiUrl = process.env['MRE_CONTRACT_API_URL'];
const catcherUrl = process.env['MRE_CONTRACT_MAIL_CATCHER_URL'];
const mode = process.env['MRE_CONTRACT_EMAILS'];
if (apiUrl !== undefined && (catcherUrl === undefined || (mode !== 'off' && mode !== 'on'))) {
  throw new Error('MRE_CONTRACT_MAIL_CATCHER_URL and MRE_CONTRACT_EMAILS (off or on) must be set with MRE_CONTRACT_API_URL');
}
if (apiUrl === undefined && process.env['REQUIRE_MRE_CONTRACT'] === '1') {
  throw new Error('MRE_CONTRACT_API_URL must be set when REQUIRE_MRE_CONTRACT=1');
}

const idContract = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) });
/** One entry of MRE's answer to `POST /emails` (emailmanager.js at 479d0ad), as far as this test reads it. */
const sendingEntry = z
  .object({
    tenantId: z.string(),
    document: z.string(),
    term: z.number(),
    status: z.object({ id: z.string() }).passthrough().optional(),
    error: z.unknown().optional(),
  })
  .passthrough();
const caughtList = z.object({
  messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })), Subject: z.string() }).passthrough()),
});
const caughtMessage = z.object({ Attachments: z.array(z.object({ FileName: z.string(), ContentType: z.string() }).passthrough()) }).passthrough();

describe.skipIf(apiUrl === undefined)(`MRE POST /emails contract (pinned baseline with the emailer overlay), switch ${mode ?? '-'}`, () => {
  const base = apiUrl ?? '';
  const catcher = catcherUrl ?? '';
  const run = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const email = `contract-mail-${run}@example.com`;
  const password = `Contract-${run}`;
  /** The synthetic Tenants' addresses: the only recipients the catcher may see for them. */
  const firstAddress = `mieterin-eins-${run}@example.org`;
  const secondAddress = `mieter-zwei-${run}@example.org`;
  const noLeaseAddress = `ohne-vertrag-${run}@example.org`;
  const february = '2025020100';
  const march = '2025030100';
  let realmA = '';
  let realmB = '';
  let first = '';
  let second = '';
  let noLease = '';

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

  async function send(body: unknown, realm: string) {
    return call('/emails', { method: 'POST', token: await token(), realm, body });
  }

  /** The mails the catcher holds for one address. */
  async function caughtFor(address: string) {
    const res = await fetch(`${catcher}/api/v1/messages?limit=500`);
    expect(res.status).toBe(200);
    return caughtList.parse(await res.json()).messages.filter((m) => m.To.some((to) => to.Address.toLowerCase() === address));
  }

  /** The raw `emailStatus` of a Tenant's rent in MRE's month read. */
  async function emailStatusOf(tenantId: string, year: number, month: number): Promise<unknown> {
    const { status, json } = await call(`/rents/${year}/${String(month).padStart(2, '0')}`, { token: await token(), realm: realmA });
    expect(status).toBe(200);
    const rents = z.object({ rents: z.array(z.object({ _id: z.string() }).passthrough()) }).parse(json).rents;
    return rents.find((r) => r._id === tenantId)?.['emailStatus'];
  }

  beforeAll(async () => {
    const signup = await call('/authenticator/landlord/signup', {
      method: 'POST',
      body: { firstname: 'Contract', lastname: 'Mail', email, password },
    });
    expect(signup.status).toBe(201);
    const t = await token();
    // Realm A's mail account is the catcher (docker-compose.mail-test.yml), the only mail server the test may reach.
    const smtp = {
      selected: true,
      server: 'smtp-catcher',
      port: 587,
      secure: false,
      authentication: false,
      fromEmail: `vermieter-${run}@example.org`,
      replyToEmail: `vermieter-${run}@example.org`,
    };
    const realmBody = (name: string, thirdParties?: unknown) => ({
      name,
      currency: 'EUR',
      locale: 'de-DE',
      members: [{ name: 'Contract', email, role: 'administrator', registered: true }],
      ...(thirdParties === undefined ? {} : { thirdParties }),
    });
    realmA = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`Mail A ${run}`, { smtp }) })).json)._id;
    realmB = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`Mail B ${run}`) })).json)._id;

    const lease = await call('/leases', {
      method: 'POST',
      token: t,
      realm: realmA,
      body: { name: 'Vertrag Mail', numberOfTerms: 12, timeRange: 'months', active: true },
    });
    expect(lease.status).toBe(200);
    const leaseId = idContract.parse(lease.json)._id;
    const property = await call('/properties', { method: 'POST', token: t, realm: realmA, body: { type: 'apartment', name: 'Wohnung Mail', price: 650 } });
    expect(property.status).toBe(200);
    const propertyId = idContract.parse(property.json)._id;
    const create = async (name: string, address: string, withLease: boolean) => {
      const tenant = await call('/tenants', {
        method: 'POST',
        token: t,
        realm: realmA,
        body: {
          name,
          isCompany: false,
          ...(withLease ? { leaseId } : {}),
          beginDate: '01/01/2025',
          endDate: '31/12/2025',
          frequency: 'months',
          contacts: [{ contact: name, email: address, phone: '' }],
          properties: [{ propertyId, rent: 650, entryDate: '01/01/2025', exitDate: '31/12/2025', expenses: [] }],
        },
      });
      expect(tenant.status).toBe(200);
      return idContract.parse(tenant.json)._id;
    };
    // Created in this order: MRE finds them in it (point 4 of §37.12 "As the code stands").
    first = await create('Erika Beispiel (synthetisch)', firstAddress, true);
    second = await create('Otto Beispiel (synthetisch)', secondAddress, true);
    // No lease type: MRE cannot render its PDF, so the emailer fails for it.
    noLease = await create('Ohne Vertrag (synthetisch)', noLeaseAddress, false);
  }, 60_000);

  describe.runIf(mode === 'off')('the switch off (ALLOW_SENDING_EMAILS false, NODE_ENV production)', () => {
    it('one Tenant, one term: 200, one entry with MRE <devid> status; nothing reaches the catcher and MRE records no sending', async () => {
      const res = await send({ document: 'invoice', tenantIds: [first], terms: [february], year: 2025, month: 2 }, realmA);
      expect(res.status).toBe(200);
      const entries = z.array(sendingEntry).parse(res.json);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ tenantId: first, document: 'invoice', term: Number(february), status: { id: '<devid>' } });
      expect(entries[0]?.error).toBeUndefined();
      // The gate case of the overlay: the Realm has a mail account, the switch says 'false', no mail leaves.
      expect(await caughtFor(firstAddress)).toEqual([]);
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      expect((await client.readRentTerm(await token(), realmA, first, february))?.notices).toEqual([]);
      expect((await client.listRentTerms(await token(), realmA, 2025, 2)).find((r) => r.mreTenantId === first)?.notices).toEqual([]);
    }, 60_000);

    it('two Tenants and two terms: the n-th term goes to the n-th Tenant as MRE finds them, not as sent (pinned as it is)', async () => {
      const res = await send({ document: 'rentcall', tenantIds: [second, first], terms: [february, march], year: 2025, month: 2 }, realmA);
      expect(res.status).toBe(200);
      const entries = z.array(sendingEntry).parse(res.json);
      expect(entries.map((e) => [e.tenantId, e.term])).toEqual([
        [first, Number(february)],
        [second, Number(march)],
      ]);
      expect(await caughtFor(secondAddress)).toEqual([]);
    }, 60_000);

    it('a Tenant of another Realm: 200 with an empty answer, nothing sent', async () => {
      const res = await send({ document: 'invoice', tenantIds: [first], terms: [february], year: 2025, month: 2 }, realmB);
      expect(res.status).toBe(200);
      expect(res.json).toEqual([]);
    }, 60_000);

    it('one failed Tenant makes the whole answer 500, the successful entry included', async () => {
      const res = await send({ document: 'invoice', tenantIds: [first, noLease], terms: [february, february], year: 2025, month: 2 }, realmA);
      expect(res.status).toBe(500);
      const entries = z.array(sendingEntry).parse(res.json);
      expect(entries.find((e) => e.tenantId === first)).toMatchObject({ status: { id: '<devid>' } });
      expect(entries.find((e) => e.tenantId === noLease)?.error).toBeDefined();
      expect(await caughtFor(noLeaseAddress)).toEqual([]);
    }, 60_000);
  });

  describe.runIf(mode === 'on')('the switch on (ALLOW_SENDING_EMAILS true), the Realm sending to the catcher', () => {
    it('one Tenant, one term: 200, a real message id; the catcher has one mail with the PDF; MRE records the sending, DE reads type and date only', async () => {
      const before = Date.now();
      const res = await send({ document: 'rentcall_reminder', tenantIds: [first], terms: [february], year: 2025, month: 2 }, realmA);
      const after = Date.now();
      expect(res.status).toBe(200);
      const entries = z.array(sendingEntry).parse(res.json);
      expect(entries).toHaveLength(1);
      expect(entries[0]?.error).toBeUndefined();
      expect(entries[0]?.status?.id).toBeDefined();
      expect(entries[0]?.status?.id).not.toBe('<devid>');

      const caught = await caughtFor(firstAddress);
      expect(caught).toHaveLength(1);
      expect(caught[0]?.Subject).not.toBe('');
      const message = caughtMessage.parse(await (await fetch(`${catcher}/api/v1/message/${caught[0]?.ID ?? ''}`)).json());
      expect(message.Attachments.map((a) => a.ContentType)).toEqual(['application/pdf']);
      // Nothing for the other Tenants of the Realm.
      expect(await caughtFor(secondAddress)).toEqual([]);

      // MRE's raw month read carries the recipient; DE's client keeps only the template and the date (§37.12 rule 2).
      const raw = z
        .object({ rentcall_reminder: z.array(z.object({ sentTo: z.string(), sentDate: z.string() })) })
        .passthrough()
        .parse(await emailStatusOf(first, 2025, 2));
      expect(raw.rentcall_reminder.map((s) => s.sentTo)).toEqual([firstAddress]);
      const client = new HttpMreClient({ apiBaseUrl: base, timeoutMs: 5000 });
      const notices = (await client.readRentTerm(await token(), realmA, first, february))?.notices ?? [];
      expect(notices.map((n) => Object.keys(n).sort())).toEqual([['document', 'sentAt']]);
      expect(notices[0]?.document).toBe('rentcall_reminder');
      const sentAt = Date.parse(notices[0]?.sentAt ?? '');
      expect(sentAt).toBeGreaterThanOrEqual(before - 5000);
      expect(sentAt).toBeLessThanOrEqual(after + 5000);
      expect((await client.listRentTerms(await token(), realmA, 2025, 2)).find((r) => r.mreTenantId === first)?.notices).toEqual(notices);
      // The other Tenant's term has no sending.
      expect((await client.readRentTerm(await token(), realmA, second, february))?.notices).toEqual([]);
    }, 60_000);
  });
});
