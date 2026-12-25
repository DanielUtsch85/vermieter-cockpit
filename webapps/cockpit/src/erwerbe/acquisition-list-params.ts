/**
 * The filters and the page of the list of Acquisitions, in the URL and in the request (ui-guide.md §3.2;
 * acquisition.md amendment of 2026-12-25, VC-X-128 rule 2 and decided question 7). The URL uses the API's names
 * (`status`, `propertyReferenceId`, `partyId`); any other parameter of the URL is ignored. Without a `status` the list
 * is „Alle“ and the request sends none; with one it sends exactly that value, never two (`GET /acquisitions` takes one,
 * and two reads merged would break the paging; mutation 2).
 */
export const ACQUISITION_FILTER_NAMES = ['status', 'propertyReferenceId', 'partyId'] as const;
export type AcquisitionFilterName = (typeof ACQUISITION_FILTER_NAMES)[number];

export const ACQUISITION_LIST_FIELD_NAMES: readonly string[] = [...ACQUISITION_FILTER_NAMES, 'page', 'pageSize'];

export const DEFAULT_ACQUISITION_PAGE_SIZE = '50';

export interface AcquisitionListParams {
  readonly filters: Readonly<Partial<Record<AcquisitionFilterName, string>>>;
  readonly page: string;
  readonly pageSize: string;
}

type Entries = Iterable<readonly [string, unknown]>;

function fromEntries(entries: Entries, keepPage: boolean): AcquisitionListParams {
  const first = new Map<string, string>();
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || first.has(name)) continue;
    const text = value.trim();
    if (text !== '') first.set(name, text);
  }
  const filters: Partial<Record<AcquisitionFilterName, string>> = {};
  for (const name of ACQUISITION_FILTER_NAMES) {
    const value = first.get(name);
    if (value !== undefined) filters[name] = value;
  }
  return { filters, page: keepPage ? (first.get('page') ?? '1') : '1', pageSize: first.get('pageSize') ?? DEFAULT_ACQUISITION_PAGE_SIZE };
}

/** The list's parameters from the URL's search part (`?status=DRAFT&page=2`). */
export const readAcquisitionListParams = (search: string): AcquisitionListParams => fromEntries(new URLSearchParams(search), true);

/** The parameters of a submitted filter form: a new filter starts on page 1 and keeps the page size. */
export const acquisitionParamsFromForm = (entries: Entries, pageSize: string): AcquisitionListParams => ({ ...fromEntries(entries, false), pageSize });

/** The query of `GET /acquisitions`: the filters given, in a fixed order, then page and page size. „Alle“ sends no `status`. */
export function toAcquisitionApiQuery(params: AcquisitionListParams): Readonly<Record<string, string>> {
  const query: Record<string, string> = {};
  for (const name of ACQUISITION_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query[name] = value;
  }
  query['page'] = params.page;
  query['pageSize'] = params.pageSize;
  return query;
}

/** The URL's search part; the defaults (no filter, page 1, page size 50) are left out. */
export function toAcquisitionSearch(params: AcquisitionListParams): string {
  const query = new URLSearchParams();
  for (const name of ACQUISITION_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query.append(name, value);
  }
  if (params.page !== '1') query.append('page', params.page);
  if (params.pageSize !== DEFAULT_ACQUISITION_PAGE_SIZE) query.append('pageSize', params.pageSize);
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export const withAcquisitionPage = (params: AcquisitionListParams, page: number): AcquisitionListParams => ({ ...params, page: String(page) });

export const hasAcquisitionFilters = (params: AcquisitionListParams): boolean => ACQUISITION_FILTER_NAMES.some((name) => params.filters[name] !== undefined);
