import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  ANSCHAFFUNGSNAHE_EXCLUSION_REASONS,
  ANSCHAFFUNGSNAHE_TREATMENTS,
  BEFORE_TRANSFER_CATEGORIES,
  CREATE_REVIEW_STATES,
  DEDUCTIBLE_EXCLUSION_REASONS,
  SOURCE_TYPES,
  TAX_CATEGORIES,
  TREATMENTS,
  WEG_SOURCE_TYPES,
  isErhaltungLine,
  performanceJson,
  treatmentFits,
  treatmentPartsJson,
  type CreateTaxClassification,
  type GetAnschaffungsnaheCheck,
  type GetDepositTaxMeaning,
  type GetTaxClassification,
  type GetTaxMeaning,
  type GetTaxRule,
  type GetTaxYearView,
  type GetWegTaxMeaning,
  type ListTaxClassificationHistory,
  type ListTaxMeanings,
  type ListTaxRules,
  type ReviewStep,
  type ReviewTaxClassification,
  type TaxClassification,
} from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { definedOnly, optionalText, readId } from './acquisitions.js';
import { interestPeriodBody, performanceBody, performanceFieldIssue, positiveEur } from './tax-classification-performance.js';
import { ref, uuid } from './tax-classification-dto.js';
import { taxMeaningRoutes } from './tax-meanings.js';
import { taxYearRoutes } from './tax-years.js';
import { integerIn, jsonBody, NO_QUERY, readBody, readIdempotencyKey, readIfMatch, readQuery, refuseQuery, sendValidationError } from './validation.js';

const issue = (ctx: z.RefinementCtx, path: string, code: string) => ctx.addIssue({ code: 'custom', path: [path], params: { code } });
const has = (list: readonly string[], value: unknown) => typeof value === 'string' && list.includes(value);
/** The sources named with a `sourcePosition`: the WEG ones (§58B) and a statement's cost line (§58M). */
const POSITIONED = [...WEG_SOURCE_TYPES, 'WEG_STATEMENT_COST_LINE'] as const;
/**
 * §58M: what a cost line's classification never takes (the Hausgeld is deducted when paid); VC-X-56: the anschaffungsnahe
 * link and a partial treatment only on its capitalisation on the check (the general rules below).
 */
// VC-X-138 Part 2: a cost line `CAPITALIZED` always carries the link (VC-X-56), so never the anschaffungsnahe treatment.
const NOT_FOR_COST_LINES = [
  'distributionYears',
  'mostlyResidentialConfirmed',
  'taxYear',
  'refundOfYear',
  'anschaffungsnaheTreatment',
  'anschaffungsnaheExclusionReason',
] as const;

const taxYear = integerIn(2000, 2100);
/** A reserve line's or a use's `position` (§58B). */
const position = integerIn(1, 1000);

/** `netAmount` (§58B): Money in EUR, > 0, at most two decimals (`INVALID_FORMAT`). */
const netAmount = positiveEur;

// Exported for the client contract's type only (taxation.md amendment of 2026-12-25, VC-X-131 code PR 2, rule 7).
export const createBody = z
  .object({
    sourceType: z.enum(SOURCE_TYPES),
    sourceId: uuid,
    taxCategory: z.enum(TAX_CATEGORIES),
    treatment: z.enum(TREATMENTS).nullable(),
    reviewState: z.enum(CREATE_REVIEW_STATES).default('USER_CONFIRMED'),
    supersedes: uuid.nullish(),
    notes: optionalText(2000).nullish(),
    sourceReferences: zod3.array(z.string().trim().min(1).max(500)).max(20).optional(),
    taxYear: taxYear.nullish(),
    refundOfYear: taxYear.nullish(),
    // VC-7-03 (§58B).
    sourcePosition: position.nullish(),
    netAmount: netAmount.nullish(),
    annuallyRecurring: z.boolean().optional(),
    distributionYears: integerIn(2, 5).nullish(),
    mostlyResidentialConfirmed: z.boolean().nullish(),
    anschaffungsnaheAcquisitionId: uuid.nullish(),
    // VC-X-138 Part 2 (§58B Amendment of 2026-12-27): how the check takes the source; `anschaffungsnaheExtension` is gone,
    // an unknown field of the strict body (decided question 7; §58X answers it 400 INVALID_FORMAT at the field).
    anschaffungsnaheTreatment: z.enum(ANSCHAFFUNGSNAHE_TREATMENTS).nullish(),
    anschaffungsnaheExclusionReason: z.enum(ANSCHAFFUNGSNAHE_EXCLUSION_REASONS).nullish(),
    // §59E: Bauzeitzinsen, a split's only.
    constructionPeriodInterestId: uuid.nullish(),
    // §59F: the period of performance.
    performance: performanceBody.nullish(),
    // §59F, VC-X-38 Part 2: the partial treatment of a source straddling the window (its parts derived by DE).
    partialTreatment: z.boolean().optional(),
    // VC-X-156: the person's category of the part before the transfer (only with `partialTreatment`; omitted: open).
    beforeTransferCategory: z.enum(BEFORE_TRANSFER_CATEGORIES).nullish(),
    // VC-X-56 (§58M Amendment): a MAINTENANCE cost line's measures evidenced one by one.
    itemized: z.boolean().optional(),
    // §58L (VC-X-40, L4): the interest period of a Loan's interest split, from the lender's statement.
    interestPeriod: interestPeriodBody.nullish(),
  })
  .strict()
  .superRefine((body, ctx) => {
    const given = (value: unknown) => value !== undefined && value !== null;
    const weg = has(WEG_SOURCE_TYPES, body.sourceType);
    if (body.sourceType === 'DEPOSIT_CLOSING') {
      for (const field of ['taxYear', 'refundOfYear'] as const) if (given(body[field])) issue(ctx, field, 'NOT_SUPPORTED');
    }
    // A withdrawal or a use is never a refund; a use has its own date, so no taxYear (§58B).
    if (weg && given(body.refundOfYear)) issue(ctx, 'refundOfYear', 'NOT_SUPPORTED');
    if (body.sourceType === 'WEG_ASSESSMENT_USE' && given(body.taxYear)) issue(ctx, 'taxYear', 'NOT_SUPPORTED');
    // §58L: a split's only (the split's Loan and category are checked when it is read).
    if (given(body.interestPeriod) && body.sourceType !== undefined && body.sourceType !== 'TRANSACTION_SPLIT') issue(ctx, 'interestPeriod', 'NOT_SUPPORTED');
    if (body.sourceType !== undefined) {
      const positioned = has(POSITIONED, body.sourceType);
      if (positioned && !given(body.sourcePosition)) issue(ctx, 'sourcePosition', 'REQUIRED');
      if (!positioned && given(body.sourcePosition)) issue(ctx, 'sourcePosition', 'NOT_ALLOWED');
    }
    // VC-X-56: `itemized` is a cost line's fact, and a maintenance line's only.
    if (body.itemized === true && body.sourceType !== undefined && body.sourceType !== 'WEG_STATEMENT_COST_LINE') issue(ctx, 'itemized', 'NOT_ALLOWED');
    // §58M: a cost line is MAINTENANCE/DEDUCTIBLE or NOT_RELEVANT, and takes none of a treatment's fields; VC-X-56: or
    // MAINTENANCE/CAPITALIZED on the check, with the Acquisition it names.
    if (body.sourceType === 'WEG_STATEMENT_COST_LINE') {
      const refused = NOT_FOR_COST_LINES.filter((field) => given(body[field]) && body[field] !== false);
      const fits =
        (body.taxCategory === 'MAINTENANCE' && (body.treatment === 'DEDUCTIBLE' || body.treatment === 'CAPITALIZED')) ||
        (body.taxCategory === 'NOT_RELEVANT' && body.treatment === 'NOT_RELEVANT');
      for (const field of refused) issue(ctx, field, 'NOT_ALLOWED_WITH_TREATMENT');
      if (body.taxCategory !== undefined && body.treatment !== undefined && !fits) issue(ctx, 'treatment', 'NOT_ALLOWED_WITH_TREATMENT');
      if (body.itemized === true && body.taxCategory !== undefined && body.taxCategory !== 'MAINTENANCE')
        issue(ctx, 'itemized', 'NOT_ALLOWED_WITH_TAX_CATEGORY');
      if (fits && body.treatment === 'CAPITALIZED' && !given(body.anschaffungsnaheAcquisitionId)) issue(ctx, 'anschaffungsnaheAcquisitionId', 'REQUIRED');
      // The general field rules below would name the same fields again.
      if (refused.length > 0 || !fits) return;
    }
    const category = body.taxCategory;
    if (category === undefined || body.treatment === undefined) return;
    const erhaltung = isErhaltungLine(category);
    if (given(body.netAmount) && !erhaltung) issue(ctx, 'netAmount', 'NOT_ALLOWED_WITH_TAX_CATEGORY');
    if (body.annuallyRecurring === true && !erhaltung) issue(ctx, 'annuallyRecurring', 'NOT_ALLOWED_WITH_TAX_CATEGORY');
    const election = body.treatment === 'DISTRIBUTED_82B';
    for (const field of ['distributionYears', 'mostlyResidentialConfirmed'] as const) {
      if (election && !given(body[field])) issue(ctx, field, 'REQUIRED');
      if (!election && given(body[field])) issue(ctx, field, 'NOT_ALLOWED_WITH_TREATMENT');
    }
    if (given(body.anschaffungsnaheAcquisitionId) && !(body.treatment === 'CAPITALIZED' && erhaltung)) {
      issue(ctx, 'anschaffungsnaheAcquisitionId', 'NOT_ALLOWED_WITH_TREATMENT');
    }
    anschaffungsnaheFieldIssues(body, erhaltung, given(body.anschaffungsnaheAcquisitionId)).forEach(([path, code]) => issue(ctx, path, code));
    if (!treatmentFits(category, body.treatment)) issue(ctx, 'treatment', 'TAX_CATEGORY_TREATMENT_MISMATCH');
    if (given(body.performance)) {
      const performanceIssue = performanceFieldIssue(body);
      if (performanceIssue !== null) issue(ctx, 'performance', performanceIssue);
    }
    // VC-X-38 Part 2: only as a capitalisation on the check, with the performance its parts are derived from; VC-X-156
    // (decided question 2): or as a DEDUCTIBLE Erhaltung source without the link and without its own anschaffungsnahe
    // treatment, split at the transfer date.
    if (body.partialTreatment === true) {
      const linkedCapitalized = body.treatment === 'CAPITALIZED' && erhaltung && given(body.anschaffungsnaheAcquisitionId);
      // A cost line is never split DEDUCTIBLE (the Hausgeld is deducted when paid; 0083's cost_line_fit).
      const unlinkedDeductible =
        body.treatment === 'DEDUCTIBLE' &&
        erhaltung &&
        body.sourceType !== 'WEG_STATEMENT_COST_LINE' &&
        !given(body.anschaffungsnaheAcquisitionId) &&
        !given(body.anschaffungsnaheTreatment);
      if (!linkedCapitalized && !unlinkedDeductible) {
        issue(ctx, 'partialTreatment', 'NOT_ALLOWED_WITH_TREATMENT');
      } else if (!given(body.performance)) {
        issue(ctx, 'performance', 'REQUIRED');
      }
    }
    if (given(body.beforeTransferCategory) && body.partialTreatment !== true) issue(ctx, 'beforeTransferCategory', 'NOT_ALLOWED');
    // §59E check 5 (its treatment part) and a split only; never together with an anschaffungsnahe link (one treatmentRule).
    if (
      given(body.constructionPeriodInterestId) &&
      (body.sourceType !== 'TRANSACTION_SPLIT' ||
        (body.treatment !== 'CAPITALIZED' && body.treatment !== 'DEDUCTIBLE') ||
        given(body.anschaffungsnaheAcquisitionId))
    ) {
      issue(ctx, 'constructionPeriodInterestId', 'NOT_ALLOWED');
    }
  });

/**
 * VC-X-138 Part 2 (§58B Amendment of 2026-12-27, rules 1, 2 and 4): the field rules of `anschaffungsnaheTreatment` and
 * its reason. All three values on a `CAPITALIZED` Erhaltung line without the link; on a `DEDUCTIBLE` one only `EXCLUDED`
 * with `LATER_DAMAGE` or `NOT_BUILDING_WORK` (decided question 2; its evidence is the command's, 422); elsewhere never.
 * `ANNUAL_MAINTENANCE` only with `annuallyRecurring: true`, and a recurring source only `EXCLUDED`/`ANNUAL_MAINTENANCE`.
 */
function anschaffungsnaheFieldIssues(
  body: {
    readonly treatment: string | null;
    readonly annuallyRecurring?: boolean | undefined;
    readonly anschaffungsnaheTreatment?: string | null | undefined;
    readonly anschaffungsnaheExclusionReason?: string | null | undefined;
  },
  erhaltung: boolean,
  linked: boolean,
): (readonly [string, string])[] {
  const value = body.anschaffungsnaheTreatment ?? null;
  const reason = body.anschaffungsnaheExclusionReason ?? null;
  const TREATMENT = 'anschaffungsnaheTreatment';
  const REASON = 'anschaffungsnaheExclusionReason';
  if (value === null) return reason === null ? [] : [[REASON, 'NOT_ALLOWED_WITH_TREATMENT']];
  const capitalized = body.treatment === 'CAPITALIZED' && erhaltung && !linked;
  const deductible = body.treatment === 'DEDUCTIBLE' && erhaltung;
  if (!capitalized && !deductible) return [[TREATMENT, 'NOT_ALLOWED_WITH_TREATMENT']];
  if (value !== 'EXCLUDED') {
    if (deductible) return [[TREATMENT, 'NOT_ALLOWED_WITH_TREATMENT']];
    if (body.annuallyRecurring === true) return [[TREATMENT, 'NOT_ALLOWED']];
    return reason === null ? [] : [[REASON, 'NOT_ALLOWED_WITH_TREATMENT']];
  }
  if (reason === null) return [[REASON, 'REQUIRED']];
  if (deductible && !has(DEDUCTIBLE_EXCLUSION_REASONS, reason)) return [[REASON, 'NOT_ALLOWED_WITH_TREATMENT']];
  // A recurring deductible source takes the field not at all: its two reasons are not ANNUAL_MAINTENANCE (rule 4).
  if (body.annuallyRecurring === true) return reason === 'ANNUAL_MAINTENANCE' ? [] : [[REASON, 'NOT_ALLOWED']];
  return reason === 'ANNUAL_MAINTENANCE' ? [[REASON, 'NOT_ALLOWED_WITH_TREATMENT']] : [];
}

const emptyBody = z.object({}).strict().optional();
export const advisorBody = z
  .object({ advisorPartyId: uuid.nullish(), note: optionalText(2000).nullish() })
  .strict()
  .optional();
export const markBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const queryPosition = zod3.coercedInteger(1, 1000);
const historyQuery = z.object({ sourceType: z.enum(SOURCE_TYPES), sourceId: uuid, sourcePosition: queryPosition.optional() }).superRefine((query, ctx) => {
  if (query.sourceType === undefined) return;
  const positioned = has(POSITIONED, query.sourceType);
  if (positioned && query.sourcePosition === undefined) issue(ctx, 'sourcePosition', 'REQUIRED');
  if (!positioned && query.sourcePosition !== undefined) issue(ctx, 'sourcePosition', 'NOT_ALLOWED');
});

export interface TaxationCommands {
  readonly create: CreateTaxClassification;
  readonly get: GetTaxClassification;
  readonly history: ListTaxClassificationHistory;
  readonly review: ReviewTaxClassification;
  readonly taxMeaning: GetTaxMeaning;
  /** VC-7-02 (§58A): the retained deposit's meaning. */
  readonly depositTaxMeaning: GetDepositTaxMeaning;
  /** VC-7-03 (§58B): a reserve withdrawal's and a use's meaning, and the anschaffungsnahe check. */
  readonly withdrawalTaxMeaning: GetWegTaxMeaning;
  readonly useTaxMeaning: GetWegTaxMeaning;
  readonly anschaffungsnahe: GetAnschaffungsnaheCheck;
  readonly taxMeanings: ListTaxMeanings;
  /** VC-7-04 (§58C): the tax-year view per PropertyReference and per owner. */
  readonly taxYear: GetTaxYearView;
  readonly listRules: ListTaxRules;
  readonly getRule: GetTaxRule;
}

/**
 * Tax classification and tax rules API (api-design.md §55–§58B, backlog VC-7-01, VC-7-02, VC-7-03). The tax rules and
 * meanings (tax-meanings.ts) and the tax-year view (tax-years.ts) are mounted first, in the order they were registered.
 */
export function taxationRoutes(commands: TaxationCommands): Router {
  const router = express.Router();
  router.use(taxMeaningRoutes(commands));
  router.use(taxYearRoutes(commands));

  router.post('/tax-classifications', jsonBody('64kb'), (req, res, next) => {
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
        sourceType: body.sourceType,
        sourceId: body.sourceId,
        taxCategory: body.taxCategory,
        treatment: body.treatment,
        reviewState: body.reviewState,
        supersedes: body.supersedes ?? null,
        notes: body.notes ?? null,
        sourceReferences: body.sourceReferences ?? [],
        taxYear: body.taxYear ?? null,
        refundOfYear: body.refundOfYear ?? null,
        // §58B's fields only when given: a body without them keeps the request (and fingerprint) of VC-7-02.
        ...definedOnly({
          sourcePosition: body.sourcePosition ?? undefined,
          netAmount: body.netAmount ?? undefined,
          annuallyRecurring: body.annuallyRecurring,
          distributionYears: body.distributionYears ?? undefined,
          mostlyResidentialConfirmed: body.mostlyResidentialConfirmed ?? undefined,
          anschaffungsnaheAcquisitionId: body.anschaffungsnaheAcquisitionId ?? undefined,
          // VC-X-138 Part 2: only when given, so a body without them keeps its request (and fingerprint).
          anschaffungsnaheTreatment: body.anschaffungsnaheTreatment ?? undefined,
          anschaffungsnaheExclusionReason: body.anschaffungsnaheExclusionReason ?? undefined,
          constructionPeriodInterestId: body.constructionPeriodInterestId ?? undefined,
          performance: body.performance ?? undefined,
          // Only when asked for, so a body without it keeps its request (and fingerprint).
          partialTreatment: body.partialTreatment === true ? true : undefined,
          // VC-X-156: only when given, so a body without it keeps its request (and fingerprint).
          beforeTransferCategory: body.beforeTransferCategory ?? undefined,
          // VC-X-56: only when stated, so a body without it keeps its request (and fingerprint).
          itemized: body.itemized === true ? true : undefined,
          interestPeriod: body.interestPeriod ?? undefined,
        }),
        ...(idempotency.key === undefined ? {} : { idempotencyKey: idempotency.key }),
      })
      .then(({ classification, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        res.setHeader('Location', `/api/v1/tax-classifications/${classification.id}`);
        sendClassification(res.status(201), classification);
      })
      .catch(next);
  });

  router.get('/tax-classifications', (req, res, next) => {
    const parsed = readQuery(historyQuery, req);
    if (refuseQuery(res, parsed)) return;
    commands
      .history({
        principal: principalOf(res),
        sourceType: parsed.data.sourceType,
        sourceId: parsed.data.sourceId,
        sourcePosition: parsed.data.sourcePosition ?? null,
      })
      .then((items) => res.json({ items: items.map(classificationDto) }))
      .catch(next);
  });

  router.get('/tax-classifications/:classificationId', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const classificationId = readId(req.params['classificationId'], 'classificationId', res);
    if (classificationId === undefined) return;
    if (refuseQuery(res, query)) return;
    commands
      .get({ principal: principalOf(res), classificationId })
      .then((classification) => sendClassification(res, classification))
      .catch(next);
  });

  /** §57's three steps: `If-Match`, the body read with `schema` (`readBody`), the step made of it by `stepOf`. */
  const reviewRoute = <S extends z.ZodTypeAny>(path: string, schema: S, stepOf: (data: z.output<S>) => ReviewStep) =>
    router.post(`/tax-classifications/:classificationId/${path}`, jsonBody('16kb'), (req, res, next) => {
      const query = readQuery(NO_QUERY, req);
      const classificationId = readId(req.params['classificationId'], 'classificationId', res);
      if (classificationId === undefined) return;
      const ifMatch = readIfMatch(req, res);
      if (ifMatch === undefined) return;
      if (refuseQuery(res, query)) return;
      const read = readBody(schema, req);
      if (!read.ok) {
        sendValidationError(res, read.errors);
        return;
      }
      commands
        .review({
          principal: principalOf(res),
          classificationId,
          step: stepOf(read.data),
          ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
        })
        .then(({ classification }) => sendClassification(res, classification))
        .catch(next);
    });

  reviewRoute('confirm', emptyBody, () => ({ kind: 'CONFIRM' }));
  reviewRoute('advisor-confirm', advisorBody, (data) => ({
    kind: 'ADVISOR_CONFIRM',
    advisorPartyId: data?.advisorPartyId ?? null,
    note: data?.note ?? null,
  }));
  reviewRoute('mark-needs-review', markBody, (data) => ({ kind: 'MARK_NEEDS_REVIEW', reason: data.reason }));

  return router;
}

function sendClassification(res: Response, classification: TaxClassification): void {
  res.setHeader('ETag', `"${classification.version}"`);
  res.json(classificationDto(classification));
}

/** §56's response of one classification; exported for the client contract's type only (VC-X-131 code PR 2). */
export function classificationDto(c: TaxClassification) {
  return {
    classificationId: c.id,
    sourceType: c.sourceType,
    sourceId: c.sourceId,
    sourcePosition: c.sourcePosition,
    taxCategory: c.taxCategory,
    treatment: c.treatment,
    reviewState: c.reviewState,
    rule: { ruleCode: c.rule.ruleCode, version: c.rule.version },
    treatmentRule: ref(c.treatmentRule),
    advisorPartyId: c.advisorPartyId,
    notes: c.notes,
    sourceReferences: c.sourceReferences,
    taxYear: c.taxYear,
    refundOfYear: c.refundOfYear,
    depositClosing: c.depositClosing === null ? null : { closingDate: c.depositClosing.closingDate, retainedAmount: c.depositClosing.retainedAmount.toJSON() },
    reserveWithdrawal: c.reserveWithdrawal === null ? null : { unitShare: c.reserveWithdrawal.unitShare.toJSON() },
    assessmentUse: c.assessmentUse === null ? null : { date: c.assessmentUse.date, unitShare: c.assessmentUse.unitShare.toJSON() },
    // §58M: present only on a cost line's classification (the printed unit share as classified).
    ...((c.costLine ?? null) === null ? {} : { costLine: { unitShare: c.costLine?.unitShare.toJSON(), itemized: c.costLine?.itemized ?? false } }),
    netAmount: c.netAmount?.toJSON() ?? null,
    annuallyRecurring: c.annuallyRecurring,
    distributionYears: c.distributionYears,
    mostlyResidentialConfirmed: c.mostlyResidentialConfirmed,
    anschaffungsnaheAcquisitionId: c.anschaffungsnaheAcquisitionId,
    // VC-X-138 Part 2: present only when stored, so every other classification keeps its shape.
    ...(c.anschaffungsnaheTreatment === undefined ? {} : { anschaffungsnaheTreatment: c.anschaffungsnaheTreatment }),
    ...(c.anschaffungsnaheExclusionReason === undefined ? {} : { anschaffungsnaheExclusionReason: c.anschaffungsnaheExclusionReason }),
    constructionPeriodInterestId: c.constructionPeriodInterestId,
    performance: c.performance === null ? null : performanceJson(c.performance),
    // VC-X-38 Part 2: present only on a partial treatment (the window part CAPITALIZED, the rest DEDUCTIBLE); VC-X-156: with
    // the part before the transfer (position 0, `kind` BEFORE_TRANSFER) where the source began before it.
    ...((c.treatmentParts ?? null) === null ? {} : { treatmentParts: treatmentPartsJson(c.treatmentParts ?? []) }),
    // §58L (VC-X-40): present only when recorded (a Loan's interest split).
    ...((c.interestPeriod ?? null) === null ? {} : { interestPeriod: { from: c.interestPeriod?.from, until: c.interestPeriod?.until } }),
    supersedes: c.supersedes,
    supersededBy: c.supersededBy,
    supersededAt: c.supersededAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    createdBy: c.createdBy,
    version: c.version,
  };
}
