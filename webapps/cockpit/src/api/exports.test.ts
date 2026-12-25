import { describe, expect, it } from 'vitest';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { contentDispositionFilename, createDeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { downloadKassenbuch, downloadPropertyExport, PROPERTY_EXPORT_FALLBACK_FILENAME } from './exports';
import { countingTokens, envelope, json, scriptedFetch, type Call } from './fetch.test-support';
import { USED_ROUTES } from '../gate/backend-pin';

/** The Kassenbuch export (api-design.md §58S; Issue #441) through the API client: headers, query, file, refusals. */

const CSV_HEAD = 'transactionId,bookingDate,valueDate\r\n';

/** A `200` of the CSV route as §58S sends it (`kassenbuch-<day>.csv`, the count of Transactions). */
function csv(body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8; header=present',
      'content-disposition': 'attachment; filename="kassenbuch-2026-12-10.csv"',
      'x-export-transaction-count': '2',
      ...headers,
    },
  });
}

const client = (fetch: ReturnType<typeof scriptedFetch>['fetch'], tokens = countingTokens()) => createDeClient({ tokens, realmId: REALM_A, fetch });

describe('downloadKassenbuch (§58S)', () => {
  it('sends token, organizationid and the filters with the dialect to the export route, nothing else; reads the file', async () => {
    const { fetch, calls } = scriptedFetch(csv(CSV_HEAD));
    const file = await downloadKassenbuch(client(fetch), { status: 'CONFIRMED', bookingDateFrom: '2026-01-01' }, 'rfc4180');
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.method).toBe('GET');
    expect(call?.url).toBe('/api/v1/exports/transactions.csv?status=CONFIRMED&bookingDateFrom=2026-01-01&dialect=rfc4180');
    expect(call?.headers.get('authorization')).toBe('Bearer token-1');
    expect(call?.headers.get('organizationid')).toBe(REALM_A);
    expect(call?.headers.get('accept')).toBe('text/csv, application/json');
    expect(file.filename).toBe('kassenbuch-2026-12-10.csv');
    expect(file.transactionCount).toBe(2);
    expect(await file.blob.text()).toBe(CSV_HEAD);
  });

  it('the Excel dialect is asked as excel-de, and its BOM arrives unchanged in the file', async () => {
    const bom = '\ufefftransactionId;bookingDate\r\n';
    const { fetch, calls } = scriptedFetch(csv(bom, { 'content-disposition': 'attachment; filename="kassenbuch-2026-12-10-excel-de.csv"' }));
    const file = await downloadKassenbuch(client(fetch), {}, 'excel-de');
    expect(calls[0]?.url).toBe('/api/v1/exports/transactions.csv?dialect=excel-de');
    expect(file.filename).toBe('kassenbuch-2026-12-10-excel-de.csv');
    expect([...new Uint8Array(await file.blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('without Content-Disposition or count: the fixed name of the dialect, no count', async () => {
    const plain = () => new Response(CSV_HEAD, { status: 200, headers: { 'content-type': 'text/csv' } });
    const { fetch } = scriptedFetch(plain(), plain());
    expect(await downloadKassenbuch(client(fetch), {}, 'rfc4180')).toMatchObject({ filename: 'kassenbuch.csv', transactionCount: undefined });
    expect((await downloadKassenbuch(client(fetch), {}, 'excel-de')).filename).toBe('kassenbuch-excel-de.csv');
  });

  it('a 401 renews the token once and asks again, with the same query', async () => {
    const tokens = countingTokens();
    const { fetch, calls } = scriptedFetch(envelope(401, 'UNAUTHORIZED'), csv(CSV_HEAD));
    await downloadKassenbuch(client(fetch, tokens), { reviewable: 'true' }, 'rfc4180');
    expect(tokens.renewals).toBe(1);
    expect(calls.map((call) => [call.url, call.headers.get('authorization')])).toEqual([
      ['/api/v1/exports/transactions.csv?reviewable=true&dialect=rfc4180', 'Bearer token-1'],
      ['/api/v1/exports/transactions.csv?reviewable=true&dialect=rfc4180', 'Bearer token-2'],
    ]);
  });

  it('a refusal is the ApiError of its JSON envelope (409 EXPORT_TOO_LARGE, 400 with fields)', async () => {
    const { fetch } = scriptedFetch(
      envelope(409, 'CONFLICT', { reason: 'EXPORT_TOO_LARGE', total: 100_001, limit: 100_000 }),
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'bookingDateTo', code: 'INVALID_RANGE' }] }),
    );
    const large = await downloadKassenbuch(client(fetch), {}, 'rfc4180').catch((error: unknown) => error);
    expect(large).toBeInstanceOf(ApiError);
    expect(large).toMatchObject({ status: 409, code: 'CONFLICT', details: { reason: 'EXPORT_TOO_LARGE', total: 100_001 } });
    const invalid = await downloadKassenbuch(client(fetch), {}, 'rfc4180').catch((error: unknown) => error);
    expect(invalid).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', fields: [{ field: 'bookingDateTo', code: 'INVALID_RANGE' }] });
  });

  it('a 2xx that is not CSV (a JSON body, an HTML page) is refused, never offered as the file', async () => {
    const html = new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    const { fetch } = scriptedFetch(json(200, { items: [] }), html);
    for (let i = 0; i < 2; i += 1) {
      const error = await downloadKassenbuch(client(fetch), {}, 'rfc4180').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ status: 200, code: CLIENT_CODES.unexpected });
    }
  });

  it('a transfer broken off after the first byte (§58S) is a network error, not a shorter file', async () => {
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(CSV_HEAD));
        controller.error(new Error('connection destroyed'));
      },
    });
    const { fetch } = scriptedFetch(new Response(broken, { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8' } }));
    const error = await downloadKassenbuch(client(fetch), {}, 'rfc4180').catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 0, code: CLIENT_CODES.network });
  });
});

describe('contentDispositionFilename', () => {
  it('reads the quoted name, the bare name and filename* (which wins); never a path or control character', () => {
    expect(contentDispositionFilename('attachment; filename="kassenbuch-2026-12-10.csv"')).toBe('kassenbuch-2026-12-10.csv');
    expect(contentDispositionFilename('attachment; filename=kassenbuch.csv')).toBe('kassenbuch.csv');
    expect(contentDispositionFilename(`attachment; filename="a.csv"; filename*=UTF-8''K%C3%A4ssenbuch.csv`)).toBe('Kässenbuch.csv');
    expect(contentDispositionFilename('attachment; filename="../../etc/passwd"')).toBe('passwd');
    expect(contentDispositionFilename('attachment; filename="C:\\\\temp\\\\x.csv"')).toBe('x.csv');
  });

  it('counter-check: no header, no name, an empty or dotted name, a control character, bad percent-encoding', () => {
    expect(contentDispositionFilename(null)).toBeUndefined();
    expect(contentDispositionFilename('attachment')).toBeUndefined();
    expect(contentDispositionFilename('attachment; filename=""')).toBeUndefined();
    expect(contentDispositionFilename('attachment; filename=".."')).toBeUndefined();
    expect(contentDispositionFilename('attachment; filename="a\u0007b.csv"')).toBeUndefined();
    expect(contentDispositionFilename(`attachment; filename*=UTF-8''%E0%A4%A`)).toBeUndefined();
  });
});

/** The inventory route a call reached: its path matched against the `:parameter` templates of `USED_ROUTES`. */
function routeOf(call: Pick<Call, 'url' | 'method'>): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

const PROPERTY_EXPORT_ROUTE = 'GET /api/v1/property-references/:propertyReferenceId/export.json';

/** A `200` of the property route as §58S sends it (`objekt-<id>-<day>.json`, `no-store`). */
function propertyFile(headers: Record<string, string> = { 'content-disposition': `attachment; filename="objekt-${PROPERTY}-2026-12-25.json"` }): Response {
  return new Response('{"exportFormat":"vermieter-cockpit.property-export","exportFormatVersion":1}', {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

describe('downloadPropertyExport (§58S; decision of 2026-12-25, point 3)', () => {
  it('sends token and organizationid to the property route, no query; reads the file under the server’s name', async () => {
    const { fetch, calls } = scriptedFetch(propertyFile());
    const file = await downloadPropertyExport(client(fetch), PROPERTY);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.url).toBe(`/api/v1/property-references/${PROPERTY}/export.json`);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls[0]?.headers.get('accept')).toBe('application/json, application/json');
    expect(file.filename).toBe(`objekt-${PROPERTY}-2026-12-25.json`);
    expect(await file.blob.text()).toContain('vermieter-cockpit.property-export');
  });

  it('without Content-Disposition: the fixed name, which carries no personal data', async () => {
    const { fetch } = scriptedFetch(propertyFile({}));
    expect((await downloadPropertyExport(client(fetch), PROPERTY)).filename).toBe(PROPERTY_EXPORT_FALLBACK_FILENAME);
    expect(PROPERTY_EXPORT_FALLBACK_FILENAME).toBe('objekt-export.json');
  });

  it('a refusal is the backend’s ApiError: 404 for an unknown reference, 409 EXPORT_TOO_LARGE above the limit', async () => {
    const { fetch } = scriptedFetch(envelope(404, 'NOT_FOUND'), envelope(409, 'CONFLICT', { reason: 'EXPORT_TOO_LARGE', total: 5001, limit: 5000 }));
    await expect(downloadPropertyExport(client(fetch), PROPERTY)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(downloadPropertyExport(client(fetch), PROPERTY)).rejects.toMatchObject({ status: 409, details: { reason: 'EXPORT_TOO_LARGE' } });
  });

  it('a 200 that is not JSON is never offered as the file', async () => {
    const { fetch } = scriptedFetch(new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    await expect(downloadPropertyExport(client(fetch), PROPERTY)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});

describe('integration gate: the downloads call only the export routes of the pinned inventory', () => {
  it('both dialects and the property export reach their routes, the two export routes of USED_ROUTES', async () => {
    const { fetch, calls } = scriptedFetch(csv(CSV_HEAD), csv(CSV_HEAD), propertyFile());
    await downloadKassenbuch(client(fetch), { current: 'true' }, 'rfc4180');
    await downloadKassenbuch(client(fetch), { current: 'true' }, 'excel-de');
    await downloadPropertyExport(client(fetch), PROPERTY);
    expect(calls.map(routeOf)).toEqual(['GET /api/v1/exports/transactions.csv', 'GET /api/v1/exports/transactions.csv', PROPERTY_EXPORT_ROUTE]);
    const exports = USED_ROUTES.filter(([, path]) => path.startsWith('/api/v1/exports') || path.endsWith('/export.json'));
    expect(exports).toEqual([
      ['GET', '/api/v1/exports/transactions.csv'],
      ['GET', '/api/v1/property-references/:propertyReferenceId/export.json'],
    ]);
  });

  it('counter-check: another method and another path are not used routes', () => {
    expect(routeOf({ url: `/api/v1/property-references/${PROPERTY}/export.json`, method: 'POST' })).toBeUndefined();
    expect(routeOf({ url: `/api/v1/property-references/${PROPERTY}/export.csv`, method: 'GET' })).toBeUndefined();
    expect(routeOf({ url: '/api/v1/exports/transactions.csv', method: 'POST' })).toBeUndefined();
  });
});
