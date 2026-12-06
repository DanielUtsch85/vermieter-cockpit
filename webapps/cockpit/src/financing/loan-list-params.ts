/**
 * The filters and the page of the Loan list, in the URL and in the request (ui-guide.md §3.2: list filters and page
 * numbers in the URL; api-design.md §41.1: `GET /loans` takes `status`, `partyId`, `acquisitionId`, `page`, `pageSize`
 * and refuses every other parameter). The URL uses the API's names; only these are read from the URL and sent, any
 * other parameter of the URL is ignored. Values are ids and codes, never free text (§3.2); the backend judges them.
 */
export const LOAN_FILTER_NAMES = ['status', 'partyId', 'acquisitionId'] as const;
export type LoanFilterName = (typeof LOAN_FILTER_NAMES)[number];

/** The parameters a field error of the list can name. */
export const LOAN_LIST_FIELD_NAMES: readonly string[] = [...LOAN_FILTER_NAMES, 'page', 'pageSize'];

export const DEFAULT_LOAN_PAGE_SIZE = '50';

export interface LoanListParams {
  readonly filters: Readonly<Partial<Record<LoanFilterName, string>>>;
  readonly page: string;
  readonly pageSize: string;
}

type Entries = Iterable<readonly [string, unknown]>;

function fromEntries(entries: Entries, keepPage: boolean): LoanListParams {
  const first = new Map<string, string>();
  for (const [name, value] of entries) {
    if (typeof value !== 'string' || first.has(name)) continue;
    const text = value.trim();
    if (text !== '') first.set(name, text);
  }
  const filters: Partial<Record<LoanFilterName, string>> = {};
  for (const name of LOAN_FILTER_NAMES) {
    const value = first.get(name);
    if (value !== undefined) filters[name] = value;
  }
  return { filters, page: keepPage ? (first.get('page') ?? '1') : '1', pageSize: first.get('pageSize') ?? DEFAULT_LOAN_PAGE_SIZE };
}

/** The list's parameters from the URL's search part (`?status=ACTIVE&page=2`). */
export function readLoanListParams(search: string): LoanListParams {
  return fromEntries(new URLSearchParams(search), true);
}

/** The parameters of a submitted filter form: a new filter starts on page 1 and keeps the page size. */
export function loanParamsFromForm(entries: Entries, pageSize: string): LoanListParams {
  return { ...fromEntries(entries, false), pageSize };
}

/** The query of `GET /loans`: the filters in a fixed order, then page and page size (also the query key). */
export function toLoanApiQuery(params: LoanListParams): Readonly<Record<string, string>> {
  const query: Record<string, string> = {};
  for (const name of LOAN_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query[name] = value;
  }
  query['page'] = params.page;
  query['pageSize'] = params.pageSize;
  return query;
}

/** The URL's search part; the defaults (page 1, page size 50) are left out. */
export function toLoanSearch(params: LoanListParams): string {
  const query = new URLSearchParams();
  for (const name of LOAN_FILTER_NAMES) {
    const value = params.filters[name];
    if (value !== undefined) query.append(name, value);
  }
  if (params.page !== '1') query.append('page', params.page);
  if (params.pageSize !== DEFAULT_LOAN_PAGE_SIZE) query.append('pageSize', params.pageSize);
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export const withLoanPage = (params: LoanListParams, page: number): LoanListParams => ({ ...params, page: String(page) });

export const hasLoanFilters = (params: LoanListParams): boolean => LOAN_FILTER_NAMES.some((name) => params.filters[name] !== undefined);
