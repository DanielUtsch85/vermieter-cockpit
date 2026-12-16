import {
  MRE_LEASE_ETAG,
  applyChange,
  driftedTerms,
  editabilityOf,
  effectiveMonthOf,
  holdsChange,
  leaseChangeFingerprint,
  mreLeaseETag,
  refuseChange,
  type AffectedTerms,
  type LeaseChange,
  type LeaseChangeRefusal,
  type LeaseEditability,
  type LeaseTermSnapshot,
  type MreLeaseAmendResult,
  type MreLeaseAmendStore,
  type MreTenantLease,
} from '../domains/rental-contract-reference/index.js';
import type { Fingerprinter } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, MreUnavailableError } from './errors.js';
import { MreWriteFailedError } from './mre-property-edit.js';
import { MreTenantNotFoundError } from './party-external-references.js';

/**
 * Editing an MRE Tenant's lease through the DE backend (api-design.md §37.13, VC-X-103): the read state with its `ETag`
 * (rule 4) and the amend command (rule 7). Every MRE call carries the caller's own token and Realm; the browser never
 * writes to MRE. The Tenant's list record passes through as an opaque value for the one PATCH (rule 3) and is dropped
 * when the command ends: nothing of it is cached, recorded, logged or answered.
 */

/** The lease and its list record (opaque here: only the MRE client builds the body from it). */
export interface LeaseRead {
  readonly lease: MreTenantLease;
  readonly record: unknown;
}

/** One Tenant's lease from the Realm's list; undefined when not listed. Throws AccessError / MreUnavailableError. */
export type MreLeaseReader = (authorizationHeader: string, mreRealmId: string, mreTenantId: string) => Promise<LeaseRead | undefined>;
/** The Tenant's terms with due amounts and payments; undefined when MRE does not know the Tenant. */
export type MreLeaseTermsReader = (authorizationHeader: string, mreRealmId: string, mreTenantId: string) => Promise<readonly LeaseTermSnapshot[] | undefined>;
/** The PATCH of rule 6. Throws AccessError when MRE refuses the caller; every other outcome is a result. */
export type MreLeaseWriter = (
  authorizationHeader: string,
  mreRealmId: string,
  record: unknown,
  lease: MreTenantLease,
) => Promise<
  { readonly kind: 'ANSWERED'; readonly lease: MreTenantLease } | { readonly kind: 'NO_ANSWER' } | { readonly kind: 'REFUSED'; readonly status: number }
>;

/** DE's records of the Tenant's terms (rule 5 `TERMS_AFTER_END`, rule 7 step 7, `affectedTerms`). */
export interface TenantTermRecord {
  readonly mreRentTerm: string;
  readonly status: string;
  readonly mreWriteBackState: string;
  /** A write-back holds its lease right now (§37.4). */
  readonly writeBackRunning: boolean;
}
export type TenantTermRecords = (mreRealmId: string, mreTenantId: string) => Promise<readonly TenantTermRecord[]>;

/** `If-Match` named no tag equal to the state read (→ 412 VERSION_CONFLICT, rule 7 step 6). */
export class MreLeaseChangedError extends Error {
  override readonly name = 'MreLeaseChangedError';

  constructor(
    readonly currentETag: string,
    readonly current: MreTenantLease,
  ) {
    super('The MRE lease changed since the state given in If-Match');
  }
}

/** A precondition of rule 5 or an edge case refuses the change (→ 409 with the code). */
export class LeaseChangeRefusedError extends Error {
  override readonly name = 'LeaseChangeRefusedError';

  constructor(
    readonly refusal:
      LeaseChangeRefusal | { readonly code: 'TERMS_AFTER_END'; readonly terms: readonly string[] } | { readonly code: 'WRITE_BACK_IN_PROGRESS' },
  ) {
    super(`The lease change is not possible (${refusal.code})`);
  }
}

/** MRE refused the PATCH itself (`409` lost payments, `422`; edge case 11): never MRE's message text. */
export class MreLeaseRefusedError extends Error {
  override readonly name = 'MreLeaseRefusedError';

  constructor(
    readonly change: LeaseChange['change'],
    readonly mreStatus: number,
  ) {
    super(`MRE refused the lease change (${mreStatus})`);
  }
}

export interface MreLeaseState {
  readonly lease: MreTenantLease;
  readonly etag: string;
  readonly editable: LeaseEditability;
}

export type GetMreTenantLease = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly mreTenantId: string;
}) => Promise<MreLeaseState>;

/** Rule 4: the lease of one Tenant of the Realm, its `ETag` and `editable`. */
export function getMreTenantLease(deps: { readonly readLease: MreLeaseReader; readonly fingerprinter: Fingerprinter }): GetMreTenantLease {
  return async ({ principal, authorizationHeader, mreTenantId }) => {
    const read = await deps.readLease(authorizationHeader, principal.mreRealmId, mreTenantId);
    if (read === undefined) throw new MreTenantNotFoundError(mreTenantId);
    return { lease: read.lease, etag: mreLeaseETag(read.lease, deps.fingerprinter), editable: editabilityOf(read.lease) };
  };
}

export type AmendMreTenantLease = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  readonly mreTenantId: string;
  readonly idempotencyKey: string;
  readonly ifMatch: readonly string[];
  readonly change: LeaseChange;
}) => Promise<MreLeaseAmendResult & { readonly editable: LeaseEditability; readonly replayed: boolean }>;

/** A write-back's state that leaves a payment in MRE (§37.4, §37.5): not removed. */
const IN_MRE = new Set(['PENDING', 'WRITTEN', 'REMOVAL_REQUIRED', 'REMOVING', 'REMOVAL_FAILED']);
const isLiveMatch = (r: TenantTermRecord) => r.status === 'CONFIRMED' || r.status === 'SUGGESTED';

/**
 * Rule 7, steps 3 to 10: replay → read → no-op → `If-Match` → DE's preconditions → write → verify → record. No database
 * transaction is open during an MRE call, and nothing is claimed before it, as §37.11: a crash after the PATCH leaves no
 * key, and the retry finds the change in MRE (the no-op) and records that answer, so MRE sees one PATCH.
 */
export function amendMreTenantLease(deps: {
  readonly store: MreLeaseAmendStore;
  readonly readLease: MreLeaseReader;
  readonly readTerms: MreLeaseTermsReader;
  readonly writeLease: MreLeaseWriter;
  readonly termRecords: TenantTermRecords;
  readonly fingerprinter: Fingerprinter;
}): AmendMreTenantLease {
  return async ({ principal, authorizationHeader, mreTenantId, idempotencyKey, ifMatch, change }) => {
    const realm = principal.mreRealmId;
    const fingerprint = leaseChangeFingerprint(mreTenantId, change);
    const conflict = () => new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
    const etagOf = (lease: MreTenantLease) => mreLeaseETag(lease, deps.fingerprinter);

    // 3. Idempotent replay, without an MRE call.
    const seen = await deps.store.peek(realm, idempotencyKey, fingerprint);
    if (seen?.kind === 'CONFLICT') throw conflict();
    if (seen?.kind === 'REPLAY') return { ...seen.result, editable: editabilityOf(seen.result.lease), replayed: true };

    // 4. Read the lease and the terms.
    const read = await deps.readLease(authorizationHeader, realm, mreTenantId);
    if (read === undefined) throw new MreTenantNotFoundError(mreTenantId);
    const termsBefore = await deps.readTerms(authorizationHeader, realm, mreTenantId);
    if (termsBefore === undefined) throw new MreTenantNotFoundError(mreTenantId);
    const effectiveMonth = effectiveMonthOf(read.lease, change);

    const record = async (result: MreLeaseAmendResult, changed: boolean, drift: readonly string[]) => {
      const outcome = await deps.store.record({
        mreRealmId: realm,
        key: idempotencyKey,
        fingerprint,
        result,
        ...(changed
          ? {
              change: {
                kind: change.change,
                effectiveMonth,
                dates: datesOf(change),
                dueChanged: result.affectedTerms?.dueChanged ?? 0,
              },
            }
          : {}),
        ...(drift.length > 0 ? { drift: { terms: drift } } : {}),
        actor: { actorType: 'USER', actorId: principal.email },
      });
      if (outcome.kind === 'CONFLICT') throw conflict();
      if (outcome.kind === 'REPLAY') return { ...outcome.result, editable: editabilityOf(outcome.result.lease), replayed: true };
      return { ...result, editable: editabilityOf(result.lease), replayed: false };
    };

    // 5. No-op: the change is there already, whatever If-Match says (§16.1's 2xx exception).
    if (holdsChange(read.lease, change)) return record({ lease: read.lease, etag: etagOf(read.lease) }, false, []);

    // 6. If-Match against the state read.
    const current = etagOf(read.lease);
    if (!ifMatch.some((tag) => MRE_LEASE_ETAG.test(tag) && tag === current)) throw new MreLeaseChangedError(current, read.lease);

    // 7. Preconditions on the lease, then on DE's own records.
    const refusal = refuseChange(read.lease, change);
    if (refusal !== undefined) throw new LeaseChangeRefusedError(refusal);
    const records = await deps.termRecords(realm, mreTenantId);
    if (records.some((r) => r.writeBackRunning)) throw new LeaseChangeRefusedError({ code: 'WRITE_BACK_IN_PROGRESS' });
    if (change.change === 'TERMINATE') {
      const endMonth = change.terminationDate.slice(0, 7).replace('-', '');
      const after = [
        ...new Set(
          records.filter((r) => r.mreRentTerm.slice(0, 6) > endMonth && (isLiveMatch(r) || IN_MRE.has(r.mreWriteBackState))).map((r) => r.mreRentTerm),
        ),
      ].sort();
      if (after.length > 0) throw new LeaseChangeRefusedError({ code: 'TERMS_AFTER_END', terms: after });
    }

    // 8. Write.
    const built = applyChange(read.lease, change);
    const written = await deps.writeLease(authorizationHeader, realm, read.record, built);
    if (written.kind === 'REFUSED' && (written.status === 409 || written.status === 422)) throw new MreLeaseRefusedError(change.change, written.status);

    // 9. Verify: read the lease and the terms again; MRE's answer is not trusted alone.
    const reason = written.kind === 'NO_ANSWER' ? 'MRE_UNAVAILABLE' : written.kind === 'REFUSED' ? 'MRE_WRITE_REFUSED' : undefined;
    let again: LeaseRead | undefined;
    let termsAfter: readonly LeaseTermSnapshot[] | undefined;
    try {
      again = await deps.readLease(authorizationHeader, realm, mreTenantId);
      termsAfter = again === undefined ? undefined : await deps.readTerms(authorizationHeader, realm, mreTenantId);
    } catch (error) {
      if (error instanceof MreUnavailableError) throw new MreWriteFailedError(reason ?? 'MRE_UNAVAILABLE');
      throw error;
    }
    if (again === undefined || termsAfter === undefined || !holdsChange(again.lease, change)) throw new MreWriteFailedError(reason ?? 'MRE_WRITE_REFUSED');

    const drift = driftedTerms(change, effectiveMonth, termsBefore, termsAfter);
    const affectedTerms = affected(termsBefore, termsAfter, records);
    // 10. Record.
    return record({ lease: again.lease, etag: etagOf(again.lease), affectedTerms, ...(drift.length > 0 ? { driftedTerms: drift } : {}) }, true, drift);
  };
}

/** The change's dates for the AuditRecord (question 9): dates and months only, never an amount. */
function datesOf(change: LeaseChange): Record<string, string> {
  switch (change.change) {
    case 'TERMINATE':
      return { terminationDate: change.terminationDate };
    case 'EXTEND':
      return { endDate: change.endDate };
    case 'AMOUNTS_FROM':
      return { effectiveMonth: change.effectiveMonth };
  }
}

/** `affectedTerms`: the terms whose due amount changed (new and removed ones included), and of those how many DE matched and MRE holds a payment for. */
function affected(before: readonly LeaseTermSnapshot[], after: readonly LeaseTermSnapshot[], records: readonly TenantTermRecord[]): AffectedTerms {
  const a = new Map(after.map((t) => [t.term, t]));
  const b = new Map(before.map((t) => [t.term, t]));
  const changed = new Set<string>();
  for (const [term, t] of b) if (a.get(term)?.grandTotal !== t.grandTotal) changed.add(term);
  for (const term of a.keys()) if (!b.has(term)) changed.add(term);
  const matched = new Set(records.filter((r) => isLiveMatch(r) || IN_MRE.has(r.mreWriteBackState)).map((r) => r.mreRentTerm));
  let withDeMatch = 0;
  let withMrePayment = 0;
  for (const term of changed) {
    if (matched.has(term)) withDeMatch++;
    if ((b.get(term)?.payments.length ?? 0) > 0 || (a.get(term)?.payments.length ?? 0) > 0) withMrePayment++;
  }
  return { dueChanged: changed.size, withDeMatch, withMrePayment };
}
