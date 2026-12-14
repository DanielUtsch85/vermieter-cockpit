import type { BusinessDate } from '../../shared/index.js';
import type { CountedSplit } from './debt.js';
import type { ScheduleEntry, SchedulePeriod } from './terms.js';

/**
 * §58Y Part C (VC-X-99 P9; Entscheidung des Projektinhabers, 2026-12-13: „informative Plausibilitätsprüfung der Ratenzahl
 * je Jahr plus die genannten Prüffälle, als Spec-Punkt bei den Darlehen“; questions decided 2026-12-14): the number of
 * interest instalments booked in a year against the plan. Informative: it changes no figure and refuses nothing.
 */

export const INSTALMENT_STATUSES = ['AS_PLANNED', 'FEWER_THAN_PLANNED', 'MORE_THAN_PLANNED', 'FEWER_AND_MORE', 'NO_SCHEDULE'] as const;
export type InstalmentStatus = (typeof INSTALMENT_STATUSES)[number];

export interface AmbiguousInstalment {
  readonly transactionId: string;
  readonly bookingDate: BusinessDate;
  readonly paymentDates: readonly [BusinessDate, BusinessDate];
}

export interface Instalments {
  readonly status: InstalmentStatus;
  readonly paymentIntervalMonths: number | null;
  readonly expected: number;
  readonly booked: number;
  readonly missing: readonly BusinessDate[];
  readonly extra: readonly { readonly paymentDate: BusinessDate; readonly transactionIds: readonly string[] }[];
  readonly ambiguous: readonly AmbiguousInstalment[];
  readonly asOf: BusinessDate;
}

const dayNumber = (date: BusinessDate) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const yearOf = (date: BusinessDate) => Number(date.slice(0, 4));

type Match = { readonly kind: 'ENTRY'; readonly index: number } | { readonly kind: 'TIE'; readonly earlier: number; readonly later: number };

/**
 * Rule 2: the entry nearest to the booking date; an exact tie between two entries is matched to neither (question 9 as
 * decided: „darf nicht stillschweigend einer zugeschlagen werden“). Entries are in date order.
 */
function matchOf(entries: readonly ScheduleEntry[], day: BusinessDate): Match | undefined {
  const d = dayNumber(day);
  let best: number | undefined;
  let tie: number | undefined;
  entries.forEach((e, i) => {
    const distance = Math.abs(dayNumber(e.paymentDate) - d);
    const bestDistance = best === undefined ? Infinity : Math.abs(dayNumber((entries[best] as ScheduleEntry).paymentDate) - d);
    if (distance < bestDistance) {
      best = i;
      tie = undefined;
    } else if (distance === bestDistance && best !== undefined && e.paymentDate !== (entries[best] as ScheduleEntry).paymentDate) {
      tie = i;
    }
  });
  if (best === undefined) return undefined;
  return tie === undefined ? { kind: 'ENTRY', index: best } : { kind: 'TIE', earlier: best, later: tie };
}

/**
 * Rules 2 to 4: each Transaction with a counted `LOAN_INTEREST` split matched once; it counts in the year of its entry's
 * `paymentDate`. The year's entries are those in `year` due on or before `asOf`, or already matched.
 */
export function instalmentsInYear(
  entries: readonly ScheduleEntry[],
  periods: readonly SchedulePeriod[],
  splits: readonly CountedSplit[],
  year: number,
  asOf: BusinessDate,
): Instalments {
  const interest = new Map<string, BusinessDate>();
  for (const s of splits) {
    if (s.category !== 'LOAN_INTEREST') continue;
    const known = interest.get(s.transactionId);
    // A Transaction with several interest splits counts once, at its booking date.
    if (known === undefined || s.bookingDate < known) interest.set(s.transactionId, s.bookingDate);
  }
  const matched = new Map<number, string[]>();
  const ambiguous: AmbiguousInstalment[] = [];
  for (const [transactionId, bookingDate] of [...interest.entries()].sort(([x, a], [y, b]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0))) {
    const m = matchOf(entries, bookingDate);
    if (m === undefined) continue;
    if (m.kind === 'TIE') {
      const dates: [BusinessDate, BusinessDate] = [(entries[m.earlier] as ScheduleEntry).paymentDate, (entries[m.later] as ScheduleEntry).paymentDate];
      if (dates.some((date) => yearOf(date) === year)) ambiguous.push({ transactionId, bookingDate, paymentDates: dates });
      continue;
    }
    matched.set(m.index, [...(matched.get(m.index) ?? []), transactionId]);
  }
  const yearEntries = entries
    .map((e, index) => ({ e, index }))
    .filter(({ e, index }) => yearOf(e.paymentDate) === year && (e.paymentDate <= asOf || matched.has(index)));
  // NO_SCHEDULE: no plan, or the plan ended before the year (a year before the first entry expects 0, as planned).
  const lastEntry = entries.at(-1);
  if (lastEntry === undefined || yearOf(lastEntry.paymentDate) < year) {
    return { status: 'NO_SCHEDULE', paymentIntervalMonths: null, expected: 0, booked: 0, missing: [], extra: [], ambiguous: [], asOf };
  }
  const missing = yearEntries.filter(({ index }) => !matched.has(index)).map(({ e }) => e.paymentDate);
  const extra = yearEntries
    .filter(({ index }) => (matched.get(index)?.length ?? 0) > 1)
    .map(({ e, index }) => ({ paymentDate: e.paymentDate, transactionIds: (matched.get(index) ?? []).slice(1) }));
  // The interval of the year's last entry; in a year without one, of the plan's next entry.
  const last = yearEntries.at(-1)?.e ?? entries.find((e) => yearOf(e.paymentDate) > year);
  const intervalOf = (termsId: string) => periods.find((p) => p.id === termsId)?.paymentIntervalMonths ?? null;
  const fewer = missing.length > 0;
  const more = extra.length > 0;
  return {
    status: ambiguous.length > 0 || (fewer && more) ? 'FEWER_AND_MORE' : fewer ? 'FEWER_THAN_PLANNED' : more ? 'MORE_THAN_PLANNED' : 'AS_PLANNED',
    paymentIntervalMonths: last === undefined ? null : intervalOf(last.termsId),
    expected: yearEntries.length,
    booked: yearEntries.length - missing.length,
    missing,
    extra,
    ambiguous,
    asOf,
  };
}
