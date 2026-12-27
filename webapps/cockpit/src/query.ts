import { QueryClient, type Query } from '@tanstack/react-query';

/**
 * The epochs whose data an area may keep showing while it reads again: the epoch before a sign-in of the same account
 * after an expiry (mre-integration.md §47.3 rule 5). Per client, so no other client and no other account carries over.
 */
const carried = new WeakMap<QueryClient, Set<number>>();

/** The clients whose reads wait under the sign-in after an expiry (§47.3 rule 5) instead of failing. */
const held = new WeakSet<QueryClient>();

/**
 * Under the sign-in after an expiry a read that fails (it has no token) is tried again every second instead of failing,
 * so its query keeps its earlier answer; nothing reaches the network without a token. Off again with the next state.
 */
export function holdReads(client: QueryClient, on: boolean): void {
  if (on) held.add(client);
  else held.delete(client);
}

/** The epoch of a key of `realmKey` or `sessionKey`. */
function epochOfKey(key: readonly unknown[]): number | undefined {
  const value = key[0] === 'realm' ? key[2] : key[0] === 'session' ? key[1] : undefined;
  return typeof value === 'number' ? value : undefined;
}

/** After the same account signed in again: the areas read again and keep their data until the answer (rule 5). */
export function carryOver(client: QueryClient, epoch: number): void {
  const epochs = carried.get(client) ?? new Set<number>();
  epochs.add(epoch);
  carried.set(client, epochs);
}

/**
 * TanStack Query for server state (ui-guide.md §7.1, §7.3). No automatic retries: a `401` is renewed once inside the
 * client, `403` and `503` are shown and not repeated in a loop (mre-integration.md §47.2 point 4); a refetch on window
 * focus would re-read in the background without the user knowing which state is shown.
 */
export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: () => held.has(client),
        retryDelay: 1000,
        refetchOnWindowFocus: false,
        // While an area reads again after the same account's new sign-in, it keeps showing its earlier answer, so the
        // forms below it stay mounted with their drafts (§47.3 rule 5); for any other change of a key nothing is kept.
        placeholderData: (previous: unknown, previousQuery: Query | undefined) => {
          if (previous === undefined || previousQuery === undefined) return undefined;
          const epoch = epochOfKey(previousQuery.queryKey);
          return epoch !== undefined && carried.get(client)?.has(epoch) === true ? previous : undefined;
        },
      },
      mutations: { retry: false },
    },
  });
  return client;
}

/** Query keys start with the Realm and the session (ui-guide.md §7.3), then resource, filters and dates. */
export function realmKey(realmId: string, epoch: number, ...rest: readonly unknown[]): readonly unknown[] {
  return ['realm', realmId, epoch, ...rest];
}

/** Keys of MRE reads made before a Realm is chosen (the Realm list). */
export function sessionKey(epoch: number, ...rest: readonly unknown[]): readonly unknown[] {
  return ['session', epoch, ...rest];
}
