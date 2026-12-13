import type { AmendMrePropertyInputDto, MrePropertyDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';

/**
 * The property editor's two DE routes (api-design.md §37.11 rules 4 and 5, VC-X-98): the editable fields of one MRE
 * property with their `ETag`, and the change, which the DE backend writes to MRE. The browser never sends a changing
 * request to MRE itself (rule 1; mutation 13): every write here goes to `/api/v1/mre-properties/…`.
 */

export type { AmendMrePropertyInputDto, MrePropertyDto };

/** The six address keys, in the order MRE's form and the editor show them. */
export const MRE_ADDRESS_KEYS = ['street1', 'street2', 'zipCode', 'city', 'state', 'country'] as const;
export type MreAddressKey = (typeof MRE_ADDRESS_KEYS)[number];

/** One read or one answer of the command: the state and the `ETag` to send as `If-Match` next. */
export interface EditableProperty {
  readonly property: MrePropertyDto;
  /** As received, with its quotes (`"mp-…"`). */
  readonly etag: string;
}

/** The `ETag` of §37.11 rule 4: a strong tag `"mp-"` and 32 hex digits. */
const PROPERTY_ETAG = /^"mp-[0-9a-f]{32}"$/;

const unexpected = (message: string) => new ApiError(200, CLIENT_CODES.unexpected, message);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isDecimalOrNull = (value: unknown) => value === null || (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value));

/** The answer as the backend promises it, for this property; anything else is an unexpected answer, never shown. */
function checkProperty(mrePropertyId: string, value: unknown): MrePropertyDto {
  if (!isRecord(value) || value['mrePropertyId'] !== mrePropertyId) throw unexpected('The answer is not this property.');
  const address = value['address'];
  const ok =
    isText(value['type']) &&
    isText(value['name']) &&
    isText(value['description']) &&
    isDecimalOrNull(value['surface']) &&
    isDecimalOrNull(value['price']) &&
    isRecord(address) &&
    MRE_ADDRESS_KEYS.every((key) => isText(address[key]));
  if (!ok) throw unexpected('The answer is not an editable property.');
  return value as unknown as MrePropertyDto;
}

function checkEtag(etag: string | undefined): string {
  if (etag === undefined || !PROPERTY_ETAG.test(etag)) throw unexpected('The answer has no property ETag.');
  return etag;
}

/** `GET /mre-properties/{mrePropertyId}`: what the editor loads (rule 6). */
export async function readMreProperty(client: DeClient, mrePropertyId: string, signal?: AbortSignal): Promise<EditableProperty> {
  const { data, etag } = await client.get<unknown>(apiPath`/mre-properties/${mrePropertyId}`, signal === undefined ? {} : { signal });
  return { property: checkProperty(mrePropertyId, data), etag: checkEtag(etag) };
}

/**
 * `POST /mre-properties/{mrePropertyId}/amend` with `If-Match` (the state the user edited) and `Idempotency-Key` (one per
 * submission, the same for a retry of it; rule 6). The body holds only the changed fields.
 */
export async function amendMreProperty(
  client: DeClient,
  mrePropertyId: string,
  request: { readonly ifMatch: string; readonly idempotencyKey: string; readonly amendment: AmendMrePropertyInputDto },
): Promise<EditableProperty> {
  const { data, etag } = await client.post<unknown>(apiPath`/mre-properties/${mrePropertyId}/amend`, {
    ifMatch: request.ifMatch,
    idempotencyKey: request.idempotencyKey,
    body: request.amendment,
  });
  return { property: checkProperty(mrePropertyId, data), etag: checkEtag(etag) };
}

/**
 * The state of a `412 VERSION_CONFLICT` (rule 5 step 6): MRE's values now and their `ETag`, for „Übernehmen“. Undefined
 * for any other error, or a `412` whose details are not this property's.
 */
export function propertyConflictOf(error: unknown, mrePropertyId: string): EditableProperty | undefined {
  if (!(error instanceof ApiError) || error.status !== 412 || error.code !== 'VERSION_CONFLICT') return undefined;
  const tag = error.details?.['currentETag'];
  if (typeof tag !== 'string') return undefined;
  try {
    return { property: checkProperty(mrePropertyId, error.details?.['current']), etag: checkEtag(`"${tag}"`) };
  } catch {
    return undefined;
  }
}
