import express, { type Router } from 'express';
import { z } from 'zod';
import { MRE_EXTERNAL_ID, RENT_NOTICE_DOCUMENTS, isTermKey, type ReadRentNoticeSending, type SendRentNotice } from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, NO_QUERY, readBody, readQuery, refuseQuery, requiredIdempotencyKey, sendValidationError, type FieldError } from './validation.js';

/**
 * `POST /mre-rent-notices/send` (api-design.md §37.12 rule 4, strict, §58X): one Tenant, one term, one template. Exported
 * for the client contract's type.
 */
export const sendRentNoticeBody = z
  .object({
    mreTenantId: z.string().regex(MRE_EXTERNAL_ID),
    term: z.string().refine(isTermKey, { params: { code: 'INVALID_TERM' } }),
    document: z.enum(RENT_NOTICE_DOCUMENTS),
  })
  .strict();

export interface RentNoticeCommands {
  readonly sending: ReadRentNoticeSending;
  readonly send: SendRentNotice;
}

/** Sending rent notices through MRE (api-design.md §37.12 rules 4 and 7, VC-X-100). */
export function rentNoticeRoutes(commands: RentNoticeCommands): Router {
  const router = express.Router();

  // Question 7: the switch, so the cockpit shows „Senden …“ or the text for off.
  router.get('/mre-rent-notices/sending', (req, res, next) => {
    const input = readRouteInput(req, res, {});
    if (input === undefined) return;
    commands
      .sending()
      .then((answer) => res.status(200).json(answer))
      .catch(next);
  });

  router.post('/mre-rent-notices/send', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    if (refuseQuery(res, query)) return;
    const parsed = readBody(sendRentNoticeBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const key = requiredIdempotencyKey(req.headers['idempotency-key']);
    if (key.kind !== 'KEY') {
      const errors: FieldError[] = [{ field: 'Idempotency-Key', code: key.kind === 'ABSENT' ? 'REQUIRED' : 'INVALID_FORMAT' }];
      sendValidationError(res, errors);
      return;
    }
    commands
      .send({
        principal: principalOf(res),
        authorizationHeader: req.headers.authorization ?? '',
        idempotencyKey: key.key,
        request: { mreTenantId: parsed.data.mreTenantId, term: parsed.data.term, document: parsed.data.document },
      })
      .then(({ replayed, ...answer }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        res.status(200).json(answer);
      })
      .catch(next);
  });

  return router;
}
