import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  type GetRentSplitProposal,
  type GetMonthTerms,
  type GetTenantTerms,
  type GetTenantHistory,
  type ListRentTenants,
  type TenantTerms,
  type RentTenantSummary,
  type RentSplitProposalView,
  type RemoveFromMre,
  type GetReconciliationWithPresence,
  type AcknowledgeReturn,
  type GetReturnHint,
  type WriteBackToMre,
  type ConfirmReconciliation,
  type RejectReconciliation,
  type SuggestReconciliations,
  MRE_EXTERNAL_ID,
  RECONCILIATION_STATUSES,
  WRITE_BACK_STATES,
  isTermKey,
  type CreateReconciliation,
  type GetReconciliation,
  type GetTermCoverage,
  type GetTransactionCoverage,
  type MreRentTermView,
  type TermCoverage,
  type TransactionCoverage,
  type ListReconciliations,
  type ReconciliationStatus,
  type ReleaseReconciliation,
  type RentPaymentReconciliation,
} from '../application/index.js';
import { Money, zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { toMonthTermsDto, toTenantHistoryDto } from './rent-term-dtos.js';
import { definedOnly, optionalText, readId } from './acquisitions.js';
import {
  fieldErrors,
  jsonBody,
  money,
  NO_QUERY,
  PAGING,
  parse,
  readBody,
  readIdempotencyKey,
  readIfMatch,
  readQuery,
  refuseQuery,
  RESOURCE_ID,
  sendValidationError,
} from './validation.js';

const uuid = zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase());
const mreTenantId = z.string().regex(MRE_EXTERNAL_ID);
/** MRE's term key `YYYYMMDDHH`: only its form (§37.1). */
const mreRentTerm = z.string().refine(isTermKey, { params: { code: 'INVALID_TERM' } });

/** §37.1's manual match body (strict); exported for the client contract's type only. */
export const createBody = z
  .object({
    transactionId: uuid,
    mreTenantId,
    mreRentTerm,
    matchedAmount: money,
    notes: optionalText(2000).nullish(),
  })
  .strict()
  .superRefine((body, ctx) => {
    // Refinements run even after a field failed to parse: only check what parsed.
    if (body.matchedAmount instanceof Money && !body.matchedAmount.isPositive()) {
      ctx.addIssue({ code: 'custom', path: ['matchedAmount', 'amount'], params: { code: 'NOT_POSITIVE' } });
    }
  });

/** §37.6's split proposal query (strict). */
const splitProposalQuery = z.object({ transactionId: uuid, mreTenantId, mreRentTerm });

export const releaseBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
/** §37.15 (VC-X-137): the return whose hint is acknowledged. */
export const acknowledgeReturnBody = z.object({ returnTransactionId: z.string().uuid() }).strict();

/** `YYYY-MM` with a real month. */
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
/** §37.3's window: `from` ≤ `to`, at most 12 months inclusive; §37.7 (b) takes the same rules and codes. */
function checkWindow(window: { readonly from: unknown; readonly to: unknown }, ctx: z.RefinementCtx): void {
  // Refinements run even after a field failed to parse: only check what parsed.
  if (typeof window.from !== 'string' || typeof window.to !== 'string') return;
  const span = monthIndex(window.to) - monthIndex(window.from);
  if (span < 0) ctx.addIssue({ code: 'custom', path: ['to'], params: { code: 'INVALID_RANGE' } });
  else if (span >= 12) ctx.addIssue({ code: 'custom', path: ['to'], params: { code: 'RANGE_TOO_LONG' } });
}
export const suggestBody = z.object({ from: yearMonth, to: yearMonth }).strict().superRefine(checkWindow);
/** §37.7 (b)'s query: `from` and `to` required, the window of `suggest`. */
const tenantTermsQuery = z.object({ from: yearMonth, to: yearMonth }).superRefine(checkWindow);
/** §37.7 (a)'s query: the shared paging only. */
const tenantsQuery = z.object({ ...PAGING });
export const confirmBody = z
  .object({ matchedAmount: money.optional() })
  .strict()
  .superRefine((body, ctx) => {
    if (body.matchedAmount instanceof Money && !body.matchedAmount.isPositive()) {
      ctx.addIssue({ code: 'custom', path: ['matchedAmount', 'amount'], params: { code: 'NOT_POSITIVE' } });
    }
  });

/** `status` as a comma-separated list, any of them. */
const statusList = zod3.transform(z.string(), (value) => value.split(',')).pipe(zod3.array(z.enum(RECONCILIATION_STATUSES)).min(1));

/** `mreWriteBackState` as a comma-separated list, any of them (§37.1 "Reads", VC-X-87; the pattern of `status`, §58W). */
const writeBackStateList = zod3.transform(z.string(), (value) => value.split(',')).pipe(zod3.array(z.enum(WRITE_BACK_STATES)).min(1));

const listQuery = z.object({
  status: statusList.optional(),
  mreWriteBackState: writeBackStateList.optional(),
  transactionId: uuid.optional(),
  mreTenantId: mreTenantId.optional(),
  mreRentTerm: mreRentTerm.optional(),
  ...PAGING,
});

/** The coverage reads take no query parameters (§37.2). */
/** One reconciliation's read: the presence check is `checkMre=true` (§37.4); nothing else. */
const getQuery = z.object({ checkMre: z.enum(['true', 'false']).optional() });
/** The write-back takes no body, or `{}` (§37.4). */
const writeBackBody = z.object({}).strict();

export interface RentReconciliationCommands {
  readonly create: CreateReconciliation;
  readonly get: GetReconciliation;
  readonly list: ListReconciliations;
  readonly release: ReleaseReconciliation;
  readonly termCoverage: GetTermCoverage;
  readonly transactionCoverage: GetTransactionCoverage;
  readonly suggest: SuggestReconciliations;
  readonly confirm: ConfirmReconciliation;
  readonly reject: RejectReconciliation;
  readonly writeBack: WriteBackToMre;
  readonly removeFromMre: RemoveFromMre;
  readonly getWithPresence: GetReconciliationWithPresence;
  readonly splitProposal: GetRentSplitProposal;
  readonly tenants: ListRentTenants;
  readonly tenantTerms: GetTenantTerms;
  readonly monthTerms: GetMonthTerms;
  readonly tenantHistory: GetTenantHistory;
  /** §37.15 (VC-X-137): the computed hint of one reconciliation, and its acknowledgement. */
  readonly returnHint: GetReturnHint;
  readonly acknowledgeReturn: AcknowledgeReturn;
}

/** Rent reconciliation API (api-design.md §37.1, backlog VC-4-01). */
export function rentReconciliationRoutes(commands: RentReconciliationCommands): Router {
  const router = express.Router();

  router.post('/rent-reconciliations', jsonBody('16kb'), (req, res, next) => {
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
        authorizationHeader: req.headers.authorization ?? '',
        transactionId: body.transactionId,
        mreTenantId: body.mreTenantId,
        mreRentTerm: body.mreRentTerm,
        matchedAmount: body.matchedAmount,
        notes: body.notes ?? null,
        ...(idempotency.key === undefined ? {} : { idempotencyKey: idempotency.key }),
      })
      .then(({ reconciliation, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendReconciliation(res.status(201), reconciliation);
      })
      .catch(next);
  });

  router.post('/rent-reconciliations/suggest', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    if (refuseQuery(res, query)) return;
    const parsed = readBody(suggestBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .suggest({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', ...parsed.data })
      .then((result) => res.json(toSuggestDto(result)))
      .catch(next);
  });

  // §37.6 (#126): a read, never a write. Registered before `/rent-reconciliations/:reconciliationId`.
  router.get('/rent-reconciliations/split-proposal', (req, res, next) => {
    const parsed = readQuery(splitProposalQuery, req);
    if (refuseQuery(res, parsed)) return;
    commands
      .splitProposal({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', ...parsed.data })
      .then((proposal) => res.json(splitProposalDto(proposal)))
      .catch(next);
  });

  // §37.7 (a), #364: DE alone, never MRE. Registered before `/rent-reconciliations/:reconciliationId`, which would answer it 400.
  router.get('/rent-reconciliations/tenants', (req, res, next) => {
    const parsed = readQuery(tenantsQuery, req);
    if (refuseQuery(res, parsed)) return;
    commands
      .tenants({ principal: principalOf(res), page: parsed.data })
      .then((result) => res.json({ ...result, items: result.items.map(toTenantDto) }))
      .catch(next);
  });

  // §37.8, #440: every term of a month, MRE's month read beside DE's matches, open terms first. Registered before
  // `/rent-reconciliations/:reconciliationId` for clarity only: that pattern takes one segment, so the two-segment path
  // `months/{month}` never matches it (Express matches whole segments), and no other two-segment GET pattern ends in
  // anything but a fixed word (`/:reconciliationId/…` are POSTs).
  router.get('/rent-reconciliations/months/:month', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const parsed = parse(z.object({ month: yearMonth }), req.params);
    if (!parsed.success) {
      sendValidationError(res, fieldErrors(parsed.error));
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .monthTerms({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', month: parsed.data.month })
      .then((result) => res.json(toMonthTermsDto(result)))
      .catch(next);
  });

  // §37.10 rule 4 (VC-X-97): a Tenant's every term, one MRE call beside DE's matches. Three segments after
  // `/rent-reconciliations`, so neither `/:reconciliationId` (one) nor `/tenants` (none) matches it.
  router.get('/rent-reconciliations/tenants/:mreTenantId/history', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const parsed = parse(z.object({ mreTenantId }), req.params);
    if (!parsed.success) {
      sendValidationError(res, fieldErrors(parsed.error));
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .tenantHistory({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', mreTenantId: parsed.data.mreTenantId })
      .then((result) => res.json(toTenantHistoryDto(result)))
      .catch(next);
  });

  router.post('/rent-reconciliations/:reconciliationId/confirm', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
    if (reconciliationId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(confirmBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .confirm({
        principal: principalOf(res),
        authorizationHeader: req.headers.authorization ?? '',
        reconciliationId,
        ...(parsed.data.matchedAmount === undefined ? {} : { matchedAmount: parsed.data.matchedAmount }),
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ reconciliation }) => sendReconciliation(res, reconciliation))
      .catch(next);
  });

  router.post('/rent-reconciliations/:reconciliationId/reject', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
    if (reconciliationId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(releaseBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .reject({
        principal: principalOf(res),
        reconciliationId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ reconciliation }) => sendReconciliation(res, reconciliation))
      .catch(next);
  });

  router.get('/rent-reconciliations', (req, res, next) => {
    const parsed = readQuery(listQuery, req);
    if (refuseQuery(res, parsed)) return;
    const { page, pageSize, ...filter } = parsed.data;
    commands
      .list({ principal: principalOf(res), filter: definedOnly(filter), page: { page, pageSize } })
      .then((result) => res.json({ ...result, items: result.items.map(toDto) }))
      .catch(next);
  });

  router.get('/rent-reconciliations/terms/:mreTenantId/:mreRentTerm', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const parsed = parse(z.object({ mreTenantId, mreRentTerm }), req.params);
    if (!parsed.success) {
      sendValidationError(res, fieldErrors(parsed.error));
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .termCoverage({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', ...parsed.data })
      .then((result) => res.json(toTermDto(result)))
      .catch(next);
  });

  // §37.7 (b), #364: a Tenant's terms in a window, MRE's month reads beside DE's matches.
  router.get('/rent-reconciliations/terms/:mreTenantId', (req, res, next) => {
    const window = readQuery(tenantTermsQuery, req);
    const parsed = parse(z.object({ mreTenantId }), req.params);
    if (!parsed.success) {
      sendValidationError(res, fieldErrors(parsed.error));
      return;
    }
    if (refuseQuery(res, window)) return;
    commands
      .tenantTerms({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', ...parsed.data, ...window.data })
      .then((result) => res.json(toTenantTermsDto(result)))
      .catch(next);
  });

  router.get('/transactions/:transactionId/rent-reconciliations', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const transactionId = readId(req.params['transactionId'], 'transactionId', res);
    if (transactionId === undefined) return;
    if (refuseQuery(res, query)) return;
    commands
      .transactionCoverage({ principal: principalOf(res), transactionId })
      .then((result) => res.json(toTransactionDto(result)))
      .catch(next);
  });

  router.get('/rent-reconciliations/:reconciliationId', (req, res, next) => {
    const query = readQuery(getQuery, req);
    const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
    if (reconciliationId === undefined) return;
    if (refuseQuery(res, query)) return;
    const read =
      query.data.checkMre === 'true'
        ? commands.getWithPresence({ principal: principalOf(res), authorizationHeader: req.headers.authorization ?? '', reconciliationId })
        : commands.get({ principal: principalOf(res), reconciliationId }).then((reconciliation) => ({ reconciliation, mrePresence: null }));
    read
      .then(async (answer) => {
        const returnHint = await commands.returnHint({ principal: principalOf(res), reconciliationId });
        res.setHeader('ETag', `"${answer.reconciliation.version}"`);
        res.json(toReadDto(answer, returnHint));
      })
      .catch(next);
  });

  // §37.15 (VC-X-137), Frage 1: „Zur Kenntnis genommen, Zuordnung bleibt“. Stores and audits the acknowledgement of the
  // hint the reconciliation carries now; the reconciliation itself (status, version, MRE) stays as it is.
  router.post('/rent-reconciliations/:reconciliationId/acknowledge-return', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
    if (reconciliationId === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(acknowledgeReturnBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    const principal = principalOf(res);
    commands
      .acknowledgeReturn({ principal, reconciliationId, returnTransactionId: parsed.data.returnTransactionId })
      .then(async () => {
        const reconciliation = await commands.get({ principal, reconciliationId });
        const returnHint = await commands.returnHint({ principal, reconciliationId });
        res.setHeader('ETag', `"${reconciliation.version}"`);
        res.json(toReadDto({ reconciliation, mrePresence: null }, returnHint));
      })
      .catch(next);
  });

  // §37.4's write-back and §37.5's removal: no body or {}, If-Match optional.
  for (const [path, command] of [
    ['write-back-to-mre', commands.writeBack],
    ['remove-from-mre', commands.removeFromMre],
  ] as const) {
    router.post(`/rent-reconciliations/:reconciliationId/${path}`, jsonBody('16kb'), (req, res, next) => {
      const query = readQuery(NO_QUERY, req);
      const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
      if (reconciliationId === undefined) return;
      const ifMatch = readIfMatch(req, res);
      if (ifMatch === undefined) return;
      if (refuseQuery(res, query)) return;
      const parsed = readBody(writeBackBody, req);
      if (!parsed.ok) {
        sendValidationError(res, parsed.errors);
        return;
      }
      command({
        principal: principalOf(res),
        authorizationHeader: req.headers.authorization ?? '',
        reconciliationId,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
        .then(({ reconciliation }) => sendReconciliation(res, reconciliation))
        .catch(next);
    });
  }

  router.post('/rent-reconciliations/:reconciliationId/release', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const reconciliationId = readId(req.params['reconciliationId'], 'reconciliationId', res);
    if (reconciliationId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(releaseBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .release({
        principal: principalOf(res),
        reconciliationId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ reconciliation }) => sendReconciliation(res, reconciliation))
      .catch(next);
  });

  return router;
}

/** A single reconciliation with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function sendReconciliation(res: Response, reconciliation: RentPaymentReconciliation): void {
  res.setHeader('ETag', `"${reconciliation.version}"`);
  res.json(toDto(reconciliation));
}

export function toDto(r: RentPaymentReconciliation) {
  return {
    reconciliationId: r.id,
    mreRealmId: r.mreRealmId,
    status: r.status satisfies ReconciliationStatus,
    transactionId: r.transactionId,
    mreTenantId: r.mreTenantId,
    mreRentTerm: r.mreRentTerm,
    matchedAmount: r.matchedAmount.toJSON(),
    confidence: r.confidence,
    suggestionReason: r.suggestionReason,
    suggestionHint: r.suggestionHint,
    olderOpenTerm: r.olderOpenTerm,
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
    confirmedBy: r.confirmedBy,
    releasedAt: r.releasedAt?.toISOString() ?? null,
    releasedBy: r.releasedBy,
    releaseReason: r.releaseReason,
    rejectedAt: r.rejectedAt?.toISOString() ?? null,
    rejectedBy: r.rejectedBy,
    rejectReason: r.rejectReason,
    notes: r.notes,
    mreWriteBackState: r.mreWriteBackState,
    mreWriteBackLeaseUntil: r.mreWriteBackLeaseUntil?.toISOString() ?? null,
    mreWrittenBackAt: r.mreWrittenBackAt?.toISOString() ?? null,
    mreWrittenBackBy: r.mreWrittenBackBy,
    mrePayment: r.mrePayment === null ? null : { ...r.mrePayment, amount: r.mrePayment.amount.toJSON() },
    mreWriteBackError: r.mreWriteBackError,
    mreWriteBackFailedAt: r.mreWriteBackFailedAt?.toISOString() ?? null,
    mreLastLeaseUntil: r.mreLastLeaseUntil?.toISOString() ?? null,
    mreRemovedAt: r.mreRemovedAt?.toISOString() ?? null,
    mreRemovedBy: r.mreRemovedBy,
    createdAt: r.createdAt.toISOString(),
    version: r.version,
  };
}

/** The answer of `POST /rent-reconciliations/suggest` (§37.3, §37.6): the run's window, what it wrote, what it skipped. */
export function toSuggestDto(result: Awaited<ReturnType<SuggestReconciliations>>) {
  return { ...result, items: result.items.map(toDto) };
}

/** The answer of `GET /rent-reconciliations/{id}` (§37.1, §37.4): the reconciliation, `mrePresence` and `returnHint` (§37.15). */
export function toReadDto(read: Awaited<ReturnType<GetReconciliationWithPresence>>, returnHint: Awaited<ReturnType<GetReturnHint>>) {
  return { ...toDto(read.reconciliation), mrePresence: read.mrePresence, returnHint };
}

function toMreDto(mre: MreRentTermView) {
  return {
    amountDue: mre.amountDue.toJSON(),
    payments: mre.payments.map((p) => ({ date: p.date, amount: p.amount.toJSON(), type: p.type, reference: p.reference })),
    // §37.12 rule 2: the template and the time of each sending MRE recorded, never the recipient.
    notices: mre.notices.map((n) => ({ document: n.document, sentAt: n.sentAt })),
  };
}

export function toTermDto(t: TermCoverage) {
  return {
    mreTenantId: t.mreTenantId,
    mreRentTerm: t.mreRentTerm,
    reconciliations: t.reconciliations.map(toDto),
    matchedTotal: t.matchedTotal.toJSON(),
    mreStatus: t.mreStatus,
    mre: t.mre === null ? null : toMreDto(t.mre),
    coverage: t.coverage,
    openAmount: t.openAmount?.toJSON() ?? null,
  };
}

export function toTransactionDto(t: TransactionCoverage) {
  return {
    transactionId: t.transactionId,
    status: t.status,
    direction: t.direction,
    correctionRole: t.correctionRole,
    counted: t.counted,
    rentCash: t.rentCash?.toJSON() ?? null,
    matchedTotal: t.matchedTotal.toJSON(),
    available: t.available?.toJSON() ?? null,
    reconciliations: t.reconciliations.map(toDto),
  };
}

/** One item of `GET /rent-reconciliations/tenants` (§37.7 (a)): ids, counts and dates only, no name. */
export function toTenantDto(t: RentTenantSummary) {
  return {
    mreTenantId: t.mreTenantId,
    latestMreRentTerm: t.latestMreRentTerm,
    reconciliationCount: t.reconciliationCount,
    latestCreatedAt: t.latestCreatedAt.toISOString(),
  };
}

/** The answer of `GET /rent-reconciliations/terms/{mreTenantId}?from&to` (§37.7 (b)). */
export function toTenantTermsDto(t: TenantTerms) {
  return {
    mreTenantId: t.mreTenantId,
    from: t.from,
    to: t.to,
    mreStatus: t.mreStatus,
    items: t.items.map((i) => ({
      mreRentTerm: i.mreRentTerm,
      month: i.month,
      inMre: i.inMre,
      amountDue: i.amountDue?.toJSON() ?? null,
      matchedTotal: i.matchedTotal.toJSON(),
      reconciliationCount: i.reconciliationCount,
      coverage: i.coverage,
      openAmount: i.openAmount?.toJSON() ?? null,
    })),
  };
}

export { toMonthTermsDto, toTenantHistoryDto } from './rent-term-dtos.js';

/** §37.6's answer; exported for the client contract's type and the cockpit's Durchstich fake only. */
export function splitProposalDto(p: RentSplitProposalView) {
  return {
    transactionId: p.transactionId,
    mreTenantId: p.mreTenantId,
    mreRentTerm: p.mreRentTerm,
    amount: p.amount.toJSON(),
    term: { rent: p.term.rent.toJSON(), charges: p.term.charges.toJSON(), adjustments: p.term.adjustments.toJSON(), due: p.term.due.toJSON() },
    property: {
      mrePropertyIds: [...p.property.mrePropertyIds],
      propertyReferenceId: p.property.propertyReferenceId,
      unlinkedMrePropertyIds: [...p.property.unlinkedMrePropertyIds],
    },
    splits: p.splits.map((s) => ({ financialCategoryCode: s.financialCategoryCode, amount: s.amount.toJSON(), propertyReferenceId: s.propertyReferenceId })),
    unallocated: p.unallocated.toJSON(),
    flags: p.flags.map(toSplitProposalFlagDto),
  };
}

function toSplitProposalFlagDto(f: RentSplitProposalView['flags'][number]) {
  switch (f.code) {
    case 'AMOUNT_DIFFERS_FROM_TERM':
      return { code: f.code, details: { difference: f.details.difference.toJSON() } };
    case 'TERM_HAS_ADJUSTMENTS':
      return { code: f.code, details: { adjustments: f.details.adjustments.toJSON() } };
    case 'NO_PROPERTY_REFERENCE':
      return {
        code: f.code,
        details: { reason: f.details.reason, mrePropertyIds: [...f.details.mrePropertyIds], unlinkedMrePropertyIds: [...f.details.unlinkedMrePropertyIds] },
      };
    default:
      return { code: f.code };
  }
}
