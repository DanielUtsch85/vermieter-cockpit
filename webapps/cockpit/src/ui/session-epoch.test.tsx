// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient, type DeClient } from '../api/client';
import { countingTokens, json, routedFetch, type Call } from '../api/fetch.test-support';
import { LOAN } from '../financing/fixtures.test-support';
import { page, REALM_A, TX } from '../transactions/fixtures.test-support';
import { FinancingArea } from './financing/FinancingArea';
import { ImportArea } from './imports/ImportArea';
import { RentArea } from './rent/RentArea';
import { AccountSetup } from './setup/AccountSetup';
import { TransactionsArea } from './transactions/TransactionsArea';

/**
 * The session's epoch in the query keys (`realmKey`, ui-guide.md §7.3; review of #411, B1): after a new session (a new
 * epoch) every area reads its data again, never the answers of the earlier session from the cache. Each area is rendered
 * with epoch 1, then with epoch 2 on the same QueryClient, whose answers never go stale by time (`staleTime: Infinity`):
 * only a key with the new epoch can make the second request. The answers themselves do not matter here.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const NOW = () => new Date('2027-06-15T10:00:00.000Z');

type Area = (client: DeClient, epoch: number) => ReactElement;

const AREAS: readonly (readonly [name: string, area: Area])[] = [
  ['Buchungen, Liste', (client, epoch) => <TransactionsArea client={client} realmId={REALM_A} epoch={epoch} transactionId={undefined} search="" />],
  ['Buchungen, Detail', (client, epoch) => <TransactionsArea client={client} realmId={REALM_A} epoch={epoch} transactionId={TX} search="" />],
  ['Import', (client, epoch) => <ImportArea client={client} realmId={REALM_A} epoch={epoch} importBatchId={undefined} search="" />],
  [
    'Mieten, Abgleich',
    (client, epoch) => <RentArea client={client} realmId={REALM_A} epoch={epoch} reconciliationId={undefined} rentTerm={undefined} rentList search="" />,
  ],
  [
    'Mieten, Monatsübersicht',
    (client, epoch) => <RentArea client={client} realmId={REALM_A} epoch={epoch} reconciliationId={undefined} rentTerm={undefined} search="" />,
  ],
  ['Einrichtung, Konto', (client, epoch) => <AccountSetup client={client} realmId={REALM_A} epoch={epoch} />],
  [
    'Finanzierung, Liste',
    (client, epoch) => (
      <FinancingArea client={client} realmId={REALM_A} epoch={epoch} loanId={undefined} loanTab={undefined} newLoan={false} search="" now={NOW} />
    ),
  ],
  [
    'Finanzierung, Darlehen',
    (client, epoch) => <FinancingArea client={client} realmId={REALM_A} epoch={epoch} loanId={LOAN} loanTab="plan" newLoan={false} search="" now={NOW} />,
  ],
];

afterEach(cleanup);

describe('a new session epoch reads again (realmKey, ui-guide.md §7.3)', () => {
  it.each(AREAS)('%s: every GET of epoch 1 is sent again with epoch 2', async (_name, area) => {
    // No route is scripted: every read fails (or takes its default), which is enough to see whether it is sent.
    const { fetch, calls } = routedFetch({ 'GET /api/v1/loans': [() => json(200, page([]))] });
    const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } });
    const view = render(<QueryClientProvider client={queryClient}>{area(client, 1)}</QueryClientProvider>);
    await settle();
    await settle();
    const first = calls.filter((call) => call.method === 'GET').map(routeOf);
    expect(first.length).toBeGreaterThan(0);
    const before = calls.length;
    // The same epoch again changes nothing: no second request without a reason.
    view.rerender(<QueryClientProvider client={queryClient}>{area(client, 1)}</QueryClientProvider>);
    await settle();
    expect(calls.length).toBe(before);
    view.rerender(<QueryClientProvider client={queryClient}>{area(client, 2)}</QueryClientProvider>);
    await settle();
    await settle();
    const second = calls
      .slice(before)
      .filter((call) => call.method === 'GET')
      .map(routeOf);
    expect(new Set(second)).toEqual(new Set(first));
  });
});
