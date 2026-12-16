import type { AmendMreTenantLeaseInputDto, MreTenantLeaseDto } from '../api/mre-tenant-lease';
import type { TenantHistoryDto } from '../api/rent-reconciliations';
import { decimalToInput, parseAmountInput } from '../transactions/split-amount';
import { stepMonth } from './month-overview';

/**
 * The three changes of the lease editor (api-design.md §37.13 rules 5 and 8, VC-X-103): the request each dialog builds
 * from its input, and the preview before confirming, from the lease and the rent history already loaded. Pure: no
 * request, no React. Counts and months, never a DE sum (§37.10 decision 8); never a name.
 */

export type LeaseChangeKind = AmendMreTenantLeaseInputDto['change'];
export type LeaseLine = MreTenantLeaseDto['lines'][number];
type HistoryItem = TenantHistoryDto['items'][number];

export const LEASE_CHANGE_LABELS: Readonly<Record<LeaseChangeKind, string>> = {
  TERMINATE: 'Kündigung eintragen',
  EXTEND: 'Vertrag verlängern',
  AMOUNTS_FROM: 'Miete oder Nebenkosten ändern ab …',
};

/** Where `editable` of rule 4 says whether a change is possible now. */
export const EDITABLE_OF = { TERMINATE: 'terminate', EXTEND: 'extend', AMOUNTS_FROM: 'amountsFrom' } as const;

/** Why a change is greyed out (`editable.*.reason`), in German. */
export function notEditableText(reason: string | undefined): string {
  return reason === 'LEASE_INCOMPLETE'
    ? 'Vertrag ist in MRE unvollständig (kein Vertragsende oder eine Zeile ohne Miete). Bitte zuerst in MRE ergänzen.'
    : `Diese Änderung ist gerade nicht möglich${reason === undefined ? '' : ` (${reason})`}.`;
}

/** `2026-03-15` → `2026-03`. */
const monthOf = (date: string) => date.slice(0, 7);
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The backend's limit for an amount (rule 5): at most 9 digits before the decimal point. */
const MAX_INTEGER_DIGITS = 9;

/** The line of `mrePropertyId` that covers the first day of `month`, if exactly one does. */
export function lineFor(lease: MreTenantLeaseDto, mrePropertyId: string, month: string): LeaseLine | undefined {
  const first = `${month}-01`;
  const covering = lease.lines.filter(
    (l) => l.mrePropertyId === mrePropertyId && (l.entryDate === null || l.entryDate <= first) && (l.exitDate === null || l.exitDate >= first),
  );
  return covering.length === 1 ? covering[0] : undefined;
}

/** The expenses of a line that cover the first day of `month`: the set `expenses` replaces (question 6). */
export function expensesFor(line: LeaseLine, month: string): LeaseLine['expenses'] {
  const first = `${month}-01`;
  return line.expenses.filter((e) => (e.beginDate === null || e.beginDate <= first) && (e.endDate === null || e.endDate >= first));
}

export interface ExpenseInput {
  readonly title: string;
  readonly amount: string;
}

export interface LeaseFormValues {
  readonly terminationDate: string;
  readonly endDate: string;
  readonly mrePropertyId: string;
  readonly effectiveMonth: string;
  readonly rent: string;
  readonly expenses: readonly ExpenseInput[];
}

export type LeaseFormProblem =
  | 'DATE_MISSING'
  | 'END_NOT_LATER'
  | 'PROPERTY_MISSING'
  | 'MONTH_MISSING'
  | 'NO_LINE'
  | 'RENT_INVALID'
  | 'EXPENSE_TITLE'
  | 'EXPENSE_AMOUNT'
  | 'TOO_MANY_EXPENSES'
  | 'NOTHING_CHANGED';

export const LEASE_FORM_PROBLEM_TEXTS: Readonly<Record<LeaseFormProblem, string>> = {
  DATE_MISSING: 'Bitte ein Datum wählen.',
  END_NOT_LATER: 'Das neue Vertragsende muss nach dem bisherigen liegen.',
  PROPERTY_MISSING: 'Bitte das Objekt wählen.',
  MONTH_MISSING: 'Bitte den Monat wählen, ab dem die Beträge gelten.',
  NO_LINE: 'Für diesen Monat hat das Objekt keine eindeutige Zeile im Vertrag.',
  RENT_INVALID: 'Die Miete ist kein Betrag (z. B. 850,00), höchstens neun Stellen vor dem Komma.',
  EXPENSE_TITLE: 'Jede Nebenkostenposition braucht eine Bezeichnung (höchstens 100 Zeichen).',
  EXPENSE_AMOUNT: 'Jede Nebenkostenposition braucht einen Betrag (z. B. 120,00), höchstens neun Stellen vor dem Komma.',
  TOO_MANY_EXPENSES: 'Höchstens 20 Nebenkostenpositionen.',
  NOTHING_CHANGED: 'Keine Änderung: Miete und Nebenkosten sind wie in MRE.',
};

/** The form's start: the values „laut MRE“ (rule 8), the first line's property and next month. */
export function initialValues(lease: MreTenantLeaseDto, nextMonth: string): LeaseFormValues {
  const mrePropertyId = lease.lines.length === 1 ? (lease.lines[0]?.mrePropertyId ?? '') : '';
  return { terminationDate: '', endDate: lease.endDate ?? '', mrePropertyId, effectiveMonth: nextMonth, ...amountsLaut(lease, mrePropertyId, nextMonth) };
}

/** Rent and expenses „laut MRE“ for the line and month chosen, as the form shows them (`850,00`). */
export function amountsLaut(lease: MreTenantLeaseDto, mrePropertyId: string, month: string): Pick<LeaseFormValues, 'rent' | 'expenses'> {
  const line = MONTH.test(month) ? lineFor(lease, mrePropertyId, month) : undefined;
  if (line === undefined) return { rent: '', expenses: [] };
  return {
    rent: line.rent === null ? '' : (decimalToInput(line.rent) ?? line.rent),
    expenses: expensesFor(line, month).map((e) => ({ title: e.title, amount: decimalToInput(e.amount) ?? e.amount })),
  };
}

function amountOf(text: string): string | undefined {
  const parsed = parseAmountInput(text);
  if (!parsed.ok) return undefined;
  return (parsed.amount.split('.')[0] ?? '').length > MAX_INTEGER_DIGITS ? undefined : parsed.amount;
}

export type LeaseChangeResult =
  { readonly ok: true; readonly change: AmendMreTenantLeaseInputDto } | { readonly ok: false; readonly problems: readonly LeaseFormProblem[] };

/**
 * The body of `POST …/lease/amend` (rule 5) for one change, or why the input is not one. For `AMOUNTS_FROM` only what
 * differs from MRE is sent: a new `rent` splits the line, `expenses` alone does not (PR (2), deviation 3).
 */
export function changeOf(kind: LeaseChangeKind, lease: MreTenantLeaseDto, values: LeaseFormValues): LeaseChangeResult {
  if (kind === 'TERMINATE') {
    return DATE.test(values.terminationDate)
      ? { ok: true, change: { change: 'TERMINATE', terminationDate: values.terminationDate } }
      : { ok: false, problems: ['DATE_MISSING'] };
  }
  if (kind === 'EXTEND') {
    if (!DATE.test(values.endDate)) return { ok: false, problems: ['DATE_MISSING'] };
    if (lease.endDate !== null && values.endDate <= lease.endDate) return { ok: false, problems: ['END_NOT_LATER'] };
    return { ok: true, change: { change: 'EXTEND', endDate: values.endDate } };
  }
  const problems: LeaseFormProblem[] = [];
  if (values.mrePropertyId === '') problems.push('PROPERTY_MISSING');
  if (!MONTH.test(values.effectiveMonth)) problems.push('MONTH_MISSING');
  const line = problems.length === 0 ? lineFor(lease, values.mrePropertyId, values.effectiveMonth) : undefined;
  if (problems.length === 0 && line === undefined) problems.push('NO_LINE');
  const rent = amountOf(values.rent);
  if (rent === undefined) problems.push('RENT_INVALID');
  const expenses = values.expenses.map((e) => ({ title: e.title.trim(), amount: amountOf(e.amount) }));
  if (expenses.some((e) => e.title === '' || e.title.length > 100)) problems.push('EXPENSE_TITLE');
  if (expenses.some((e) => e.amount === undefined)) problems.push('EXPENSE_AMOUNT');
  if (expenses.length > 20) problems.push('TOO_MANY_EXPENSES');
  if (problems.length > 0 || line === undefined || rent === undefined) return { ok: false, problems };
  const before = expensesFor(line, values.effectiveMonth).map((e) => ({ title: e.title, amount: e.amount }));
  const after = expenses.map((e) => ({ title: e.title, amount: e.amount ?? '' }));
  const rentChanged = rent !== line.rent;
  const expensesChanged = JSON.stringify(before) !== JSON.stringify(after);
  if (!rentChanged && !expensesChanged) return { ok: false, problems: ['NOTHING_CHANGED'] };
  return {
    ok: true,
    change: {
      change: 'AMOUNTS_FROM',
      mrePropertyId: values.mrePropertyId,
      effectiveMonth: values.effectiveMonth,
      ...(rentChanged ? { rent } : {}),
      ...(expensesChanged ? { expenses: after } : {}),
    },
  };
}

/** A term from the change's month on whose coverage changes afterwards (question 7): by month, match or payment. */
export interface TouchedTerm {
  readonly mreRentTerm: string;
  readonly month: string;
  /** A confirmed match of DE's bank reconciliation (`matchedTotal` > 0: the sum of `CONFIRMED` matches only). */
  readonly match: boolean;
  /** A payment in MRE (`mre.payment` > 0): written back by DE or entered in MRE; the history cannot tell them apart. */
  readonly payment: boolean;
}

export interface LeasePreview {
  /** The first month the change acts on. */
  readonly from: string;
  /** Terms MRE computes anew (`n`): MRE's terms from `from`, or the new months of an extension. */
  readonly recomputed: number;
  readonly withPayment: number;
  readonly withMatch: number;
  /** A termination: the months whose terms end. */
  readonly ending: readonly string[];
  /** An extension: the months added. */
  readonly added: readonly string[];
  readonly touched: readonly TouchedTerm[];
  /** MRE's side of the history was not read (`mreStatus` not `AVAILABLE`): the counts are DE's only. */
  readonly mreUnknown: boolean;
}

const positive = (amount: string | undefined) => amount !== undefined && !amount.startsWith('-') && /[1-9]/.test(amount);

function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = from; m <= to && months.length < 1200; m = stepMonth(m, 1)) months.push(m);
  return months;
}

/** The preview of rule 8, from the lease and the rent history already loaded (no request). */
export function previewOf(change: AmendMreTenantLeaseInputDto, lease: MreTenantLeaseDto, history: TenantHistoryDto): LeasePreview {
  const oldEnd = lease.terminationDate ?? lease.endDate;
  const from =
    change.change === 'AMOUNTS_FROM'
      ? (change.effectiveMonth ?? '')
      : change.change === 'TERMINATE'
        ? stepMonth(monthOf(change.terminationDate ?? ''), 1)
        : oldEnd === null
          ? ''
          : stepMonth(monthOf(oldEnd), 1);
  const inRange = history.items.filter((i) => from !== '' && i.month >= from);
  const inMre = inRange.filter((i) => i.inMre === true);
  const touched = inRange
    .map((i: HistoryItem) => ({ mreRentTerm: i.mreRentTerm, month: i.month, match: positive(i.matchedTotal.amount), payment: positive(i.mre?.payment.amount) }))
    .filter((t) => t.match || t.payment)
    .sort((a, b) => (a.mreRentTerm < b.mreRentTerm ? -1 : 1));
  const added = change.change === 'EXTEND' && from !== '' && change.endDate !== undefined ? monthsBetween(from, monthOf(change.endDate)) : [];
  const counted = touched.filter((t) => inMre.some((i) => i.mreRentTerm === t.mreRentTerm));
  return {
    from,
    recomputed: change.change === 'EXTEND' ? added.length : inMre.length,
    withPayment: counted.filter((t) => t.payment).length,
    withMatch: counted.filter((t) => t.match).length,
    ending: change.change === 'TERMINATE' ? [...new Set(inMre.map((i) => i.month))].sort() : [],
    added,
    touched,
    mreUnknown: history.mreStatus !== 'AVAILABLE',
  };
}
