import type { AcquisitionDto, LoanAllocationSetDto, LoanDto, LoanTermsDto, PartyDto } from '../api/loans';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';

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

export function loan(overrides: Partial<LoanDto> = {}): LoanDto {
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
