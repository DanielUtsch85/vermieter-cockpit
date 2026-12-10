import { ApiError, CLIENT_CODES } from './errors';
import { authorizedFetch, readAnswer, type FetchLike, type TokenSource } from './transport';

/**
 * The typed client of the DE API (ui-guide.md §7.1: one place for base URL, Realm, token, errors, versions and
 * aborting). Same origin behind the reverse proxy, so the base is the path `/api/v1` (mre-integration.md §47.2, no CORS).
 */

export type QueryValue = string | number | boolean | readonly string[] | undefined;

export interface RequestOptions {
  /**
   * Query parameters. Only the parameters a route supports may be sent: the backend refuses every unknown one (§58W,
   * ui-guide.md §6.3). `undefined` leaves a parameter out; a list is sent as the backend's comma list (`status=A,B`).
   */
  readonly query?: Readonly<Record<string, QueryValue>>;
  /** A JSON body. Never a whole response object: separate request types per command (ui-guide.md §5.3). */
  readonly body?: unknown;
  /**
   * A `multipart/form-data` body (the bank import, api-design.md §32.1a). Never together with `body`. No `Content-Type`
   * is set here: the browser sets it with the boundary it chose (ui-guide.md §6.5).
   */
  readonly form?: FormData;
  /** The strong `ETag` read before, as received (`"3"`), for `If-Match` (ui-guide.md §7.3). */
  readonly ifMatch?: string;
  /** One key per business intent of the user, the same key for a retry after a timeout (ui-guide.md §7.3). */
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export interface ApiResult<T> {
  readonly status: number;
  readonly data: T;
  /** The `ETag` of the answer, when it has one: the version to send with the next change. */
  readonly etag: string | undefined;
}

/** A file the API answered (a CSV export, api-design.md §58S): its bytes and the name the server gave it, if any. */
export interface DownloadResult {
  readonly blob: Blob;
  /** From `Content-Disposition` (`filename*` before `filename`), path parts removed; undefined when it names none. */
  readonly filename: string | undefined;
  readonly headers: Headers;
}

export interface DeClient {
  /** The Realm every call of this client is made for (`organizationid`). */
  readonly realmId: string;
  get<T>(path: string, options?: RequestOptions): Promise<ApiResult<T>>;
  post<T>(path: string, options?: RequestOptions): Promise<ApiResult<T>>;
  put<T>(path: string, options?: RequestOptions): Promise<ApiResult<T>>;
  /**
   * A `GET` whose answer is a file of the media type `mediaType` (e.g. `text/csv`), with the same token, Realm header and
   * `401` renewal as every call: a plain link would send neither header. A refusal is the JSON envelope as everywhere
   * (`ApiError`); a `2xx` of another type, or a transfer broken off, is an `ApiError` too, never a partial file.
   */
  download(path: string, mediaType: string, options?: Pick<RequestOptions, 'query' | 'signal'>): Promise<DownloadResult>;
}

/** A strong entity tag, as the backend sends and reads it (`"3"`; api-design.md §16.1). */
const STRONG_ETAG = /^"[\x21\x23-\x7e]*"$/;
/** The backend's `Idempotency-Key` format (validation.ts: visible ASCII, 1–255 characters). */
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,255}$/;

/** The `If-Match` value for a version number of a DTO (`version: 3` → `"3"`). */
export function ifMatchForVersion(version: number): string {
  if (!Number.isSafeInteger(version) || version < 0) throw new TypeError(`Not a version: ${version}`);
  return `"${version}"`;
}

/** A new key for one business intent. Create it when the user decides, not per click or per network retry. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/** A path with each value encoded as one segment: `apiPath\`/transactions/${id}\``. */
export function apiPath(strings: TemplateStringsArray, ...values: readonly string[]): string {
  return strings.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(values[i] ?? '') : ''), '');
}

/** The file name of a `Content-Disposition` header: `filename*=UTF-8''…` first, then `filename="…"`; never a path. */
export function contentDispositionFilename(header: string | null): string | undefined {
  if (header === null) return undefined;
  const extended = /filename\*\s*=\s*UTF-8''([^;\s]+)/i.exec(header);
  let name: string | undefined;
  if (extended?.[1] !== undefined) {
    try {
      name = decodeURIComponent(extended[1]);
    } catch {
      name = undefined;
    }
  }
  if (name === undefined) {
    const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/i.exec(header);
    name = plain?.[1]?.replace(/\\(.)/g, '$1') ?? plain?.[2];
  }
  const base = name?.split(/[/\\]/).pop()?.trim();
  // eslint-disable-next-line no-control-regex
  return base === undefined || base === '' || base === '.' || base === '..' || /[\x00-\x1f\x7f]/.test(base) ? undefined : base;
}

export function queryString(query: Readonly<Record<string, QueryValue>> | undefined): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError(`Query parameter ${name} is not a finite number.`);
    params.append(name, typeof value === 'object' ? value.join(',') : String(value));
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function createDeClient(options: {
  readonly tokens: TokenSource;
  /** The chosen MRE Realm, sent as `organizationid` on every call (mre-integration.md §47.1, §47.2 point 3). */
  readonly realmId: string;
  readonly baseUrl?: string;
  readonly fetch?: FetchLike;
}): DeClient {
  const baseUrl = options.baseUrl ?? '/api/v1';
  const fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));

  const send = (method: string, path: string, opts: RequestOptions, accept: string): Promise<Response> => {
    if (!path.startsWith('/')) throw new TypeError(`An API path starts with "/": ${path}`);
    const headers = new Headers({ accept, organizationid: options.realmId });
    if (opts.ifMatch !== undefined) {
      if (!STRONG_ETAG.test(opts.ifMatch)) throw new TypeError(`If-Match needs a strong entity tag: ${opts.ifMatch}`);
      headers.set('if-match', opts.ifMatch);
    }
    if (opts.idempotencyKey !== undefined) {
      if (!IDEMPOTENCY_KEY.test(opts.idempotencyKey)) throw new TypeError('Idempotency-Key must be 1–255 visible ASCII characters.');
      headers.set('idempotency-key', opts.idempotencyKey);
    }
    const init: RequestInit = { method, headers };
    if (opts.body !== undefined && opts.form !== undefined) throw new TypeError('A request has a JSON body or a form, not both.');
    if (opts.form !== undefined) init.body = opts.form;
    if (opts.body !== undefined) {
      headers.set('content-type', 'application/json');
      init.body = JSON.stringify(opts.body);
    }
    if (opts.signal !== undefined) init.signal = opts.signal;
    return authorizedFetch(options.tokens, fetchFn, `${baseUrl}${path}${queryString(opts.query)}`, init);
  };

  const request = async <T>(method: string, path: string, opts: RequestOptions = {}): Promise<ApiResult<T>> => {
    const response = await send(method, path, opts, 'application/json');
    const data = (await readAnswer(response)) as T;
    return { status: response.status, data, etag: response.headers.get('etag') ?? undefined };
  };

  const download = async (path: string, mediaType: string, opts: Pick<RequestOptions, 'query' | 'signal'> = {}): Promise<DownloadResult> => {
    // Errors come as JSON (api-design.md §12), also on a file route: both types are acceptable answers.
    const response = await send('GET', path, opts, `${mediaType}, application/json`);
    if (!response.ok) {
      await readAnswer(response);
      throw new ApiError(response.status, CLIENT_CODES.unexpected, `HTTP ${response.status} without an error.`);
    }
    const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
    if (type !== mediaType) throw new ApiError(response.status, CLIENT_CODES.unexpected, `HTTP ${response.status} is not ${mediaType}.`);
    let blob: Blob;
    try {
      blob = await response.blob();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      // §58S: an error after the first byte breaks the transfer off; the file is incomplete and is never offered.
      throw new ApiError(0, CLIENT_CODES.network, 'The file was broken off before its end.');
    }
    return { blob, filename: contentDispositionFilename(response.headers.get('content-disposition')), headers: response.headers };
  };

  return {
    realmId: options.realmId,
    get: (path, opts) => request('GET', path, opts),
    post: (path, opts) => request('POST', path, opts),
    put: (path, opts) => request('PUT', path, opts),
    download,
  };
}
