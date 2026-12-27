import { describe, expect, it } from 'vitest';
import { fakeJwt } from '../api/fetch.test-support';
import { createQueryClient, realmKey, sessionKey } from '../query';
import { clearCacheWhenSessionEnds } from './cache-binding';
import type { MreAuthenticator } from './mre-authenticator';
import { Session } from './session';

const A = '64b7f0c2a1b2c3d4e5f60718';
const token = (n: number) => fakeJwt({ account: { email: 'admin1@example.com' }, exp: 4_000_000_000, n });

/** A signed-in session and a cache bound to it, with one entry of the Realm and one of the session. */
async function setup(refreshes: (string | undefined)[]) {
  const mre: MreAuthenticator = {
    refresh: () => Promise.resolve(refreshes.shift()),
    signIn: () => Promise.resolve(token(9)),
    signOut: () => Promise.resolve(),
  };
  const session = new Session(mre);
  await session.start();
  const queryClient = createQueryClient();
  const unsubscribe = clearCacheWhenSessionEnds(session, queryClient);
  queryClient.setQueryData(realmKey(A, 0, 'health'), { status: 'ok', mreRealmId: A });
  queryClient.setQueryData(sessionKey(0, 'realms'), [{ id: A, name: 'Bestand Nord' }]);
  const keys = () =>
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryHash);
  return { session, queryClient, keys, unsubscribe };
}

describe('the query cache follows the session (ui-guide.md §7.3, §11)', () => {
  it('a token renewal keeps the session and its cache', async () => {
    const { session, keys } = await setup([token(1), token(2)]);
    await session.renew();
    expect(session.getState()).toMatchObject({ status: 'signedIn', epoch: 0 });
    expect(keys()).toHaveLength(2);
  });

  it('a sign-out empties the cache: no data of the session stays in memory', async () => {
    const { session, keys } = await setup([token(1)]);
    await session.signOut();
    expect(keys()).toEqual([]);
  });

  it('an expiry (refused refresh) keeps the data of the hidden page until the next sign-in, which empties the cache (mre-integration.md §47.3 rule 5)', async () => {
    const { session, keys } = await setup([token(1), undefined]);
    await expect(session.renew()).rejects.toMatchObject({ status: 401 });
    expect(session.getState()).toEqual({ status: 'signedOut', expired: true });
    // The page under the sign-in stays mounted: nothing of it reads again without a token.
    expect(keys()).toHaveLength(2);
    await session.signIn('admin1@example.com', 'synthetisch');
    expect(session.getState()).toMatchObject({ status: 'signedIn', epoch: 1, account: 0 });
    expect(keys()).toEqual([]);
  });

  it('under the sign-in a read that fails waits: the query keeps its answer, no error (§47.3 rule 5)', async () => {
    const { session, queryClient } = await setup([token(1), undefined]);
    await expect(session.renew()).rejects.toMatchObject({ status: 401 });
    let called = 0;
    const read = queryClient.fetchQuery({
      queryKey: realmKey(A, 0, 'health'),
      queryFn: () => ((called += 1), Promise.reject(new Error('no token'))),
      staleTime: 0,
    });
    read.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const query = queryClient.getQueryCache().find({ queryKey: realmKey(A, 0, 'health') });
    expect(called).toBe(1);
    expect(query?.state.status).toBe('success');
    expect(query?.state.data).toEqual({ status: 'ok', mreRealmId: A });
    // The next sign-in ends the wait with the cache.
    await session.signIn('admin1@example.com', 'synthetisch');
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('an expiry cancels the running requests: their signal aborts', async () => {
    const { session, queryClient } = await setup([token(1), undefined]);
    let aborted = false;
    const running = queryClient.fetchQuery({
      queryKey: realmKey(A, 0, 'late'),
      queryFn: ({ signal }) => {
        signal.addEventListener('abort', () => (aborted = true));
        return new Promise<string>(() => undefined);
      },
    });
    await expect(session.renew()).rejects.toMatchObject({ status: 401 });
    expect(aborted).toBe(true);
    await running.catch(() => undefined);
  });

  it('a renewal that returns another account: a new epoch, a new account count, the cache emptied (§47.3 rule 5)', async () => {
    const other = fakeJwt({ account: { email: 'admin2@example.com' }, exp: 4_000_000_000, n: 3 });
    const { session, keys } = await setup([token(1), other]);
    await session.renew();
    expect(session.getState()).toMatchObject({ status: 'signedIn', email: 'admin2@example.com', epoch: 1, account: 1 });
    expect(keys()).toEqual([]);
  });

  it('no e-mail in the old token nor in the renewed one is another account too (the safe direction, question 4)', async () => {
    const none = (n: number) => fakeJwt({ account: {}, exp: 4_000_000_000, n });
    const mre: MreAuthenticator = {
      refresh: (() => {
        const answers = [none(1), none(2)];
        return () => Promise.resolve(answers.shift());
      })(),
      signIn: () => Promise.resolve(none(9)),
      signOut: () => Promise.resolve(),
    };
    const session = new Session(mre);
    await session.start();
    await session.renew();
    expect(session.getState()).toMatchObject({ status: 'signedIn', email: undefined, epoch: 1, account: 1 });
  });

  it('a renewal whose token has no e-mail counts as another account (the safe direction, question 4)', async () => {
    const none = fakeJwt({ account: {}, exp: 4_000_000_000, n: 3 });
    const { session, keys } = await setup([token(1), none]);
    await session.renew();
    expect(session.getState()).toMatchObject({ status: 'signedIn', email: undefined, epoch: 1, account: 1 });
    expect(keys()).toEqual([]);
  });

  it('a running request of the ended session is cancelled: its signal aborts and its answer is not cached', async () => {
    const { session, queryClient, keys } = await setup([token(1)]);
    let aborted = false;
    let answer: (value: string) => void = () => undefined;
    const running = queryClient.fetchQuery({
      queryKey: realmKey(A, 0, 'late'),
      queryFn: ({ signal }) => {
        signal.addEventListener('abort', () => (aborted = true));
        return new Promise<string>((resolve) => (answer = resolve));
      },
    });
    await session.signOut();
    expect(aborted).toBe(true);
    answer('late answer of the old session');
    await running.catch(() => undefined);
    expect(keys()).toEqual([]);
  });

  it('counter-check: once unsubscribed, a sign-out leaves the cache as it is', async () => {
    const { session, keys, unsubscribe } = await setup([token(1)]);
    unsubscribe();
    await session.signOut();
    expect(keys()).toHaveLength(2);
  });
});
