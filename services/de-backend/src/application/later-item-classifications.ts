import type { ItemRef, LaterItemClassification, LaterItemClassificationKind, LaterItemClassificationRepository } from '../domains/depreciation/index.js';
import type { RealmPrincipal } from './access.js';
import { DepreciationAssetNotFoundError } from './depreciation-assets.js';
import { IdempotencyKeyConflictError, VersionConflictError } from './errors.js';

/**
 * The documented classification of a separate asset's later item (api-design.md §59H amendment of 2027-01-01, VC-X-158,
 * rule 2; Entscheidung des Projektinhabers, 2026-12-28, point 7, decided 2027-01-02), in the caller's verified Realm:
 * record, withdraw (as §58E) and list. Any user of the Realm may record one (rule 2, „durch den Nutzer“).
 */

/** The item is not linked to this asset by an `ACTIVE` link (→ 409 ITEM_NOT_LINKED). */
export class ItemNotLinkedError extends Error {
  override readonly name = 'ItemNotLinkedError';

  constructor(readonly item: ItemRef) {
    super(`The item ${item.sourceType} ${item.sourceId} is not linked to this asset`);
  }
}

/** The item's date is not in a later calendar year than `acquiredOn` (→ 409 NOT_A_LATER_ITEM). */
export class NotALaterItemError extends Error {
  override readonly name = 'NotALaterItemError';

  constructor(
    readonly item: ItemRef,
    readonly date: string | null,
    readonly acquiredOn: string | null,
  ) {
    super(`The item ${item.sourceType} ${item.sourceId} is no later item of the asset`);
  }
}

/** The link is an `ADDITION`: §59H decides (→ 409 ITEM_IS_ADDITION, rule 4). */
export class ItemIsAdditionError extends Error {
  override readonly name = 'ItemIsAdditionError';

  constructor(readonly item: ItemRef) {
    super(`The item ${item.sourceType} ${item.sourceId} is linked as ADDITION`);
  }
}

export class LaterItemClassificationNotFoundError extends Error {
  override readonly name = 'LaterItemClassificationNotFoundError';

  constructor(readonly laterItemClassificationId: string) {
    super(`Later item classification ${laterItemClassificationId} not found`);
  }
}

interface Deps {
  readonly repository: LaterItemClassificationRepository;
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER' as const, actorId: principal.email });

export type RecordLaterItemClassification = (input: {
  readonly principal: RealmPrincipal;
  readonly assetId: string;
  readonly item: ItemRef;
  readonly classification: LaterItemClassificationKind;
  readonly reason: string;
  readonly sourceReferences: readonly string[];
  readonly idempotencyKey?: string;
}) => Promise<{ readonly record: LaterItemClassification; readonly created: boolean; readonly replayed: boolean }>;

/** In this order: the asset (404), the link (409), a later item (409), no `ADDITION` (409), the no-op (200), then `201`. */
export function recordLaterItemClassification(deps: Deps): RecordLaterItemClassification {
  return async ({ principal, assetId, item, classification, reason, sourceReferences, idempotencyKey }) => {
    const outcome = await deps.repository.record({
      assetId,
      mreRealmId: principal.mreRealmId,
      actor: actorOf(principal),
      item,
      classification,
      reason,
      sourceReferences,
      // §15: the fingerprint of the normalized request.
      ...(idempotencyKey === undefined
        ? {}
        : {
            idempotency: {
              key: idempotencyKey,
              fingerprint: JSON.stringify([assetId, item.sourceType, item.sourceId, item.sourcePosition, classification, reason, sourceReferences]),
            },
          }),
    });
    switch (outcome.kind) {
      case 'CREATED':
        return { record: outcome.record, created: true, replayed: outcome.replayed };
      case 'UNCHANGED':
        return { record: outcome.record, created: false, replayed: outcome.replayed };
      case 'ASSET_NOT_FOUND':
        throw new DepreciationAssetNotFoundError(assetId);
      case 'ITEM_NOT_LINKED':
        throw new ItemNotLinkedError(outcome.item);
      case 'NOT_A_LATER_ITEM':
        throw new NotALaterItemError(outcome.item, outcome.date, outcome.acquiredOn);
      case 'ITEM_IS_ADDITION':
        throw new ItemIsAdditionError(outcome.item);
      case 'IDEMPOTENCY_CONFLICT':
        throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
    }
  };
}

export type WithdrawLaterItemClassification = (input: {
  readonly principal: RealmPrincipal;
  readonly assetId: string;
  readonly laterItemClassificationId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<LaterItemClassification>;

export function withdrawLaterItemClassification(deps: Deps): WithdrawLaterItemClassification {
  return async ({ principal, assetId, laterItemClassificationId, reason, expectedVersions }) => {
    const outcome = await deps.repository.withdraw({
      assetId,
      laterItemClassificationId,
      mreRealmId: principal.mreRealmId,
      actor: actorOf(principal),
      reason,
      ...(expectedVersions === undefined ? {} : { expectedVersions }),
    });
    if (outcome.kind === 'NOT_FOUND') throw new LaterItemClassificationNotFoundError(laterItemClassificationId);
    if (outcome.kind === 'VERSION_CONFLICT') throw new VersionConflictError(expectedVersions ?? [], outcome.currentVersion);
    return outcome.record;
  };
}

export type ListLaterItemClassifications = (input: {
  readonly principal: RealmPrincipal;
  readonly assetId: string;
}) => Promise<readonly LaterItemClassification[]>;

export function listLaterItemClassifications(deps: Deps): ListLaterItemClassifications {
  return async ({ principal, assetId }) => {
    const found = await deps.repository.list(assetId, principal.mreRealmId);
    if (found === undefined) throw new DepreciationAssetNotFoundError(assetId);
    return found;
  };
}
