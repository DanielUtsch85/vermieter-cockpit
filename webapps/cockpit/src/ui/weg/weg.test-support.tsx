import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch } from '../../api/fetch.test-support';
import type { MreRealmProperty } from '../../api/properties';
import { PARTIES } from '../../financing/fixtures.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { MRE_PROPERTIES, REFERENCES } from '../../weg/fixtures.test-support';
import { WegArea } from './WegArea';

/**
 * „WEG“ in jsdom (VC-X-127): the real client over a routed fetch, routed by the URL as the app does, numbered
 * `Idempotency-Key`s, a fixed clock (the chooser's „valid today“) and MRE's properties from a function (the browser reads
 * them with the session's token, not through DE).
 */

/** The tests' today: 2026-06-15 in Berlin. */
export const TEST_TODAY = new Date('2026-06-15T10:00:00.000Z');

function Routed(props: {
  readonly client: ReturnType<typeof createDeClient>;
  readonly newKey: () => string;
  readonly readProperties: (signal: AbortSignal) => Promise<readonly MreRealmProperty[]>;
}) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  const area = route.kind === 'area' ? route : undefined;
  return (
    <WegArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      wegId={area?.wegId}
      wegTab={area?.wegTab ?? 'mitgliedschaften'}
      wegEntryId={area?.wegEntryId}
      newWeg={area?.newWeg === true}
      search={search}
      newKey={props.newKey}
      now={() => TEST_TODAY}
      readProperties={props.readProperties}
    />
  );
}

/** Renders the area at `path`; the Parties and the PropertyReferences answer from the fixtures unless `routes` names them. */
export function wegArea(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch({
    'GET /api/v1/parties': [() => json(200, page(PARTIES, { pageSize: 200 }))],
    'GET /api/v1/property-references': [() => json(200, page(REFERENCES, { pageSize: 200 }))],
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  let keys = 0;
  const newKey = () => {
    keys += 1;
    return `key-${keys}`;
  };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} newKey={newKey} readProperties={() => Promise.resolve(MRE_PROPERTIES)} />
    </QueryClientProvider>,
  );
  return { calls };
}
