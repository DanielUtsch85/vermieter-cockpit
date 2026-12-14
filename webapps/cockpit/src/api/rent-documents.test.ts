import { describe, expect, it } from 'vitest';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { DOCUMENT_NOT_RENDERED, RENT_DOCUMENTS, fetchRentDocument, rentDocumentFileName } from './rent-documents';

/** api-design.md §37.12 rule 3 (VC-X-100, code PR (3)): the PDFs are fetched in the browser, directly from MRE. */
const TENANT = '64b7f0c2a1b2c3d4e5f60720';
const TERM = '2027020100';
const pdf = (headers: Record<string, string> = {}) =>
  new Response('%PDF-1.4 synthetic', {
    status: 200,
    headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="x.pdf"', ...headers },
  });

describe('rentDocumentFileName (Entscheidung des Projektinhabers, 2026-12-14, question 5)', () => {
  it('<typ>-<YYYY-MM>-<name>.pdf for each of the four types, German type names', () => {
    expect(RENT_DOCUMENTS.map((d) => rentDocumentFileName(d, TERM, 'Erika Muster'))).toEqual([
      'zahlungsaufforderung-2027-02-Erika Muster.pdf',
      'mahnung-2027-02-Erika Muster.pdf',
      'letzte-mahnung-2027-02-Erika Muster.pdf',
      'rechnung-2027-02-Erika Muster.pdf',
    ]);
  });

  it("the name in the overlay's character set: umlauts, ß and every other character become _; letters, digits, . _ - and space stay", () => {
    expect(rentDocumentFileName('rentcall_reminder', TERM, ' Erika Müller-Lüdenscheidt ')).toBe('mahnung-2027-02-Erika M_ller-L_denscheidt.pdf');
    expect(rentDocumentFileName('invoice', TERM, 'Groß/Öz "A&B" GmbH. Nr_1')).toBe('rechnung-2027-02-Gro___z _A_B_ GmbH. Nr_1.pdf');
    expect(rentDocumentFileName('invoice', TERM, '../x\\y\u0000')).toBe('rechnung-2027-02-.._x_y_.pdf');
  });

  it('no id in the name; without a name the part is left out', () => {
    const name = rentDocumentFileName('rentcall', TERM, '');
    expect(name).toBe('zahlungsaufforderung-2027-02.pdf');
    expect(name).not.toContain(TENANT);
    expect(rentDocumentFileName('rentcall', TERM, 'Erika Muster')).not.toMatch(/[0-9a-f]{24}|2027020100/);
  });
});

describe('fetchRentDocument', () => {
  it("GET /api/v2/documents/<type>/<id>/<term> from MRE with the session's token and the Realm; the name is never in the request", async () => {
    const { fetch, calls } = scriptedFetch(pdf());
    const blob = await fetchRentDocument(countingTokens(), 'realm-1', { document: 'rentcall_last_reminder', mreTenantId: TENANT, term: TERM }, fetch);
    expect(blob.type).toBe('application/pdf');
    expect(await blob.text()).toBe('%PDF-1.4 synthetic');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/api/v2/documents/rentcall_last_reminder/${TENANT}/${TERM}`);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.headers.get('organizationid')).toBe('realm-1');
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
    expect(calls[0]?.headers.get('accept')).toBe('application/pdf');
    // Not the DE backend: the PDF carries the Tenant's name and address (§37.12 rule 3).
    expect(calls[0]?.url).not.toMatch(/\/api\/v1\//);
  });

  it("MRE's 404 is DOCUMENT_NOT_RENDERED and is not retried", async () => {
    const { fetch, calls } = scriptedFetch(new Response('', { status: 404 }));
    await expect(fetchRentDocument(countingTokens(), 'realm-1', { document: 'invoice', mreTenantId: TENANT, term: TERM }, fetch)).rejects.toMatchObject({
      status: 404,
      code: DOCUMENT_NOT_RENDERED,
    });
    expect(calls).toHaveLength(1);
  });

  it('an answer that is not a PDF is refused, never shown; another status is an unexpected answer', async () => {
    const { fetch } = scriptedFetch(json(200, { not: 'a pdf' }), new Response('', { status: 500 }));
    const request = { document: 'invoice', mreTenantId: TENANT, term: TERM } as const;
    await expect(fetchRentDocument(countingTokens(), 'realm-1', request, fetch)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(fetchRentDocument(countingTokens(), 'realm-1', request, fetch)).rejects.toMatchObject({ status: 500, code: CLIENT_CODES.unexpected });
  });

  it('a type, id or term the overlay would refuse is not requested at all', async () => {
    const { fetch, calls } = scriptedFetch();
    for (const request of [
      { document: 'contract' as never, mreTenantId: TENANT, term: TERM },
      { document: 'invoice' as const, mreTenantId: '../tenants', term: TERM },
      { document: 'invoice' as const, mreTenantId: TENANT, term: '2027-02' },
    ]) {
      await expect(fetchRentDocument(countingTokens(), 'realm-1', request, fetch)).rejects.toMatchObject({ code: DOCUMENT_NOT_RENDERED });
    }
    expect(calls).toHaveLength(0);
  });
});
