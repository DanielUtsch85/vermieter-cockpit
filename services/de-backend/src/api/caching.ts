import type { RequestHandler } from 'express';

/**
 * Caching of the DE API (api-design.md §16.2, VC-X-126; Entscheidung des Projektinhabers, 2026-12-23 and 2026-12-24).
 *
 * Every answer is personal data, so no browser or proxy may keep it: `Cache-Control: no-store` on every answer of the
 * app, set before any route runs, so an answer that fails early (a `401`, a routing `404`, a parse error) carries it too.
 */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/**
 * No `304 Not Modified` under `/api/v1`: Express's `res.send` turns a `200` into a `304` when `req.fresh` is true, also
 * for the version `ETag` of §16.1, whose answer may carry fields that change without a new version (§16.2, R1–R9).
 * Shadowing the getter makes every `GET` and `HEAD` unconditional; the `ETag` header is still set and sent, and the
 * request's headers stay as they came (question 2: not deleted).
 */
export const unconditionalReads: RequestHandler = (req, _res, next) => {
  Object.defineProperty(req, 'fresh', { value: false, configurable: true });
  next();
};
