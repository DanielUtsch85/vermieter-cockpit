/**
 * The filters and the page of the deposit list, in the URL and in the request (ui-guide.md §3.2; api-design.md §47
 * amendment of 2026-12-23, VC-X-125 rule 2: Zustand, Status, Mieter, Kautionskonto, 50 per page). The URL uses the API's
 * names (`state`, `status`, `mreTenantId`, `holdingFinancialAccountId`); any other parameter of the URL is ignored.
 * Without a `status` in the URL the request asks for `ACTIVE,CLOSED`: a `VOID` deposit is listed only on request.
 */
export const DEPOSIT_FILTER_NAMES = ['state', 'status', 'mreTenantId', 'holdingFinancialAccountId'] as const;
export type DepositFilterName = (typeof DEPOSIT_FILTER_NAMES)[number];

export const DEPOSIT_LIST_FIELD_NAMES: readonly string[] = [...DEPOSIT_FILTER_NAMES, 'page', 'pageSize'];

export const DEFAULT_DEPOSIT_PAGE_SIZE = '50';
/** „laufend und abgeschlossen“, the list's default (rule 2). */
export const DEFAULT_DEPOSIT_STATUS = 'ACTIVE,CLOSED';

export interface DepositListParams {
  readonly filters: Readonly<Partial<Record<DepositFilterName, string>>>;
  readonly page: string;
  readonly pageSize: string;
}

type Entries = Iterable<readonly [string, unknown]>;

function fromEntries(entries: Entries, keepPage: boolean): DepositListParams {
  const first = new Map<string, string>();
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || first.has(name)) continue;
    const text = value.trim();
    if (text !== '') first.set(name, text);
  }
  const filters: Partial<Record<DepositFilterName, string>> = {};
  for (const name of DEPOSIT_FILTER_NAMES) {
    const value = first.get(name);
    if (value !== undefined) filters[name] = value;
  }
  return { filters, page: keepPage ? (first.get('page') ?? '1') : '1', pageSize: first.get('pageSize') ?? DEFAULT_DEPOSIT_PAGE_SIZE };
}

/** The list's parameters from the URL's search part (`?state=EXPECTED&page=2`). */
export const readDepositListParams = (search: string): DepositListParams => fromEntries(new URLSearchParams(search), true);

/** The parameters of a submitted filter form: a new filter starts on page 1 and keeps the page size. */
export const depositParamsFromForm = (entries: Entries, pageSize: string): DepositListParams => ({ ...fromEntries(entries, false), pageSize });

/** The query of `GET /security-deposits`: the filters in a fixed order (status defaulted), then page and page size. */
export function toDepositApiQuery(params: DepositListParams): Readonly<Record<string, string>> {
  const query: Record<string, string> = {};
  for (const name of DEPOSIT_FILTER_NAMES) {
    const value = name === 'status' ? (params.filters.status ?? DEFAULT_DEPOSIT_STATUS) : params.filters[name];
    if (value !== undefined) query[name] = value;
  }
  query['page'] = params.page;
  query['pageSize'] = params.pageSize;
  return query;
}

/** The URL's search part; the defaults (no status, page 1, page size 50) are left out. */
export function toDepositSearch(params: DepositListParams): string {
  const query = new URLSearchParams();
  for (const name of DEPOSIT_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query.append(name, value);
  }
  if (params.page !== '1') query.append('page', params.page);
  if (params.pageSize !== DEFAULT_DEPOSIT_PAGE_SIZE) query.append('pageSize', params.pageSize);
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export const withDepositPage = (params: DepositListParams, page: number): DepositListParams => ({ ...params, page: String(page) });

export const hasDepositFilters = (params: DepositListParams): boolean => DEPOSIT_FILTER_NAMES.some((name) => params.filters[name] !== undefined);
