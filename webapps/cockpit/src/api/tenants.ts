import type { MoneyValue } from '../format/money';
import { ApiError, CLIENT_CODES } from './errors';
import { authorizedFetch, readAnswer, type FetchLike, type TokenSource } from './transport';

/**
 * The Tenants of a Realm for „Mieter“ (api-design.md §37.10 rules 2 and 3, VC-X-97; Entscheidung des Projektinhabers,
 * 2026-12-12, decisions 3 to 5 and 9). The cockpit reads MRE's own list `GET /api/v2/tenants` with the session's token
 * and `organizationid`, as for the names of the month overview (tenant-names.ts), and keeps what the list and the
 * detail show, in the page's memory (the query cache) only. Nothing of it is sent to the DE backend, stored in the
 * browser, logged, put into a URL or shown in `TechnicalDetails`. The detail is taken from this list, never from
 * `GET /tenants/:id` (decision 9).
 *
 * Not read at all: `legalForm`, `siret`, `vatRatio` (decision 4), each property copy's `phone` and `digicode`, and the
 * rest of MRE's answer. The paths are the pinned image's (MRE `479d0ad`, `frontdata.js` `toOccupantData`): dates as
 * `DD/MM/YYYY`, amounts as JSON numbers, `properties[].property` a copy of the property as the lease saved it.
 */
export interface MreTenant {
  readonly id: string;
  /** Trimmed; `''` when MRE has none. */
  readonly name: string;
  readonly reference: string;
  /** The lease's name (`contract`). */
  readonly leaseName: string;
  /** `YYYY-MM-DD`; `null` when MRE's text is not a real `DD/MM/YYYY` date (§37.10 edge case 5). */
  readonly beginDate: string | null;
  readonly endDate: string | null;
  readonly terminationDate: string | null;
  /** MRE's `frequency` as written (`months`, `weeks`, …); `''` when none. */
  readonly frequency: string;
  /** MRE's `status`: `inprogress` „läuft“, `stopped` „beendet“; anything else `null`. */
  readonly status: 'inprogress' | 'stopped' | null;
  /** „Kaution laut MRE“; `null` when MRE has none (its default 0). */
  readonly guaranty: MoneyValue | null;
  /** Shown only when not zero (decision 4): `null` for 0 or none. */
  readonly discount: MoneyValue | null;
  /** „Miete laut MRE“ per term of the lease's frequency (`total`); `null` when unreadable. */
  readonly total: MoneyValue | null;
  readonly properties: readonly MreLeaseProperty[];
  /** Contact data (decision 5): the detail only, never the list, the search or anything else. */
  readonly contacts: readonly MreContact[];
  /** The postal address lines, empty ones left out (decision 5: the detail only). */
  readonly address: readonly string[];
}

export interface MreLeaseProperty {
  /** The MRE property id, `null` when MRE has none. */
  readonly id: string | null;
  /** The name of the lease's copy (§37.10 edge case 7: the property list's name wins where known). */
  readonly copyName: string;
  /** The lease's rent of this property (`properties[].rent`), never the property's `price`. */
  readonly rent: MoneyValue | null;
  readonly expenses: readonly { readonly title: string; readonly amount: MoneyValue | null }[];
  readonly entryDate: string | null;
  readonly exitDate: string | null;
}

export interface MreContact {
  readonly name: string;
  readonly email: string;
  readonly phones: readonly string[];
}

const MRE_OBJECT_ID = /^[0-9a-f]{24}$/;
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** MRE's `DD/MM/YYYY` of a real day as `YYYY-MM-DD`; anything else `null` (no date is computed from it). */
export function mreDate(value: unknown): string | null {
  const match = typeof value === 'string' ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value) : null;
  if (match === null) return null;
  const [, day = '', month = '', year = ''] = match;
  const [d, m, y] = [Number(day), Number(month), Number(year)];
  const days = m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  return m >= 1 && m <= 12 && d >= 1 && d <= days ? `${year}-${month}-${day}` : null;
}

/**
 * An MRE amount (a JSON number) as Money, rounded half up to the cent from its shortest decimal text, as the backend's
 * `toCents` does (api-design.md §37.2): no float arithmetic on the value. `null` for anything that is not a finite number.
 */
export function mreAmount(value: unknown): MoneyValue | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  let decimal = String(value);
  // Exponent forms: a tiny remainder of MRE's float sums is zero; a huge value is not an amount.
  if (/e/i.test(decimal)) {
    if (Math.abs(value) < 0.005) decimal = '0';
    else return null;
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (match === null) return null;
  const [, sign = '', integer = '', fraction = ''] = match;
  let cents = BigInt(`${integer}${fraction.padEnd(2, '0').slice(0, 2)}`);
  if ((fraction[2] ?? '0') >= '5') cents += 1n;
  const digits = cents.toString().padStart(3, '0');
  const amount = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return { amount: sign === '-' && cents !== 0n ? `-${amount}` : amount, currency: 'EUR' };
}

function contactOf(value: unknown): MreContact | undefined {
  const c = record(value);
  const phones = [c['phone1'], c['phone2'], c['phone']].map(text).filter((p, i, all) => p !== '' && all.indexOf(p) === i);
  const contact = { name: text(c['contact']), email: text(c['email']), phones };
  return contact.name === '' && contact.email === '' && phones.length === 0 ? undefined : contact;
}

function propertyOf(value: unknown): MreLeaseProperty {
  const p = record(value);
  const copy = record(p['property']);
  const id = typeof p['propertyId'] === 'string' && MRE_OBJECT_ID.test(p['propertyId']) ? p['propertyId'] : null;
  return {
    id,
    copyName: text(copy['name']),
    rent: mreAmount(p['rent']),
    expenses: list(p['expenses']).map((e) => ({ title: text(record(e)['title']), amount: mreAmount(record(e)['amount']) })),
    entryDate: mreDate(p['entryDate']),
    exitDate: mreDate(p['exitDate']),
  };
}

/** One entry of MRE's list; undefined when it has no valid id (it cannot be linked or shown). */
export function tenantOf(entry: unknown): MreTenant | undefined {
  const t = record(entry);
  const id = t['_id'];
  if (typeof id !== 'string' || !MRE_OBJECT_ID.test(id)) return undefined;
  const guaranty = mreAmount(t['guaranty']);
  const discount = mreAmount(t['discount']);
  const status = t['status'];
  return {
    id,
    name: text(t['name']),
    reference: text(t['reference']),
    leaseName: text(t['contract']),
    beginDate: mreDate(t['beginDate']),
    endDate: mreDate(t['endDate']),
    terminationDate: mreDate(t['terminationDate']),
    frequency: text(t['frequency']),
    status: status === 'inprogress' || status === 'stopped' ? status : null,
    guaranty: guaranty === null || /^-?0\.00$/.test(guaranty.amount) ? null : guaranty,
    discount: discount === null || /^-?0\.00$/.test(discount.amount) ? null : discount,
    total: mreAmount(t['total']),
    properties: list(t['properties']).map(propertyOf),
    contacts: list(t['contacts'])
      .map(contactOf)
      .filter((c): c is MreContact => c !== undefined),
    address: [t['street1'], t['street2'], [text(t['zipCode']), text(t['city'])].filter((p) => p !== '').join(' '), t['country']]
      .map(text)
      .filter((line) => line !== ''),
  };
}

export async function listMreTenants(
  tokens: TokenSource,
  realmId: string,
  fetchFn: FetchLike = defaultFetch,
  signal?: AbortSignal,
): Promise<readonly MreTenant[]> {
  const init: RequestInit = { method: 'GET', headers: { accept: 'application/json', organizationid: realmId } };
  if (signal !== undefined) init.signal = signal;
  const response = await authorizedFetch(tokens, fetchFn, '/api/v2/tenants', init);
  const body = await readAnswer(response);
  // No partial list (§37.10 edge case 8): an answer that is not a list is an error, never an empty list.
  if (!Array.isArray(body)) throw new ApiError(response.status, CLIENT_CODES.unexpected, 'The tenant list is not a list.');
  return body.map(tenantOf).filter((t): t is MreTenant => t !== undefined);
}

const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);
