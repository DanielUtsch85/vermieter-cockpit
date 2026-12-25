/**
 * The filters and the page of the WEG list, in the URL and in the request (ui-guide.md §3.2; weg.md amendment of
 * 2026-12-24, VC-X-127 rule 2: Status, Verwalter, Objekt, 50 per page). The URL uses the API's names (`status`,
 * `administratorPartyId`, `propertyReferenceId`); any other parameter of the URL is ignored. Without a `status` in the
 * URL the request asks for `ACTIVE`: a `VOID` WEG is listed only on request (mutation 2).
 */
export const WEG_FILTER_NAMES = ['status', 'administratorPartyId', 'propertyReferenceId'] as const;
export type WegFilterName = (typeof WEG_FILTER_NAMES)[number];

export const WEG_LIST_FIELD_NAMES: readonly string[] = [...WEG_FILTER_NAMES, 'page', 'pageSize'];

export const DEFAULT_WEG_PAGE_SIZE = '50';
/** „Aktiv“, the list's default (rule 2). */
export const DEFAULT_WEG_STATUS = 'ACTIVE';

export interface WegListParams {
  readonly filters: Readonly<Partial<Record<WegFilterName, string>>>;
  readonly page: string;
  readonly pageSize: string;
}

type Entries = Iterable<readonly [string, unknown]>;

function fromEntries(entries: Entries, keepPage: boolean): WegListParams {
  const first = new Map<string, string>();
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || first.has(name)) continue;
    const text = value.trim();
    if (text !== '') first.set(name, text);
  }
  const filters: Partial<Record<WegFilterName, string>> = {};
  for (const name of WEG_FILTER_NAMES) {
    const value = first.get(name);
    if (value !== undefined) filters[name] = value;
  }
  return { filters, page: keepPage ? (first.get('page') ?? '1') : '1', pageSize: first.get('pageSize') ?? DEFAULT_WEG_PAGE_SIZE };
}

/** The list's parameters from the URL's search part (`?status=VOID&page=2`). */
export const readWegListParams = (search: string): WegListParams => fromEntries(new URLSearchParams(search), true);

/** The parameters of a submitted filter form: a new filter starts on page 1 and keeps the page size. */
export const wegParamsFromForm = (entries: Entries, pageSize: string): WegListParams => ({ ...fromEntries(entries, false), pageSize });

/** The query of `GET /wegs`: the filters in a fixed order (status defaulted), then page and page size. */
export function toWegApiQuery(params: WegListParams): Readonly<Record<string, string>> {
  const query: Record<string, string> = {};
  for (const name of WEG_FILTER_NAMES) {
    const value = name === 'status' ? (params.filters.status ?? DEFAULT_WEG_STATUS) : params.filters[name];
    if (value !== undefined) query[name] = value;
  }
  query['page'] = params.page;
  query['pageSize'] = params.pageSize;
  return query;
}

/** The URL's search part; the defaults (no status, page 1, page size 50) are left out. */
export function toWegSearch(params: WegListParams): string {
  const query = new URLSearchParams();
  for (const name of WEG_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query.append(name, value);
  }
  if (params.page !== '1') query.append('page', params.page);
  if (params.pageSize !== DEFAULT_WEG_PAGE_SIZE) query.append('pageSize', params.pageSize);
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export const withWegPage = (params: WegListParams, page: number): WegListParams => ({ ...params, page: String(page) });

export const hasWegFilters = (params: WegListParams): boolean => WEG_FILTER_NAMES.some((name) => params.filters[name] !== undefined);
