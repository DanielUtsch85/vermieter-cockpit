import { ApiError, CLIENT_CODES } from '../api/errors';
import type { TokenSource } from '../api/transport';
import type { MreAuthenticator } from './mre-authenticator';

/**
 * The MRE session of the cockpit (mre-integration.md §47.2, ui-guide.md §7.2). The access token lives in this object's
 * memory only, never in `localStorage`, `sessionStorage` or a cookie of its own; a reload restores the session from the
 * authenticator's refresh cookie. MRE access tokens live 30 s, so a token is renewed shortly before it expires and once
 * more after a `401`; concurrent renewals share one refresh call, because the authenticator spends a refresh token on use.
 */
export type SessionState =
  | { readonly status: 'checking' }
  /** `expired`: the session ended without a sign-out (refresh refused, renewed token refused again). */
  | { readonly status: 'signedOut'; readonly expired: boolean }
  /** The authenticator did not answer at start; shown, retried only on the user's request (§47.2 point 4). */
  | { readonly status: 'unavailable' }
  | {
      readonly status: 'signedIn';
      /**
       * The token's `account.email`: shown, and compared to tell the same account from another one after an expiry or
       * a renewal (mre-integration.md §47.3 rule 5). Access is decided by DE on every call (§47.1).
       */
      readonly email: string | undefined;
      /**
       * Counts the accounts in a row of this page: it moves when a sign-in or a renewal brings another account than
       * the one before (§47.3 rule 5; a missing e-mail on either side counts as another). The page under it is
       * discarded when it moves, and kept when only the epoch moves.
       */
      readonly account: number;
      /** Counts sign-ins: the first part of every query key after the Realm (ui-guide.md §7.3). */
      readonly epoch: number;
      /** When the token was last renewed through the refresh cookie (the gate shows it). */
      readonly renewedAt: Date | undefined;
    };

/** Renew a token this long before its `exp`. */
const RENEW_MARGIN_MS = 5_000;
/** A token without a readable `exp` is treated as MRE's 30 s token: renewed after 25 s. */
const FALLBACK_LIFETIME_MS = 30_000;

/**
 * The same account (mre-integration.md §47.3 rule 5, Entscheidung des Projektinhabers, 2026-12-27, question 4): the
 * token's e-mail is present in both tokens and equal. A missing or unreadable e-mail on either side is another account
 * (the safe direction).
 */
export function sameAccount(before: string | undefined, after: string | undefined): boolean {
  return before !== undefined && after !== undefined && before === after;
}

/** The unverified payload of a JWT, for `exp` and the email only; the signature is MRE's and DE's business (§47.1). */
export function readTokenClaims(token: string): { exp: number | undefined; email: string | undefined } {
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    );
    const payload = JSON.parse(json) as { exp?: unknown; account?: { email?: unknown } };
    return {
      exp: typeof payload.exp === 'number' ? payload.exp : undefined,
      email: typeof payload.account?.email === 'string' ? payload.account.email : undefined,
    };
  } catch {
    return { exp: undefined, email: undefined };
  }
}

const sessionExpired = () => new ApiError(401, CLIENT_CODES.sessionExpired, 'The MRE session has ended; sign in again.');

export class Session implements TokenSource {
  private state: SessionState = { status: 'checking' };
  private token: { readonly value: string; readonly renewAt: number } | undefined;
  private pending: Promise<string> | undefined;
  private epoch = 0;
  /**
   * Counts every end or start of a session (sign-in, sign-out, expiry). A refresh answer is applied only when the
   * generation is still the one it started in, so a late answer never signs a user back in after a sign-out.
   */
  private generation = 0;
  private readonly listeners = new Set<() => void>();
  /** See `SessionState.account`; `known` is false before the first sign-in and after a sign-out. */
  private account = 0;
  private accountEmail: string | undefined;
  private known = false;

  constructor(
    private readonly mre: MreAuthenticator,
    private readonly now: () => number = Date.now,
  ) {}

  readonly getState = (): SessionState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** At start: reuse the MRE session of the refresh cookie, if there is one. */
  async start(): Promise<void> {
    this.set({ status: 'checking' });
    const generation = this.generation;
    try {
      const token = await this.mre.refresh();
      if (generation !== this.generation) return;
      if (token === undefined) this.set({ status: 'signedOut', expired: false });
      else this.signedIn(token, undefined);
    } catch {
      if (generation === this.generation) this.set({ status: 'unavailable' });
    }
  }

  /** Rejects with a `SignInError`; the state stays signed out then. */
  async signIn(email: string, password: string): Promise<void> {
    const token = await this.mre.signIn(email, password);
    this.generation += 1;
    this.epoch += 1;
    this.signedIn(token, undefined);
  }

  /**
   * Ends the session at once in memory, then in MRE. A refresh already on its way is awaited first: its answer may set a
   * new refresh cookie, and only a sign-out after it clears that cookie. Its result is discarded (generation).
   */
  async signOut(): Promise<void> {
    this.generation += 1;
    this.token = undefined;
    this.known = false;
    this.set({ status: 'signedOut', expired: false });
    await this.pending?.catch(() => undefined);
    await this.mre.signOut();
  }

  async accessToken(): Promise<string> {
    if (this.state.status !== 'signedIn' || this.token === undefined) throw sessionExpired();
    if (this.now() < this.token.renewAt) return this.token.value;
    return this.renew();
  }

  renew(): Promise<string> {
    if (this.state.status !== 'signedIn') return Promise.reject(sessionExpired());
    const generation = this.generation;
    this.pending ??= this.mre
      .refresh()
      .then((token) => {
        if (generation !== this.generation) throw sessionExpired();
        if (token === undefined) {
          this.expire();
          throw sessionExpired();
        }
        this.signedIn(token, new Date(this.now()), true);
        return token;
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }

  expire(): void {
    this.generation += 1;
    this.token = undefined;
    this.set({ status: 'signedOut', expired: true });
  }

  /**
   * A renewal that returns another account (§47.3 rule 5) ends the page: a new epoch (the cache is cleared as on any new
   * session, ui-guide.md §7.3) and a new account count (the page is discarded). Without a comparison it would show the
   * earlier account's page and drafts to the other one.
   */
  private signedIn(token: string, renewedAt: Date | undefined, renewal = false): void {
    const { exp, email } = readTokenClaims(token);
    if (this.known && !sameAccount(this.accountEmail, email)) {
      this.account += 1;
      if (renewal) this.epoch += 1;
    }
    this.known = true;
    this.accountEmail = email;
    const expiresAt = exp === undefined ? this.now() + FALLBACK_LIFETIME_MS : exp * 1000;
    this.token = { value: token, renewAt: expiresAt - RENEW_MARGIN_MS };
    this.set({ status: 'signedIn', email, epoch: this.epoch, account: this.account, renewedAt });
  }

  private set(state: SessionState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
