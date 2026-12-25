import type { MreRealmProperty } from '../api/properties';
import type { PropertyReferenceDto } from '../api/transactions';
import type { WegDto, WegEconomicPlanDto, WegMembershipDto } from '../api/wegs';
import { NORA, PROPERTY_2 } from '../financing/fixtures.test-support';
import { property, PROPERTY, REALM_A } from '../transactions/fixtures.test-support';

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
