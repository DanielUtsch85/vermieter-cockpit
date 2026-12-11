import { ApiError, CLIENT_CODES } from './errors';
import { authorizedFetch, readAnswer, type FetchLike, type TokenSource } from './transport';

/**
 * The Tenants' names for the month overview (api-design.md §37.9 rule 2, VC-X-94; Entscheidung des Projektinhabers,
 * 2026-12-11, point 2: „Mieternamen im Browser: ja … Das DE-Backend liest, speichert, loggt und beantwortet weiterhin
 * keinen Namen“). The cockpit reads MRE's own list `GET /api/v2/tenants` with the session's token and `organizationid`,
 * as it reads `GET /api/v2/properties` (setup.ts), and keeps only the id, the name and the first property's name, in
 * the page's memory (the query cache). Nothing of it is sent to the DE backend, stored in the browser, logged or put
 * into a URL. The paths are the pinned image's (MRE `479d0ad`, `toOccupantData`; pinned by `mre.contract.test.ts`):
 * `[].name` and `[].properties[].property.name`.
 */
export interface MreTenantName {
  readonly id: string;
  /** Trimmed; `''` when MRE has none. */
  readonly name: string;
  /** The first property's name, `null` when there is none or it has no name. */
  readonly firstProperty: string | null;
  /** The number of further properties („+n“, §37.9 edge case 7). */
  readonly moreProperties: number;
}

const MRE_OBJECT_ID = /^[0-9a-f]{24}$/;
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function listMreTenantNames(
  tokens: TokenSource,
  realmId: string,
  fetchFn: FetchLike = defaultFetch,
  signal?: AbortSignal,
): Promise<readonly MreTenantName[]> {
  const init: RequestInit = { method: 'GET', headers: { accept: 'application/json', organizationid: realmId } };
  if (signal !== undefined) init.signal = signal;
  const response = await authorizedFetch(tokens, fetchFn, '/api/v2/tenants', init);
  const body = await readAnswer(response);
  if (!Array.isArray(body)) throw new ApiError(response.status, CLIENT_CODES.unexpected, 'The tenant list is not a list.');
  return body.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { _id: id, name, properties } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !MRE_OBJECT_ID.test(id)) return [];
    const list = Array.isArray(properties) ? properties : [];
    const first = list[0] as { property?: { name?: unknown } } | undefined;
    const firstName = text(first?.property?.name);
    return [{ id, name: text(name), firstProperty: firstName === '' ? null : firstName, moreProperties: Math.max(0, list.length - 1) }];
  });
}

const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);
