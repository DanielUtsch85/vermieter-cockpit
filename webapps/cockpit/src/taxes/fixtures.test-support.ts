import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TaxYearDto } from '../api/tax-years';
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
}

export async function loadTaxFixtures(): Promise<TaxFixtures> {
  const shared = await load<{ Money: { of(amount: string, currency: string): Money } }>('shared/index.ts');
  const api = await load<{ taxYearDto: (view: unknown) => TaxYearDto }>('api/tax-years.ts');
  return { money: (amount) => shared.Money.of(amount, 'EUR'), dto: (view) => api.taxYearDto(view) };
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
    ...options.overrides,
  };
  return f.dto(view);
}
