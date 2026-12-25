import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { RealmPrincipal } from '../application/index.js';

/**
 * Request logging and the request id (api-design.md §93A rules 1–5 and 8, VC-X-10; Entscheidung des Projektinhabers,
 * 2026-12-25): one JSON line per request, written through an injected `write` (stdout in `main.ts`), never a file. A line
 * holds no body, no query, no header, no token and no client address: only the keys of rule 1, the address as the tag of
 * rule 10 (`clientKey`). Plain TypeScript, no dependency (rule 13).
 */
export interface RequestLogOptions {
  /** One finished line, without its newline. */
  readonly write: (line: string) => void;
  /** The tag of a client address (rule 10): never the address itself. */
  readonly clientKey: (address: string) => string;
  /** `DE_TRUSTED_PROXY` (rule 8): the one address whose last `X-Forwarded-For` entry is believed. */
  readonly trustedProxy?: string | undefined;
  readonly now?: () => number;
  readonly newRequestId?: () => string;
}

/** What the middleware keeps per request for the limiter and the error lines (`res.locals`). */
export interface RequestContext {
  readonly requestId: string;
  /** The client address of rule 8; used in memory only, never written. */
  readonly clientAddress: string;
  readonly now: () => number;
  /** Writes one more line of this request (`ts`, `level`, `msg`, `requestId`, then `fields`). */
  readonly event: (level: LogLevel, msg: string, fields?: Readonly<Record<string, unknown>>) => void;
}

export type LogLevel = 'info' | 'warn' | 'error';

const CONTEXT = 'requestContext';
const MAX_PATH = 200;

/** A process line of rule 5: `{ ts, level, msg }`, the text as before in `msg`. */
export function processLine(level: LogLevel, msg: string, now: number = Date.now()): string {
  return JSON.stringify({ ts: new Date(now).toISOString(), level, msg });
}

/** An IPv4-mapped IPv6 address counts as the IPv4 address (rule 8). */
export function normalizeAddress(address: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  return mapped?.[1] ?? address;
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const IPV6 = /^[0-9a-f:.]+$/i;
const isAddress = (value: string) => IPV4.test(value) || (value.includes(':') && IPV6.test(value));

/**
 * Rule 8: the socket address, unless it is the trusted proxy; then the last `X-Forwarded-For` entry (the one Caddy
 * appended), falling back to the socket address when that entry is missing or not an address.
 */
export function clientAddressOf(socketAddress: string | undefined, forwardedFor: string | string[] | undefined, trustedProxy?: string): string {
  const socket = normalizeAddress(socketAddress ?? '');
  if (trustedProxy === undefined || socket !== normalizeAddress(trustedProxy)) return socket;
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor;
  const last = header?.split(',').at(-1)?.trim() ?? '';
  return isAddress(last) ? normalizeAddress(last) : socket;
}

/** The path as received without query string and fragment, at most 200 characters (rule 1). */
export function loggedPath(originalUrl: string): string {
  const path = originalUrl.split(/[?#]/, 1)[0] ?? '';
  return path.length > MAX_PATH ? `${path.slice(0, MAX_PATH - 1)}…` : path;
}

/** The middleware right after `noStore`: the request id header and the one line written when the answer is done. */
export function requestLog(options: RequestLogOptions): RequestHandler {
  const now = options.now ?? Date.now;
  const newRequestId = options.newRequestId ?? (() => globalThis.crypto.randomUUID());
  return (req: Request, res: Response, next: NextFunction) => {
    const arrived = now();
    // Rule 3: always our own id; an incoming X-Request-Id is never read.
    const requestId = newRequestId();
    const clientAddress = clientAddressOf(req.socket.remoteAddress, req.headers['x-forwarded-for'], options.trustedProxy);
    const clientKey = options.clientKey(clientAddress);
    const line = (record: Record<string, unknown>) => options.write(JSON.stringify(record));
    const context: RequestContext = {
      requestId,
      clientAddress,
      now,
      event: (level, msg, fields = {}) => line({ ts: new Date(now()).toISOString(), level, msg, requestId, ...fields }),
    };
    res.locals[CONTEXT] = context;
    res.setHeader('X-Request-Id', requestId);

    let written = false;
    const done = (status: number) => {
      if (written) return;
      written = true;
      const principal = res.locals['principal'] as RealmPrincipal | undefined;
      line({
        ts: new Date(arrived).toISOString(),
        level: status >= 500 ? 'error' : 'info',
        msg: 'request',
        requestId,
        method: req.method,
        path: loggedPath(req.originalUrl),
        status,
        durationMs: Math.max(0, Math.round(now() - arrived)),
        realmId: principal?.mreRealmId ?? null,
        clientKey,
      });
    };
    res.on('finish', () => done(res.statusCode));
    // A connection that ended first: the status already sent (an export broken off, §58S) or 0 (edge cases 7 and 10).
    res.on('close', () => done(res.headersSent ? res.statusCode : 0));
    next();
  };
}

export function requestContextOf(res: Response): RequestContext | undefined {
  return res.locals[CONTEXT] as RequestContext | undefined;
}

/** The stack frames only, never the first line with the message (rule 4). */
function stackFrames(error: unknown): string[] {
  const stack = (error as { stack?: unknown } | null)?.stack;
  if (typeof stack !== 'string') return [];
  return stack
    .split('\n')
    .filter((l) => /^\s+at /.test(l))
    .map((l) => l.trim());
}

/**
 * Rule 4: the error line of a `500` (and of an export broken off after its first byte): its name, a string `code`
 * (SQLSTATE or Node) and the frames. Never `message`, never `detail`, `where`, `hint` or any other field.
 */
export function logUnhandled(res: Response, error: unknown): void {
  const name = typeof error === 'object' && error !== null ? (error.constructor?.name ?? 'Object') : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  requestContextOf(res)?.event('error', 'unhandled error', {
    name,
    code: typeof code === 'string' ? code : null,
    stack: stackFrames(error),
  });
}
