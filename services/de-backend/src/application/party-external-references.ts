import type {
  ClaimOutcome,
  ExternalReferencePage,
  ExternalReferenceResult,
  ExternalReferenceStatus,
  PartyExternalReference,
  PartyExternalReferenceRepository,
} from '../domains/party/index.js';
import { AccessError, type RealmPrincipal } from './access.js';
import { ConcurrentUpdateError } from './errors.js';

/**
 * External references of a Party (api-design.md §20.1, backlog VC-2-02): an MRE Tenant linked to a Party of the
 * caller's Realm. Input arrives validated from the API boundary (`externalId` a 24-hex MRE `_id`).
 *
 * A refusal is a value (VC-X-142, #624 step 2, external references area): each command and the read answer an
 * `ExternalReferenceResult`, the `ExternalReferenceRefusal` exactly as the domain plan, the repository or this file made
 * it; no error class per reason, no HTTP here (`api/error-answers/party-external-references.ts`). Still thrown: another
 * Realm in the body (`AccessError`), a claim that lost every attempt (`ConcurrentUpdateError`) and the MRE lookup's
 * faults.
 */

/**
 * Whether an MRE Tenant exists in a Realm, asked with the caller's own MRE credentials (so MRE enforces Realm
 * isolation). Throws AccessError when MRE refuses the caller and MreUnavailableError when MRE cannot be asked.
 */
export type MreTenantLookup = (authorizationHeader: string, mreRealmId: string, mreTenantId: string) => Promise<boolean>;

/**
 * The MRE Tenant is not listed in the Realm (→ 404). Not thrown by this file any more (it returns
 * `MRE_TENANT_NOT_FOUND`); kept for the other paths that name an MRE Tenant (security deposits, the lease edit).
 */
export class MreTenantNotFoundError extends Error {
  override readonly name = 'MreTenantNotFoundError';

  constructor(readonly externalId: string) {
    super(`MRE Tenant ${externalId} not found in the Realm`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

export interface CreateExternalReferenceInput {
  readonly principal: RealmPrincipal;
  /** The caller's `Authorization` header, forwarded to MRE for the lookup. */
  readonly authorizationHeader: string;
  readonly partyId: string;
  readonly mreRealmId: string;
  readonly externalId: string;
}

export type CreateExternalReference = (
  input: CreateExternalReferenceInput,
) => Promise<ExternalReferenceResult<{ readonly reference: PartyExternalReference; readonly created: boolean }>>;

export function createExternalReference(deps: {
  readonly repository: PartyExternalReferenceRepository;
  readonly lookupMreTenant: MreTenantLookup;
}): CreateExternalReference {
  return async ({ principal, authorizationHeader, partyId, mreRealmId, externalId }) => {
    // As §23.1: the body names the verified Realm, never another one the caller guesses.
    if (mreRealmId !== principal.mreRealmId) throw new AccessError('FORBIDDEN', 'mreRealmId does not match the verified Realm');
    const key = { system: 'MRE', mreRealmId, entityType: 'tenant', externalId } as const;
    const settle = (outcome: ClaimOutcome): ExternalReferenceResult<{ readonly reference: PartyExternalReference; readonly created: boolean }> => {
      switch (outcome.kind) {
        case 'CREATED':
          return { ok: true, value: { reference: outcome.reference, created: true } };
        case 'EXISTING':
          return { ok: true, value: { reference: outcome.reference, created: false } };
        case 'REFUSED':
          return { ok: false, refusal: outcome.refusal };
        case 'CONTENDED':
          // Thrown after the claim's transaction committed without writing, as before: a retry signal, not a refusal.
          throw new ConcurrentUpdateError(`external reference ${externalId}: claimed and ended concurrently on every attempt`);
      }
    };
    // Steps 1–4 from DE alone, so a repeat or a refusal never asks MRE (§20.1).
    const check = await deps.repository.checkClaim(partyId, key);
    if (check.kind !== 'CLAIM') return settle(check);
    if (!(await deps.lookupMreTenant(authorizationHeader, mreRealmId, externalId))) {
      return { ok: false, refusal: { reason: 'MRE_TENANT_NOT_FOUND', details: { externalId } } };
    }
    // MRE was read outside any lock; the claim re-checks steps 1–4 under the Party's lock.
    return settle(await deps.repository.claim(partyId, key, actorOf(principal)));
  };
}

export type EndExternalReference = (input: {
  readonly principal: RealmPrincipal;
  readonly partyId: string;
  readonly externalReferenceId: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<ExternalReferenceResult<{ readonly reference: PartyExternalReference; readonly changed: boolean }>>;

export function endExternalReference(deps: { readonly repository: PartyExternalReferenceRepository; readonly now?: () => Date }): EndExternalReference {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, partyId, externalReferenceId, expectedVersions }) => {
    const outcome = await deps.repository.end(partyId, externalReferenceId, principal.mreRealmId, now(), actorOf(principal), expectedVersions);
    return outcome.kind === 'ENDED' ? { ok: true, value: { reference: outcome.reference, changed: outcome.changed } } : { ok: false, refusal: outcome.refusal };
  };
}

export type ListExternalReferences = (input: {
  readonly principal: RealmPrincipal;
  readonly partyId: string;
  readonly filter: { readonly status?: ExternalReferenceStatus };
  readonly page: { readonly page: number; readonly pageSize: number };
}) => Promise<ExternalReferenceResult<ExternalReferencePage>>;

export function listExternalReferences(deps: { readonly repository: PartyExternalReferenceRepository }): ListExternalReferences {
  return async ({ principal, partyId, filter, page }) => {
    const result = await deps.repository.list(partyId, principal.mreRealmId, filter, page);
    // Unknown and other-Realm Parties look the same, so existence does not leak.
    if (result === undefined) return { ok: false, refusal: { reason: 'PARTY_NOT_FOUND', details: { partyId } } };
    return { ok: true, value: result };
  };
}
