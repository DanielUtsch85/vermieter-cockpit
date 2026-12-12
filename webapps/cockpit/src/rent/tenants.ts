import type { MreTenant } from '../api/tenants';

/**
 * „Mieter“ (api-design.md §37.10 rules 2 to 4, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12): the list's
 * filter, search and order, the labels of MRE's values and the grouping of the rent history. Pure functions; the names
 * they see stay in the page's memory.
 */

/** The filter „laufend“ (the default), „beendet“ or „alle“, kept in the URL as `?stand=` (rule 2). */
export type TenantStand = 'laufend' | 'beendet' | 'alle';
export const TENANT_STANDS: readonly { readonly value: TenantStand; readonly label: string }[] = [
  { value: 'laufend', label: 'Laufend' },
  { value: 'beendet', label: 'Beendet' },
  { value: 'alle', label: 'Alle' },
];

/** The filter of the URL's search part; anything but `beendet` and `alle` is the default „laufend“. */
export function readTenantStand(search: string): TenantStand {
  const value = new URLSearchParams(search).get('stand');
  return value === 'beendet' || value === 'alle' ? value : 'laufend';
}

/** The search part of a filter: none for the default. Only the filter goes into the URL, never the search text (rule 2). */
export function tenantStandSearch(stand: TenantStand): string {
  return stand === 'laufend' ? '' : `?stand=${stand}`;
}

const collator = new Intl.Collator('de-DE', { sensitivity: 'base' });

/**
 * The list as shown: the filter by MRE's `status` (a Tenant without a known status only under „alle“), the search over
 * the shown **name** only (decision 5: never a contact, an address or a reference), sorted by name, then id.
 */
export function visibleTenants(tenants: readonly MreTenant[], stand: TenantStand, searchText: string): readonly MreTenant[] {
  const needle = searchText.trim().toLocaleLowerCase('de-DE');
  return tenants
    .filter((t) => stand === 'alle' || (stand === 'laufend' ? t.status === 'inprogress' : t.status === 'stopped'))
    .filter((t) => needle === '' || t.name.toLocaleLowerCase('de-DE').includes(needle))
    .slice()
    .sort((a, b) => collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The names that more than one Tenant of the list has: their id is shown next to them (§37.10 edge case 3). */
export function sharedNames(tenants: readonly MreTenant[]): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const t of tenants) if (t.name !== '') counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
  return new Set([...counts].filter(([, n]) => n > 1).map(([name]) => name));
}

/** „Mietende“: the termination date when set, else the lease's end (rule 2). */
export const leaseEnd = (t: Pick<MreTenant, 'terminationDate' | 'endDate'>) => t.terminationDate ?? t.endDate;

/** MRE's `status` in German; an unknown one is „–“. */
export function standText(status: MreTenant['status']): string {
  return status === 'inprogress' ? 'läuft' : status === 'stopped' ? 'beendet' : '–';
}

/** The lease's frequency as „je …“ (§37.10 edge case 6); an unknown one as MRE writes it, MRE's default monthly. */
export function frequencyText(frequency: string): string {
  switch (frequency) {
    case '':
    case 'months':
      return 'je Monat';
    case 'weeks':
      return 'je Woche';
    case 'days':
      return 'je Tag';
    case 'hours':
      return 'je Stunde';
    case 'years':
      return 'je Jahr';
    default:
      return `je ${frequency}`;
  }
}

/**
 * MRE's own tenant page, „In MRE öffnen“ (rule 3), in the form of the pinned interface (MRE `479d0ad`,
 * `webapps/landlord/src/pages/[organization]/tenants/[id].js`) under `/landlord`, as the month page's link
 * (month-overview.ts `mreMonthPagePath`). Without the Realm's name MRE's start page.
 */
export function mreTenantPagePath(realmName: string | undefined, mreTenantId: string): string {
  if (realmName === undefined || realmName === '') return '/landlord';
  return `/landlord/${encodeURIComponent(realmName)}/tenants/${encodeURIComponent(mreTenantId)}`;
}

/**
 * The rent history grouped for the detail (rule 4, decision 7, edge case 9): the terms up to the current month by year,
 * newest first, the current and the previous year open and older ones folded; the terms after the current month apart,
 * folded unless asked for. The route's order is kept inside a group.
 */
export interface HistoryYear<T> {
  readonly year: string;
  readonly items: readonly T[];
  /** Shown open by default: the current and the previous year. */
  readonly open: boolean;
}

export function groupHistory<T extends { readonly month: string }>(
  items: readonly T[],
  currentMonth: string,
): { readonly years: readonly HistoryYear<T>[]; readonly future: readonly T[] } {
  const future = items.filter((i) => i.month > currentMonth);
  const due = items.filter((i) => i.month <= currentMonth);
  const year = Number(currentMonth.slice(0, 4));
  const years: HistoryYear<T>[] = [];
  for (const item of due) {
    const y = item.month.slice(0, 4);
    const last = years.at(-1);
    if (last?.year === y) (last.items as T[]).push(item);
    else years.push({ year: y, items: [item], open: Number(y) >= year - 1 });
  }
  return { years, future };
}
