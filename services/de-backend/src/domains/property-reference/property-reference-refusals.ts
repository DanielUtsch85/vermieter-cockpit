/**
 * Why a PropertyReference command or read is refused (VC-X-142, issue #624 step 2, PropertyReference area): a value,
 * not an error class. The repository produces it for the refresh under the row lock, the application
 * (`application/link-property-reference.ts`, `refresh-property-reference.ts`, `property-reference-queries.ts`) for the
 * rest; the application passes it on unchanged; only the API's table (`api/error-answers/property-references.ts`) turns
 * a `reason` into an HTTP answer. `details` may carry more than the answer sends; the table decides what goes on the
 * wire.
 *
 * `MrePropertyNotFoundError` and `PropertyReferenceNotFoundError` stay classes for the other modules that name an MRE
 * Property or a PropertyReference (the MRE property edit; ownerships, acquisitions, transactions and many more); this
 * area no longer throws them. The Realm check of the link stays `AccessError` (the shared access answer).
 */
export type PropertyReferenceRefusal =
  /** MRE does not list the Property in the Realm (api-design.md §23.1). The Realm and the id as the link got them. */
  | { readonly reason: 'MRE_PROPERTY_NOT_FOUND'; readonly details: { readonly mreRealmId: string; readonly mrePropertyId: string } }
  /** Unknown or of another Realm alike, so existence does not leak. The id as the command or read got it. */
  | { readonly reason: 'PROPERTY_REFERENCE_NOT_FOUND'; readonly details: { readonly propertyReferenceId: string } };

/** What a PropertyReference use case answers: its value, or the refusal. */
export type PropertyReferenceResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: PropertyReferenceRefusal };

/** A repository outcome's refusal. */
export interface PropertyReferenceRefused {
  readonly kind: 'REFUSED';
  readonly refusal: PropertyReferenceRefusal;
}

export const referenceRefused = (refusal: PropertyReferenceRefusal): PropertyReferenceRefused => ({ kind: 'REFUSED', refusal });
