import type { MonthTermsDto } from '../api/rent-reconciliations';
import { berlinToday } from '../financing/figure-params';

/**
 * The month of the Mietabgleich's „Monatsübersicht“ (Issue #440; api-design.md §37.8; Entscheidung des
 * Projektinhabers, 2026-12-10): `YYYY-MM` in the URL, the current month in Europe/Berlin as the start, the months
 * before and after as links, and the counter „n von m Terminen offen“ counted from the answer's items.
 */

/** The current month in Europe/Berlin (decision 4: the overview starts with it). */
export const currentMonth = (now: Date): string => berlinToday(now).slice(0, 7);

/** `2026-12` → `2027-01` (`step` 1) or `2026-11` (`step` -1). */
export function stepMonth(month: string, step: -1 | 1): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + step;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const monthNames = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** `2026-12` → „Dezember 2026“. */
export const monthName = (month: string): string => monthNames.format(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 15)));

/**
 * Decision 6: „n von m Terminen offen“, a count and no sum; m = every item, n = the items whose coverage is not
 * `MATCHED` (`null` included, as the backend sorts them). Only under `AVAILABLE`: under `UNAVAILABLE` the items are DE's
 * matched terms only, so a total would be unknown (undefined).
 */
export function openCounter(answer: MonthTermsDto): string | undefined {
  if (answer.mreStatus !== 'AVAILABLE' || answer.items.length === 0) return undefined;
  const open = answer.items.filter((i) => i.coverage !== 'MATCHED').length;
  const all = answer.items.length;
  return `${open} von ${all} ${all === 1 ? 'Termin' : 'Terminen'} offen`;
}
