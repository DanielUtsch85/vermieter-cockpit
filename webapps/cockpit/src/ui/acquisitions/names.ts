import type { OwnershipDto } from '../../api/ownerships';
import type { PageDto, PartyDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import type { Loadable } from '../RealmChoice';
import type { RefusalNames } from './acquisition-labels';

/**
 * What names the ids of the area „Erwerbe“ (VC-X-128 rules 2–6): the Realm's Parties (Käufer, Verkäufer, Eigentümer;
 * DE's `GET /parties`) and its PropertyReferences (the Objekt), each read once per page; the names stay in the browser.
 */
export interface AcquisitionNames {
  readonly parties: Loadable<PageDto<PartyDto>>;
  readonly references: Loadable<PageDto<PropertyReferenceDto>>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A Party's name, or „Person {id}“ while the Parties are not read or it is unknown. */
export function partyText(names: AcquisitionNames, partyId: string): string {
  const party = names.parties.status === 'success' ? names.parties.data.items.find((p) => same(p.partyId, partyId)) : undefined;
  return party?.displayName ?? `Person ${partyId.slice(0, 8)}`;
}

export const partiesText = (names: AcquisitionNames, ids: readonly string[]): string =>
  ids.length === 0 ? 'keine' : ids.map((id) => partyText(names, id)).join(', ');

/** The Objekt's name (the PropertyReference's name from MRE), or „Objekt {id}“ where none is known. */
export function propertyText(names: AcquisitionNames, propertyReferenceId: string): string {
  const reference =
    names.references.status === 'success' ? names.references.data.items.find((r) => same(r.propertyReferenceId, propertyReferenceId)) : undefined;
  const name = reference?.displayName;
  return name === undefined || name === null || name === '' ? `Objekt ${propertyReferenceId.slice(0, 8)}` : name;
}

/** The Parties that can be chosen as buyers (rule 3: only `ACTIVE` ones) and as sellers or owners (any status). */
export const allParties = (names: AcquisitionNames): readonly PartyDto[] => (names.parties.status === 'success' ? names.parties.data.items : []);
export const activeParties = (names: AcquisitionNames): readonly PartyDto[] => allParties(names).filter((p) => p.status === 'ACTIVE');

/** The names a refusal's lines use: an Ownership by its owner, from the rows read. */
export function refusalNames(names: AcquisitionNames, rows: readonly OwnershipDto[]): RefusalNames {
  return {
    party: (partyId) => partyText(names, partyId),
    ownershipOwner: (ownershipId) => {
      const row = rows.find((r) => same(r.ownershipId, ownershipId));
      return row === undefined ? `Eigentumszeile ${ownershipId.slice(0, 8)}` : partyText(names, row.ownerPartyId);
    },
  };
}
