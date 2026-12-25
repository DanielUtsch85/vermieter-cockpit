import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { SIGN_IN_FAILURE } from './access-middleware.js';
import { sendError } from './error-envelope.js';
import { requestContextOf } from './request-log.js';

/**
 * The rate limit of `/api/v1` (api-design.md §93A rules 6, 7, 10 and 11, VC-X-10; Entscheidung des Projektinhabers,
 * 2026-12-25): two limits per client address, in the memory of the one process, in front of the access guard.
 * - (a) failed sign-ins: a `401` or the `403` of a foreign Realm (question 2); 10 in a window of 5 minutes block the
 *   address until that window has passed.
 * - (b) all requests: `requestsPerMinute` (default 600) in a window of 60 s; a request answered `429` does not count.
 * Each limit is `on` or `log-only` on its own (rule 10); `log-only` decides the same but answers nothing with `429`.
 */
export type LimitMode = 'on' | 'log-only';

export interface RateLimitSettings {
  readonly signin: LimitMode;
  readonly requests: LimitMode;
  readonly requestsPerMinute: number;
}

export interface RateLimiterOptions extends RateLimitSettings {
  readonly now?: () => number;
  /** Bound per limit (rule 11); a test may lower it. */
  readonly maxEntries?: number;
}

export interface RateLimiter {
  readonly middleware: RequestHandler;
  /** Removes every entry whose window has passed (also run once a minute). */
  readonly sweep: () => void;
  /** Entries kept per limit, for the memory test (rule 11). */
  readonly size: () => { readonly signin: number; readonly requests: number };
  readonly stop: () => void;
}

/** Fixed by the decision, not configurable (rule 10). */
export const SIGNIN_FAILURES = 10;
export const SIGNIN_WINDOW_MS = 5 * 60_000;
export const REQUESTS_WINDOW_MS = 60_000;
const MAX_ENTRIES = 10_000;

interface Window {
  readonly start: number;
  count: number;
}

/** One limit's table: fixed windows per address, the oldest entry dropped first when full. */
class Windows {
  private readonly entries = new Map<string, Window>();

  constructor(
    private readonly length: number,
    private readonly max: number,
  ) {}

  /** The live window of the address, or undefined (an expired one is removed when read). */
  get(key: string, now: number): Window | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    if (now < entry.start + this.length) return entry;
    this.entries.delete(key);
    return undefined;
  }

  /** The live window, or a new one started now. */
  open(key: string, now: number): Window {
    const live = this.get(key, now);
    if (live !== undefined) return live;
    if (this.entries.size >= this.max) this.entries.delete(this.entries.keys().next().value as string);
    const entry = { start: now, count: 0 };
    this.entries.set(key, entry);
    return entry;
  }

  secondsLeft(entry: Window, now: number): number {
    return Math.max(1, Math.ceil((entry.start + this.length - now) / 1000));
  }

  sweep(now: number): void {
    for (const [key, entry] of this.entries) if (now >= entry.start + this.length) this.entries.delete(key);
  }

  get size(): number {
    return this.entries.size;
  }
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const now = options.now ?? Date.now;
  const max = options.maxEntries ?? MAX_ENTRIES;
  const failures = new Windows(SIGNIN_WINDOW_MS, max);
  const requests = new Windows(REQUESTS_WINDOW_MS, max);
  const sweep = () => {
    const t = now();
    failures.sweep(t);
    requests.sweep(t);
  };
  const timer = setInterval(sweep, 60_000);
  timer.unref();

  const middleware: RequestHandler = (_req: Request, res: Response, next: NextFunction) => {
    const context = requestContextOf(res);
    const key = context?.clientAddress ?? '';
    const t = now();
    const failed = failures.get(key, t);
    const signinBlocked = failed !== undefined && failed.count >= SIGNIN_FAILURES;
    const window = requests.open(key, t);
    const requestsBlocked = window.count >= options.requestsPerMinute;

    const answered: number[] = [];
    if (signinBlocked) {
      if (options.signin === 'on') answered.push(failures.secondsLeft(failed, t));
      else context?.event('warn', 'rate limit: would block', { limit: 'signin' });
    }
    if (requestsBlocked) {
      if (options.requests === 'on') answered.push(requests.secondsLeft(window, t));
      else context?.event('warn', 'rate limit: would block', { limit: 'requests' });
    }
    if (answered.length > 0) {
      // Rule 7: neither the limit, the count nor which limit applied is told.
      res.setHeader('Retry-After', String(Math.max(...answered)));
      sendError(res, 429, 'RATE_LIMITED', 'Too many requests.');
      return;
    }
    window.count += 1;
    // Limit (a) counts once the guard's answer is known (edge case 6).
    res.on('finish', () => {
      if (res.locals[SIGN_IN_FAILURE] === undefined) return;
      failures.open(key, now()).count += 1;
    });
    next();
  };

  return {
    middleware,
    sweep,
    size: () => ({ signin: failures.size, requests: requests.size }),
    stop: () => clearInterval(timer),
  };
}
