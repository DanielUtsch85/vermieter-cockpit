import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TaxClassificationDto, TaxYearAcknowledgementDto } from '../api/tax-classifications';
import type { TaxYearDto } from '../api/tax-years';
import type { UseStatementDto } from '../api/use-statements';
import { KAI, NORA } from '../financing/fixtures.test-support';
import { PROPERTY, TX } from '../transactions/fixtures.test-support';

/**
 * Synthetic tax-year views for „Steuern“ (VC-X-131 test 1): each answer is built by the backend's own DTO builder
 * (`taxYearDto` of `api/tax-years.ts`, loaded by path in the test only, as the Durchstich's real mappings are) from a
 * view of the domain's shape (`domains/taxation/tax-year-response.ts`) with the backend's `Money`, so the cockpit sees
 * exactly the shape the route sends. No real names, addresses or amounts; totals are deliberately not the sums of their
 * lines (a browser sum turns a test red).
 */

const backendSrc = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../services/de-backend/src');
const load = async <T>(path: string): Promise<T> => (await import(/* @vite-ignore */ resolve(backendSrc, path))) as T;

interface Money {
  toJSON(): { amount: string; currency: string };
}

export interface TaxFixtures {
  readonly money: (amount: string) => Money;
  /** The backend's `taxYearDto` over a domain view. */
  readonly dto: (view: Record<string, unknown>) => TaxYearDto;
  /** The backend's `classificationDto` over a domain classification (code PR 2). */
  readonly classificationDto: (classification: Record<string, unknown>) => TaxClassificationDto;
  /** The backend's `acknowledgementDto` over a domain acknowledgement (code PR 2). */
  readonly acknowledgementDto: (acknowledgement: Record<string, unknown>) => TaxYearAcknowledgementDto;
  /** The backend's `useStatementDto` over a domain use statement (VC-X-134 code PR 2). */
  readonly useStatementDto: (statement: Record<string, unknown>) => UseStatementDto;
}

export async function loadTaxFixtures(): Promise<TaxFixtures> {
  const shared = await load<{ Money: { of(amount: string, currency: string): Money } }>('shared/index.ts');
  const api = await load<{ taxYearDto: (view: unknown) => TaxYearDto }>('api/tax-years.ts');
  const classifications = await load<{ classificationDto: (c: unknown) => TaxClassificationDto }>('api/tax-classifications.ts');
  const statements = await load<{ acknowledgementDto: (a: unknown) => TaxYearAcknowledgementDto }>('api/tax-statements.ts');
  const uses = await load<{ useStatementDto: (s: unknown) => UseStatementDto }>('api/use-statements.ts');
  return {
    money: (amount) => shared.Money.of(amount, 'EUR'),
    dto: (view) => api.taxYearDto(view),
    classificationDto: (c) => classifications.classificationDto(c),
    acknowledgementDto: (a) => statements.acknowledgementDto(a),
    useStatementDto: (u) => uses.useStatementDto(u),
  };
}

export const YEAR = 2025;
export const SPLIT_RENT = '3e1c5f4b-6a7d-4e8f-9a01-a2b3c4d5e6f7';
export const SPLIT_REPAIR = '4f2d6a5c-7b8e-4f90-8b12-b3c4d5e6f708';
export const DEPOSIT = '5a3e7b6d-8c9f-4a01-9c23-c4d5e6f70819';
export const OWNERSHIP_NORA = '6b4f8c7e-9d0a-4b12-8d34-d5e6f708192a';
export const OWNERSHIP_KAI = '7c5a9d8f-0e1b-4c23-9e45-e6f708192a3b';
export { KAI, NORA, PROPERTY };

/** A domain item (`TaxYearItem`): a rent booking of 2025, unless overridden. */
export function item(f: TaxFixtures, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sourceType: 'TRANSACTION_SPLIT',
    sourceId: SPLIT_RENT,
    sourcePosition: null,
    transactionId: TX,
    date: '2025-03-03',
    dateSource: 'BOOKING',
    taxYear: YEAR,
    direction: 'INFLOW',
    amount: f.money('910.00'),
    lineAmount: f.money('910.00'),
    taxCategory: 'RENT',
    treatment: 'INCOME',
    reviewState: 'SUGGESTED',
    origin: 'DEFAULT',
    classificationId: null,
    rule: { ruleCode: 'DE_TAX_RENT', version: 1 },
    treatmentRule: null,
    attribution: null,
    refund: null,
    distribution: null,
    suggestion: null,
    share: null,
    flags: [],
    notAttributed: null,
    loanAllocation: null,
    ...overrides,
  };
}

export const line = (f: TaxFixtures, category: string, total: string, items: readonly Record<string, unknown>[] = [], subtotals: unknown = null) => ({
  line: category,
  taxCategory: category,
  total: f.money(total),
  itemCount: items.length,
  subtotals,
  items,
});

/** An AfA item (`AfaItem`) of the building, with an open AfA flag. */
export function afaItem(f: TaxFixtures): Record<string, unknown> {
  return {
    assetId: '8d6b0e9a-1f2c-4d34-8f56-f708192a3b4c',
    assetType: 'BUILDING',
    description: null,
    componentId: '9e7c1f0b-2a3d-4e45-9a67-08192a3b4c5d',
    kind: 'ACQUISITION',
    acquisitionId: null,
    source: null,
    basis: f.money('187000.00'),
    rate: null,
    start: null,
    months: 12,
    amount: f.money('3741.00'),
    rule: null,
    share: null,
    href: '/api/v1/depreciation-assets/8d6b0e9a-1f2c-4d34-8f56-f708192a3b4c',
    flags: [{ code: 'DEPRECIATION_METHOD_NOT_CONFIRMED', level: 'OPEN', details: { assetId: 'a' } }],
  };
}

const afaLine = (f: TaxFixtures, line: string, total: string, items: readonly Record<string, unknown>[]) => ({
  line,
  taxCategory: null,
  total: f.money(total),
  itemCount: items.length,
  subtotals: null,
  items,
});

const result = (f: TaxFixtures, amount: string, basis: string) => ({ amount: f.money(amount), kind: amount.startsWith('-') ? 'LOSS' : 'SURPLUS', basis });

/** An owner's totals (`TaxYearTotals`): lines without items. */
function totals(f: TaxFixtures, einnahmen: string, werbungskosten: string, amount: string, basis: string) {
  return {
    einnahmen: { total: f.money(einnahmen), lines: [{ line: 'RENT', taxCategory: 'RENT', total: f.money(einnahmen), itemCount: 1, subtotals: null }] },
    werbungskosten: { total: f.money(werbungskosten), lines: [] },
    result: result(f, amount, basis),
    capitalized: { total: f.money('0.00') },
  };
}

export interface ViewOptions {
  readonly basis?: string;
  readonly final?: boolean;
  readonly ownerPartyId?: string | null;
  readonly withAfa?: boolean;
  readonly overrides?: Record<string, unknown>;
  /** Code PR 2: fields of the repair item (its `classificationId`, its flags). */
  readonly repair?: Record<string, unknown>;
  /** Code PR 2: further year flags (`ATTRIBUTION_INPUT_CHANGED`). */
  readonly yearFlags?: readonly Record<string, unknown>[];
}

/**
 * A property-level view of 2025 (or an owner's with `ownerPartyId`): rent 910,00 €, a repair 1.230,40 € as § 82b with
 * subtotals, an AfA of the building (`withAfa`), a not attributed deposit, an unclassified and a not relevant booking,
 * two owners and a not owned part.
 */
export function view(f: TaxFixtures, options: ViewOptions = {}): TaxYearDto {
  const basis = options.basis ?? 'BEFORE_DEPRECIATION';
  const ownerPartyId = options.ownerPartyId ?? null;
  const ownerLevel = ownerPartyId !== null;
  const rent = item(f, ownerLevel ? { share: { ownershipId: OWNERSHIP_NORA, share: '1/2', amount: f.money('455.00') } } : {});
  const repair = item(f, {
    sourceId: SPLIT_REPAIR,
    date: '2025-05-12',
    direction: 'OUTFLOW',
    amount: f.money('1230.40'),
    lineAmount: f.money('1230.40'),
    taxCategory: 'MAINTENANCE',
    treatment: 'DEDUCTIBLE',
    reviewState: 'USER_CONFIRMED',
    origin: 'CLASSIFICATION',
    rule: { ruleCode: 'DE_TAX_MAINTENANCE', version: 2 },
    attribution: { rule: { ruleCode: 'DE_TAX_CASH_TIMING', version: 1 }, proposedYear: YEAR, overridden: true },
    flags: [{ code: 'DUE_DATE_ASSUMED', level: 'INFORMATIVE', details: { dueDate: '2025-05-10' } }],
    ...options.repair,
  });
  const view: Record<string, unknown> = {
    propertyReferenceId: PROPERTY,
    year: YEAR,
    ownerPartyId,
    level: ownerLevel ? 'OWNER' : 'PROPERTY',
    computedOn: '2026-06-15',
    einnahmen: { total: f.money('911.11'), lines: [line(f, 'RENT', '910.00', [rent]), line(f, 'OTHER_INCOME', '0.00')] },
    werbungskosten: {
      total: f.money('4972.03'),
      lines: [
        line(f, 'MAINTENANCE', '1230.40', [repair], { immediate: f.money('1230.40'), distributed82b: f.money('0.00') }),
        line(f, 'LOAN_INTEREST', '0.00'),
      ],
      ...(options.withAfa === true ? { afaLines: [afaLine(f, 'AFA_BUILDING', '3741.00', [afaItem(f)]), afaLine(f, 'AFA_SEPARATE_ASSETS', '0.00', [])] } : {}),
    },
    depreciation: {
      status: options.withAfa === true ? 'AVAILABLE' : 'DEPRECIATION_NOT_AVAILABLE',
      amount: options.withAfa === true ? f.money('3741.00') : null,
      assets: [],
      gaps: options.withAfa === true ? [] : [{ code: 'NO_ASSET', assetId: null, componentId: null, ownerPartyIds: [], details: {} }],
      note: 'Ergebnis vor AfA; die AfA ist nicht berechenbar, siehe gaps.',
    },
    result: result(f, '-4060.92', basis),
    capitalized: { total: f.money('0.00'), items: [] },
    notInView: {
      items: [
        item(f, {
          sourceId: '0a8d2a1c-3b4e-4f56-8b78-192a3b4c5d6e',
          taxCategory: 'NOT_RELEVANT',
          treatment: 'NOT_RELEVANT',
          amount: f.money('77.70'),
          lineAmount: null,
        }),
      ],
    },
    unclassified: {
      items: [
        item(f, {
          sourceId: '1b9e3b2d-4c5f-4a67-9c89-2a3b4c5d6e7f',
          taxCategory: 'UNCLASSIFIED',
          treatment: null,
          amount: f.money('66.60'),
          lineAmount: null,
          flags: [{ code: 'UNCLASSIFIED', level: 'OPEN', details: null }],
        }),
      ],
    },
    notAttributed: {
      items: [
        item(f, {
          sourceType: 'DEPOSIT_CLOSING',
          sourceId: DEPOSIT,
          transactionId: null,
          dateSource: 'CLOSING',
          direction: null,
          amount: f.money('55.50'),
          lineAmount: null,
          taxCategory: 'RETAINED_DEPOSIT_DAMAGES',
          notAttributed: { reason: 'NO_RECONCILED_RENT', candidates: [], href: `/api/v1/security-deposits/${DEPOSIT}` },
        }),
      ],
    },
    acquisitions: [],
    owners: ownerLevel
      ? null
      : [
          { ownerPartyId: NORA, ownershipIds: [OWNERSHIP_NORA], ...totals(f, '455.00', '615.20', '-160.20', basis) },
          { ownerPartyId: KAI, ownershipIds: [OWNERSHIP_KAI], ...totals(f, '444.44', '600.01', '-155.57', basis) },
        ],
    notOwned: ownerLevel ? null : totals(f, '11.56', '14.19', '-2.63', basis),
    flags: [
      ...(ownerLevel
        ? []
        : [{ code: 'OWNERSHIP_INCOMPLETE', details: { itemCount: 1, notOwnedTotal: { amount: '-2.63', currency: 'EUR' }, firstDate: '2025-03-03' } }]),
      { code: 'LOAN_INTEREST_NOT_ATTRIBUTED', details: { loanIds: ['loan-1'], interestTotal: { amount: '321.09', currency: 'EUR' }, splitIds: ['s-1'] } },
      ...(options.withAfa === true
        ? [{ code: 'DEPRECIATION_SCHEDULE_NOT_RECORDED', details: { assetId: 'a' } }]
        : [{ code: 'DEPRECIATION_NOT_AVAILABLE', details: { gaps: [] } }]),
      ...(options.yearFlags ?? []),
    ],
    review:
      options.final === true
        ? {
            final: true,
            open: [],
            info: [{ code: 'DUE_DATE_ASSUMED', count: 1 }],
            reviewStates: { SUGGESTED: 3, USER_CONFIRMED: 1, ADVISOR_CONFIRMED: 0, NEEDS_REVIEW: 0 },
          }
        : {
            final: false,
            open: [
              { code: 'UNCLASSIFIED', count: 1 },
              { code: 'LOAN_INTEREST_NOT_ATTRIBUTED', count: 1 },
              { code: 'OWNERSHIP_INCOMPLETE', count: 1 },
              { code: options.withAfa === true ? 'DEPRECIATION_SCHEDULE_NOT_RECORDED' : 'DEPRECIATION_NOT_AVAILABLE', count: 1 },
              ...(options.withAfa === true ? [{ code: 'DEPRECIATION_METHOD_NOT_CONFIRMED', count: 2 }] : [{ code: 'NO_ASSET', count: 1 }]),
            ],
            info: [{ code: 'DUE_DATE_ASSUMED', count: 1 }],
            reviewStates: { SUGGESTED: 3, USER_CONFIRMED: 1, ADVISOR_CONFIRMED: 0, NEEDS_REVIEW: 0 },
          },
    ruleVersions: [
      { ruleCode: 'DE_TAX_MAINTENANCE', version: 1, title: 'Erhaltungsaufwand', legalBasis: '§ 9 EStG', status: 'SUPERSEDED', itemCount: 0 },
      { ruleCode: 'DE_TAX_MAINTENANCE', version: 2, title: 'Erhaltungsaufwand', legalBasis: '§ 9 EStG', status: 'ACTIVE', itemCount: 1 },
    ],
    // §58ZA (VC-X-134): the domain view's block `use`, which the backend's `taxYearDto` maps; a FULL_RENT statement over
    // the year, so no use flag belongs to this view (the use views of code PR 2 are `useView` below).
    use: { statementId: STATEMENT, periods: [usePeriod()], uncovered: [], ruleVersion: 'DE_REDUCED_RENT@1' },
    ...options.overrides,
  };
  return f.dto(view);
}

export const CLASSIFICATION = '2c0f4c3e-5d6f-4a78-9b90-3b4c5d6e7f80';
export const CLASSIFICATION_OLD = '3d1a5d4f-6e7a-4b89-8ca1-4c5d6e7f8091';
export const AUDIT_RECORD = '6F1C2A9E-0000-4000-8000-000000000301';
export const ACKNOWLEDGEMENT = '7a2b6e5f-8c9d-4e01-9f23-5d6e7f8091a2';
/** A change fingerprint as §58E sends it: 64 lower-case hex digits (synthetic, the hash of nothing). */
export const FINGERPRINT = '9b2e6c1f0d8a4e7b3c5a2f1e0d9c8b7a6f5e4d3c2b1a09f8e7d6c5b4a3928170';

/** A domain classification (`TaxClassification`) of the repair split: MAINTENANCE, DEDUCTIBLE, confirmed, version 3. */
export function classification(f: TaxFixtures, overrides: Record<string, unknown> = {}): TaxClassificationDto {
  return f.classificationDto({
    id: CLASSIFICATION,
    sourceType: 'TRANSACTION_SPLIT',
    sourceId: SPLIT_REPAIR,
    sourcePosition: null,
    taxCategory: 'MAINTENANCE',
    treatment: 'DEDUCTIBLE',
    reviewState: 'USER_CONFIRMED',
    rule: { ruleCode: 'DE_TAX_MAINTENANCE', version: 2 },
    treatmentRule: null,
    advisorPartyId: null,
    notes: null,
    sourceReferences: [],
    taxYear: null,
    refundOfYear: null,
    depositClosing: null,
    reserveWithdrawal: null,
    assessmentUse: null,
    netAmount: null,
    annuallyRecurring: false,
    distributionYears: null,
    mostlyResidentialConfirmed: null,
    anschaffungsnaheAcquisitionId: null,
    constructionPeriodInterestId: null,
    performance: null,
    supersedes: CLASSIFICATION_OLD,
    supersededBy: null,
    supersededAt: null,
    createdAt: new Date('2026-02-10T09:00:00.000Z'),
    createdBy: 'nutzer-1',
    version: 3,
    ...overrides,
  });
}

/** A domain acknowledgement (`TaxYearAcknowledgement`) of the change `AUDIT_RECORD`, active, version 1. */
export function acknowledgement(f: TaxFixtures, overrides: Record<string, unknown> = {}): TaxYearAcknowledgementDto {
  return f.acknowledgementDto({
    acknowledgementId: ACKNOWLEDGEMENT,
    propertyReferenceId: PROPERTY,
    year: YEAR,
    status: 'ACTIVE',
    change: {
      auditRecordId: AUDIT_RECORD.toLowerCase(),
      kind: 'RENT_DUE_DAYS_AMENDED',
      entityType: 'RentalContractReference',
      entityId: '8b3c7f6a-9d0e-4f12-8a34-6e7f8091a2b3',
      recordedAt: new Date('2026-03-01T08:00:00.000Z'),
      fingerprint: FINGERPRINT,
      items: [{ sourceId: SPLIT_RENT, yearBefore: YEAR, yearAfter: YEAR + 1 }],
    },
    reason: 'Erklärung noch nicht abgegeben (synthetisch)',
    acknowledgedAt: new Date('2026-04-02T10:00:00.000Z'),
    acknowledgedBy: 'nutzer-1',
    withdrawnAt: null,
    withdrawnBy: null,
    withdrawReason: null,
    version: 1,
    ...overrides,
  });
}

/** The year flag `ATTRIBUTION_INPUT_CHANGED` with one change (§58E "The flag, additively"); open while not acknowledged. */
export function changeFlag(acknowledged = false): { code: string; details: unknown } {
  return {
    code: 'ATTRIBUTION_INPUT_CHANGED',
    details: [
      {
        kind: 'RENT_DUE_DAYS_AMENDED',
        entityType: 'RentalContractReference',
        entityId: '8b3c7f6a-9d0e-4f12-8a34-6e7f8091a2b3',
        rentalContractReferenceId: '8b3c7f6a-9d0e-4f12-8a34-6e7f8091a2b3',
        changedEntries: [],
        auditRecordId: AUDIT_RECORD,
        amendedAt: '2026-03-01T08:00:00.000Z',
        changeFingerprint: FINGERPRINT,
        acknowledgement: acknowledged ? { acknowledgementId: ACKNOWLEDGEMENT, acknowledgedAt: '2026-04-02T10:00:00.000Z', acknowledgedBy: 'nutzer-1' } : null,
        items: [{ sourceId: SPLIT_RENT, yearBefore: YEAR, yearAfter: YEAR + 1 }],
      },
    ],
  };
}

/** `PROPERTY_PART_CHANGED` with one change in §58G's part shape (its kind, the set's keys, the item's two parts). */
export function partChangeFlag(): { code: string; details: unknown } {
  return {
    code: 'PROPERTY_PART_CHANGED',
    details: [
      {
        kind: 'LOAN_ALLOCATION_APPENDED_IN_PAST',
        entityType: 'Loan',
        entityId: '5d6e7f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f',
        loanId: '5d6e7f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f',
        auditRecordId: AUDIT_RECORD,
        amendedAt: '2026-03-02T08:00:00.000Z',
        changeFingerprint: FINGERPRINT,
        acknowledgement: null,
        items: [
          {
            sourceId: SPLIT_REPAIR,
            stateBefore: 'IN_VIEW',
            partBefore: { amount: '100.00', currency: 'EUR' },
            stateAfter: 'IN_VIEW',
            partAfter: { amount: '80.00', currency: 'EUR' },
          },
        ],
      },
    ],
  };
}

/** `OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER` with one entry in §58N's shape: no `kind`, no items, `recordedAt`. */
export function ownershipStartFlag(): { code: string; details: unknown } {
  return {
    code: 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
    details: [
      {
        acquisitionId: '6e7f8091-a2b3-4c4d-8e5f-6a7b8c9d0e1f',
        ownershipStart: '2025-02-01',
        economicTransferDate: '2025-03-01',
        level: 'OPEN',
        auditRecordId: AUDIT_RECORD,
        recordedAt: '2026-03-03T08:00:00.000Z',
        changeFingerprint: FINGERPRINT,
        acknowledgement: null,
      },
    ],
  };
}

/** §58ZA (VC-X-134 code PR 2): the VALID use statement of the default view. */
export const STATEMENT = '8c3d7f6a-9e0b-4f12-a345-6e7f8091a2b3';
export const STATEMENT_OLD = '9d4e8a7b-0f1c-4a23-b456-7f8091a2b3c4';

/** A period of the view's block `use` in the domain's shape: FULL_RENT over the year, share 1, unless overridden. */
export function usePeriod(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    from: `${YEAR}-01-01`,
    until: `${YEAR}-12-31`,
    days: 365,
    use: 'FULL_RENT',
    agreedRent: null,
    localRent: null,
    localRentBasis: null,
    ratio: null,
    ratioPercent: null,
    forecast: null,
    band: null,
    tier: null,
    share: { numerator: '1', denominator: '1' },
    applied: false,
    ...overrides,
  };
}

/**
 * A REDUCED_RENT period whose ratio, percent and share deliberately do not fit its rents (test 4: 600,00 € of 1.000,00 €
 * is 3/5, the answer says 5/12 and 41.67 %): the cockpit shows what is sent, never what the rents would give.
 */
export function reducedPeriod(f: TaxFixtures, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return usePeriod({
    from: `${YEAR}-07-01`,
    until: `${YEAR}-12-31`,
    days: 184,
    use: 'REDUCED_RENT',
    agreedRent: f.money('600.00'),
    localRent: f.money('1000.00'),
    localRentBasis: 'MIETSPIEGEL',
    ratio: { numerator: '5', denominator: '12' },
    ratioPercent: '41.67',
    forecast: null,
    band: 'BELOW_HALF',
    tier: 'PARTIAL',
    share: { numerator: '5', denominator: '12' },
    ...overrides,
  });
}

/** A domain use statement (`UseStatement`) of the view's property and year: VALID, FULL_RENT over the year, version 1. */
export function useStatement(f: TaxFixtures, overrides: Record<string, unknown> = {}): UseStatementDto {
  return f.useStatementDto({
    id: STATEMENT,
    propertyReferenceId: PROPERTY,
    year: YEAR,
    status: 'VALID',
    periods: [
      {
        from: `${YEAR}-01-01`,
        until: `${YEAR}-12-31`,
        use: 'FULL_RENT',
        agreedRent: null,
        agreedRentEvidence: null,
        localRent: null,
        localRentBasis: null,
        localRentEvidence: null,
        forecast: null,
        forecastEvidence: null,
      },
    ],
    notes: null,
    voidedAt: null,
    voidReason: null,
    createdAt: new Date('2026-02-01T09:00:00.000Z'),
    version: 1,
    ...overrides,
  });
}
