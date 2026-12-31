import { recordedAfter, type ChangeKind, type RawChange } from './attribution-rule.js';

/**
 * A use statement as an input of `ATTRIBUTION_INPUT_CHANGED` (api-design.md §58ZA "Routes", decided question 11: „it
 * raises `ATTRIBUTION_INPUT_CHANGED` in that year by §58E's rule (a filed year may be affected)“). Each `CREATED` and
 * `VOIDED` AuditRecord of a statement of the PropertyReference and `year` is a change judged alone by §58E's 31-December
 * rule: flagged in `year` when the record was made after its 31 December (Europe/Berlin). A statement moves no item
 * into or out of a year, so the change has no items; it is acknowledged by its fingerprint as every change (§58E Part 2).
 */

/** One `UseStatement` AuditRecord of a statement of the PropertyReference and `year`. */
export interface UseStatementRecord {
  readonly statementId: string;
  readonly auditRecordId: string;
  readonly action: 'CREATED' | 'VOIDED';
  /** The record's `occurred_at`. */
  readonly occurredAt: Date;
}

/** The changes of `year` from its statements' records (the records passed are those of `year`'s statements only). */
export function useStatementChanges(records: readonly UseStatementRecord[], year: number): RawChange[] {
  return records
    .filter((r) => recordedAfter(r.occurredAt, year))
    .map((r) => ({
      kind: (r.action === 'CREATED' ? 'USE_STATEMENT_CREATED' : 'USE_STATEMENT_VOIDED') satisfies ChangeKind,
      entityType: 'UseStatement',
      entityId: r.statementId,
      auditRecordId: r.auditRecordId,
      amendedAt: r.occurredAt,
      keys: { useStatementId: r.statementId, taxYear: year },
      items: [],
    }));
}
