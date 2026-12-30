import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  LEASE_CHANGES,
  MRE_OBJECT_ID,
  type AmendMreTenantLease,
  type CheckMreLeaseDrift,
  type GetMreTenantLease,
  type LeaseChange,
  type ListMreLeaseDrifts,
} from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { sendError } from './errors.js';
import { toMreLeaseDriftDto } from './mre-lease-drift-dto.js';
import { toMreTenantLeaseDto } from './mre-tenant-lease-dto.js';
import { readRouteInput } from './route-input.js';
import { businessDate } from './transaction-dto.js';
import {
  ifMatchTags,
  jsonBody,
  NO_QUERY,
  PAGING,
  RESOURCE_ID,
  pathParam,
  readBody,
  readQuery,
  refuseQuery,
  requiredIdempotencyKey,
  sendValidationError,
  type FieldError,
} from './validation.js';

/** An amount: a decimal text ≥ 0 with at most two decimals and at most 9 integer digits (§37.13 rule 5). */
const AMOUNT = /^(0|[1-9]\d{0,8})(\.\d{1,2})?$/;
const amount = z.string().regex(AMOUNT);

/** The fields each change takes (rule 5); a field of another change is refused by name. */
const FIELDS_OF = {
  TERMINATE: { required: ['terminationDate'], allowed: ['terminationDate'] },
  EXTEND: { required: ['endDate'], allowed: ['endDate'] },
  AMOUNTS_FROM: { required: ['mrePropertyId', 'effectiveMonth'], allowed: ['mrePropertyId', 'effectiveMonth', 'rent', 'expenses'] },
} as const;
const CHANGE_FIELDS = ['terminationDate', 'endDate', 'mrePropertyId', 'effectiveMonth', 'rent', 'expenses'] as const;

/**
 * `POST /mre-tenants/{id}/lease/amend` (api-design.md §37.13 rule 5, strict, §58X): exactly one of the three changes, as
 * one strict object, so an unknown field is named by itself whatever `change` says. `WITHDRAW_TERMINATION` is an unknown
 * `change` like any other value (contract case 8, decided 2026-12-16).
 */
export const amendMreTenantLeaseBody = z
  .object({
    change: z.enum(LEASE_CHANGES),
    terminationDate: businessDate.optional(),
    endDate: businessDate.optional(),
    mrePropertyId: z.string().regex(MRE_OBJECT_ID).optional(),
    effectiveMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
    rent: amount.optional(),
    expenses: zod3
      .array(z.object({ title: z.string().trim().min(1).max(100), amount }).strict())
      .max(20)
      .optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    const { required, allowed } = FIELDS_OF[body.change];
    for (const field of required) if (body[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], params: { code: 'REQUIRED' } });
    for (const field of CHANGE_FIELDS) {
      if (body[field] !== undefined && !(allowed as readonly string[]).includes(field)) {
        ctx.addIssue({ code: 'custom', path: [field], params: { code: 'NOT_ALLOWED_FOR_CHANGE' } });
      }
    }
    if (body.change === 'AMOUNTS_FROM' && body.rent === undefined && body.expenses === undefined) {
      ctx.addIssue({ code: 'custom', path: ['rent'], params: { code: 'REQUIRED' } });
    }
  });

export interface MreTenantLeaseCommands {
  readonly get: GetMreTenantLease;
  readonly amend: AmendMreTenantLease;
  /** The open task „Mietplan in MRE prüfen“ (§37.13, decided 2026-12-16): the open drifts and „geprüft“. */
  readonly listDrifts: ListMreLeaseDrifts;
  readonly checkDrift: CheckMreLeaseDrift;
}

/** `GET /mre-lease-drifts`: §11's paging and one Tenant, strict (§58W). */
const driftListQuery = z.object({ ...PAGING, mreTenantId: z.string().regex(MRE_OBJECT_ID).optional() }).strict();
/** `POST …/lease/drift-checked`: the drift record the user checked, as the list named it. */
export const checkMreLeaseDriftBody = z.object({ auditRecordId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()) }).strict();

/** An MRE Tenant's lease, read and changed through the DE backend (api-design.md §37.13, VC-X-103). */
export function mreTenantLeaseRoutes(commands: MreTenantLeaseCommands): Router {
  const router = express.Router();

  router.get('/mre-tenants/:mreTenantId/lease', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const mreTenantId = pathParam(req, 'mreTenantId') ?? '';
    if (!MRE_OBJECT_ID.test(mreTenantId)) {
      sendValidationError(res, [{ field: 'mreTenantId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .get({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', mreTenantId })
      .then((state) => {
        res.setHeader('ETag', `"${state.etag}"`);
        res.status(200).json(toMreTenantLeaseDto(state.lease, state.editable));
      })
      .catch(next);
  });

  router.post('/mre-tenants/:mreTenantId/lease/amend', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const mreTenantId = pathParam(req, 'mreTenantId') ?? '';
    if (!MRE_OBJECT_ID.test(mreTenantId)) {
      sendValidationError(res, [{ field: 'mreTenantId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    // Rule 7 step 2: the 400s (path, query, body, then the headers), each step answering alone, then the 428.
    const parsed = readBody(amendMreTenantLeaseBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const errors: FieldError[] = [];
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
        mreTenantId,
        idempotencyKey: key.key,
        ifMatch: tags,
        change: withoutUndefined(parsed.data) as LeaseChange,
      })
      .then((result) => sendAmended(res, result))
      .catch(next);
  });

  router.get('/mre-lease-drifts', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: driftListQuery });
    if (input === undefined) return;
    const { page, pageSize, mreTenantId } = input.queryData;
    commands
      .listDrifts({ principal: principalOf(res), ...(mreTenantId === undefined ? {} : { mreTenantId }), page, pageSize })
      .then((result) => res.json({ items: result.items.map(toMreLeaseDriftDto), page, pageSize, total: result.total }))
      .catch(next);
  });

  router.post('/mre-tenants/:mreTenantId/lease/drift-checked', jsonBody('1kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const mreTenantId = pathParam(req, 'mreTenantId') ?? '';
    if (!MRE_OBJECT_ID.test(mreTenantId)) {
      sendValidationError(res, [{ field: 'mreTenantId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    const parsed = readBody(checkMreLeaseDriftBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const key = requiredIdempotencyKey(req.headers['idempotency-key']);
    if (key.kind !== 'KEY') {
      sendValidationError(res, [{ field: 'Idempotency-Key', code: key.kind === 'ABSENT' ? 'REQUIRED' : 'INVALID_FORMAT' }]);
      return;
    }
    commands
      .checkDrift({ principal: principalOf(res), mreTenantId, auditRecordId: parsed.data.auditRecordId, idempotencyKey: key.key })
      .then(({ result, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        res.status(200).json(result);
      })
      .catch(next);
  });

  return router;
}

/** Rule 7's `200`: the state after, its `ETag`, `affectedTerms`, and the drift warning of step 9 in `details.warnings`. */
function sendAmended(res: Response, result: Awaited<ReturnType<AmendMreTenantLease>>): void {
  res.setHeader('ETag', `"${result.etag}"`);
  const drifted = result.driftedTerms ?? [];
  res.status(200).json({
    ...toMreTenantLeaseDto(result.lease, result.editable),
    affectedTerms: result.affectedTerms ?? { dueChanged: 0, withDeMatch: 0, withMrePayment: 0 },
    ...(drifted.length > 0 ? { details: { warnings: [{ code: 'MRE_LEASE_DRIFT', terms: drifted }] } } : {}),
  });
}

/** zod leaves an absent optional key out already; this keeps an explicit `undefined` out of the fingerprint as well. */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
