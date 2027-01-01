import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import type { BasisCost } from '../acquisition/index.js';
import { checkAnschaffungsnahe, type CheckAcquisition, type CheckSource } from './anschaffungsnahe.js';
import { capitalizedItemsOf } from './capitalized-items.js';
import type { TaxMeaning } from './classification.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { classificationFingerprint, planClassification, type AcquisitionFacts, type NewTaxClassification, type SplitFacts } from './index.js';
import type { Performance } from './performance.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import { PHASE_7_DEPRECIATION } from './tax-year-depreciation.test-support.js';
import { buildTaxYearView, type TaxYearView, type ViewOwnership } from './tax-year-view.js';
import { partialTreatmentParts, type TreatmentPart } from './treatment-parts.js';

/**
 * VC-X-156 (api/depreciation.md §59F "Amendment: work across the transfer date, the split at the window's start";
 * Entscheidung des Projektinhabers, 2026-12-28, H1–H8, point 8, and 2026-12-29, questions 1–7 as proposed, the advance rule
 * on the code questions and C1, C2): a source begun before the transfer date `S` is split at `S` when an evidenced point
 * lies on `S − 1`. Part 0 `BEFORE_TRANSFER` has no treatment of DE's (open until a person records a category); part 1 is
 * the classification's treatment (`CAPITALIZED` with the link, or `DEDUCTIBLE` without it, on the property's one confirmed
 * Acquisition); part 2 only for a `CAPITALIZED` source across both edges. The H4 example of the research (synthetic):
 * 20,000.00, 8,000.00 performed by `S − 1` → 8,000.00 before the transfer, 12,000.00 in the window. Synthetic data only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const WINDOW = { from: day('2026-03-15'), until: day('2029-03-15') };
const performed = (from: string, until: string, progress: [string, string][] = [], estimated = false): Performance => ({
  from: day(from),
  until: day(until),
  progress: progress.map(([through, amount]) => ({ through: day(through), amount: eur(amount) })),
  progressEstimated: progress.length === 0 ? null : estimated,
});
const amounts = (parts: readonly TreatmentPart[]) => parts.map((p) => [p.position, p.treatment, p.amount.amount, p.category ?? null]);
/** H4 (synthetic): begun 2026-01-10, 8,000.00 performed by 2026-03-14 (S − 1), completed 2026-06-30. */
const H4 = performed('2026-01-10', '2026-06-30', [['2026-03-14', '8000.00']]);
const CAP = { treatment: 'CAPITALIZED', admitsStart: true, category: null } as const;
const DED = { treatment: 'DEDUCTIBLE', admitsStart: true, category: null } as const;

describe('the parts at the transfer date (partialTreatmentParts, VC-X-156)', () => {
  const parts = (p: Performance, mode: Parameters<typeof partialTreatmentParts>[4], gross = '20000.00', used = gross) =>
    partialTreatmentParts(p, eur(gross), eur(used), WINDOW, mode);

  it('H4: 8,000.00 BEFORE_TRANSFER (no treatment) and 12,000.00 in the window, either treatment; the parts sum to the source', () => {
    for (const mode of [CAP, DED]) {
      const result = parts(H4, mode);
      expect('parts' in result && amounts(result.parts)).toEqual([
        [0, null, '8000.00', null],
        [1, mode.treatment, '12000.00', null],
      ]);
    }
  });

  it('the category is carried on part 0 only; DE computes nothing from it (the amounts equal)', () => {
    const result = parts(H4, { ...DED, category: 'PRODUCTION_COST' });
    expect('parts' in result && amounts(result.parts)).toEqual([
      [0, null, '8000.00', 'PRODUCTION_COST'],
      [1, 'DEDUCTIBLE', '12000.00', null],
    ]);
  });

  it('across both edges, CAPITALIZED: three parts (0, 1, 2) with points on S − 1 and W; DEDUCTIBLE: two parts, no end split', () => {
    const both = performed('2026-02-01', '2029-04-15', [
      ['2026-03-14', '1000.00'],
      ['2029-03-15', '7000.00'],
    ]);
    const capitalised = parts(both, CAP, '8400.00');
    expect('parts' in capitalised && amounts(capitalised.parts)).toEqual([
      [0, null, '1000.00', null],
      [1, 'CAPITALIZED', '6000.00', null],
      [2, 'DEDUCTIBLE', '1400.00', null],
    ]);
    const deductible = parts(both, DED, '8400.00');
    expect('parts' in deductible && amounts(deductible.parts)).toEqual([
      [0, null, '1000.00', null],
      [1, 'DEDUCTIBLE', '7400.00', null],
    ]);
    // CAPITALIZED across both edges without the point on W: not evidenced (the end needs it as before).
    expect(parts(performed('2026-02-01', '2029-04-15', [['2026-03-14', '1000.00']]), CAP, '8400.00')).toMatchObject({ cause: 'SPLIT_NOT_EVIDENCED' });
  });

  it('a net amount: the gross part before the transfer half-up once, then the window part half-up once, the part after W the remainder (decided question 4)', () => {
    const one = parts(H4, CAP, '23800.00', '20000.00');
    expect('parts' in one && amounts(one.parts)).toEqual([
      [0, null, '9520.00', null],
      [1, 'CAPITALIZED', '14280.00', null],
    ]);
    // 100.00 gross on 30.00 used, 10.00 before S and 10.00 in the window: 33.33, 33.33, 33.34 (the alternative, the window
    // part as the remainder, would give 33.33, 33.34, 33.33).
    const both = performed('2026-02-01', '2029-04-15', [
      ['2026-03-14', '10.00'],
      ['2029-03-15', '20.00'],
    ]);
    const three = parts(both, CAP, '100.00', '30.00');
    expect('parts' in three && amounts(three.parts)).toEqual([
      [0, null, '33.33', null],
      [1, 'CAPITALIZED', '33.33', null],
      [2, 'DEDUCTIBLE', '33.34', null],
    ]);
  });

  it('no point on S − 1: SPLIT_NOT_EVIDENCED with the evidenced bounds of the part before the transfer, never by calendar days', () => {
    expect(parts(performed('2026-01-10', '2026-06-30', [['2026-04-30', '15000.00']]), CAP)).toEqual({
      cause: 'SPLIT_NOT_EVIDENCED',
      lower: eur('5000.00'),
      upper: eur('20000.00'),
      beforeTransfer: { lower: eur('0.00'), upper: eur('15000.00') },
    });
    expect(parts(performed('2026-01-10', '2026-06-30'), DED)).toMatchObject({
      cause: 'SPLIT_NOT_EVIDENCED',
      beforeTransfer: { lower: eur('0.00'), upper: eur('20000.00') },
    });
    // A point on S itself does not decide S − 1.
    expect(parts(performed('2026-01-10', '2026-06-30', [['2026-03-15', '8000.00']]), CAP)).toMatchObject({ cause: 'SPLIT_NOT_EVIDENCED' });
  });

  it('an estimated point on S − 1 is ignored (239-1): not evidenced', () => {
    expect(parts(performed('2026-01-10', '2026-06-30', [['2026-03-14', '8000.00']], true), CAP)).toMatchObject({
      cause: 'SPLIT_NOT_EVIDENCED',
      beforeTransfer: { lower: eur('0.00'), upper: eur('20000.00') },
    });
  });

  it('the point on S − 1 at 0: NOT_STRADDLING (nothing before the transfer; the person corrects performance.from)', () => {
    expect(parts(performed('2026-01-10', '2026-06-30', [['2026-03-14', '0.00']]), CAP)).toEqual({ cause: 'NOT_STRADDLING' });
  });

  it('all performed before S yet completed after it: no part in the window (refused, each part > 0)', () => {
    expect(parts(performed('2026-01-10', '2026-06-30', [['2026-03-14', '20000.00']]), DED)).toMatchObject({ cause: 'SPLIT_NOT_EVIDENCED' });
  });

  it('DEDUCTIBLE across the end only: NOT_STRADDLING (decided code question 3, C2); wholly in the window: NOT_STRADDLING', () => {
    expect(parts(performed('2029-02-01', '2029-04-15', [['2029-03-15', '5600.00']]), DED, '8400.00')).toEqual({ cause: 'NOT_STRADDLING' });
    expect(parts(performed('2027-02-01', '2027-04-15'), DED)).toEqual({ cause: 'NOT_STRADDLING' });
  });

  it('a rule that does not admit the start (no mode, straddledEdge END): STRADDLES_START as before', () => {
    expect(partialTreatmentParts(H4, eur('20000.00'), eur('20000.00'), WINDOW)).toEqual({ cause: 'STRADDLES_START' });
    expect(parts(H4, { ...CAP, admitsStart: false })).toEqual({ cause: 'STRADDLES_START' });
  });
});

const facts = (overrides: Partial<SplitFacts> = {}): SplitFacts => ({
  splitId: 's-1',
  transactionId: 't-1',
  position: 1,
  bookingDate: day('2026-06-30'),
  direction: 'OUTFLOW',
  amount: eur('20000.00'),
  financialCategoryCode: 'MAINTENANCE',
  categoryType: 'OPERATING_EXPENSE',
  propertyReferenceId: 'pr-1',
  transactionStatus: 'CONFIRMED',
  correctionRole: null,
  ...overrides,
});
const ACQ: AcquisitionFacts = { id: 'acq-1', propertyReferenceId: 'pr-1', status: 'CONFIRMED', transferDate: day('2026-03-15') };
type Request = Parameters<typeof planClassification>[2];
const deduct = (request: Partial<Request>, confirmed: readonly AcquisitionFacts[] = [ACQ]) =>
  planClassification(
    facts(),
    null,
    {
      taxCategory: 'MAINTENANCE',
      treatment: 'DEDUCTIBLE',
      supersedes: null,
      taxYear: null,
      refundOfYear: null,
      sourceReferences: ['Aufmaß zum 14.03.2026 (synthetisch)'],
      performance: H4,
      partialTreatment: true,
      ...request,
    },
    TAX_RULES,
    undefined,
    undefined,
    { loanId: null, record: undefined },
    confirmed,
  );
const capitalise = (request: Partial<Request>) =>
  planClassification(
    facts(),
    null,
    {
      taxCategory: 'MAINTENANCE',
      treatment: 'CAPITALIZED',
      anschaffungsnaheAcquisitionId: 'acq-1',
      supersedes: null,
      taxYear: null,
      refundOfYear: null,
      sourceReferences: ['Aufmaß zum 14.03.2026 (synthetisch)'],
      performance: H4,
      partialTreatment: true,
      ...request,
    },
    TAX_RULES,
    undefined,
    ACQ,
  );

describe('the create: a split at the transfer date (VC-X-156)', () => {
  it('CAPITALIZED with the link: parts 0 and 1, the check as treatmentRule', () => {
    expect(capitalise({})).toEqual({
      kind: 'CLASSIFY',
      rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
      treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
      treatmentParts: [
        { position: 0, treatment: null, amount: eur('8000.00'), category: null },
        { position: 1, treatment: 'CAPITALIZED', amount: eur('12000.00') },
      ],
    });
  });

  it('DEDUCTIBLE without the link (decided question 2): parts 0 and 1 on the property’s one confirmed Acquisition (C1); no treatmentRule', () => {
    expect(deduct({ beforeTransferCategory: 'ADVANCE_WERBUNGSKOSTEN' })).toEqual({
      kind: 'CLASSIFY',
      rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
      treatmentRule: null,
      treatmentParts: [
        { position: 0, treatment: null, amount: eur('8000.00'), category: 'ADVANCE_WERBUNGSKOSTEN' },
        { position: 1, treatment: 'DEDUCTIBLE', amount: eur('12000.00') },
      ],
    });
    // Another property's Acquisition and an unconfirmed one do not count.
    const other = { ...ACQ, id: 'acq-2', propertyReferenceId: 'pr-2' };
    const draft = { ...ACQ, id: 'acq-3', status: 'DRAFT' };
    expect(deduct({}, [ACQ, other, draft])).toMatchObject({ kind: 'CLASSIFY' });
  });

  it('no or several confirmed Acquisitions of the property: 422 ACQUISITION_MISSING / ACQUISITION_AMBIGUOUS (C1); without a transfer date TRANSFER_DATE_MISSING', () => {
    expect(deduct({}, [])).toEqual({ kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE', reason: 'ACQUISITION_MISSING', acquisitionId: null });
    expect(deduct({}, [{ ...ACQ, propertyReferenceId: 'pr-2' }])).toMatchObject({ reason: 'ACQUISITION_MISSING', acquisitionId: null });
    expect(deduct({}, [ACQ, { ...ACQ, id: 'acq-2', transferDate: day('2026-09-01') }])).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'ACQUISITION_AMBIGUOUS',
      acquisitionId: null,
    });
    expect(deduct({}, [{ ...ACQ, transferDate: null }])).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'TRANSFER_DATE_MISSING',
      acquisitionId: 'acq-1',
    });
  });

  it('DEDUCTIBLE across the end only: NOT_STRADDLING (C2); outside the window: OUTSIDE_WINDOW; no point on S − 1: SPLIT_NOT_EVIDENCED with beforeTransfer', () => {
    expect(deduct({ performance: performed('2029-02-01', '2029-04-15', [['2029-03-15', '5600.00']]) }, [ACQ])).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'PARTIAL_TREATMENT_NOT_APPLICABLE',
      acquisitionId: 'acq-1',
      cause: 'NOT_STRADDLING',
    });
    expect(deduct({ performance: performed('2025-11-01', '2026-02-28') })).toMatchObject({ reason: 'OUTSIDE_WINDOW', acquisitionId: 'acq-1' });
    expect(deduct({ performance: performed('2026-01-10', '2026-06-30', [['2026-04-30', '15000.00']]) })).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'PERFORMANCE_REQUIRED',
      acquisitionId: 'acq-1',
      cause: 'SPLIT_NOT_EVIDENCED',
      inWindow: { lower: eur('5000.00'), upper: eur('20000.00') },
      beforeTransfer: { lower: eur('0.00'), upper: eur('15000.00') },
    });
    expect(deduct({ performance: null })).toMatchObject({ reason: 'PERFORMANCE_REQUIRED', cause: 'MISSING' });
  });

  it('a category without a part before the transfer: refused CATEGORY_WITHOUT_BEFORE_TRANSFER_PART; counter-check: without it accepted', () => {
    const endOnly = performed('2029-02-01', '2029-04-15', [['2029-03-15', '5600.00']]);
    const split = { bookingDate: day('2029-04-30'), amount: eur('8400.00') };
    const plan = (request: Partial<Request>) =>
      planClassification(
        facts(split),
        null,
        {
          taxCategory: 'MAINTENANCE',
          treatment: 'CAPITALIZED',
          anschaffungsnaheAcquisitionId: 'acq-1',
          supersedes: null,
          taxYear: null,
          refundOfYear: null,
          sourceReferences: ['x'],
          performance: endOnly,
          partialTreatment: true,
          ...request,
        },
        TAX_RULES,
        undefined,
        ACQ,
      );
    expect(plan({ beforeTransferCategory: 'PRODUCTION_COST' })).toEqual({
      kind: 'ANSCHAFFUNGSNAHE_NOT_APPLICABLE',
      reason: 'PARTIAL_TREATMENT_NOT_APPLICABLE',
      acquisitionId: 'acq-1',
      cause: 'CATEGORY_WITHOUT_BEFORE_TRANSFER_PART',
    });
    expect(plan({})).toMatchObject({ kind: 'CLASSIFY' });
  });

  it('the fingerprint takes the category only when given, so a key stored before replays unchanged', () => {
    const base: NewTaxClassification = {
      mreRealmId: 'r',
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: 's-1',
      taxCategory: 'MAINTENANCE',
      treatment: 'DEDUCTIBLE',
      reviewState: 'USER_CONFIRMED',
      supersedes: null,
      notes: null,
      sourceReferences: ['x'],
      performance: H4,
      partialTreatment: true,
    };
    expect(classificationFingerprint({ ...base, beforeTransferCategory: 'PRODUCTION_COST' })).not.toBe(classificationFingerprint(base));
    expect(classificationFingerprint({ ...base, beforeTransferCategory: null })).toBe(classificationFingerprint(base));
  });
});

// The check (§58B): the H4b boundary of the research, 80,000.00 basis, 12,000.00 from the transfer: exactly 15 %, not above.
const acquisition: CheckAcquisition = {
  id: 'acq-1',
  propertyReferenceId: 'pr-1',
  status: 'CONFIRMED',
  transferDate: day('2026-03-15'),
  contractDate: day('2026-03-15'),
  acquiredShare: { numerator: 1, denominator: 1 },
  purchasePrice: eur('100000.00'),
};
const costs: BasisCost[] = [];
const allocation = { id: 'al-1', reviewState: 'CONFIRMED', totalAllocableAmount: eur('100000.00'), buildingAmount: eur('80000.00') };
const checkSource = (overrides: Partial<CheckSource> = {}): CheckSource => ({
  sourceType: 'TRANSACTION_SPLIT',
  sourceId: 'S1',
  sourcePosition: null,
  date: day('2026-06-30'),
  dateSource: 'BOOKING',
  taxYear: 2026,
  taxCategory: 'MAINTENANCE',
  treatment: 'DEDUCTIBLE',
  reviewState: 'USER_CONFIRMED',
  origin: 'CLASSIFICATION',
  classificationId: 'c-S1',
  grossAmount: eur('20000.00'),
  direction: 'OUTFLOW',
  netAmount: eur('20000.00'),
  annuallyRecurring: false,
  anschaffungsnaheAcquisitionId: null,
  performance: H4,
  sourceFlags: [],
  ...overrides,
});
const SPLIT: readonly TreatmentPart[] = [
  { position: 0, treatment: null, amount: eur('8000.00'), category: null },
  { position: 1, treatment: 'DEDUCTIBLE', amount: eur('12000.00') },
];
const check = (sources: CheckSource[]) =>
  checkAnschaffungsnahe({ acquisition, costs, allocation, sources, statements: [], today: day('2029-08-01') }, TAX_RULES);

describe('the check (§58B, H4b): the part from the transfer counts, the part before never', () => {
  it('80,000.00 basis, 12,000.00 from the transfer: 15.00 %, not above; unchanged with and without the split', () => {
    for (const c of [check([checkSource()]), check([checkSource({ treatmentParts: SPLIT })])]) {
      expect([c.status, c.sum.amount, c.sumUpper.amount, c.percentOfBasis]).toEqual(['NOT_ABOVE_THRESHOLD', '12000.00', '12000.00', '15.00']);
      expect(c.sources.find((e) => e.sourceId === 'S1')?.inWindow).toEqual({ lower: eur('12000.00'), upper: eur('12000.00') });
    }
    // Counter-check: one cent more from the transfer on is above.
    const above = check([checkSource({ performance: performed('2026-01-10', '2026-06-30', [['2026-03-14', '7999.99']]) })]);
    expect([above.status, above.sum.amount]).toEqual(['ABOVE_THRESHOLD', '12000.01']);
  });
});

// The view (§58C) and the capitalised items.
const PR = '0000aaaa-0000-4000-8000-000000000001';
const [A, B] = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`) as [string, string];
const own = (party: string, n: number, d: number): ViewOwnership => ({
  id: `own-${party.slice(0, 1)}`,
  partyId: party,
  share: { numerator: n, denominator: d },
  validFrom: day('2026-03-15'),
  validUntil: null,
});
const OWNERS = [own(A, 1, 3), own(B, 2, 3)];
const CLASSIFICATION_ID = '00000000-0000-4000-8000-0000000000a3';
const meaning = (parts: readonly TreatmentPart[] | null, overrides: Partial<TaxMeaning> = {}): TaxMeaning => ({
  splitId: '00000000-0000-4000-8000-000000000003',
  sourceId: '00000000-0000-4000-8000-000000000003',
  sourceType: 'TRANSACTION_SPLIT',
  transactionId: '00000000-0000-4000-8000-000000000033',
  position: 1,
  bookingDate: day('2026-06-30'),
  direction: 'OUTFLOW',
  amount: eur('20000.00'),
  financialCategoryCode: 'MAINTENANCE',
  categoryType: 'OPERATING_EXPENSE',
  propertyReferenceId: PR,
  transactionStatus: 'CONFIRMED',
  correctionRole: null,
  counts: true,
  taxCategory: 'MAINTENANCE',
  treatment: 'DEDUCTIBLE',
  reviewState: 'USER_CONFIRMED',
  origin: 'CLASSIFICATION',
  rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
  classificationId: CLASSIFICATION_ID,
  taxYear: 2026,
  attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: 2026, proposedYear: 2026, overridden: false },
  refund: null,
  netAmount: null,
  performance: H4,
  treatmentParts: parts,
  treatmentRule: null,
  distribution: null,
  suggestion: null,
  flags: [],
  ...overrides,
});
const viewOf = (m: TaxMeaning, ownerPartyId: string | null = null): TaxYearView => {
  const outcome = buildTaxYearView(
    {
      propertyReferenceId: PR,
      ownerPartyFound: ownerPartyId === null ? null : true,
      sources: [{ item: { ...m, yearAmount: m.amount }, listed: true }],
      unattributedDeposits: [],
      ownerships: OWNERS,
      checks: [],
      attribution: { references: [], candidates: [] },
      allocatedLoanInterest: [],
      loanAllocationSets: new Map(),
      depreciation: PHASE_7_DEPRECIATION,
    },
    { year: 2026, ownerPartyId, today: day('2029-08-01'), registry: TAX_RULES, fingerprinter },
  );
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
};
const maintenanceOf = (v: TaxYearView) => v.werbungskosten.lines.find((l) => l.line === 'MAINTENANCE');

describe('the tax-year view: the part before the transfer outside the figures, open until classified (decided questions 1 and 6)', () => {
  it('without a category: part 1 on MAINTENANCE, part 0 listed outside the view with BEFORE_TRANSFER_PART_OPEN (open, not final)', () => {
    const v = viewOf(meaning(SPLIT));
    expect([maintenanceOf(v)?.total.amount, v.capitalized.total.amount]).toEqual(['12000.00', '0.00']);
    const before = v.notInView.items.filter((i) => i.treatmentPart?.position === 0);
    expect(before.map((i) => [i.lineAmount, i.treatmentPart?.treatment, i.treatmentPart?.amount.amount])).toEqual([[null, null, '8000.00']]);
    expect(before[0]?.flags.find((f) => f.code === 'BEFORE_TRANSFER_PART_OPEN')).toEqual({
      code: 'BEFORE_TRANSFER_PART_OPEN',
      level: 'OPEN',
      details: { classificationId: CLASSIFICATION_ID, amount: { amount: '8000.00', currency: 'EUR' } },
    });
    expect(v.review.final).toBe(false);
    expect(v.review.open).toContainEqual({ code: 'BEFORE_TRANSFER_PART_OPEN', count: 1 });
    // Never as deductible or capitalised: no UNCLASSIFIED placement either.
    expect(v.unclassified.items).toEqual([]);
  });

  it('with a category (a superseding classification): BEFORE_TRANSFER_PART_CLASSIFIED informative; the figures equal', () => {
    const v = viewOf(meaning([{ ...SPLIT[0], category: 'BUILDING_ACQUISITION_COST' } as TreatmentPart, SPLIT[1] as TreatmentPart]));
    expect([maintenanceOf(v)?.total.amount, v.capitalized.total.amount]).toEqual(['12000.00', '0.00']);
    const before = v.notInView.items.find((i) => i.treatmentPart?.position === 0);
    expect(before?.flags.find((f) => f.code.startsWith('BEFORE_TRANSFER_PART'))).toEqual({
      code: 'BEFORE_TRANSFER_PART_CLASSIFIED',
      level: 'INFORMATIVE',
      details: { classificationId: CLASSIFICATION_ID, amount: { amount: '8000.00', currency: 'EUR' }, category: 'BUILDING_ACQUISITION_COST' },
    });
    expect(v.review.open.map((o) => o.code)).not.toContain('BEFORE_TRANSFER_PART_OPEN');
    expect(v.review.info).toContainEqual({ code: 'BEFORE_TRANSFER_PART_CLASSIFIED', count: 1 });
  });

  it('two owners 1/3 and 2/3: part 1 shared out on its own; part 0 nowhere in the owners’ figures', () => {
    const [a, b] = [viewOf(meaning(SPLIT), A), viewOf(meaning(SPLIT), B)];
    expect([maintenanceOf(a)?.total.amount, maintenanceOf(b)?.total.amount]).toEqual(['4000.00', '8000.00']);
  });

  it('CAPITALIZED with the link: part 1 in capitalized, the capitalised item part 1 only', () => {
    const parts: TreatmentPart[] = [
      { position: 0, treatment: null, amount: eur('8000.00'), category: null },
      { position: 1, treatment: 'CAPITALIZED', amount: eur('12000.00') },
    ];
    const m = meaning(parts, { treatment: 'CAPITALIZED', treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 } });
    const v = viewOf(m);
    expect([v.capitalized.total.amount, maintenanceOf(v)?.total.amount]).toEqual(['12000.00', '0.00']);
    const items = capitalizedItemsOf([{ meaning: m, anschaffungsnaheAcquisitionId: 'acq-1' }], OWNERS);
    expect(items.map((i) => [i.lineAmount.amount, i.parts.map((p) => p.amount.amount)])).toEqual([['12000.00', ['8000.00', '4000.00']]]);
  });

  it('the capitalised item of a split at S across a year end is normalised to its stretch from S (VC-X-163): no point is read as W by chance', () => {
    // 6,000.00 at 2027-12-31 equals the window part by chance; VC-X-110's end normalisation would take it as W. VC-X-163
    // (§59F, decided 2027-01-01; this test pinned `partial: true` and the whole performance before): `S − 1` is the
    // 1,000.00 point (its gross part is part 0), `W` the 7,000.00 point (7,000.00 − 1,000.00 = part 1); the 6,000.00 point
    // gives 5,000.00 and is not `W`. The stretch requires 2026-12-31, 2027-12-31 and 2028-12-31 and has one of them, so
    // Depreciation keeps it not computable with `missingYearEnds` (`schedule-year-parts.test.ts`).
    const both = performed('2026-02-01', '2029-04-15', [
      ['2026-03-14', '1000.00'],
      ['2027-12-31', '6000.00'],
      ['2029-03-15', '7000.00'],
    ]);
    const parts: TreatmentPart[] = [
      { position: 0, treatment: null, amount: eur('1000.00'), category: null },
      { position: 1, treatment: 'CAPITALIZED', amount: eur('6000.00') },
      { position: 2, treatment: 'DEDUCTIBLE', amount: eur('1400.00') },
    ];
    const m = meaning(parts, { amount: eur('8400.00'), treatment: 'CAPITALIZED', performance: both, bookingDate: day('2029-04-30'), taxYear: 2029 });
    const [item] = capitalizedItemsOf([{ meaning: m, anschaffungsnaheAcquisitionId: 'acq-1' }], OWNERS);
    expect(item?.performance).toEqual({ from: '2026-03-15', until: '2029-03-15' });
    expect(item?.performanceProgress?.partial).toBe(false);
    expect(item?.performanceProgress?.points.map((x) => [x.through, x.amount.amount])).toEqual([
      ['2027-12-31', '5000.00'],
      ['2029-03-15', '6000.00'],
    ]);
    expect(item?.performanceProgress?.amountUsed.amount).toBe('6000.00');
  });
});
