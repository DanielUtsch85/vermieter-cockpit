import type { AuditActor, Fingerprinter } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError } from './errors.js';
import type { MreRentTermReader, MreRentTermView } from './rent-reconciliations.js';

/**
 * Sending one rent notice through MRE (api-design.md §37.12 rule 4, VC-X-100 code PR (4)): the DE backend's own switch,
 * a claim before the MRE call because an e-mail is not idempotent, the read before, `POST /emails` for one Tenant and
 * one term, the verify read after, and the result recorded under the claim. No database transaction is open during an
 * MRE call. Nothing of the Tenant but the MRE id reaches the DE backend's answer, log or AuditRecord.
 */

export { RENT_NOTICE_DOCUMENTS, RENT_NOTICE_SEND_SCOPE } from '../domains/rent-reconciliation/index.js';
export type {
  MreNoticeDocumentName,
  RentNoticeClaim,
  RentNoticeOutcome,
  RentNoticeSendAnswer,
  RentNoticeSendRequest,
  RentNoticeSendResult,
  RentNoticeSendStore,
} from '../domains/rent-reconciliation/index.js';
import type {
  MreNoticeDocumentName,
  RentNoticeOutcome,
  RentNoticeSendAnswer,
  RentNoticeSendRequest,
  RentNoticeSendResult,
  RentNoticeSendStore,
} from '../domains/rent-reconciliation/index.js';

/**
 * `POST /emails` for one Tenant and one term with the caller's own MRE credentials. Throws AccessError when MRE refuses
 * the caller; every other outcome is a result.
 */
export type MreNoticeSender = (
  authorizationHeader: string,
  mreRealmId: string,
  mreTenantId: string,
  term: string,
  document: MreNoticeDocumentName,
) => Promise<{ readonly kind: 'SENT' } | { readonly kind: 'NOT_SENT' } | { readonly kind: 'FAILED' } | { readonly kind: 'NO_ANSWER' }>;

/** `DE_ALLOW_SENDING_EMAILS` is not `true` (→ 409 SENDING_DISABLED, before any claim or MRE call). */
export class SendingDisabledError extends Error {
  override readonly name = 'SendingDisabledError';

  constructor() {
    super('Sending e-mails is switched off in this installation');
  }
}

/** A live claim of the same key or the same notice (→ 409 SEND_IN_PROGRESS); nothing sent. */
export class SendInProgressError extends Error {
  override readonly name = 'SendInProgressError';

  constructor() {
    super('This notice is being sent right now');
  }
}

/** MRE answered the sending with a failure (→ 502 MRE_SEND_FAILED, recorded under the key). */
export class MreSendFailedError extends Error {
  override readonly name = 'MreSendFailedError';

  constructor() {
    super('MRE could not send the e-mail');
  }
}

/** MRE does not know the term of this Tenant in the Realm (→ 404 before any MRE write). */
export class RentNoticeTermNotFoundError extends Error {
  override readonly name = 'RentNoticeTermNotFoundError';

  constructor(
    readonly mreTenantId: string,
    readonly term: string,
  ) {
    super(`MRE does not know term ${term} of Tenant ${mreTenantId} in this Realm`);
  }
}

/** The fingerprint of rule 4: the normalized body (Tenant, term, document), never anything of the Tenant's data. */
export function rentNoticeFingerprint(request: RentNoticeSendRequest, fingerprinter: Fingerprinter): string {
  return fingerprinter.sha256Hex(JSON.stringify([request.mreTenantId, request.term, request.document]));
}

/** How many sendings of `document` MRE recorded for the term. */
const countOf = (term: MreRentTermView, document: MreNoticeDocumentName) => term.notices.filter((notice) => notice.document === document).length;

export type SendRentNotice = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly idempotencyKey: string;
  readonly request: RentNoticeSendRequest;
}) => Promise<RentNoticeSendAnswer & { readonly replayed: boolean }>;

export type ReadRentNoticeSending = () => Promise<{ readonly enabled: boolean }>;

/** Question 7: whether the DE backend's switch is on, so the cockpit shows „Senden …“ or the text for off. */
export function readRentNoticeSending(deps: { readonly enabled: boolean }): ReadRentNoticeSending {
  return () => Promise.resolve({ enabled: deps.enabled });
}

/**
 * Rule 4. The lease is 4 × the MRE timeout: the read, `POST /emails` and the verify read, each bounded by the timeout,
 * plus one as margin, so a retry finds an expired claim only when this request is inside none of its MRE calls.
 */
export function sendRentNotice(deps: {
  readonly enabled: boolean;
  readonly store: RentNoticeSendStore;
  readonly readTerm: MreRentTermReader;
  readonly send: MreNoticeSender;
  readonly fingerprinter: Fingerprinter;
  readonly mreTimeoutMs: number;
  readonly now?: () => Date;
}): SendRentNotice {
  const now = deps.now ?? (() => new Date());
  const leaseMs = 4 * deps.mreTimeoutMs;
  return async ({ principal, authorizationHeader, idempotencyKey, request }) => {
    // The switch first: no claim, no MRE call.
    if (!deps.enabled) throw new SendingDisabledError();

    const realm = principal.mreRealmId;
    const actor: AuditActor = { actorType: 'USER', actorId: principal.email };
    const answerOf = (outcome: RentNoticeOutcome, at: Date): RentNoticeSendResult => ({
      kind: 'ANSWER',
      answer: { mreTenantId: request.mreTenantId, term: request.term, document: request.document, sentAt: at.toISOString(), outcome },
    });
    const respond = (result: RentNoticeSendResult, replayed: boolean) => {
      if (result.kind === 'MRE_SEND_FAILED') throw new MreSendFailedError();
      return { ...result.answer, replayed };
    };

    const claim = await deps.store.claim({
      mreRealmId: realm,
      key: idempotencyKey,
      fingerprint: rentNoticeFingerprint(request, deps.fingerprinter),
      request,
      leaseMs,
      unknown: answerOf('UNKNOWN', now()),
      actor,
    });
    if (claim.kind === 'CONFLICT') throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
    if (claim.kind === 'IN_PROGRESS') throw new SendInProgressError();
    if (claim.kind === 'REPLAY') return respond(claim.result, true);
    if (claim.kind === 'EXPIRED') return respond(claim.result, false);

    // Recorded under the claim; a late write still answers the real result (rule 4, "a late first request").
    const finish = async (result: RentNoticeSendResult) => {
      await deps.store.record({ mreRealmId: realm, key: idempotencyKey, request, result, actor });
      return respond(result, false);
    };

    // Read before write, then send. Until MRE has the request nothing can have been sent: a failure (an unknown term, MRE
    // unreachable, MRE refusing the caller) releases the claim, so the key is free again and is never answered UNKNOWN.
    const release = () => deps.store.release({ mreRealmId: realm, key: idempotencyKey });
    let before: MreRentTermView | undefined;
    try {
      before = await deps.readTerm(authorizationHeader, realm, request.mreTenantId, request.term);
    } catch (error) {
      await release();
      throw error;
    }
    if (before === undefined) {
      await release();
      throw new RentNoticeTermNotFoundError(request.mreTenantId, request.term);
    }

    const sentAt = now();
    let sent: Awaited<ReturnType<MreNoticeSender>>;
    try {
      sent = await deps.send(authorizationHeader, realm, request.mreTenantId, request.term, request.document);
    } catch (error) {
      // MRE refused the caller (401, 403, a Realm not theirs): nothing was sent.
      await release();
      throw error;
    }
    if (sent.kind === 'NOT_SENT') return finish(answerOf('NOT_SENT', sentAt));

    // SENT, MRE's failure or no answer: verify by reading the term again. A failure is verified too: MRE's emailer sends
    // to every contact address with Promise.all and records each mail at once, so one address refused after another was
    // sent answers 500 or an error entry although a mail left (review on #493).
    let after: MreRentTermView | undefined;
    try {
      after = await deps.readTerm(authorizationHeader, realm, request.mreTenantId, request.term);
    } catch {
      // A mail may have left: whatever the verify read throws, the answer says what DE knows.
      after = undefined;
    }
    const recorded = after !== undefined && countOf(after, request.document) > countOf(before, request.document);
    if (sent.kind === 'FAILED') {
      // Only an unchanged count proves nothing left; a new sending or an unreadable term is UNKNOWN, never „not sent“.
      return finish(after !== undefined && !recorded ? { kind: 'MRE_SEND_FAILED' } : answerOf('UNKNOWN', sentAt));
    }
    if (recorded) return finish(answerOf('SENT', sentAt));
    return finish(answerOf(sent.kind === 'SENT' ? 'NOT_RECORDED' : 'UNKNOWN', sentAt));
  };
}
