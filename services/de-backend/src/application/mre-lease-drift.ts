import type { MreLeaseDrift, MreLeaseDriftCheckResult, MreLeaseDriftPage, MreLeaseDriftStore } from '../domains/rental-contract-reference/index.js';
import { canonicalJson, type Fingerprinter } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError } from './errors.js';

/**
 * The open task „Mietplan in MRE prüfen“ (api-design.md §37.13 rule 7 step 9, question 8; Entscheidung des
 * Projektinhabers, 2026-12-16, option 1): derived from the AuditRecords alone, no table. A Tenant's task is open while its
 * newest `MRE_LEASE_AMEND_DRIFT` record is newer than its newest `MRE_LEASE_DRIFT_CHECKED` record; „geprüft“ writes such
 * a record. Ids, terms and times only: no name, no amount (rule 3, question 9).
 */

/** The id named is no drift record of this Tenant in the Realm (→ 404). */
export class MreLeaseDriftNotFoundError extends Error {
  override readonly name = 'MreLeaseDriftNotFoundError';

  constructor(readonly auditRecordId: string) {
    super('No drift record of this Tenant has this id');
  }
}

/** A newer drift of the Tenant is open (→ 409 with the current one). */
export class MreLeaseDriftSupersededError extends Error {
  override readonly name = 'MreLeaseDriftSupersededError';

  constructor(readonly current: MreLeaseDrift) {
    super('A newer drift of this Tenant is open');
  }
}

export type ListMreLeaseDrifts = (input: {
  readonly principal: RealmPrincipal;
  readonly mreTenantId?: string;
  readonly page: number;
  readonly pageSize: number;
}) => Promise<MreLeaseDriftPage>;

export type CheckMreLeaseDrift = (input: {
  readonly principal: RealmPrincipal;
  readonly mreTenantId: string;
  readonly auditRecordId: string;
  readonly idempotencyKey: string;
}) => Promise<{ readonly result: MreLeaseDriftCheckResult; readonly replayed: boolean }>;

export function listMreLeaseDrifts(store: MreLeaseDriftStore): ListMreLeaseDrifts {
  return ({ principal, mreTenantId, page, pageSize }) =>
    store.list(principal.mreRealmId, { ...(mreTenantId === undefined ? {} : { mreTenantId }), page, pageSize });
}

export function checkMreLeaseDrift(store: MreLeaseDriftStore, fingerprinter: Fingerprinter): CheckMreLeaseDrift {
  return async ({ principal, mreTenantId, auditRecordId, idempotencyKey }) => {
    const fingerprint = fingerprinter.sha256Hex(canonicalJson({ mreTenantId, auditRecordId }));
    const outcome = await store.check({
      mreRealmId: principal.mreRealmId,
      mreTenantId,
      auditRecordId,
      key: idempotencyKey,
      fingerprint,
      actor: { actorType: 'USER', actorId: principal.email },
    });
    switch (outcome.kind) {
      case 'CHECKED':
        return { result: outcome.result, replayed: false };
      case 'REPLAY':
        return { result: outcome.result, replayed: true };
      case 'CONFLICT':
        throw new IdempotencyKeyConflictError('The Idempotency-Key was used with another request');
      case 'NOT_FOUND':
        throw new MreLeaseDriftNotFoundError(auditRecordId);
      case 'SUPERSEDED':
        throw new MreLeaseDriftSupersededError(outcome.current);
    }
  };
}
