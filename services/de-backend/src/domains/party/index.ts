/**
 * Party domain: the canonical shared identity of persons and organizations (data-model.md §7, ADR-009).
 * See docs/development/coding-guidelines.md §3.
 */
export {
  ORGANIZATION_FIELDS,
  PARTY_FIELDS,
  PARTY_ROLES,
  PARTY_STATUSES,
  PARTY_TYPES,
  PERSON_FIELDS,
  createFingerprint,
  fieldsNotAllowed,
  planAmend,
  partyUses,
  planDeactivate,
} from './party.js';
export type {
  AmendPartyOutcome,
  AmendPlan,
  CreatePartyOutcome,
  DeactivatePartyOutcome,
  DeactivatePlan,
  NewParty,
  Party,
  PartyChanges,
  PartyData,
  PartyField,
  PartyFilter,
  PartyId,
  PartyPage,
  PartyRepository,
  PartyRole,
  PartyStatus,
  PartyType,
  PartyUses,
  PartyWithUses,
  TypeSpecificField,
} from './party.js';
export { refused, versionRefused } from './party-refusals.js';
export type { PartyRefusal, PartyRefused, PartyResult } from './party-refusals.js';
export { referenceRefused, referenceVersionRefused } from './external-reference-refusals.js';
export type { ExternalReferenceRefusal, ExternalReferenceRefused, ExternalReferenceResult } from './external-reference-refusals.js';
export { EXTERNAL_ENTITY_TYPES, EXTERNAL_REFERENCE_STATUSES, EXTERNAL_SYSTEMS, MRE_EXTERNAL_ID, planClaim, planEnd } from './external-reference.js';
export type {
  ClaimCheck,
  ClaimOutcome,
  ClaimPlan,
  EndOutcome,
  EndPlan,
  ExternalEntityType,
  ExternalReferenceId,
  ExternalReferenceKey,
  ExternalReferencePage,
  ExternalReferenceStatus,
  ExternalSystem,
  PartyExternalReference,
  PartyExternalReferenceRepository,
} from './external-reference.js';
