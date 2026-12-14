import { ApiError, CLIENT_CODES } from './errors';
import { authorizedFetch, type FetchLike, type TokenSource } from './transport';

/**
 * The four PDFs of a Tenant's rent term (api-design.md §37.12 rule 3, VC-X-100, code PR (3)): rent call, reminder,
 * last reminder and invoice, rendered by MRE's `pdfgenerator` at `GET /api/v2/documents/<type>/<tenantId>/<term>`
 * (pinned by `mre-documents.contract.test.ts`). The browser fetches them directly from MRE with the session's token
 * and `organizationid`, as it reads `/api/v2/tenants`; a PDF carries the Tenant's name and address, so it never passes
 * through the DE backend. Nothing is stored: the file lives in a `blob:` URL that is revoked after use.
 */
export type RentDocument = 'rentcall' | 'rentcall_reminder' | 'rentcall_last_reminder' | 'invoice';

/** In the order MRE's landlord app offers them. */
export const RENT_DOCUMENTS: readonly RentDocument[] = ['rentcall', 'rentcall_reminder', 'rentcall_last_reminder', 'invoice'];

/** The German names of the four templates, as the cockpit shows them (rule 2). */
export const RENT_DOCUMENT_LABELS: Readonly<Record<RentDocument, string>> = {
  rentcall: 'Zahlungsaufforderung',
  rentcall_reminder: 'Mahnung',
  rentcall_last_reminder: 'Letzte Mahnung',
  invoice: 'Rechnung',
};

/** The first part of the download's file name (rule 3, Entscheidung des Projektinhabers, 2026-12-14, question 5). */
const FILE_TYPES: Readonly<Record<RentDocument, string>> = {
  rentcall: 'zahlungsaufforderung',
  rentcall_reminder: 'mahnung',
  rentcall_last_reminder: 'letzte-mahnung',
  invoice: 'rechnung',
};

const MRE_OBJECT_ID = /^[0-9a-f]{24}$/;
const TERM = /^(\d{4})(\d{2})\d{4}$/;

/** The code of an `ApiError` for MRE's `404`: MRE cannot render this document now (rule 3). */
export const DOCUMENT_NOT_RENDERED = 'CLIENT_DOCUMENT_NOT_RENDERED';

/**
 * The download's file name: `<typ>-<YYYY-MM>-<name>.pdf` (Entscheidung des Projektinhabers, 2026-12-14, question 5),
 * the name reduced to the character set of the `pdfgenerator` overlay of #458: letters A–Z and a–z, digits, `.`, `_`,
 * `-` and space; every other character, umlauts included, becomes `_`. No id. Without a name the part is left out
 * (`<typ>-<YYYY-MM>.pdf`). The name is the one the browser read from MRE; it is never put into a URL or stored.
 */
export function rentDocumentFileName(document: RentDocument, term: string, tenantName: string): string {
  const match = TERM.exec(term);
  const month = match === null ? 'termin' : `${match[1]}-${match[2]}`;
  const name = tenantName.trim().replace(/[^A-Za-z0-9._ -]/g, '_');
  return `${FILE_TYPES[document]}-${month}${name === '' ? '' : `-${name}`}.pdf`;
}

/**
 * One PDF of a Tenant's term, fetched from MRE with the session's token and Realm (rule 3). MRE's `404` (an unknown
 * Tenant, term or type, or a Tenant of another Realm) is `DOCUMENT_NOT_RENDERED`; nothing is retried. An answer that
 * is not a PDF is an error, never shown.
 */
export async function fetchRentDocument(
  tokens: TokenSource,
  realmId: string,
  request: { readonly document: RentDocument; readonly mreTenantId: string; readonly term: string },
  fetchFn: FetchLike = defaultFetch,
  signal?: AbortSignal,
): Promise<Blob> {
  const { document, mreTenantId, term } = request;
  // The overlay refuses anything else with 404 as well; the cockpit does not build such a path at all.
  if (!RENT_DOCUMENTS.includes(document) || !MRE_OBJECT_ID.test(mreTenantId) || !TERM.test(term)) {
    throw new ApiError(0, DOCUMENT_NOT_RENDERED, 'Not a document of a rent term.');
  }
  const init: RequestInit = { method: 'GET', headers: { accept: 'application/pdf', organizationid: realmId } };
  if (signal !== undefined) init.signal = signal;
  const response = await authorizedFetch(tokens, fetchFn, `/api/v2/documents/${document}/${mreTenantId}/${term}`, init);
  if (response.status === 404) throw new ApiError(404, DOCUMENT_NOT_RENDERED, 'MRE did not render the document.');
  if (!response.ok) throw new ApiError(response.status, CLIENT_CODES.unexpected, `MRE answered HTTP ${response.status} for the document.`);
  const type = response.headers.get('content-type') ?? '';
  if (!/^application\/pdf\b/i.test(type)) throw new ApiError(response.status, CLIENT_CODES.unexpected, 'The answer is not a PDF.');
  return new Blob([await response.arrayBuffer()], { type: 'application/pdf' });
}

const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);
