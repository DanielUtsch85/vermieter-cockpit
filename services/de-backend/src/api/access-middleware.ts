import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AccessError, assertDeAccess, type PrincipalVerifier, type RealmPrincipal } from '../application/index.js';
import { sendAccessError } from './errors.js';

/**
 * Guards every DE business endpoint (VC-0-08): the caller must present a valid
 * MRE landlord token (`Authorization: Bearer …`) and the Realm in the
 * `organizationid` header (same header as the MRE landlord API, API-OPEN-002),
 * must be a member of that Realm, and must hold a role with DE access.
 *
 * On success the principal is available as `res.locals.principal`; routes read it with `principalOf`.
 */

export function requireDeAccess(verify: PrincipalVerifier): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const realmHeader = req.headers['organizationid'];
    const mreRealmId = typeof realmHeader === 'string' ? realmHeader : undefined;
    verify(req.headers.authorization, mreRealmId)
      .then((principal) => {
        assertDeAccess(principal);
        res.locals['principal'] = principal satisfies RealmPrincipal;
        next();
      })
      .catch((error: unknown) => {
        // §93A rule 6 (a): the outcome that counts as a failed sign-in, for the rate limit only (never in the body).
        const failure = signInFailure(error);
        if (failure !== undefined) res.locals[SIGN_IN_FAILURE] = failure;
        // Anything that is not a recognised access outcome fails closed as 503.
        sendAccessError(res, error instanceof AccessError ? error.code : 'AUTH_UNAVAILABLE');
      });
  };
}

/** Where `requireDeAccess` leaves a failed sign-in for the rate limit (api-design.md §93A rule 6 (a)). */
export const SIGN_IN_FAILURE = 'signInFailure';

/** A `401`, or the `403` of a foreign Realm (Entscheidung des Projektinhabers, 2026-12-25, question 2); nothing else. */
export type SignInFailure = 'UNAUTHENTICATED' | 'FOREIGN_REALM';

function signInFailure(error: unknown): SignInFailure | undefined {
  if (!(error instanceof AccessError)) return undefined;
  if (error.code === 'UNAUTHENTICATED') return 'UNAUTHENTICATED';
  return error.code === 'FORBIDDEN' && error.reason === 'FOREIGN_REALM' ? 'FOREIGN_REALM' : undefined;
}

/** The principal `requireDeAccess` stored for this request; only called behind that middleware. */
export function principalOf(res: Response): RealmPrincipal {
  return res.locals['principal'] as RealmPrincipal;
}
