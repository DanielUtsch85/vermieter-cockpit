import type { RentReturnHints, ReturnHint } from '../domains/rent-reconciliation/index.js';
import type { RealmPrincipal } from './access.js';
import { ReconciliationNotFoundError, actorOf } from './rent-reconciliations.js';

/**
 * §37.15 (VC-X-137; Entscheidung des Projektinhabers, 2026-12-27): the hint „Miete zurückgebucht, Zuordnung prüfen“ of
 * one reconciliation, and the user's acknowledgement „Zur Kenntnis genommen, Zuordnung bleibt“. Nothing here releases,
 * rejects or changes a reconciliation, and nothing writes to MRE (rule 5).
 */

/** The reconciliation carries no hint for the named return now (already ended, or another return). */
export class NoReturnHintError extends Error {
  override readonly name = 'NoReturnHintError';

  constructor(
    readonly reconciliationId: string,
    readonly returnTransactionId: string,
    readonly current: ReturnHint | null,
  ) {
    super(`Reconciliation ${reconciliationId} carries no hint for the return ${returnTransactionId}`);
  }
}

export type GetReturnHint = (input: { readonly principal: RealmPrincipal; readonly reconciliationId: string }) => Promise<ReturnHint | null>;

export function getReturnHint(deps: { readonly hints: Pick<RentReturnHints, 'hintsFor'> }): GetReturnHint {
  return async ({ principal, reconciliationId }) => (await deps.hints.hintsFor(principal.mreRealmId, [reconciliationId])).get(reconciliationId) ?? null;
}

export type AcknowledgeReturn = (input: {
  readonly principal: RealmPrincipal;
  readonly reconciliationId: string;
  readonly returnTransactionId: string;
}) => Promise<{ readonly changed: boolean }>;

/**
 * Frage 1: ends the hint of this reconciliation for this return, stored and audited. Only the hint it carries now can
 * be acknowledged; the same pair again is `changed: false`.
 */
export function acknowledgeReturn(deps: { readonly hints: Pick<RentReturnHints, 'acknowledge'> }): AcknowledgeReturn {
  return async ({ principal, reconciliationId, returnTransactionId }) => {
    const outcome = await deps.hints.acknowledge(principal.mreRealmId, reconciliationId, returnTransactionId, actorOf(principal));
    switch (outcome.kind) {
      case 'ACKNOWLEDGED':
        return { changed: outcome.changed };
      case 'NOT_FOUND':
        throw new ReconciliationNotFoundError(reconciliationId);
      case 'NO_RETURN_HINT':
        throw new NoReturnHintError(reconciliationId, returnTransactionId, outcome.current);
    }
  };
}
