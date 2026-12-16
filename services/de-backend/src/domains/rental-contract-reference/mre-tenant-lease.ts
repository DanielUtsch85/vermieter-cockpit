import { ExactDecimal, canonicalJson, type AuditActor, type Fingerprinter } from '../../shared/index.js';

/**
 * Editing an MRE Tenant's lease through the DE backend (api-design.md §37.13, VC-X-103): the lease as DE reads it, its
 * `ETag`, the three changes (rule 5; `WITHDRAW_TERMINATION` dropped out after contract case 8), the lease each change
 * builds (rule 6), and the checks of the command (preconditions, no-op, verification). MRE stays the source of the
 * lease; DE stores none of it apart from the idempotency record and the AuditRecord, and neither holds an amount of
 * MRE's or a name (question 9).
 *
 * Dates are ISO `YYYY-MM-DD`; `rent` and `amount` are MRE's exact decimal texts (the write sends them back unchanged); rule 4's answer rounds them.
 */

export interface MreLeaseExpense {
  readonly title: string;
  readonly amount: string;
  readonly beginDate: string | null;
  readonly endDate: string | null;
}

export interface MreLeaseLine {
  readonly mrePropertyId: string;
  readonly entryDate: string | null;
  readonly exitDate: string | null;
  /** Null when MRE holds no rent for the line (edge case 1). */
  readonly rent: string | null;
  readonly expenses: readonly MreLeaseExpense[];
}

/** The lease fields of one MRE Tenant (rule 4): no name, no contact, no property copy. */
export interface MreTenantLease {
  readonly mreTenantId: string;
  readonly beginDate: string | null;
  readonly endDate: string | null;
  readonly terminationDate: string | null;
  /** MRE's `leaseId`. */
  readonly leaseTypeId: string | null;
  readonly lines: readonly MreLeaseLine[];
}

export const LEASE_CHANGES = ['TERMINATE', 'EXTEND', 'AMOUNTS_FROM'] as const;
export type LeaseChangeKind = (typeof LEASE_CHANGES)[number];

/** One change of `POST …/lease/amend` (rule 5), validated at the API boundary. */
export type LeaseChange =
  | { readonly change: 'TERMINATE'; readonly terminationDate: string }
  | { readonly change: 'EXTEND'; readonly endDate: string }
  | {
      readonly change: 'AMOUNTS_FROM';
      readonly mrePropertyId: string;
      /** `YYYY-MM`. */
      readonly effectiveMonth: string;
      readonly rent?: string;
      readonly expenses?: readonly { readonly title: string; readonly amount: string }[];
    };

/** Why a change cannot be made on the lease read (rule 7 step 7, edge cases 1 and 2), answered as `409`. */
export type LeaseChangeRefusal =
  | { readonly code: 'LEASE_INCOMPLETE' }
  | { readonly code: 'AMBIGUOUS_LINE' }
  | {
      readonly code: 'LEASE_CHANGE_NOT_POSSIBLE';
      readonly reason: 'TERMINATION_OUTSIDE_LEASE' | 'END_NOT_LATER' | 'NO_LINE_FOR_MONTH' | 'MONTH_NOT_AFTER_ENTRY' | 'MONTH_AFTER_LEASE_END';
    };

/** Rule 4's `editable`: per change whether it can be made on this lease, and why not. */
export interface LeaseEditability {
  readonly terminate: { readonly possible: boolean; readonly reason?: string };
  readonly extend: { readonly possible: boolean; readonly reason?: string };
  readonly amountsFrom: { readonly possible: boolean; readonly reason?: string };
  /** Always false (contract case 8, decided 2026-12-16): the Cockpit says so instead of offering it. */
  readonly withdrawTermination: { readonly possible: false; readonly reason: 'NOT_POSSIBLE_IN_MRE' };
}

const dayBefore = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

const firstOf = (month: string): string => `${month}-01`;

/** The lease's last day: the termination if any, else the end. */
export function leaseLastDay(lease: MreTenantLease): string | null {
  return lease.terminationDate ?? lease.endDate;
}

/** Edge case 1: MRE would empty the schedule of a lease without full rent data. */
export function leaseIsComplete(lease: MreTenantLease): boolean {
  return (
    lease.beginDate !== null &&
    lease.endDate !== null &&
    lease.lines.length > 0 &&
    lease.lines.every((line) => line.rent !== null && line.entryDate !== null && line.exitDate !== null)
  );
}

const covers = (line: MreLeaseLine, day: string): boolean => line.entryDate !== null && line.exitDate !== null && line.entryDate <= day && day <= line.exitDate;
const expenseCovers = (line: MreLeaseLine, expense: MreLeaseExpense, day: string): boolean => {
  const begin = expense.beginDate ?? line.entryDate;
  const end = expense.endDate ?? line.exitDate;
  return begin !== null && end !== null && begin <= day && day <= end;
};

/** The lines of the property that cover a day (edge case 2: more than one is ambiguous). */
function linesCovering(lease: MreTenantLease, mrePropertyId: string, day: string): readonly number[] {
  return lease.lines.flatMap((line, index) => (line.mrePropertyId === mrePropertyId && covers(line, day) ? [index] : []));
}

const sameAmount = (a: string | null, b: string): boolean => {
  if (a === null) return false;
  try {
    return ExactDecimal.of(a).equals(ExactDecimal.of(b));
  } catch {
    return a === b;
  }
};

/** The expenses that cover a day, as `{ title, amount }` in a canonical order, for comparison. */
function expenseSet(line: MreLeaseLine, day: string): string {
  const set = line.expenses
    .filter((expense) => expenseCovers(line, expense, day))
    .map((expense) => ({ title: expense.title, amount: ExactDecimal.of(expense.amount).toString() }));
  return canonicalJson(set.sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b))));
}

function requestedSet(expenses: readonly { readonly title: string; readonly amount: string }[]): string {
  const set = expenses.map((expense) => ({ title: expense.title, amount: ExactDecimal.of(expense.amount).toString() }));
  return canonicalJson(set.sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b))));
}

/**
 * Whether the lease holds the change already: the no-op of rule 7 step 5, and the check "the change is there" of step 9.
 * For `AMOUNTS_FROM` the one line of the property that covers the month's first day carries the rent and the expenses
 * asked for (edge case 5: the same amounts as before are a no-op, no new line).
 */
export function holdsChange(lease: MreTenantLease, change: LeaseChange): boolean {
  switch (change.change) {
    case 'TERMINATE':
      return lease.terminationDate === change.terminationDate;
    case 'EXTEND':
      return lease.endDate === change.endDate;
    case 'AMOUNTS_FROM': {
      const day = firstOf(change.effectiveMonth);
      const found = linesCovering(lease, change.mrePropertyId, day);
      if (found.length !== 1) return false;
      const line = lease.lines[found[0] as number] as MreLeaseLine;
      if (change.rent !== undefined && !sameAmount(line.rent, change.rent)) return false;
      if (change.expenses !== undefined && expenseSet(line, day) !== requestedSet(change.expenses)) return false;
      return true;
    }
  }
}

/** Rule 5's preconditions on the lease read (rule 7 step 7), DE's own records aside. Undefined when the change can be made. */
export function refuseChange(lease: MreTenantLease, change: LeaseChange): LeaseChangeRefusal | undefined {
  if (!leaseIsComplete(lease)) return { code: 'LEASE_INCOMPLETE' };
  const begin = lease.beginDate as string;
  const end = lease.endDate as string;
  switch (change.change) {
    case 'TERMINATE':
      return change.terminationDate < begin || change.terminationDate > end
        ? { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'TERMINATION_OUTSIDE_LEASE' }
        : undefined;
    case 'EXTEND':
      return change.endDate <= end ? { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'END_NOT_LATER' } : undefined;
    case 'AMOUNTS_FROM': {
      const day = firstOf(change.effectiveMonth);
      const last = leaseLastDay(lease) as string;
      if (day > last) return { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'MONTH_AFTER_LEASE_END' };
      const found = linesCovering(lease, change.mrePropertyId, day);
      if (found.length > 1) return { code: 'AMBIGUOUS_LINE' };
      if (found.length === 0) return { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'NO_LINE_FOR_MONTH' };
      const line = lease.lines[found[0] as number] as MreLeaseLine;
      // An expenses-only change may start on the line's first day; a new rent needs an earlier part to keep.
      if (change.rent !== undefined && (line.entryDate as string) >= day) return { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'MONTH_NOT_AFTER_ENTRY' };
      return undefined;
    }
  }
}

/** Rule 4's `editable`, from the lease read alone. */
export function editabilityOf(lease: MreTenantLease): LeaseEditability {
  const withdrawTermination = { possible: false, reason: 'NOT_POSSIBLE_IN_MRE' } as const;
  if (!leaseIsComplete(lease)) {
    const no = { possible: false, reason: 'LEASE_INCOMPLETE' };
    return { terminate: no, extend: no, amountsFrom: no, withdrawTermination };
  }
  return {
    terminate: { possible: true },
    extend: { possible: true },
    amountsFrom: { possible: true },
    withdrawTermination,
  };
}

/**
 * The lease after the change (rule 6), from the lease read; the caller has checked `refuseChange` first.
 *
 * - `TERMINATE`: the termination date alone.
 * - `EXTEND`: the end date, and each line's `exitDate` and each expense's `endDate` that ended with the lease move with
 *   it; otherwise the new terms would carry no rent (contract case 7 sends it so).
 * - `AMOUNTS_FROM` with `rent`: the line ends on the day before the month, with its expenses that ran past that day; a
 *   new line of the same property begins on the month's first day, with the old `exitDate`, the new rent and the
 *   expenses that covered the month (or the new ones).
 * - `AMOUNTS_FROM` with `expenses` only: in the same line, each expense that covers the month ends on the day before
 *   (or is dropped when it began on that month), and each new one runs from the month's first day to the line's end.
 */
export function applyChange(lease: MreTenantLease, change: LeaseChange): MreTenantLease {
  switch (change.change) {
    case 'TERMINATE':
      return { ...lease, terminationDate: change.terminationDate };
    case 'EXTEND': {
      const old = lease.endDate;
      const move = (date: string | null) => (date !== null && date === old ? change.endDate : date);
      return {
        ...lease,
        endDate: change.endDate,
        lines: lease.lines.map((line) => ({
          ...line,
          exitDate: move(line.exitDate),
          expenses: line.expenses.map((expense) => ({ ...expense, endDate: move(expense.endDate) })),
        })),
      };
    }
    case 'AMOUNTS_FROM': {
      const day = firstOf(change.effectiveMonth);
      const before = dayBefore(day);
      const index = linesCovering(lease, change.mrePropertyId, day)[0] as number;
      const line = lease.lines[index] as MreLeaseLine;
      const exit = line.exitDate as string;
      const covering = line.expenses.filter((expense) => expenseCovers(line, expense, day));
      const newExpenses: readonly MreLeaseExpense[] =
        change.expenses === undefined
          ? covering.map((expense) => ({ ...expense, beginDate: day, endDate: expense.endDate ?? exit }))
          : change.expenses.map((expense) => ({ title: expense.title, amount: expense.amount, beginDate: day, endDate: exit }));
      // The part before the month: expenses that end before it stay, those that run into it end the day before.
      const kept = line.expenses.flatMap((expense): MreLeaseExpense[] => {
        const begin = expense.beginDate ?? line.entryDate;
        if (begin !== null && begin >= day) return [];
        const end = expense.endDate ?? exit;
        return [{ ...expense, beginDate: begin, endDate: end >= day ? before : end }];
      });
      // Expenses that begin after the month's first day are not in the set the change replaces: they stay as they are.
      const later = line.expenses.filter((expense) => {
        const begin = expense.beginDate ?? line.entryDate;
        return begin !== null && begin > day;
      });
      const lines = [...lease.lines];
      if (change.rent === undefined) {
        lines[index] = { ...line, expenses: [...kept, ...newExpenses, ...later] };
      } else {
        lines.splice(
          index,
          1,
          { ...line, exitDate: before, expenses: kept },
          { mrePropertyId: line.mrePropertyId, entryDate: day, exitDate: exit, rent: change.rent, expenses: [...newExpenses, ...later] },
        );
      }
      return { ...lease, lines };
    }
  }
}

/** The month the change takes effect, for the AuditRecord and the verification (rule 7 step 9). */
export function effectiveMonthOf(lease: MreTenantLease, change: LeaseChange): string {
  switch (change.change) {
    case 'AMOUNTS_FROM':
      return change.effectiveMonth;
    case 'TERMINATE':
      // The first month after the termination's month: MRE keeps the termination month whole (edge case 6).
      return nextMonth(change.terminationDate.slice(0, 7));
    case 'EXTEND':
      return nextMonth((lease.endDate as string).slice(0, 7));
  }
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * The strong `ETag` of a lease (rule 4): `ml-` and the first 32 hex digits of SHA-256 over the canonical JSON of exactly
 * the lease fields. A change of a name, a contact or a payment does not change it (mutation 9).
 */
export function mreLeaseETag(lease: MreTenantLease, fingerprinter: Fingerprinter): string {
  const fields = {
    mreTenantId: lease.mreTenantId,
    beginDate: lease.beginDate,
    endDate: lease.endDate,
    terminationDate: lease.terminationDate,
    leaseTypeId: lease.leaseTypeId,
    lines: lease.lines.map((line) => ({
      mrePropertyId: line.mrePropertyId,
      entryDate: line.entryDate,
      exitDate: line.exitDate,
      rent: line.rent,
      expenses: line.expenses.map((e) => ({ title: e.title, amount: e.amount, beginDate: e.beginDate, endDate: e.endDate })),
    })),
  };
  return `ml-${fingerprinter.sha256Hex(canonicalJson(fields)).slice(0, 32)}`;
}

/** An `If-Match` tag of this command: `ml-` and 32 lower-case hex digits; any other tag never matches. */
export const MRE_LEASE_ETAG = /^ml-[0-9a-f]{32}$/;

/** The identity of a request for `Idempotency-Key` (§15, rule 7 step 3): the path's id and the normalised change. */
export function leaseChangeFingerprint(mreTenantId: string, change: LeaseChange): string {
  const normal =
    change.change === 'AMOUNTS_FROM'
      ? {
          ...change,
          ...(change.rent === undefined ? {} : { rent: ExactDecimal.of(change.rent).toString() }),
          ...(change.expenses === undefined
            ? {}
            : { expenses: change.expenses.map((e) => ({ title: e.title, amount: ExactDecimal.of(e.amount).toString() })) }),
        }
      : change;
  return canonicalJson({ mreTenantId, ...normal });
}

/** One term of the Tenant as the verification compares it (rule 7 step 9): MRE's due amount and its payments. */
export interface LeaseTermSnapshot {
  /** `YYYYMMDDHH`. */
  readonly term: string;
  readonly grandTotal: string;
  readonly payments: readonly string[];
}

/** `affectedTerms` of the answer (rule 7): counts only, never amounts. */
export interface AffectedTerms {
  readonly dueChanged: number;
  readonly withDeMatch: number;
  readonly withMrePayment: number;
}

/**
 * Rule 7 step 9: the terms before the effective month (for `AMOUNTS_FROM`) or every term that remains (for the date
 * changes, the new ones of an extension aside) keep their due amount and payments, and every payment read before is
 * still there. Returns the terms that drifted, sorted; empty when none did.
 */
export function driftedTerms(change: LeaseChange, effectiveMonth: string, before: readonly LeaseTermSnapshot[], after: readonly LeaseTermSnapshot[]): string[] {
  const afterByTerm = new Map(after.map((t) => [t.term, t]));
  const monthKey = effectiveMonth.replace('-', '');
  const drift = new Set<string>();
  for (const term of before) {
    const now = afterByTerm.get(term.term);
    const guarded = change.change === 'AMOUNTS_FROM' ? term.term.slice(0, 6) < monthKey : change.change === 'EXTEND' || term.term.slice(0, 6) < monthKey;
    if (guarded) {
      if (now === undefined || !sameAmount(now.grandTotal, term.grandTotal) || !samePayments(term.payments, now.payments)) drift.add(term.term);
    } else if (term.payments.length > 0 && (now === undefined || !samePayments(term.payments, now.payments))) {
      // A term from the month may change its due amount, never lose a payment.
      drift.add(term.term);
    }
  }
  return [...drift].sort();
}

function samePayments(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((amount, i) => sameAmount(b[i] ?? null, amount));
}

/** The answer of a successful amend, as recorded for a replay: the lease after, its tag, the counts and any warnings. */
export interface MreLeaseAmendResult {
  readonly lease: MreTenantLease;
  readonly etag: string;
  readonly affectedTerms?: AffectedTerms;
  /** The terms that drifted (rule 7 step 9); empty or absent when none. */
  readonly driftedTerms?: readonly string[];
}

/** What the record step keeps (rule 7 step 10): no amount of MRE's and no name (question 9). */
export interface MreLeaseAmendRecord {
  readonly mreRealmId: string;
  readonly key: string;
  readonly fingerprint: string;
  readonly result: MreLeaseAmendResult;
  /** Undefined for a no-op: nothing changed. */
  readonly change?: {
    readonly kind: LeaseChangeKind;
    readonly effectiveMonth: string;
    readonly dates: Readonly<Record<string, string>>;
    readonly dueChanged: number;
  };
  readonly drift?: { readonly terms: readonly string[] };
  readonly actor: AuditActor;
}

export type MreLeaseAmendKey = { readonly kind: 'REPLAY'; readonly result: MreLeaseAmendResult } | { readonly kind: 'CONFLICT' };

/** Persistence port of the command (scope `mre-tenant-lease.amend`), implemented in infrastructure/postgres. */
export interface MreLeaseAmendStore {
  peek(mreRealmId: string, key: string, fingerprint: string): Promise<MreLeaseAmendKey | undefined>;
  record(record: MreLeaseAmendRecord): Promise<{ readonly kind: 'RECORDED' } | MreLeaseAmendKey>;
}
