import type { MreRealmProperty } from '../api/properties';

/**
 * „Objekte“ (api-design.md §37.10 rules 5 and 6, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12, decision 8):
 * the labels of MRE's values, the list's search and order. Pure functions; the names they see stay in the page's memory.
 */

/** MRE's property types (MRE `479d0ad`, `webapps/landlord/src/components/properties/types.js`) in German. */
const TYPE_TEXTS: Readonly<Record<string, string>> = {
  store: 'Laden',
  building: 'Gebäude',
  apartment: 'Wohnung',
  room: 'Zimmer',
  office: 'Büro',
  garage: 'Garage',
  parking: 'Stellplatz',
  letterbox: 'Briefkasten',
};

/** „Art“: a known type in German; an unknown one as MRE writes it (decision 8, e.g. `house` of VC-X-91); none „–“. */
export function propertyTypeText(type: string): string {
  if (type === '') return '–';
  return Object.hasOwn(TYPE_TEXTS, type) ? (TYPE_TEXTS[type] ?? type) : type;
}

const surfaceFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

/** „Fläche“ in m²; „–“ when MRE has none. */
export function surfaceText(surface: number | null): string {
  return surface === null ? '–' : `${surfaceFormat.format(surface)}\u00a0m²`;
}

/** „vermietet an <Name>“ or „frei“ from MRE's `status` and `occupantLabel` (rule 5); an unknown status „–“. */
export function occupancyText(p: Pick<MreRealmProperty, 'status' | 'occupantLabel'>): string {
  if (p.status === 'vacant') return 'frei';
  if (p.status === 'occupied') return p.occupantLabel === '' ? 'vermietet' : `vermietet an ${p.occupantLabel}`;
  return '–';
}

const collator = new Intl.Collator('de-DE', { sensitivity: 'base' });

/** The list as shown: the search over the name and the address (rule 5), sorted by name, then id. */
export function visibleProperties(properties: readonly MreRealmProperty[], searchText: string): readonly MreRealmProperty[] {
  const needle = searchText.trim().toLocaleLowerCase('de-DE');
  return properties
    .filter((p) => needle === '' || [p.name, ...p.address].some((value) => value.toLocaleLowerCase('de-DE').includes(needle)))
    .slice()
    .sort((a, b) => collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * MRE's own property page, „In MRE öffnen“ (rule 6), in the form of the pinned interface (MRE `479d0ad`,
 * `webapps/landlord/src/pages/[organization]/properties/[id].js`) under `/landlord`, as `mreTenantPagePath`. Without the
 * Realm's name MRE's start page.
 */
export function mrePropertyPagePath(realmName: string | undefined, mrePropertyId: string): string {
  if (realmName === undefined || realmName === '') return '/landlord';
  return `/landlord/${encodeURIComponent(realmName)}/properties/${encodeURIComponent(mrePropertyId)}`;
}
