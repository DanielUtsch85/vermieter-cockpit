/**
 * RentalContractReference domain (data-model.md §11, api-design.md §58A): the DE-side reference to the concrete
 * rental relationship of an MRE Tenant, with the rent's due day over time. See docs/development/coding-guidelines.md §3.
 */
export {
  MAX_EVIDENCE_REFERENCE,
  MAX_RENT_DUE_DAYS,
  changedEntries,
  changedEvidence,
  dueDayOn,
  dueDaysEvidenceRecommended,
  dueEntryOn,
  planReferenceAmend,
  referenceFingerprint,
  rentDueDaysError,
} from './reference.js';
export type {
  AmendableReferenceField,
  AmendReferenceOutcome,
  ChangedEntry,
  ChangedEvidence,
  CreateReferenceOutcome,
  NewRentalContractReference,
  ReferenceAmendPlan,
  RentDueDay,
  RentalContractReference,
  RentalContractReferenceFields,
  RentalContractReferenceId,
  RentalContractReferenceRepository,
} from './reference.js';
export {
  LEASE_CHANGES,
  MRE_LEASE_ETAG,
  applyChange,
  driftedTerms,
  editabilityOf,
  effectiveMonthOf,
  holdsChange,
  leaseChangeFingerprint,
  leaseIsComplete,
  leaseLastDay,
  mreLeaseETag,
  refuseChange,
} from './mre-tenant-lease.js';
export type {
  AffectedTerms,
  LeaseChange,
  LeaseChangeKind,
  LeaseChangeRefusal,
  LeaseEditability,
  LeaseTermSnapshot,
  MreLeaseAmendKey,
  MreLeaseAmendRecord,
  MreLeaseAmendResult,
  MreLeaseAmendStore,
  MreLeaseExpense,
  MreLeaseLine,
  MreTenantLease,
} from './mre-tenant-lease.js';
export type { MreLeaseDrift, MreLeaseDriftCheckOutcome, MreLeaseDriftCheckResult, MreLeaseDriftPage, MreLeaseDriftStore } from './mre-lease-drift.js';
