import type { SecurityDepositDto } from '../api/security-deposits';
import type { MreTenant } from '../api/tenants';
import { account, REALM_A } from '../transactions/fixtures.test-support';

/** Synthetic deposits and MRE Tenants for „Kautionen“ (VC-X-125); no real names, amounts or accounts. */

export const DEPOSIT = '3c4d5e6f-7081-4a2b-9c3d-4e5f60718293';
export const DEPOSIT_OTHER = '4d5e6f70-8192-4b3c-8d4e-5f6071829304';
export const HOLDING = '5e6f7081-9203-4c4d-9e5f-607182930415';
export const TENANT_A = '64b7f0c2a1b2c3d4e5f60801';
export const TENANT_B = '64b7f0c2a1b2c3d4e5f60802';
export const TENANT_C = '64b7f0c2a1b2c3d4e5f60803';
export const OLD_HOLDING = '70819203-1425-4e6f-9071-829304152637';
export const CASH_TX = '6f708192-0314-4d5e-8f60-718293041526';

const eur = (amount: string) => ({ amount, currency: 'EUR' });

export function deposit(overrides: Partial<SecurityDepositDto> = {}): SecurityDepositDto {
  return {
    securityDepositId: DEPOSIT,
    mreRealmId: REALM_A,
    status: 'ACTIVE',
    mreTenantId: TENANT_A,
    expectedAmount: eur('1500.00'),
    expectedAmountSource: 'REQUEST',
    holdingFinancialAccountId: null,
    interestBearing: true,
    notes: null,
    voidedAt: null,
    voidReason: null,
    closing: null,
    createdAt: '2026-02-01T09:00:00.000Z',
    version: 1,
    received: eur('0.00'),
    interestCredited: eur('0.00'),
    returned: eur('0.00'),
    outstanding: eur('1500.00'),
    held: eur('0.00'),
    state: 'EXPECTED',
    flags: [],
    ...overrides,
  };
}

export function mreTenant(id: string, name: string, overrides: Partial<MreTenant> = {}): MreTenant {
  return {
    id,
    name,
    reference: '',
    leaseName: '',
    beginDate: null,
    endDate: null,
    terminationDate: null,
    frequency: 'months',
    status: 'inprogress',
    guaranty: null,
    discount: null,
    total: null,
    properties: [],
    contacts: [],
    address: [],
    ...overrides,
  };
}

export const TENANTS: readonly MreTenant[] = [
  mreTenant(TENANT_A, 'Anna Testmieterin', { guaranty: eur('1500.00') }),
  mreTenant(TENANT_B, 'Bernd Beispiel', { guaranty: eur('900.00') }),
  mreTenant(TENANT_C, 'Carla Probe'),
];

export const ACCOUNTS = [
  account(),
  account({ financialAccountId: HOLDING, accountType: 'SECURITY_DEPOSIT', displayName: 'Kautionskonto Testbank' }),
  account({ financialAccountId: OLD_HOLDING, accountType: 'SECURITY_DEPOSIT', displayName: 'Altes Kautionskonto', status: 'CLOSED' }),
];
