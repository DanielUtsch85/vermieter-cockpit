import type { AcquisitionDto, PageDto, PartyDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import type { Loadable } from '../RealmChoice';
import { acquisitionStatusText } from './financing-labels';

/**
 * The lists that turn the ids of a Loan into names (ui-guide.md §5.3, §13): the Realm's Parties and Acquisitions, and
 * for the allocation the linked objects. Each is the first page of 200; a name that is not on it, or a list that could
 * not be read, leaves the id visible (`IdText`), never a guess.
 */
export interface FinancingNames {
  readonly parties: Loadable<PageDto<PartyDto>>;
  readonly acquisitions: Loadable<PageDto<AcquisitionDto>>;
}

const items = <T>(list: Loadable<PageDto<T>>): readonly T[] => (list.status === 'success' ? list.data.items : []);

export const partiesOf = (names: FinancingNames): readonly PartyDto[] => items(names.parties);
export const acquisitionsOf = (names: FinancingNames): readonly AcquisitionDto[] => items(names.acquisitions);

/** A Party by its name (a PERSON or an ORGANIZATION, §19.1). */
export function partyName(names: FinancingNames, partyId: string): string | undefined {
  return partiesOf(names).find((party) => party.partyId === partyId)?.displayName;
}

/** An Acquisition has no name: its contract date, its price and its status say which one it is (§27.1). */
export function acquisitionText(acquisition: AcquisitionDto, propertyName?: string): string {
  const date = formatBusinessDate(acquisition.contractDate) ?? acquisition.contractDate;
  const price = formatMoney(acquisition.purchasePrice) ?? `${acquisition.purchasePrice.amount} ${acquisition.purchasePrice.currency}`;
  return [`Erwerb vom ${date}`, price, ...(propertyName === undefined ? [] : [propertyName]), acquisitionStatusText(acquisition.status)].join(' · ');
}

export function acquisitionName(names: FinancingNames, acquisitionId: string): string | undefined {
  const found = acquisitionsOf(names).find((acquisition) => acquisition.acquisitionId === acquisitionId);
  return found === undefined ? undefined : acquisitionText(found);
}

/** A linked object by its name (`displayName`, §23.3), else its MRE id. */
export function propertyText(property: PropertyReferenceDto): string {
  return property.displayName ?? `Objekt ${property.mrePropertyId}`;
}

export function propertyNameIn(properties: Loadable<PageDto<PropertyReferenceDto>>, propertyReferenceId: string): string | undefined {
  const found = items(properties).find((property) => property.propertyReferenceId === propertyReferenceId);
  return found === undefined ? undefined : propertyText(found);
}

/** A note under a choice list whose first page does not hold every entry, or that could not be read (§3.3). */
export function pickerNote(list: Loadable<PageDto<unknown>>, what: string): string | undefined {
  if (list.status === 'error') return `Die Liste der ${what} konnte nicht geladen werden; Namen fehlen.`;
  if (list.status === 'success' && list.data.total > list.data.items.length) {
    return `Gezeigt werden die ersten ${list.data.items.length} von ${list.data.total} ${what}.`;
  }
  return undefined;
}
