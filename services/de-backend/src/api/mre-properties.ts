import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import { MRE_OBJECT_ID, MRE_PROPERTY_TYPES, type AmendMreProperty, type GetMreProperty, type MrePropertyAmendResult } from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { toMrePropertyDto } from './mre-property-dto.js';
import { sendError } from './errors.js';
import {
  ifMatchTags,
  jsonBody,
  NO_QUERY,
  pathParam,
  readBody,
  readQuery,
  refuseQuery,
  requiredIdempotencyKey,
  sendValidationError,
  type FieldError,
} from './validation.js';

/** A surface: a decimal text ≥ 0 with at most two decimals and at most 9 integer digits (§37.11 rule 5). */
const SURFACE = /^(0|[1-9]\d{0,8})(\.\d{1,2})?$/;
const addressLine = z.string().trim().max(200);

/**
 * `POST /mre-properties/{id}/amend` (api-design.md §37.11 rule 5, strict, §58X): at least one of the five fields. `price`
 * is not editable in this step (question 4): like any other key it is unknown. Exported for the client contract's type.
 */
export const amendMrePropertyBody = z
  .object({
    type: z.enum(MRE_PROPERTY_TYPES).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    surface: z.string().regex(SURFACE).nullable().optional(),
    address: z
      .object({
        street1: addressLine,
        street2: addressLine,
        zipCode: addressLine,
        city: addressLine,
        state: addressLine,
        country: addressLine,
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: 'no field to change', params: { code: 'REQUIRED' } });

export interface MrePropertyCommands {
  readonly get: GetMreProperty;
  readonly amend: AmendMreProperty;
}

/** The editable fields of MRE properties, read and changed through the DE backend (api-design.md §37.11, VC-X-98). */
export function mrePropertyRoutes(commands: MrePropertyCommands): Router {
  const router = express.Router();

  router.get('/mre-properties/:mrePropertyId', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const mrePropertyId = pathParam(req, 'mrePropertyId') ?? '';
    if (!MRE_OBJECT_ID.test(mrePropertyId)) {
      sendValidationError(res, [{ field: 'mrePropertyId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .get({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', mrePropertyId })
      .then((result) => sendState(res, result))
      .catch(next);
  });

  router.post('/mre-properties/:mrePropertyId/amend', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const mrePropertyId = pathParam(req, 'mrePropertyId') ?? '';
    if (!MRE_OBJECT_ID.test(mrePropertyId)) {
      sendValidationError(res, [{ field: 'mrePropertyId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    const errors: FieldError[] = [];
    // The 400s first, then the 428 (rule 5 step 2): the path, the query, the body (§58X: an unknown field is named by
    // itself), then the two headers, each step answering alone as every command does.
    const parsed = readBody(amendMrePropertyBody, req);
    if (!parsed.ok) errors.push(...parsed.errors);
    if (!parsed.ok) {
      sendValidationError(res, errors);
      return;
    }
    const key = requiredIdempotencyKey(req.headers['idempotency-key']);
    const tags = ifMatchTags(req.headers['if-match']);
    if (key.kind === 'ABSENT') errors.push({ field: 'Idempotency-Key', code: 'REQUIRED' });
    if (key.kind === 'INVALID') errors.push({ field: 'Idempotency-Key', code: 'INVALID_FORMAT' });
    if (tags === 'invalid') errors.push({ field: 'If-Match', code: 'INVALID_FORMAT' });
    if (key.kind !== 'KEY' || tags === 'invalid') {
      sendValidationError(res, errors);
      return;
    }
    if (tags === 'absent') {
      sendError(res, 428, 'PRECONDITION_REQUIRED', 'If-Match is required: MRE keeps no version, so a write without it would overwrite blindly.');
      return;
    }
    commands
      .amend({
        principal: principalOf(res),
        authorizationHeader: req.headers.authorization ?? '',
        mrePropertyId,
        idempotencyKey: key.key,
        ifMatch: tags,
        // Only the fields sent: an absent field is not in the amendment (`surface: null` is, as none).
        amendment: Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined)),
      })
      .then((result) => sendState(res, result))
      .catch(next);
  });

  return router;
}

/** `200` with the state and its `ETag` (rule 4, rule 5 "Success"). */
function sendState(res: Response, result: MrePropertyAmendResult): void {
  res.setHeader('ETag', `"${result.etag}"`);
  res.status(200).json(toMrePropertyDto(result.state));
}
