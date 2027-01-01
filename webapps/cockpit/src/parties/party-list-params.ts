/**
 * The filters and the page of the page „Personen“ (api-design §19.2 rule 3, VC-X-167; Entscheidung des Projektinhabers,
 * 2027-01-01): Name, Art and Status in the URL, 50 per page. The URL uses the API's names (`name`, `partyType`, `status`);
 * any other parameter of the URL is ignored. Without a `status` in the URL the request asks for `ACTIVE` (the default
 * „aktiv“); `status=ALLE` asks without a status, so both are listed. A `name` of more than 100 characters is sent as it
 * is and refused by the server (§19.1), never cut silently.
 */
export const PARTY_FILTER_NAMES = ['name', 'partyType', 'status'] as const;
export type PartyFilterName = (typeof PARTY_FILTER_NAMES)[number];

export const PARTY_LIST_FIELD_NAMES: readonly string[] = [...PARTY_FILTER_NAMES, 'page', 'pageSize'];

export const DEFAULT_PARTY_PAGE_SIZE = '50';
/** The list's default status (rule 3: „status (default active)“). */
export const DEFAULT_PARTY_STATUS = 'ACTIVE';
/** The URL's value for „every status“: the request then carries no `status`. */
export const ALL_PARTY_STATUSES = 'ALLE';

export interface PartyListParams {
  readonly filters: Readonly<Partial<Record<PartyFilterName, string>>>;
  readonly page: string;
  readonly pageSize: string;
}

type Entries = Iterable<readonly [string, unknown]>;

function fromEntries(entries: Entries, keepPage: boolean): PartyListParams {
  const first = new Map<string, string>();
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || first.has(name)) continue;
    const text = value.trim();
    if (text !== '') first.set(name, text);
  }
  const filters: Partial<Record<PartyFilterName, string>> = {};
  for (const name of PARTY_FILTER_NAMES) {
    const value = first.get(name);
    if (value !== undefined) filters[name] = value;
  }
  return { filters, page: keepPage ? (first.get('page') ?? '1') : '1', pageSize: first.get('pageSize') ?? DEFAULT_PARTY_PAGE_SIZE };
}

/** The list's parameters from the URL's search part (`?name=Nord&status=INACTIVE&page=2`). */
export const readPartyListParams = (search: string): PartyListParams => fromEntries(new URLSearchParams(search), true);

/** The parameters of a submitted filter form: a new filter starts on page 1 and keeps the page size. */
export const partyParamsFromForm = (entries: Entries, pageSize: string): PartyListParams => ({ ...fromEntries(entries, false), pageSize });

/** The query of `GET /parties`: the filters in a fixed order (status defaulted, `ALLE` left out), then page and page size. */
export function toPartyApiQuery(params: PartyListParams): Readonly<Record<string, string>> {
  const query: Record<string, string> = {};
  for (const name of PARTY_FILTER_NAMES) {
    const value = name === 'status' ? (params.filters.status ?? DEFAULT_PARTY_STATUS) : params.filters[name];
    if (value !== undefined && !(name === 'status' && value === ALL_PARTY_STATUSES)) query[name] = value;
  }
  query['page'] = params.page;
  query['pageSize'] = params.pageSize;
  return query;
}

/** The URL's search part; the defaults (no status, page 1, page size 50) are left out. */
export function toPartySearch(params: PartyListParams): string {
  const query = new URLSearchParams();
  for (const name of PARTY_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query.append(name, value);
  }
  if (params.page !== '1') query.append('page', params.page);
  if (params.pageSize !== DEFAULT_PARTY_PAGE_SIZE) query.append('pageSize', params.pageSize);
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export const withPartyPage = (params: PartyListParams, page: number): PartyListParams => ({ ...params, page: String(page) });

export const hasPartyFilters = (params: PartyListParams): boolean => PARTY_FILTER_NAMES.some((name) => params.filters[name] !== undefined);
