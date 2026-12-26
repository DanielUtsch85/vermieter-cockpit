import type {
  AcquisitionCostDto,
  AcquisitionPaymentDto,
  AcquisitionPaymentsDto,
  LandBuildingAllocationDto,
  OwnerAllocationDto,
} from '../api/acquisition-costs';
import type { AcquisitionDto } from '../api/acquisitions';
import type { OwnershipDto, OwnershipsOnDayDto } from '../api/ownerships';
import { acquisition as financingAcquisition, KAI, NORA } from '../financing/fixtures.test-support';
import { PROPERTY, REALM_A, TX } from '../transactions/fixtures.test-support';

/** Synthetic Acquisitions and Ownerships for the area „Erwerbe“ (VC-X-128); no real names, addresses or amounts. */

export const ACQ = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5e';
export const ACQ_2 = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6f';
export const OWN_SELLER = 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e70';
export const OWN_BUYER = 'd4e5f6a7-b8c9-4d0e-9f1a-3b4c5d6e7f81';
export const OWN_OTHER = 'e5f6a7b8-c9d0-4e1f-8a2b-4c5d6e7f8092';

/** A `DRAFT` bought by Nora from Kai, contract 2026-03-01, transfer 2026-04-01. */
export function draft(overrides: Partial<AcquisitionDto> = {}): AcquisitionDto {
  return financingAcquisition({
    acquisitionId: ACQ,
    status: 'DRAFT',
    purchasePrice: { amount: '250000.00', currency: 'EUR' },
    contractDate: '2026-03-01',
    economicTransferDate: '2026-04-01',
    transferDate: '2026-04-01',
    allocationRegime: 'BFH_CASE_LAW',
    buyerPartyIds: [NORA],
    sellerPartyIds: [KAI],
    sourceReferences: ['Kaufvertrag (synthetisch)'],
    confirmedAt: null,
    createdAt: '2026-03-01T09:00:00.000Z',
    version: 3,
    ...overrides,
  });
}

export function ownership(overrides: Partial<OwnershipDto> = {}): OwnershipDto {
  return {
    ownershipId: OWN_BUYER,
    mreRealmId: REALM_A,
    propertyReferenceId: PROPERTY,
    ownerPartyId: NORA,
    share: '1/1',
    validFrom: '2026-04-01',
    validUntil: null,
    status: 'VALID',
    voidedAt: null,
    voidReason: null,
    acquisitionId: ACQ,
    sourceReferences: [],
    notes: null,
    createdAt: '2026-04-01T09:00:00.000Z',
    version: 2,
    ...overrides,
  };
}

/** Kai's row before the sale, without an Acquisition. */
export const sellerRow = (overrides: Partial<OwnershipDto> = {}) =>
  ownership({ ownershipId: OWN_SELLER, ownerPartyId: KAI, validFrom: '2020-01-01', acquisitionId: null, version: 1, ...overrides });

export function dayOf(asOf: string, items: readonly OwnershipDto[], overrides: Partial<OwnershipsOnDayDto> = {}): OwnershipsOnDayDto {
  return {
    propertyReferenceId: PROPERTY,
    asOf,
    completeness: items.length === 0 ? 'NONE' : 'COMPLETE',
    shareSum: items.length === 0 ? '0/1' : '1/1',
    items,
    ...overrides,
  };
}

/* ------------------------------------------------------------------ code PR 2: costs, payments, allocations */

export const COST = 'f6a7b8c9-d0e1-4f2a-9b3c-5d6e7f8091a3';
export const COST_2 = 'a7b8c9d0-e1f2-4a3b-8c4d-6e7f8091a2b4';
export const PAYMENT = 'b8c9d0e1-f2a3-4b4c-9d5e-7f8091a2b3c5';
export const PAYMENT_2 = 'c9d0e1f2-a3b4-4c5d-8e6f-8091a2b3c4d6';
export const ALLOC = 'd0e1f2a3-b4c5-4d6e-9f70-91a2b3c4d5e7';
export const ALLOC_OLD = 'e1f2a3b4-c5d6-4e7f-8a81-a2b3c4d5e6f8';
export const ASSET = 'f2a3b4c5-d6e7-4f80-9b92-b3c4d5e6f709';

const eur = (amount: string) => ({ amount, currency: 'EUR' });

export function cost(overrides: Partial<AcquisitionCostDto> = {}): AcquisitionCostDto {
  return {
    costId: COST,
    acquisitionId: ACQ,
    category: 'NOTARY',
    amount: eur('1500.00'),
    incurredDate: '2026-03-05',
    counterpartyPartyId: null,
    sourceReferences: ['Notarrechnung (synthetisch)'],
    notes: null,
    status: 'ACTIVE',
    voidedAt: null,
    voidReason: null,
    paidAmount: eur('0.00'),
    paymentStatus: 'EXPECTED',
    classification: null,
    createdAt: '2026-03-05T09:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

export function payment(overrides: Partial<AcquisitionPaymentDto> = {}): AcquisitionPaymentDto {
  return {
    paymentId: PAYMENT,
    acquisitionId: ACQ,
    acquisitionCostId: null,
    transactionId: TX,
    amount: eur('1000.00'),
    counting: true,
    notCountingReason: null,
    transactionStatus: 'CONFIRMED',
    replacementTransactionId: null,
    unlinkedAt: null,
    unlinkReason: null,
    createdAt: '2026-04-02T09:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

export function paymentsOf(items: readonly AcquisitionPaymentDto[], price: Partial<AcquisitionPaymentsDto['purchasePrice']> = {}): AcquisitionPaymentsDto {
  return { purchasePrice: { amount: eur('250000.00'), paidAmount: eur('0.00'), paymentStatus: 'EXPECTED', ...price }, items };
}

export function allocationDto(overrides: Partial<LandBuildingAllocationDto> = {}): LandBuildingAllocationDto {
  return {
    allocationId: ALLOC,
    acquisitionId: ACQ,
    allocationRegime: 'BFH_CASE_LAW',
    totalAllocableAmount: eur('250000.00'),
    landAmount: eur('50000.00'),
    buildingAmount: eur('200000.00'),
    landShare: '0.2000',
    buildingShare: '0.8000',
    method: 'PURCHASE_CONTRACT',
    reviewState: 'UNREVIEWED',
    effectiveDate: '2026-04-01',
    advisorPartyId: null,
    sourceReferences: ['Kaufvertrag (synthetisch)'],
    notes: null,
    supersedesId: null,
    supersededAt: null,
    supersededById: null,
    current: true,
    createdAt: '2026-04-03T09:00:00.000Z',
    comparison: null,
    deviationReason: null,
    flags: [],
    movableParts: [],
    ...overrides,
  };
}

type SplitOwner = OwnerAllocationDto['owners'][number];

/** One owner of the split per owner (§27.4): Nora with weight 1/2 of a purchase of 1/1, figures as a server would send them. */
export function splitOwner(overrides: Partial<SplitOwner> = {}): SplitOwner {
  return {
    ownerPartyId: NORA,
    ownershipId: OWN_BUYER,
    share: '1/2',
    shareBefore: '0',
    acquiredShare: '1/1',
    weight: '1/2',
    purchasePrice: eur('125000.00'),
    costs: { NOTARY: eur('1500.00') },
    costsTotal: eur('1500.00'),
    landAmount: eur('25000.00'),
    buildingAmount: eur('100000.00'),
    movableParts: [],
    totalAllocableAmount: eur('125000.00'),
    ...overrides,
  };
}

/** The split per owner (§27.4) of the Acquisition `ACQ`, `CONFIRMED`, with the allocation `ALLOC`. */
export function splitDto(overrides: Partial<OwnerAllocationDto> = {}): OwnerAllocationDto {
  return {
    acquisitionId: ACQ,
    basis: 'CONFIRMED',
    allocationId: ALLOC,
    owners: [splitOwner()],
    totals: {
      purchasePrice: eur('250000.00'),
      costs: { NOTARY: eur('3000.00') },
      costsTotal: eur('3000.00'),
      landAmount: eur('50000.00'),
      buildingAmount: eur('200000.00'),
      movableParts: [],
      totalAllocableAmount: eur('250000.00'),
    },
    ...overrides,
  };
}
