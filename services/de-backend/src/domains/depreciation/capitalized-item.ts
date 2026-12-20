import type { BusinessDate, Money } from '../../shared/index.js';

/**
 * A capitalised item as Depreciation reads it (api-design.md §59B, P8-D11): plain data, filled in
 * `infrastructure/postgres/capitalized-items.ts` from Taxation's derivation (`capitalizedItemsOf`), so Depreciation
 * never imports Taxation. Only a classification moves the basis; Depreciation never changes one.
 */

/**
 * VC-X-56 (§59B "Which items count", a fourth source type): `WEG_STATEMENT_COST_LINE`, a cost line capitalised on the
 * anschaffungsnahe check, `componentId` `WEG_STATEMENT_COST_LINE:{statementId}:{position}`; a building's item only, never
 * a separate asset's link (`LINKABLE_SOURCE_TYPES`; 0051's CHECK).
 */
export const ITEM_SOURCE_TYPES = ['TRANSACTION_SPLIT', 'WEG_RESERVE_WITHDRAWAL', 'WEG_ASSESSMENT_USE', 'WEG_STATEMENT_COST_LINE'] as const;
export type ItemSourceType = (typeof ITEM_SOURCE_TYPES)[number];

/** The sources a separate asset's link may name (§59B): the common property's cost line never (VC-X-56, item 11). */
export const LINKABLE_SOURCE_TYPES = ['TRANSACTION_SPLIT', 'WEG_RESERVE_WITHDRAWAL', 'WEG_ASSESSMENT_USE'] as const satisfies readonly ItemSourceType[];

/** A source as a link names it: `sourcePosition` for the WEG sources, `null` for a split (§58B). */
export interface ItemRef {
  readonly sourceType: ItemSourceType;
  readonly sourceId: string;
  readonly sourcePosition: number | null;
}

/**
 * §59H (VC-X-101): what a linked item is for its separate asset. `ACQUISITION_COST` (the default) as every link before;
 * `ADDITION`, set by the user, means „wird Teil der Küche“: a later addition computed from January of its year with the
 * residual value over the remaining life (Entscheidung des Projektinhabers, 2026-12-15, question 1; 2026-12-18).
 */
export const ITEM_ROLES = ['ACQUISITION_COST', 'ADDITION'] as const;
export type ItemRole = (typeof ITEM_ROLES)[number];

/** A separate asset's link (§59B, §59H): the source and its role. */
export interface ItemLink extends ItemRef {
  readonly role: ItemRole;
}

/** §58C's per-item part: a Party (or `NOT_OWNED`) on the item's share date with its exact share and its cents. */
export interface CapitalizedItemPart {
  /** The Party, or `NOT_OWNED`. */
  readonly participant: string;
  readonly ownershipIds: readonly string[];
  readonly share: { readonly numerator: bigint; readonly denominator: bigint };
  readonly amount: Money;
}

export interface CapitalizedItem extends ItemRef {
  readonly propertyReferenceId: string;
  /** The date that decides the start (booking, withdrawal or use date; P8-D6), and its kind as §55/§58B name it. */
  readonly date: BusinessDate;
  readonly dateSource: string;
  readonly taxYear: number;
  /** The signed `lineAmount` of §58C's `capitalized` (a refund negative), gross. */
  readonly lineAmount: Money;
  /** For the GWG hint of a separate asset only (§59B); never the basis. */
  readonly netAmount: Money | null;
  readonly classificationId: string | null;
  readonly reviewState: string;
  readonly taxCategory: string;
  readonly anschaffungsnaheAcquisitionId: string | null;
  /**
   * §59E: a capitalised Loan interest source (`lineAmount` is P's part, never the split's whole amount), and the
   * construction-period record its classification names; absent or `null` otherwise.
   */
  readonly loan?: CapitalizedItemLoan | null;
  readonly constructionPeriodInterestId?: string | null;
  /**
   * §59F (VC-X-38): the period of the work its classification states (absent or `null` without one). On the building it
   * decides the start (`performance.until`); the share date `date` still decides the owners.
   */
  readonly performance?: { readonly from: BusinessDate; readonly until: BusinessDate } | null;
  /**
   * §59F (VC-X-110): the classification's points as recorded (cumulative amounts of `amountUsed`), whether they are
   * estimated, and whether the classification is partially treated (VC-X-38 Part 2); absent or `null` without points.
   * Only a building's item across a year end reads them (its parts per year, rule items 1–5 and 13).
   */
  readonly performanceProgress?: PerformanceProgress | null;
  readonly counts: boolean;
  readonly treatment: string | null;
  /** §58C's parts, summing to `lineAmount`; empty for a linked item that is no longer capitalised. */
  readonly parts: readonly CapitalizedItemPart[];
  /** The item's own flags as Taxation gives them (date flags, `ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`). */
  readonly flags: readonly { readonly code: string; readonly details: Readonly<Record<string, unknown>> }[];
}

/** The Loan of a Loan interest source: P's covering set and P's share in it (`"3/5"`). */
export interface CapitalizedItemLoan {
  readonly loanId: string;
  readonly allocationSetId: string;
  readonly share: string;
}

export const NOT_OWNED_PART = 'NOT_OWNED';

/** `{sourceType}:{sourceId}` for a split, `{sourceType}:{sourceId}:{sourcePosition}` for a WEG source (§59B). */
export const componentIdOf = (ref: ItemRef) =>
  ref.sourcePosition === null ? `${ref.sourceType}:${ref.sourceId}` : `${ref.sourceType}:${ref.sourceId}:${ref.sourcePosition}`;

export const sameItem = (a: ItemRef, b: ItemRef) => a.sourceType === b.sourceType && a.sourceId === b.sourceId && a.sourcePosition === b.sourcePosition;

/** Whether an item is in a basis at all (§59B): it counts and its current classification is `CAPITALIZED`. */
export const isCapitalized = (item: Pick<CapitalizedItem, 'counts' | 'treatment'>) => item.counts && item.treatment === 'CAPITALIZED';

/** §59F (VC-X-110): the evidence of a performance as the items read it (never the API's or an AuditRecord's shape). */
export interface PerformanceProgress {
  readonly points: readonly { readonly through: BusinessDate; readonly amount: Money }[];
  readonly estimated: boolean;
  /** The amount the points are recorded on: the classification's `netAmount`, else the source's gross amount (§58B). */
  readonly amountUsed: Money;
  /**
   * `partialTreatment` (VC-X-38 Part 2) whose window's end `W` is not identified (item 13). Taxation hands every other
   * partially treated item across a year end normalised to its capitalised part, with this `false`.
   */
  readonly partial: boolean;
}
