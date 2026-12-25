import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch } from '../../api/fetch.test-support';
import type { FetchLike } from '../../api/transport';
import { PARTIES } from '../../financing/fixtures.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { REFERENCES } from '../../weg/fixtures.test-support';
import { AcquisitionsArea } from './AcquisitionsArea';

/**
 * „Erwerbe“ in jsdom (VC-X-128): the real client over a routed fetch, routed by the URL as the app does, numbered
 * `Idempotency-Key`s and a fixed clock (the ownership page's default Stichtag).
 */

/** The tests' today: 2026-06-15 in Berlin. */
export const TEST_TODAY = new Date('2026-06-15T10:00:00.000Z');

function Routed(props: { readonly client: ReturnType<typeof createDeClient>; readonly newKey: () => string }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  const area = route.kind === 'area' ? route : undefined;
  return (
    <AcquisitionsArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      acquisitionId={area?.acquisitionId}
      acquisitionTab={area?.acquisitionTab ?? 'ueberblick'}
      newAcquisition={area?.newAcquisition === true}
      ownershipPropertyId={area?.ownershipPropertyId}
      search={search}
      newKey={props.newKey}
      now={() => TEST_TODAY}
    />
  );
}

/**
 * The ownership reads of a property share one path (`?asOf=` for a day, `?page=&pageSize=` for the history), so a test
 * answers them by their query: `answer` gets the query of the call being answered.
 */
export function ownershipReads(answer: (query: URLSearchParams) => Response, times = 30): (() => Response)[] {
  return Array.from({ length: times }, () => () => answer(new URLSearchParams(lastQuery)));
}
let lastQuery = '';

/** Renders the area at `path`; the Parties and the PropertyReferences answer from the fixtures unless `routes` names them. */
export function erwerbeArea(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch: routed, calls } = routedFetch({
    'GET /api/v1/parties': Array.from({ length: 4 }, () => () => json(200, page(PARTIES, { pageSize: 200 }))),
    'GET /api/v1/property-references': [() => json(200, page(REFERENCES, { pageSize: 200 }))],
    ...routes,
  });
  const fetch: FetchLike = (url, init) => {
    lastQuery = new URL(url, 'https://cockpit.internal').search;
    return routed(url, init);
  };
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  let keys = 0;
  const newKey = () => {
    keys += 1;
    return `key-${keys}`;
  };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} newKey={newKey} />
    </QueryClientProvider>,
  );
  return { calls };
}
