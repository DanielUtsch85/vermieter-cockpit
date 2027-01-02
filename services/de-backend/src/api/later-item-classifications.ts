import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  LATER_ITEM_CLASSIFICATIONS,
  type LaterItemClassification,
  type ListLaterItemClassifications,
  type RecordLaterItemClassification,
  type WithdrawLaterItemClassification,
} from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { linkedItemRef, references, sourceReferences } from './depreciation-asset-dto.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, NO_QUERY, readBody, readId, readIfMatch, readQuery, refuseQuery, sendValidationError } from './validation.js';

/**
 * The documented classification of a separate asset's later item (api-design.md §59H amendment of 2027-01-01, VC-X-158,
 * rule 2; Entscheidung des Projektinhabers, 2026-12-28, point 7; decided 2027-01-02): record, list, and withdraw as §58E's
 * statements. API only; the cockpit has no AfA interface (ui-guide §6.1). Request validation stays here (`400`, all
 * field errors at once).
 */

export interface LaterItemClassificationCommands {
  readonly record: RecordLaterItemClassification;
  readonly list: ListLaterItemClassifications;
  readonly withdraw: WithdrawLaterItemClassification;
}

const reason = z.string().trim().min(1).max(500);
const classification = zod3.transform(z.string(), (value, ctx) => {
  if ((LATER_ITEM_CLASSIFICATIONS as readonly string[]).includes(value)) return value as LaterItemClassification['classification'];
  ctx.addIssue({ code: 'custom', params: { code: 'INVALID_ENUM' } });
  return z.NEVER;
});
// Exported for the client contract's type only.
export const recordLaterItemClassificationBody = z
  .object({ item: linkedItemRef, classification, reason, sourceReferences: sourceReferences.nullish() })
  .strict();
const withdrawBody = z.object({ reason }).strict();

const PATH = '/depreciation-assets/:assetId/later-item-classifications';

export function laterItemClassificationRoutes(commands: LaterItemClassificationCommands): Router {
  const router = express.Router();

  router.post(PATH, jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'assetId', idempotency: true, bodySchema: recordLaterItemClassificationBody });
    if (input === undefined) return;
    const data = input.bodyData;
    commands
      .record({
        principal: principalOf(res),
        assetId: input.id,
        item: { sourceType: data.item.sourceType, sourceId: data.item.sourceId, sourcePosition: data.item.sourcePosition ?? null },
        classification: data.classification,
        reason: data.reason,
        sourceReferences: references(data.sourceReferences),
        ...input.idempotency,
      })
      .then(({ record, created, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        // No route reads one record: the Location names the list, as the purchase-part confirmations do (§59J).
        res.setHeader('Location', `/api/v1/depreciation-assets/${record.assetId}/later-item-classifications`);
        send(res.status(created ? 201 : 200), record);
      })
      .catch(next);
  });

  router.get(PATH, (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'assetId' });
    if (input === undefined) return;
    commands
      .list({ principal: principalOf(res), assetId: input.id })
      .then((items) => res.json({ items: items.map(toDto) }))
      .catch(next);
  });

  router.post(`${PATH}/:laterItemClassificationId/withdraw`, jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const assetId = readId(req.params['assetId'], 'assetId', res);
    if (assetId === undefined) return;
    const laterItemClassificationId = readId(req.params['laterItemClassificationId'], 'laterItemClassificationId', res);
    if (laterItemClassificationId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(withdrawBody, req);
    if (!parsed.ok) return sendValidationError(res, parsed.errors);
    commands
      .withdraw({
        principal: principalOf(res),
        assetId,
        laterItemClassificationId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then((record) => send(res, record))
      .catch(next);
  });

  return router;
}

/** A record with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function send(res: Response, record: LaterItemClassification): void {
  res.setHeader('ETag', `"${record.version}"`);
  res.json(toDto(record));
}

const iso = (d: Date | null) => (d === null ? null : d.toISOString());

export const toDto = (c: LaterItemClassification) => ({
  laterItemClassificationId: c.id,
  assetId: c.assetId,
  item: { sourceType: c.item.sourceType, sourceId: c.item.sourceId, sourcePosition: c.item.sourcePosition },
  classification: c.classification,
  reason: c.reason,
  sourceReferences: [...c.sourceReferences],
  fingerprint: c.fingerprint,
  classifiedAt: c.classifiedAt.toISOString(),
  classifiedBy: c.classifiedBy,
  status: c.status,
  withdrawnAt: iso(c.withdrawnAt),
  withdrawnBy: c.withdrawnBy,
  withdrawReason: c.withdrawReason,
  version: c.version,
});
