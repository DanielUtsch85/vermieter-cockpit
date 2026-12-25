import type { MreRealmProperty } from '../../api/properties';
import type { PageDto, PartyDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { isNoWegProperty } from '../../rent/properties';
import type { Loadable } from '../RealmChoice';

/**
 * What names the ids of the area „WEG“ (VC-X-127 rules 2–4): the Realm's Parties (the Verwalter; DE's `GET /parties`, the
 * name only in the browser), its PropertyReferences (the Wohnung) and MRE's properties with the session's token (their
 * type: „Kein WEG-Objekt“ beside a house, VC-X-91). Each is read once per page.
 */
export interface WegNames {
  readonly parties: Loadable<PageDto<PartyDto>>;
  readonly references: Loadable<PageDto<PropertyReferenceDto>>;
  readonly properties: Loadable<readonly MreRealmProperty[]>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The Verwalter's name; „–“ without one (rule 2), „Person {id}“ while the Parties are not read or it is unknown. */
export function partyText(names: WegNames, partyId: string | null): string {
  if (partyId === null) return '–';
  const party = names.parties.status === 'success' ? names.parties.data.items.find((p) => same(p.partyId, partyId)) : undefined;
  return party?.displayName ?? `Person ${partyId.slice(0, 8)}`;
}

/** The Parties a Verwalter can be chosen from (rule 2: only `ACTIVE` ones), and the given one so a stored choice stays. */
export function choosableParties(names: WegNames, keep?: string | null): readonly PartyDto[] {
  if (names.parties.status !== 'success') return [];
  return names.parties.data.items.filter((p) => p.status === 'ACTIVE' || (keep !== undefined && keep !== null && same(p.partyId, keep)));
}

export function referenceOf(names: WegNames, propertyReferenceId: string): PropertyReferenceDto | undefined {
  return names.references.status === 'success' ? names.references.data.items.find((r) => same(r.propertyReferenceId, propertyReferenceId)) : undefined;
}

/** The Wohnung's name (the PropertyReference's name from MRE, rule 4), or „Wohnung {id}“ where none is known. */
export function unitText(names: WegNames, propertyReferenceId: string): string {
  const reference = referenceOf(names, propertyReferenceId);
  const name = reference?.displayName;
  return name === undefined || name === null || name === '' ? `Wohnung ${propertyReferenceId.slice(0, 8)}` : name;
}

/** Whether MRE names the Wohnung's property a house (VC-X-91: „Kein WEG-Objekt“; nothing is hidden). */
export function isHouse(names: WegNames, propertyReferenceId: string): boolean {
  const reference = referenceOf(names, propertyReferenceId);
  if (reference === undefined || names.properties.status !== 'success') return false;
  const property = names.properties.data.find((p) => p.id === reference.mrePropertyId);
  return property !== undefined && isNoWegProperty(property.type);
}
