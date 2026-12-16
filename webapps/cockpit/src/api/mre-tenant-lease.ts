import type {
  AmendedMreTenantLeaseDto,
  AmendMreTenantLeaseInputDto,
  MreLeaseDriftCheckDto,
  MreLeaseDriftDto,
  MreTenantLeaseDto,
  PageDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkRealm } from './transactions';

/**
 * The lease editor's DE routes and the open task „Mietplan in MRE prüfen“ (api-design.md §37.13 rules 4, 5 and 7, the
 * drift task decided 2026-12-16, VC-X-103). The browser never sends a changing request to MRE itself: every write here
 * goes to `/api/v1/mre-tenants/…`. Nothing of the Tenant's name is sent: ids, dates and amounts only.
 */

export type { AmendedMreTenantLeaseDto, AmendMreTenantLeaseInputDto, MreLeaseDriftCheckDto, MreLeaseDriftDto, MreTenantLeaseDto };

/** One read of the lease: the state and the `ETag` to send as `If-Match` next. */
export interface EditableLease {
  readonly lease: MreTenantLeaseDto;
  /** As received, with its quotes (`"ml-…"`). */
  readonly etag: string;
}

/** The answer of a change: the lease after, the counts of rule 7, and the drifted terms of step 9 (empty without drift). */
export interface AmendedLease extends EditableLease {
  readonly affectedTerms: AmendedMreTenantLeaseDto['affectedTerms'];
  readonly driftedTerms: readonly string[];
}

/** The `ETag` of rule 4: a strong tag `"ml-"` and 32 hex digits. */
const LEASE_ETAG = /^"ml-[0-9a-f]{32}"$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d+\.\d{2}$/;
/** MRE's term key (`YYYYMMDDHH`). */
const TERM = /^\d{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const unexpected = (message: string) => new ApiError(200, CLIENT_CODES.unexpected, message);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isDateOrNull = (value: unknown) => value === null || (typeof value === 'string' && DATE.test(value));
const isAmount = (value: unknown) => typeof value === 'string' && AMOUNT.test(value);
const isCount = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isTerms = (value: unknown): value is string[] => Array.isArray(value) && value.every((t) => typeof t === 'string' && TERM.test(t));
const isPossibility = (value: unknown) => isRecord(value) && typeof value['possible'] === 'boolean';

function isLine(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const expenses = value['expenses'];
  return (
    typeof value['mrePropertyId'] === 'string' &&
    isDateOrNull(value['entryDate']) &&
    isDateOrNull(value['exitDate']) &&
    (value['rent'] === null || isAmount(value['rent'])) &&
    Array.isArray(expenses) &&
    expenses.every((e) => isRecord(e) && typeof e['title'] === 'string' && isAmount(e['amount']) && isDateOrNull(e['beginDate']) && isDateOrNull(e['endDate']))
  );
}

/** The answer as the backend promises it, for this Tenant; anything else is an unexpected answer, never shown. */
function checkLease(mreTenantId: string, value: unknown): MreTenantLeaseDto {
  if (!isRecord(value) || value['mreTenantId'] !== mreTenantId) throw unexpected('The answer is not this Tenant’s lease.');
  const editable = value['editable'];
  const lines = value['lines'];
  const ok =
    isDateOrNull(value['beginDate']) &&
    isDateOrNull(value['endDate']) &&
    isDateOrNull(value['terminationDate']) &&
    (value['leaseTypeId'] === null || typeof value['leaseTypeId'] === 'string') &&
    Array.isArray(lines) &&
    lines.every(isLine) &&
    isRecord(editable) &&
    isPossibility(editable['terminate']) &&
    isPossibility(editable['extend']) &&
    isPossibility(editable['amountsFrom']);
  if (!ok) throw unexpected('The answer is not a lease.');
  return value as unknown as MreTenantLeaseDto;
}

function checkEtag(etag: string | undefined): string {
  if (etag === undefined || !LEASE_ETAG.test(etag)) throw unexpected('The answer has no lease ETag.');
  return etag;
}

/** `GET /mre-tenants/{mreTenantId}/lease`: what the editor loads (rule 4). */
export async function readMreTenantLease(client: DeClient, mreTenantId: string, signal?: AbortSignal): Promise<EditableLease> {
  const { data, etag } = await client.get<unknown>(apiPath`/mre-tenants/${mreTenantId}/lease`, signal === undefined ? {} : { signal });
  return { lease: checkLease(mreTenantId, data), etag: checkEtag(etag) };
}

/**
 * `POST /mre-tenants/{mreTenantId}/lease/amend` with `If-Match` (the state the dialog showed) and `Idempotency-Key` (one
 * per confirmed change, the same for its retry; rule 7).
 */
export async function amendMreTenantLease(
  client: DeClient,
  mreTenantId: string,
  request: { readonly ifMatch: string; readonly idempotencyKey: string; readonly change: AmendMreTenantLeaseInputDto },
): Promise<AmendedLease> {
  const { data, etag } = await client.post<unknown>(apiPath`/mre-tenants/${mreTenantId}/lease/amend`, {
    ifMatch: request.ifMatch,
    idempotencyKey: request.idempotencyKey,
    body: request.change,
  });
  const checked = checkLease(mreTenantId, data);
  const record = data as Record<string, unknown>;
  // The lease of rule 4 alone, without the answer's counts and warnings (they are returned apart).
  const lease: MreTenantLeaseDto = {
    mreTenantId: checked.mreTenantId,
    beginDate: checked.beginDate,
    endDate: checked.endDate,
    terminationDate: checked.terminationDate,
    leaseTypeId: checked.leaseTypeId,
    lines: checked.lines,
    editable: checked.editable,
  };
  const affected = record['affectedTerms'];
  if (!isRecord(affected) || !isCount(affected['dueChanged']) || !isCount(affected['withDeMatch']) || !isCount(affected['withMrePayment'])) {
    throw unexpected('The answer has no counts of the terms touched.');
  }
  return { lease, etag: checkEtag(etag), affectedTerms: affected as AmendedLease['affectedTerms'], driftedTerms: driftOf(record['details']) };
}

/** The terms of the drift warning (`details.warnings[{ code: "MRE_LEASE_DRIFT", terms }]`), empty without one. */
function driftOf(details: unknown): readonly string[] {
  if (details === undefined) return [];
  const warnings = isRecord(details) ? details['warnings'] : undefined;
  if (!Array.isArray(warnings)) throw unexpected('The answer has unreadable warnings.');
  const terms: string[] = [];
  for (const w of warnings) {
    if (!isRecord(w) || w['code'] !== 'MRE_LEASE_DRIFT' || !isTerms(w['terms'])) throw unexpected('The answer has an unknown warning.');
    terms.push(...w['terms']);
  }
  return terms;
}

/** The state of a `412 VERSION_CONFLICT` (rule 7 step 6): MRE's lease now and its `ETag`. Undefined for any other error. */
export function leaseConflictOf(error: unknown, mreTenantId: string): EditableLease | undefined {
  if (!(error instanceof ApiError) || error.status !== 412 || error.code !== 'VERSION_CONFLICT') return undefined;
  const tag = error.details?.['currentETag'];
  if (typeof tag !== 'string') return undefined;
  try {
    return { lease: checkLease(mreTenantId, error.details?.['current']), etag: checkEtag(`"${tag}"`) };
  } catch {
    return undefined;
  }
}

/** The shape of one drift; the Realm is checked by the caller (`checkRealm`, so another Realm is `realmMismatch`). */
function checkDrift(value: unknown): MreLeaseDriftDto {
  const ok =
    isRecord(value) &&
    typeof value['mreRealmId'] === 'string' &&
    typeof value['mreTenantId'] === 'string' &&
    typeof value['auditRecordId'] === 'string' &&
    UUID.test(value['auditRecordId']) &&
    isTerms(value['terms']) &&
    typeof value['driftAt'] === 'string' &&
    !Number.isNaN(Date.parse(value['driftAt']));
  if (!ok) throw unexpected('The answer is not an open drift.');
  return value as unknown as MreLeaseDriftDto;
}

/** `GET /mre-lease-drifts`: the Realm's open tasks „Mietplan in MRE prüfen“, one Tenant's when given. */
export async function listMreLeaseDrifts(
  client: DeClient,
  filter: { readonly mreTenantId?: string; readonly page?: number; readonly pageSize?: number },
  signal?: AbortSignal,
): Promise<PageDto<MreLeaseDriftDto>> {
  const query = { page: filter.page ?? 1, pageSize: filter.pageSize ?? 50, mreTenantId: filter.mreTenantId };
  const { data } = await client.get<PageDto<unknown>>('/mre-lease-drifts', { query, ...(signal === undefined ? {} : { signal }) });
  if (!isRecord(data) || !Array.isArray(data.items) || !isCount(data.total) || data.page !== query.page || data.pageSize !== query.pageSize) {
    throw unexpected('The answer is not the page asked.');
  }
  const items = data.items.map(checkDrift);
  checkRealm(client.realmId, items);
  if (filter.mreTenantId !== undefined && items.some((d) => d.mreTenantId !== filter.mreTenantId)) {
    throw unexpected('The answer lists another Tenant’s drift.');
  }
  if (items.length > data.total) throw unexpected('The total of the answer is not a count of its items.');
  return { ...data, items };
}

/** `POST /mre-tenants/{mreTenantId}/lease/drift-checked`: „geprüft“ for the drift record the list named. */
export async function checkMreLeaseDrift(
  client: DeClient,
  mreTenantId: string,
  request: { readonly auditRecordId: string; readonly idempotencyKey: string },
): Promise<MreLeaseDriftCheckDto> {
  const { data } = await client.post<unknown>(apiPath`/mre-tenants/${mreTenantId}/lease/drift-checked`, {
    idempotencyKey: request.idempotencyKey,
    body: { auditRecordId: request.auditRecordId },
  });
  if (
    !isRecord(data) ||
    data['mreTenantId'] !== mreTenantId ||
    data['checkedAuditRecordId'] !== request.auditRecordId ||
    typeof data['recorded'] !== 'boolean'
  ) {
    throw unexpected('The answer is not this check.');
  }
  return data as unknown as MreLeaseDriftCheckDto;
}

/** The newer drift of a `409 NEWER_DRIFT`: the one to check instead. Undefined for any other error. */
export function newerDriftOf(error: unknown, realmId: string): MreLeaseDriftDto | undefined {
  if (!(error instanceof ApiError) || error.status !== 409 || error.details?.['reason'] !== 'NEWER_DRIFT') return undefined;
  try {
    const drift = checkDrift(error.details['current']);
    return drift.mreRealmId === realmId ? drift : undefined;
  } catch {
    return undefined;
  }
}
