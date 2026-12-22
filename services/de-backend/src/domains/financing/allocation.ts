import type { AuditActor, BusinessDate, Money, VersionConflict } from '../../shared/index.js';
import { compareToOne, gcd, sumShares, type Fraction } from '../ownership/index.js';
import { debtFrom, type Loan, type LoanStatus } from './loan.js';

/**
 * Loan allocation sets (data-model.md §23, api-design.md §41.3, backlog VC-3-03): one exact fraction per
 * PropertyReference, summing to exactly `1/1`, valid from a date (phase-3-plan P3-D3, ADR-038). Sets are appended after
 * the last one, never edited, only the last one voidable, as terms (§41.2). Before the first set the Loan is
 * unallocated (BR-FIN-009). The allocated amounts are derived by VC-3-06 and never stored.
 */

export type LoanAllocationSetId = string & { readonly __brand: 'LoanAllocationSetId' };

export const ALLOCATION_BASES = ['MANUAL', 'PURCHASE_PRICE'] as const;
export type AllocationBasis = (typeof ALLOCATION_BASES)[number];

export const ALLOCATION_STATUSES = ['VALID', 'VOID'] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

/** At most 50 entries per set (§41.3). */
export const MAX_ALLOCATIONS = 50;

/**
 * §58V amendment of 2026-12-22, rule 3 (VC-X-115; decided question 4): why a set lies wholly outside letting without a
 * derived end of letting. Only self-use; stored on the set (0085) and returned by every read of §41.3.
 */
export const LETTING_ENDS = ['SELF_USE'] as const;
export type LettingEnd = (typeof LETTING_ENDS)[number];

/** One entry of a request: a share for `MANUAL`, an Acquisition for `PURCHASE_PRICE` (the API checks which). */
export interface RequestedAllocation {
  readonly propertyReferenceId: string;
  readonly share: Fraction | null;
  readonly acquisitionId: string | null;
}

export interface AllocationRequest {
  readonly validFrom: BusinessDate;
  readonly basis: AllocationBasis;
  readonly allocations: readonly RequestedAllocation[];
  readonly notes: string | null;
  /**
   * §58V: the share of the Loan's funds used outside letting (`MANUAL` only, `0 < share < 1`; `1/1` exactly when
   * `allocations` is empty, a set wholly outside letting, amendment of 2026-12-22); absent or `null` without.
   */
  readonly outsideLetting?: Fraction | null;
  /** §58V: where the use of the funds is documented (1–10 texts); required with `outsideLetting`, optional otherwise. */
  readonly useEvidence?: readonly string[] | null;
  /** §58V amendment, rule 3: `SELF_USE` only on a set wholly outside letting; absent or `null` without. */
  readonly lettingEnd?: LettingEnd | null;
}

/**
 * §58V (VC-X-43; Entscheidung des Projektinhabers, 2026-11-07, questions 1, 2, 12): the one part of a set that names no
 * PropertyReference, the share of the Loan's funds used neither for a PropertyReference of the set nor for any other
 * letting DE records. Its interest is no Werbungskosten of any PropertyReference. Stored as a `loan_allocation` row with
 * `use = 'OUTSIDE_LETTING'` (0077), so the exact `1/1` stays one check over every row.
 */
export interface OutsideLetting {
  readonly share: Fraction;
}

/** A stored entry: the share reduced, exact (a `PURCHASE_PRICE` denominator may exceed 10 000). */
export interface Allocation {
  readonly propertyReferenceId: string;
  readonly share: Fraction;
  readonly acquisitionId: string | null;
}

export interface LoanAllocationSet {
  readonly id: LoanAllocationSetId;
  readonly loanId: string;
  readonly mreRealmId: string;
  readonly status: AllocationStatus;
  readonly validFrom: BusinessDate;
  readonly basis: AllocationBasis;
  /** In the order given; PropertyReferences only (§58V: the part outside letting is `outsideLetting`). */
  readonly allocations: readonly Allocation[];
  /** §58V: the part outside letting; absent or `null` without one (every set before 0077). */
  readonly outsideLetting?: OutsideLetting | null;
  /** §58V: the evidence of the use of the funds; absent or `null` without. */
  readonly useEvidence?: readonly string[] | null;
  /** §58V amendment, rule 3 (0085): `SELF_USE` on a set wholly outside letting by self-use; absent or `null` without. */
  readonly lettingEnd?: LettingEnd | null;
  readonly notes: string | null;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly createdAt: Date;
  readonly version: number;
}

/** A set with its derived end: the day before the next `VALID` set's `validFrom`, `null` for the last. */
export interface LoanAllocationSetView extends LoanAllocationSet {
  readonly validUntil: BusinessDate | null;
}

/** `share_i = price_i / Σ price`, exact and reduced (ADR-038's default from the financed purchase amounts), prices in cents. */
export function sharesFromPrices(prices: readonly bigint[]): Fraction[] {
  const total = prices.reduce((sum, price) => sum + price, 0n);
  return prices.map((price) => {
    const divisor = gcd(price, total);
    return { numerator: price / divisor, denominator: total / divisor };
  });
}

/** Whether the shares sum to exactly `1/1`. */
export function sumsToOne(shares: readonly Fraction[]): boolean {
  return compareToOne(sumShares(shares)) === 0;
}

/** Every share of a set: its PropertyReferences' and, after them, its part outside letting (§58V rule 2). */
export function setShares(set: Pick<LoanAllocationSet, 'allocations' | 'outsideLetting'>): Fraction[] {
  const shares = set.allocations.map((a) => a.share);
  return set.outsideLetting == null ? shares : [...shares, set.outsideLetting.share];
}

/**
 * §58V amendment, rule 3 (VC-X-115): a set wholly outside letting names no PropertyReference and carries the part
 * outside letting `1/1` (`MANUAL` only; the API, the repository and 0085's deferred check enforce it).
 */
export function isWhollyOutsideLetting(set: Pick<LoanAllocationSet, 'allocations' | 'outsideLetting'>): boolean {
  const outside = set.outsideLetting?.share;
  return set.allocations.length === 0 && outside !== undefined && outside.numerator === outside.denominator;
}

/** The `VALID` set covering `day`, or null while the Loan is unallocated on it. */
export function setOn(sets: readonly LoanAllocationSetView[], day: BusinessDate): LoanAllocationSetView | null {
  return sets.find((s) => s.status === 'VALID' && s.validFrom <= day && (s.validUntil === null || day <= s.validUntil)) ?? null;
}

/** Identity of a create request for `Idempotency-Key` replays: the Loan and the normalized payload (shares reduced). */
export function allocationFingerprint(loanId: string, request: AllocationRequest): string {
  const identity: unknown[] = [
    loanId,
    request.validFrom,
    request.basis,
    request.allocations.map((a) => [a.propertyReferenceId, a.share === null ? null : `${a.share.numerator}/${a.share.denominator}`, a.acquisitionId]),
    request.notes,
  ];
  // §58V rule 10: appended only when present, so a key stored before 0077 replays as before.
  if (request.outsideLetting != null) identity.push(['outsideLetting', `${request.outsideLetting.numerator}/${request.outsideLetting.denominator}`]);
  if (request.useEvidence != null) identity.push(['useEvidence', request.useEvidence]);
  // §58V amendment (VC-X-115): appended only when given, so every earlier key replays as before.
  if (request.lettingEnd != null) identity.push(['lettingEnd', request.lettingEnd]);
  return JSON.stringify(identity);
}

export type AllocationAppendRefusal =
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | { readonly kind: 'ALLOCATION_BEFORE_DEBT'; readonly debtFrom: BusinessDate }
  | { readonly kind: 'ALLOCATION_NOT_APPENDED'; readonly lastValidFrom: BusinessDate };

/** Checks 3–5 of §41.3 against the Loan and its `VALID` sets (in `validFrom` order); undefined when the set may be appended. */
export function checkAppendAllocation(loan: Loan, valid: readonly LoanAllocationSet[], validFrom: BusinessDate): AllocationAppendRefusal | undefined {
  if (loan.status !== 'ACTIVE') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const from = debtFrom(loan);
  if (validFrom < from) return { kind: 'ALLOCATION_BEFORE_DEBT', debtFrom: from };
  const last = valid.at(-1);
  if (last !== undefined && validFrom <= last.validFrom) return { kind: 'ALLOCATION_NOT_APPENDED', lastValidFrom: last.validFrom };
  return undefined;
}

export type VoidAllocationPlan =
  | { readonly kind: 'VOID'; readonly next: LoanAllocationSet }
  /** Already void: a 200 no-op whatever the reason or version; the first reason and time stay. */
  | { readonly kind: 'UNCHANGED' }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  /** Only the last `VALID` set is voidable (→ 409 ALLOCATION_NOT_LAST). */
  | { readonly kind: 'ALLOCATION_NOT_LAST'; readonly laterAllocationSetId: string };

export function planVoidAllocation(loan: Loan, current: LoanAllocationSet, valid: readonly LoanAllocationSet[], reason: string, at: Date): VoidAllocationPlan {
  if (current.status === 'VOID') return { kind: 'UNCHANGED' };
  if (loan.status !== 'ACTIVE') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const later = valid.find((s) => s.validFrom > current.validFrom);
  if (later !== undefined) return { kind: 'ALLOCATION_NOT_LAST', laterAllocationSetId: later.id };
  return { kind: 'VOID', next: { ...current, status: 'VOID', voidedAt: at, voidReason: reason, version: current.version + 1 } };
}

/** A Loan as `GET /property-references/{id}/loans` lists it: the property's entry in one `VALID` set. */
export interface PropertyLoan {
  readonly loanId: string;
  readonly status: LoanStatus;
  readonly lenderPartyId: string;
  readonly principalOriginal: Money;
  readonly allocationSetId: string;
  readonly validFrom: BusinessDate;
  readonly validUntil: BusinessDate | null;
  readonly basis: AllocationBasis;
  readonly share: Fraction;
  /** §58V: the set's part outside letting, `null` without. */
  readonly outsideLettingShare: Fraction | null;
  /** §58V amendment, rule 3: the set's `lettingEnd` (a set naming P is never wholly outside letting, so `null`); absent reads `null`. */
  readonly lettingEnd?: LettingEnd | null;
}

/** The entries of `propertyReferenceId` in the Loan's `VALID` sets, as a history. */
export function propertyLoansOf(loan: Loan, sets: readonly LoanAllocationSetView[], propertyReferenceId: string): PropertyLoan[] {
  return sets.flatMap((s) => {
    const entry = s.status === 'VALID' ? s.allocations.find((a) => a.propertyReferenceId === propertyReferenceId) : undefined;
    if (entry === undefined) return [];
    return [
      {
        loanId: loan.id,
        status: loan.status,
        lenderPartyId: loan.lenderPartyId,
        principalOriginal: loan.principalOriginal,
        allocationSetId: s.id,
        validFrom: s.validFrom,
        validUntil: s.validUntil,
        basis: s.basis,
        share: entry.share,
        outsideLettingShare: s.outsideLetting?.share ?? null,
        lettingEnd: s.lettingEnd ?? null,
      },
    ];
  });
}

/** Only the sets covering `asOf` when given; newest `validFrom` first, then `loanId`. */
export function selectPropertyLoans(items: readonly PropertyLoan[], asOf?: BusinessDate): PropertyLoan[] {
  const covering = asOf === undefined ? [...items] : items.filter((i) => i.validFrom <= asOf && (i.validUntil === null || asOf <= i.validUntil));
  return covering.sort((x, y) => (x.validFrom === y.validFrom ? (x.loanId < y.loanId ? -1 : x.loanId > y.loanId ? 1 : 0) : x.validFrom > y.validFrom ? -1 : 1));
}

export type CreateAllocationOutcome =
  | { readonly kind: 'CREATED'; readonly set: LoanAllocationSetView }
  | { readonly kind: 'REPLAYED'; readonly set: LoanAllocationSetView }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'LOAN_NOT_FOUND' }
  | AllocationAppendRefusal
  | { readonly kind: 'PROPERTY_REFERENCE_NOT_FOUND'; readonly propertyReferenceId: string }
  | { readonly kind: 'ACQUISITION_NOT_FOUND'; readonly acquisitionId: string }
  | { readonly kind: 'ACQUISITION_CANCELLED'; readonly acquisitionId: string }
  | LettingNotEnded;

/**
 * §58V amendment, rule 3: a set wholly outside letting from before the end of letting of a PropertyReference named by the
 * set it follows (`lettingEndedOn` `null` where DE knows no end), or as the Loan's first set (both `null`).
 */
export interface LettingNotEnded {
  readonly kind: 'LETTING_NOT_ENDED';
  readonly propertyReferenceId: string | null;
  readonly lettingEndedOn: BusinessDate | null;
}

export type VoidAllocationOutcome =
  | { readonly kind: 'VOIDED'; readonly set: LoanAllocationSetView; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | Exclude<VoidAllocationPlan, { kind: 'VOID' | 'UNCHANGED' }>
  | VersionConflict;

/** Persistence port, implemented in infrastructure/postgres. Everything is scoped to the given Realm. */
export interface LoanAllocationRepository {
  /**
   * The Loan `FOR UPDATE`, then its `VALID` sets and `checkAppendAllocation`, then the PropertyReferences and (for
   * `PURCHASE_PRICE`) the Acquisitions in the order given, whose prices give the shares; claims the key in the same
   * transaction.
   */
  create(
    loanId: string,
    mreRealmId: string,
    request: AllocationRequest,
    actor: AuditActor,
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateAllocationOutcome>;
  /** The Loan `FOR UPDATE`, then the set and the `VALID` sets, then `planVoidAllocation`. */
  void(
    loanId: string,
    setId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidAllocationOutcome>;
  /** Every set of the Loan in `validFrom`, then `createdAt` order, with `validUntil`; undefined for an unknown or foreign Loan. */
  list(loanId: string, mreRealmId: string): Promise<readonly LoanAllocationSetView[] | undefined>;
  /** The property's entries in the `VALID` sets of its non-`VOID` Loans, as a history; undefined for an unknown or foreign PropertyReference. */
  loansOf(propertyReferenceId: string, mreRealmId: string): Promise<readonly PropertyLoan[] | undefined>;
}
