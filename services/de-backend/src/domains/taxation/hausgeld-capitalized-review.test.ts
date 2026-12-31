import { describe, expect, it } from 'vitest';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { judged } from './anschaffungsnahe-hausgeld.test-support.js';
import { capitalizedSourcesOf } from './capitalized-items.js';
import type { TaxListItem, TaxMeaning } from './classification.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { costLineMeaning, type CapitalizedCostLine } from './hausgeld-capitalized.js';
import { TAXATION_RULE_VERSIONS } from './rules/versions.js';
import type { TaxClassification } from './tax-classification.js';
import { UNCHANGED, asset, component, depreciationOf, part } from './tax-year-depreciation.test-support.js';
import { buildTaxYearView, type TaxYearView, type ViewOwnership } from './tax-year-view.js';
import { fullRentYear } from './use-statement.test-support.js';

/**
 * §58M "Amendment: the Hausgeld maintenance share above 15 %" (VC-X-56; Entscheidung des Projektinhabers, 2026-12-20):
 * the owner's addition to open question 6 (`LINE_SHARE_DIFFERS` on the capitalised item is open, the year not final) in
 * the built view, and open question 5 (a partially treated line reaches Depreciation with its capitalised part only, its
 * period and points up to the window's end). Synthetic figures and ids only.
 */
const TAX_RULES = new RuleRegistry(TAXATION_RULE_VERSIONS);
const day = (v: string) => v as BusinessDate;
const eur = (v: string) => Money.of(v, 'EUR');
const PR = 'pr-p';
const OWNER: ViewOwnership = { id: 'o-A', partyId: 'A', share: { numerator: 1, denominator: 1 }, validFrom: day('2027-01-01'), validUntil: null };

const line = (o: { lineShareDiffers?: CapitalizedCostLine['lineShareDiffers']; classification?: Partial<TaxClassification> } = {}): CapitalizedCostLine => ({
  statementId: 'st-2028',
  membershipId: 'm-1',
  propertyReferenceId: PR,
  periodFrom: day('2028-01-01'),
  periodUntil: day('2028-12-31'),
  position: 3,
  account: 'Instandsetzung Treppenhaus',
  unitShare: eur('2975.00'),
  classification: judged('st-2028', 3, null, null, {
    taxCategory: 'MAINTENANCE',
    treatment: 'CAPITALIZED',
    netAmount: eur('2500.00'),
    anschaffungsnaheAcquisitionId: 'acq-q',
    treatmentRule: { ruleCode: 'DE_ANSCHAFFUNGSNAHE', version: 1 },
    costLine: { unitShare: eur('2975.00'), itemized: true },
    ...o.classification,
  }),
  lineShareDiffers: o.lineShareDiffers ?? null,
});

/** The Hausgeld paid in 2028 (4,800.00), confirmed as `WEG_HAUSGELD`, so the reversal does not exceed it. */
function hausgeldPaid(): TaxListItem {
  const amount = eur('4800.00');
  const meaning: TaxMeaning = {
    splitId: 'split-hausgeld',
    sourceId: 'split-hausgeld',
    sourceType: 'TRANSACTION_SPLIT',
    transactionId: 'tx-hausgeld',
    position: 1,
    bookingDate: day('2028-06-15'),
    direction: 'OUTFLOW',
    amount,
    financialCategoryCode: 'WEG_NON_RECOVERABLE',
    categoryType: 'OPERATING_EXPENSE',
    propertyReferenceId: PR,
    transactionStatus: 'CONFIRMED',
    correctionRole: null,
    counts: true,
    taxCategory: 'WEG_HAUSGELD',
    treatment: 'DEDUCTIBLE',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: { ruleCode: 'DE_CATEGORY_DEFAULTS', version: 1 },
    classificationId: 'cl-hausgeld',
    taxYear: 2028,
    attribution: { rule: { ruleCode: 'DE_CASH_TIMING', version: 1 }, bookingYear: 2028, proposedYear: 2028, overridden: false },
    refund: null,
    netAmount: null,
    performance: null,
    treatmentRule: null,
    distribution: null,
    suggestion: null,
    flags: [],
  };
  return { ...meaning, yearAmount: amount };
}

function viewOf(lines: readonly CapitalizedCostLine[]): TaxYearView {
  const outcome = buildTaxYearView(
    {
      propertyReferenceId: PR,
      ownerPartyFound: null,
      sources: [{ item: hausgeldPaid(), listed: true }],
      unattributedDeposits: [],
      ownerships: [OWNER],
      checks: [],
      attribution: { references: [], candidates: [] },
      allocatedLoanInterest: [],
      loanAllocationSets: new Map(),
      // A building recorded and unchanged, so the AfA raises nothing open of its own.
      depreciation: depreciationOf(2028, [asset('asset-b', [component('ACQUISITION:acq-q', [part('A', '4000.00')])], { recording: UNCHANGED })]),
      capitalizedCostLines: lines,
      // §58ZA (VC-X-134): a FULL_RENT statement over the year, so `final` asserted here stays as before.
      useStatement: fullRentYear(2028),
    },
    { year: 2028, ownerPartyId: null, today: day('2029-03-01'), registry: TAX_RULES, fingerprinter },
  );
  if (outcome.kind !== 'VIEW') throw new Error(outcome.kind);
  return outcome.view;
}

describe('LINE_SHARE_DIFFERS on a capitalised cost line keeps the year not final (open question 6, the owner’s addition)', () => {
  it('open on the item in capitalized and in review.open, final false; the same line without the deviation is final', () => {
    const differs = viewOf([line({ lineShareDiffers: { derived: eur('2950.00'), printed: eur('2975.00') } })]);
    expect(differs.capitalized.items.map((i) => i.flags.map((f) => [f.code, f.level]))).toEqual([[['LINE_SHARE_DIFFERS', 'OPEN']]]);
    expect(differs.review.open).toEqual([{ code: 'LINE_SHARE_DIFFERS', count: 1 }]);
    expect(differs.review.final).toBe(false);
    // Counter-check: the same line whose printed share and key agree; the figures are the same.
    const agrees = viewOf([line()]);
    expect(agrees.review.open).toEqual([]);
    expect(agrees.review.final).toBe(true);
    expect([agrees.capitalized.total, agrees.werbungskosten.total]).toEqual([differs.capitalized.total, differs.werbungskosten.total]);
    expect(agrees.capitalized.total).toEqual(eur('2975.00'));
  });
});

describe('a partially treated cost line in Depreciation’s sources (open question 5, §59F open question 8)', () => {
  // The work 2027-11-01 to 2028-04-30, net 2,500.00 (gross 2,975.00); the window ends at W = 2028-03-15 with 2,000.00 net
  // done, so the capitalised gross part is 2,000.00 × 2,975.00 / 2,500.00 = 2,380.00 and 595.00 is deductible.
  const performance = {
    from: day('2027-11-01'),
    until: day('2028-04-30'),
    progress: [
      { through: day('2027-12-31'), amount: eur('1000.00') },
      { through: day('2028-03-15'), amount: eur('2000.00') },
    ],
    progressEstimated: false,
  };
  const parts = [
    { position: 1, treatment: 'CAPITALIZED', amount: eur('2380.00') },
    { position: 2, treatment: 'DEDUCTIBLE', amount: eur('595.00') },
  ];
  const sourceOf = (l: CapitalizedCostLine) => {
    const { items } = capitalizedSourcesOf([{ meaning: costLineMeaning(l), anschaffungsnaheAcquisitionId: 'acq-q' }], [OWNER], PR);
    expect(items).toHaveLength(1);
    return items[0] as (typeof items)[number];
  };

  it('only the CAPITALIZED part (2,380.00), the period and the points up to W, the amount used 2,000.00', () => {
    const s = sourceOf(line({ classification: { performance: performance, treatmentParts: parts as never } }));
    expect([s.sourceType, s.sourceId, s.sourcePosition, s.lineAmount]).toEqual(['WEG_STATEMENT_COST_LINE', 'st-2028', 3, eur('2380.00')]);
    expect(s.parts.map((p) => [p.participant, p.amount])).toEqual([['A', eur('2380.00')]]);
    expect(s.performance).toEqual({ from: '2027-11-01', until: '2028-03-15' });
    expect(s.performanceProgress?.points.map((p) => [p.through, p.amount])).toEqual([
      ['2027-12-31', eur('1000.00')],
      ['2028-03-15', eur('2000.00')],
    ]);
    expect(s.performanceProgress?.amountUsed).toEqual(eur('2000.00'));
  });

  it('counter-check: the same line without parts enters with its printed share and the whole period', () => {
    const s = sourceOf(line({ classification: { performance: performance } }));
    expect(s.lineAmount).toEqual(eur('2975.00'));
    expect(s.performance).toEqual({ from: '2027-11-01', until: '2028-04-30' });
    expect(s.performanceProgress?.amountUsed).toEqual(eur('2500.00'));
  });
});
