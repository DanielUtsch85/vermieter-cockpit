import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import { zod3 } from '../shared/index.js';
import {
  checkBusinessDate,
  formatShare,
  parseShare,
  type ChangeOwnership,
  type ChangeResult,
  type CloseOwnership,
  type CreateOwnership,
  type GetOwnership,
  type Ownership,
  type ReadPropertyOwnerships,
  type VoidOwnership,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import {
  jsonBody,
  NO_QUERY,
  OPTIONAL_PAGING,
  readBody,
  readIdempotencyKey,
  readIfMatch,
  readQuery,
  refuseQuery,
  RESOURCE_ID,
  sendValidationError,
} from './validation.js';

const businessDate = zod3.transform(z.string(), (value, ctx) => {
  const result = checkBusinessDate(value);
  if ('date' in result) return result.date;
  ctx.addIssue({ code: 'custom', params: { code: result.error } });
  return z.NEVER;
});

/** `"n/d"`, reduced here (api-design.md §26.1, P2-D3). */
const share = zod3.transform(z.string(), (value, ctx) => {
  const result = parseShare(value);
  if ('share' in result) return result.share;
  ctx.addIssue({ code: 'custom', params: { code: result.error } });
  return z.NEVER;
});

/** Trimmed; empty becomes absent. */
const optionalText = (max: number) => zod3.transform(z.string().trim().max(max), (value) => (value === '' ? null : value));

export const createBody = z
  .object({
    propertyReferenceId: z.string().regex(RESOURCE_ID),
    ownerPartyId: z.string().regex(RESOURCE_ID),
    share,
    validFrom: businessDate,
    validUntil: businessDate.nullish(),
    // The Acquisition this Ownership results from (P2-D8, §27.1): a DRAFT of the same Realm and PropertyReference.
    acquisitionId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()).nullish(),
    sourceReferences: zod3.array(optionalText(500)).max(10).optional(),
    notes: optionalText(2000).nullish(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (body.validUntil != null && body.validUntil < body.validFrom) {
      ctx.addIssue({ code: 'custom', path: ['validUntil'], params: { code: 'BEFORE_VALID_FROM' } });
    }
  });

export const changeBody = z
  .object({
    effectiveDate: businessDate,
    reason: z.string().trim().min(1).max(500),
    close: zod3
      .array(zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()))
      .max(50)
      .default([]),
    create: zod3
      .array(
        z
          .object({
            ownerPartyId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()),
            share,
            sourceReferences: zod3.array(optionalText(500)).max(10).optional(),
            notes: optionalText(2000).nullish(),
            // The row's own Acquisition (§26.2A, VC-X-31): null for none; absent, the top-level one below.
            acquisitionId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()).nullish(),
          })
          .strict(),
      )
      .max(50)
      .default([]),
    // The Acquisition every created Ownership results from (P2-D8, §27.1), the default of each item (§26.2A).
    acquisitionId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()).nullish(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (body.close.length === 0 && body.create.length === 0) ctx.addIssue({ code: 'custom', path: ['create'], params: { code: 'REQUIRED' } });
    body.close.forEach((id, i) => {
      if (body.close.indexOf(id) !== i) ctx.addIssue({ code: 'custom', path: ['close', i], params: { code: 'DUPLICATE' } });
    });
    body.create.forEach((c, i) => {
      if (body.create.findIndex((other) => other.ownerPartyId === c.ownerPartyId) !== i) {
        ctx.addIssue({ code: 'custom', path: ['create', i, 'ownerPartyId'], params: { code: 'DUPLICATE' } });
      }
    });
  });

export const closeBody = z.object({ validUntil: businessDate }).strict();
export const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

const ownershipQuery = z
  .object({
    asOf: businessDate.optional(),
    ...OPTIONAL_PAGING,
  })
  // A day's ownership is not paged (§26.1): paging parameters belong to the history only.
  .refine((query) => query.asOf === undefined || (query.page === undefined && query.pageSize === undefined), {
    path: ['page'],
    params: { code: 'NOT_SUPPORTED' },
  });

export interface OwnershipCommands {
  readonly create: CreateOwnership;
  readonly get: GetOwnership;
  readonly close: CloseOwnership;
  readonly void: VoidOwnership;
  readonly read: ReadPropertyOwnerships;
  readonly change: ChangeOwnership;
}

/** Ownership API (api-design.md §25–26, backlog VC-2-03). */
export function ownershipRoutes(commands: OwnershipCommands): Router {
  const router = express.Router();

  router.post('/ownerships', jsonBody('32kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const idempotency = readIdempotencyKey(req, res);
    if (idempotency === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(createBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const body = parsed.data;
    commands
      .create({
        principal: principalOf(res),
        propertyReferenceId: body.propertyReferenceId.toLowerCase(),
        ownerPartyId: body.ownerPartyId.toLowerCase(),
        share: body.share,
        validFrom: body.validFrom,
        validUntil: body.validUntil ?? null,
        acquisitionId: body.acquisitionId ?? null,
        sourceReferences: (body.sourceReferences ?? []).filter((reference): reference is string => reference !== null),
        notes: body.notes ?? null,
        ...(idempotency.key === undefined ? {} : { idempotencyKey: idempotency.key }),
      })
      .then(({ ownership, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendOwnership(res.status(201), ownership);
      })
      .catch(next);
  });

  router.get('/ownerships/:ownershipId', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const ownershipId = readId(req.params['ownershipId'], 'ownershipId', res);
    if (ownershipId === undefined) return;
    if (refuseQuery(res, query)) return;
    commands
      .get({ principal: principalOf(res), ownershipId })
      .then((ownership) => sendOwnership(res, ownership))
      .catch(next);
  });

  router.post('/ownerships/:ownershipId/close', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const ownershipId = readId(req.params['ownershipId'], 'ownershipId', res);
    if (ownershipId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(closeBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .close({
        principal: principalOf(res),
        ownershipId,
        validUntil: parsed.data.validUntil,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ ownership }) => sendOwnership(res, ownership))
      .catch(next);
  });

  router.post('/ownerships/:ownershipId/void', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const ownershipId = readId(req.params['ownershipId'], 'ownershipId', res);
    if (ownershipId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(voidBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .void({
        principal: principalOf(res),
        ownershipId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ ownership }) => sendOwnership(res, ownership))
      .catch(next);
  });

  router.post('/property-references/:propertyReferenceId/ownership-changes', jsonBody('64kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const propertyReferenceId = readId(req.params['propertyReferenceId'], 'propertyReferenceId', res);
    if (propertyReferenceId === undefined) return;
    const idempotency = readIdempotencyKey(req, res);
    if (idempotency === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(changeBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const body = parsed.data;
    commands
      .change({
        principal: principalOf(res),
        propertyReferenceId,
        effectiveDate: body.effectiveDate,
        reason: body.reason,
        close: body.close,
        acquisitionId: body.acquisitionId ?? null,
        create: body.create.map((c) => ({
          ownerPartyId: c.ownerPartyId,
          share: c.share,
          sourceReferences: (c.sourceReferences ?? []).filter((reference): reference is string => reference !== null),
          notes: c.notes ?? null,
          ...(c.acquisitionId === undefined ? {} : { acquisitionId: c.acquisitionId }),
        })),
        ...(idempotency.key === undefined ? {} : { idempotencyKey: idempotency.key }),
      })
      .then(({ result, status }) => {
        if (status === 'REPLAYED') res.setHeader('Idempotent-Replayed', 'true');
        res.status(status === 'UNCHANGED' ? 200 : 201).json(toChangeDto(result));
      })
      .catch(next);
  });

  router.get('/property-references/:propertyReferenceId/ownerships', (req, res, next) => {
    const parsed = readQuery(ownershipQuery, req);
    const propertyReferenceId = readId(req.params['propertyReferenceId'], 'propertyReferenceId', res);
    if (propertyReferenceId === undefined) return;
    if (refuseQuery(res, parsed)) return;
    const { asOf, page, pageSize } = parsed.data;
    commands
      .read(
        asOf === undefined
          ? { principal: principalOf(res), propertyReferenceId, page: { page: page ?? 1, pageSize: pageSize ?? 50 } }
          : { principal: principalOf(res), propertyReferenceId, asOf },
      )
      .then((result) => {
        if ('day' in result) {
          res.json({
            propertyReferenceId,
            asOf: result.day.asOf,
            completeness: result.day.completeness,
            shareSum: formatShare(result.day.shareSum),
            items: result.day.items.map(toDto),
          });
        } else {
          const { items, ...paging } = result.history;
          res.json({ items: items.map(toDto), ...paging });
        }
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

/** A single Ownership with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function sendOwnership(res: Response, ownership: Ownership): void {
  res.setHeader('ETag', `"${ownership.version}"`);
  res.json(toDto(ownership));
}

/** An Ownership as §26.1 shows it; also in §58Q's answer (`api/acquisitions.ts`). */
export function toDto(ownership: Ownership) {
  return {
    ownershipId: ownership.id,
    mreRealmId: ownership.mreRealmId,
    propertyReferenceId: ownership.propertyReferenceId,
    ownerPartyId: ownership.ownerPartyId,
    share: formatShare(ownership.share),
    validFrom: ownership.validFrom,
    validUntil: ownership.validUntil,
    status: ownership.status,
    voidedAt: ownership.voidedAt?.toISOString() ?? null,
    voidReason: ownership.voidReason,
    acquisitionId: ownership.acquisitionId,
    sourceReferences: ownership.sourceReferences,
    notes: ownership.notes,
    createdAt: ownership.createdAt.toISOString(),
    version: ownership.version,
  };
}

function toChangeDto(result: ChangeResult) {
  return {
    propertyReferenceId: result.propertyReferenceId,
    effectiveDate: result.effectiveDate,
    reason: result.reason,
    closed: result.closed.map(toDto),
    created: result.created.map(toDto),
    completeness: result.completeness,
    shareSum: formatShare(result.shareSum),
  };
}
