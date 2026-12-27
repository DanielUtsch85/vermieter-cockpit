import type { PurchasePartConfirmation, PurchasePartConfirmationRepository } from '../domains/acquisition/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, VersionConflictError } from './errors.js';
import { AcquisitionNotFoundError } from './ownerships.js';

/**
 * The confirmation of an Acquisition's purchase parts (api-design.md §59J amendment of 2026-12-27, VC-X-147, rule 4), in
 * the caller's verified Realm: confirm, withdraw (as §58E) and list. Any user of the Realm may confirm (rule 5).
 */

/** The current allocation has no movable part (→ 409 NO_MOVABLE_PARTS). */
export class NoMovablePartsError extends Error {
  override readonly name = 'NoMovablePartsError';

  constructor(readonly allocationId: string) {
    super(`Allocation ${allocationId} has no movable part`);
  }
}

/** `allocationId` is not the Acquisition's current allocation (→ 409 CURRENT_ALLOCATION_CHANGED, as §27.3's reason). */
export class PurchasePartAllocationChangedError extends Error {
  override readonly name = 'PurchasePartAllocationChangedError';

  constructor(readonly currentAllocationId: string | null) {
    super(`The current allocation is ${currentAllocationId ?? 'none'}`);
  }
}

export class PurchasePartConfirmationNotFoundError extends Error {
  override readonly name = 'PurchasePartConfirmationNotFoundError';

  constructor(readonly confirmationId: string) {
    super(`Purchase-part confirmation ${confirmationId} not found`);
  }
}

interface Deps {
  readonly repository: PurchasePartConfirmationRepository;
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER' as const, actorId: principal.email });

export type ConfirmPurchaseParts = (input: {
  readonly principal: RealmPrincipal;
  readonly acquisitionId: string;
  readonly allocationId: string;
  readonly reason: string | null;
  readonly idempotencyKey?: string;
}) => Promise<{ readonly confirmation: PurchasePartConfirmation; readonly created: boolean; readonly replayed: boolean }>;

/** In this order: the Acquisition (404), the current allocation (409), its parts (409), the no-op (200), then `201`. */
export function confirmPurchaseParts(deps: Deps): ConfirmPurchaseParts {
  return async ({ principal, acquisitionId, allocationId, reason, idempotencyKey }) => {
    const outcome = await deps.repository.confirm({
      acquisitionId,
      allocationId,
      mreRealmId: principal.mreRealmId,
      actor: actorOf(principal),
      reason,
      // §15: the fingerprint of the normalized request; the reason is part of it.
      ...(idempotencyKey === undefined ? {} : { idempotency: { key: idempotencyKey, fingerprint: JSON.stringify([acquisitionId, allocationId, reason]) } }),
    });
    switch (outcome.kind) {
      case 'CREATED':
        return { confirmation: outcome.confirmation, created: true, replayed: outcome.replayed };
      case 'UNCHANGED':
        return { confirmation: outcome.confirmation, created: false, replayed: outcome.replayed };
      case 'ACQUISITION_NOT_FOUND':
        throw new AcquisitionNotFoundError(acquisitionId);
      case 'CURRENT_ALLOCATION_CHANGED':
        throw new PurchasePartAllocationChangedError(outcome.currentAllocationId);
      case 'NO_MOVABLE_PARTS':
        throw new NoMovablePartsError(outcome.allocationId);
      case 'IDEMPOTENCY_CONFLICT':
        throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
    }
  };
}

export type WithdrawPurchasePartConfirmation = (input: {
  readonly principal: RealmPrincipal;
  readonly acquisitionId: string;
  readonly confirmationId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<PurchasePartConfirmation>;

export function withdrawPurchasePartConfirmation(deps: Deps): WithdrawPurchasePartConfirmation {
  return async ({ principal, acquisitionId, confirmationId, reason, expectedVersions }) => {
    const outcome = await deps.repository.withdraw({
      acquisitionId,
      confirmationId,
      mreRealmId: principal.mreRealmId,
      actor: actorOf(principal),
      reason,
      ...(expectedVersions === undefined ? {} : { expectedVersions }),
    });
    if (outcome.kind === 'NOT_FOUND') throw new PurchasePartConfirmationNotFoundError(confirmationId);
    if (outcome.kind === 'VERSION_CONFLICT') throw new VersionConflictError(expectedVersions ?? [], outcome.currentVersion);
    return outcome.confirmation;
  };
}

export type ListPurchasePartConfirmations = (input: {
  readonly principal: RealmPrincipal;
  readonly acquisitionId: string;
}) => Promise<readonly PurchasePartConfirmation[]>;

export function listPurchasePartConfirmations(deps: Deps): ListPurchasePartConfirmations {
  return async ({ principal, acquisitionId }) => {
    const found = await deps.repository.list(acquisitionId, principal.mreRealmId);
    if (found === undefined) throw new AcquisitionNotFoundError(acquisitionId);
    return found;
  };
}
