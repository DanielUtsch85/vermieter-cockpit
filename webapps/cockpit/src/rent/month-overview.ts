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

type MonthItem = MonthTermsDto['items'][number];
type MreState = NonNullable<MonthItem['mre']>['state'];

/**
 * §37.9 rule 5 (Entscheidung des Projektinhabers, 2026-12-11, point 5): the filters by DE coverage and by MRE state are
 * the URL's query (`?deckung=…&mre=…`), so a view is reproducible; the name search is never part of the URL. A value the
 * client does not know is read as no filter.
 */
export const COVERAGE_FILTERS = [
  ['offen', 'offen'],
  ['teilweise', 'teilweise'],
  ['gedeckt', 'gedeckt'],
  ['ueberzahlt', 'überzahlt'],
] as const;
export const MRE_FILTERS = [
  ['bezahlt', 'bezahlt'],
  ['teilweise-bezahlt', 'teilweise bezahlt'],
  ['nicht-bezahlt', 'nicht bezahlt'],
  ['nicht-faellig', 'noch nicht fällig'],
] as const;
export type CoverageFilter = (typeof COVERAGE_FILTERS)[number][0];
export type MreFilter = (typeof MRE_FILTERS)[number][0];

export interface MonthFilters {
  readonly deckung: CoverageFilter | undefined;
  readonly mre: MreFilter | undefined;
}

export function readMonthFilters(search: string): MonthFilters {
  const params = new URLSearchParams(search);
  const deckung = COVERAGE_FILTERS.find(([code]) => code === params.get('deckung'))?.[0];
  const mre = MRE_FILTERS.find(([code]) => code === params.get('mre'))?.[0];
  return { deckung, mre };
}

/** The query of the filters, `''` without any; never a search text. */
export function monthFilterSearch(filters: MonthFilters): string {
  const params = new URLSearchParams();
  if (filters.deckung !== undefined) params.set('deckung', filters.deckung);
  if (filters.mre !== undefined) params.set('mre', filters.mre);
  const query = params.toString();
  return query === '' ? '' : `?${query}`;
}

const COVERAGE_OF: Record<Exclude<CoverageFilter, 'offen'>, string> = { teilweise: 'PARTIALLY_MATCHED', gedeckt: 'MATCHED', ueberzahlt: 'OVERPAID' };
const STATE_OF: Record<MreFilter, MreState> = {
  bezahlt: 'PAID',
  'teilweise-bezahlt': 'PARTIALLY_PAID',
  'nicht-bezahlt': 'NOT_PAID',
  'nicht-faellig': 'NOT_DUE',
};

/**
 * The items the filters and the search keep, in the server's order. „offen“ is every item whose coverage is not
 * `MATCHED`, `null` included, as the counter counts it (§37.8 decision 6). An MRE filter keeps only items with MRE's
 * state. The search compares the shown name only (case and surrounding spaces ignored); an item without a name never
 * matches a search text.
 */
export function filterMonthItems(
  items: readonly MonthItem[],
  filters: MonthFilters,
  searchText: string,
  nameOf: (mreTenantId: string) => string | undefined,
): readonly MonthItem[] {
  const needle = searchText.trim().toLocaleLowerCase('de-DE');
  return items.filter((i) => {
    if (filters.deckung === 'offen' && i.coverage === 'MATCHED') return false;
    if (filters.deckung !== undefined && filters.deckung !== 'offen' && i.coverage !== COVERAGE_OF[filters.deckung]) return false;
    if (filters.mre !== undefined && i.mre?.state !== STATE_OF[filters.mre]) return false;
    if (needle !== '') return (nameOf(i.mreTenantId) ?? '').toLocaleLowerCase('de-DE').includes(needle);
    return true;
  });
}

/** MRE's state of a term in the cockpit's words (§37.9 rule 3, edge case 1). */
export function mreStateText(state: MreState): string {
  switch (state) {
    case 'PAID':
      return 'bezahlt';
    case 'PARTIALLY_PAID':
      return 'teilweise bezahlt';
    case 'NOT_PAID':
      return 'nicht bezahlt';
    case 'NOT_DUE':
      return 'noch nicht fällig';
  }
}

/** A Tenant's label in the month overview: the name from MRE, and whether another Tenant of the list has the same one. */
export interface TenantLabel {
  readonly name: string;
  readonly property: string | null;
  readonly moreProperties: number;
  /** Another Tenant with the same name: the id is shown next to the name (§37.9 edge case 6). */
  readonly sameName: boolean;
}

/** Labels per Tenant id; a Tenant without an entry or without a name has none (the id is shown, edge case 5). */
export function tenantLabels(
  tenants: readonly { readonly id: string; readonly name: string; readonly firstProperty: string | null; readonly moreProperties: number }[],
): ReadonlyMap<string, TenantLabel> {
  const named = tenants.filter((t) => t.name !== '');
  const counts = new Map<string, number>();
  for (const t of named) counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
  return new Map(
    named.map((t) => [t.id, { name: t.name, property: t.firstProperty, moreProperties: t.moreProperties, sameName: (counts.get(t.name) ?? 0) > 1 }]),
  );
}

/**
 * MRE's own month page, „In MRE öffnen“ (§37.9 rule 6; Entscheidung des Projektinhabers, 2026-12-11, point 7). The path
 * form is the pinned interface's (MRE `479d0ad`, `webapps/landlord/src/pages/[organization]/rents/[yearMonth]/index.js`;
 * `RentOverview.js` pushes `/${organization.selected.name}/rents/${period}` with the period as `YYYY.MM`), under the
 * landlord's base path `/landlord`. MRE selects the organization by its name and falls back to its first one, so
 * without the Realm's name the link is MRE's start page.
 */
export function mreMonthPagePath(realmName: string | undefined, month: string): string {
  if (realmName === undefined || realmName === '') return '/landlord';
  return `/landlord/${encodeURIComponent(realmName)}/rents/${month.slice(0, 4)}.${month.slice(5, 7)}`;
}
