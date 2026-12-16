import type { ImportBatchSummaryDto, PageDto, RentReconciliationDto, TransactionListItemDto } from '@vermieter-cockpit/de-backend/client-contract';
import type { DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { listMreLeaseDrifts } from './mre-tenant-lease';
import { checkRealm } from './transactions';

/**
 * „Offene Aufgaben“ on the overview (Issue #439; Entscheidung des Projektinhabers, 2026-12-10: „nur Lese-Zugriffe, nichts
 * wird ausgelöst. Drei Zähler aus `total` der vorhandenen Listen“). Reads of existing lists with one item per page
 * (`pageSize=1`), of which only `total` is used: imports with open review items (`GET /imports?status=NEEDS_REVIEW`,
 * api-design.md §32.6), transactions still to review (`GET /transactions?reviewable=true`, §30.1), confirmed rent
 * reconciliations not transferred to MRE (`GET /rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED`,
 * §37.1, VC-X-87) and, as the fourth count, released ones whose payment is still to be removed from MRE
 * (`GET /rent-reconciliations?status=RELEASED&mreWriteBackState=REMOVAL_REQUIRED,REMOVAL_FAILED`, §37.5; Entscheidung des
 * Projektinhabers, 2026-12-12, zu #445 Frage 2: „vierter Zähler „Zahlung aus MRE zu entfernen“ … Backend unverändert“).
 * Each filter is the one the overview's link puts into the list's URL, so the count and the list agree. No command, no
 * POST: a GET only (§7.3).
 */

/** The filters, exactly as sent and as the links carry them. */
export const OPEN_IMPORTS = { status: 'NEEDS_REVIEW' } as const;
export const OPEN_TRANSACTIONS = { reviewable: 'true' } as const;
/**
 * „Übertragung an MRE ausstehend“: a confirmed match whose payment is not in MRE — never written (`NOT_WRITTEN`, also the
 * not-round-trippable return) or failed (`FAILED`, retried by the same command, §37.4). `PENDING` is an attempt that runs
 * and is not counted; `WRITTEN` is done; the other states exist only on `RELEASED` (§37.5).
 */
export const OPEN_RENT_WRITE_BACK_STATES = ['NOT_WRITTEN', 'FAILED'] as const;
export const OPEN_RENT = { status: 'CONFIRMED', mreWriteBackState: OPEN_RENT_WRITE_BACK_STATES } as const;
/**
 * „Zahlung aus MRE zu entfernen“: a released match whose payment is or may still be in MRE — removal required
 * (`REMOVAL_REQUIRED`) or failed (`REMOVAL_FAILED`, retried by the same command, §37.5). `REMOVING` is an attempt
 * that runs and is not counted; `REMOVED` is done.
 */
export const OPEN_REMOVAL_WRITE_BACK_STATES = ['REMOVAL_REQUIRED', 'REMOVAL_FAILED'] as const;
export const OPEN_REMOVAL = { status: 'RELEASED', mreWriteBackState: OPEN_REMOVAL_WRITE_BACK_STATES } as const;

/** The transaction statuses `reviewable=true` stands for (§30.1). */
const REVIEWABLE = ['IMPORTED', 'UNREVIEWED'];

function unexpected(message: string): ApiError {
  return new ApiError(200, CLIENT_CODES.unexpected, message);
}

/** The count of a one-item page: the Realm, the page asked, `total` a count, and the item (if any) of the filter asked. */
function countOf<T extends { readonly mreRealmId: string }>(client: DeClient, data: PageDto<T>, matches: (item: T) => boolean): number {
  checkRealm(client.realmId, data.items);
  if (data.page !== 1 || data.pageSize !== 1 || data.items.length > 1) throw unexpected('The answer is not the page asked.');
  const nonEmpty = data.total > 0;
  const hasItem = data.items.length === 1;
  if (!Number.isInteger(data.total) || data.total < 0 || nonEmpty !== hasItem) {
    throw unexpected('The total of the answer is not a count of its items.');
  }
  if (!data.items.every(matches)) throw unexpected('The answer lists an item outside the filter asked.');
  return data.total;
}

const page = { page: 1, pageSize: 1 };
const withSignal = (signal: AbortSignal | undefined) => (signal === undefined ? {} : { signal });

export async function countOpenImports(client: DeClient, signal?: AbortSignal): Promise<number> {
  const { data } = await client.get<PageDto<ImportBatchSummaryDto>>('/imports', { query: { ...page, ...OPEN_IMPORTS }, ...withSignal(signal) });
  return countOf(client, data, (b) => b.status === OPEN_IMPORTS.status);
}

export async function countOpenTransactions(client: DeClient, signal?: AbortSignal): Promise<number> {
  const { data } = await client.get<PageDto<TransactionListItemDto>>('/transactions', { query: { ...OPEN_TRANSACTIONS, ...page }, ...withSignal(signal) });
  return countOf(client, data, (t) => REVIEWABLE.includes(t.status));
}

export async function countOpenRent(client: DeClient, signal?: AbortSignal): Promise<number> {
  const { data } = await client.get<PageDto<RentReconciliationDto>>('/rent-reconciliations', { query: { ...OPEN_RENT, ...page }, ...withSignal(signal) });
  const states: readonly string[] = OPEN_RENT_WRITE_BACK_STATES;
  return countOf(client, data, (r) => r.status === OPEN_RENT.status && states.includes(r.mreWriteBackState));
}

export async function countOpenRemovals(client: DeClient, signal?: AbortSignal): Promise<number> {
  const { data } = await client.get<PageDto<RentReconciliationDto>>('/rent-reconciliations', { query: { ...OPEN_REMOVAL, ...page }, ...withSignal(signal) });
  const states: readonly string[] = OPEN_REMOVAL_WRITE_BACK_STATES;
  return countOf(client, data, (r) => r.status === OPEN_REMOVAL.status && states.includes(r.mreWriteBackState));
}

/**
 * „Mietplan in MRE prüfen“ (api-design.md §37.13, Entscheidung des Projektinhabers, 2026-12-16, Punkt 1): the Tenants
 * whose latest lease drift is younger than their latest „geprüft“ (`GET /mre-lease-drifts`, one item per page). With
 * exactly one, its Tenant is returned too, so the overview can link that Tenant's page instead of the list.
 */
export async function countOpenLeaseDrifts(
  client: DeClient,
  signal?: AbortSignal,
): Promise<{ readonly total: number; readonly onlyMreTenantId: string | undefined }> {
  const data = await listMreLeaseDrifts(client, page, signal);
  const total = countOf(client, data, () => true);
  return { total, onlyMreTenantId: total === 1 ? data.items[0]?.mreTenantId : undefined };
}
