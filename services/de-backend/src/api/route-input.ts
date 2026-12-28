import type { Request, Response } from 'express';
import type { z } from 'zod';
import { readId } from './acquisitions.js';
import { NO_QUERY, pathParam, readBody, readIdempotencyKey, readIfMatch, readQuery, refuseQuery, sendValidationError } from './validation.js';

/**
 * What a route reads before its command (#627, backlog VC-X-144): the query (default: none), a path id, `If-Match`,
 * `Idempotency-Key` and the JSON body, each only if the route names it. The keys avoid the names `query` and `body`,
 * which the lint rule of §58W/§58X keeps for `readQuery` and `readBody`.
 */
export interface RouteInputSpec {
  readonly querySchema?: z.ZodType;
  /** The name of the path parameter, also the `field` of its `INVALID_FORMAT`. */
  readonly id?: string;
  readonly ifMatch?: true;
  readonly idempotency?: true;
  readonly bodySchema?: z.ZodType;
}

export interface RouteInput<S extends RouteInputSpec> {
  readonly queryData: S['querySchema'] extends z.ZodType ? z.output<S['querySchema']> : Record<string, never>;
  readonly id: S['id'] extends string ? string : undefined;
  /** Spread into the command: `expectedVersions` only when `If-Match` named versions. */
  readonly expected: { readonly expectedVersions?: readonly number[] };
  /** Spread into the command: `idempotencyKey` only when the header was sent. */
  readonly idempotency: { readonly idempotencyKey?: string };
  readonly bodyData: S['bodySchema'] extends z.ZodType ? z.output<S['bodySchema']> : undefined;
}

/**
 * The route preamble, in the one order every route of `api/loans.ts` used before (and the tests of error answers pin):
 * the query is read first, so a path or header error carries its errors beside it (§58W rule 5); then the path id,
 * `If-Match`, `Idempotency-Key`; then a refused query; then the body. Each refusal is answered here (`400`), and the
 * route returns on `undefined`.
 */
export function readRouteInput<const S extends RouteInputSpec>(req: Request, res: Response, spec: S): RouteInput<S> | undefined {
  const query = readQuery(spec.querySchema ?? NO_QUERY, req);
  let id: string | undefined;
  if (spec.id !== undefined) {
    id = readId(pathParam(req, spec.id), spec.id, res);
    if (id === undefined) return undefined;
  }
  let expected: RouteInput<S>['expected'] = {};
  if (spec.ifMatch === true) {
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return undefined;
    if (ifMatch.versions !== undefined) expected = { expectedVersions: ifMatch.versions };
  }
  let idempotency: RouteInput<S>['idempotency'] = {};
  if (spec.idempotency === true) {
    const key = readIdempotencyKey(req, res);
    if (key === undefined) return undefined;
    if (key.key !== undefined) idempotency = { idempotencyKey: key.key };
  }
  if (refuseQuery(res, query)) return undefined;
  let bodyData: unknown;
  if (spec.bodySchema !== undefined) {
    const parsed = readBody(spec.bodySchema, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return undefined;
    }
    bodyData = parsed.data;
  }
  // The one place the spec's types meet the values read above; each value was read by the reader its key names.
  return { queryData: query.data, id, expected, idempotency, bodyData } as RouteInput<S>;
}
