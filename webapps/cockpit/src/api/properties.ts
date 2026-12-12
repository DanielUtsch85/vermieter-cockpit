import type { MoneyValue } from '../format/money';
import { ApiError, CLIENT_CODES } from './errors';
import { mreAmount, mreDate } from './tenants';
import { authorizedFetch, readAnswer, type FetchLike, type TokenSource } from './transport';

/**
 * The properties of a Realm for „Objekte“ (api-design.md §37.10 rules 5 and 6, VC-X-97; Entscheidung des
 * Projektinhabers, 2026-12-12, decisions 8 and 9). The cockpit reads MRE's own list `GET /api/v2/properties` with the
 * session's token and `organizationid`, as Einrichtung → Objekte does (setup.ts `listMreProperties`), and keeps what the
 * list and the detail show in the page's memory (the query cache) only. Nothing of it is sent to the DE backend, stored
 * in the browser, logged, put into a URL or shown in `TechnicalDetails`. The detail is taken from this list, never from
 * `GET /properties/:id` (decision 9).
 *
 * Not read at all: `phone` and `digicode` (decision 8: the door code is an access secret), `available`, `beginDate`,
 * `endDate`, `lastBusyDay`, `location` and the rest of MRE's answer. The paths are the pinned image's (MRE `479d0ad`,
 * `frontdata.js` `toProperty`): dates as `DD/MM/YYYY`, amounts as JSON numbers, `address` an object of lines.
 */
export interface MreRealmProperty {
  readonly id: string;
  /** Trimmed; `''` when MRE has none. */
  readonly name: string;
  /** MRE's `type` as written (`apartment`, `office`, … or a value this cockpit does not know); `''` when none. */
  readonly type: string;
  readonly description: string;
  /** The surface in m² as MRE writes it; `null` when it is not a finite number above zero. */
  readonly surface: number | null;
  /** „Miete laut MRE“ (`price`); `null` when unreadable. */
  readonly price: MoneyValue | null;
  /** The postal address lines, empty ones left out. */
  readonly address: readonly string[];
  /** MRE's `status`: `occupied` or `vacant`; anything else `null`. */
  readonly status: 'occupied' | 'vacant' | null;
  /** The current Tenant's name (`occupantLabel`), trimmed; `''` when none. */
  readonly occupantLabel: string;
  readonly occupancyHistory: readonly MreOccupancy[];
}

export interface MreOccupancy {
  /** The Tenant's MRE id, `null` when MRE has none in the form of an id (then no link). */
  readonly mreTenantId: string | null;
  readonly name: string;
  /** `YYYY-MM-DD`; `null` when MRE's text is not a real `DD/MM/YYYY` date (§37.10 edge case 5). */
  readonly beginDate: string | null;
  readonly endDate: string | null;
}

const MRE_OBJECT_ID = /^[0-9a-f]{24}$/;
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});

function occupancyOf(value: unknown): MreOccupancy {
  const o = record(value);
  const id = o['id'];
  return {
    mreTenantId: typeof id === 'string' && MRE_OBJECT_ID.test(id) ? id : null,
    name: text(o['name']),
    beginDate: mreDate(o['beginDate']),
    endDate: mreDate(o['endDate']),
  };
}

/** One entry of MRE's list; undefined when it has no valid id (it cannot be linked or shown). */
export function realmPropertyOf(entry: unknown): MreRealmProperty | undefined {
  const p = record(entry);
  const id = p['_id'];
  if (typeof id !== 'string' || !MRE_OBJECT_ID.test(id)) return undefined;
  const a = record(p['address']);
  const surface = p['surface'];
  const status = p['status'];
  const history = p['occupancyHistory'];
  return {
    id,
    name: text(p['name']),
    type: text(p['type']),
    description: text(p['description']),
    surface: typeof surface === 'number' && Number.isFinite(surface) && surface > 0 ? surface : null,
    price: mreAmount(p['price']),
    address: [a['street1'], a['street2'], [text(a['zipCode']), text(a['city'])].filter((part) => part !== '').join(' '), a['state'], a['country']]
      .map(text)
      .filter((line) => line !== ''),
    status: status === 'occupied' || status === 'vacant' ? status : null,
    occupantLabel: text(p['occupantLabel']),
    occupancyHistory: Array.isArray(history) ? history.map(occupancyOf) : [],
  };
}

export async function listMreRealmProperties(
  tokens: TokenSource,
  realmId: string,
  fetchFn: FetchLike = defaultFetch,
  signal?: AbortSignal,
): Promise<readonly MreRealmProperty[]> {
  const init: RequestInit = { method: 'GET', headers: { accept: 'application/json', organizationid: realmId } };
  if (signal !== undefined) init.signal = signal;
  const response = await authorizedFetch(tokens, fetchFn, '/api/v2/properties', init);
  const body = await readAnswer(response);
  // No partial list (§37.10 edge case 8): an answer that is not a list is an error, never an empty list.
  if (!Array.isArray(body)) throw new ApiError(response.status, CLIENT_CODES.unexpected, 'The property list is not a list.');
  return body.map(realmPropertyOf).filter((p): p is MreRealmProperty => p !== undefined);
}

const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);
