import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import { zod3 } from '../shared/index.js';
import {
  EXTERNAL_REFERENCE_STATES,
  MRE_OBJECT_ID,
  MreUnavailableError,
  type GetPropertyReference,
  type LinkPropertyReference,
  type ListPropertyReferences,
  type PropertyReference,
  type PropertyReferenceRefusal,
  type RefreshPropertyReference,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { MRE_UNAVAILABLE_ANSWERS, propertyReferenceRefusalAnswer } from './error-answers/property-references.js';
import { sendAnswer } from './errors.js';
import { readRouteInput } from './route-input.js';
import { EMPTY_BODY, jsonBody, NO_QUERY, PAGING, readBody, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/**
 * A malformed MRE id would end in a 500 upstream, so it is rejected here (mre-integration.md §21.1). Exported for the
 * client contract (types only).
 */
export const linkBody = z
  .object({
    mreRealmId: z.string().min(1),
    mrePropertyId: z.string().regex(MRE_OBJECT_ID),
  })
  .strict();

/** api-design.md §23.3; unknown parameters are `400`. */
const listQuery = z.object({
  externalReferenceState: zod3
    .transform(z.string(), (value) => value.split(','))
    .pipe(zod3.array(z.enum(EXTERNAL_REFERENCE_STATES)).min(1))
    .optional(),
  ...PAGING,
});

export interface PropertyReferenceCommands {
  readonly link: LinkPropertyReference;
  readonly refresh: RefreshPropertyReference;
  readonly get: GetPropertyReference;
  readonly list: ListPropertyReferences;
}

/** Property Reference API (api-design.md §22–23). */
export function propertyReferenceRoutes(commands: PropertyReferenceCommands): Router {
  const router = express.Router();

  router.post('/property-references/link', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { bodySchema: linkBody });
    if (input === undefined) return;

    commands
      .link({
        principal: principalOf(res),
        // Present: the access guard has already verified it.
        authorizationHeader: req.headers.authorization ?? '',
        ...input.bodyData,
      })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        res.status(result.value.created ? 201 : 200).json(toDto(result.value.reference));
      })
      .catch((error: unknown) => {
        if (!sendCommonError(res, error, 'link')) {
          next(error);
        }
      });
  });

  // Both reads answer from DE's cached data and never call MRE (§23.3).
  router.get('/property-references', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery });
    if (input === undefined) return;
    const { page, pageSize, externalReferenceState } = input.queryData;
    commands
      .list({
        principal: principalOf(res),
        filter: externalReferenceState === undefined ? {} : { states: externalReferenceState },
        page: { page, pageSize },
      })
      .then((result) => {
        res.json({ items: result.items.map(toDto), page: result.page, pageSize: result.pageSize, total: result.total });
      })
      .catch(next);
  });

  router.get('/property-references/:propertyReferenceId', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const { propertyReferenceId } = req.params;
    if (!RESOURCE_ID.test(propertyReferenceId)) {
      sendValidationError(res, [{ field: 'propertyReferenceId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .get({ principal: principalOf(res), propertyReferenceId: propertyReferenceId.toLowerCase() })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        // Its version as `ETag` (api-design.md §16.1).
        res.setHeader('ETag', `"${result.value.version}"`);
        res.json(toDto(result.value));
      })
      .catch(next);
  });

  // Takes no body (no body, an empty one or `{}`; a field is unknown, §58X rule 3); a refresh only re-reads MRE (VC-1-02).
  router.post('/property-references/:propertyReferenceId/refresh', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const { propertyReferenceId } = req.params;
    if (!RESOURCE_ID.test(propertyReferenceId)) {
      sendValidationError(res, [{ field: 'propertyReferenceId', code: 'INVALID_FORMAT' }]);
      return;
    }

    if (refuseQuery(res, query)) return;
    const empty = readBody(EMPTY_BODY, req);
    if (!empty.ok) {
      sendValidationError(res, empty.errors);
      return;
    }
    commands
      .refresh({
        principal: principalOf(res),
        authorizationHeader: req.headers.authorization ?? '',
        propertyReferenceId,
      })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        res.status(200).json(toDto(result.value));
      })
      .catch((error: unknown) => {
        if (!sendCommonError(res, error, 'refresh')) {
          next(error);
        }
      });
  });

  return router;
}

/** A refusal of a PropertyReference command or read, answered from its table (VC-X-142). */
function sendRefusal(res: Response, refusal: PropertyReferenceRefusal): void {
  sendAnswer(res, propertyReferenceRefusalAnswer(refusal));
}

/** MRE availability errors of the commands, with the command's own text from the table; false if `error` is none. */
function sendCommonError(res: Response, error: unknown, command: keyof typeof MRE_UNAVAILABLE_ANSWERS): boolean {
  if (error instanceof MreUnavailableError) {
    sendAnswer(res, MRE_UNAVAILABLE_ANSWERS[command]);
    return true;
  }
  return false;
}

export function toDto(reference: PropertyReference) {
  return {
    propertyReferenceId: reference.id,
    mreRealmId: reference.mreRealmId,
    mrePropertyId: reference.mrePropertyId,
    externalReferenceState: reference.externalReferenceState,
    displayName: reference.displayName,
    cachedAddress: reference.cachedAddress,
    // Decimal string, never a JSON number (exactness, api-design.md).
    cachedSurface: reference.cachedSurface?.toString() ?? null,
    lastRefreshedAt: reference.lastRefreshedAt?.toISOString() ?? null,
    lastObservedAt: reference.lastObservedAt?.toISOString() ?? null,
    createdAt: reference.createdAt.toISOString(),
    version: reference.version,
  };
}
