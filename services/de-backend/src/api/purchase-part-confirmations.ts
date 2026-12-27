import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import type { ConfirmPurchaseParts, ListPurchasePartConfirmations, PurchasePartConfirmation, WithdrawPurchasePartConfirmation } from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { readId } from './acquisitions.js';
import { jsonBody, NO_QUERY, readBody, readIdempotencyKey, readIfMatch, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/**
 * The confirmation of an Acquisition's purchase parts (api-design.md §59J amendment of 2026-12-27, VC-X-147, rule 4;
 * Entscheidung des Projektinhabers, 2026-12-27, Abend): confirm, list, and withdraw as §58E's statements. API only; no
 * cockpit button (question 5). Request validation stays here (`400`, all field errors at once).
 */

export interface PurchasePartConfirmationCommands {
  readonly confirm: ConfirmPurchaseParts;
  readonly list: ListPurchasePartConfirmations;
  readonly withdraw: WithdrawPurchasePartConfirmation;
}

const uuid = zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase());
const reason = z.string().trim().min(1).max(500);
// Exported for the client contract's type only.
export const confirmPurchasePartsBody = z.object({ allocationId: uuid, reason: reason.nullish() }).strict();
const withdrawBody = z.object({ reason }).strict();

const PATH = '/acquisitions/:acquisitionId/purchase-part-confirmations';

export function purchasePartConfirmationRoutes(commands: PurchasePartConfirmationCommands): Router {
  const router = express.Router();

  router.post(PATH, jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const acquisitionId = readId(req.params['acquisitionId'], 'acquisitionId', res);
    if (acquisitionId === undefined) return;
    const idempotency = readIdempotencyKey(req, res);
    if (idempotency === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(confirmPurchasePartsBody, req);
    if (!parsed.ok) return sendValidationError(res, parsed.errors);
    commands
      .confirm({
        principal: principalOf(res),
        acquisitionId,
        allocationId: parsed.data.allocationId,
        reason: parsed.data.reason ?? null,
        ...(idempotency.key === undefined ? {} : { idempotencyKey: idempotency.key }),
      })
      .then(({ confirmation, created, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        // No route reads one confirmation: the Location names the list, as a cost's classifications do (§27.2).
        res.setHeader('Location', `/api/v1/acquisitions/${confirmation.acquisitionId}/purchase-part-confirmations`);
        send(res.status(created ? 201 : 200), confirmation);
      })
      .catch(next);
  });

  router.get(PATH, (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const acquisitionId = readId(req.params['acquisitionId'], 'acquisitionId', res);
    if (acquisitionId === undefined) return;
    if (refuseQuery(res, query)) return;
    commands
      .list({ principal: principalOf(res), acquisitionId })
      .then((items) => res.json({ items: items.map(toDto) }))
      .catch(next);
  });

  router.post(`${PATH}/:confirmationId/withdraw`, jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const acquisitionId = readId(req.params['acquisitionId'], 'acquisitionId', res);
    if (acquisitionId === undefined) return;
    const confirmationId = readId(req.params['confirmationId'], 'confirmationId', res);
    if (confirmationId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(withdrawBody, req);
    if (!parsed.ok) return sendValidationError(res, parsed.errors);
    commands
      .withdraw({
        principal: principalOf(res),
        acquisitionId,
        confirmationId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then((confirmation) => send(res, confirmation))
      .catch(next);
  });

  return router;
}

/** A confirmation with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function send(res: Response, confirmation: PurchasePartConfirmation): void {
  res.setHeader('ETag', `"${confirmation.version}"`);
  res.json(toDto(confirmation));
}

const iso = (d: Date | null) => (d === null ? null : d.toISOString());

export const toDto = (c: PurchasePartConfirmation) => ({
  confirmationId: c.id,
  acquisitionId: c.acquisitionId,
  allocationId: c.allocationId,
  fingerprint: c.fingerprint,
  reason: c.reason,
  confirmedAt: c.confirmedAt.toISOString(),
  confirmedBy: c.confirmedBy,
  status: c.status,
  withdrawnAt: iso(c.withdrawnAt),
  withdrawnBy: c.withdrawnBy,
  withdrawReason: c.withdrawReason,
  version: c.version,
});
