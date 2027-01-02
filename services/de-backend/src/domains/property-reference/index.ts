/**
 * PropertyReference: DE reference to an MRE-owned Property (data-model.md §9,
 * api-design.md §22–23). Owned by the MRE integration domain; the MRE client
 * itself stays in integrations/mre.
 */
export { EXTERNAL_REFERENCE_STATES, MRE_OBJECT_ID, isMreObjectId, planRefresh } from './property-reference.js';
export { referenceRefused } from './property-reference-refusals.js';
export type { PropertyReferenceRefusal, PropertyReferenceRefused, PropertyReferenceResult } from './property-reference-refusals.js';
export type {
  CachedAddress,
  CachedPropertyData,
  ExternalReferenceState,
  LinkOutcome,
  MreObservation,
  NewPropertyReference,
  PropertyReference,
  PropertyReferenceFilter,
  PropertyReferenceId,
  PropertyReferencePage,
  PropertyReferenceRepository,
  RefreshAction,
  RefreshOutcome,
  RefreshPlan,
} from './property-reference.js';
export {
  AMENDABLE_FIELDS,
  MRE_ADDRESS_KEYS,
  MRE_PROPERTY_ETAG,
  MRE_PROPERTY_TYPES,
  amendFingerprint,
  amendmentWrite,
  cacheObservation,
  changedFields,
  holdsAmendment,
  mrePropertyETag,
} from './mre-property-edit.js';
export type {
  AmendableField,
  MreAddressLines,
  MreEditableProperty,
  MrePropertyAmendKey,
  MrePropertyAmendRecord,
  MrePropertyAmendResult,
  MrePropertyAmendStore,
  MrePropertyAmendment,
  MrePropertyType,
} from './mre-property-edit.js';
