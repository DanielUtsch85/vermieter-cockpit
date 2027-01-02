import type { VersionConflict } from '../../shared/index.js';

/**
 * Why a Party external reference command or read is refused (VC-X-142, issue #624 step 2, external references area): a
 * value, not an error class. The domain plan (`planClaim`) and the repository produce it, or
 * `application/party-external-references.ts` for the read and the MRE lookup; the application passes it on unchanged;
 * only the API's table (`api/error-answers/party-external-references.ts`) turns a `reason` into an HTTP answer. Its own
 * type beside `PartyRefusal`, because these routes are their own route file with their own table. `details` may carry
 * more than the answer sends; the table decides what goes on the wire.
 *
 * Not refusals here: another Realm in the body (`AccessError`, the access check every module shares) and a claim that
 * lost every attempt (`CONTENDED`, thrown as `ConcurrentUpdateError` after the commit, a retry signal).
 */
export type ExternalReferenceRefusal =
  /** Unknown or of another Realm alike, so existence does not leak. */
  | { readonly reason: 'PARTY_NOT_FOUND'; readonly details: { readonly partyId: string } }
  /** Another Party holds the key in an active reference; `partyId` is the holder (§20.1 step 3). */
  | { readonly reason: 'REFERENCE_IN_USE'; readonly details: { readonly partyId: string } }
  /** No new reference for an INACTIVE Party (P2-D1, §20.1 step 4). */
  | { readonly reason: 'PARTY_INACTIVE'; readonly details: { readonly partyId: string } }
  /** MRE does not list the Tenant in the Realm, asked with the caller's own credentials (§20.1). */
  | { readonly reason: 'MRE_TENANT_NOT_FOUND'; readonly details: { readonly externalId: string } }
  /** Unknown, of another Party or of another Realm alike. */
  | { readonly reason: 'EXTERNAL_REFERENCE_NOT_FOUND'; readonly details: { readonly externalReferenceId: string } }
  | { readonly reason: 'VERSION_CONFLICT'; readonly details: { readonly expectedVersions: readonly number[]; readonly currentVersion: number } };

/** What an external reference use case answers: its value, or the refusal. */
export type ExternalReferenceResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: ExternalReferenceRefusal };

/** A plan's or repository outcome's refusal. */
export interface ExternalReferenceRefused {
  readonly kind: 'REFUSED';
  readonly refusal: ExternalReferenceRefusal;
}

export const referenceRefused = (refusal: ExternalReferenceRefusal): ExternalReferenceRefused => ({ kind: 'REFUSED', refusal });

/** `checkVersion`'s conflict as an external reference refusal. */
export const referenceVersionRefused = (conflict: VersionConflict): ExternalReferenceRefused =>
  referenceRefused({ reason: 'VERSION_CONFLICT', details: { expectedVersions: conflict.expectedVersions, currentVersion: conflict.currentVersion } });
