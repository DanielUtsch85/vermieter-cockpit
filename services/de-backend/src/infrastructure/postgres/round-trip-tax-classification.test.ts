import { beforeAll, describe, it } from 'vitest';
import type { AllocationRequest } from '../../domains/financing/index.js';
import type { SplitInput } from '../../domains/ledger/index.js';
import type { ConstructionPeriodInterest, NewTaxClassification, Performance, TaxClassification } from '../../domains/taxation/index.js';
import type { NewStatementCostLine } from '../../domains/weg/index.js';
import { PostgresConstructionPeriodInterestRepository } from './construction-period-interest-repository.js';
import { PostgresLoanAllocationRepository } from './loan-allocation-repository.js';
import { PostgresLoanRepository } from './loan-repository.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';
import { PostgresSecurityDepositRepository } from './security-deposit-repository.js';
import { actor, databaseUrl, day, eur, REALM, useTaxWegDatabase } from './tax-weg.test-support.js';

/**
 * VC-X-145, pre-go-live alternative, slice 5: the tax classifications and the construction-period records —
 * `tax_classification`, `tax_classification_performance_progress`, `tax_classification_treatment_part`,
 * `construction_period_interest` and `construction_period_interest_property` (Anweisung des Projektinhabers,
 * 2026-12-26, C6 zu #629). The records are written through the repositories, one classification per kind of source and
 * of treatment (a split partially treated and superseded, a split with its tax and refund year, a split on the
 * anschaffungsnahe check excluded as annual maintenance, a Loan's interest split naming a construction-period record
 * with its interest period, a retained deposit, a WEG reserve withdrawal under § 82b, a special assessment's use and an
 * itemised WEG cost line), so that every column holds a value in at least one of them; they are read back through the
 * repositories and compared column by column (round-trip.test-support.ts). None of these tables has a `jsonb` column.
 * All values are synthetic.
 */
const CREATED_TXID = {
  notRead: 'the inserting transaction (0058, 0062), set by default so that only it inserts the points or parts; not part of the domain object',
} as const;

function created<T extends { readonly kind: string }>(outcome: T): Extract<T, { kind: 'CREATED' }> {
  if (outcome.kind !== 'CREATED') throw new Error(`CREATED expected, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<T, { kind: 'CREATED' }>;
}

const costLine = (position: number, account: string, unitShare: string): NewStatementCostLine => ({
  position,
  account,
  group: 'NON_RECOVERABLE',
  allocationKey: 'MEA',
  allocationTotal: null,
  allocationShare: null,
  totalAmount: eur(unitShare),
  unitShare: eur(unitShare),
  classification: null,
});

/** A point of a classification's performance, with its position (1–5, in order). */
interface Point {
  readonly classification: TaxClassification;
  readonly position: number;
}
/** A part of a classification's partial treatment. */
interface Part {
  readonly classification: TaxClassification;
  readonly position: number;
}
/** A PropertyReference of a construction-period record. */
interface RecordProperty {
  readonly record: ConstructionPeriodInterest;
  readonly propertyReferenceId: string;
}

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 5: tax classifications and construction-period records', () => {
  const { ctx, propertyReference, member, statement, assessment, booked, split, party, acquisition } = useTaxWegDatabase('round_trip_tax_classification_test');
  let loans: PostgresLoanRepository;
  let loanAllocations: PostgresLoanAllocationRepository;
  let records: PostgresConstructionPeriodInterestRepository;
  let deposits: PostgresSecurityDepositRepository;
  beforeAll(() => {
    loans = new PostgresLoanRepository(ctx.db);
    loanAllocations = new PostgresLoanAllocationRepository(ctx.db);
    records = new PostgresConstructionPeriodInterestRepository(ctx.db);
    deposits = new PostgresSecurityDepositRepository(ctx.db);
  });

  const classify = async (request: Partial<NewTaxClassification> & Pick<NewTaxClassification, 'sourceType' | 'sourceId'>) =>
    created(
      await ctx.classifications.createClassification(
        {
          mreRealmId: REALM,
          taxCategory: 'MAINTENANCE',
          treatment: 'DEDUCTIBLE',
          reviewState: 'USER_CONFIRMED',
          supersedes: null,
          notes: null,
          sourceReferences: [],
          ...request,
        },
        actor,
      ),
    ).classification;
  const reread = async (c: TaxClassification): Promise<TaxClassification> => {
    const found = await ctx.classifications.findClassification(c.id, REALM);
    if (found === undefined) throw new Error(`classification ${c.id} not found`);
    return found;
  };

  /** A Loan of the Realm with a MANUAL set (1/1 on `pr` from 2028-01-01). */
  async function loan(pr: string) {
    const createdLoan = created(
      await loans.create(
        {
          mreRealmId: REALM,
          lenderPartyId: await party('Bank Beispiel (synthetisch)'),
          borrowerPartyIds: [await party('Anna Darlehensnehmerin (synthetisch)')],
          principalOriginal: eur('100000.00'),
          startDate: day('2026-01-01'),
          disbursementDate: null,
          maturityDate: null,
          contractNumber: null,
          acquisitionId: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      ),
    ).loan;
    const set: AllocationRequest = {
      validFrom: day('2028-01-01'),
      basis: 'MANUAL',
      allocations: [{ propertyReferenceId: pr, share: { numerator: 1n, denominator: 1n }, acquisitionId: null }],
      notes: null,
    };
    created(await loanAllocations.create(createdLoan.id, REALM, set, actor));
    return createdLoan.id;
  }

  /** The construction-period records: one of a Loan, advisor-confirmed; one of PropertyReferences, voided. */
  async function constructionRecords() {
    const [p1, p2, p3] = [await propertyReference(), await propertyReference(), await propertyReference()];
    const loanId = await loan(p1);
    const advisor = await party('Steuerberatung Beispiel (synthetisch)');
    const ofLoan = created(
      await records.create(
        {
          mreRealmId: REALM,
          loanId,
          propertyReferenceIds: [p1],
          measure: 'Dachgeschossausbau, zwei neue Wohnungen (synthetisch)',
          herstellungFrom: day('2028-01-15'),
          herstellungUntil: day('2028-10-31'),
          useIntent: 'Vermietung der neuen Wohnungen (synthetisch)',
          advanceExpenseDeductible: false,
          buildingFundsShare: { numerator: 3n, denominator: 4n },
          earlierYearsTreatment: 'Keine Vorjahre betroffen (synthetisch)',
          sourceReferences: ['Darlehensvertrag (synthetisch)', 'Baugenehmigung (synthetisch)'],
          notes: 'Bauzeit laut Bauleiter (synthetisch)',
        },
        actor,
      ),
    ).record;
    const confirmed = await records.confirm(ofLoan.id, REALM, { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: advisor }, actor);
    if (confirmed.kind !== 'CHANGED') throw new Error(JSON.stringify(confirmed));
    const ofProperties = created(
      await records.create(
        {
          mreRealmId: REALM,
          loanId: null,
          propertyReferenceIds: [p2, p3],
          measure: 'Anbau Wintergarten (synthetisch)',
          herstellungFrom: day('2028-03-01'),
          herstellungUntil: null,
          useIntent: 'Vermietung (synthetisch)',
          advanceExpenseDeductible: true,
          buildingFundsShare: { numerator: 1n, denominator: 1n },
          earlierYearsTreatment: 'Vorjahr als Werbungskosten erklärt (synthetisch)',
          sourceReferences: ['Bauvertrag (synthetisch)'],
          notes: null,
        },
        actor,
      ),
    ).record;
    const voided = await records.void(ofProperties.id, REALM, 'Maßnahme nicht begonnen (synthetisch)', actor);
    if (voided.kind !== 'CHANGED') throw new Error(JSON.stringify(voided));
    return { loanId, loanPr: p1, ofLoan: ofLoan.id, ofProperties: ofProperties.id };
  }

  /** Every kind of classification the test needs, read back through the repository. */
  async function classifications() {
    const all: TaxClassification[] = [];
    const advisor = await party('Steuerberaterin Beispiel (synthetisch)');

    // A split across the window's end, partially treated (§59F, 239-2), then superseded by DEDUCTIBLE, confirmed by an advisor.
    const prPartial = await propertyReference();
    const acqPartial = await acquisition(prPartial);
    const partialSplit = (await booked([split('8400.00', 'MAINTENANCE', prPartial)], '2029-04-30')).splitIds[0] as string;
    const across: Performance = {
      from: day('2029-02-01'),
      until: day('2029-04-15'),
      progress: [
        { through: day('2029-02-28'), amount: eur('2100.00') },
        { through: day('2029-03-15'), amount: eur('5600.00') },
      ],
      progressEstimated: false,
    };
    const partial = await classify({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: partialSplit,
      treatment: 'CAPITALIZED',
      sourceReferences: ['Leistungsstand des Unternehmers (synthetisch)'],
      anschaffungsnaheAcquisitionId: acqPartial,
      performance: across,
      partialTreatment: true,
    });
    const deductible = await classify({
      sourceType: 'TRANSACTION_SPLIT',
      sourceId: partialSplit,
      supersedes: partial.id,
      notes: 'Rückabwicklung der Teilbehandlung (synthetisch)',
      sourceReferences: ['Rechnung 2029-17 (synthetisch)'],
      performance: { ...across, progress: [], progressEstimated: null },
    });
    const reviewed = await ctx.classifications.reviewClassification(
      deductible.id,
      REALM,
      { kind: 'ADVISOR_CONFIRM', advisorPartyId: advisor, note: 'geprüft (synthetisch)' },
      actor,
    );
    if (reviewed.kind !== 'REVIEWED') throw new Error(JSON.stringify(reviewed));
    all.push(partial, deductible);

    // A refund of an earlier year, counted in a stated tax year (§58A).
    const prInsurance = await propertyReference();
    const refundSplit = (await booked([split('80.00', 'INSURANCE', prInsurance)], '2027-03-01', 'INFLOW')).splitIds[0] as string;
    all.push(await classify({ sourceType: 'TRANSACTION_SPLIT', sourceId: refundSplit, taxCategory: 'INSURANCE', taxYear: 2027, refundOfYear: 2026 }));

    // On the anschaffungsnahe check: annually recurring, excluded as annual maintenance (§58B Amendment, 0093).
    const prRecurring = await propertyReference();
    await acquisition(prRecurring);
    const recurringSplit = (await booked([split('24000.00', 'MAINTENANCE', prRecurring)], '2027-05-20')).splitIds[0] as string;
    all.push(
      await classify({
        sourceType: 'TRANSACTION_SPLIT',
        sourceId: recurringSplit,
        treatment: 'CAPITALIZED',
        sourceReferences: ['Wartungsvertrag (synthetisch)'],
        netAmount: eur('20168.07'),
        performance: { from: day('2027-04-01'), until: day('2027-04-30'), progress: [], progressEstimated: null },
        annuallyRecurring: true,
        anschaffungsnaheTreatment: 'EXCLUDED',
        anschaffungsnaheExclusionReason: 'ANNUAL_MAINTENANCE',
      }),
    );

    // A Loan's interest split naming its construction-period record, with the lender's interest period (§59E, §58L L4).
    const cpi = await constructionRecords();
    const interestSplit = (await booked([{ ...split('450.01', 'LOAN_INTEREST', null), loanId: cpi.loanId }], '2028-06-30')).splitIds[0] as string;
    all.push(
      await classify({
        sourceType: 'TRANSACTION_SPLIT',
        sourceId: interestSplit,
        taxCategory: 'LOAN_INTEREST',
        constructionPeriodInterestId: cpi.ofLoan,
        interestPeriod: { from: day('2028-04-01'), until: day('2028-06-30') },
      }),
    );

    // A deposit closed RETAINED (400.00 kept on 2027-06-30).
    const deposit = created(
      await deposits.create(
        {
          mreRealmId: REALM,
          mreTenantId: '6512f0c2a1c7145000000001',
          expectedAmount: eur('3000.00'),
          expectedAmountSource: 'REQUEST',
          holdingFinancialAccountId: null,
          interestBearing: false,
          notes: null,
        },
        actor,
      ),
    ).deposit;
    const depositSplit = (amount: string): SplitInput => ({ ...split(amount, 'SECURITY_DEPOSIT', null), securityDepositId: deposit.id });
    await booked([depositSplit('3000.00')], '2026-01-02', 'INFLOW');
    await booked([depositSplit('2600.00')], '2027-06-20');
    const closed = await deposits.close(
      deposit.id,
      REALM,
      { closingDate: day('2027-06-30'), reason: 'RETAINED', closingNote: 'Mietrückstand (synthetisch)' },
      actor,
    );
    if (closed.kind !== 'CLOSED') throw new Error(JSON.stringify(closed));
    all.push(await classify({ sourceType: 'DEPOSIT_CLOSING', sourceId: deposit.id, taxCategory: 'RETAINED_DEPOSIT_RENT', treatment: 'INCOME' }));

    // A WEG reserve withdrawal distributed under § 82b, and a special assessment's use.
    const { membershipId } = await member();
    const reserveStatement = await statement(membershipId);
    all.push(
      await classify({
        sourceType: 'WEG_RESERVE_WITHDRAWAL',
        sourceId: reserveStatement,
        sourcePosition: 1,
        taxCategory: 'WEG_SPENDING',
        treatment: 'DISTRIBUTED_82B',
        distributionYears: 3,
        mostlyResidentialConfirmed: true,
        netAmount: eur('840.34'),
      }),
    );
    const use = await assessment(membershipId, [{ position: 1, date: '2026-04-01', unitShare: '5000.00' }]);
    all.push(await classify({ sourceType: 'WEG_ASSESSMENT_USE', sourceId: use, sourcePosition: 1, taxCategory: 'WEG_SPENDING' }));

    // A WEG cost line capitalised on the check, itemised (§58M Amendment, 0083).
    const { membershipId: lineMember, pr: linePr } = await member();
    const lineStatement = await statement(lineMember, {
      financialYear: 2027,
      periodFrom: day('2027-01-01'),
      periodUntil: day('2027-12-31'),
      costLines: [costLine(3, 'Instandsetzung Fassade (synthetisch)', '2000.00')],
    });
    const lineAcquisition = await acquisition(linePr);
    all.push(
      await classify({
        sourceType: 'WEG_STATEMENT_COST_LINE',
        sourceId: lineStatement,
        sourcePosition: 3,
        treatment: 'CAPITALIZED',
        anschaffungsnaheAcquisitionId: lineAcquisition,
        itemized: true,
        sourceReferences: ['Rechnung der Verwaltung (synthetisch)'],
        netAmount: eur('1680.67'),
        performance: { from: day('2027-06-01'), until: day('2027-07-15'), progress: [], progressEstimated: null },
      }),
    );

    return { classifications: await Promise.all(all.map(reread)), cpi };
  }

  let built: Awaited<ReturnType<typeof classifications>>;
  beforeAll(async () => {
    built = await classifications();
  }, 60_000);

  const sourceOf = (types: readonly TaxClassification['sourceType'][]) => (c: TaxClassification) => (types.includes(c.sourceType) ? c.sourceId : null);
  const positionOf = (type: TaxClassification['sourceType']) => (c: TaxClassification) => (c.sourceType === type ? c.sourcePosition : null);

  it('tax_classification: one classification per kind of source and treatment, one superseded, set every column', async () => {
    const map: ColumnMap<TaxClassification> = {
      id: (c) => c.id,
      mre_realm_id: (c) => c.mreRealmId,
      source_type: (c) => c.sourceType,
      transaction_split_id: sourceOf(['TRANSACTION_SPLIT']),
      tax_category: (c) => c.taxCategory,
      treatment: (c) => c.treatment,
      review_state: (c) => c.reviewState,
      rule_code: (c) => c.rule.ruleCode,
      rule_version: (c) => c.rule.version,
      advisor_party_id: (c) => c.advisorPartyId,
      notes: (c) => c.notes,
      source_references: (c) => c.sourceReferences,
      supersedes_id: (c) => c.supersedes,
      superseded_by: (c) => c.supersededBy,
      superseded_at: (c) => c.supersededAt,
      created_at: (c) => c.createdAt,
      created_by: (c) => c.createdBy,
      version: (c) => c.version,
      tax_year: (c) => c.taxYear,
      refund_of_year: (c) => c.refundOfYear,
      security_deposit_id: sourceOf(['DEPOSIT_CLOSING']),
      deposit_closing_date: (c) => c.depositClosing?.closingDate ?? null,
      deposit_retained_amount: (c) => c.depositClosing?.retainedAmount.amount ?? null,
      weg_annual_statement_id: sourceOf(['WEG_RESERVE_WITHDRAWAL', 'WEG_STATEMENT_COST_LINE']),
      weg_reserve_position: positionOf('WEG_RESERVE_WITHDRAWAL'),
      weg_withdrawal_unit_share: (c) => c.reserveWithdrawal?.unitShare.amount ?? null,
      weg_special_assessment_id: sourceOf(['WEG_ASSESSMENT_USE']),
      weg_use_position: positionOf('WEG_ASSESSMENT_USE'),
      weg_use_date: (c) => c.assessmentUse?.date ?? null,
      weg_use_unit_share: (c) => c.assessmentUse?.unitShare.amount ?? null,
      net_amount: (c) => c.netAmount?.amount ?? null,
      annually_recurring: (c) => c.annuallyRecurring,
      distribution_years: (c) => c.distributionYears,
      mostly_residential_confirmed: (c) => c.mostlyResidentialConfirmed,
      anschaffungsnahe_acquisition_id: (c) => c.anschaffungsnaheAcquisitionId,
      treatment_rule_code: (c) => c.treatmentRule?.ruleCode ?? null,
      treatment_rule_version: (c) => c.treatmentRule?.version ?? null,
      construction_period_interest_id: (c) => c.constructionPeriodInterestId,
      performed_from: (c) => c.performance?.from ?? null,
      performed_until: (c) => c.performance?.until ?? null,
      performance_progress_estimated: (c) => c.performance?.progressEstimated ?? null,
      created_txid: CREATED_TXID,
      partial_treatment: (c) => (c.treatmentParts ?? []).length > 0,
      weg_cost_line_position: positionOf('WEG_STATEMENT_COST_LINE'),
      weg_cost_line_unit_share: (c) => c.costLine?.unitShare.amount ?? null,
      interest_period_from: (c) => c.interestPeriod?.from ?? null,
      interest_period_until: (c) => c.interestPeriod?.until ?? null,
      cost_line_itemized: (c) => c.costLine?.itemized ?? false,
      anschaffungsnahe_treatment: (c) => c.anschaffungsnaheTreatment ?? null,
      anschaffungsnahe_exclusion_reason: (c) => c.anschaffungsnaheExclusionReason ?? null,
    };
    await expectRoundTrip(ctx.pool, 'tax_classification', map, built.classifications.map(byId));
  });

  it('tax_classification_performance_progress: the evidenced points of a performance, by position, set every column', async () => {
    const points: StoredRecord<Point>[] = built.classifications.flatMap((classification) =>
      (classification.performance?.progress ?? []).map((_, index) => ({
        record: { classification, position: index + 1 },
        where: { classification_id: classification.id, position: String(index + 1) },
      })),
    );
    const point = (p: Point) => p.classification.performance?.progress[p.position - 1];
    const map: ColumnMap<Point> = {
      classification_id: (p) => p.classification.id,
      position: (p) => p.position,
      through: (p) => point(p)?.through,
      amount: (p) => point(p)?.amount.amount,
      created_txid: CREATED_TXID,
    };
    await expectRoundTrip(ctx.pool, 'tax_classification_performance_progress', map, points);
  });

  it('tax_classification_treatment_part: the two parts of a partial treatment set every column', async () => {
    const parts: StoredRecord<Part>[] = built.classifications.flatMap((classification) =>
      (classification.treatmentParts ?? []).map((p) => ({
        record: { classification, position: p.position },
        where: { classification_id: classification.id, position: String(p.position) },
      })),
    );
    const part = (p: Part) => (p.classification.treatmentParts ?? []).find((t) => t.position === p.position);
    const map: ColumnMap<Part> = {
      classification_id: (p) => p.classification.id,
      position: (p) => p.position,
      treatment: (p) => part(p)?.treatment,
      amount: (p) => part(p)?.amount.amount,
      created_txid: CREATED_TXID,
    };
    await expectRoundTrip(ctx.pool, 'tax_classification_treatment_part', map, parts);
  });

  const cpiRecords = async () =>
    Promise.all(
      [built.cpi.ofLoan, built.cpi.ofProperties].map(async (id) => {
        const found = await records.find(id, REALM);
        if (found === undefined) throw new Error(`record ${id} not found`);
        return found.record;
      }),
    );

  it('construction_period_interest: a Loan’s record confirmed by an advisor and a voided record of PropertyReferences set every column', async () => {
    const map: ColumnMap<ConstructionPeriodInterest> = {
      id: (r) => r.id,
      mre_realm_id: (r) => r.mreRealmId,
      loan_id: (r) => r.loanId,
      measure: (r) => r.measure,
      herstellung_from: (r) => r.herstellungFrom,
      herstellung_until: (r) => r.herstellungUntil,
      use_intent: (r) => r.useIntent,
      advance_expense_deductible: (r) => r.advanceExpenseDeductible,
      building_funds_share_numerator: (r) => r.buildingFundsShare.numerator,
      building_funds_share_denominator: (r) => r.buildingFundsShare.denominator,
      earlier_years_treatment: (r) => r.earlierYearsTreatment,
      source_references: (r) => r.sourceReferences,
      notes: (r) => r.notes,
      review_state: (r) => r.reviewState,
      advisor_party_id: (r) => r.advisorPartyId,
      status: (r) => r.status,
      voided_at: (r) => r.voidedAt,
      void_reason: (r) => r.voidReason,
      created_at: (r) => r.createdAt,
      created_by: (r) => r.createdBy,
      updated_at: (r) => r.updatedAt,
      version: (r) => r.version,
    };
    await expectRoundTrip(ctx.pool, 'construction_period_interest', map, (await cpiRecords()).map(byId));
  });

  it('construction_period_interest_property: the PropertyReferences of both records set every column', async () => {
    const rows: StoredRecord<RecordProperty>[] = (await cpiRecords()).flatMap((record) =>
      record.propertyReferenceIds.map((propertyReferenceId) => ({
        record: { record, propertyReferenceId },
        where: { record_id: record.id, property_reference_id: propertyReferenceId },
      })),
    );
    const map: ColumnMap<RecordProperty> = {
      record_id: (p) => p.record.id,
      mre_realm_id: (p) => p.record.mreRealmId,
      property_reference_id: (p) => p.propertyReferenceId,
    };
    await expectRoundTrip(ctx.pool, 'construction_period_interest_property', map, rows);
  });
});
