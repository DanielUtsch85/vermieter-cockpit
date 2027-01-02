import {
  createFingerprint,
  fieldsNotAllowed,
  type Party,
  type PartyChanges,
  type PartyData,
  type PartyFilter,
  type PartyPage,
  type PartyRefused,
  type PartyRepository,
  type PartyResult,
  type PartyType,
  type PartyWithUses,
} from '../domains/party/index.js';
import type { RealmPrincipal } from './access.js';

/**
 * Party commands and reads (api-design.md §19.1, backlog VC-2-01), in the caller's verified Realm. Input arrives
 * validated and normalized from the API boundary (trimmed; empty optional strings are null).
 *
 * A refusal is a value (VC-X-142, #624 step 2, Party area): each command and the read answer a `PartyResult`, the
 * `PartyRefusal` exactly as the domain plan, this file's type check or the repository made it; no error class per
 * reason, no HTTP here (`api/error-answers/parties.ts`).
 */

/**
 * The Party is unknown or of another Realm (→ 404). Not thrown by this file's commands any more (they return a
 * `PartyRefusal`); kept for the other paths that name a Party (ownerships, loans' borrower changes, WEGs, …).
 */
export class PartyNotFoundError extends Error {
  override readonly name = 'PartyNotFoundError';

  constructor(readonly partyId: string) {
    super(`Party ${partyId} not found`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

/** A repository outcome as the command's result: the refusal unchanged, or `value` of the written outcome. */
function resultOf<O extends { readonly kind: string }, T>(outcome: O | PartyRefused, value: (outcome: O) => T): PartyResult<T> {
  return outcome.kind === 'REFUSED' ? { ok: false, refusal: (outcome as PartyRefused).refusal } : { ok: true, value: value(outcome as O) };
}

export interface CreatePartyInput extends PartyData {
  readonly principal: RealmPrincipal;
  readonly partyType: PartyType;
  readonly idempotencyKey?: string;
}

export type CreateParty = (input: CreatePartyInput) => Promise<PartyResult<{ readonly party: Party; readonly replayed: boolean }>>;

export function createParty(deps: { readonly repository: PartyRepository }): CreateParty {
  return async ({ principal, idempotencyKey, ...fields }) => {
    const notAllowed = fieldsNotAllowed(fields.partyType, fields);
    // Before the repository: no transaction is opened for it.
    if (notAllowed.length > 0) return { ok: false, refusal: { reason: 'NOT_ALLOWED_FOR_TYPE', details: { partyType: fields.partyType, fields: notAllowed } } };
    const party = { mreRealmId: principal.mreRealmId, ...fields };
    const outcome = await deps.repository.create(
      party,
      actorOf(principal),
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: createFingerprint(party) },
    );
    return resultOf(outcome, (written) => ({ party: written.party, replayed: written.kind === 'REPLAYED' }));
  };
}

export type GetParty = (input: { readonly principal: RealmPrincipal; readonly partyId: string }) => Promise<PartyResult<PartyWithUses>>;

/** One Party with its `uses` (§19.2 rule 1). */
export function getParty(deps: { readonly repository: PartyRepository }): GetParty {
  return async ({ principal, partyId }) => {
    const party = await deps.repository.findWithUses(partyId, principal.mreRealmId);
    // Unknown and other-Realm Parties look the same, so existence does not leak.
    if (party === undefined) return { ok: false, refusal: { reason: 'PARTY_NOT_FOUND', details: { partyId } } };
    return { ok: true, value: party };
  };
}

export type ListParties = (input: {
  readonly principal: RealmPrincipal;
  readonly filter: PartyFilter;
  readonly page: { readonly page: number; readonly pageSize: number };
}) => Promise<PartyPage>;

export function listParties(deps: { readonly repository: PartyRepository }): ListParties {
  return ({ principal, filter, page }) => deps.repository.list(principal.mreRealmId, filter, page);
}

/** The written (or unchanged) Party of amend and deactivate. */
export type PartyChange = PartyResult<{ readonly party: Party; readonly changed: boolean }>;

export type AmendParty = (input: {
  readonly principal: RealmPrincipal;
  readonly partyId: string;
  readonly changes: PartyChanges;
  readonly expectedVersions?: readonly number[];
}) => Promise<PartyChange>;

export function amendParty(deps: { readonly repository: PartyRepository }): AmendParty {
  return async ({ principal, partyId, changes, expectedVersions }) => {
    const outcome = await deps.repository.amend(partyId, principal.mreRealmId, changes, actorOf(principal), expectedVersions);
    return resultOf(outcome, ({ party, changed }) => ({ party, changed }));
  };
}

export type DeactivateParty = (input: {
  readonly principal: RealmPrincipal;
  readonly partyId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<PartyChange>;

export function deactivateParty(deps: { readonly repository: PartyRepository; readonly now?: () => Date }): DeactivateParty {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, partyId, reason, expectedVersions }) => {
    const outcome = await deps.repository.deactivate(partyId, principal.mreRealmId, reason, now(), actorOf(principal), expectedVersions);
    return resultOf(outcome, ({ party, changed }) => ({ party, changed }));
  };
}
