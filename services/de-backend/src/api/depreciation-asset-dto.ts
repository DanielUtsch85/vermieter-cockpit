import { z } from 'zod';
import { zod3 } from '../shared/index.js';
import {
  AMEND_REVIEW_STATES,
  ASSET_REVIEW_STATES,
  ASSET_STATUSES,
  COMPLETION_YEAR_MAX,
  COMPLETION_YEAR_MIN,
  CONFIRM_REVIEW_STATES,
  CONSIDERATIONS,
  DEPRECIATION_METHODS,
  ITEM_ROLES,
  LINKABLE_SOURCE_TYPES,
  MAX_ASSET_ITEMS,
  MAX_ASSET_SOURCE_REFERENCES,
  MAX_PURCHASE_METHODS,
  MAX_RELEASE_NOTE_LENGTH,
  MAX_DECLARED_AFA,
  MAX_DECLARED_AFA_REFERENCE_LENGTH,
  MAX_SHORTER_USEFUL_LIVES,
  PURCHASE_METHODS,
  SPECIAL_DEPRECIATIONS,
  USEFUL_LIFE_MAX_YEARS,
  USEFUL_LIFE_MIN_YEARS,
  type AmendedItem,
  type ItemLink,
  type ItemRef,
  type PurchaseMethodAmendment,
  type UsefulLifeAmendment,
} from '../application/index.js';
import { businessDate, optionalText } from './acquisitions.js';
import { RESOURCE_ID, integerIn, money } from './validation.js';

/** The DepreciationAsset API's request schemas and their mapping to the commands, shared by its route files (api-design.md §59–§59B). */

const uuid = zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase());

const issue = (ctx: z.RefinementCtx, path: (string | number)[], code: string) => ctx.addIssue({ code: 'custom', path, params: { code } });
const given = (value: unknown) => value !== undefined && value !== null;

/** A review state of data-model §6.7 that this command takes; another known one (or `SUGGESTED`) is `NOT_ALLOWED`. */
const reviewStateOf = <T extends string>(allowed: readonly T[]) =>
  zod3.transform(z.string(), (value, ctx) => {
    if ((allowed as readonly string[]).includes(value)) return value as T;
    const known = value === 'SUGGESTED' || (ASSET_REVIEW_STATES as readonly string[]).includes(value);
    ctx.addIssue({ code: 'custom', params: { code: known ? 'NOT_ALLOWED' : 'INVALID_ENUM' } });
    return z.NEVER;
  });

const completionYear = integerIn(COMPLETION_YEAR_MIN, COMPLETION_YEAR_MAX);
/** Trimmed; an empty one is absent (§49.1). */
export const sourceReferences = zod3.array(optionalText(500)).max(MAX_ASSET_SOURCE_REFERENCES);
export const references = (values: readonly (string | null)[] | null | undefined) =>
  (values ?? []).filter((reference): reference is string => reference !== null);

/** `documentId` waits for documents (§33.2): `NOT_SUPPORTED`. */
const evidence = z
  .object({ source: z.string().trim().min(1).max(500), date: businessDate, documentReference: optionalText(500).nullish(), documentId: z.unknown().optional() })
  .strict()
  .superRefine((value, ctx) => {
    if (value.documentId !== undefined) issue(ctx, ['documentId'], 'NOT_SUPPORTED');
  });

/**
 * §59G (VC-X-41, the owner's decision of 2026-11-02): a shorter life's evidence states the document's `date` and, apart
 * from it, the `valuationDate` (Bewertungsstichtag) as of which it states the remaining useful life (required).
 */
const shorterLifeEvidence = z
  .object({
    source: z.string().trim().min(1).max(500),
    date: businessDate,
    valuationDate: businessDate,
    documentReference: optionalText(500).nullish(),
    documentId: z.unknown().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.documentId !== undefined) issue(ctx, ['documentId'], 'NOT_SUPPORTED');
  });

/**
 * §59G Part 2 (Entscheidung des Projektinhabers, 2026-11-02, open question 11): an owner's cumulative AfA declared per the
 * tax assessments through `throughYear` (`YE − 1`), with its evidence reference. The amount is EUR and never negative
 * (`NEGATIVE_AMOUNT`, another currency `NOT_ALLOWED`); the reference 1–500, trimmed (`REQUIRED` when empty).
 */
const declaredAfaRow = z
  .object({
    partyId: uuid,
    throughYear: integerIn(2000, 2100),
    amount: money,
    evidenceReference: z.string().trim().min(1).max(MAX_DECLARED_AFA_REFERENCE_LENGTH),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.amount !== undefined && value.amount.currency !== 'EUR') issue(ctx, ['amount', 'currency'], 'NOT_ALLOWED');
  });

/** Each owner once (`DUPLICATE`), at most 20 (`OUT_OF_RANGE`). */
const declaredAfaList = zod3.array(declaredAfaRow).superRefine((list, ctx) => {
  if (list.length > MAX_DECLARED_AFA) issue(ctx, [], 'OUT_OF_RANGE');
  const seen = new Set<unknown>();
  list.forEach((r, index) => {
    if (typeof r?.partyId !== 'string') return;
    if (seen.has(r.partyId)) issue(ctx, [index, 'partyId'], 'DUPLICATE');
    seen.add(r.partyId);
  });
});

/**
 * §59I amendment (VC-X-111, rule 3): the values of the schedule's release block the release confirms, copied from the
 * response (months `YYYY-MM`, one amount per part in EUR); compared with the computed values by the command.
 * §59I amendment (VC-X-154, rule 3; Entscheidung des Projektinhabers, 2026-12-29, #687 question 1): `switchYearForecast`,
 * the fourth statement, required and only `true`; absent or any other value is `400 VALIDATION_ERROR` naming the field.
 */
const releaseMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const confirmedRelease = z
  .object({
    switchMonth: releaseMonth,
    lastMonth: releaseMonth,
    residualValues: zod3
      .array(
        z
          .object({ partKey: z.string().regex(/^(NOT_OWNED|OWNER:[0-9a-fA-F-]{36})$/), amount: money })
          .strict()
          .superRefine((value, ctx) => {
            if (value.amount !== undefined && value.amount.currency !== 'EUR') issue(ctx, ['amount', 'currency'], 'NOT_ALLOWED');
          }),
      )
      .min(1)
      .max(MAX_DECLARED_AFA)
      // Each part once (`DUPLICATE`): a part sent twice would stand for a part never confirmed (review of #538).
      .superRefine((list, ctx) => {
        const seen = new Set<string>();
        for (const [index, r] of list.entries()) {
          const key = r.partKey.toLowerCase();
          if (seen.has(key)) issue(ctx, [index, 'partKey'], 'DUPLICATE');
          seen.add(key);
        }
      }),
    switchYearForecast: z.literal(true),
  })
  .strict();

const entry = z
  .object({
    acquisitionId: uuid,
    usefulLifeYears: integerIn(1, 99),
    evidence: shorterLifeEvidence,
    reviewState: reviewStateOf(ASSET_REVIEW_STATES).optional(),
    advisorPartyId: uuid.nullish(),
    // §59G: the release note (Freigabevermerk), 1–500, trimmed; empty is absent.
    releaseNote: optionalText(MAX_RELEASE_NOTE_LENGTH).nullish(),
    // §59G Part 2: the declared AfA per owner; omitted or null is none (the whole entry is named).
    declaredAfa: declaredAfaList.nullish(),
    // §59I (VC-X-102): the first open year (a year); omitted or null is none (the whole entry is named). Its bounds
    // against the contract year and today are a fact check of the command (`422 FIRST_OPEN_YEAR_OUT_OF_RANGE`).
    firstOpenYear: integerIn(1900, 2999).nullish(),
    // §59I amendment (VC-X-111): an amend's release sends the shown values back; a create takes none (`NOT_ALLOWED`).
    confirmedRelease: confirmedRelease.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (given(value.advisorPartyId) && value.reviewState !== 'ADVISOR_CONFIRMED') issue(ctx, ['advisorPartyId'], 'NOT_ALLOWED');
  });

/** At most one entry per Acquisition (`DUPLICATE`), at most 20 (`OUT_OF_RANGE`). */
const entries = zod3.array(entry).superRefine((list, ctx) => {
  if (list.length > MAX_SHORTER_USEFUL_LIVES) issue(ctx, [], 'OUT_OF_RANGE');
  const seen = new Set<unknown>();
  list.forEach((e, index) => {
    // Refinements run even after an entry failed to parse: only compare ids that parsed.
    if (typeof e?.acquisitionId !== 'string') return;
    if (seen.has(e.acquisitionId)) issue(ctx, [index, 'acquisitionId'], 'DUPLICATE');
    seen.add(e.acquisitionId);
  });
});

/**
 * §59C: a purchase's method entry. Every fact is required (a missing one `REQUIRED`, an unknown value `INVALID_ENUM`, §90A);
 * the special depreciations each once (`DUPLICATE`); the note exactly with `otherSpecialCase` (`REQUIRED`, else
 * `NOT_ALLOWED`); the review state and advisor as a shorter life's entry.
 */
const purchaseMethod = z
  .object({
    acquisitionId: uuid,
    consideration: z.enum(CONSIDERATIONS),
    method: z.enum(PURCHASE_METHODS),
    specialDepreciation: zod3.array(z.enum(SPECIAL_DEPRECIATIONS)).superRefine((list, ctx) => {
      list.forEach((value, index) => {
        if (list.indexOf(value) !== index) issue(ctx, [index], 'DUPLICATE');
      });
    }),
    subsidiesReceived: z.boolean(),
    newBuildingByConversion: z.boolean(),
    otherSpecialCase: z.boolean(),
    otherSpecialCaseNote: optionalText(500).nullish(),
    evidence,
    reviewState: reviewStateOf(ASSET_REVIEW_STATES).optional(),
    advisorPartyId: uuid.nullish(),
    notes: optionalText(2000).nullish(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (given(value.advisorPartyId) && value.reviewState !== 'ADVISOR_CONFIRMED') issue(ctx, ['advisorPartyId'], 'NOT_ALLOWED');
    if (value.otherSpecialCase === true && !given(value.otherSpecialCaseNote)) issue(ctx, ['otherSpecialCaseNote'], 'REQUIRED');
    if (value.otherSpecialCase !== true && given(value.otherSpecialCaseNote)) issue(ctx, ['otherSpecialCaseNote'], 'NOT_ALLOWED');
  });

/** At most one entry per Acquisition (`DUPLICATE`), at most 20 (`OUT_OF_RANGE`), as the shorter lives. */
const purchaseMethods = zod3.array(purchaseMethod).superRefine((list, ctx) => {
  if (list.length > MAX_PURCHASE_METHODS) issue(ctx, [], 'OUT_OF_RANGE');
  const seen = new Set<unknown>();
  list.forEach((e, index) => {
    if (typeof e?.acquisitionId !== 'string') return;
    if (seen.has(e.acquisitionId)) issue(ctx, [index, 'acquisitionId'], 'DUPLICATE');
    seen.add(e.acquisitionId);
  });
});

const assetType = zod3.transform(z.string(), (value, ctx) => {
  if (value === 'BUILDING' || value === 'SEPARATE_ASSET') return value;
  ctx.addIssue({ code: 'custom', params: { code: 'INVALID_ENUM' } });
  return z.NEVER;
});

/** §59B: a separate asset's description (1–200) and the basis of its useful life (1–500), trimmed. */
const description = z.string().trim().min(1).max(200);
const usefulLifeBasis = z.string().trim().min(1).max(500);
const usefulLifeYears = integerIn(USEFUL_LIFE_MIN_YEARS, USEFUL_LIFE_MAX_YEARS);

/**
 * A source as §58B names it; a deposit closing is never a capitalised item, and a WEG cost line (VC-X-56) is a building's
 * item only, never a separate asset's link (`NOT_ALLOWED`).
 */
const itemSourceType = zod3.transform(z.string(), (value, ctx) => {
  if ((LINKABLE_SOURCE_TYPES as readonly string[]).includes(value)) return value as ItemRef['sourceType'];
  const never = value === 'DEPOSIT_CLOSING' || value === 'WEG_STATEMENT_COST_LINE';
  ctx.addIssue({ code: 'custom', params: { code: never ? 'NOT_ALLOWED' : 'INVALID_ENUM' } });
  return z.NEVER;
});
/** §59H (VC-X-101): the link's role; on create `ACQUISITION_COST` when left out, on amend the stored role. */
const itemRole = zod3.transform(z.string(), (value, ctx) => {
  if ((ITEM_ROLES as readonly string[]).includes(value)) return value as ItemLink['role'];
  ctx.addIssue({ code: 'custom', params: { code: 'INVALID_ENUM' } });
  return z.NEVER;
});
const sourcePositionRule = (value: { sourceType: unknown; sourcePosition?: number | null | undefined }, ctx: z.RefinementCtx) => {
  // Refinements run even after the source type failed to parse: the position is judged only against a valid one.
  if (!(LINKABLE_SOURCE_TYPES as readonly unknown[]).includes(value.sourceType)) return;
  const split = value.sourceType === 'TRANSACTION_SPLIT';
  if (split && given(value.sourcePosition)) issue(ctx, ['sourcePosition'], 'NOT_ALLOWED');
  if (!split && !given(value.sourcePosition)) issue(ctx, ['sourcePosition'], 'REQUIRED');
  if (!split && given(value.sourcePosition) && (value.sourcePosition < 1 || value.sourcePosition > 1000)) {
    issue(ctx, ['sourcePosition'], 'OUT_OF_RANGE');
  }
};
const item = z
  .object({ sourceType: itemSourceType, sourceId: uuid, sourcePosition: zod3.integer().nullish(), role: itemRole.optional() })
  .strict()
  .superRefine(sourcePositionRule);
/** §59H amendment of 2027-01-01 (VC-X-158, rule 2): the item a documented classification names, as its link does, without a role. */
export const linkedItemRef = z
  .object({ sourceType: itemSourceType, sourceId: uuid, sourcePosition: zod3.integer().nullish() })
  .strict()
  .superRefine(sourcePositionRule);
const itemKey = (i: { sourceType: string; sourceId: string; sourcePosition?: number | null | undefined }) =>
  `${i.sourceType}:${i.sourceId}:${i.sourcePosition ?? ''}`;
/** At most 50 items (`OUT_OF_RANGE`), each once (`DUPLICATE`). */
const items = zod3.array(item).superRefine((list, ctx) => {
  if (list.length > MAX_ASSET_ITEMS) issue(ctx, [], 'OUT_OF_RANGE');
  const seen = new Set<string>();
  list.forEach((i, index) => {
    if (typeof i?.sourceId !== 'string') return;
    const key = itemKey(i);
    if (seen.has(key)) issue(ctx, [index], 'DUPLICATE');
    seen.add(key);
  });
});
export const itemsOf = (list: readonly z.infer<typeof item>[]): ItemLink[] =>
  list.map((i) => ({ sourceType: i.sourceType, sourceId: i.sourceId, sourcePosition: i.sourcePosition ?? null, role: i.role ?? 'ACQUISITION_COST' }));
/** §59H: an amend's items; a role left out is passed as left out, so the stored role stays (owner 2026-12-19, #527 point 1). */
export const amendedItemsOf = (list: readonly z.infer<typeof item>[]): AmendedItem[] =>
  list.map((i) => ({
    sourceType: i.sourceType,
    sourceId: i.sourceId,
    sourcePosition: i.sourcePosition ?? null,
    ...(i.role === undefined ? {} : { role: i.role }),
  }));

/** The fields of each type (§59B): named on the other, they are `NOT_ALLOWED`. */
const BUILDING_FIELDS = ['buildingCompletionYear', 'shorterUsefulLives', 'purchaseMethods'] as const;
const SEPARATE_FIELDS = ['description', 'usefulLifeYears', 'usefulLifeBasis', 'acquiredOn', 'items'] as const;
const SEPARATE_REQUIRED = ['description', 'usefulLifeYears', 'usefulLifeBasis', 'acquiredOn'] as const;

/**
 * §59's create body, and a separate asset's (§59B). Data-model §38's former inputs (`basisAmount`, `startDate`,
 * `depreciationRate`, …) and `jurisdiction` are unknown keys; `documentIds` is `NOT_SUPPORTED`.
 */
export const createBody = z
  .object({
    propertyReferenceId: uuid,
    assetType: assetType.optional(),
    buildingCompletionYear: completionYear.nullish(),
    description: description.nullish(),
    usefulLifeYears: usefulLifeYears.nullish(),
    usefulLifeBasis: usefulLifeBasis.nullish(),
    acquiredOn: businessDate.nullish(),
    items: items.nullish(),
    sourceReferences: sourceReferences.nullish(),
    depreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
    reviewState: reviewStateOf(ASSET_REVIEW_STATES).optional(),
    advisorPartyId: uuid.nullish(),
    shorterUsefulLives: entries.nullish(),
    purchaseMethods: purchaseMethods.nullish(),
    notes: optionalText(2000).nullish(),
    documentIds: z.unknown().optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (body.documentIds !== undefined) issue(ctx, ['documentIds'], 'NOT_SUPPORTED');
    if (given(body.advisorPartyId) && body.reviewState !== 'ADVISOR_CONFIRMED') issue(ctx, ['advisorPartyId'], 'NOT_ALLOWED');
    (body.shorterUsefulLives ?? []).forEach((e, index) => {
      if (e?.confirmedRelease !== undefined) issue(ctx, ['shorterUsefulLives', index, 'confirmedRelease'], 'NOT_ALLOWED');
    });
    const separate = body.assetType === 'SEPARATE_ASSET';
    for (const field of separate ? BUILDING_FIELDS : SEPARATE_FIELDS) if (given(body[field])) issue(ctx, [field], 'NOT_ALLOWED');
    if (body.depreciationMethod !== undefined && body.depreciationMethod !== (separate ? 'LINEAR_7_1' : 'LINEAR_7_4')) {
      issue(ctx, ['depreciationMethod'], 'NOT_ALLOWED');
    }
    if (separate) {
      // Every fact of a separate asset is required: no useful life and no date is ever guessed (§59B).
      for (const field of SEPARATE_REQUIRED) if (!given(body[field])) issue(ctx, [field], 'REQUIRED');
    } else if ((body.reviewState === 'CONFIRMED' || body.reviewState === 'ADVISOR_CONFIRMED') && !given(body.buildingCompletionYear)) {
      // Nobody can confirm a year that is not there.
      issue(ctx, ['reviewState'], 'COMPLETION_YEAR_REQUIRED');
    }
  });

/** Fixed after creation (§59): named in an amend, it is `400 NOT_AMENDABLE`, not an unknown key. */
const FIXED = ['propertyReferenceId', 'assetType', 'depreciationMethod'] as const;

export const amendBody = z
  .object({
    buildingCompletionYear: completionYear.nullable().optional(),
    // §59B: a separate asset's facts are required, so an amend replaces them and never clears them.
    description: description.optional(),
    usefulLifeYears: usefulLifeYears.optional(),
    usefulLifeBasis: usefulLifeBasis.optional(),
    acquiredOn: businessDate.optional(),
    items: items.optional(),
    sourceReferences: sourceReferences.nullable().optional(),
    notes: optionalText(2000).nullable().optional(),
    shorterUsefulLives: entries.nullable().optional(),
    purchaseMethods: purchaseMethods.nullable().optional(),
    reviewState: reviewStateOf(AMEND_REVIEW_STATES).optional(),
    ...Object.fromEntries(FIXED.map((field) => [field, z.unknown().optional()])),
  })
  .strict()
  .superRefine((body, ctx) => {
    if (Object.keys(body).length === 0) issue(ctx, [], 'REQUIRED');
    for (const field of FIXED) if (field in body) issue(ctx, [field], 'NOT_AMENDABLE');
  });

export const confirmBody = z
  .object({ reviewState: reviewStateOf(CONFIRM_REVIEW_STATES), advisorPartyId: uuid.nullish(), note: optionalText(500).nullish() })
  .strict()
  .superRefine((body, ctx) => {
    if (given(body.advisorPartyId) && body.reviewState !== 'ADVISOR_CONFIRMED') issue(ctx, ['advisorPartyId'], 'NOT_ALLOWED');
  });

export const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

/** `year` as §58C: digits only (`INVALID_FORMAT`), 2000–2100 (`OUT_OF_RANGE`). */
const year = zod3.transform(z.string(), (value, ctx) => {
  if (!/^\d{1,9}$/.test(value)) {
    ctx.addIssue({ code: 'custom', params: { code: 'INVALID_FORMAT' } });
    return z.NEVER;
  }
  const parsed = Number(value);
  if (parsed < 2000 || parsed > 2100) {
    ctx.addIssue({ code: 'custom', params: { code: 'OUT_OF_RANGE' } });
    return z.NEVER;
  }
  return parsed;
});
export const getQuery = z.object({ year: year.optional() });
/** §59A: `from` and `to` as `year`, `ownerPartyId` a UUID; any other parameter is `400`. */
export const scheduleQuery = z.object({ from: year.optional(), to: year.optional(), ownerPartyId: uuid.optional() });
export const listQuery = z.object({
  status: zod3
    .transform(z.string(), (value) => value.split(','))
    .pipe(zod3.array(z.enum(ASSET_STATUSES)).min(1))
    .optional(),
  year: year.optional(),
});

export const entriesOf = (list: readonly z.infer<typeof entry>[] | null | undefined) =>
  (list ?? []).map((e): UsefulLifeAmendment => ({
    acquisitionId: e.acquisitionId,
    usefulLifeYears: e.usefulLifeYears,
    evidence: {
      source: e.evidence.source,
      date: e.evidence.date,
      documentReference: e.evidence.documentReference ?? null,
      valuationDate: e.evidence.valuationDate,
    },
    ...(e.reviewState === undefined ? {} : { reviewState: e.reviewState }),
    ...(e.advisorPartyId === undefined ? {} : { advisorPartyId: e.advisorPartyId }),
    releaseNote: e.releaseNote ?? null,
    declaredAfa: (e.declaredAfa ?? []).map((r) => ({
      partyId: r.partyId,
      throughYear: r.throughYear,
      amount: r.amount,
      evidenceReference: r.evidenceReference,
    })),
    firstOpenYear: e.firstOpenYear ?? null,
    ...(e.confirmedRelease === undefined
      ? {}
      : {
          confirmedRelease: {
            switchMonth: e.confirmedRelease.switchMonth,
            lastMonth: e.confirmedRelease.lastMonth,
            residualValues: e.confirmedRelease.residualValues.map((r) => ({
              partKey: r.partKey.startsWith('OWNER:') ? `OWNER:${r.partKey.slice(6).toLowerCase()}` : r.partKey,
              amount: r.amount,
            })),
            switchYearForecast: e.confirmedRelease.switchYearForecast,
          },
        }),
  }));

/** §59C: the method entries of a body; `null` (an amend's "remove every entry") is `[]`. */
export const purchaseMethodsOf = (list: readonly z.infer<typeof purchaseMethod>[] | null | undefined) =>
  (list ?? []).map((e): PurchaseMethodAmendment => ({
    acquisitionId: e.acquisitionId,
    consideration: e.consideration,
    method: e.method,
    specialDepreciation: e.specialDepreciation,
    subsidiesReceived: e.subsidiesReceived,
    newBuildingByConversion: e.newBuildingByConversion,
    otherSpecialCase: e.otherSpecialCase,
    otherSpecialCaseNote: e.otherSpecialCaseNote ?? null,
    evidence: { source: e.evidence.source, date: e.evidence.date, documentReference: e.evidence.documentReference ?? null },
    notes: e.notes ?? null,
    ...(e.reviewState === undefined ? {} : { reviewState: e.reviewState }),
    ...(e.advisorPartyId === undefined ? {} : { advisorPartyId: e.advisorPartyId }),
  }));
