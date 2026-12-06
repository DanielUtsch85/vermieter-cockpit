/**
 * The day and the year of the financing figures in the URL (Issue #409, step F2; ui-guide.md §3.2: what a page shows is
 * reproducible from its URL). „Überblick“ reads the remaining debt on `?stichtag=YYYY-MM-DD`, „Zahlungen“ the payments
 * of `?jahr=YYYY`. Values are passed to the backend as they are (it refuses what it cannot read, §41.6); only an empty
 * value counts as not given.
 *
 * A business date is a calendar day without a zone (§5.2): it is never built from `Date#toISOString` (UTC). Today is
 * the calendar day in Europe/Berlin, the zone of every business date of DE (§41.6: `asOf` defaults to today there).
 */

export const AS_OF_PARAM = 'stichtag';
export const YEAR_PARAM = 'jahr';

const first = (search: string, name: string): string | undefined => {
  const value = new URLSearchParams(search).get(name)?.trim();
  return value === undefined || value === '' ? undefined : value;
};

/** The chosen day of the remaining debt; undefined: the server's today. */
export const readAsOf = (search: string): string | undefined => first(search, AS_OF_PARAM);

/** The search part of a chosen day; an empty choice goes back to today (no parameter). */
export const asOfSearch = (asOf: string): string => (asOf.trim() === '' ? '' : `?${new URLSearchParams({ [AS_OF_PARAM]: asOf.trim() }).toString()}`);

const berlinParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Today in Europe/Berlin as a business date (`2026-12-31` until midnight in Berlin, whatever the browser's zone). */
export function berlinToday(now: Date): string {
  const part = (type: string) => berlinParts.formatToParts(now).find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The year of the payments: the URL's, else the current year in Berlin. */
export const readYear = (search: string, now: Date): string => first(search, YEAR_PARAM) ?? berlinToday(now).slice(0, 4);

export const yearSearch = (year: string): string => `?${new URLSearchParams({ [YEAR_PARAM]: year.trim() }).toString()}`;

/** A year the „Zahlungen“ tab offers to step to (`2027` → `2026`, `2028`); undefined beyond the API's 2000–2100. */
export function stepYear(year: string, step: -1 | 1): string | undefined {
  if (!/^\d{4}$/.test(year)) return undefined;
  const next = Number(year) + step;
  return next < 2000 || next > 2100 ? undefined : String(next);
}

/**
 * The year of the tab „Plan“ (Entscheidung des Projektinhabers, 2026-12-06, zu #414 Frage 2: `?jahr=`, Standard das
 * laufende Jahr, Links „Vorjahr“ und „Folgejahr“). Pure presentation: the route still answers the whole plan. A value
 * that is not a four-digit year falls back to the current year in Berlin and is named (`invalid`), never guessed.
 */
export function readPlanYear(search: string, now: Date): { readonly year: string; readonly invalid: string | undefined } {
  const given = first(search, YEAR_PARAM);
  const current = berlinToday(now).slice(0, 4);
  if (given === undefined) return { year: current, invalid: undefined };
  return /^\d{4}$/.test(given) ? { year: given, invalid: undefined } : { year: current, invalid: given };
}

/** The plan's entries due in `year`, by the text of their business date (`2027-…`), never through `Date`. */
export const entriesInYear = <T extends { readonly paymentDate: string }>(entries: readonly T[], year: string): readonly T[] =>
  entries.filter((entry) => entry.paymentDate.startsWith(`${year}-`));

/** The year before or after a four-digit year (`2027` → `2026`, `2028`); undefined beyond 1000–9999. */
export function neighbourYear(year: string, step: -1 | 1): string | undefined {
  if (!/^\d{4}$/.test(year)) return undefined;
  const next = Number(year) + step;
  return next < 1000 || next > 9999 ? undefined : String(next);
}
