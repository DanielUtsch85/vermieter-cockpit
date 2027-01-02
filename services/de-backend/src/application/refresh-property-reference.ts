import type { MreObservation, PropertyReference, PropertyReferenceRepository, PropertyReferenceResult } from '../domains/property-reference/index.js';
import type { RealmPrincipal } from './access.js';
import type { MrePropertyLookup } from './link-property-reference.js';

/**
 * Refresh command (api-design.md §22, backlog VC-1-02): re-reads the linked MRE
 * Property and updates the cached, non-authoritative display data. MRE stays
 * the authority; a Property no longer listed in the Realm marks the reference
 * MISSING instead of deleting anything (workflows.md, data-model.md §9).
 *
 * MRE errors (unavailable, access refused) propagate and change nothing (§77).
 *
 * A refusal is a value (VC-X-142, #624 step 2, PropertyReference area): an
 * unknown or foreign reference answers `PROPERTY_REFERENCE_NOT_FOUND`
 * (`PropertyReferenceRefusal`), before MRE is asked, or when the repository
 * refuses under the row lock; no error class, no HTTP here
 * (`api/error-answers/property-references.ts`).
 */

/**
 * The PropertyReference is unknown or of another Realm (→ 404). Not thrown by
 * this area any more (it returns `PROPERTY_REFERENCE_NOT_FOUND`); kept for the
 * many other modules that name a PropertyReference (ownerships, acquisitions,
 * transactions, tax statements, …).
 */
export class PropertyReferenceNotFoundError extends Error {
  override readonly name = 'PropertyReferenceNotFoundError';

  constructor(readonly propertyReferenceId: string) {
    super(`PropertyReference ${propertyReferenceId} not found`);
  }
}

export interface RefreshPropertyReferenceInput {
  readonly principal: RealmPrincipal;
  /** The caller's `Authorization` header, forwarded to MRE for the lookup. */
  readonly authorizationHeader: string;
  readonly propertyReferenceId: string;
}

export interface RefreshPropertyReferenceDeps {
  readonly repository: PropertyReferenceRepository;
  readonly lookupMreProperty: MrePropertyLookup;
  readonly now?: () => Date;
}

export type RefreshPropertyReference = (input: RefreshPropertyReferenceInput) => Promise<PropertyReferenceResult<PropertyReference>>;

export function refreshPropertyReference(deps: RefreshPropertyReferenceDeps): RefreshPropertyReference {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, authorizationHeader, propertyReferenceId }) => {
    // Scoped to the verified Realm: another Realm's reference is "not found", not "forbidden".
    const current = await deps.repository.findById(propertyReferenceId, principal.mreRealmId);
    if (current === undefined) return { ok: false, refusal: { reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId } } };

    // Taken before the request: the conservative order for a slow MRE response (planRefresh).
    const observedAt = now();
    const property = await deps.lookupMreProperty(authorizationHeader, current.mreRealmId, current.mrePropertyId);
    const observation: MreObservation =
      property === undefined
        ? { kind: 'NOT_FOUND', observedAt }
        : {
            kind: 'FOUND',
            observedAt,
            displayName: property.name,
            cachedAddress: property.address,
            cachedSurface: property.surface,
          };

    const outcome = await deps.repository.refresh(current.id, current.mreRealmId, observation, { actorType: 'USER', actorId: principal.email });
    // Gone between the read and the row lock: the repository's refusal, its details with the id as this command got it
    // (the repository was asked with the stored id; the answer names the caller's, as before VC-X-142).
    if (outcome.kind === 'REFUSED') return { ok: false, refusal: { reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId } } };
    return { ok: true, value: outcome.reference };
  };
}
