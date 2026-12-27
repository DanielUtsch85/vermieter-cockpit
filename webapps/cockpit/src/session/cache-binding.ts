import type { QueryClient } from '@tanstack/react-query';
import { carryOver, holdReads } from '../query';
import type { SessionState } from './session';

type Shown = { readonly epoch: number; readonly account: number };

/**
 * Empties the query cache when a session ends (sign-out) or another one begins (ui-guide.md §7.3: the cache key starts
 * with Realm and authenticated session; §11: no data of an earlier context stays). The keys already carry the epoch, so
 * an earlier session's entries could never be shown; this also drops them from memory and cancels their requests. A
 * token renewal keeps the session and the cache. Returns the unsubscribe function.
 *
 * An expiry (mre-integration.md §47.3 rule 5) keeps the page under the sign-in mounted and hidden: its requests are
 * cancelled, and its data stays until the next sign-in, so nothing under it reads again without a token and no form
 * loses its draft. The next sign-in clears the cache as every new session does. With the same account every area reads
 * again under the new epoch and keeps showing what it showed until the answer (`carryOver`), so the forms below stay
 * mounted with their drafts; another account (or a sign-out) is never carried over.
 */
export function clearCacheWhenSessionEnds(
  session: { readonly getState: () => SessionState; readonly subscribe: (listener: () => void) => () => void },
  queryClient: QueryClient,
): () => void {
  let shown = shownOf(session.getState());
  const unsubscribe = session.subscribe(() => {
    const state = session.getState();
    if (state.status === 'signedOut' && state.expired && shown !== undefined) {
      // `cancelQueries` aborts every running request (its signal); late answers land nowhere.
      void queryClient.cancelQueries();
      // A read started under the sign-in (a refusal that reads again, an invalidation) waits instead of failing, so no
      // area under the sign-in turns into an error and unmounts its forms; the next sign-in clears it with the cache.
      holdReads(queryClient, true);
      return;
    }
    holdReads(queryClient, false);
    const next = shownOf(state);
    // `clear` removes every query and cancels its request (its signal aborts); late answers land nowhere.
    if (shown !== undefined && next?.epoch !== shown.epoch) queryClient.clear();
    if (shown !== undefined && next !== undefined && next.account === shown.account && next.epoch !== shown.epoch) carryOver(queryClient, shown.epoch);
    shown = next;
  });
  return () => {
    holdReads(queryClient, false);
    unsubscribe();
  };
}

const shownOf = (state: SessionState): Shown | undefined => (state.status === 'signedIn' ? { epoch: state.epoch, account: state.account } : undefined);
