import { addMonths, type BusinessDate } from '../../shared/index.js';
import { days360, type AccrualSegment } from './accrual.js';
import type { CountedSplit } from './debt.js';
import type { Loan } from './loan.js';
import { nearestEntry } from './payment-proposal.js';
import { loanPlan, planOf, toCents, type AppliedRestart, type PlanRestart, type SchedulePeriod, type WalkedPlan } from './terms.js';

/**
 * The plan reconciled with the real bookings (api-design.md §58O open question 12 (b) and (c); Entscheidung des
 * Projektinhabers, 2026-11-05, question 12): the simple rule stays (a full interval on every entry), and every booked
 * payment re-anchors the plan on the actual remaining debt (§41.6's `actual`) on its booking date. A regular debit (one
 * with a `LOAN_INTEREST` split) is matched to its nearest entry of the contract plan (§41.5's `nearestEntry`) and counts
 * as that entry paid, so the plan restarts with the entry after it; a principal-only payment (a special repayment)
 * matches no entry and restarts the plan with the first entry after its booking date. Entries before the first restart
 * are the contract's; each later one follows the restart before it, so a payment booked as the rebased plan says is no
 * deviation. Financing's reads (schedule, remaining debt, `fixedRateEnd`, the proposal) read this plan; Taxation keeps
 * reading the contract plan (`loanSchedule`), so no due date, no §58L period and no tax figure moves by it.
 */

/** Informative (§58O (c)): a booked payment whose split differs from its matched entry's, on that entry only. */
export interface BookedSplitDeviation {
  readonly code: 'BOOKED_SPLIT_DIFFERS_FROM_PLAN';
  readonly transactionId: string;
  /** Cents. */
  readonly booked: { readonly interest: bigint; readonly principal: bigint };
  readonly planned: { readonly interest: bigint; readonly principal: bigint };
}

/**
 * The kind of a booked payment (VC-X-164 rule 1, Entscheidung des Projektinhabers, 2026-12-31, question 2): principal
 * only is a special repayment, anything with an interest split an instalment. The rebase's rule, named.
 */
export type PaymentKind = 'INSTALMENT' | 'SPECIAL_REPAYMENT';

/** VC-X-164's informative flags on a special repayment's row. */
export type SpecialRepaymentFlag = 'SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE' | 'VALUE_DATE_MISSING' | 'PRINCIPAL_ONLY_ON_DUE_DATE';

/** A special repayment as the schedule shows it (VC-X-164 rule 2): between the entries, not numbered. */
export interface SpecialRepaymentRow {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  /** The date its interest effect starts from (rule 3): the value date, else the booking date (`VALUE_DATE_MISSING`). */
  readonly valueDate: BusinessDate;
  /** Cents. */
  readonly amount: bigint;
  /** The actual remaining debt after it, cents. */
  readonly balanceAfter: bigint;
  readonly flags: readonly SpecialRepaymentFlag[];
}

/** Where the plan was last re-anchored (`rebasedOn`): the entries after `entryNumber` start from `actualBalance`. */
export interface RebasedOn {
  /** VC-X-164 rule 2: the kind of the payment that re-anchored the plan. */
  readonly kind: PaymentKind;
  readonly bookingDate: BusinessDate;
  /** The number of the last entry before the rebased ones (the matched entry of a regular debit); 0 before the first. */
  readonly entryNumber: number;
  /** Cents. */
  readonly actualBalance: bigint;
  readonly transactionId: string;
  /** `BOOKED_SPLIT_DIFFERS_FROM_PLAN` of the payment that re-anchored the plan, if any. */
  readonly flags: readonly BookedSplitDeviation[];
}

export interface ReconciledPlan {
  /** The rebased plan, cut at a `CLOSED` Loan's closing (§41.7). */
  readonly plan: WalkedPlan;
  /** The same plan uncut (its `endReason` decides `MATURITY` for `planned`, as the contract's does today). */
  readonly uncut: WalkedPlan;
  /** The plan as contracted, cut and uncut. */
  readonly contract: WalkedPlan;
  readonly contractUncut: WalkedPlan;
  /** Every restart the walk applied, by booking date. */
  readonly rebases: readonly RebasedOn[];
  /** `BOOKED_SPLIT_DIFFERS_FROM_PLAN` by entry number. */
  readonly deviations: ReadonlyMap<number, readonly BookedSplitDeviation[]>;
  /** VC-X-164 rule 2: every counted special repayment, in booking order (uncut; the schedule cuts it as its entries). */
  readonly specialRepayments: readonly SpecialRepaymentRow[];
}

interface BookedPayment {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  readonly valueDate: BusinessDate | null;
  readonly interest: bigint;
  readonly principal: bigint;
  readonly regular: boolean;
}

/** The counted splits per Transaction, by booking date, then Transaction. */
function bookedPayments(splits: readonly CountedSplit[]): BookedPayment[] {
  const byTransaction = new Map<string, { bookingDate: BusinessDate; valueDate: BusinessDate | null; interest: bigint; principal: bigint; regular: boolean }>();
  for (const s of splits) {
    const seen = byTransaction.get(s.transactionId) ?? {
      bookingDate: s.bookingDate,
      valueDate: s.valueDate ?? null,
      interest: 0n,
      principal: 0n,
      regular: false,
    };
    if (s.category === 'LOAN_INTEREST') {
      seen.interest += s.amount;
      seen.regular = true;
    } else seen.principal += s.amount;
    byTransaction.set(s.transactionId, seen);
  }
  return [...byTransaction.entries()]
    .map(([transactionId, p]) => ({ transactionId, ...p }))
    .sort((x, y) => (x.bookingDate !== y.bookingDate ? (x.bookingDate < y.bookingDate ? -1 : 1) : x.transactionId < y.transactionId ? -1 : 1));
}

/** The actual remaining debt after `day`'s bookings, never below 0 for the plan. */
function actualAfter(loan: Pick<Loan, 'principalOriginal'>, splits: readonly CountedSplit[], day: BusinessDate): bigint {
  const paid = splits.reduce((sum, s) => (s.category === 'LOAN_PRINCIPAL' && s.bookingDate <= day ? sum + s.amount : sum), 0n);
  const actual = toCents(loan.principalOriginal) - paid;
  return actual > 0n ? actual : 0n;
}

/**
 * VC-X-164 question 12 (Entscheidung des Projektinhabers, 2026-12-31): the day a booked payment takes effect in the plan,
 * a special repayment's value date (without one its booking date, question 11), a regular debit's booking date.
 */
const effectiveDate = (payment: BookedPayment): BusinessDate => (payment.regular ? payment.bookingDate : (payment.valueDate ?? payment.bookingDate));

/** The actual remaining debt after every payment effective on or before `day` (question 12). */
function actualEffective(loan: Pick<Loan, 'principalOriginal'>, payments: readonly BookedPayment[], day: BusinessDate): bigint {
  const paid = payments.reduce((sum, p) => (effectiveDate(p) <= day ? sum + p.principal : sum), 0n);
  const actual = toCents(loan.principalOriginal) - paid;
  return actual > 0n ? actual : 0n;
}

/** VC-X-164 rule 1: the kind of a booked payment. */
export const kindOf = (payment: { readonly regular: boolean }): PaymentKind => (payment.regular ? 'INSTALMENT' : 'SPECIAL_REPAYMENT');

/**
 * VC-X-164 rule 3: where in the contract plan a special repayment valued on `date` falls. `index` is its entry (the first
 * after `date`; a payment valued on an entry's date counts after that entry, `d = 0` for the next), `days` the 30/360
 * days from the interval's start (the previous entry's date; for the first entry its own interval back from it) to
 * `date`, within `[0, D]`; `null` days after the plan's last entry.
 */
function intervalOf(
  entries: readonly { readonly paymentDate: BusinessDate; readonly termsId: string }[],
  periods: readonly SchedulePeriod[],
  date: BusinessDate,
): { readonly index: number; readonly days: number | null } {
  const index = entries.filter((e) => e.paymentDate <= date).length;
  const entry = entries[index];
  if (entry === undefined) return { index, days: null };
  const months = periods.find((p) => p.id === entry.termsId)?.paymentIntervalMonths ?? 1;
  const start = index > 0 ? (entries[index - 1] as (typeof entries)[number]).paymentDate : addMonths(entry.paymentDate, -months);
  return { index, days: Math.min(Math.max(days360(start, date), 0), 30 * months) };
}

/** §58O question 12 (b), (c): the plan re-anchored by the Loan's counted splits (§41.5), from one snapshot. */
export function reconciledPlan(
  loan: Pick<Loan, 'principalOriginal' | 'maturityDate' | 'status' | 'closingDate'>,
  periods: readonly SchedulePeriod[],
  splits: readonly CountedSplit[],
): ReconciledPlan {
  const contract = loanPlan(loan, periods);
  const contractUncut = planOf(loan.principalOriginal, loan.maturityDate, periods);
  const entries = contract.schedule.entries;
  const restarts: (PlanRestart & { readonly payment: BookedPayment; readonly matched: number | null; readonly days: number | null })[] = [];
  const specialRepayments: SpecialRepaymentRow[] = [];
  const booked = bookedPayments(splits);
  for (const payment of booked) if (!payment.regular) specialRepayments.push(specialRow(entries, payment, actualAfter(loan, splits, payment.bookingDate)));
  // Question 12: the plan is re-anchored in the order the payments take effect (stable: by booking date within a day),
  // each from the actual remaining debt after the payments effective on or before its day.
  const inEffect = [...booked].sort((a, b) => (effectiveDate(a) < effectiveDate(b) ? -1 : effectiveDate(a) > effectiveDate(b) ? 1 : 0));
  for (const payment of inEffect) {
    const balance = actualEffective(loan, booked, effectiveDate(payment));
    if (entries.length === 0) continue;
    const matched = payment.regular ? (nearestEntry(entries, payment.bookingDate)?.number ?? null) : null;
    // A regular debit counts as its matched entry paid; a special repayment as every entry up to its value date
    // (VC-X-164 rule 3; without a value date its booking date, VALUE_DATE_MISSING).
    const at = matched === null ? intervalOf(entries, periods, effectiveDate(payment)) : { index: matched, days: null };
    // A later booking re-anchors from its own entry on: restarts at or after it are superseded; a special repayment
    // in the same interval as the one before keeps that one's segments and adds its own (edge case 1).
    let accrual: AccrualSegment[] = [];
    while (restarts.length > 0 && (restarts.at(-1) as PlanRestart).index >= at.index) {
      const superseded = restarts.pop() as (typeof restarts)[number];
      if (at.days !== null && superseded.index === at.index && superseded.days !== null && superseded.days <= at.days) {
        accrual = [...(superseded.accrual ?? []), { balance: superseded.balance, days: at.days - superseded.days }];
      } else if (at.days === null && superseded.index === at.index && (superseded.accrual?.length ?? 0) > 0) {
        // A regular debit of the entry before the interval, taking effect after a special repayment in it: the
        // special repayment's segments stay, each lower by the debit's principal (paid at the interval's start).
        accrual = (superseded.accrual ?? []).map((segment) => ({ balance: segment.balance - payment.principal, days: segment.days }));
      }
    }
    if (at.days !== null && accrual.length === 0) accrual = [{ balance: balance + payment.principal, days: at.days }];
    restarts.push({
      index: at.index,
      balance,
      bookingDate: payment.bookingDate,
      payment,
      matched,
      days: at.days,
      ...(accrual.length === 0 ? {} : { accrual }),
    });
  }
  if (restarts.length === 0) return { plan: contract, uncut: contractUncut, contract, contractUncut, rebases: [], deviations: new Map(), specialRepayments };
  const plan = loanPlan(loan, periods, restarts);
  const uncut = planOf(loan.principalOriginal, loan.maturityDate, periods, restarts);
  const deviations = new Map<number, BookedSplitDeviation[]>();
  const flagsOf = new Map<string, BookedSplitDeviation[]>();
  for (const payment of bookedPayments(splits)) {
    if (!payment.regular) continue;
    const number = nearestEntry(entries, payment.bookingDate)?.number;
    const entry = number === undefined ? undefined : plan.schedule.entries[number - 1];
    if (entry === undefined || (entry.interest === payment.interest && entry.principal === payment.principal)) continue;
    const flag: BookedSplitDeviation = {
      code: 'BOOKED_SPLIT_DIFFERS_FROM_PLAN',
      transactionId: payment.transactionId,
      booked: { interest: payment.interest, principal: payment.principal },
      planned: { interest: entry.interest, principal: entry.principal },
    };
    deviations.set(entry.number, [...(deviations.get(entry.number) ?? []), flag]);
    flagsOf.set(payment.transactionId, [flag]);
  }
  const rebases = uncut.applied.map((a: AppliedRestart, i) => {
    const restart = restarts[i] as (typeof restarts)[number];
    return {
      kind: kindOf(restart.payment),
      bookingDate: a.bookingDate,
      entryNumber: a.index,
      actualBalance: a.balance,
      transactionId: restart.payment.transactionId,
      flags: flagsOf.get(restart.payment.transactionId) ?? [],
    };
  });
  return { plan, uncut, contract, contractUncut, rebases, deviations, specialRepayments };
}

/**
 * VC-X-164's row of a special repayment with its informative flags: the interest hint always (Entscheidung des
 * Projektinhabers, 2026-12-31, question 1), `VALUE_DATE_MISSING` without a value date (question 11), and
 * `PRINCIPAL_ONLY_ON_DUE_DATE` when its amount is the plan's payment of the entry nearest it (question 6).
 */
function specialRow(entries: ReturnType<typeof loanPlan>['schedule']['entries'], payment: BookedPayment, balanceAfter: bigint): SpecialRepaymentRow {
  const flags: SpecialRepaymentFlag[] = ['SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE'];
  if (payment.valueDate === null) flags.push('VALUE_DATE_MISSING');
  if (nearestEntry(entries, payment.bookingDate)?.payment === payment.principal) flags.push('PRINCIPAL_ONLY_ON_DUE_DATE');
  return {
    transactionId: payment.transactionId,
    bookingDate: payment.bookingDate,
    valueDate: payment.valueDate ?? payment.bookingDate,
    amount: payment.principal,
    balanceAfter,
    flags,
  };
}

/** The last re-anchoring booked on or before `day` (`null` before the first booked payment). */
export function rebasedOnDay(reconciled: ReconciledPlan, day: BusinessDate): RebasedOn | null {
  // The latest booked among them: the restarts are in the order they take effect (question 12), not by booking date.
  return reconciled.rebases
    .filter((r) => r.bookingDate <= day)
    .reduce<RebasedOn | null>((last, r) => (last === null || r.bookingDate >= last.bookingDate ? r : last), null);
}
