import type { AuditActor, BusinessDate, RuleRef, VersionConflict } from '../../shared/index.js';
import {
  declaredAfaKey,
  sortedDeclaredAfa,
  type DeclaredAfa,
  type DeclaredAfaRefusal,
  type FirstOpenYearRefusal,
  type ValuationDateRefusal,
} from './shorter-life-entry.js';
// The shorter-life entry's own checks and types (§59G Part 2, §59I) live in `shorter-life-entry.ts`.
export * from './shorter-life-entry.js';
// The checks of a separate asset's links (§59B, §59H) live in `asset-items.ts`.
export * from './asset-items.js';
import type { AdditionYearRefusal, ItemRefusal } from './asset-items.js';
import { componentIdOf, sameItem, type ItemLink, type ItemRef, type ItemRole } from './capitalized-item.js';
import type { ReleaseCheck, ReleaseVerifier } from './release-check.js';
import { releasedKey, releasedOf } from './released-key.js';
import type { ConfirmedRelease, ReleasedValues } from './release-values.js';
import {
  changedPurchaseMethods,
  nextPurchaseMethod,
  purchaseMethodFingerprint,
  type ChangedPurchaseMethod,
  type PurchaseMethod,
  type PurchaseMethodAmendment,
} from './purchase-method.js';

/**
 * The DepreciationAsset (data-model.md §38, api-design.md §59, phase-8-plan P8-D1, P8-D4; VC-8-01): the facts of a
 * depreciable asset that no other record holds. For the building: its completion year and the sources, the method, an
 * optional shorter useful life per Acquisition, and who reviewed them. It never stores a basis, a rate, a start or an
 * amount; those are derived on read (the rate here, the schedule in §59A). A separate asset (§59B, VC-8-03) records its
 * description, useful life, acquisition date and the capitalised items it consists of; its cost is derived from them.
 */

export type DepreciationAssetId = string & { readonly __brand: 'DepreciationAssetId' };

/** Both types are supported since VC-8-03 (§59B, P8-D7 option 1). */
export const ASSET_TYPES = ['BUILDING', 'SEPARATE_ASSET'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];
export const SUPPORTED_ASSET_TYPES = ['BUILDING', 'SEPARATE_ASSET'] as const;
export type SupportedAssetType = (typeof SUPPORTED_ASSET_TYPES)[number];

export const ASSET_STATUSES = ['ACTIVE', 'VOID'] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

/** Linear building AfA by § 7 Abs. 4 EStG; linear AfA over the useful life by § 7 Abs. 1 EStG for a separate asset (§59B). */
export const DEPRECIATION_METHODS = ['LINEAR_7_4', 'LINEAR_7_1'] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];
/** The one method of each type (§59B): the other is `400 NOT_ALLOWED`. */
export const METHOD_OF_TYPE: Readonly<Record<AssetType, DepreciationMethod>> = { BUILDING: 'LINEAR_7_4', SEPARATE_ASSET: 'LINEAR_7_1' };

/** data-model §6.7 without `SUGGESTED`, as the allocation's (§27.3). */
export const ASSET_REVIEW_STATES = ['UNREVIEWED', 'NEEDS_REVIEW', 'CONFIRMED', 'ADVISOR_CONFIRMED'] as const;
export type AssetReviewState = (typeof ASSET_REVIEW_STATES)[number];
/** The states an amend may set on the asset; raising it is `confirm`'s job. */
export const AMEND_REVIEW_STATES = ['UNREVIEWED', 'NEEDS_REVIEW'] as const;
export type AmendReviewState = (typeof AMEND_REVIEW_STATES)[number];
export const CONFIRM_REVIEW_STATES = ['CONFIRMED', 'ADVISOR_CONFIRMED'] as const;
export type ConfirmReviewState = (typeof CONFIRM_REVIEW_STATES)[number];

export const isConfirmed = (state: AssetReviewState) => state === 'CONFIRMED' || state === 'ADVISOR_CONFIRMED';

export const MAX_SHORTER_USEFUL_LIVES = 20;
export const MAX_ASSET_SOURCE_REFERENCES = 20;
export const COMPLETION_YEAR_MIN = 1000;
export const COMPLETION_YEAR_MAX = 2100;
/** §59B: a separate asset consists of at most 50 capitalised items; its useful life is 1–99 years. */
export const MAX_ASSET_ITEMS = 50;
export const USEFUL_LIFE_MIN_YEARS = 1;
export const USEFUL_LIFE_MAX_YEARS = 99;

/** Where a shorter useful life comes from (depreciation.md §9). DE records it and judges nothing (B7). */
export interface UsefulLifeEvidence {
  readonly source: string;
  readonly date: BusinessDate;
  readonly documentReference: string | null;
}

/**
 * The evidence of a shorter useful life (§59G, owner's decision of 2026-11-02): `date` is the document's date and
 * `valuationDate` the Bewertungsstichtag, the day as of which the evidence states the remaining useful life. They are
 * stored apart; `null` means "not stated" (an entry from before migration 0056), never the document date.
 */
export interface ShorterLifeEvidence extends UsefulLifeEvidence {
  readonly valuationDate: BusinessDate | null;
}

/** A shorter actual useful life (§ 7 Abs. 4 S. 2 EStG) evidenced for one Acquisition of the PropertyReference (P8-D4). */
export interface ShorterUsefulLife {
  readonly acquisitionId: string;
  readonly usefulLifeYears: number;
  readonly evidence: ShorterLifeEvidence;
  readonly reviewState: AssetReviewState;
  readonly advisorPartyId: string | null;
  /**
   * §59G: the release note (Freigabevermerk: which method was released, by which role and when). A fact of the entry:
   * a changed note resets the review state as a changed evidence does, so no release is carried under an old one.
   */
  readonly releaseNote: string | null;
  /** §59G Part 2: each owner's declared AfA through `YE − 1` (`declared-afa.ts`), `[]` for none; a fact of the entry. */
  readonly declaredAfa: readonly DeclaredAfa[];
  /**
   * §59I (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15): the first assessment year that, by the release, is
   * still open under procedural law; the switch never lies before its January. Mandatory in the release of a late
   * evidence or a late document, never checked by DE; `null` for none. A fact of the entry: a change resets the review state.
   */
  readonly firstOpenYear: number | null;
  /** §59I amendment (VC-X-111, 0084): the values the release confirmed, on an `ADVISOR_CONFIRMED` late entry only. */
  readonly releasedValues?: ReleasedValues | null;
}

/** §59G: 1–500 characters. */
export const MAX_RELEASE_NOTE_LENGTH = 500;

export interface DepreciationAssetFacts {
  /** `BUILDING` only; `null` on a separate asset. */
  readonly buildingCompletionYear: number | null;
  /** `SEPARATE_ASSET` only (§59B), each set on one and `null` on a building. */
  readonly description: string | null;
  readonly usefulLifeYears: number | null;
  readonly usefulLifeBasis: string | null;
  readonly acquiredOn: BusinessDate | null;
  /** The capitalised items of a separate asset with their role (§59H), in `componentId` order; `[]` on a building. */
  readonly items: readonly ItemLink[];
  readonly sourceReferences: readonly string[];
  readonly reviewState: AssetReviewState;
  readonly advisorPartyId: string | null;
  /** In `acquisitionId` order. */
  readonly shorterUsefulLives: readonly ShorterUsefulLife[];
  /** §59C (VC-X-37): the method entry of each purchase, in `acquisitionId` order; `[]` on a separate asset. */
  readonly purchaseMethods: readonly PurchaseMethod[];
  readonly notes: string | null;
}

export interface NewDepreciationAsset extends DepreciationAssetFacts {
  readonly mreRealmId: string;
  readonly propertyReferenceId: string;
  readonly assetType: SupportedAssetType;
  readonly depreciationMethod: DepreciationMethod;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const sortedItems = <T extends ItemRef>(items: readonly T[]): T[] => [...items].sort((a, b) => byText(componentIdOf(a), componentIdOf(b)));

export interface DepreciationAsset extends NewDepreciationAsset {
  readonly id: DepreciationAssetId;
  readonly status: AssetStatus;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly createdAt: Date;
  readonly version: number;
}

/** An asset as a read sees it: with the entries whose Acquisition is `CANCELLED` now (the rate's `ACQUISITION_CANCELLED`). */
export interface AssetRead {
  readonly asset: DepreciationAsset;
  readonly cancelledAcquisitionIds: readonly string[];
  /** §59C: the start year (`economicTransferDate`) of each method entry's Acquisition, `null` without one. */
  readonly purchaseStartYears?: Readonly<Record<string, number | null>>;
}

const byAcquisition = (a: { acquisitionId: string }, b: { acquisitionId: string }) =>
  a.acquisitionId < b.acquisitionId ? -1 : a.acquisitionId > b.acquisitionId ? 1 : 0;

export const sortedEntries = <T extends { readonly acquisitionId: string }>(entries: readonly T[]): T[] => [...entries].sort(byAcquisition);

/** Identity of a create for `Idempotency-Key` replays: the normalized body (§59). */
export function assetFingerprint(asset: NewDepreciationAsset): string {
  return JSON.stringify([
    asset.propertyReferenceId,
    asset.assetType,
    asset.buildingCompletionYear,
    asset.description,
    asset.usefulLifeYears,
    asset.usefulLifeBasis,
    asset.acquiredOn,
    // §59H: an ADDITION is named with its role; acquisition cost as before 0081, so a stored fingerprint keeps matching.
    sortedItems(asset.items).map((i) => (i.role === 'ADDITION' ? [componentIdOf(i), i.role] : componentIdOf(i))),
    asset.sourceReferences,
    asset.depreciationMethod,
    asset.reviewState,
    asset.advisorPartyId,
    sortedEntries(asset.shorterUsefulLives).map((e) => [
      e.acquisitionId,
      e.usefulLifeYears,
      e.evidence.source,
      e.evidence.date,
      e.evidence.documentReference,
      e.evidence.valuationDate,
      e.reviewState,
      e.advisorPartyId,
      e.releaseNote,
      declaredAfaKey(e.declaredAfa),
      e.firstOpenYear,
    ]),
    asset.notes,
    sortedEntries(asset.purchaseMethods).map(purchaseMethodFingerprint),
  ]);
}

/** The Parties a body names as advisors, each once, in the order named (the asset's first). */
export function advisorsOf(facts: Pick<DepreciationAssetFacts, 'advisorPartyId' | 'shorterUsefulLives' | 'purchaseMethods'>): string[] {
  const named = [facts.advisorPartyId, ...facts.shorterUsefulLives.map((e) => e.advisorPartyId), ...facts.purchaseMethods.map((e) => e.advisorPartyId)].filter(
    (id): id is string => id !== null,
  );
  return [...new Set(named)];
}

/** An entry as an amend names it: its review state and advisor are optional (an unchanged entry keeps its own). */
export interface UsefulLifeAmendment {
  readonly acquisitionId: string;
  readonly usefulLifeYears: number;
  readonly evidence: ShorterLifeEvidence;
  readonly reviewState?: AssetReviewState;
  readonly advisorPartyId?: string | null;
  /** §59G: the whole entry is named, so an omitted note is none. */
  readonly releaseNote?: string | null;
  /** §59G Part 2: the whole entry is named, so an omitted declared AfA is none. */
  readonly declaredAfa?: readonly DeclaredAfa[];
  /** §59I: the whole entry is named, so an omitted first open year is none. */
  readonly firstOpenYear?: number | null;
  /** §59I amendment (VC-X-111, rule 3): the values of the schedule's block the release confirms; compared, then stored. */
  readonly confirmedRelease?: ConfirmedRelease;
}

/** The fields an amend names; an omitted one keeps its value. */
export interface AssetAmendment {
  readonly buildingCompletionYear?: number | null;
  readonly sourceReferences?: readonly string[];
  readonly notes?: string | null;
  readonly reviewState?: AmendReviewState;
  /** The whole list: an entry left out is removed. */
  readonly shorterUsefulLives?: readonly UsefulLifeAmendment[];
  /** §59C: the whole list of method entries; an entry left out is removed. */
  readonly purchaseMethods?: readonly PurchaseMethodAmendment[];
  /** A separate asset's facts (§59B); `items` is the whole list. */
  readonly description?: string;
  readonly usefulLifeYears?: number;
  readonly usefulLifeBasis?: string;
  readonly acquiredOn?: BusinessDate;
  /** The whole list; an item without `role` keeps its stored role (Entscheidung des Projektinhabers, 2026-12-19, #527 point 1). */
  readonly items?: readonly AmendedItem[];
}

/** §59H: an amend's item; `role` left out keeps the stored role, or is acquisition cost for a newly linked item. */
export type AmendedItem = ItemRef & { readonly role?: ItemRole };

export type EntryChange = 'ADDED' | 'CHANGED' | 'REMOVED';

/** One entry an amend adds, changes or removes, matched by `acquisitionId` (the AuditRecord's `changedEntries`). */
export interface ChangedUsefulLife {
  readonly acquisitionId: string;
  readonly change: EntryChange;
  readonly from: ShorterUsefulLife | null;
  readonly to: ShorterUsefulLife | null;
}

export type AmendedField =
  | 'buildingCompletionYear'
  | 'description'
  | 'usefulLifeYears'
  | 'usefulLifeBasis'
  | 'acquiredOn'
  | 'sourceReferences'
  | 'notes'
  | 'reviewState'
  | 'advisorPartyId';

/**
 * An item an amend links, unlinks or gives another role (the AuditRecord's `changedItems`, §59B, §59H): `item` with the
 * role it has after the amend (before it for `REMOVED`); `fromRole` only on `ROLE_CHANGED`.
 */
export interface ChangedItem {
  readonly item: ItemLink;
  readonly change: 'ADDED' | 'REMOVED' | 'ROLE_CHANGED';
  readonly fromRole?: ItemRole;
}

/** What an amend changes; no field and no entry is a `200` no-op. */
export interface AssetAmendPlan {
  readonly next: DepreciationAssetFacts;
  readonly changes: Partial<Record<AmendedField, { readonly from: unknown; readonly to: unknown }>>;
  readonly changedEntries: readonly ChangedUsefulLife[];
  /** §59C: the method entries added, changed or removed (the AuditRecord's `changedPurchaseMethods`). */
  readonly changedPurchaseMethods: readonly ChangedPurchaseMethod[];
  readonly changedItems: readonly ChangedItem[];
  /** The reset a changed completion year (or a separate asset's useful life, date or items) caused, when the body named no state (§59, §59B). */
  readonly reviewStateReset: { readonly from: AssetReviewState; readonly to: AssetReviewState } | null;
  readonly changed: boolean;
}

const sameEvidence = (a: UsefulLifeEvidence, b: UsefulLifeEvidence) =>
  a.source === b.source && a.date === b.date && a.documentReference === b.documentReference;
/** §59G: the valuation date is a fact of its own; setting it on an entry from before 0056 is a change, never a reading. */
const sameShorterEvidence = (a: ShorterLifeEvidence, b: ShorterLifeEvidence) => sameEvidence(a, b) && a.valuationDate === b.valuationDate;
export const sameEntry = (a: ShorterUsefulLife, b: ShorterUsefulLife) =>
  releasedKey(a.releasedValues) === releasedKey(b.releasedValues) &&
  a.usefulLifeYears === b.usefulLifeYears &&
  sameShorterEvidence(a.evidence, b.evidence) &&
  a.reviewState === b.reviewState &&
  a.advisorPartyId === b.advisorPartyId &&
  a.releaseNote === b.releaseNote &&
  declaredAfaKey(a.declaredAfa) === declaredAfaKey(b.declaredAfa) &&
  a.firstOpenYear === b.firstOpenYear;

/**
 * The entry an amend leaves: a changed fact takes the state the body gives (default `UNREVIEWED`); an unchanged one
 * keeps its own. §59G: the Stichtag and the release note are facts too (setting the Stichtag on an entry stored before
 * 0056 is a change, never a reading of its document date).
 */
function nextEntry(current: ShorterUsefulLife | undefined, named: UsefulLifeAmendment): ShorterUsefulLife {
  const releaseNote = named.releaseNote ?? null;
  const declaredAfa = sortedDeclaredAfa(named.declaredAfa ?? []);
  const firstOpenYear = named.firstOpenYear ?? null;
  const factsChanged =
    current === undefined ||
    current.usefulLifeYears !== named.usefulLifeYears ||
    !sameShorterEvidence(current.evidence, named.evidence) ||
    current.releaseNote !== releaseNote ||
    declaredAfaKey(current.declaredAfa) !== declaredAfaKey(declaredAfa) ||
    current.firstOpenYear !== firstOpenYear;
  const facts = {
    acquisitionId: named.acquisitionId,
    usefulLifeYears: named.usefulLifeYears,
    evidence: named.evidence,
    releaseNote,
    declaredAfa,
    firstOpenYear,
  };
  if (factsChanged || named.reviewState !== undefined) {
    const reviewState = named.reviewState ?? 'UNREVIEWED';
    // §59I amendment (VC-X-111, rule 3): an entry staying ADVISOR_CONFIRMED with unchanged facts keeps its values; any
    // other result drops them (a new release brings its own once compared: `planAssetAmend`'s `released`).
    const keep = !factsChanged && reviewState === 'ADVISOR_CONFIRMED' && current?.reviewState === 'ADVISOR_CONFIRMED';
    return { ...facts, reviewState, advisorPartyId: named.advisorPartyId ?? null, ...releasedOf(keep ? current?.releasedValues : null) };
  }
  return { ...facts, reviewState: current.reviewState, advisorPartyId: current.advisorPartyId, ...releasedOf(current.releasedValues) };
}

/**
 * The amend of §59: a changed fact is never carried under an old confirmation. A changed completion year resets the
 * asset to `UNREVIEWED` (unless the body names a state) and clears the advisor, as lowering the state does. Entries are
 * matched by `acquisitionId`: added, changed or removed, an unchanged one untouched. On a separate asset (§59B) a changed
 * useful life, acquisition date or item list resets the same way; items are matched by source, added or removed.
 * `released` (§59I amendment, VC-X-111): the values each compared `confirmedRelease` stores, by `acquisitionId`.
 */
export function planAssetAmend(current: DepreciationAsset, amendment: AssetAmendment, released?: ReadonlyMap<string, ReleasedValues>): AssetAmendPlan {
  const year = amendment.buildingCompletionYear === undefined ? current.buildingCompletionYear : amendment.buildingCompletionYear;
  const description = amendment.description ?? current.description;
  const usefulLifeYears = amendment.usefulLifeYears ?? current.usefulLifeYears;
  const usefulLifeBasis = amendment.usefulLifeBasis ?? current.usefulLifeBasis;
  const acquiredOn = amendment.acquiredOn ?? current.acquiredOn;
  // §59H (owner 2026-12-19): leaving `role` out never changes it; only an explicit role does.
  const items =
    amendment.items === undefined
      ? current.items
      : sortedItems(amendment.items.map((i): ItemLink => ({ ...i, role: i.role ?? current.items.find((c) => sameItem(c, i))?.role ?? 'ACQUISITION_COST' })));
  const changedItems: ChangedItem[] = [
    ...items.filter((i) => !current.items.some((c) => sameItem(c, i))).map((item): ChangedItem => ({ item, change: 'ADDED' })),
    ...current.items.filter((c) => !items.some((i) => sameItem(c, i))).map((item): ChangedItem => ({ item, change: 'REMOVED' })),
    ...items.flatMap((item): ChangedItem[] => {
      const before = current.items.find((c) => sameItem(c, item));
      return before === undefined || before.role === item.role ? [] : [{ item, change: 'ROLE_CHANGED', fromRole: before.role }];
    }),
  ].sort((a, b) => byText(componentIdOf(a.item), componentIdOf(b.item)));
  const yearChanged =
    year !== current.buildingCompletionYear || usefulLifeYears !== current.usefulLifeYears || acquiredOn !== current.acquiredOn || changedItems.length > 0;
  let reviewState = current.reviewState;
  let advisorPartyId = current.advisorPartyId;
  let reviewStateReset: AssetAmendPlan['reviewStateReset'] = null;
  if (amendment.reviewState !== undefined) {
    if (amendment.reviewState !== current.reviewState) {
      reviewState = amendment.reviewState;
      advisorPartyId = null;
    }
  } else if (yearChanged && current.reviewState !== 'UNREVIEWED') {
    reviewState = 'UNREVIEWED';
    advisorPartyId = null;
    reviewStateReset = { from: current.reviewState, to: 'UNREVIEWED' };
  }

  const old = new Map(current.shorterUsefulLives.map((e) => [e.acquisitionId, e]));
  const entries =
    amendment.shorterUsefulLives === undefined
      ? current.shorterUsefulLives
      : sortedEntries(
          amendment.shorterUsefulLives.map((named) => {
            const entry = nextEntry(old.get(named.acquisitionId), named);
            const confirmed = released?.get(named.acquisitionId);
            return confirmed === undefined ? entry : { ...entry, releasedValues: confirmed };
          }),
        );
  const next = new Map(entries.map((e) => [e.acquisitionId, e]));
  const changedEntries: ChangedUsefulLife[] = [...new Set([...old.keys(), ...next.keys()])].sort().flatMap((acquisitionId): ChangedUsefulLife[] => {
    const from = old.get(acquisitionId) ?? null;
    const to = next.get(acquisitionId) ?? null;
    if (from === null) return [{ acquisitionId, change: 'ADDED', from, to }];
    if (to === null) return [{ acquisitionId, change: 'REMOVED', from, to }];
    return sameEntry(from, to) ? [] : [{ acquisitionId, change: 'CHANGED', from, to }];
  });

  const methods =
    amendment.purchaseMethods === undefined
      ? current.purchaseMethods
      : sortedEntries(
          amendment.purchaseMethods.map((named) =>
            nextPurchaseMethod(
              current.purchaseMethods.find((e) => e.acquisitionId === named.acquisitionId),
              named,
            ),
          ),
        );
  const changedMethods = changedPurchaseMethods(current.purchaseMethods, methods);

  const facts: DepreciationAssetFacts = {
    buildingCompletionYear: year,
    description,
    usefulLifeYears,
    usefulLifeBasis,
    acquiredOn,
    items,
    sourceReferences: amendment.sourceReferences ?? current.sourceReferences,
    reviewState,
    advisorPartyId,
    shorterUsefulLives: entries,
    purchaseMethods: methods,
    notes: amendment.notes === undefined ? current.notes : amendment.notes,
  };
  const changes: Partial<Record<AmendedField, { from: unknown; to: unknown }>> = {};
  if (year !== current.buildingCompletionYear) changes.buildingCompletionYear = { from: current.buildingCompletionYear, to: year };
  if (description !== current.description) changes.description = { from: current.description, to: description };
  if (usefulLifeYears !== current.usefulLifeYears) changes.usefulLifeYears = { from: current.usefulLifeYears, to: usefulLifeYears };
  if (usefulLifeBasis !== current.usefulLifeBasis) changes.usefulLifeBasis = { from: current.usefulLifeBasis, to: usefulLifeBasis };
  if (acquiredOn !== current.acquiredOn) changes.acquiredOn = { from: current.acquiredOn, to: acquiredOn };
  if (JSON.stringify(facts.sourceReferences) !== JSON.stringify(current.sourceReferences)) {
    changes.sourceReferences = { from: current.sourceReferences, to: facts.sourceReferences };
  }
  if (facts.notes !== current.notes) changes.notes = { from: current.notes, to: facts.notes };
  if (reviewState !== current.reviewState) changes.reviewState = { from: current.reviewState, to: reviewState };
  if (advisorPartyId !== current.advisorPartyId) changes.advisorPartyId = { from: current.advisorPartyId, to: advisorPartyId };
  return {
    next: facts,
    changes,
    changedEntries,
    changedPurchaseMethods: changedMethods,
    changedItems,
    reviewStateReset,
    changed: Object.keys(changes).length > 0 || changedEntries.length > 0 || changedMethods.length > 0 || changedItems.length > 0,
  };
}

/** The entries an amend adds or changes: only their Acquisitions and advisors are checked again (§59, order 4–5). */
export const writtenEntries = (plan: AssetAmendPlan): ShorterUsefulLife[] => plan.changedEntries.flatMap((c) => (c.to === null ? [] : [c.to]));

/** The method entries an amend adds or changes (§59C): checked as the shorter lives, in the same step after them. */
export const writtenPurchaseMethods = (plan: AssetAmendPlan): PurchaseMethod[] => plan.changedPurchaseMethods.flatMap((c) => (c.to === null ? [] : [c.to]));

/** The fields of the other type an amend names (§59B, `400 NOT_ALLOWED`): the body cannot know the asset's type. */
export function amendFieldsNotAllowed(assetType: AssetType, amendment: AssetAmendment): string[] {
  const named = (fields: readonly (keyof AssetAmendment)[]) => fields.filter((f) => amendment[f] !== undefined);
  return assetType === 'BUILDING'
    ? named(['description', 'usefulLifeYears', 'usefulLifeBasis', 'acquiredOn', 'items'])
    : named(['buildingCompletionYear', 'shorterUsefulLives', 'purchaseMethods']);
}

/** The items an amend links: only they are checked (§59B, steps 4–5); an unchanged link is never checked again. */
export const addedItems = (plan: AssetAmendPlan): ItemLink[] => plan.changedItems.filter((c) => c.change === 'ADDED').map((c) => c.item);

/**
 * §59H: the links an amend writes as `ADDITION` (added so, or changed to it). Only they are checked for the year
 * (`ADDITION_IN_ACQUISITION_YEAR`); an unchanged link and a later change of `acquiredOn` or of the item are judged on read.
 */
export const writtenAdditions = (plan: AssetAmendPlan): ItemLink[] =>
  plan.changedItems.filter((c) => c.change !== 'REMOVED' && c.item.role === 'ADDITION').map((c) => c.item);

export type ConfirmAssetPlan =
  | { readonly kind: 'CONFIRM'; readonly changed: boolean }
  | { readonly kind: 'ASSET_NOT_ACTIVE'; readonly status: AssetStatus }
  | { readonly kind: 'COMPLETION_YEAR_MISSING' }
  | { readonly kind: 'ADVISOR_CONFIRMED' };

/**
 * §59's confirm, steps 3–5 and 7: `VOID`, no completion year, a user's `CONFIRMED` over an advisor's confirmation;
 * then the same state with the same advisor is a no-op. The advisor's Party (step 6) is the repository's. A separate
 * asset has every fact set, so `COMPLETION_YEAR_MISSING` does not apply to it (§59B).
 */
export function planAssetConfirm(current: DepreciationAsset, reviewState: ConfirmReviewState, advisorPartyId: string | null): ConfirmAssetPlan {
  if (current.status !== 'ACTIVE') return { kind: 'ASSET_NOT_ACTIVE', status: current.status };
  if (current.assetType === 'BUILDING' && current.buildingCompletionYear === null) return { kind: 'COMPLETION_YEAR_MISSING' };
  if (reviewState === 'CONFIRMED' && current.reviewState === 'ADVISOR_CONFIRMED') return { kind: 'ADVISOR_CONFIRMED' };
  return { kind: 'CONFIRM', changed: reviewState !== current.reviewState || advisorPartyId !== current.advisorPartyId };
}

export type CreateAssetRefusal =
  | { readonly kind: 'PROPERTY_REFERENCE_NOT_FOUND' }
  | { readonly kind: 'PARTY_NOT_FOUND'; readonly partyId: string }
  | { readonly kind: 'ACQUISITION_NOT_FOUND'; readonly acquisitionId: string }
  | { readonly kind: 'ACQUISITION_NOT_OF_PROPERTY'; readonly acquisitionId: string; readonly propertyReferenceId: string }
  | { readonly kind: 'ACQUISITION_CANCELLED'; readonly acquisitionId: string }
  | ValuationDateRefusal
  | DeclaredAfaRefusal
  | FirstOpenYearRefusal
  | ItemRefusal
  | AdditionYearRefusal;

/** An Acquisition an entry names, as the repository read it in the Realm. */
export interface EntryAcquisition {
  readonly id: string;
  readonly propertyReferenceId: string;
  readonly status: string;
  /** §59G Part 2: whether a declared AfA can be read (`declaredAfaRefusal`). */
  readonly contractDate?: BusinessDate;
}

/**
 * Steps 4–5 of create and amend (§59) for the entries written: unknown or foreign (`404`), of another PropertyReference
 * (`422`), `CANCELLED` (`409`); each check over all entries, in the order named.
 */
export function entryAcquisitionRefusal(
  entries: readonly { readonly acquisitionId: string }[],
  found: ReadonlyMap<string, EntryAcquisition>,
  propertyReferenceId: string,
): CreateAssetRefusal | undefined {
  const missing = entries.find((e) => !found.has(e.acquisitionId));
  if (missing !== undefined) return { kind: 'ACQUISITION_NOT_FOUND', acquisitionId: missing.acquisitionId };
  for (const e of entries) {
    const acquisition = found.get(e.acquisitionId) as EntryAcquisition;
    if (acquisition.propertyReferenceId !== propertyReferenceId) {
      return { kind: 'ACQUISITION_NOT_OF_PROPERTY', acquisitionId: e.acquisitionId, propertyReferenceId: acquisition.propertyReferenceId };
    }
  }
  const cancelled = entries.find((e) => found.get(e.acquisitionId)?.status === 'CANCELLED');
  return cancelled === undefined ? undefined : { kind: 'ACQUISITION_CANCELLED', acquisitionId: cancelled.acquisitionId };
}

export type CreateAssetOutcome =
  | { readonly kind: 'CREATED'; readonly asset: DepreciationAsset }
  | { readonly kind: 'REPLAYED'; readonly asset: DepreciationAsset }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'BUILDING_ASSET_EXISTS'; readonly assetId: string }
  | CreateAssetRefusal;

export type AmendAssetOutcome =
  | { readonly kind: 'AMENDED'; readonly asset: DepreciationAsset; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'ASSET_NOT_ACTIVE'; readonly status: AssetStatus }
  | { readonly kind: 'FIELDS_NOT_ALLOWED'; readonly fields: readonly string[] }
  | Exclude<CreateAssetRefusal, { kind: 'PROPERTY_REFERENCE_NOT_FOUND' }>
  | Exclude<ReleaseCheck, { kind: 'RELEASED' }>
  | VersionConflict;

export type ConfirmAssetOutcome =
  | { readonly kind: 'CONFIRMED'; readonly asset: DepreciationAsset; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | Exclude<ConfirmAssetPlan, { kind: 'CONFIRM' }>
  | { readonly kind: 'PARTY_NOT_FOUND'; readonly partyId: string }
  | VersionConflict;

export type VoidAssetOutcome =
  { readonly kind: 'VOIDED'; readonly asset: DepreciationAsset; readonly changed: boolean } | { readonly kind: 'NOT_FOUND' } | VersionConflict;

/** Persistence port, implemented in infrastructure/postgres. Everything is scoped to the given Realm. */
export interface DepreciationAssetRepository {
  /**
   * One READ COMMITTED transaction in §59's lock order: the key, the PropertyReference (no-op write), the advisors, the
   * entries' Acquisitions `FOR SHARE` in id order, the `ACTIVE` building of the PropertyReference; then the writes.
   */
  create(asset: NewDepreciationAsset, actor: AuditActor, idempotency?: { readonly key: string; readonly fingerprint: string }): Promise<CreateAssetOutcome>;
  /** The same order with the asset `FOR UPDATE`; the entries written as a difference; the same values are a no-op. */
  /** §59I amendment (VC-X-111): with a `confirmedRelease`, `releases` compares it in the same transaction (rule 3). */
  amend(
    id: string,
    mreRealmId: string,
    amendment: AssetAmendment,
    actor: AuditActor,
    expectedVersions?: readonly number[],
    releases?: ReleaseVerifier,
  ): Promise<AmendAssetOutcome>;
  confirm(
    id: string,
    mreRealmId: string,
    request: { readonly reviewState: ConfirmReviewState; readonly advisorPartyId: string | null; readonly note: string | null },
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<ConfirmAssetOutcome>;
  void(id: string, mreRealmId: string, reason: string, at: Date, actor: AuditActor, expectedVersions?: readonly number[]): Promise<VoidAssetOutcome>;
  /** One `REPEATABLE READ READ ONLY` snapshot; undefined for an unknown or foreign asset. */
  find(id: string, mreRealmId: string): Promise<AssetRead | undefined>;
  /** The PropertyReference's assets in `assetType`, `createdAt`, `assetId` order; undefined for an unknown or foreign one. */
  listForPropertyReference(propertyReferenceId: string, mreRealmId: string, statuses: readonly AssetStatus[] | null): Promise<readonly AssetRead[] | undefined>;
  /** The rule references Depreciation stores (the start check, §58): none in VC-8-01, the recorded versions from VC-8-04. */
  storedRuleReferences(): Promise<readonly RuleRef[]>;
}
