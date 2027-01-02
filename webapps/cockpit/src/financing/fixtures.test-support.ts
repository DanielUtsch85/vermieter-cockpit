import type {
  LoanBalanceStatementDto,
  LoanPaymentProposalDto,
  LoanPaymentsDto,
  LoanScheduleDto,
  LoanScheduleEntryDto,
  RemainingDebtDto,
} from '../api/loan-figures';
import type { LoanLettingEndedProposalDto } from '../api/loan-reviews';
import type { TaxConfirmationDto } from '../api/tax-confirmations';
import type {
  AcquisitionDto,
  LoanAllocationSetDto,
  LoanBorrowerPeriodDto,
  LoanDetailDto,
  LoanLettingEndedReviewDto,
  LoanTermsDto,
  PartyDto,
} from '../api/loans';
import { PROPERTY, REALM_A, TX } from '../transactions/fixtures.test-support';

/**
 * Synthetic DTOs of the financing area (Issue #409, step F1), shaped as the backend's mappings (`loans.ts`,
 * `loan-terms.ts`, `loan-allocations.ts`, `parties.ts`, `acquisitions.ts` `toDto`). Invented names only: a bank that does
 * not exist and two made-up persons; no real person, account or contract.
 */
export const LOAN = '5a3e7b6d-8c9f-4a01-9c23-c4d5e6f70819';
export const LOAN_OTHER = '6b4f8c7e-9da0-4b12-8d34-d5e6f708192a';
export const TERMS = '7c5a9d8f-ab01-4c23-9e45-e6f708192a3b';
export const SET = '8d6bae90-bc12-4d34-8f56-f708192a3b4c';
export const BANK = '9e7cbfa1-cd23-4e45-9067-08192a3b4c5d';
export const NORA = 'af8dc0b2-de34-4f56-8178-192a3b4c5d6e';
export const KAI = 'b09ed1c3-ef45-4067-9289-2a3b4c5d6e7f';
export const INACTIVE = 'c1afe2d4-f056-4178-83a9-3b4c5d6e7f80';
export const ACQUISITION = 'd2b0f3e5-0167-4289-94ba-4c5d6e7f8091';
export const PROPERTY_2 = 'e3c104f6-1278-439a-a5cb-5d6e7f8091a2';
export const STATEMENT = 'f4d21507-2389-44ab-b6dc-6e7f8091a2b3';
export const BOOKED_TX = '05e32618-349a-45bc-87ed-7f8091a2b3c4';

/** The single read's DTO (`GET /loans/{id}`, with `reviews`); as a list item it is a `LoanDto` with one member more. */
export function loan(overrides: Partial<LoanDetailDto> = {}): LoanDetailDto {
  return {
    loanId: LOAN,
    mreRealmId: REALM_A,
    status: 'ACTIVE',
    lenderPartyId: BANK,
    borrowerPartyIds: [NORA],
    principalOriginal: { amount: '250000.00', currency: 'EUR' },
    startDate: '2026-01-15',
    disbursementDate: '2026-02-01',
    debtFrom: '2026-02-01',
    maturityDate: null,
    contractNumber: 'TB-2026-001',
    acquisitionId: null,
    sourceReferences: ['Darlehensvertrag vom 15.01.2026 (synthetisch)'],
    notes: null,
    voidedAt: null,
    voidReason: null,
    closingDate: null,
    closingReason: null,
    refinancedByLoanId: null,
    closingNote: null,
    createdAt: '2026-01-15T09:00:00.000Z',
    version: 1,
    reviews: [],
    ...overrides,
  };
}

export const BORROWER_PERIOD = '38b65941-67cd-48ef-b01a-a2b3c4d5e6f7';
export const BORROWER_CHANGE = '49c76a52-78de-49f0-812b-b3c4d5e6f708';

/** VC-X-149: one borrower period, shaped as `api/loan-borrower-changes.ts` `toDto`; by default the first (from `startDate`). */
export function borrowerPeriod(overrides: Partial<LoanBorrowerPeriodDto> = {}): LoanBorrowerPeriodDto {
  return {
    borrowerPeriodId: BORROWER_PERIOD,
    loanId: LOAN,
    status: 'VALID',
    validFrom: '2026-01-15',
    validUntil: null,
    borrowerPartyIds: [NORA],
    reason: null,
    createdAt: '2026-01-15T09:00:00.000Z',
    voidedAt: null,
    voidReason: null,
    version: 1,
    ...overrides,
  };
}

export function terms(overrides: Partial<LoanTermsDto> = {}): LoanTermsDto {
  return {
    termsId: TERMS,
    loanId: LOAN,
    status: 'VALID',
    validFrom: '2026-02-01',
    validUntil: null,
    interestRate: '3.450',
    repaymentModel: 'ANNUITY',
    scheduledPayment: { amount: '1135.42', currency: 'EUR' },
    firstPaymentDate: '2026-02-28',
    principalAtStart: null,
    fixedRateUntil: '2036-01-31',
    initialRepaymentRate: '2.000',
    specialRepaymentLimit: { amount: '12500.00', currency: 'EUR' },
    notes: null,
    paymentIntervalMonths: 1,
    voidedAt: null,
    voidReason: null,
    createdAt: '2026-01-16T09:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

export function allocationSet(overrides: Partial<LoanAllocationSetDto> = {}): LoanAllocationSetDto {
  return {
    allocationSetId: SET,
    loanId: LOAN,
    status: 'VALID',
    validFrom: '2026-02-01',
    validUntil: null,
    basis: 'MANUAL',
    allocations: [
      { propertyReferenceId: PROPERTY, share: '1/2', acquisitionId: null },
      { propertyReferenceId: PROPERTY_2, share: '1/2', acquisitionId: null },
    ],
    outsideLetting: null,
    useEvidence: null,
    lettingEnd: null,
    notes: null,
    voidedAt: null,
    voidReason: null,
    createdAt: '2026-01-16T10:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

export function organization(overrides: Partial<PartyDto> = {}): PartyDto {
  return {
    partyId: BANK,
    mreRealmId: REALM_A,
    partyType: 'ORGANIZATION',
    displayName: 'Testbank Nord eG',
    legalName: 'Testbank Nord eG',
    registrationNumber: null,
    email: null,
    phone: null,
    status: 'ACTIVE',
    deactivatedAt: null,
    deactivationReason: null,
    createdAt: '2026-01-10T09:00:00.000Z',
    version: 1,
    ...overrides,
  } as PartyDto;
}

export function person(overrides: Partial<PartyDto> = {}): PartyDto {
  return {
    partyId: NORA,
    mreRealmId: REALM_A,
    partyType: 'PERSON',
    displayName: 'Nora Nehmer',
    firstName: 'Nora',
    lastName: 'Nehmer',
    email: null,
    phone: null,
    status: 'ACTIVE',
    deactivatedAt: null,
    deactivationReason: null,
    createdAt: '2026-01-10T09:00:00.000Z',
    version: 1,
    ...overrides,
  } as PartyDto;
}

/** The Realm's Parties of the tests: the bank, two persons, and one deactivated person. */
export const PARTIES: readonly PartyDto[] = [
  organization(),
  person(),
  person({ partyId: KAI, displayName: 'Kai Kreditnehmer' }),
  person({ partyId: INACTIVE, displayName: 'Ina Inaktiv', status: 'INACTIVE' }),
];

export function acquisition(overrides: Partial<AcquisitionDto> = {}): AcquisitionDto {
  return {
    acquisitionId: ACQUISITION,
    mreRealmId: REALM_A,
    propertyReferenceId: PROPERTY,
    status: 'CONFIRMED',
    purchasePrice: { amount: '300000.00', currency: 'EUR' },
    acquiredShare: '1/1',
    contractDate: '2025-11-20',
    // VC-X-123 (backend, api-design §58T amendment of 2026-12-23): derived from `contractDate`; the cockpit reads it nowhere.
    allocationRegime: 'BFH_CASE_LAW',
    economicTransferDate: '2026-01-01',
    landRegistryTransferDate: null,
    transferDate: '2026-01-01',
    economicTransferRecordedAt: null,
    economicTransferSourceReferences: null,
    ownershipAlignedAt: null,
    ownershipAlignmentSourceReferences: null,
    buyerPartyIds: [NORA],
    sellerPartyIds: [KAI],
    sourceReferences: ['Kaufvertrag vom 20.11.2025 (synthetisch)'],
    notes: null,
    cancelledAt: null,
    cancellationReason: null,
    confirmedAt: '2025-12-01T09:00:00.000Z',
    createdAt: '2025-11-20T09:00:00.000Z',
    version: 2,
    flags: [],
    ...overrides,
  };
}

/* Step F2 (Issue #409; api-design.md §41.4, §41.6): figures as the backend's `toScheduleDto`, `toDebtDto`, the payments
   route and `toStatementDto` answer them. Every amount is a made-up figure of §41.4's example scaled to 1 000.00. */

const eur = (amount: string) => ({ amount, currency: 'EUR' });

export function scheduleEntry(overrides: Partial<LoanScheduleEntryDto> = {}): LoanScheduleEntryDto {
  return {
    kind: 'INSTALMENT',
    number: 1,
    paymentDate: '2027-01-31',
    termsId: TERMS,
    balanceBefore: eur('1000.00'),
    interest: eur('5.00'),
    principal: eur('295.00'),
    payment: eur('300.00'),
    balanceAfter: eur('705.00'),
    flags: [],
    ...overrides,
  };
}

export function schedule(overrides: Partial<LoanScheduleDto> = {}): LoanScheduleDto {
  return {
    loanId: LOAN,
    from: null,
    to: null,
    items: [
      scheduleEntry(),
      scheduleEntry({
        number: 2,
        paymentDate: '2027-02-28',
        balanceBefore: eur('705.00'),
        interest: eur('3.53'),
        principal: eur('296.47'),
        balanceAfter: eur('408.53'),
      }),
    ],
    summary: {
      payments: 4,
      firstPaymentDate: '2027-01-31',
      lastPaymentDate: '2027-04-30',
      totalInterest: eur('11.12'),
      totalPrincipal: eur('1000.00'),
      balanceDue: eur('0.00'),
      endReason: 'PAID_OFF',
      fixedRateEnd: { date: '2027-02-28', balance: eur('408.53') },
    },
    rebasedOn: null,
    specialRepayments: [],
    ...overrides,
  };
}

export function remainingDebt(overrides: Partial<RemainingDebtDto> = {}): RemainingDebtDto {
  return {
    loanId: LOAN,
    asOf: '2027-03-15',
    debtFrom: '2027-01-01',
    principalOriginal: eur('1000.00'),
    principalPaid: eur('591.47'),
    actual: eur('408.53'),
    planned: eur('408.53'),
    difference: eur('0.00'),
    plannedAsContracted: eur('408.53'),
    differenceAsContracted: eur('0.00'),
    rebasedOn: null,
    planEndReason: 'PAID_OFF',
    latestStatement: null,
    closing: null,
    fixedRateEnd: null,
    specialRepaymentsToDate: eur('0.00'),
    ...overrides,
  };
}

/** `perProperty=true`: §41.6's example of 2/3 and 1/3. */
export function remainingDebtPerProperty(overrides: Partial<RemainingDebtDto> = {}): RemainingDebtDto {
  return remainingDebt({
    allocationSetId: SET,
    items: [
      { propertyReferenceId: PROPERTY, share: '2/3', actual: eur('272.35'), planned: eur('272.35'), difference: eur('0.00') },
      { propertyReferenceId: PROPERTY_2, share: '1/3', actual: eur('136.18'), planned: eur('136.18'), difference: eur('0.00') },
    ],
    outsideLetting: null,
    ...overrides,
  });
}

export function payments(overrides: Partial<LoanPaymentsDto> = {}): LoanPaymentsDto {
  return {
    loanId: LOAN,
    year: 2027,
    interest: eur('8.53'),
    principal: eur('591.47'),
    payments: 2,
    instalments: { status: 'AS_PLANNED', paymentIntervalMonths: 1, expected: 2, booked: 2, missing: [], extra: [], ambiguous: [], asOf: '2027-03-15' },
    transactions: [
      { transactionId: 'tx-1', bookingDate: '2027-01-31', kind: 'INSTALMENT', interest: eur('5.00'), principal: eur('295.00') },
      { transactionId: 'tx-2', bookingDate: '2027-02-28', kind: 'INSTALMENT', interest: eur('3.53'), principal: eur('296.47') },
    ],
    byKind: { instalment: { interest: eur('8.53'), principal: eur('591.47'), count: 2 }, specialRepayment: { principal: eur('0.00'), count: 0 } },
    ...overrides,
  };
}

export function statement(overrides: Partial<LoanBalanceStatementDto> = {}): LoanBalanceStatementDto {
  return {
    statementId: STATEMENT,
    loanId: LOAN,
    status: 'VALID',
    statementDate: '2027-02-28',
    balance: eur('410.00'),
    source: 'Jahreskontoauszug 2027 (synthetisch)',
    notes: null,
    voidedAt: null,
    voidReason: null,
    createdAt: '2027-03-01T09:00:00.000Z',
    version: 1,
    comparison: { actualOnDate: eur('408.53'), difference: eur('1.47') },
    ...overrides,
  };
}

/**
 * `GET /loans/{id}/payment-proposal` (api-design.md §41.5, F3): a rate of 1.000,00 on 28.02.2026 matched to entry 1 of a
 * 6 % plan, the plan's split, no rest, no flag; as `toProposalDto` (loan-terms.ts) shapes it.
 */
export function paymentProposal(overrides: Partial<LoanPaymentProposalDto> = {}): LoanPaymentProposalDto {
  return {
    loanId: LOAN,
    transactionId: TX,
    bookingDate: '2026-02-28',
    amount: eur('1000.00'),
    scheduleEntry: {
      number: 1,
      paymentDate: '2026-02-28',
      termsId: TERMS,
      interest: eur('60.00'),
      principal: eur('940.00'),
      payment: eur('1000.00'),
      balanceBefore: eur('10000.00'),
    },
    splits: [
      { financialCategoryCode: 'LOAN_INTEREST', loanId: LOAN, amount: eur('60.00') },
      { financialCategoryCode: 'LOAN_PRINCIPAL', loanId: LOAN, amount: eur('940.00') },
    ],
    unallocated: eur('0.00'),
    source: 'SCHEDULE',
    purposeFormat: null,
    scheduleSplit: { interest: eur('60.00'), principal: eur('940.00') },
    flags: [],
    ...overrides,
  };
}

/** The end of letting of the fixtures' review (§58V amendment of 2026-12-22, rule 5). */
export const LETTING_END = '2028-04-01';
export const SET_FROM_END = '16f43729-45ab-46cd-98fe-8091a2b3c4d5';

/** A review of `GET /loans/{id}` (rule 6): open on `PROPERTY` from `LETTING_END`. */
export function review(overrides: Partial<LoanLettingEndedReviewDto> = {}): LoanLettingEndedReviewDto {
  return {
    code: 'LOAN_LETTING_ENDED_REVIEW',
    propertyReferenceId: PROPERTY,
    lettingEndedOn: LETTING_END,
    open: true,
    resolvedBySetId: null,
    proposal: null,
    ...overrides,
  };
}

/** The proposal read (rule 7), Case B of the section's example: 180,000.00 at E − 1, 150,000.00 usable, ratio 1/6. */
export function lettingEndedProposal(overrides: Partial<LoanLettingEndedProposalDto> = {}): LoanLettingEndedProposalDto {
  return {
    loanId: LOAN,
    code: 'LOAN_LETTING_ENDED_REVIEW',
    propertyReferenceId: PROPERTY,
    lettingEndedOn: LETTING_END,
    open: true,
    resolvedBySetId: null,
    remainingDebtAtEnd: { amount: '180000.00', currency: 'EUR' },
    salePrice: { amount: '250000.00', currency: 'EUR' },
    proposal: {
      asOf: LETTING_END,
      usableProceeds: { amount: '150000.00', currency: 'EUR' },
      notRepayableDebt: { amount: '30000.00', currency: 'EUR' },
      continuedDebt: { amount: '180000.00', currency: 'EUR' },
      ratio: '1/6',
    },
    ...overrides,
  };
}

/** Step F4, code PR 2 (rule 6): a tax confirmation of the set `SET`, ACTIVE, without an advisor. */
export const CONFIRMATION = '27a54830-56bc-47de-a90f-91a2b3c4d5e6';

export function taxConfirmation(overrides: Partial<TaxConfirmationDto> = {}): TaxConfirmationDto {
  return {
    confirmationId: CONFIRMATION,
    loanId: LOAN,
    allocationSetId: SET,
    status: 'ACTIVE',
    set: {
      validFrom: '2026-02-01',
      basis: 'PURCHASE_PRICE',
      allocations: [
        { propertyReferenceId: PROPERTY, share: '3/5', acquisitionId: ACQUISITION },
        { propertyReferenceId: PROPERTY_2, share: '2/5', acquisitionId: null },
      ],
    },
    reason: 'Schlüssel nach Kaufpreisen geprüft',
    advisorPartyId: null,
    confirmedAt: '2026-03-10T09:00:00.000Z',
    confirmedBy: 'user-1',
    withdrawnAt: null,
    withdrawnBy: null,
    withdrawReason: null,
    version: 1,
    ...overrides,
  };
}
