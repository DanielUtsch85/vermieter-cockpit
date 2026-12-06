import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act as testingLibraryAct, render } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { json, countingTokens, routedFetch, type Call } from '../../api/fetch.test-support';
import { acquisition, PARTIES } from '../../financing/fixtures.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { FinancingArea } from './FinancingArea';

/**
 * The financing area in jsdom (Issue #409, step F1): the real client over a routed fetch, routed by the URL as the app
 * does, with numbered `Idempotency-Key`s (`key-1`, `key-2`, …) so a test can tell a retry of one intent from a new one.
 */

export const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
export const callsOf = (calls: Call[], route: string) => calls.filter((call) => routeOf(call) === route);

/**
 * The tests' clock: 31.12.2027 23:30 UTC, already 01.01.2028 00:30 in Berlin, so a default year taken from UTC would be
 * the wrong one (financing/figure-params.ts).
 */
export const TEST_NOW = new Date('2027-12-31T23:30:00.000Z');

function Routed({ client, newKey }: { readonly client: ReturnType<typeof createDeClient>; readonly newKey: () => string }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  const area = route.kind === 'area' ? route : undefined;
  return (
    <FinancingArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      loanId={area?.loanId}
      loanTab={area?.loanTab}
      newLoan={area?.newLoan === true}
      search={search}
      newKey={newKey}
      now={() => TEST_NOW}
    />
  );
}

/**
 * Renders the area at `path`; the Parties and Acquisitions answer from the fixtures unless a test names them. A test may
 * pass its own QueryClient (e.g. one whose answers never go stale by time, to see what is invalidated).
 */
export function financingArea(routes: Record<string, (() => Response)[]>, path: string, options: { readonly queryClient?: QueryClient } = {}) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch({
    'GET /api/v1/parties': [() => json(200, page(PARTIES))],
    'GET /api/v1/acquisitions': [() => json(200, page([acquisition()]))],
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  let keys = 0;
  const newKey = () => {
    keys += 1;
    return `key-${keys}`;
  };
  render(
    <QueryClientProvider client={options.queryClient ?? createQueryClient()}>
      <Routed client={client} newKey={newKey} />
    </QueryClientProvider>,
  );
  return { calls };
}

/** `act` typed as it is used here (the library's overloads are not resolved by the type-checked lint). */
const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
export const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
