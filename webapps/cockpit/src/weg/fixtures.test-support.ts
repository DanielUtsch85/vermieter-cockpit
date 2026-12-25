import type { MreRealmProperty } from '../api/properties';
import type { PropertyReferenceDto } from '../api/transactions';
import type { WegAnnualStatementDto, WegSpecialAssessmentDto, WegStatementComparisonDto } from '../api/weg-statements';
import type { WegDto, WegEconomicPlanDto, WegMembershipDto } from '../api/wegs';
import type { HausgeldProposalDto, SettlementProposalDto } from '../api/weg-proposals';
import { NORA, PROPERTY_2 } from '../financing/fixtures.test-support';
import { property, PROPERTY, REALM_A, TX } from '../transactions/fixtures.test-support';

/** Synthetic WEGs, memberships and plans for the area „WEG“ (VC-X-127); no real names, addresses or amounts. */

export const WEG = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
export const WEG_OTHER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
export const MEMBERSHIP = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
export const MEMBERSHIP_2 = '4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f80';
export const MEMBERSHIP_OTHER = '5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8091';
export const PLAN = '6f7a8b9c-0d1e-4f2a-9b4c-5d6e7f8091a2';
export const PLAN_2 = '7a8b9c0d-1e2f-4a3b-8c5d-6e7f8091a2b3';
export const SPLIT_TX = '8b9c0d1e-2f3a-4b4c-9d6e-7f8091a2b3c4';

const eur = (amount: string) => ({ amount, currency: 'EUR' });

export function weg(overrides: Partial<WegDto> = {}): WegDto {
  return {
    wegId: WEG,
    mreRealmId: REALM_A,
    status: 'ACTIVE',
    displayName: 'WEG Teststraße 1',
    administratorPartyId: NORA,
    financialYearStartMonth: 1,
    notes: null,
    voidedAt: null,
    voidReason: null,
    createdAt: '2026-01-10T09:00:00.000Z',
    version: 3,
    ...overrides,
  };
}

export function membership(overrides: Partial<WegMembershipDto> = {}): WegMembershipDto {
  return {
    membershipId: MEMBERSHIP,
    mreRealmId: REALM_A,
    wegId: WEG,
    propertyReferenceId: PROPERTY,
    miteigentumsanteil: '125.5/10000',
    validFrom: '2026-01-01',
    validUntil: null,
    status: 'ACTIVE',
    voidedAt: null,
    voidReason: null,
    sourceReferences: [],
    notes: null,
    createdAt: '2026-01-10T09:00:00.000Z',
    version: 2,
    ...overrides,
  };
}

export function plan(overrides: Partial<WegEconomicPlanDto> = {}): WegEconomicPlanDto {
  return {
    economicPlanId: PLAN,
    mreRealmId: REALM_A,
    membershipId: MEMBERSHIP,
    financialYear: 2026,
    effectiveFrom: '2026-01-01',
    resolutionDate: '2025-11-20',
    advanceDueDay: 3,
    monthlyHausgeld: eur('300.00'),
    monthlyReserveContribution: eur('50.00'),
    recoverableCosts: eur('2400.00'),
    nonRecoverableCosts: eur('1200.00'),
    income: null,
    annualReserveContribution: eur('600.00'),
    costLines: [],
    components: { recoverable: eur('200.00'), nonRecoverable: eur('100.00'), reserve: eur('50.00') },
    flags: [],
    status: 'ACTIVE',
    voidedAt: null,
    voidReason: null,
    sourceReferences: [],
    notes: null,
    createdAt: '2026-01-10T09:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

/** Two linked properties: a flat and a house (VC-X-91: „Kein WEG-Objekt“). */
export const REFERENCES: readonly PropertyReferenceDto[] = [
  property(),
  property({ propertyReferenceId: PROPERTY_2, mrePropertyId: '64b7f0c2a1b2c3d4e5f60721', displayName: 'Testhaus Einfamilienhaus' }),
];

const mreProperty = (id: string, name: string, type: string): MreRealmProperty => ({
  id,
  name,
  type,
  description: '',
  surface: null,
  price: null,
  address: [],
  status: null,
  occupantLabel: '',
  occupancyHistory: [],
});

export const MRE_PROPERTIES: readonly MreRealmProperty[] = [
  mreProperty('64b7f0c2a1b2c3d4e5f60720', 'Testhaus Wohnung 1', 'apartment'),
  mreProperty('64b7f0c2a1b2c3d4e5f60721', 'Testhaus Einfamilienhaus', 'house'),
];

/* ------------------------------------------------------------------ code PR 2: Jahresabrechnungen and Sonderumlagen */

/** Overrides whose flags may carry a code the contract does not know yet (an unknown flag is named, never dropped). */
type WithFlags<T extends { readonly flags: unknown }> = Partial<Omit<T, 'flags'>> & {
  readonly flags?: readonly { readonly code: string; readonly details: Readonly<Record<string, unknown>> }[];
};
const flagsOf = <T extends { readonly flags: unknown }>(flags: WithFlags<T>['flags']) => (flags ?? []) as unknown as T['flags'];

export const STATEMENT = '9c0d1e2f-3a4b-4c5d-8e7f-8091a2b3c4d5';
export const STATEMENT_2 = 'a0d1e2f3-4b5c-4d6e-9f80-91a2b3c4d5e6';
export const STATEMENT_PREV = 'b1e2f3a4-5c6d-4e7f-8091-a2b3c4d5e6f7';
export const ASSESSMENT = 'c2f3a4b5-6d7e-4f80-91a2-b3c4d5e6f708';
export const SETTLE_TX = 'd3a4b5c6-7e8f-4091-a2b3-c4d5e6f70819';

export function statement({ flags, ...overrides }: WithFlags<WegAnnualStatementDto> = {}): WegAnnualStatementDto {
  return {
    statementId: STATEMENT,
    mreRealmId: REALM_A,
    membershipId: MEMBERSHIP,
    financialYear: 2026,
    periodFrom: '2026-01-01',
    periodUntil: '2026-12-31',
    documentDate: null,
    resolutionDate: null,
    dueDate: null,
    supersedes: null,
    supersededBy: null,
    costLines: [
      {
        position: 1,
        account: 'Hausmeister',
        group: 'RECOVERABLE',
        allocationKey: 'MEA',
        allocationTotal: '10000',
        allocationShare: '125.5',
        totalAmount: eur('12000.00'),
        unitShare: eur('150.60'),
        classification: 'RECOVERABLE',
        classificationSource: 'PRINTED_GROUP',
      },
    ],
    recoverableSubtotal: eur('150.60'),
    nonRecoverableSubtotal: eur('0.00'),
    totalCosts: eur('150.60'),
    hausgeldRequested: eur('120.00'),
    hausgeldPaid: eur('120.00'),
    reserveRequested: null,
    reservePaid: null,
    settlementPeak: eur('30.60'),
    settlementResult: null,
    reserve: null,
    byClassification: { RECOVERABLE: eur('150.60'), NON_RECOVERABLE: eur('0.00'), RESERVE: eur('0.00') },
    status: 'DRAFT',
    confirmedAt: null,
    voidedAt: null,
    voidReason: null,
    sourceReferences: [],
    notes: null,
    createdAt: '2027-02-10T09:00:00.000Z',
    version: 4,
    ...overrides,
    flags: flagsOf<WegAnnualStatementDto>(flags),
  };
}

export function comparison({ flags, ...overrides }: WithFlags<WegStatementComparisonDto> = {}): WegStatementComparisonDto {
  const figures = (paid: string, actual: string, difference: string) => ({ paid: eur(paid), actual: eur(actual), difference: eur(difference) });
  return {
    statementId: STATEMENT,
    membershipId: MEMBERSHIP,
    propertyReferenceId: PROPERTY,
    financialYear: 2026,
    periodFrom: '2026-01-01',
    periodUntil: '2026-12-31',
    status: 'CONFIRMED',
    classes: {
      RECOVERABLE: figures('100.00', '150.60', '50.60'),
      NON_RECOVERABLE: figures('20.00', '0.00', '-20.00'),
      RESERVE: figures('0.00', '0.00', '0.00'),
    },
    advances: { requested: eur('120.00'), counted: eur('120.00'), unpaidAdvances: eur('0.00') },
    settlementPeak: eur('30.60'),
    settlement: { settledBy: [], settled: eur('0.00'), open: eur('30.60') },
    reserveWithdrawals: [],
    ...overrides,
    flags: flagsOf<WegStatementComparisonDto>(flags),
  };
}

export function assessment({ flags, ...overrides }: WithFlags<WegSpecialAssessmentDto> = {}): WegSpecialAssessmentDto {
  return {
    assessmentId: ASSESSMENT,
    mreRealmId: REALM_A,
    membershipId: MEMBERSHIP,
    description: 'Dachsanierung',
    resolutionDate: '2026-03-10',
    purpose: 'MAINTENANCE',
    totalAmount: eur('80000.00'),
    unitShare: eur('1000.00'),
    instalments: [
      { position: 1, dueDate: '2026-04-01', amount: eur('500.00'), covered: eur('500.00'), overdue: false },
      { position: 2, dueDate: '2026-05-01', amount: eur('500.00'), covered: eur('200.00'), overdue: true },
    ],
    uses: [],
    paid: eur('700.00'),
    outstanding: eur('300.00'),
    payments: [{ transactionId: SPLIT_TX, bookingDate: '2026-04-02', amount: eur('700.00') }],
    status: 'ACTIVE',
    voidedAt: null,
    voidReason: null,
    sourceReferences: [],
    notes: null,
    createdAt: '2026-03-12T09:00:00.000Z',
    version: 2,
    ...overrides,
    flags: flagsOf<WegSpecialAssessmentDto>(flags),
  };
}

/* ------------------------------------------------------------------ code PR 3: the proposals of the split editor */

/** The Hausgeld proposal of §49.6 for TX (350,00 = H + R of `plan()`): the case `FULL` with the plan's three components. */
export function hausgeldProposal({ flags, ...overrides }: WithFlags<HausgeldProposalDto> = {}): HausgeldProposalDto {
  return {
    transactionId: TX,
    bookingDate: '2026-03-03',
    amount: eur('350.00'),
    propertyReferenceId: PROPERTY,
    membershipId: MEMBERSHIP,
    economicPlanId: PLAN,
    case: 'FULL',
    splits: [
      { financialCategoryCode: 'WEG_RECOVERABLE', propertyReferenceId: PROPERTY, amount: eur('200.00') },
      { financialCategoryCode: 'WEG_NON_RECOVERABLE', propertyReferenceId: PROPERTY, amount: eur('100.00') },
      { financialCategoryCode: 'WEG_RESERVE_CONTRIBUTION', propertyReferenceId: PROPERTY, amount: eur('50.00') },
    ],
    ...overrides,
    flags: flagsOf<HausgeldProposalDto>(flags),
  };
}

/** The settlement proposal of §51 for TX against `STATEMENT` (a Nachzahlung of 30,60 over both Hausgeld classes). */
export function settlementProposal({ flags, ...overrides }: WithFlags<SettlementProposalDto> = {}): SettlementProposalDto {
  return {
    transactionId: TX,
    statementId: STATEMENT,
    amount: eur('30.60'),
    direction: 'OUTFLOW',
    settlementPeak: eur('30.60'),
    splits: [
      { financialCategoryCode: 'WEG_RECOVERABLE', propertyReferenceId: PROPERTY, wegAnnualStatementId: STATEMENT, amount: eur('20.40') },
      { financialCategoryCode: 'WEG_NON_RECOVERABLE', propertyReferenceId: PROPERTY, wegAnnualStatementId: STATEMENT, amount: eur('10.20') },
    ],
    ...overrides,
    flags: flagsOf<SettlementProposalDto>(flags),
  };
}
