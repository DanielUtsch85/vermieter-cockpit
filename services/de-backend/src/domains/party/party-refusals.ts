import type { VersionConflict } from '../../shared/index.js';
import type { PartyType, TypeSpecificField } from './party.js';

/**
 * Why a Party command or read is refused (VC-X-142, issue #624 step 2, Party area): a value, not an error class. The
 * domain plan and the repository produce it; `application/parties.ts` passes it on unchanged; only the API's table
 * (`api/error-answers/parties.ts`) turns a `reason` into an HTTP answer. `details` may carry more than the answer sends
 * (e.g. `partyType` on `NOT_ALLOWED_FOR_TYPE`); the table decides what goes on the wire.
 */
export type PartyRefusal =
  /** Unknown or of another Realm alike, so existence does not leak. */
  | { readonly reason: 'PARTY_NOT_FOUND'; readonly details: { readonly partyId: string } }
  /** Fields of the other `partyType`, on create or amend. */
  | { readonly reason: 'NOT_ALLOWED_FOR_TYPE'; readonly details: { readonly partyType: PartyType; readonly fields: readonly TypeSpecificField[] } }
  | { readonly reason: 'IDEMPOTENCY_CONFLICT'; readonly details: Record<string, never> }
  | { readonly reason: 'VERSION_CONFLICT'; readonly details: { readonly expectedVersions: readonly number[]; readonly currentVersion: number } }
  /** `deactivate` of an `ACTIVE` Party that a row of its Realm refers to (§19.2 rule 2): nothing changes. */
  | { readonly reason: 'PARTY_IN_USE'; readonly details: { readonly partyId: string } };

/** What a Party use case answers: its value, or the refusal. */
export type PartyResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: PartyRefusal };

/** A plan's or repository outcome's refusal. */
export interface PartyRefused {
  readonly kind: 'REFUSED';
  readonly refusal: PartyRefusal;
}

export const refused = (refusal: PartyRefusal): PartyRefused => ({ kind: 'REFUSED', refusal });

/** `checkVersion`'s conflict as a Party refusal. */
export const versionRefused = (conflict: VersionConflict): PartyRefused =>
  refused({ reason: 'VERSION_CONFLICT', details: { expectedVersions: conflict.expectedVersions, currentVersion: conflict.currentVersion } });
