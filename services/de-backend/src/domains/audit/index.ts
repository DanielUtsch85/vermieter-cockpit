/**
 * Audit domain: the retention and pseudonymisation of personal values in AuditRecords (VC-X-24, api-design.md §58U).
 * See docs/development/coding-guidelines.md §3.
 */
export {
  AUDIT_CONTACT_YEARS,
  AUDIT_FIELD_CLASSES,
  AUDIT_HOLD_RELEASED_ACTION,
  AUDIT_HOLD_SET_ACTION,
  AUDIT_HOLD_YEARS,
  AUDIT_MARKER,
  AUDIT_MARKER_PATTERN,
  AUDIT_PERSONAL_FIELDS,
  AUDIT_PSEUDONYMISABLE_ACTION,
  AUDIT_PSEUDONYMISABLE_ENTITY_TYPES,
  AUDIT_PSEUDONYMISED_ACTION,
  AUDIT_RETENTION_YEARS,
  AUDIT_VALUE_CLASSES,
  AUDIT_VALUES_ERASED_ACTION,
  auditClassDueFrom,
  auditContactDueFrom,
  auditDueFrom,
  auditRetentionCutoff,
  auditRetentionEndsOn,
  berlinStartOfYear,
  berlinYear,
  eraseAuditMetadata,
  isAuditClassDue,
  isAuditContactDue,
  isAuditRecordDue,
  pseudonymiseAuditMetadata,
} from './personal-fields.js';
export type { AuditValueClass, PseudonymisedMetadata } from './personal-fields.js';
