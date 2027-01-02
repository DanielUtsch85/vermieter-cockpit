import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  EXTERNAL_REFERENCE_STATUSES,
  MRE_EXTERNAL_ID,
  type CreateExternalReference,
  type EndExternalReference,
  type ExternalReferenceRefusal,
  type ListExternalReferences,
  type PartyExternalReference,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { externalReferenceRefusalAnswer } from './error-answers/party-external-references.js';
import { sendAnswer } from './errors.js';
import { readRouteInput } from './route-input.js';
import { EMPTY_BODY, jsonBody, NO_QUERY, PAGING, readBody, readIfMatch, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/** Phase 2: MRE Tenants only (api-design.md §20.1); `metadata` is not accepted yet. */
const createBody = z
  .object({
    system: z.literal('MRE'),
    entityType: z.literal('tenant'),
    mreRealmId: z.string().min(1),
    externalId: z.string().regex(MRE_EXTERNAL_ID),
  })
  .strict();

const listQuery = z.object({
  status: z.enum(EXTERNAL_REFERENCE_STATUSES).optional(),
  ...PAGING,
});

export interface ExternalReferenceCommands {
  readonly create: CreateExternalReference;
  readonly end: EndExternalReference;
  readonly list: ListExternalReferences;
}

/** Party external references (api-design.md §20.1, backlog VC-2-02). */
export function externalReferenceRoutes(commands: ExternalReferenceCommands): Router {
  const router = express.Router();

  router.post('/parties/:partyId/external-references', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'partyId', bodySchema: createBody });
    if (input === undefined) return;
    const partyId = input.id;
    commands
      .create({
        principal: principalOf(res),
        // Present: the access guard has already verified it.
        authorizationHeader: req.headers.authorization ?? '',
        partyId,
        mreRealmId: input.bodyData.mreRealmId,
        externalId: input.bodyData.externalId,
      })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        sendReference(res.status(result.value.created ? 201 : 200), result.value.reference);
      })
      .catch(next);
  });

  // Takes no body: ending only sets the status (§20.1); no body, an empty one or `{}`, a field is unknown (§58X rule 3).
  router.post('/parties/:partyId/external-references/:externalReferenceId/end', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const partyId = readId(req.params['partyId'], 'partyId', res);
    if (partyId === undefined) return;
    const externalReferenceId = readId(req.params['externalReferenceId'], 'externalReferenceId', res);
    if (externalReferenceId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const empty = readBody(EMPTY_BODY, req);
    if (!empty.ok) {
      sendValidationError(res, empty.errors);
      return;
    }
    commands
      .end({
        principal: principalOf(res),
        partyId,
        externalReferenceId,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        sendReference(res, result.value.reference);
      })
      .catch(next);
  });

  router.get('/parties/:partyId/external-references', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'partyId' });
    if (input === undefined) return;
    const partyId = input.id;
    const { page, pageSize, status } = input.queryData;
    commands
      .list({ principal: principalOf(res), partyId, filter: status === undefined ? {} : { status }, page: { page, pageSize } })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        const found = result.value;
        res.json({ items: found.items.map(toDto), page: found.page, pageSize: found.pageSize, total: found.total });
      })
      .catch(next);
  });

  return router;
}

function readId(value: string | undefined, field: string, res: Response): string | undefined {
  if (value !== undefined && RESOURCE_ID.test(value)) return value.toLowerCase();
  sendValidationError(res, [{ field, code: 'INVALID_FORMAT' }]);
  return undefined;
}

/** A refusal of an external reference command or read, answered from its table (VC-X-142). */
function sendRefusal(res: Response, refusal: ExternalReferenceRefusal): void {
  sendAnswer(res, externalReferenceRefusalAnswer(refusal));
}

/** A single reference with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function sendReference(res: Response, reference: PartyExternalReference): void {
  res.setHeader('ETag', `"${reference.version}"`);
  res.json(toDto(reference));
}

function toDto(reference: PartyExternalReference) {
  return {
    externalReferenceId: reference.id,
    partyId: reference.partyId,
    system: reference.system,
    mreRealmId: reference.mreRealmId,
    entityType: reference.entityType,
    externalId: reference.externalId,
    status: reference.status,
    endedAt: reference.endedAt?.toISOString() ?? null,
    createdAt: reference.createdAt.toISOString(),
    version: reference.version,
  };
}
