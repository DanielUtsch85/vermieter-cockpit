import { canonicalJson, type AuditActor, type BusinessDate } from '../../shared/index.js';
import { sameItem, type CapitalizedItem, type ItemLink, type ItemRef } from './capitalized-item.js';

/**
 * §59H amendment of 2027-01-01 (VC-X-158; Entscheidung des Projektinhabers, 2026-12-28, point 7: „LATER_ITEM_TO_VERIFY
 * entfällt nach dokumentierter Einordnung durch den Nutzer (kein Automatismus nach Wertanteil)“; decided 2027-01-02):
 * the user's documented classification of a later item of a separate asset as acquisition cost of that asset, computed
 * with it from `acquiredOn` (rule 2). It is stored with a fingerprint over what was classified; while an `ACTIVE` record's
 * fingerprint equals the current one, the item carries the informative `LATER_ITEM_CLASSIFIED` in place of
 * `LATER_ITEM_TO_VERIFY` (rule 3). It changes no figure and no rule parameter (rules 5 and 7), and it ends the flag only
 * for an item DE computes as acquisition cost from `acquiredOn`: never after exhaustion or with `R` not computable (rule 4).
 */

/** Rule 2: the one classification the record adds; another value needs a specification of its own. */
export const LATER_ITEM_CLASSIFICATIONS = ['ACQUISITION_COST'] as const;
export type LaterItemClassificationKind = (typeof LATER_ITEM_CLASSIFICATIONS)[number];

/** Rule 2: `reason` and each source reference 1–500 characters; at most 20 source references, as the asset's. */
export const MAX_LATER_ITEM_CLASSIFICATION_TEXT = 500;
export const MAX_LATER_ITEM_CLASSIFICATION_REFERENCES = 20;

export interface LaterItemClassification {
  readonly id: string;
  readonly mreRealmId: string;
  readonly assetId: string;
  readonly item: ItemRef;
  readonly classification: LaterItemClassificationKind;
  readonly reason: string;
  readonly sourceReferences: readonly string[];
  readonly fingerprint: string;
  readonly classifiedAt: Date;
  readonly classifiedBy: string;
  readonly status: 'ACTIVE' | 'WITHDRAWN';
  readonly withdrawnAt: Date | null;
  readonly withdrawnBy: string | null;
  readonly withdrawReason: string | null;
  readonly version: number;
}

/** What the fingerprint covers (rule 2): the link with its role, the item's date, performance, amount and tax classification, and `acquiredOn`. */
export interface LaterItemClassificationInputs {
  readonly link: ItemLink;
  readonly item: Pick<CapitalizedItem, 'date' | 'dateSource' | 'performance' | 'lineAmount' | 'classificationId'>;
  readonly acquiredOn: BusinessDate;
}

/**
 * The canonical text the fingerprint hashes (SHA-256 by the `Fingerprinter` port, in infrastructure; as VC-X-147's).
 * Order-stable: `canonicalJson` sorts the keys. `taxClassificationId` is the item's tax classification (§56), named so
 * to keep it apart from the record's own id.
 */
export function laterItemClassificationText(inputs: LaterItemClassificationInputs): string {
  const { link, item, acquiredOn } = inputs;
  return canonicalJson({
    link: { sourceType: link.sourceType, sourceId: link.sourceId, sourcePosition: link.sourcePosition, role: link.role },
    item: {
      date: item.date,
      dateSource: item.dateSource,
      performance: item.performance === undefined || item.performance === null ? null : { from: item.performance.from, until: item.performance.until },
      lineAmount: item.lineAmount,
      taxClassificationId: item.classificationId,
    },
    acquiredOn,
  });
}

/**
 * What the schedule reads per linked item of the asset (set by the source, §59A's snapshot): the current fingerprint
 * and the `ACTIVE` records of this asset for this item, newest first. Absent: no `ACTIVE` record.
 */
export interface LaterItemClassificationRead extends ItemRef {
  readonly currentFingerprint: string;
  readonly active: readonly { readonly id: string; readonly fingerprint: string }[];
}

/**
 * Rule 3: `CLASSIFIED` (an `ACTIVE` record matches; edge case 8: any of them), `CHANGED` (`ACTIVE` records exist, none
 * matches; the newest named) or `NONE` (none `ACTIVE`: never, or withdrawn).
 */
export type LaterItemClassificationState =
  | { readonly kind: 'CLASSIFIED'; readonly laterItemClassificationId: string }
  | { readonly kind: 'CHANGED'; readonly laterItemClassificationId: string }
  | { readonly kind: 'NONE' };

export function laterItemClassificationStateOf(reads: readonly LaterItemClassificationRead[], ref: ItemRef): LaterItemClassificationState {
  const read = reads.find((r) => sameItem(r, ref));
  if (read === undefined) return { kind: 'NONE' };
  const matching = read.active.find((c) => c.fingerprint === read.currentFingerprint);
  if (matching !== undefined) return { kind: 'CLASSIFIED', laterItemClassificationId: matching.id };
  const newest = read.active[0];
  return newest === undefined ? { kind: 'NONE' } : { kind: 'CHANGED', laterItemClassificationId: newest.id };
}

export type RecordLaterItemClassificationOutcome =
  | { readonly kind: 'CREATED'; readonly record: LaterItemClassification; readonly replayed: boolean }
  | { readonly kind: 'UNCHANGED'; readonly record: LaterItemClassification; readonly replayed: boolean }
  | { readonly kind: 'ASSET_NOT_FOUND' }
  | { readonly kind: 'ITEM_NOT_LINKED'; readonly item: ItemRef }
  | { readonly kind: 'NOT_A_LATER_ITEM'; readonly item: ItemRef; readonly date: BusinessDate | null; readonly acquiredOn: BusinessDate | null }
  | { readonly kind: 'ITEM_IS_ADDITION'; readonly item: ItemRef }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' };

export type WithdrawLaterItemClassificationOutcome =
  | { readonly kind: 'WITHDRAWN'; readonly record: LaterItemClassification }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'VERSION_CONFLICT'; readonly currentVersion: number };

/** Persistence port, implemented in infrastructure/postgres; scoped to the Realm. */
export interface LaterItemClassificationRepository {
  /**
   * One READ COMMITTED transaction: claims the key, writes the PropertyReference row and locks the asset (the lock order
   * of the asset's writers, §59), reads the asset's link and the item, checks rule 2's refusals, computes the fingerprint,
   * and inserts the record and its AuditRecord, unless an `ACTIVE` one of the same fingerprint exists (`UNCHANGED`).
   */
  record(input: {
    readonly assetId: string;
    readonly mreRealmId: string;
    readonly actor: AuditActor;
    readonly item: ItemRef;
    readonly classification: LaterItemClassificationKind;
    readonly reason: string;
    readonly sourceReferences: readonly string[];
    readonly idempotency?: { readonly key: string; readonly fingerprint: string };
  }): Promise<RecordLaterItemClassificationOutcome>;
  withdraw(input: {
    readonly assetId: string;
    readonly laterItemClassificationId: string;
    readonly mreRealmId: string;
    readonly actor: AuditActor;
    readonly reason: string;
    readonly expectedVersions?: readonly number[];
  }): Promise<WithdrawLaterItemClassificationOutcome>;
  /** The asset's records, newest first; `undefined` for an unknown or foreign asset. */
  list(assetId: string, mreRealmId: string): Promise<readonly LaterItemClassification[] | undefined>;
}
