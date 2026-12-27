import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch } from '../../api/fetch.test-support';
import { PARTIES } from '../../financing/fixtures.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { REFERENCES } from '../../weg/fixtures.test-support';
import { TaxesArea } from './TaxesArea';

/**
 * „Steuern“ in jsdom (VC-X-131): the real client over a routed fetch, routed by the URL as the app does, and a fixed
 * clock (the default year).
 */

/** The tests' today: 2026-06-15 in Berlin, so the default year is 2025. */
export const TEST_TODAY = new Date('2026-06-15T10:00:00.000Z');

function Routed(props: { readonly client: ReturnType<typeof createDeClient> }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area') return <p>Seite nicht gefunden</p>;
  return (
    <TaxesArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      propertyReferenceId={route.taxPropertyId}
      year={route.taxYear}
      acquisitionId={route.taxAcquisitionId}
      search={search}
      now={() => TEST_TODAY}
    />
  );
}

/** Renders the area at `path`; the Parties and the PropertyReferences answer from the fixtures unless `routes` names them. */
export function steuernArea(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch({
    'GET /api/v1/parties': Array.from({ length: 4 }, () => () => json(200, page(PARTIES, { pageSize: 200 }))),
    'GET /api/v1/property-references': Array.from({ length: 4 }, () => () => json(200, page(REFERENCES, { pageSize: 200 }))),
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} />
    </QueryClientProvider>,
  );
  return { calls };
}

/** The page's visible text with non-breaking spaces as spaces. */
export const pageText = (): string => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');
