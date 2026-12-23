import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { json, countingTokens, routedFetch } from '../../api/fetch.test-support';
import type { MreTenant } from '../../api/tenants';
import { ACCOUNTS, TENANTS } from '../../deposits/fixtures.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { DepositsArea } from './DepositsArea';

/**
 * „Kautionen“ in jsdom (VC-X-125): the real client over a routed fetch, routed by the URL as the app does, numbered
 * `Idempotency-Key`s, and MRE's Tenants from a function (the browser reads them with the session's token, not through DE).
 */

function Routed(props: {
  readonly client: ReturnType<typeof createDeClient>;
  readonly newKey: () => string;
  readonly readTenants: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
}) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  const area = route.kind === 'area' ? route : undefined;
  return (
    <DepositsArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      depositId={area?.depositId}
      newDeposit={area?.newDeposit === true}
      search={search}
      newKey={props.newKey}
      readTenants={props.readTenants}
    />
  );
}

/** Renders the area at `path`; the accounts answer from the fixtures, MRE's Tenants too unless `tenants` says otherwise. */
export function depositsArea(
  routes: Record<string, (() => Response)[]>,
  path: string,
  options: { readonly tenants?: () => Promise<readonly MreTenant[]> } = {},
) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch({ 'GET /api/v1/financial-accounts': [() => json(200, page(ACCOUNTS))], ...routes });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  let keys = 0;
  const newKey = () => {
    keys += 1;
    return `key-${keys}`;
  };
  let tenantReads = 0;
  const readTenants = () => {
    tenantReads += 1;
    return options.tenants === undefined ? Promise.resolve(TENANTS) : options.tenants();
  };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} newKey={newKey} readTenants={readTenants} />
    </QueryClientProvider>,
  );
  return { calls, tenantReads: () => tenantReads };
}
