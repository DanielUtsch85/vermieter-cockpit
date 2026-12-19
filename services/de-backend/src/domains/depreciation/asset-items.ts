import type { BusinessDate } from '../../shared/index.js';
import type { ItemLink, ItemRef } from './capitalized-item.js';

/**
 * The checks of a separate asset's links (api-design §59B steps 4–5, §59H): the order of refusals over the items written,
 * and the refusal of an `ADDITION` in the year of `acquiredOn`. Re-exported by `asset.ts`.
 */
/** Steps 4–5 of a separate asset's create and amend (§59B), each check over all items, in this order. */
export type ItemRefusal =
  | { readonly kind: 'ITEM_NOT_FOUND'; readonly item: ItemRef }
  | { readonly kind: 'ITEM_NOT_OF_PROPERTY'; readonly item: ItemRef; readonly propertyReferenceId: string | null }
  | {
      readonly kind: 'ITEM_NOT_CAPITALIZED';
      readonly item: ItemRef;
      readonly counts: boolean;
      readonly treatment: string | null;
      readonly reviewState: string;
    }
  | { readonly kind: 'ITEM_ANSCHAFFUNGSNAHE'; readonly item: ItemRef; readonly acquisitionId: string }
  | { readonly kind: 'ITEM_IN_OTHER_ASSET'; readonly item: ItemRef; readonly assetId: string };

/** An item a link names, as the repository found it in the Realm, with its tax meaning now (Taxation's derivation). */
export interface FoundItem {
  /** `null` for a split without a PropertyReference. */
  readonly propertyReferenceId: string | null;
  /** `undefined` when the meaning was not derived (an item of another PropertyReference is refused before). */
  readonly meaning?: {
    readonly counts: boolean;
    readonly treatment: string | null;
    readonly reviewState: string;
    readonly anschaffungsnaheAcquisitionId: string | null;
  };
}

/**
 * The order of checks of §59B for the items written: unknown or foreign (`404`), of another PropertyReference (`422`),
 * not counting or not `CAPITALIZED` now (`409 ITEM_NOT_CAPITALIZED`), anschaffungsnahe (`409 ITEM_ANSCHAFFUNGSNAHE`),
 * linked to another `ACTIVE` asset (`409 ITEM_IN_OTHER_ASSET`); each check over all items before the next. A link is
 * never a way to capitalise: classifying is Taxation's (§56).
 */
export function itemLinkRefusal(
  items: readonly ItemRef[],
  found: (item: ItemRef) => FoundItem | undefined,
  propertyReferenceId: string,
  linkedTo: (item: ItemRef) => string | undefined,
): ItemRefusal | undefined {
  const missing = items.find((i) => found(i) === undefined);
  if (missing !== undefined) return { kind: 'ITEM_NOT_FOUND', item: missing };
  for (const item of items) {
    const f = found(item) as FoundItem;
    if (f.propertyReferenceId !== propertyReferenceId) return { kind: 'ITEM_NOT_OF_PROPERTY', item, propertyReferenceId: f.propertyReferenceId };
  }
  for (const item of items) {
    const m = (found(item) as FoundItem).meaning;
    if (m === undefined || !m.counts || m.treatment !== 'CAPITALIZED') {
      return { kind: 'ITEM_NOT_CAPITALIZED', item, counts: m?.counts ?? false, treatment: m?.treatment ?? null, reviewState: m?.reviewState ?? 'NEEDS_REVIEW' };
    }
  }
  for (const item of items) {
    const acquisitionId = (found(item) as FoundItem).meaning?.anschaffungsnaheAcquisitionId ?? null;
    if (acquisitionId !== null) return { kind: 'ITEM_ANSCHAFFUNGSNAHE', item, acquisitionId };
  }
  for (const item of items) {
    const assetId = linkedTo(item);
    if (assetId !== undefined) return { kind: 'ITEM_IN_OTHER_ASSET', item, assetId };
  }
  return undefined;
}

/**
 * §59H edge case "role: ADDITION on an item in acquiredOn's year": refused on the link (`400 VALIDATION_ERROR`,
 * `ADDITION_IN_ACQUISITION_YEAR`) when the item's decisive date (`performance.until`, else its date) lies in or before
 * `acquiredOn`'s calendar year; such an item is acquisition cost. An item whose date the read did not find is not judged
 * here (its earlier checks or the read name it).
 */
export function additionYearRefusal(
  additions: readonly ItemLink[],
  dated: (item: ItemRef) => { readonly date: BusinessDate; readonly performance?: { readonly until: BusinessDate } | null } | undefined,
  acquiredOn: BusinessDate | null,
): AdditionYearRefusal | undefined {
  if (acquiredOn === null) return undefined;
  for (const item of additions) {
    const d = dated(item);
    if (d === undefined) continue;
    const decisiveDate = d.performance?.until ?? d.date;
    if (decisiveDate.slice(0, 4) <= acquiredOn.slice(0, 4)) return { kind: 'ADDITION_IN_ACQUISITION_YEAR', item, decisiveDate, acquiredOn };
  }
  return undefined;
}

export interface AdditionYearRefusal {
  readonly kind: 'ADDITION_IN_ACQUISITION_YEAR';
  readonly item: ItemRef;
  readonly decisiveDate: BusinessDate;
  readonly acquiredOn: BusinessDate;
}
