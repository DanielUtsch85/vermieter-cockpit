import type { AuditActor } from '../../shared/index.js';

/**
 * The port of sending one rent notice through MRE (api-design.md §37.12 rule 4, VC-X-100 code PR (4)): the request, the
 * recorded result and the claim store, implemented in infrastructure/postgres. The use case is application/
 * mre-rent-notice-send.ts.
 */

/** The four templates MRE sends for a rent term (rule 4). */
export const RENT_NOTICE_DOCUMENTS = ['rentcall', 'rentcall_reminder', 'rentcall_last_reminder', 'invoice'] as const;

export type MreNoticeDocumentName = (typeof RENT_NOTICE_DOCUMENTS)[number];

/** The command's scope in the idempotency store (rule 4). */
export const RENT_NOTICE_SEND_SCOPE = 'mre-rent-notice.send';

export type RentNoticeOutcome = 'SENT' | 'NOT_SENT' | 'NOT_RECORDED' | 'UNKNOWN';

/** The answer of rule 4: `sentAt` is when the command handled the sending, whatever its outcome. */
export interface RentNoticeSendAnswer {
  readonly mreTenantId: string;
  readonly term: string;
  readonly document: MreNoticeDocumentName;
  readonly sentAt: string;
  readonly outcome: RentNoticeOutcome;
}

/**
 * What the claim's row holds once the command is done: the answer, or MRE's failure (`502 MRE_SEND_FAILED`, recorded so
 * that a replay with the same key never sends again).
 */
export type RentNoticeSendResult = { readonly kind: 'ANSWER'; readonly answer: RentNoticeSendAnswer } | { readonly kind: 'MRE_SEND_FAILED' };

/** The input of one sending; the fingerprint is taken over it. */
export interface RentNoticeSendRequest {
  readonly mreTenantId: string;
  readonly term: string;
  readonly document: MreNoticeDocumentName;
}

export type RentNoticeClaim =
  /** A new claim: the row of the key with no result; its `created_at` starts the lease. */
  | { readonly kind: 'CLAIMED' }
  /** The key's recorded result (replay, nothing sent). */
  | { readonly kind: 'REPLAY'; readonly result: RentNoticeSendResult }
  /** The key with another body. */
  | { readonly kind: 'CONFLICT' }
  /** A live claim of this key, or of another key with the same fingerprint in the Realm. */
  | { readonly kind: 'IN_PROGRESS' }
  /** The key's claim expired without a result: `UNKNOWN` is recorded under it now and answered; nothing is sent. */
  | { readonly kind: 'EXPIRED'; readonly result: RentNoticeSendResult };

export interface RentNoticeSendStore {
  /**
   * In one short transaction under `pg_advisory_xact_lock` on (Realm, scope, fingerprint): the key's row, then every
   * live claim of the fingerprint, then the claim itself. `unknown` is the result written when the key's own claim has
   * expired.
   */
  claim(input: {
    readonly mreRealmId: string;
    readonly key: string;
    readonly fingerprint: string;
    readonly request: RentNoticeSendRequest;
    readonly leaseMs: number;
    readonly unknown: RentNoticeSendResult;
    readonly actor: AuditActor;
  }): Promise<RentNoticeClaim>;

  /**
   * Writes the result into the claimed row, only while it has none, with the AuditRecord in the same transaction. `LATE`:
   * the row had a result already (the lease ran out and a retry wrote `UNKNOWN`); the AuditRecord is written all the
   * same, with `lateResult: true`.
   */
  record(input: {
    readonly mreRealmId: string;
    readonly key: string;
    readonly request: RentNoticeSendRequest;
    readonly result: RentNoticeSendResult;
    readonly actor: AuditActor;
  }): Promise<'RECORDED' | 'LATE'>;

  /** Deletes the key's claim while it has no result: nothing was sent, so the key is free again. */
  release(input: { readonly mreRealmId: string; readonly key: string }): Promise<void>;
}
