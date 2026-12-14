import { beforeAll, describe, expect, it } from 'vitest';
import { extractText, getDocumentProxy } from 'unpdf';
import { z } from 'zod';

/**
 * api-design §37.12 rule 6, VC-X-100 code PR (1): the contract of MRE's PDF route
 * `GET /api/v2/documents/:document/:id/:term` against the REAL pinned stack with the `pdfgenerator` overlay of #458,
 * pinned before any code uses it. A file of its own next to `mre.contract.test.ts` (same runner, same rules: only when
 * MRE_CONTRACT_API_URL is set, in CI's compose-smoke; never against a shared or production MRE). Synthetic data only.
 */
const apiUrl = process.env['MRE_CONTRACT_API_URL'];
if (apiUrl === undefined && process.env['REQUIRE_MRE_CONTRACT'] === '1') {
  throw new Error('MRE_CONTRACT_API_URL must be set when REQUIRE_MRE_CONTRACT=1');
}

const idContract = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) });

describe.skipIf(apiUrl === undefined)('MRE PDF route contract (pinned baseline with the overlay of #458)', () => {
  const base = apiUrl ?? '';
  const run = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const email = `contract-pdf-${run}@example.com`;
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
    realmA = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`A ${run}`) })).json)._id;
    realmB = idContract.parse((await call('/realms', { method: 'POST', token: t, body: realmBody(`B ${run}`) })).json)._id;
  });

  describe("a Tenant's PDFs (§37.12 rule 6, VC-X-100 code PR (1)): GET /documents/:document/:id/:term, pinned before any code uses it", () => {
    // A synthetic Tenant with an umlaut in the name, so the file name shows the overlay's character set (#458): letters,
    // digits, `.`, `_`, `-` and space are kept, everything else becomes `_`. The Cockpit builds its own file name with the
    // same set (§37.12 rule 3), so this pins what MRE does with the same name.
    const term = '2025020100';
    const tenantName = 'Erika Müller-Lüdenscheidt';
    /** A second synthetic Tenant of the same Realm: nothing of it may appear in the first Tenant's PDFs. */
    const otherName = 'Otto Nebenmieter';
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
      const propertyId = idContract.parse(property.json)._id;
      const create = (name: string) =>
        call('/tenants', {
          method: 'POST',
          token: t,
          realm: realmA,
          body: {
            name,
            isCompany: false,
            leaseId,
            beginDate: '01/01/2025',
            endDate: '31/12/2025',
            frequency: 'months',
            properties: [{ propertyId, rent: 650, entryDate: '01/01/2025', exitDate: '31/12/2025', expenses: [] }],
          },
        });
      expect((await create(otherName)).status).toBe(200);
      const tenant = await create(tenantName);
      expect(tenant.status).toBe(200);
      tenantId = z.object({ _id: z.string().regex(/^[0-9a-f]{24}$/) }).parse(tenant.json)._id;
    });

    it.each(documents)(
      '%s: 200, a PDF with the name and the month in its text and nothing of another Tenant, and a plain file name',
      async (document) => {
        const res = await pdf(`${document}/${tenantId}/${term}`, { token: await token(), realm: realmA });
        expect(res.status).toBe(200);
        expect(res.type).toMatch(/^application\/pdf/);
        expect(res.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        expect(res.disposition).toBe(`attachment; filename="Erika M_ller-L_denscheidt-${term}.pdf"`);
        // The text, not the bytes (the PDF carries a creation date): the fixture's name and the term's month appear
        // (MRE prints the term as `MMMM YYYY` in the Realm's locale), the other Tenant of the Realm does not.
        const { text } = await extractText(await getDocumentProxy(new Uint8Array(res.body)), { mergePages: true });
        expect(text).toContain(tenantName);
        expect(text).toMatch(/(Februar|February) 2025/);
        expect(text).not.toContain(otherName);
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
