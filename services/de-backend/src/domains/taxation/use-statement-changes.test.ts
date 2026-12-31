import { describe, expect, it } from 'vitest';
import { RuleRegistry } from '../../shared/index.js';
import { attributionChanges, USE_STATEMENT_CHANGE_KINDS, type AttributionInput } from './attribution-changes.js';
import { CHANGE_KINDS } from './attribution-rule.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { planAcknowledgement } from './tax-statements.js';
import { useStatementChanges, type UseStatementRecord } from './use-statement-changes.js';

/**
 * §58ZA "Routes" (VC-X-134; decided question 11): a use statement created or voided after 31 December of its year raises
 * `ATTRIBUTION_INPUT_CHANGED` there by §58E's rule, without items, acknowledged by its fingerprint. Synthetic ids only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const PR = '0000e5e5-0000-4000-8000-0000000000aa';
const S1 = '0000e5e5-0000-4000-8000-000000000101';
const S2 = '0000e5e5-0000-4000-8000-000000000102';
const record = (statementId: string, auditRecordId: string, action: UseStatementRecord['action'], at: string): UseStatementRecord => ({
  statementId,
  auditRecordId,
  action,
  occurredAt: new Date(at),
});
const changesOf = (records: readonly UseStatementRecord[], year = 2027) => {
  const input: AttributionInput = { references: [], candidates: [], useStatements: records };
  return attributionChanges(input, year, TAX_RULES, { propertyReferenceId: PR, fingerprinter }).changes;
};

describe('a use statement changed after its year (§58ZA, decided question 11)', () => {
  it('inside the year no change; after 31 December (Europe/Berlin) one change per record, kind by action, no items', () => {
    expect(changesOf([record(S1, 'a-1', 'CREATED', '2027-06-01T10:00:00Z'), record(S1, 'a-2', 'VOIDED', '2027-12-31T22:59:59Z')])).toEqual([]);
    const after = changesOf([
      record(S1, 'a-1', 'CREATED', '2027-06-01T10:00:00Z'),
      // 2027-12-31T23:00Z is 1 January 2028 in Berlin: after the year.
      record(S1, 'a-2', 'VOIDED', '2027-12-31T23:00:00Z'),
      record(S2, 'a-3', 'CREATED', '2028-02-10T09:00:00Z'),
    ]);
    expect(after.map((c) => [c.kind, c.entityType, c.entityId, c.auditRecordId, c.items])).toEqual([
      ['USE_STATEMENT_VOIDED', 'UseStatement', S1, 'a-2', []],
      ['USE_STATEMENT_CREATED', 'UseStatement', S2, 'a-3', []],
    ]);
    expect(new Set(after.map((c) => c.changeFingerprint)).size).toBe(2);
  });

  it('the change of one year only: the records passed are that year’s statements', () => {
    expect(useStatementChanges([record(S1, 'a-1', 'CREATED', '2029-01-05T09:00:00Z')], 2028).map((c) => c.keys)).toEqual([
      { useStatementId: S1, taxYear: 2028 },
    ]);
    // Counter-check: the same record judged for 2029 is inside that year.
    expect(useStatementChanges([record(S1, 'a-1', 'CREATED', '2029-01-05T09:00:00Z')], 2029)).toEqual([]);
  });

  it('acknowledged by record and fingerprint (§58E Part 2); a changed fingerprint DIFFERS; the kinds are their own list', () => {
    const [change] = changesOf([record(S2, 'a-3', 'CREATED', '2028-02-10T09:00:00Z')]);
    if (change === undefined) throw new Error('no change');
    expect(planAcknowledgement([change], { auditRecordId: 'a-3', expectedFingerprint: change.changeFingerprint }, [])).toEqual({ kind: 'CREATE', change });
    expect(planAcknowledgement([change], { auditRecordId: 'a-3', kind: 'USE_STATEMENT_CREATED', expectedFingerprint: 'f'.repeat(64) }, [])).toEqual({
      kind: 'DIFFERS',
      currentFingerprint: change.changeFingerprint,
    });
    // Outside CHANGE_KINDS, whose list the cockpit mirrors with its words (code PR 2).
    expect(USE_STATEMENT_CHANGE_KINDS.some((k) => (CHANGE_KINDS as readonly string[]).includes(k))).toBe(false);
  });
});
