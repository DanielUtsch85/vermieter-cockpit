import type { AuditActor } from '../../shared/index.js';

/**
 * The open task „Mietplan in MRE prüfen“ (api-design.md §37.13 rule 7 step 9; Entscheidung des Projektinhabers,
 * 2026-12-16, option 1): its shape and the store port. Ids, terms and times only: no name, no amount.
 */

/** One Tenant's open task: its newest drift record. */
export interface MreLeaseDrift {
  readonly mreRealmId: string;
  readonly mreTenantId: string;
  /** The newest drift record's id; „geprüft“ names it. */
  readonly auditRecordId: string;
  /** The terms that drifted, as the record holds them (`YYYYMMDDHH`). */
  readonly terms: readonly string[];
  readonly driftAt: string;
}

export interface MreLeaseDriftPage {
  readonly items: readonly MreLeaseDrift[];
  readonly total: number;
}

/** The answer of „geprüft“; a replay answers the recorded one. */
export interface MreLeaseDriftCheckResult {
  readonly mreTenantId: string;
  readonly checkedAuditRecordId: string;
  /** False when the drift was already checked: nothing was written (a no-op). */
  readonly recorded: boolean;
}

export type MreLeaseDriftCheckOutcome =
  | { readonly kind: 'CHECKED'; readonly result: MreLeaseDriftCheckResult }
  | { readonly kind: 'REPLAY'; readonly result: MreLeaseDriftCheckResult }
  | { readonly kind: 'CONFLICT' }
  /** The id is no drift record of this Tenant in the Realm. */
  | { readonly kind: 'NOT_FOUND' }
  /** A newer drift of the Tenant is open: the one named is not the one to check. */
  | { readonly kind: 'SUPERSEDED'; readonly current: MreLeaseDrift };

export interface MreLeaseDriftStore {
  list(mreRealmId: string, filter: { readonly mreTenantId?: string; readonly page: number; readonly pageSize: number }): Promise<MreLeaseDriftPage>;
  check(input: {
    readonly mreRealmId: string;
    readonly mreTenantId: string;
    readonly auditRecordId: string;
    readonly key: string;
    readonly fingerprint: string;
    readonly actor: AuditActor;
  }): Promise<MreLeaseDriftCheckOutcome>;
}
