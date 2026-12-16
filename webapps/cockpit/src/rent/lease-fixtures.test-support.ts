import type { MreLeaseDriftDto, MreTenantLeaseDto } from '../api/mre-tenant-lease';
import type { TenantHistoryDto } from '../api/rent-reconciliations';
import { REALM_A } from '../transactions/fixtures.test-support';
import { TENANT } from './fixtures.test-support';

/** Synthetic leases and drifts of §37.13 (VC-X-103). Invented values only. */

export const LEASE_PROPERTY = '64b7f0c2a1b2c3d4e5f60730';
export const LEASE_TAG = `"ml-${'a'.repeat(32)}"`;
export const LEASE_TAG_2 = `"ml-${'b'.repeat(32)}"`;
export const DRIFT_ID = '0b7c2f8e-1d3a-4c5b-9e6f-7a8b9c0d1e2f';
export const DRIFT_ID_2 = '1c8d3a9f-2e4b-4d6c-8f7a-8b9c0d1e2f3a';

export function lease(overrides: Partial<MreTenantLeaseDto> = {}): MreTenantLeaseDto {
  return {
    mreTenantId: TENANT,
    beginDate: '2025-03-01',
    endDate: '2034-02-28',
    terminationDate: null,
    leaseTypeId: 'lease-1',
    lines: [
      {
        mrePropertyId: LEASE_PROPERTY,
        entryDate: '2025-03-01',
        exitDate: '2034-02-28',
        rent: '700.00',
        expenses: [{ title: 'Nebenkosten', amount: '150.00', beginDate: '2025-03-01', endDate: '2034-02-28' }],
      },
    ],
    editable: {
      terminate: { possible: true },
      extend: { possible: true },
      amountsFrom: { possible: true },
      withdrawTermination: { possible: false, reason: 'NOT_POSSIBLE_IN_MRE' },
    },
    ...overrides,
  };
}

export function drift(overrides: Partial<MreLeaseDriftDto> = {}): MreLeaseDriftDto {
  return {
    mreRealmId: REALM_A,
    mreTenantId: TENANT,
    auditRecordId: DRIFT_ID,
    terms: ['2026010100', '2026020100'],
    driftAt: '2026-03-10T09:30:00.000Z',
    ...overrides,
  };
}

const eur = (amount: string) => ({ amount, currency: 'EUR' });

/** One term of the history: `match` a confirmed DE match, `payment` a payment in MRE. */
export function historyItem(
  month: string,
  options: { readonly match?: boolean; readonly payment?: boolean; readonly inMre?: boolean | null } = {},
): TenantHistoryDto['items'][number] {
  const term = `${month.replace('-', '')}0100`;
  return {
    mreRentTerm: term,
    month,
    inMre: options.inMre ?? true,
    amountDue: eur('850.00'),
    matchedTotal: eur(options.match === true ? '850.00' : '0.00'),
    reconciliationCount: options.match === true ? 1 : 0,
    coverage: options.match === true ? 'MATCHED' : 'UNMATCHED',
    openAmount: eur(options.match === true ? '0.00' : '850.00'),
    mre: {
      state: options.payment === true ? 'PAID' : 'NOT_DUE',
      totalAmount: eur('850.00'),
      balance: eur('0.00'),
      payment: eur(options.payment === true ? '850.00' : '0.00'),
    },
  };
}

/** A history newest first, as the backend answers it. */
export function leaseHistory(items: TenantHistoryDto['items'], overrides: Partial<TenantHistoryDto> = {}): TenantHistoryDto {
  return { mreTenantId: TENANT, mreStatus: 'AVAILABLE', items: [...items].sort((a, b) => (a.mreRentTerm < b.mreRentTerm ? 1 : -1)), ...overrides };
}
