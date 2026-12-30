import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  COST_GROUPS,
  PLAN_STATUSES,
  type CreateEconomicPlan,
  type GetEconomicPlan,
  type GetHausgeldProposal,
  type HausgeldProposal,
  type ListEconomicPlans,
  type PlanFlag,
  type PlanView,
  type VoidEconomicPlan,
} from '../application/index.js';
import { Money, zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { businessDate, definedOnly, optionalText } from './acquisitions.js';
import { readRouteInput } from './route-input.js';
import { dayOfMonth, jsonBody, money, PAGING, RESOURCE_ID } from './validation.js';

const uuid = zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase());

const costLine = z
  .object({
    position: zod3.integer(1, 1000),
    description: z.string().trim().min(1).max(200),
    allocationKey: z.string().trim().min(1).max(100),
    totalAmount: money,
    unitShare: money,
    group: z.enum(COST_GROUPS),
  })
  .strict();

export const planBody = z
  .object({
    financialYear: zod3.integer(1900, 2200),
    effectiveFrom: businessDate,
    resolutionDate: businessDate.nullish(),
    advanceDueDay: dayOfMonth.nullish(),
    monthlyHausgeld: money,
    monthlyReserveContribution: money,
    recoverableCosts: money,
    nonRecoverableCosts: money,
    income: money.nullish(),
    annualReserveContribution: money.nullish(),
    costLines: zod3.array(costLine).max(100).optional(),
    sourceReferences: zod3.array(optionalText(500)).max(10).optional(),
    notes: optionalText(2000).nullish(),
    documentId: z.unknown().optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (body.documentId !== undefined) ctx.addIssue({ code: 'custom', path: ['documentId'], params: { code: 'NOT_SUPPORTED' } });
    // Refinements run even after a field failed to parse: only check what parsed.
    if (body.monthlyHausgeld instanceof Money && body.monthlyReserveContribution instanceof Money) {
      if (!body.monthlyHausgeld.isPositive() && !body.monthlyReserveContribution.isPositive()) {
        ctx.addIssue({ code: 'custom', path: ['monthlyHausgeld', 'amount'], params: { code: 'NOT_POSITIVE' } });
      }
    }
    (body.costLines ?? []).forEach((line, i, lines) => {
      if (lines.findIndex((other) => other.position === line.position) !== i) {
        ctx.addIssue({ code: 'custom', path: ['costLines', i, 'position'], params: { code: 'DUPLICATE' } });
      }
    });
  });

const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

const listQuery = z.object({
  status: zod3
    .transform(z.string(), (value) => value.split(','))
    .pipe(zod3.array(z.enum(PLAN_STATUSES)).min(1))
    .optional(),
  financialYear: zod3.coercedInteger(1900, 2200).optional(),
  ...PAGING,
});

const proposalQuery = z.object({ propertyReferenceId: uuid.optional() });

export interface WegEconomicPlanCommands {
  readonly create: CreateEconomicPlan;
  readonly get: GetEconomicPlan;
  readonly list: ListEconomicPlans;
  readonly void: VoidEconomicPlan;
  readonly hausgeldProposal: GetHausgeldProposal;
}

/** Wirtschaftsplan and Hausgeld proposal API (api-design.md §49.5–§49.6, backlog VC-6-02). */
export function wegEconomicPlanRoutes(commands: WegEconomicPlanCommands): Router {
  const router = express.Router();

  router.post('/weg-memberships/:membershipId/economic-plans', jsonBody('64kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'membershipId', idempotency: true, bodySchema: planBody });
    if (input === undefined) return;
    const membershipId = input.id;
    const body = input.bodyData;
    commands
      .create({
        principal: principalOf(res),
        membershipId,
        financialYear: body.financialYear,
        effectiveFrom: body.effectiveFrom,
        resolutionDate: body.resolutionDate ?? null,
        advanceDueDay: body.advanceDueDay ?? null,
        monthlyHausgeld: body.monthlyHausgeld,
        monthlyReserveContribution: body.monthlyReserveContribution,
        recoverableCosts: body.recoverableCosts,
        nonRecoverableCosts: body.nonRecoverableCosts,
        income: body.income ?? null,
        annualReserveContribution: body.annualReserveContribution ?? null,
        costLines: body.costLines ?? [],
        sourceReferences: (body.sourceReferences ?? []).filter((reference): reference is string => reference !== null),
        notes: body.notes ?? null,
        ...input.idempotency,
      })
      .then(({ plan, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendPlan(res.status(201), plan);
      })
      .catch(next);
  });

  router.get('/weg-memberships/:membershipId/economic-plans', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'membershipId' });
    if (input === undefined) return;
    const membershipId = input.id;
    const { page, pageSize, status, financialYear } = input.queryData;
    commands
      .list({ principal: principalOf(res), membershipId, filter: definedOnly({ statuses: status, financialYear }), page: { page, pageSize } })
      .then((result) => res.json({ ...result, items: result.items.map(planDto) }))
      .catch(next);
  });

  router.get('/weg-economic-plans/:planId', (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'planId' });
    if (input === undefined) return;
    const economicPlanId = input.id;
    commands
      .get({ principal: principalOf(res), economicPlanId })
      .then((plan) => sendPlan(res, plan))
      .catch(next);
  });

  router.post('/weg-economic-plans/:planId/void', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'planId', ifMatch: true, bodySchema: voidBody });
    if (input === undefined) return;
    const economicPlanId = input.id;
    commands
      .void({
        principal: principalOf(res),
        economicPlanId,
        reason: input.bodyData.reason,
        ...input.expected,
      })
      .then(({ plan }) => sendPlan(res, plan))
      .catch(next);
  });

  router.get('/transactions/:transactionId/hausgeld-proposal', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: proposalQuery, id: 'transactionId' });
    if (input === undefined) return;
    const transactionId = input.id;
    commands
      .hausgeldProposal({ principal: principalOf(res), transactionId, propertyReferenceId: input.queryData.propertyReferenceId ?? null })
      .then((proposal) => res.json(proposalDto(proposal)))
      .catch(next);
  });

  return router;
}

function sendPlan(res: Response, plan: PlanView): void {
  res.setHeader('ETag', `"${plan.version}"`);
  res.json(planDto(plan));
}

/** Money in details as JSON; everything else as it is. */
const detailsDto = (details: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(details).map(([key, value]) => [key, value instanceof Money ? value.toJSON() : value]));

const flagDto = (flag: { readonly code: string; readonly details: Record<string, unknown> }) => ({ code: flag.code, details: detailsDto(flag.details) });

export function planDto(plan: PlanView) {
  return {
    economicPlanId: plan.id,
    mreRealmId: plan.mreRealmId,
    membershipId: plan.membershipId,
    financialYear: plan.financialYear,
    effectiveFrom: plan.effectiveFrom,
    resolutionDate: plan.resolutionDate,
    advanceDueDay: plan.advanceDueDay,
    monthlyHausgeld: plan.monthlyHausgeld.toJSON(),
    monthlyReserveContribution: plan.monthlyReserveContribution.toJSON(),
    recoverableCosts: plan.recoverableCosts.toJSON(),
    nonRecoverableCosts: plan.nonRecoverableCosts.toJSON(),
    income: plan.income?.toJSON() ?? null,
    annualReserveContribution: plan.annualReserveContribution?.toJSON() ?? null,
    costLines: plan.costLines.map((line) => ({ ...line, totalAmount: line.totalAmount.toJSON(), unitShare: line.unitShare.toJSON() })),
    components: {
      recoverable: plan.components.recoverable.toJSON(),
      nonRecoverable: plan.components.nonRecoverable.toJSON(),
      reserve: plan.components.reserve.toJSON(),
    },
    flags: plan.flags.map((flag: PlanFlag) => flagDto(flag)),
    status: plan.status,
    voidedAt: plan.voidedAt?.toISOString() ?? null,
    voidReason: plan.voidReason,
    sourceReferences: plan.sourceReferences,
    notes: plan.notes,
    createdAt: plan.createdAt.toISOString(),
    version: plan.version,
  };
}

export function proposalDto(proposal: HausgeldProposal) {
  return {
    transactionId: proposal.transactionId,
    bookingDate: proposal.bookingDate,
    amount: proposal.amount.toJSON(),
    propertyReferenceId: proposal.propertyReferenceId,
    membershipId: proposal.membershipId,
    economicPlanId: proposal.economicPlanId,
    case: proposal.case,
    splits: proposal.splits.map((s) => ({
      financialCategoryCode: s.financialCategoryCode,
      propertyReferenceId: s.propertyReferenceId,
      amount: s.amount.toJSON(),
    })),
    flags: proposal.flags.map((flag) => flagDto(flag)),
  };
}
