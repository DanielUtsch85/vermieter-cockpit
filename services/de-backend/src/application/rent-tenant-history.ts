import { coverageOf, matchedTotalOf, type RentTenantTermQueries } from '../domains/rent-reconciliation/index.js';
import type { Money } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { MreUnavailableError } from './errors.js';
import type { MonthTermItem } from './rent-month-terms.js';
import type { MreStatus, MreTermStateView } from './rent-reconciliations.js';

/**
 * A Tenant's rent history (api-design.md §37.10 rule 4, VC-X-97): every term of the lease from one MRE call beside
 * every DE reconciliation of the Tenant. One MRE call, one DE read, never a write; no name or contact of a Tenant is
 * read or kept (mre-integration.md §20.1): the client drops MRE's `occupant` unread.
 */

/** One term of MRE's `GET /rents/tenant/:id`: the key, the amount due and MRE's own state („laut MRE“). */
export interface MreTenantRentView {
  readonly term: string;
  readonly amountDue: Money;
  readonly mre: MreTermStateView;
}

/**
 * Every rent term of one Tenant, read with the caller's own MRE credentials. Undefined when MRE does not return the
 * Tenant (`404`). Throws AccessError when MRE refuses the caller and MreUnavailableError when MRE cannot be asked or
 * answers something unexpected.
 */
export type MreTenantRentsReader = (authorizationHeader: string, mreRealmId: string, mreTenantId: string) => Promise<readonly MreTenantRentView[] | undefined>;

/**
 * An item of the history: §37.8's item without the Tenant, with the month of its key. Without notices: MRE's history
 * read carries no `emailStatus` (§37.12 rule 2); the term the user opens shows them.
 */
export interface TenantHistoryItem extends Omit<MonthTermItem, 'mreTenantId' | 'notices' | 'returnHints'> {
  /** `YYYY-MM`, the key's first six digits. */
  readonly month: string;
}

export interface TenantHistory {
  readonly mreTenantId: string;
  readonly mreStatus: MreStatus;
  /** Newest first. */
  readonly items: readonly TenantHistoryItem[];
}

export type GetTenantHistory = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly mreTenantId: string;
}) => Promise<TenantHistory>;

type MreSide =
  | { readonly status: 'AVAILABLE'; readonly due: ReadonlyMap<string, { readonly amountDue: Money; readonly mre: MreTermStateView }> }
  | { readonly status: Exclude<MreStatus, 'AVAILABLE'> };

/**
 * MRE's side, read live outside any database transaction (P4-D8): one call. A Tenant MRE does not return is
 * `NOT_RETURNED`; an outage or an answer that does not read is `UNAVAILABLE`, with no MRE figure at all (no partial
 * list); a refused token or caller stays an error.
 */
async function readMreSide(readRents: MreTenantRentsReader, authorizationHeader: string, mreRealmId: string, mreTenantId: string): Promise<MreSide> {
  try {
    const rents = await readRents(authorizationHeader, mreRealmId, mreTenantId);
    if (rents === undefined) return { status: 'NOT_RETURNED' };
    // A key listed twice keeps the last amount read (as §37.7).
    return { status: 'AVAILABLE', due: new Map(rents.map((r) => [r.term, { amountDue: r.amountDue, mre: r.mre }])) };
  } catch (error) {
    if (error instanceof MreUnavailableError) return { status: 'UNAVAILABLE' };
    throw error;
  }
}

/**
 * §37.10 rule 4: one item per term key found on either side, newest first. DE's side is answered whatever `mreStatus` is
 * (BR-MRE-004): an outage or a Tenant MRE does not return never hides DE's matches. MRE's state never feeds the coverage.
 */
export function getTenantHistory(deps: { readonly queries: RentTenantTermQueries; readonly readMreTenantRents: MreTenantRentsReader }): GetTenantHistory {
  return async ({ principal, authorizationHeader, mreTenantId }) => {
    const mre = await readMreSide(deps.readMreTenantRents, authorizationHeader, principal.mreRealmId, mreTenantId);
    const de = await deps.queries.tenantHistory(principal.mreRealmId, mreTenantId);
    const keys = new Set([...de.map((r) => r.mreRentTerm), ...(mre.status === 'AVAILABLE' ? mre.due.keys() : [])]);
    const items = [...keys]
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .map((term): TenantHistoryItem => {
        const own = de.filter((r) => r.mreRentTerm === term);
        const matchedTotal = matchedTotalOf(own);
        const listed = mre.status === 'AVAILABLE' ? mre.due.get(term) : undefined;
        const amountDue = listed?.amountDue ?? null;
        const covered = amountDue === null ? null : coverageOf(amountDue, matchedTotal);
        return {
          mreRentTerm: term,
          month: `${term.slice(0, 4)}-${term.slice(4, 6)}`,
          inMre: mre.status === 'AVAILABLE' ? listed !== undefined : null,
          amountDue,
          matchedTotal,
          reconciliationCount: own.length,
          coverage: covered?.coverage ?? null,
          openAmount: covered?.openAmount ?? null,
          mre: listed?.mre ?? null,
        };
      });
    return { mreTenantId, mreStatus: mre.status, items };
  };
}
