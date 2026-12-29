import express, { type Router } from 'express';
import { ENTRY_SHEET_FORMAT, entrySheetFileName } from '../application/index.js';
import type {
  ComponentYear,
  Flag,
  ItemComponent,
  OwnerYear,
  PurchasePartComponent,
  ReleaseBlockView,
  ScheduleComponent,
  StagedSchedule,
  StagedScheduleYear,
} from '../application/index.js';
import type { Money } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { scheduleQuery } from './depreciation-asset-dto.js';
import type { DepreciationAssetCommands } from './depreciation-assets.js';
import { NO_QUERY, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/** The schedule of a DepreciationAsset (api-design.md §59A, §59B; backlogs VC-8-02, VC-8-03). */
export function depreciationScheduleRoutes(commands: DepreciationAssetCommands): Router {
  const router = express.Router();

  /**
   * §59A: the schedule of the purchase, derived on read. `400` for a malformed `assetId`, `from`, `to`, `ownerPartyId`
   * or an unknown parameter, all at once, and `to` < `from` at `to`; no version `ETag` (a derived read).
   */
  router.get('/depreciation-assets/:assetId/schedule', (req, res, next) => {
    const query = readQuery(scheduleQuery, req);
    const errors: { field: string; code: string }[] = [];
    const rawId = req.params['assetId'];
    if (rawId === undefined || !RESOURCE_ID.test(rawId)) errors.push({ field: 'assetId', code: 'INVALID_FORMAT' });
    if (query.ok && query.data.from !== undefined && query.data.to !== undefined && query.data.to < query.data.from)
      errors.push({ field: 'to', code: 'OUT_OF_RANGE' });
    if (errors.length > 0 || !query.ok || rawId === undefined) {
      sendValidationError(res, errors);
      return;
    }
    commands
      .schedule({
        principal: principalOf(res),
        assetId: rawId.toLowerCase(),
        ...(query.data.from === undefined ? {} : { from: query.data.from }),
        ...(query.data.to === undefined ? {} : { to: query.data.to }),
        ownerPartyId: query.data.ownerPartyId ?? null,
      })
      .then((schedule) => res.json(scheduleDto(schedule)))
      .catch(next);
  });

  /**
   * §59I amendment (VC-X-155, rule 1): the entry sheet of a late entry as a Markdown download with its SHA-256 in
   * `X-Entry-Sheet-SHA256`. No query, no `ETag`, `Cache-Control: no-store`; the body is the user's own data and is never
   * logged (the request log names only the path, which holds only the two ids). No AuditRecord (§58S, decided 2026-12-29).
   */
  router.get('/depreciation-assets/:assetId/shorter-life-entries/:acquisitionId/entry-sheet.md', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const errors: { field: string; code: string }[] = [];
    const assetId = req.params['assetId'];
    const acquisitionId = req.params['acquisitionId'];
    if (assetId === undefined || !RESOURCE_ID.test(assetId)) errors.push({ field: 'assetId', code: 'INVALID_FORMAT' });
    if (acquisitionId === undefined || !RESOURCE_ID.test(acquisitionId)) errors.push({ field: 'acquisitionId', code: 'INVALID_FORMAT' });
    if (errors.length > 0 || assetId === undefined || acquisitionId === undefined) {
      sendValidationError(res, errors);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .entrySheet({ principal: principalOf(res), assetId: assetId.toLowerCase(), acquisitionId: acquisitionId.toLowerCase() })
      .then((sheet) => {
        res.status(200);
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Disposition', `attachment; filename="${entrySheetFileName(sheet.assetId, sheet.acquisitionId)}"`);
        res.setHeader('X-Entry-Sheet-SHA256', sheet.sha256);
        res.setHeader('X-Entry-Sheet-Format', ENTRY_SHEET_FORMAT);
        // `end`, not `send`: Express's `send` would add an `ETag`.
        res.end(Buffer.from(sheet.markdown, 'utf8'));
      })
      .catch(next);
  });

  return router;
}

const money = (m: Money | null) => (m === null ? null : m.toJSON());
const flagDto = (f: Flag) => ({ code: f.code, details: f.details });
const releaseDto = (r: ReleaseBlockView | null) =>
  r === null
    ? null
    : { ...r, residualValues: r.residualValues?.map((v) => ({ partKey: v.partKey, ownerPartyId: v.ownerPartyId, amount: v.amount.toJSON() })) ?? null };

/** §59A's response: Money as §86, fractions as `"n/d"`, months as `YYYY-MM`, flags as `{ code, details }`. */
function scheduleDto(s: StagedSchedule) {
  const ownerYear = (o: OwnerYear) => ({
    ownerPartyId: o.ownerPartyId,
    months: o.months,
    fraction: o.fraction,
    amount: money(o.amount),
    residualValue: money(o.residualValue),
    calculationStatus: o.calculationStatus,
    reasons: o.reasons.map(flagDto),
    flags: o.flags.map(flagDto),
  });
  const componentYear = (y: ComponentYear) => ({
    year: y.year,
    rule: y.rule,
    // §59G (purchase components only): the year's rate kind and exact annual fraction.
    ...(y.rate === undefined ? {} : { rate: y.rate }),
    months: y.months,
    amount: money(y.amount),
    cumulative: money(y.cumulative),
    residualValue: money(y.residualValue),
    calculationStatus: y.calculationStatus,
    reasons: y.reasons.map(flagDto),
    owners: y.owners.map(ownerYear),
    notOwned: money(y.notOwned),
    flags: y.flags.map(flagDto),
  });
  // §59B: a component of `kind` `CAPITALIZED_ITEM`.
  const itemComponent = (c: ItemComponent) => ({
    componentId: c.componentId,
    kind: c.kind,
    source: c.source,
    status: c.status,
    reasons: c.reasons.map(flagDto),
    basis: { amount: money(c.basis.amount), netAmount: money(c.basis.netAmount), amountUsed: c.basis.amountUsed },
    // §59F amendment (VC-X-110, item 6): the years of origin of work across a year end; absent on every other item.
    ...(c.yearParts === undefined ? {} : { yearParts: c.yearParts.map((y) => ({ ...y, amount: money(y.amount) })) }),
    start: c.start,
    rate: c.rate,
    end: c.end,
    owners: c.owners.map((o) => ({ ...o, basis: money(o.basis) })),
    notOwned: c.notOwned === null ? null : { share: c.notOwned.share, basis: money(c.notOwned.basis) },
    years: c.years.map(componentYear),
    flags: c.flags.map(flagDto),
  });
  // §59J (VC-X-114): a component of `kind` `PURCHASE_PART`, a buyer's part of a separate asset from the allocation.
  const purchasePartComponent = (c: PurchasePartComponent) => ({
    componentId: c.componentId,
    kind: c.kind,
    acquisitionId: c.acquisitionId,
    allocationId: c.allocationId,
    status: c.status,
    reasons: c.reasons.map(flagDto),
    basis: { amount: money(c.basis.amount), allocatedAmount: money(c.basis.allocatedAmount), amountUsed: c.basis.amountUsed },
    remainingUsefulLife: c.remainingUsefulLife,
    start: c.start,
    rate: c.rate,
    end: c.end,
    owners: c.owners.map((o) => ({ ...o, basis: money(o.basis) })),
    notOwned: null,
    years: c.years.map(componentYear),
    flags: c.flags.map(flagDto),
  });
  const component = (c: ScheduleComponent) => ({
    componentId: c.componentId,
    kind: c.kind,
    acquisitionId: c.acquisitionId,
    acquisitionStatus: c.acquisitionStatus,
    status: c.status,
    reasons: c.reasons.map(flagDto),
    // §59C: the purchase's method entry (without the evidence) with its status, `null` without one.
    method: c.method,
    // §59I Amendment (VC-X-111, rule 1): the three values a release confirms; `null` without a late entry.
    shorterUsefulLifeRelease: releaseDto(c.shorterUsefulLifeRelease ?? null),
    basis: {
      amount: money(c.basis.amount),
      purchasePrice: money(c.basis.purchasePrice),
      acquisitionCosts: money(c.basis.acquisitionCosts),
      excludedCosts: c.basis.excludedCosts.map((e) => ({ category: e.category, purpose: e.purpose, amount: money(e.amount) })),
      // §59D: the costs not in `amount`, and the basis with them (what confirming would give at most).
      unclassifiedCosts: c.basis.unclassifiedCosts.map((u) => ({
        costId: u.costId,
        category: u.category,
        amount: money(u.amount),
        classificationReviewState: u.classificationReviewState,
      })),
      basisAmountWithUnclassified: money(c.basis.amountWithUnclassified),
      allocationId: c.basis.allocationId,
      allocationMethod: c.basis.allocationMethod,
      allocationReviewState: c.basis.allocationReviewState,
      totalAllocableAmount: money(c.basis.totalAllocableAmount),
      buildingAmount: money(c.basis.buildingAmount),
    },
    start: c.start,
    rate: c.rate,
    end: c.end,
    owners: c.owners.map((o) => ({ ...o, basis: money(o.basis) })),
    years: c.years.map(componentYear),
    flags: c.flags.map(flagDto),
  });
  const year = (y: StagedScheduleYear) => ({
    year: y.year,
    status: y.status,
    calculationStatus: y.calculationStatus,
    amount: money(y.amount),
    residualValue: money(y.residualValue),
    owners: y.owners === null ? null : y.owners.map((o) => ({ ownerPartyId: o.ownerPartyId, amount: money(o.amount) })),
    notOwned: money(y.notOwned),
    reasons: y.reasons.map(flagDto),
    flags: y.flags.map(flagDto),
    // §60: the asset's input fingerprint (the record command's precondition) and the year's recording state.
    inputFingerprint: y.inputFingerprint,
    recording: y.recording,
    // VC-X-45: the year's release stage (the highest of its components'); above the released stage it is flagged (`null` without a component).
    stage: y.stage,
  });
  return {
    assetId: s.assetId,
    propertyReferenceId: s.propertyReferenceId,
    assetType: s.assetType,
    level: s.level,
    ownerPartyId: s.ownerPartyId,
    computedOn: s.computedOn,
    range: s.range,
    status: s.status,
    reasons: s.reasons.map(flagDto),
    flags: s.flags.map(flagDto),
    asset: s.asset,
    components: s.components.map((c) =>
      c.kind === 'CAPITALIZED_ITEM' ? itemComponent(c) : c.kind === 'PURCHASE_PART' ? purchasePartComponent(c) : component(c),
    ),
    excludedItems: s.excludedItems,
    years: s.years.map(year),
    review: s.review,
    ruleVersions: s.ruleVersions,
    recordedVersion: s.recordedVersion === null ? null : { ...s.recordedVersion, recordedAt: s.recordedVersion.recordedAt.toISOString() },
    // Only the installation's switch (§60, decided 2026-10-31, third set, open question 10); no figure depends on it.
    recordingEnabled: s.recordingEnabled,
    // VC-X-45: the installation's released stage, reported whatever the switch says (A6); no figure depends on it.
    recordingStage: s.recordingStage,
  };
}
