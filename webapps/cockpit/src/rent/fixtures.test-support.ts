import type {
  RentReconciliationDto,
  RentReconciliationReadDto,
  RentSplitProposalDto,
  RentTenantDto,
  SuggestResultDto,
  TenantTermsDto,
  MonthTermsDto,
  TenantHistoryDto,
  TermCoverageDto,
  TransactionRentCoverageDto,
} from '../api/rent-reconciliations';
import { PROPERTY, REALM_A, TX } from '../transactions/fixtures.test-support';

/** Synthetic DTOs of step 6, shaped as the backend's `toDto`, `toTermDto` and `toTransactionDto`; no real person or account. */
export const REC = '8d6b0e9f-1a2c-4d34-8f56-f708192a3b4c';
export const REC_2 = '9e7c1fa0-2b3d-4e45-9a67-0819203a4b5d';
export const TENANT = '64b7f0c2a1b2c3d4e5f60720';
export const TERM = '2026030100';

export function reconciliation(overrides: Partial<RentReconciliationDto> = {}): RentReconciliationDto {
  return {
    reconciliationId: REC,
    mreRealmId: REALM_A,
    status: 'SUGGESTED',
    transactionId: TX,
    mreTenantId: TENANT,
    mreRentTerm: TERM,
    matchedAmount: { amount: '850.00', currency: 'EUR' },
    confidence: 'MEDIUM',
    suggestionReason: 'EXACT_AMOUNT',
    suggestionHint: null,
    olderOpenTerm: null,
    confirmedAt: null,
    confirmedBy: null,
    releasedAt: null,
    releasedBy: null,
    releaseReason: null,
    rejectedAt: null,
    rejectedBy: null,
    rejectReason: null,
    notes: null,
    mreWriteBackState: 'NOT_WRITTEN',
    mreWriteBackLeaseUntil: null,
    mreWrittenBackAt: null,
    mreWrittenBackBy: null,
    mrePayment: null,
    mreWriteBackError: null,
    mreWriteBackFailedAt: null,
    mreLastLeaseUntil: null,
    mreRemovedAt: null,
    mreRemovedBy: null,
    createdAt: '2026-03-05T08:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

export const read = (overrides: Partial<RentReconciliationDto> = {}): RentReconciliationReadDto => ({
  ...reconciliation(overrides),
  mrePresence: null,
  returnHint: null,
});

/** A suggestion confirmed with the amount given (version + 1), as the server answers `confirm`. */
export function confirmed(amount = '850.00', overrides: Partial<RentReconciliationDto> = {}): RentReconciliationDto {
  return reconciliation({
    status: 'CONFIRMED',
    matchedAmount: { amount, currency: 'EUR' },
    confirmedAt: '2026-03-06T09:00:00.000Z',
    confirmedBy: 'vermieter@example.invalid',
    version: 2,
    ...overrides,
  });
}

export function written(overrides: Partial<RentReconciliationDto> = {}): RentReconciliationDto {
  return confirmed('850.00', {
    mreWriteBackState: 'WRITTEN',
    mreWrittenBackAt: '2026-03-06T10:00:00.000Z',
    mreWrittenBackBy: 'vermieter@example.invalid',
    mrePayment: { date: '01/03/2026', amount: { amount: '850.00', currency: 'EUR' }, type: 'transfer', reference: `DE-RPR-${REC}` },
    mreLastLeaseUntil: '2026-03-06T10:02:00.000Z',
    version: 4,
    ...overrides,
  });
}

export function released(state: RentReconciliationDto['mreWriteBackState'], overrides: Partial<RentReconciliationDto> = {}): RentReconciliationDto {
  return written({
    status: 'RELEASED',
    mreWriteBackState: state,
    releasedAt: '2026-03-07T09:00:00.000Z',
    releasedBy: 'vermieter@example.invalid',
    releaseReason: 'Falsche Buchung',
    version: 5,
    ...overrides,
  });
}

export function suggestResult(
  items: readonly RentReconciliationDto[],
  skipped: Partial<SuggestResultDto['skipped']> = {},
  window = { from: '2026-03', to: '2026-04' },
): SuggestResultDto {
  return { ...window, items, skipped: { unconfirmed: 0, noRentCash: 0, decidedBefore: 0, ...skipped } };
}

export function termCoverage(overrides: Partial<TermCoverageDto> = {}): TermCoverageDto {
  return {
    mreTenantId: TENANT,
    mreRentTerm: TERM,
    reconciliations: [confirmed('800.00')],
    matchedTotal: { amount: '800.00', currency: 'EUR' },
    mreStatus: 'AVAILABLE',
    mre: {
      amountDue: { amount: '850.00', currency: 'EUR' },
      payments: [{ date: '2026-03-02', amount: { amount: '850.00', currency: 'EUR' }, type: 'cash', reference: null }],
      // §37.12 rule 2: a rent call recorded as sent; the time is late on 28.02 in UTC, already 01.03 in Berlin.
      notices: [{ document: 'rentcall', sentAt: '2026-02-28T23:30:00.000Z' }],
    },
    coverage: 'PARTIALLY_MATCHED',
    openAmount: { amount: '50.00', currency: 'EUR' },
    ...overrides,
  };
}

export function transactionCoverage(overrides: Partial<TransactionRentCoverageDto> = {}): TransactionRentCoverageDto {
  return {
    transactionId: TX,
    status: 'CONFIRMED',
    direction: 'INFLOW',
    correctionRole: null,
    counted: true,
    rentCash: { amount: '850.00', currency: 'EUR' },
    matchedTotal: { amount: '800.00', currency: 'EUR' },
    available: { amount: '50.00', currency: 'EUR' },
    reconciliations: [confirmed('800.00')],
    ...overrides,
  };
}

/** A second synthetic Tenant and the term after `TERM` (step 8: several Tenants and months in one payment). */
export const TENANT_2 = '64b7f0c2a1b2c3d4e5f60721';
export const TERM_2 = '2026040100';

const eur = (amount: string) => ({ amount, currency: 'EUR' });

/** Synthetic MRE properties of the lease (#368). */
export const MRE_FLAT = '6a0000000000000000000001';
export const MRE_GARAGE = '6a0000000000000000000002';
export const MRE_PARKING = '6a0000000000000000000003';

/**
 * A split proposal as `GET …/split-proposal` answers it (api-design.md §37.6): rent 700,00 and charges 150,00 by
 * default; the splits, `unallocated` and the flags follow the server's rule for the amount given. The lease's object
 * (#368) is the linked `PROPERTY` by default, with one or two unlinked objects beside it on request; `object` sets the
 * reason the server gives none instead.
 */
export function splitProposal(
  options: {
    amount?: string;
    rent?: string;
    charges?: string;
    adjustments?: string;
    tenant?: string;
    term?: string;
    transactionId?: string;
    object?: 'LINKED' | 'LINKED_WITH_UNLINKED' | 'LINKED_WITH_TWO_UNLINKED' | 'NO_PROPERTY_FOR_TERM' | 'SEVERAL_PROPERTIES' | 'PROPERTY_NOT_LINKED';
  } = {},
  overrides: Partial<RentSplitProposalDto> = {},
): RentSplitProposalDto {
  const cents = (a: string) => BigInt(a.replace('.', ''));
  const text = (c: bigint) => `${c < 0n ? '-' : ''}${(c < 0n ? -c : c) / 100n}.${String((c < 0n ? -c : c) % 100n).padStart(2, '0')}`;
  const amount = cents(options.amount ?? '850.00');
  const rent = cents(options.rent ?? '700.00');
  const charges = cents(options.charges ?? '150.00');
  const adjustments = cents(options.adjustments ?? '0.00');
  const due = rent + charges + adjustments;
  const base = amount < rent ? amount : rent;
  const advance = amount - base < charges ? amount - base : charges;
  const splits = [
    ['RENT_BASE', base],
    ['RENT_OPERATING_COST_ADVANCE', advance],
  ] as const;
  const flags: RentSplitProposalDto['flags'][number][] = [];
  if (amount !== due) flags.push({ code: 'AMOUNT_DIFFERS_FROM_TERM', details: { difference: eur(text(amount - due)) } });
  if (adjustments !== 0n) flags.push({ code: 'TERM_HAS_ADJUSTMENTS', details: { adjustments: eur(text(adjustments)) } });
  const object = options.object ?? 'LINKED';
  const mrePropertyIds = {
    LINKED: [MRE_FLAT],
    LINKED_WITH_UNLINKED: [MRE_FLAT, MRE_GARAGE],
    LINKED_WITH_TWO_UNLINKED: [MRE_FLAT, MRE_GARAGE, MRE_PARKING],
    NO_PROPERTY_FOR_TERM: [],
    SEVERAL_PROPERTIES: [MRE_FLAT, MRE_GARAGE],
    PROPERTY_NOT_LINKED: [MRE_FLAT],
  }[object];
  const unlinkedMrePropertyIds = object === 'SEVERAL_PROPERTIES' ? [] : object === 'PROPERTY_NOT_LINKED' ? mrePropertyIds : mrePropertyIds.slice(1);
  const linked = object === 'LINKED' || object === 'LINKED_WITH_UNLINKED' || object === 'LINKED_WITH_TWO_UNLINKED';
  const propertyReferenceId = linked ? PROPERTY : null;
  if (!linked) flags.push({ code: 'NO_PROPERTY_REFERENCE', details: { reason: object, mrePropertyIds, unlinkedMrePropertyIds } });
  return {
    transactionId: options.transactionId ?? TX,
    mreTenantId: options.tenant ?? TENANT,
    mreRentTerm: options.term ?? TERM,
    amount: eur(text(amount)),
    term: { rent: eur(text(rent)), charges: eur(text(charges)), adjustments: eur(text(adjustments)), due: eur(text(due)) },
    property: { mrePropertyIds, propertyReferenceId, unlinkedMrePropertyIds },
    splits: splits.filter(([, c]) => c > 0n).map(([financialCategoryCode, c]) => ({ financialCategoryCode, amount: eur(text(c)), propertyReferenceId })),
    unallocated: eur(text(amount - base - advance)),
    flags,
    ...overrides,
  };
}

/** #364 (§37.7 (a)): one Tenant of the list, by its MRE id only. */
export function rentTenant(overrides: Partial<RentTenantDto> = {}): RentTenantDto {
  return { mreTenantId: TENANT, latestMreRentTerm: TERM, reconciliationCount: 2, latestCreatedAt: '2026-03-05T10:00:00.000Z', ...overrides };
}

/** #364 (§37.7 (b)): a Tenant's terms from January to April 2026 (the window around a booking in March), March in MRE with 850,00 € due and 300,00 € matched. */
export function tenantTerms(overrides: Partial<TenantTermsDto> = {}): TenantTermsDto {
  return {
    mreTenantId: TENANT,
    from: '2026-01',
    to: '2026-04',
    mreStatus: 'AVAILABLE',
    items: [
      {
        mreRentTerm: TERM_2,
        month: '2026-04',
        inMre: true,
        amountDue: { amount: '850.00', currency: 'EUR' },
        matchedTotal: { amount: '0.00', currency: 'EUR' },
        reconciliationCount: 0,
        coverage: 'UNMATCHED',
        openAmount: { amount: '850.00', currency: 'EUR' },
      },
      {
        mreRentTerm: TERM,
        month: '2026-03',
        inMre: true,
        amountDue: { amount: '850.00', currency: 'EUR' },
        matchedTotal: { amount: '300.00', currency: 'EUR' },
        reconciliationCount: 1,
        coverage: 'PARTIALLY_MATCHED',
        openAmount: { amount: '550.00', currency: 'EUR' },
      },
    ],
    ...overrides,
  };
}

export const TENANT_3 = '64b7f0c2a1b2c3d4e5f60722';
export const TENANT_4 = '64b7f0c2a1b2c3d4e5f60723';
const eurValue = (amount: string) => ({ amount, currency: 'EUR' });

/**
 * #440 (§37.8): March 2026 in the route's order: a term without any reconciliation (group 1); a partial payment, a term
 * MRE did not list and an overpayment (group 2, by Tenant id); a matched term (group 3). Four of five open.
 */
export function monthTerms(overrides: Partial<MonthTermsDto> = {}): MonthTermsDto {
  return {
    month: '2026-03',
    mreStatus: 'AVAILABLE',
    items: [
      {
        mreTenantId: TENANT_2,
        mreRentTerm: TERM,
        inMre: true,
        amountDue: eurValue('650.00'),
        matchedTotal: eurValue('0.00'),
        reconciliationCount: 0,
        coverage: 'UNMATCHED',
        openAmount: eurValue('650.00'),
        mre: { state: 'NOT_PAID', totalAmount: eurValue('650.00'), balance: eurValue('0.00'), payment: eurValue('0.00') },
        notices: [],
        returnHints: [],
      },
      {
        mreTenantId: TENANT,
        mreRentTerm: TERM,
        inMre: true,
        amountDue: eurValue('850.00'),
        matchedTotal: eurValue('300.00'),
        reconciliationCount: 1,
        coverage: 'PARTIALLY_MATCHED',
        openAmount: eurValue('550.00'),
        mre: { state: 'PARTIALLY_PAID', totalAmount: eurValue('850.00'), balance: eurValue('0.00'), payment: eurValue('300.00') },
        notices: [
          { document: 'rentcall_reminder', sentAt: '2026-03-12T09:00:00.000Z' },
          { document: 'rentcall_reminder', sentAt: '2026-03-08T09:00:00.000Z' },
          { document: 'rentcall', sentAt: '2026-03-01T07:00:00.000Z' },
        ],
        returnHints: [],
      },
      {
        mreTenantId: TENANT,
        mreRentTerm: '2026031500',
        inMre: false,
        amountDue: null,
        matchedTotal: eurValue('100.00'),
        reconciliationCount: 1,
        coverage: null,
        openAmount: null,
        mre: null,
        notices: null,
        returnHints: [],
      },
      {
        mreTenantId: TENANT_3,
        mreRentTerm: TERM,
        inMre: true,
        amountDue: eurValue('800.00'),
        matchedTotal: eurValue('900.00'),
        reconciliationCount: 1,
        coverage: 'OVERPAID',
        openAmount: eurValue('-100.00'),
        mre: { state: 'PAID', totalAmount: eurValue('800.00'), balance: eurValue('0.00'), payment: eurValue('900.00') },
        notices: [],
        returnHints: [],
      },
      {
        mreTenantId: TENANT_4,
        mreRentTerm: TERM,
        inMre: true,
        amountDue: eurValue('700.00'),
        matchedTotal: eurValue('700.00'),
        reconciliationCount: 1,
        coverage: 'MATCHED',
        openAmount: eurValue('0.00'),
        // MRE counts an old debt of 700.00 in (§37.9 edge case 3): partially paid laut MRE, matched laut Bankabgleich.
        mre: { state: 'PARTIALLY_PAID', totalAmount: eurValue('1400.00'), balance: eurValue('700.00'), payment: eurValue('700.00') },
        notices: [],
        returnHints: [],
      },
    ],
    totals: { amountDue: eurValue('3000.00'), matchedTotal: eurValue('1900.00'), openAmount: eurValue('1200.00'), overpaidAmount: eurValue('100.00') },
    ...overrides,
  };
}

/** §37.10 rule 4: a Tenant's rent history, newest first (synthetic). */
export function tenantHistory(overrides: Partial<TenantHistoryDto> = {}): TenantHistoryDto {
  return {
    mreTenantId: TENANT,
    mreStatus: 'AVAILABLE',
    items: [
      {
        mreRentTerm: '2026040100',
        month: '2026-04',
        inMre: true,
        amountDue: eurValue('850.00'),
        matchedTotal: eurValue('0.00'),
        reconciliationCount: 0,
        coverage: 'UNMATCHED',
        openAmount: eurValue('850.00'),
        mre: { state: 'NOT_DUE', totalAmount: eurValue('850.00'), balance: eurValue('0.00'), payment: eurValue('0.00') },
      },
      {
        mreRentTerm: TERM,
        month: '2026-03',
        inMre: true,
        amountDue: eurValue('850.00'),
        matchedTotal: eurValue('300.00'),
        reconciliationCount: 1,
        coverage: 'PARTIALLY_MATCHED',
        openAmount: eurValue('550.00'),
        mre: { state: 'PAID', totalAmount: eurValue('850.00'), balance: eurValue('0.00'), payment: eurValue('850.00') },
      },
      {
        mreRentTerm: '2025120100',
        month: '2025-12',
        inMre: false,
        amountDue: null,
        matchedTotal: eurValue('100.00'),
        reconciliationCount: 1,
        coverage: null,
        openAmount: null,
        mre: null,
      },
    ],
    ...overrides,
  };
}
