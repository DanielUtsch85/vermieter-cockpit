import type { Kysely } from 'kysely';
import { acknowledgeReturn, getMonthTerms, getReturnHint, getTenantHistory, getTenantTerms, listRentTenants } from './application/index.js';
import { PostgresRentReturnHints, PostgresRentTenantTermQueries } from './infrastructure/postgres/index.js';
import type { Database } from './infrastructure/postgres/schema.js';
import type { MreClient } from './integrations/mre/index.js';
import { mreMonthReader, mreTenantLookup, mreTenantRentsReader } from './wiring.js';

/** §37.7's two reads (#364, VC-X-72) §37.8's month overview (#440, VC-X-86), §37.10's rent history (VC-X-97) and §37.15's return hint (VC-X-137) wired as in main.ts, for the acceptance suites' full command sets. Test support only. */
export function rentTenantTermCommands(db: Kysely<Database>, client: MreClient) {
  const queries = new PostgresRentTenantTermQueries(db);
  const hints = new PostgresRentReturnHints(db);
  return {
    tenants: listRentTenants({ queries }),
    tenantTerms: getTenantTerms({ queries, lookupMreTenant: mreTenantLookup(client), readMreMonth: mreMonthReader(client) }),
    monthTerms: getMonthTerms({ queries, readMreMonth: mreMonthReader(client), returnHints: hints }),
    // §37.15 (VC-X-137): the return hint of one reconciliation and its acknowledgement.
    returnHint: getReturnHint({ hints }),
    acknowledgeReturn: acknowledgeReturn({ hints }),
    tenantHistory: getTenantHistory({ queries, readMreTenantRents: mreTenantRentsReader(client) }),
  };
}
