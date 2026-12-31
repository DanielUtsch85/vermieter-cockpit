import { addDays, type AuditActor, type BusinessDate, type Money, type VersionConflict } from '../../shared/index.js';
import { largestRemainder } from '../acquisition/index.js';
import type { Fraction } from '../ownership/index.js';
import { setOn, type LoanAllocationSetView } from './allocation.js';
import { debtFrom, type ClosingReason, type Loan, type LoanStatus } from './loan.js';
import { kindOf, rebasedOnDay, reconciledPlan, type PaymentKind, type RebasedOn, type ReconciledPlan } from './rebase.js';
import { toCents, type FixedRateEnd, type ScheduleEndReason, type SchedulePeriod } from './terms.js';

/**
 * Remaining debt, payments and lender statements (api-design.md §41.6, backlog VC-3-06, phase-3-plan P3-D6, ADR-016).
 * Remaining debt is derived from the contract, the payments that count (§41.5) and the plan (§41.4), never stored; a
 * lender's statement is evidence compared with it, never the truth. Everything is exact in cents.
 */

export type LoanSplitCategory = 'LOAN_INTEREST' | 'LOAN_PRINCIPAL';

/** A split that counts for the Loan (§41.5): of a current Transaction, `CONFIRMED` or `RECONCILED`, not a reversal. */
export interface CountedSplit {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  /** The Transaction's value date (VC-X-164 rule 3); absent or `null` when it has none. */
  readonly valueDate?: BusinessDate | null;
  readonly category: LoanSplitCategory;
  /** Cents, ≥ 0. */
  readonly amount: bigint;
}

/**
 * The Loan-level values on a day; `planned` and `difference` are null without terms. `planned` is the forecast from the
 * last booked payment (§58O question 12 (b): the plan rebased on the actual remaining debt); `plannedAsContracted` and
 * `differenceAsContracted` are the plan as contracted, the difference cumulative (the meaning of `planned` before VC-X-53).
 */
export interface DebtOnDay {
  readonly principalPaid: bigint;
  readonly actual: bigint;
  readonly planned: bigint | null;
  readonly difference: bigint | null;
  readonly plannedAsContracted: bigint | null;
  readonly differenceAsContracted: bigint | null;
  readonly planEndReason: ScheduleEndReason;
  /** The last re-anchoring booked on or before the day; `null` without one (then `planned` is `plannedAsContracted`). */
  readonly rebasedOn: RebasedOn | null;
}

/** The inputs of every read of §41.6, from one snapshot. */
export interface DebtInputs {
  readonly loan: Loan;
  /** `VALID` periods in `validFrom` order. */
  readonly periods: readonly SchedulePeriod[];
  /** Every set with `validUntil`. */
  readonly sets: readonly LoanAllocationSetView[];
  readonly splits: readonly CountedSplit[];
  readonly statements: readonly LoanBalanceStatement[];
}

/** Σ `LOAN_PRINCIPAL` booked on or before `day`. */
export function principalPaidOn(splits: readonly CountedSplit[], day: BusinessDate): bigint {
  return splits.reduce((sum, s) => (s.category === 'LOAN_PRINCIPAL' && s.bookingDate <= day ? sum + s.amount : sum), 0n);
}

/** Whether `day` is after a `CLOSED` Loan's closing date (§41.7). */
const closedBefore = (loan: Loan, day: BusinessDate) => loan.status === 'CLOSED' && loan.closingDate !== null && day > loan.closingDate;

/**
 * `principalOriginal` − principal paid on `day`; 0 before `debtFrom` and after a `CLOSED` Loan's closing date (§41.7);
 * negative when more was paid than lent.
 */
export function actualOn(loan: Loan, splits: readonly CountedSplit[], day: BusinessDate): bigint {
  if (day < debtFrom(loan) || closedBefore(loan, day)) return 0n;
  return toCents(loan.principalOriginal) - principalPaidOn(splits, day);
}

/**
 * The Loan-level values of §41.6 on `day`. `planned` is the plan's balance after its last payment on or before `day`
 * (before the first, the balance the period in effect starts from); with `MATURITY` it is 0 from `maturityDate` on,
 * inclusive (review on #69); `PAYMENT_CAP` keeps `balanceDue`. Before `debtFrom` everything is 0.
 */
export function debtOn(
  loan: Loan,
  periods: readonly SchedulePeriod[],
  splits: readonly CountedSplit[],
  day: BusinessDate,
  reconciled: ReconciledPlan = reconciledPlan(loan, periods, splits),
): DebtOnDay {
  const { endReason } = reconciled.contractUncut.schedule.summary;
  const planEndReason = reconciled.plan.schedule.summary.endReason;
  const rebasedOn = rebasedOnDay(reconciled, day);
  if (day < debtFrom(loan)) {
    const zero = endReason === 'NO_TERMS' ? null : 0n;
    return {
      principalPaid: 0n,
      actual: 0n,
      planned: zero,
      difference: zero,
      plannedAsContracted: zero,
      differenceAsContracted: zero,
      planEndReason,
      rebasedOn,
    };
  }
  const principalPaid = principalPaidOn(splits, day);
  if (closedBefore(loan, day)) {
    // §41.7: after the closing date nothing is owed; principalPaid stays what was paid.
    const zero = endReason === 'NO_TERMS' ? null : 0n;
    return { principalPaid, actual: 0n, planned: zero, difference: zero, plannedAsContracted: zero, differenceAsContracted: zero, planEndReason, rebasedOn };
  }
  const actual = toCents(loan.principalOriginal) - principalPaid;
  if (endReason === 'NO_TERMS') {
    return { principalPaid, actual, planned: null, difference: null, plannedAsContracted: null, differenceAsContracted: null, planEndReason, rebasedOn };
  }
  const maturedBy = (reason: ScheduleEndReason) => reason === 'MATURITY' && loan.maturityDate !== null && day >= loan.maturityDate;
  // plannedBefore(d + 1): the balance after every payment on or before d, restarts of periods from d included.
  const plannedAsContracted = maturedBy(endReason) ? 0n : reconciled.contractUncut.plannedBefore(addDays(day, 1));
  const planned = maturedBy(reconciled.uncut.schedule.summary.endReason) ? 0n : reconciled.uncut.plannedBefore(addDays(day, 1));
  return {
    principalPaid,
    actual,
    planned,
    difference: actual - planned,
    plannedAsContracted,
    differenceAsContracted: actual - plannedAsContracted,
    planEndReason,
    rebasedOn,
  };
}

/**
 * §58V rule 5 (Entscheidung des Projektinhabers, 2026-11-07, question 7): the key of the part outside letting in
 * `largestRemainder`. It sorts before every `propertyReferenceId` (a lowercase uuid, `0-9a-f`), so on a tie of
 * remainders the rounding cent goes to the part outside letting first and no property's interest is overstated by it.
 */
export const OUTSIDE_LETTING_KEY = '#OUTSIDE_LETTING';

/** `distributeSet`'s parts: one per entry, in the set's order, and the part outside letting (`null` without one). */
export interface SetDistribution {
  readonly parts: bigint[];
  readonly outsideLetting: bigint | null;
}

/**
 * `total` cents by the set's shares **and** its part outside letting (§58V rule 5) by largest remainder, ties by key
 * (`OUTSIDE_LETTING_KEY` first, then `propertyReferenceId`); a negative total by its absolute value, the sign restored
 * on each part. The parts, the part outside letting included, sum exactly to `total`. Without a part outside letting
 * `largestRemainder` receives exactly the entries' weights, as before 0077 (no key of weight 0 is added).
 */
export function distributeSet(
  total: bigint,
  allocations: readonly { readonly propertyReferenceId: string; readonly share: Fraction }[],
  outsideLetting: Fraction | null,
): SetDistribution {
  const negative = total < 0n;
  const weights = allocations.map((a) => ({ key: a.propertyReferenceId, weight: a.share }));
  if (outsideLetting !== null) weights.push({ key: OUTSIDE_LETTING_KEY, weight: outsideLetting });
  const parts = largestRemainder(negative ? -total : total, weights);
  const signed = (part: bigint) => (negative ? -part : part);
  return {
    parts: allocations.map((a) => signed(parts.get(a.propertyReferenceId) ?? 0n)),
    outsideLetting: outsideLetting === null ? null : signed(parts.get(OUTSIDE_LETTING_KEY) ?? 0n),
  };
}

/**
 * `total` cents by shares summing to `1/1` by largest remainder, ties by `propertyReferenceId`; a negative total by its
 * absolute value, the sign restored on each part. In the given order; the parts sum exactly to `total`. A set with a
 * part outside letting is distributed by `distributeSet`.
 */
export function distribute(total: bigint, allocations: readonly { readonly propertyReferenceId: string; readonly share: Fraction }[]): bigint[] {
  return distributeSet(total, allocations, null).parts;
}

export interface PropertyDebt {
  readonly propertyReferenceId: string;
  readonly share: Fraction;
  readonly actual: bigint;
  readonly planned: bigint | null;
  readonly difference: bigint | null;
}

/** §58V rule 7: the part outside letting of the remaining debt, beside the items, never one of them. */
export interface OutsideLettingDebt {
  readonly share: Fraction;
  readonly actual: bigint;
  readonly planned: bigint | null;
  readonly difference: bigint | null;
}

/**
 * `actual` and `planned` distributed over the entries and the part outside letting; each `difference` derived as
 * `actual_i − planned_i`, never distributed (F4b): largest remainder is not monotone, so a separately distributed
 * difference could break the identity. The items plus `outsideLetting` sum exactly to each total.
 */
export function debtOfSet(
  debt: Pick<DebtOnDay, 'actual' | 'planned'> & Partial<DebtOnDay>,
  set: LoanAllocationSetView,
): { readonly items: PropertyDebt[]; readonly outsideLetting: OutsideLettingDebt | null } {
  const outside = set.outsideLetting?.share ?? null;
  const actual = distributeSet(debt.actual, set.allocations, outside);
  const planned = debt.planned === null ? null : distributeSet(debt.planned, set.allocations, outside);
  const items = set.allocations.map((a, i) => {
    const actualPart = actual.parts[i] as bigint;
    const plannedPart = planned === null ? null : (planned.parts[i] as bigint);
    return {
      propertyReferenceId: a.propertyReferenceId,
      share: a.share,
      actual: actualPart,
      planned: plannedPart,
      difference: plannedPart === null ? null : actualPart - plannedPart,
    };
  });
  if (outside === null) return { items, outsideLetting: null };
  const outsideActual = actual.outsideLetting as bigint;
  const outsidePlanned = planned === null ? null : (planned.outsideLetting as bigint);
  return {
    items,
    outsideLetting: {
      share: outside,
      actual: outsideActual,
      planned: outsidePlanned,
      difference: outsidePlanned === null ? null : outsideActual - outsidePlanned,
    },
  };
}

/** The items of `debtOfSet` (PropertyReferences only). */
export function debtPerProperty(debt: Pick<DebtOnDay, 'actual' | 'planned'> & Partial<DebtOnDay>, set: LoanAllocationSetView): PropertyDebt[] {
  return debtOfSet(debt, set).items;
}

/** A `CLOSED` Loan's closing (§41.7); `actualOnClosingDate` is derived now, so a later correction shows here. */
export interface Closing {
  readonly closingDate: BusinessDate;
  readonly reason: ClosingReason;
  readonly refinancedByLoanId: string | null;
  readonly actualOnClosingDate: bigint;
}

export type RemainingDebt = DebtOnDay & {
  readonly asOf: BusinessDate;
  readonly debtFrom: BusinessDate;
  readonly principalOriginal: Money;
  readonly latestStatement: StatementView | null;
  readonly closing: Closing | null;
  /** The rebased plan's balance at the end of the fixed-rate period, as in the schedule's summary (#119, §58O). */
  readonly fixedRateEnd: FixedRateEnd | null;
  /** VC-X-164 rule 5: the special repayments booked from `debtFrom` to `asOf`, cents (Loan level only). */
  readonly specialRepaymentsToDate: bigint;
};

export type RemainingDebtPerProperty = RemainingDebt & {
  readonly allocationSetId: string;
  readonly items: readonly PropertyDebt[];
  /** §58V rule 7: beside `items`, `null` without a part outside letting. */
  readonly outsideLetting: OutsideLettingDebt | null;
};

export type RemainingDebtOutcome =
  | { readonly kind: 'LOAN_LEVEL'; readonly debt: RemainingDebt }
  | { readonly kind: 'PER_PROPERTY'; readonly debt: RemainingDebtPerProperty }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | { readonly kind: 'LOAN_NOT_ALLOCATED'; readonly asOf: BusinessDate };

/** §41.6's remaining debt on `asOf`, with the latest `VALID` statement on or before it. */
export function remainingDebt(inputs: DebtInputs, asOf: BusinessDate, perProperty: boolean): RemainingDebtOutcome {
  const { loan, periods, sets, splits, statements } = inputs;
  if (loan.status === 'VOID') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const latest = latestStatementOn(statements, asOf);
  const reconciled = reconciledPlan(loan, periods, splits);
  const debt: RemainingDebt = {
    ...debtOn(loan, periods, splits, asOf, reconciled),
    asOf,
    debtFrom: debtFrom(loan),
    principalOriginal: loan.principalOriginal,
    latestStatement: latest === null ? null : compareStatement(loan, splits, latest),
    closing:
      loan.status === 'CLOSED' && loan.closingDate !== null && loan.closingReason !== null
        ? {
            closingDate: loan.closingDate,
            reason: loan.closingReason,
            refinancedByLoanId: loan.refinancedByLoanId,
            actualOnClosingDate: actualOn(loan, splits, loan.closingDate),
          }
        : null,
    // §58O question 12 (b): the rebased plan's, as the schedule's summary.
    fixedRateEnd: reconciled.plan.schedule.summary.fixedRateEnd,
    specialRepaymentsToDate: reconciled.specialRepayments.reduce(
      (sum, r) => (r.bookingDate >= debtFrom(loan) && r.bookingDate <= asOf ? sum + r.amount : sum),
      0n,
    ),
  };
  if (!perProperty) return { kind: 'LOAN_LEVEL', debt };
  const set = setOn(sets, asOf);
  if (set === null) return { kind: 'LOAN_NOT_ALLOCATED', asOf };
  return { kind: 'PER_PROPERTY', debt: { ...debt, allocationSetId: set.id, ...debtOfSet(debt, set) } };
}

/** VC-X-164 rule 4: one booked payment of the year with its kind (rule 1). */
export interface YearTransaction {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  readonly kind: PaymentKind;
  /** Cents. */
  readonly interest: bigint;
  readonly principal: bigint;
}

/** VC-X-164 rule 4: the year's sums per kind; they add up to `interest` and `principal`. */
export interface PaymentsByKind {
  readonly instalment: { readonly interest: bigint; readonly principal: bigint; readonly count: number };
  readonly specialRepayment: { readonly principal: bigint; readonly count: number };
}

export interface YearPayments {
  readonly year: number;
  readonly interest: bigint;
  readonly principal: bigint;
  /** The number of Transactions. */
  readonly payments: number;
  /** VC-X-164 rule 4: in booking order, then Transaction. */
  readonly transactions: readonly YearTransaction[];
  readonly byKind: PaymentsByKind;
}

export interface PropertyPayments {
  readonly propertyReferenceId: string;
  readonly interest: bigint;
  readonly principal: bigint;
  /** VC-X-164 rule 4: its part of the special repayments (within `principal`), distributed as the principal is. */
  readonly specialRepayment: bigint;
}

/** §58V rule 7: the part outside letting of the year's payments, summed over the splits whose set had one. */
export interface OutsideLettingPayments {
  readonly interest: bigint;
  readonly principal: bigint;
  /** VC-X-164 rule 4: its part of the special repayments. */
  readonly specialRepayment: bigint;
}

/** VC-X-164 rule 4: the year's counted splits as payments, each with its kind, in booking order, then Transaction. */
function yearTransactions(splits: readonly CountedSplit[]): YearTransaction[] {
  const byTransaction = new Map<string, { bookingDate: BusinessDate; interest: bigint; principal: bigint; regular: boolean }>();
  for (const s of splits) {
    const seen = byTransaction.get(s.transactionId) ?? { bookingDate: s.bookingDate, interest: 0n, principal: 0n, regular: false };
    if (s.category === 'LOAN_INTEREST') {
      seen.interest += s.amount;
      seen.regular = true;
    } else seen.principal += s.amount;
    byTransaction.set(s.transactionId, seen);
  }
  return [...byTransaction.entries()]
    .map(([transactionId, p]) => ({
      transactionId,
      bookingDate: p.bookingDate,
      kind: kindOf(p),
      interest: p.interest,
      principal: p.principal,
    }))
    .sort((x, y) => (x.bookingDate !== y.bookingDate ? (x.bookingDate < y.bookingDate ? -1 : 1) : x.transactionId < y.transactionId ? -1 : 1));
}

export type YearPaymentsOutcome =
  | { readonly kind: 'LOAN_LEVEL'; readonly payments: YearPayments }
  | {
      readonly kind: 'PER_PROPERTY';
      readonly payments: YearPayments;
      readonly items: readonly PropertyPayments[];
      /** §58V: beside `items`, `null` when no split of the year had a set with a part outside letting. */
      readonly outsideLetting: OutsideLettingPayments | null;
    }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  /** `bookingDate`: the first counted split of the year on a day without a set. */
  | { readonly kind: 'LOAN_NOT_ALLOCATED'; readonly bookingDate: BusinessDate };

/**
 * The interest and principal paid in `year`. Per property each split is attributed by the set covering its booking
 * date and distributed by largest remainder, then summed per property and category, so each column sums exactly.
 */
export function paymentsInYear(inputs: DebtInputs, year: number, perProperty: boolean): YearPaymentsOutcome {
  const { loan, sets } = inputs;
  if (loan.status === 'VOID') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const prefix = `${year}-`;
  const splits = inputs.splits
    .filter((s) => s.bookingDate.startsWith(prefix))
    .sort((x, y) => (x.bookingDate < y.bookingDate ? -1 : x.bookingDate > y.bookingDate ? 1 : 0));
  const sum = (category: LoanSplitCategory) => splits.reduce((total, s) => (s.category === category ? total + s.amount : total), 0n);
  const transactions = yearTransactions(splits);
  const instalments = transactions.filter((t) => t.kind === 'INSTALMENT');
  const specials = transactions.filter((t) => t.kind === 'SPECIAL_REPAYMENT');
  const special = new Set(specials.map((t) => t.transactionId));
  const payments: YearPayments = {
    year,
    interest: sum('LOAN_INTEREST'),
    principal: sum('LOAN_PRINCIPAL'),
    payments: transactions.length,
    transactions,
    byKind: {
      instalment: {
        interest: instalments.reduce((t, p) => t + p.interest, 0n),
        principal: instalments.reduce((t, p) => t + p.principal, 0n),
        count: instalments.length,
      },
      specialRepayment: { principal: specials.reduce((t, p) => t + p.principal, 0n), count: specials.length },
    },
  };
  if (!perProperty) return { kind: 'LOAN_LEVEL', payments };
  const totals = new Map<string, { interest: bigint; principal: bigint; specialRepayment: bigint }>();
  let outside: { interest: bigint; principal: bigint; specialRepayment: bigint } | null = null;
  const add = (entry: { interest: bigint; principal: bigint; specialRepayment: bigint }, s: CountedSplit, part: bigint) => {
    if (s.category === 'LOAN_INTEREST') entry.interest += part;
    else {
      entry.principal += part;
      // VC-X-164 rule 4: the same part of the same split, so it is distributed exactly as the principal.
      if (special.has(s.transactionId)) entry.specialRepayment += part;
    }
  };
  for (const s of splits) {
    const set = setOn(sets, s.bookingDate);
    if (set === null) return { kind: 'LOAN_NOT_ALLOCATED', bookingDate: s.bookingDate };
    const parts = distributeSet(s.amount, set.allocations, set.outsideLetting?.share ?? null);
    set.allocations.forEach((a, i) => {
      const entry = totals.get(a.propertyReferenceId) ?? { interest: 0n, principal: 0n, specialRepayment: 0n };
      add(entry, s, parts.parts[i] as bigint);
      totals.set(a.propertyReferenceId, entry);
    });
    if (parts.outsideLetting !== null) {
      outside ??= { interest: 0n, principal: 0n, specialRepayment: 0n };
      add(outside, s, parts.outsideLetting);
    }
  }
  const items = [...totals.entries()]
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([propertyReferenceId, t]) => ({ propertyReferenceId, interest: t.interest, principal: t.principal, specialRepayment: t.specialRepayment }));
  return { kind: 'PER_PROPERTY', payments, items, outsideLetting: outside };
}

// Lender statements.

export type LoanBalanceStatementId = string & { readonly __brand: 'LoanBalanceStatementId' };

export const STATEMENT_STATUSES = ['VALID', 'VOID'] as const;
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

export interface StatementData {
  readonly statementDate: BusinessDate;
  /** ≥ 0, EUR. */
  readonly balance: Money;
  readonly source: string;
  readonly notes: string | null;
}

export interface LoanBalanceStatement extends StatementData {
  readonly id: LoanBalanceStatementId;
  readonly loanId: string;
  readonly mreRealmId: string;
  readonly status: StatementStatus;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly createdAt: Date;
  readonly version: number;
}

/** A statement with its comparison, derived at each read so it follows later corrections of the ledger. */
export interface StatementView extends LoanBalanceStatement {
  readonly comparison: {
    /** The actual remaining debt on `statementDate` as derived now, cents. */
    readonly actualOnDate: bigint;
    /** `balance − actualOnDate`, signed cents. */
    readonly difference: bigint;
  };
}

export function compareStatement(loan: Loan, splits: readonly CountedSplit[], statement: LoanBalanceStatement): StatementView {
  const actualOnDate = actualOn(loan, splits, statement.statementDate);
  return { ...statement, comparison: { actualOnDate, difference: toCents(statement.balance) - actualOnDate } };
}

/** The `VALID` statement with the latest `statementDate` on or before `asOf`; of several that day, the last created. */
export function latestStatementOn(statements: readonly LoanBalanceStatement[], asOf: BusinessDate): LoanBalanceStatement | null {
  let latest: LoanBalanceStatement | null = null;
  for (const s of statements) {
    if (s.status !== 'VALID' || s.statementDate > asOf) continue;
    if (latest === null || s.statementDate > latest.statementDate || (s.statementDate === latest.statementDate && s.createdAt >= latest.createdAt)) latest = s;
  }
  return latest;
}

/** Statements by `statementDate`, then `createdAt`, each with its comparison. */
export function statementViews(inputs: DebtInputs, status?: StatementStatus): StatementView[] {
  return [...inputs.statements]
    .filter((s) => status === undefined || s.status === status)
    .sort((x, y) => (x.statementDate !== y.statementDate ? (x.statementDate < y.statementDate ? -1 : 1) : x.createdAt.getTime() - y.createdAt.getTime()))
    .map((s) => compareStatement(inputs.loan, inputs.splits, s));
}

export function statementFingerprint(loanId: string, data: StatementData): string {
  return JSON.stringify([loanId, data.statementDate, data.balance.amount, data.source, data.notes]);
}

export type StatementRefusal =
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | { readonly kind: 'STATEMENT_BEFORE_DEBT'; readonly debtFrom: BusinessDate }
  | { readonly kind: 'STATEMENT_AFTER_CLOSING'; readonly closingDate: BusinessDate };

/** Checks 3 and 4 of §41.6's create, then a `CLOSED` Loan's closing date (§41.7); undefined when it may be recorded. */
export function checkStatement(loan: Loan, statementDate: BusinessDate): StatementRefusal | undefined {
  if (loan.status === 'VOID') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  const from = debtFrom(loan);
  if (statementDate < from) return { kind: 'STATEMENT_BEFORE_DEBT', debtFrom: from };
  if (loan.status === 'CLOSED' && loan.closingDate !== null && statementDate > loan.closingDate)
    return { kind: 'STATEMENT_AFTER_CLOSING', closingDate: loan.closingDate };
  return undefined;
}

export type VoidStatementPlan =
  | { readonly kind: 'VOID'; readonly next: LoanBalanceStatement }
  /** Already void: a 200 no-op whatever the reason or version; the first reason and time stay. */
  | { readonly kind: 'UNCHANGED' }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus };

export function planVoidStatement(loan: Loan, current: LoanBalanceStatement, reason: string, at: Date): VoidStatementPlan {
  if (current.status === 'VOID') return { kind: 'UNCHANGED' };
  if (loan.status === 'VOID') return { kind: 'LOAN_NOT_ACTIVE', status: loan.status };
  return { kind: 'VOID', next: { ...current, status: 'VOID', voidedAt: at, voidReason: reason, version: current.version + 1 } };
}

export type CreateStatementOutcome =
  | { readonly kind: 'CREATED'; readonly statement: StatementView }
  | { readonly kind: 'REPLAYED'; readonly statement: StatementView }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'LOAN_NOT_FOUND' }
  | StatementRefusal;

export type VoidStatementOutcome =
  | { readonly kind: 'VOIDED'; readonly statement: StatementView; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'LOAN_NOT_ACTIVE'; readonly status: LoanStatus }
  | VersionConflict;

/** Persistence port, implemented in infrastructure/postgres. Everything is scoped to the given Realm. */
export interface LoanDebtRepository {
  /** The Loan, its `VALID` periods, its sets, the counted splits and the statements in one `REPEATABLE READ READ ONLY` snapshot. */
  debtInputs(loanId: string, mreRealmId: string): Promise<DebtInputs | undefined>;
  /** The Loan `FOR UPDATE`, then `checkStatement`; claims the key in the same transaction. */
  createStatement(
    loanId: string,
    mreRealmId: string,
    data: StatementData,
    actor: AuditActor,
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateStatementOutcome>;
  /** The Loan `FOR UPDATE`, then the statement and `planVoidStatement`. */
  voidStatement(
    loanId: string,
    statementId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidStatementOutcome>;
}
