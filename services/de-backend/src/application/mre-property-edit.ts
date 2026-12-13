import {
  MRE_PROPERTY_ETAG,
  amendFingerprint,
  amendmentWrite,
  cacheObservation,
  changedFields,
  holdsAmendment,
  mrePropertyETag,
  type MreEditableProperty,
  type MrePropertyAmendResult,
  type MrePropertyAmendStore,
  type MrePropertyAmendment,
} from '../domains/property-reference/index.js';
import type { Fingerprinter } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, MreUnavailableError } from './errors.js';
import { MrePropertyNotFoundError } from './link-property-reference.js';

/**
 * Editing an MRE property through the DE backend (api-design.md §37.11, VC-X-98, VC-X-91): the read state with its `ETag`
 * (rule 4) and the amend command (rule 5). Every MRE call carries the caller's own token and Realm; the browser never
 * writes to MRE (rule 1).
 */

/**
 * One property's editable fields from the Realm's list `GET /properties`, with the caller's own MRE credentials; undefined
 * when the list has no such property. Throws AccessError when MRE refuses the caller, MreUnavailableError when MRE cannot
 * be asked.
 */
export type MreEditablePropertyReader = (authorizationHeader: string, mreRealmId: string, mrePropertyId: string) => Promise<MreEditableProperty | undefined>;

/**
 * `PATCH /properties/:id` with the caller's own MRE credentials (rule 3). Throws AccessError when MRE refuses the caller;
 * every other outcome is a result, since a PATCH without an answer may still have been saved.
 */
export type MrePropertyWriter = (
  authorizationHeader: string,
  mreRealmId: string,
  mrePropertyId: string,
  write: MrePropertyAmendment,
) => Promise<
  { readonly kind: 'ANSWERED'; readonly property: MreEditableProperty } | { readonly kind: 'NO_ANSWER' } | { readonly kind: 'REFUSED'; readonly status: number }
>;

/** `If-Match` named no tag equal to the state read (→ 412 VERSION_CONFLICT with the current tag and state, rule 5 step 6). */
export class MrePropertyChangedError extends Error {
  override readonly name = 'MrePropertyChangedError';

  constructor(
    readonly currentETag: string,
    readonly current: MreEditableProperty,
  ) {
    super('The MRE property changed since the state given in If-Match');
  }
}

/** The PATCH did not take effect, as far as DE can tell (→ 503 EXTERNAL_SYSTEM_ERROR, rule 5 step 8); nothing recorded. */
export class MreWriteFailedError extends Error {
  override readonly name = 'MreWriteFailedError';

  constructor(readonly reason: 'MRE_WRITE_REFUSED' | 'MRE_UNAVAILABLE') {
    super(`The write to MRE did not take effect (${reason})`);
  }
}

export type GetMreProperty = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly mrePropertyId: string;
}) => Promise<MrePropertyAmendResult>;

/** Rule 4: the editable state of one property of the Realm and its `ETag`. */
export function getMreProperty(deps: { readonly readProperty: MreEditablePropertyReader; readonly fingerprinter: Fingerprinter }): GetMreProperty {
  return async ({ principal, authorizationHeader, mrePropertyId }) => {
    const state = await deps.readProperty(authorizationHeader, principal.mreRealmId, mrePropertyId);
    if (state === undefined) throw new MrePropertyNotFoundError(principal.mreRealmId, mrePropertyId);
    return { state, etag: mrePropertyETag(state, deps.fingerprinter) };
  };
}

export type AmendMreProperty = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly mrePropertyId: string;
  readonly idempotencyKey: string;
  /** The strong tags of `If-Match`; a tag that is not an `mp-` tag never matches. */
  readonly ifMatch: readonly string[];
  readonly amendment: MrePropertyAmendment;
}) => Promise<MrePropertyAmendResult & { readonly replayed: boolean }>;

/**
 * Rule 5, steps 3 to 9: replay → read → no-op → `If-Match` → write → verify → record. No database transaction is open
 * during an MRE call, and nothing is claimed before it: a crash after the PATCH leaves no key, and the retry with the same
 * key finds the values in MRE (the no-op) and records that answer, so MRE sees one PATCH.
 */
export function amendMreProperty(deps: {
  readonly store: MrePropertyAmendStore;
  readonly readProperty: MreEditablePropertyReader;
  readonly writeProperty: MrePropertyWriter;
  readonly fingerprinter: Fingerprinter;
  readonly now?: () => Date;
}): AmendMreProperty {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, authorizationHeader, mrePropertyId, idempotencyKey, ifMatch, amendment }) => {
    const realm = principal.mreRealmId;
    const fingerprint = amendFingerprint(mrePropertyId, amendment);
    const conflict = () => new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');

    // 3. Idempotent replay, without an MRE call.
    const seen = await deps.store.peek(realm, idempotencyKey, fingerprint);
    if (seen?.kind === 'CONFLICT') throw conflict();
    if (seen?.kind === 'REPLAY') return { ...seen.result, replayed: true };

    // 4. Read; the observation for the cache step starts before it (the conservative order of `planRefresh`).
    const observedAt = now();
    const read = await deps.readProperty(authorizationHeader, realm, mrePropertyId);
    if (read === undefined) throw new MrePropertyNotFoundError(realm, mrePropertyId);

    const record = async (after: MreEditableProperty, changed: boolean) => {
      const result: MrePropertyAmendResult = { state: after, etag: mrePropertyETag(after, deps.fingerprinter) };
      const fields = changedFields(read, amendment);
      const outcome = await deps.store.record({
        mreRealmId: realm,
        key: idempotencyKey,
        fingerprint,
        result,
        ...(changed ? { change: { fields, typeBefore: read.type, typeAfter: after.type } } : {}),
        observation: cacheObservation(after, observedAt),
        actor: { actorType: 'USER', actorId: principal.email },
      });
      if (outcome.kind === 'CONFLICT') throw conflict();
      // A concurrent request with the same key recorded first: its answer is this one's (edge case 8).
      if (outcome.kind === 'REPLAY') return { ...outcome.result, replayed: true };
      return { ...result, replayed: false };
    };

    // 5. No-op: the desired state is there already, whatever If-Match says (§16.1's 2xx exception).
    if (holdsAmendment(read, amendment)) return record(read, false);

    // 6. If-Match against the state read.
    const current = mrePropertyETag(read, deps.fingerprinter);
    if (!ifMatch.some((tag) => MRE_PROPERTY_ETAG.test(tag) && tag === current)) throw new MrePropertyChangedError(current, read);

    // 7. Write only the fields that differ, `address` whole (rule 3).
    const result = await deps.writeProperty(authorizationHeader, realm, mrePropertyId, amendmentWrite(read, amendment));

    // 8. Verify the answer; without one, or on a mismatch, read once more.
    if (result.kind === 'ANSWERED' && holdsAmendment(result.property, amendment)) return record(result.property, true);
    const reason = result.kind === 'NO_ANSWER' ? 'MRE_UNAVAILABLE' : 'MRE_WRITE_REFUSED';
    let again: MreEditableProperty | undefined;
    try {
      again = await deps.readProperty(authorizationHeader, realm, mrePropertyId);
    } catch (error) {
      if (error instanceof MreUnavailableError) throw new MreWriteFailedError(reason);
      throw error;
    }
    if (again === undefined || !holdsAmendment(again, amendment)) throw new MreWriteFailedError(reason);
    // The PATCH reached MRE; only its answer was lost or unreadable.
    return record(again, true);
  };
}
