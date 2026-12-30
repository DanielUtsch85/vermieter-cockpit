import express, { type Response, type Router } from 'express';
import type {
  AmendDepreciationAsset,
  AssetRate,
  ConfirmDepreciationAsset,
  CreateDepreciationAsset,
  DepreciationAsset,
  GetDepreciationAsset,
  GetDepreciationSchedule,
  GetEntrySheet,
  ListPropertyDepreciationAssets,
  PurchaseMethodStatus,
  VoidDepreciationAsset,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import {
  amendBody,
  confirmBody,
  createBody,
  entriesOf,
  getQuery,
  amendedItemsOf,
  itemsOf,
  listQuery,
  purchaseMethodsOf,
  references,
  voidBody,
} from './depreciation-asset-dto.js';
import { depreciationScheduleRoutes } from './depreciation-schedule.js';
import { scheduleVersionRoutes, type ScheduleVersionCommands } from './depreciation-schedule-versions.js';
import { readRouteInput } from './route-input.js';
import { jsonBody } from './validation.js';

export interface DepreciationAssetCommands {
  readonly create: CreateDepreciationAsset;
  readonly get: GetDepreciationAsset;
  readonly listForPropertyReference: ListPropertyDepreciationAssets;
  readonly amend: AmendDepreciationAsset;
  readonly confirm: ConfirmDepreciationAsset;
  readonly void: VoidDepreciationAsset;
  readonly schedule: GetDepreciationSchedule;
  /** §59I amendment (VC-X-155): the entry sheet of a late entry. */
  readonly entrySheet: GetEntrySheet;
}

/** The asset's commands with the recorded schedule versions' (§60). */
export type DepreciationAssetCommandsWithVersions = DepreciationAssetCommands & ScheduleVersionCommands;

/** The DepreciationAsset API (api-design.md §59, §59B; backlogs VC-8-01, VC-8-03). */
export function depreciationAssetRoutes(commands: DepreciationAssetCommandsWithVersions): Router {
  const router = express.Router();

  router.post('/depreciation-assets', jsonBody('64kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { idempotency: true, bodySchema: createBody });
    if (input === undefined) return;
    const body = input.bodyData;
    const separate = body.assetType === 'SEPARATE_ASSET';
    commands
      .create({
        principal: principalOf(res),
        propertyReferenceId: body.propertyReferenceId,
        assetType: separate ? 'SEPARATE_ASSET' : 'BUILDING',
        buildingCompletionYear: body.buildingCompletionYear ?? null,
        description: body.description ?? null,
        usefulLifeYears: body.usefulLifeYears ?? null,
        usefulLifeBasis: body.usefulLifeBasis ?? null,
        acquiredOn: body.acquiredOn ?? null,
        items: itemsOf(body.items ?? []),
        sourceReferences: references(body.sourceReferences),
        depreciationMethod: separate ? 'LINEAR_7_1' : 'LINEAR_7_4',
        reviewState: body.reviewState ?? 'UNREVIEWED',
        advisorPartyId: body.advisorPartyId ?? null,
        // On create an entry's state defaults to UNREVIEWED and its advisor to none.
        shorterUsefulLives: entriesOf(body.shorterUsefulLives).map((e) => ({
          ...e,
          reviewState: e.reviewState ?? 'UNREVIEWED',
          advisorPartyId: e.advisorPartyId ?? null,
          releaseNote: e.releaseNote ?? null,
          declaredAfa: e.declaredAfa ?? [],
          firstOpenYear: e.firstOpenYear ?? null,
        })),
        // §59C: likewise for a method entry.
        purchaseMethods: purchaseMethodsOf(body.purchaseMethods).map((e) => ({
          ...e,
          reviewState: e.reviewState ?? 'UNREVIEWED',
          advisorPartyId: e.advisorPartyId ?? null,
        })),
        notes: body.notes ?? null,
        ...input.idempotency,
      })
      .then(({ asset, replayed, methods }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        res.setHeader('Location', `/api/v1/depreciation-assets/${asset.id}`);
        sendAsset(res.status(201), asset, null, methods);
      })
      .catch(next);
  });

  router.get('/depreciation-assets/:assetId', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: getQuery, id: 'assetId' });
    if (input === undefined) return;
    const { id: assetId, queryData } = input;
    commands
      .get({ principal: principalOf(res), assetId, ...(queryData.year === undefined ? {} : { year: queryData.year }) })
      .then(({ asset, rate, methods }) => sendAsset(res, asset, rate, methods))
      .catch(next);
  });

  router.get('/property-references/:propertyReferenceId/depreciation-assets', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'propertyReferenceId' });
    if (input === undefined) return;
    const { id: propertyReferenceId, queryData } = input;
    commands
      .listForPropertyReference({
        principal: principalOf(res),
        propertyReferenceId,
        statuses: queryData.status ?? null,
        ...(queryData.year === undefined ? {} : { year: queryData.year }),
      })
      .then((items) => res.json({ items: items.map(({ asset, rate, methods }) => assetDto(asset, rate, methods)) }))
      .catch(next);
  });

  router.post('/depreciation-assets/:assetId/amend', jsonBody('64kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'assetId', ifMatch: true, bodySchema: amendBody });
    if (input === undefined) return;
    const assetId = input.id;
    const body = input.bodyData;
    commands
      .amend({
        principal: principalOf(res),
        assetId,
        ...(body.buildingCompletionYear === undefined ? {} : { buildingCompletionYear: body.buildingCompletionYear }),
        ...(body.description === undefined ? {} : { description: body.description }),
        ...(body.usefulLifeYears === undefined ? {} : { usefulLifeYears: body.usefulLifeYears }),
        ...(body.usefulLifeBasis === undefined ? {} : { usefulLifeBasis: body.usefulLifeBasis }),
        ...(body.acquiredOn === undefined ? {} : { acquiredOn: body.acquiredOn }),
        ...(body.items === undefined ? {} : { items: amendedItemsOf(body.items) }),
        ...(body.sourceReferences === undefined ? {} : { sourceReferences: references(body.sourceReferences) }),
        ...(body.notes === undefined ? {} : { notes: body.notes }),
        ...(body.shorterUsefulLives === undefined ? {} : { shorterUsefulLives: entriesOf(body.shorterUsefulLives) }),
        ...(body.purchaseMethods === undefined ? {} : { purchaseMethods: purchaseMethodsOf(body.purchaseMethods) }),
        ...(body.reviewState === undefined ? {} : { reviewState: body.reviewState }),
        ...input.expected,
      })
      .then(({ asset, methods }) => sendAsset(res, asset, null, methods))
      .catch(next);
  });

  router.post('/depreciation-assets/:assetId/confirm', jsonBody('32kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'assetId', ifMatch: true, bodySchema: confirmBody });
    if (input === undefined) return;
    const assetId = input.id;
    commands
      .confirm({
        principal: principalOf(res),
        assetId,
        reviewState: input.bodyData.reviewState,
        advisorPartyId: input.bodyData.advisorPartyId ?? null,
        note: input.bodyData.note ?? null,
        ...input.expected,
      })
      .then(({ asset, methods }) => sendAsset(res, asset, null, methods))
      .catch(next);
  });

  router.post('/depreciation-assets/:assetId/void', jsonBody('32kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'assetId', ifMatch: true, bodySchema: voidBody });
    if (input === undefined) return;
    const assetId = input.id;
    commands
      .void({
        principal: principalOf(res),
        assetId,
        reason: input.bodyData.reason,
        ...input.expected,
      })
      .then(({ asset, methods }) => sendAsset(res, asset, null, methods))
      .catch(next);
  });
  router.use(depreciationScheduleRoutes(commands));
  router.use(scheduleVersionRoutes(commands));

  return router;
}

/** A single asset with its version as `ETag` for the next `If-Match` (§16.1); a command answers `rate: null` (§59). */
function sendAsset(res: Response, asset: DepreciationAsset, rate: AssetRate | null, methods: readonly PurchaseMethodStatus[]): void {
  res.setHeader('ETag', `"${asset.version}"`);
  res.json(assetDto(asset, rate, methods));
}

function assetDto(a: DepreciationAsset, rate: AssetRate | null, methods: readonly PurchaseMethodStatus[]) {
  return {
    assetId: a.id,
    mreRealmId: a.mreRealmId,
    propertyReferenceId: a.propertyReferenceId,
    assetType: a.assetType,
    status: a.status,
    buildingCompletionYear: a.buildingCompletionYear,
    // §59B: a separate asset's fields, `null` on a building.
    description: a.description,
    usefulLifeYears: a.usefulLifeYears,
    usefulLifeBasis: a.usefulLifeBasis,
    acquiredOn: a.acquiredOn,
    items:
      a.assetType === 'SEPARATE_ASSET'
        ? a.items.map((i) => ({ sourceType: i.sourceType, sourceId: i.sourceId, sourcePosition: i.sourcePosition, role: i.role }))
        : null,
    sourceReferences: a.sourceReferences,
    depreciationMethod: a.depreciationMethod,
    reviewState: a.reviewState,
    advisorPartyId: a.advisorPartyId,
    shorterUsefulLives: a.shorterUsefulLives.map((e) => ({
      acquisitionId: e.acquisitionId,
      usefulLifeYears: e.usefulLifeYears,
      evidence: {
        source: e.evidence.source,
        date: e.evidence.date,
        // §59G: the Bewertungsstichtag apart from the document's date; `null` on an entry from before 0056.
        valuationDate: e.evidence.valuationDate,
        documentReference: e.evidence.documentReference,
      },
      reviewState: e.reviewState,
      advisorPartyId: e.advisorPartyId,
      releaseNote: e.releaseNote,
      // §59G Part 2: the declared AfA per owner, in `partyId` order (`[]` for none).
      declaredAfa: e.declaredAfa.map((r) => ({
        partyId: r.partyId,
        throughYear: r.throughYear,
        amount: r.amount,
        evidenceReference: r.evidenceReference,
      })),
      // §59I: the first open year of the release, `null` for none (DE does not check it).
      firstOpenYear: e.firstOpenYear,
    })),
    // §59C: each entry with its derived status and causes (`[]` on a separate asset).
    purchaseMethods: a.purchaseMethods.map((e) => {
      const status = methods.find((m) => m.acquisitionId === e.acquisitionId);
      return {
        acquisitionId: e.acquisitionId,
        consideration: e.consideration,
        method: e.method,
        specialDepreciation: e.specialDepreciation,
        subsidiesReceived: e.subsidiesReceived,
        newBuildingByConversion: e.newBuildingByConversion,
        otherSpecialCase: e.otherSpecialCase,
        otherSpecialCaseNote: e.otherSpecialCaseNote,
        evidence: { source: e.evidence.source, date: e.evidence.date, documentReference: e.evidence.documentReference },
        reviewState: e.reviewState,
        advisorPartyId: e.advisorPartyId,
        notes: e.notes,
        methodStatus: status?.methodStatus ?? null,
        causes: status?.causes ?? null,
      };
    }),
    notes: a.notes,
    voidedAt: a.voidedAt?.toISOString() ?? null,
    voidReason: a.voidReason,
    createdAt: a.createdAt.toISOString(),
    version: a.version,
    rate: rate === null ? null : rateDto(rate),
  };
}

function rateDto(r: AssetRate) {
  return {
    year: r.year,
    rule: r.rule === null ? null : { ruleCode: r.rule.ruleCode, version: r.rule.version },
    band: r.band,
    ratePercent: r.ratePercent,
    rate: r.rate,
    legalBasis: r.legalBasis,
    shorterThanYears: r.shorterThanYears,
    reasons: r.reasons,
    shorterUsefulLives: r.shorterUsefulLives.map((e) => ({
      acquisitionId: e.acquisitionId,
      rate: e.rate,
      ratePercent: e.ratePercent,
      applies: e.applies,
      reasons: e.reasons,
    })),
  };
}
