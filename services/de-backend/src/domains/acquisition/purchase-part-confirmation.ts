import { canonicalJson, type AuditActor } from '../../shared/index.js';
import type { MovablePart } from './allocation.js';
import type { MovablePartShare } from './building-cost.js';

/**
 * §59J amendment of 2026-12-27 (VC-X-147, G4; Entscheidung des Projektinhabers, 2026-12-27, Abend, questions 3 and 5):
 * a user's confirmation, per Acquisition, of the three points G4 names: the price assignment of its movable parts, the
 * cost split of rule 1 and each part's remaining useful life. It is stored with a fingerprint over exactly those inputs;
 * while an `ACTIVE` confirmation's fingerprint equals the current one, `PURCHASE_PART_TO_VERIFY` on that Acquisition's
 * parts is informative. Every change of an input moves the fingerprint and re-opens the flag (question 3).
 */

export interface PurchasePartConfirmation {
  readonly id: string;
  readonly mreRealmId: string;
  readonly acquisitionId: string;
  readonly allocationId: string;
  readonly fingerprint: string;
  readonly reason: string | null;
  readonly confirmedAt: Date;
  readonly confirmedBy: string;
  readonly status: 'ACTIVE' | 'WITHDRAWN';
  readonly withdrawnAt: Date | null;
  readonly withdrawnBy: string | null;
  readonly withdrawReason: string | null;
  readonly version: number;
}

/** What the fingerprint covers (rule 4): the current allocation's movable parts and every `ACTIVE` cost's current classification. */
export interface PurchasePartConfirmationInputs {
  readonly allocationId: string;
  readonly movableParts: readonly MovablePart[];
  readonly costs: readonly {
    readonly id: string;
    readonly classification: { readonly id: string; readonly movablePartShare?: MovablePartShare } | null;
  }[];
}

/**
 * The canonical text the fingerprint hashes (SHA-256 by the `Fingerprinter` port, in infrastructure): the allocation id,
 * its parts in position order (asset, amount, months, basis text) and the costs sorted by id, each with its current
 * classification's id and kind (`null` without one). Order-stable: the costs are sorted here.
 */
export function purchasePartConfirmationText(inputs: PurchasePartConfirmationInputs): string {
  return canonicalJson({
    allocationId: inputs.allocationId,
    movableParts: inputs.movableParts.map((p) => ({
      depreciationAssetId: p.depreciationAssetId,
      amount: p.amount,
      remainingUsefulLifeMonths: p.remainingUsefulLifeMonths,
      remainingUsefulLifeBasis: p.remainingUsefulLifeBasis,
    })),
    costs: [...inputs.costs]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((c) => ({
        costId: c.id,
        classificationId: c.classification?.id ?? null,
        movablePartShare: c.classification === null ? null : (c.classification.movablePartShare ?? 'SHARED'),
      })),
  });
}

/**
 * The state of an Acquisition's confirmation as the flag reads it: `CONFIRMED` (an `ACTIVE` one matches), `CHANGED`
 * (`ACTIVE` ones exist, none matches: an input moved since) or `NONE` (none `ACTIVE`, never or withdrawn).
 */
export type PurchasePartConfirmationState =
  { readonly kind: 'CONFIRMED'; readonly confirmationId: string } | { readonly kind: 'CHANGED' } | { readonly kind: 'NONE' };

export function confirmationStateOf(
  currentFingerprint: string,
  active: readonly { readonly id: string; readonly fingerprint: string }[],
): PurchasePartConfirmationState {
  const matching = active.find((c) => c.fingerprint === currentFingerprint);
  if (matching !== undefined) return { kind: 'CONFIRMED', confirmationId: matching.id };
  return active.length > 0 ? { kind: 'CHANGED' } : { kind: 'NONE' };
}

export type ConfirmPurchasePartOutcome =
  | { readonly kind: 'CREATED'; readonly confirmation: PurchasePartConfirmation; readonly replayed: boolean }
  | { readonly kind: 'UNCHANGED'; readonly confirmation: PurchasePartConfirmation; readonly replayed: boolean }
  | { readonly kind: 'ACQUISITION_NOT_FOUND' }
  | { readonly kind: 'CURRENT_ALLOCATION_CHANGED'; readonly currentAllocationId: string | null }
  | { readonly kind: 'NO_MOVABLE_PARTS'; readonly allocationId: string }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' };

export type WithdrawPurchasePartOutcome =
  | { readonly kind: 'WITHDRAWN'; readonly confirmation: PurchasePartConfirmation }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'VERSION_CONFLICT'; readonly currentVersion: number };

/** Persistence port, implemented in infrastructure/postgres; scoped to the Realm. */
export interface PurchasePartConfirmationRepository {
  /**
   * One READ COMMITTED transaction: claims the key, writes the Acquisition row (the lock order of §27.2), reads the
   * current allocation, its parts and the costs' current classifications, computes the fingerprint, and inserts the
   * confirmation and its AuditRecord, unless an `ACTIVE` one of the same fingerprint exists (the no-op, `UNCHANGED`).
   */
  confirm(input: {
    readonly acquisitionId: string;
    readonly allocationId: string;
    readonly mreRealmId: string;
    readonly actor: AuditActor;
    readonly reason: string | null;
    readonly idempotency?: { readonly key: string; readonly fingerprint: string };
  }): Promise<ConfirmPurchasePartOutcome>;
  withdraw(input: {
    readonly acquisitionId: string;
    readonly confirmationId: string;
    readonly mreRealmId: string;
    readonly actor: AuditActor;
    readonly reason: string;
    readonly expectedVersions?: readonly number[];
  }): Promise<WithdrawPurchasePartOutcome>;
  /** The Acquisition's confirmations, newest first; `undefined` for an unknown or foreign Acquisition. */
  list(acquisitionId: string, mreRealmId: string): Promise<readonly PurchasePartConfirmation[] | undefined>;
}
