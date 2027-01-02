import type {
  PropertyReference,
  PropertyReferenceFilter,
  PropertyReferencePage,
  PropertyReferenceRepository,
  PropertyReferenceResult,
} from '../domains/property-reference/index.js';
import type { RealmPrincipal } from './access.js';

/**
 * PropertyReference reads (api-design.md §23.3). Both answer from DE's cached display data and never call MRE;
 * current values come from `refresh` (§23.2). An unknown or foreign reference is the value `PROPERTY_REFERENCE_NOT_FOUND`
 * (VC-X-142), answered by `api/error-answers/property-references.ts`.
 */

export type GetPropertyReference = (input: {
  readonly principal: RealmPrincipal;
  readonly propertyReferenceId: string;
}) => Promise<PropertyReferenceResult<PropertyReference>>;

export function getPropertyReference(deps: { readonly repository: PropertyReferenceRepository }): GetPropertyReference {
  return async ({ principal, propertyReferenceId }) => {
    const reference = await deps.repository.findById(propertyReferenceId, principal.mreRealmId);
    // Unknown and other-Realm references look the same, so existence does not leak.
    if (reference === undefined) return { ok: false, refusal: { reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId } } };
    return { ok: true, value: reference };
  };
}

export type ListPropertyReferences = (input: {
  readonly principal: RealmPrincipal;
  readonly filter: PropertyReferenceFilter;
  readonly page: { readonly page: number; readonly pageSize: number };
}) => Promise<PropertyReferencePage>;

export function listPropertyReferences(deps: { readonly repository: PropertyReferenceRepository }): ListPropertyReferences {
  return ({ principal, filter, page }) => deps.repository.list(principal.mreRealmId, filter, page);
}
