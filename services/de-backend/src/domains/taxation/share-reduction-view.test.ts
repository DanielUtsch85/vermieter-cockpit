import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { yearOf } from './cash-timing.js';
import type { TaxListItem, TaxMeaning } from './classification.js';
import { distribute } from './distribution-82b.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { PARTIAL_SALE_FLAG, partialSaleChanges, type ShareReductionFact } from './share-reduction-changes.js';
import { planAcknowledgement, type TaxYearAcknowledgement } from './tax-statements.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { NOT_OWNED, buildTaxYearView, type TaxYearRead, type TaxYearView, type ViewOwnership } from './tax-year-view.js';

/**
 * VC-X-157 in the tax-year view (api-design.md §58C Amendment; Entscheidung des Projektinhabers, 2026-12-29, question 4):
 * the open year flag `DISTRIBUTION_82B_PARTIAL_SALE` in the reduction year only, `final: false` until an acknowledgement
 * of the new kind matches, the item's `reductions`, owners plus `NOT_OWNED` equal to the property per year. Synthetic
 * figures and ids only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const today = day('2029-06-30');
const PR = '0000aaaa-0000-4000-8000-0000000001a7';
const D82B = { ruleCode: 'DE_82B_DISTRIBUTION', version: 1 };
const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string];
const SOURCE = '0000bbbb-0000-4000-8000-000000000157';
const CLOSED = '0000cccc-0000-4000-8000-000000000001';
const AUDIT = '0000dddd-0000-4000-8000-000000000001';

const own = (ownershipId: string, party: string, share: [number, number], from: string, until: string | null = null): ViewOwnership => ({
  id: ownershipId,
  partyId: party,
  share: { numerator: share[0], denominator: share[1] },
  validFrom: day(from),
  validUntil: until === null ? null : day(until),
});
/** H6c: A alone, half sold to B on 01.07.2027. */
const OWNERS = [
  own(CLOSED, A, [1, 1], '2024-01-01', '2027-06-30'),
  own('0000cccc-0000-4000-8000-000000000002', A, [1, 2], '2027-07-01'),
  own('0000cccc-0000-4000-8000-000000000003', B, [1, 2], '2027-07-01'),
];
const FACT: ShareReductionFact = {
  closedOwnershipId: CLOSED,
  ownerPartyId: A,
  reductionDate: day('2027-07-01'),
  auditRecordId: AUDIT,
  recordedAt: new Date('2027-07-02T09:00:00Z'),
};

function repair(): TaxListItem {
  const bookingDate = day('2025-03-10');
  const amount = eur('20000.00');
  const { distribution, flags } = distribute({ amount, firstYear: 2025, years: 5, rule: D82B, ownerships: [] });
  const meaning: TaxMeaning = {
    splitId: SOURCE,
    sourceId: SOURCE,
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: '0000eeee-0000-4000-8000-000000000001',
    position: 1,
    bookingDate,
    direction: 'OUTFLOW',
    amount,
    financialCategoryCode: 'X',
    categoryType: 'OPERATING_EXPENSE',
    propertyReferenceId: PR,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: true,
    taxCategory: 'MAINTENANCE',
    treatment: 'DISTRIBUTED_82B',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
    classificationId: '0000ffff-0000-4000-8000-000000000001',
    taxYear: 2025,
    attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: yearOf(bookingDate), proposedYear: 2025, overridden: false },
    refund: null,
    netAmount: null,
    performance: null,
    treatmentRule: D82B,
    distribution,
    suggestion: null,
    flags: [...flags],
  };
  return { ...meaning, yearAmount: amount };
}

const readOf = (extra: Partial<TaxYearRead> = {}): TaxYearRead => ({
  propertyReferenceId: PR,
  ownerPartyFound: null,
  sources: [{ item: repair(), listed: true }],
  unattributedDeposits: [],
  ownerships: OWNERS,
  checks: [],
  attribution: { references: [], candidates: [] },
  allocatedLoanInterest: [],
  loanAllocationSets: new Map(),
  depreciation: PHASE_7_DEPRECIATION,
  shareReductions: [FACT],
  ...extra,
});
const viewOf = (read: TaxYearRead, year: number, party: string | null = null): TaxYearView => {
  const outcome = buildTaxYearView(read, { year, ownerPartyId: party, today, registry: TAX_RULES, fingerprinter });
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
};
const maintenance = (v: TaxYearView) => v.werbungskosten.lines.find((l) => l.taxCategory === 'MAINTENANCE');
const ack = (status: 'ACTIVE' | 'WITHDRAWN' = 'ACTIVE'): TaxYearAcknowledgement => {
  const [change] = partialSaleChanges([FACT], 2027, { propertyReferenceId: PR, fingerprinter });
  if (change === undefined) throw new Error('no change');
  return {
    acknowledgementId: '0000abab-0000-4000-8000-000000000001',
    propertyReferenceId: PR,
    year: 2027,
    status,
    change: {
      auditRecordId: change.auditRecordId,
      kind: change.kind,
      entityType: change.entityType,
      entityId: change.entityId,
      recordedAt: change.amendedAt,
      fingerprint: change.changeFingerprint,
      items: [],
    },
    reason: 'Kanzlei hat die Auslegung am 2028-03-01 mündlich bestätigt (synthetisch)',
    acknowledgedAt: new Date('2028-03-02T10:00:00Z'),
    acknowledgedBy: 'anna@example.com',
    withdrawnAt: null,
    withdrawnBy: null,
    withdrawReason: null,
    version: 1,
  };
};

describe('DISTRIBUTION_82B_PARTIAL_SALE in the tax-year view (VC-X-157)', () => {
  it('the flag in the reduction year only, open; the year not final; its details', () => {
    for (const year of [2025, 2026, 2028, 2029]) {
      const v = viewOf(readOf(), year);
      expect(v.flags.map((f) => f.code)).not.toContain(PARTIAL_SALE_FLAG);
    }
    const v = viewOf(readOf(), 2027);
    const flag = v.flags.find((f) => f.code === PARTIAL_SALE_FLAG);
    expect(flag?.details).toEqual([
      {
        sourceId: SOURCE,
        ownerPartyId: A,
        ownershipId: CLOSED,
        shareBefore: { numerator: 1, denominator: 1 },
        shareAfter: { numerator: 1, denominator: 2 },
        soldFraction: { numerator: 1, denominator: 2 },
        reductionDate: '2027-07-01',
        foldedAmount: { amount: '4000.00', currency: 'EUR' },
        level: 'OPEN',
        auditRecordId: AUDIT,
        recordedAt: '2027-07-02T09:00:00.000Z',
        changeFingerprint: partialSaleChanges([FACT], 2027, { propertyReferenceId: PR, fingerprinter })[0]?.changeFingerprint,
        acknowledgement: null,
      },
    ]);
    expect(v.review.final).toBe(false);
    expect(v.review.open).toContainEqual({ code: PARTIAL_SALE_FLAG, count: 1 });
  });

  it('acknowledged: informative, and the flag no longer holds the year open; withdrawn: open again', () => {
    const done = viewOf(readOf({ acknowledgements: [ack()] }), 2027);
    expect(done.review.open.map((o) => o.code)).not.toContain(PARTIAL_SALE_FLAG);
    expect(done.review.info).toContainEqual({ code: PARTIAL_SALE_FLAG, count: 1 });
    const entry = (done.flags.find((f) => f.code === PARTIAL_SALE_FLAG)?.details as { acknowledgement: unknown }[])[0];
    expect(entry?.acknowledgement).toEqual({
      acknowledgementId: '0000abab-0000-4000-8000-000000000001',
      acknowledgedAt: '2028-03-02T10:00:00.000Z',
      acknowledgedBy: 'anna@example.com',
    });
    const withdrawn = viewOf(readOf({ acknowledgements: [ack('WITHDRAWN')] }), 2027);
    expect(withdrawn.review.open).toContainEqual({ code: PARTIAL_SALE_FLAG, count: 1 });
    // A later record of the Ownership (another fingerprint) leaves the old acknowledgement stale: open.
    const later = viewOf(readOf({ acknowledgements: [ack()], shareReductions: [{ ...FACT, auditRecordId: '0000dddd-0000-4000-8000-000000000002' }] }), 2027);
    expect(later.review.open).toContainEqual({ code: PARTIAL_SALE_FLAG, count: 1 });
  });

  it('the item: lineAmount 8,000.00 in 2027 with reductions; the buyer has no part; owners plus NOT_OWNED equal the property per year', () => {
    const item = maintenance(viewOf(readOf(), 2027))?.items[0];
    expect(item?.lineAmount?.amount).toBe('8000.00');
    expect(item?.flags.find((f) => f.code === 'DISTRIBUTION_FOLDED_PER_OWNER')?.details).toEqual({
      yearAmount: { amount: '4000.00', currency: 'EUR' },
      lineAmount: { amount: '8000.00', currency: 'EUR' },
      owners: [],
      reductions: [{ ownerPartyId: A, year: 2027, soldFraction: { numerator: 1, denominator: 2 } }],
    });
    const byYear = [2025, 2026, 2027, 2028, 2029].map((year) => [
      maintenance(viewOf(readOf(), year))?.items[0]?.lineAmount?.amount,
      maintenance(viewOf(readOf(), year, A))?.items[0]?.lineAmount?.amount,
      year < 2027 ? null : (maintenance(viewOf(readOf(), year, B))?.items[0]?.lineAmount?.amount ?? null),
    ]);
    expect(byYear).toEqual([
      ['4000.00', '4000.00', null],
      ['4000.00', '4000.00', null],
      ['8000.00', '8000.00', null],
      ['2000.00', '2000.00', null],
      ['2000.00', '2000.00', null],
    ]);
    // The property view's owners: A's totals plus NOT_OWNED's equal the property's in each year (no part unowned here).
    for (const year of [2025, 2026, 2027, 2028, 2029]) {
      const v = viewOf(readOf(), year);
      const owners = (v.owners ?? []).filter((o) => o.ownerPartyId !== NOT_OWNED);
      expect(owners.reduce((s, o) => s + Number(o.result.amount), 0)).toBe(Number(v.result.amount));
    }
  });

  it('the owner level: the flag in the seller’s view; none in the buyer’s', () => {
    expect(viewOf(readOf(), 2027, A).flags.map((f) => f.code)).toContain(PARTIAL_SALE_FLAG);
    expect(viewOf(readOf(), 2027, B).flags.map((f) => f.code)).not.toContain(PARTIAL_SALE_FLAG);
  });

  it('the acknowledgement: the kind accepted for the reduction year, its fingerprint checked; no change without a record', () => {
    const changes = partialSaleChanges([FACT], 2027, { propertyReferenceId: PR, fingerprinter });
    const [change] = changes;
    if (change === undefined) throw new Error('no change');
    expect(change).toMatchObject({ kind: PARTIAL_SALE_FLAG, entityType: 'Ownership', entityId: CLOSED, auditRecordId: AUDIT, items: [] });
    const request = { auditRecordId: AUDIT, expectedFingerprint: change.changeFingerprint, kind: PARTIAL_SALE_FLAG } as const;
    expect(planAcknowledgement(changes, request, []).kind).toBe('CREATE');
    expect(planAcknowledgement(changes, { ...request, expectedFingerprint: 'f'.repeat(64) }, []).kind).toBe('DIFFERS');
    expect(planAcknowledgement(changes, { ...request, kind: 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER' }, []).kind).toBe('NOT_FLAGGED');
    expect(planAcknowledgement(changes, request, [ack()]).kind).toBe('NOOP');
    // Another year has another fingerprint; a year before the reduction has no change; a reduction without a record none.
    expect(partialSaleChanges([FACT], 2028, { propertyReferenceId: PR, fingerprinter })[0]?.changeFingerprint).not.toBe(change.changeFingerprint);
    expect(partialSaleChanges([FACT], 2026, { propertyReferenceId: PR, fingerprinter })).toEqual([]);
    expect(partialSaleChanges([{ ...FACT, auditRecordId: null, recordedAt: null }], 2027, { propertyReferenceId: PR, fingerprinter })).toEqual([]);
  });
});
