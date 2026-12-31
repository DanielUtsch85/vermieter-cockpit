import express, { type Router } from 'express';
import { z } from 'zod';
import {
  treatmentPartsJson,
  type AfaItem,
  type AfaLine,
  type ItemFlag,
  type TaxYearItem,
  type TaxYearLine,
  type TaxYearSection,
  type TaxYearTotals,
  type TaxYearUse,
  type TaxYearView,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { distributionDto, flagsDto, plain, ref, uuid } from './tax-classification-dto.js';
import type { TaxationCommands } from './tax-classifications.js';
import { readQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/** §58C: only `ownerPartyId`; any other parameter is `400`. */
const taxYearQuery = z.object({ ownerPartyId: uuid.optional() });

/** The tax-year view per PropertyReference and per owner (api-design.md §58C, VC-7-04; §58D, VC-X-29; the AfA, VC-8-05). */
export function taxYearRoutes(commands: TaxationCommands): Router {
  const router = express.Router();

  /**
   * §58C: the tax-year view. `400` for a malformed id, `year` (`INVALID_FORMAT` for anything but digits, `OUT_OF_RANGE`
   * outside 2000–2100), `ownerPartyId` or an unknown parameter; no version `ETag` (a derived read).
   */
  router.get('/property-references/:propertyReferenceId/tax-years/:year', (req, res, next) => {
    const query = readQuery(taxYearQuery, req);
    const errors: { field: string; code: string }[] = [];
    const rawId = req.params['propertyReferenceId'];
    if (rawId === undefined || !RESOURCE_ID.test(rawId)) errors.push({ field: 'propertyReferenceId', code: 'INVALID_FORMAT' });
    const rawYear = req.params['year'] ?? '';
    const year = Number(rawYear);
    if (!/^\d{1,9}$/.test(rawYear)) errors.push({ field: 'year', code: 'INVALID_FORMAT' });
    else if (year < 2000 || year > 2100) errors.push({ field: 'year', code: 'OUT_OF_RANGE' });
    if (errors.length > 0 || !query.ok) {
      sendValidationError(res, errors);
      return;
    }
    commands
      .taxYear({
        principal: principalOf(res),
        propertyReferenceId: rawId.toLowerCase(),
        year,
        ownerPartyId: query.data.ownerPartyId ?? null,
      })
      .then((view) => res.json(taxYearDto(view)))
      .catch(next);
  });

  return router;
}

/**
 * An item flag in the one shape of every item kind, `{ code, level, details }` (§58C "Follow-up: the level on the item
 * flags", Entscheidung des Projektinhabers, 2026-11-09; the AfA items' since §58T's follow-up, 2026-11-07).
 */
const itemFlagsDto = (flags: readonly ItemFlag[]) => flags.map((f) => ({ code: f.code, level: f.level, details: plain(f.details) }));

const refundDto = (r: TaxYearItem['refund']) =>
  r === null ? null : { kind: r.kind, ofYear: r.ofYear, ofYearSource: r.ofYearSource, presentation: r.presentation, line: r.line };

const loanAllocationDto = (a: TaxYearItem['loanAllocation']) =>
  a === null
    ? null
    : {
        loanId: a.loanId,
        // §58L: the interest period and its runs of days with one set (P's share in each).
        interestPeriod: a.interestPeriod === null ? null : { from: a.interestPeriod.from, until: a.interestPeriod.until, source: a.interestPeriod.source },
        segments: a.segments.map((s) => ({
          from: s.from,
          until: s.until,
          allocationSetId: s.allocationSetId,
          basis: s.basis,
          share: s.share,
          // §58V: the segment set's part outside letting, null without.
          outsideLettingShare: s.outsideLettingShare,
        })),
        allocationSetId: a.allocationSetId,
        validFrom: a.validFrom,
        validUntil: a.validUntil,
        basis: a.basis,
        share: a.share,
        propertyPart: a.propertyPart?.toJSON() ?? null,
        // §58E: the set's ACTIVE tax confirmation (a multi-entry PURCHASE_PRICE set only), else null.
        taxConfirmation: a.taxConfirmation ?? null,
        // §58V: the split's part outside letting (listed, never summed), null without.
        outsideLetting: a.outsideLetting === null ? null : { share: a.outsideLetting.share, part: a.outsideLetting.part.toJSON() },
      };

function taxYearItemDto(i: TaxYearItem) {
  const attribution = i.attribution as {
    readonly rule: { ruleCode: string; version: number } | null;
    readonly bookingYear?: number;
    readonly proposedYear: number;
    readonly overridden: boolean;
  } | null;
  return {
    sourceType: i.sourceType,
    sourceId: i.sourceId,
    sourcePosition: i.sourcePosition,
    transactionId: i.transactionId,
    date: i.date,
    dateSource: i.dateSource,
    taxYear: i.taxYear,
    direction: i.direction,
    amount: i.amount.toJSON(),
    lineAmount: i.lineAmount?.toJSON() ?? null,
    taxCategory: i.taxCategory,
    treatment: i.treatment,
    reviewState: i.reviewState,
    origin: i.origin,
    classificationId: i.classificationId,
    rule: ref(i.rule),
    treatmentRule: ref(i.treatmentRule),
    attribution:
      attribution === null
        ? null
        : {
            rule: ref(attribution.rule),
            ...(attribution.bookingYear === undefined ? {} : { bookingYear: attribution.bookingYear }),
            proposedYear: attribution.proposedYear,
            overridden: attribution.overridden,
          },
    refund: refundDto(i.refund),
    distribution:
      i.distribution === null
        ? null
        : {
            ...distributionDto(i.distribution),
            yearAmount: i.distribution.yearAmount.toJSON(),
            ...(i.distribution.ownerParts === null ? {} : { ownerParts: i.distribution.ownerParts.map((p) => ({ year: p.year, amount: p.amount.toJSON() })) }),
          },
    suggestion: plain(i.suggestion),
    share: i.share === null ? null : { ownershipId: i.share.ownershipId, share: i.share.share, amount: i.share.amount?.toJSON() ?? null },
    flags: itemFlagsDto(i.flags),
    // §58D, §58L: the Loan's sets over the interest period and the property's part, on an item from a Loan's interest split only.
    loanAllocation: loanAllocationDto(i.loanAllocation),
    // §59F, VC-X-38 Part 2: the part of a partially treated source the item stands for (`lineAmount` its amount); VC-X-156:
    // the part before the transfer with `kind` and `category`.
    ...(i.treatmentPart === undefined ? {} : { treatmentPart: treatmentPartsJson([i.treatmentPart])[0] }),
    // "nicht zugeordnet" (§58C, §58D): the reason, the candidates and the source's own tax meaning or the Loan's allocations.
    ...(i.notAttributed === null ? {} : { reason: i.notAttributed.reason, candidates: i.notAttributed.candidates, href: i.notAttributed.href }),
    // §58L: a Loan's split: its interest period and the days without a set.
    ...(i.notAttributed?.uncovered === undefined
      ? {}
      : {
          interestPeriod:
            i.notAttributed.interestPeriod == null
              ? null
              : { from: i.notAttributed.interestPeriod.from, until: i.notAttributed.interestPeriod.until, source: i.notAttributed.interestPeriod.source },
          uncovered: i.notAttributed.uncovered.map((u) => ({ from: u.from, until: u.until })),
        }),
  };
}

const subtotalsDto = (s: TaxYearLine['subtotals']) => (s === null ? null : { immediate: s.immediate.toJSON(), distributed82b: s.distributed82b.toJSON() });

/** An AfA item (§58C "VC-8-05"): no `transactionId`, no `direction`, no split. */
const afaItemDto = (i: AfaItem) => ({
  assetId: i.assetId,
  assetType: i.assetType,
  description: i.description,
  componentId: i.componentId,
  kind: i.kind,
  acquisitionId: i.acquisitionId,
  source: i.source,
  basis: i.basis?.toJSON() ?? null,
  rate: i.rate,
  start: i.start,
  months: i.months,
  amount: i.amount.toJSON(),
  rule: ref(i.rule),
  share:
    i.share === null
      ? null
      : {
          ownershipId: i.share.ownershipId,
          share: i.share.share,
          amount: i.share.amount.toJSON(),
          ownershipIds: i.share.ownershipIds,
          partKey: i.share.partKey,
        },
  href: i.href,
  // §58T follow-up (Entscheidung des Projektinhabers, 2026-11-07): each AfA item flag with its level as raised.
  flags: itemFlagsDto(i.flags),
});

const lineHead = (l: Omit<TaxYearLine, 'items'> | Omit<AfaLine, 'items'>) => ({
  line: l.line,
  taxCategory: l.taxCategory,
  total: l.total.toJSON(),
  itemCount: l.itemCount,
  subtotals: subtotalsDto(l.subtotals),
});

/** The cash lines, then (Werbungskosten) `AFA_BUILDING` and `AFA_SEPARATE_ASSETS` after `OTHER_EXPENSE`. */
const sectionDto = (s: TaxYearSection) => ({
  total: s.total.toJSON(),
  lines: [
    ...s.lines.map((l) => ({ ...lineHead(l), items: l.items.map(taxYearItemDto) })),
    ...(s.afaLines ?? []).map((l) => ({ ...lineHead(l), items: l.items.map(afaItemDto) })),
  ],
});

/** A capitalised item names the AfA component it became (VC-8-05). */
const capitalizedItemDto = (i: TaxYearItem) => ({
  ...taxYearItemDto(i),
  component:
    i.component === undefined || i.component === null
      ? null
      : {
          assetId: i.component.assetId,
          assetType: i.component.assetType,
          componentId: i.component.componentId,
          computable: i.component.computable,
          reasons: flagsDto(i.component.reasons),
        },
});

const depreciationDto = (d: TaxYearView['depreciation']) => ({
  status: d.status,
  amount: d.amount?.toJSON() ?? null,
  assets: d.assets.map((a) => ({ ...a, amount: a.amount?.toJSON() ?? null, reasons: flagsDto(a.reasons) })),
  gaps: d.gaps.map((g) => ({ ...g, details: plain(g.details) })),
  note: d.note,
});

const resultDto = (r: TaxYearView['result']) => ({ amount: r.amount.toJSON(), kind: r.kind, basis: r.basis });

function totalsDto(t: TaxYearTotals) {
  const summary = (s: TaxYearTotals['werbungskosten']) => ({
    total: s.total.toJSON(),
    lines: [...s.lines.map(lineHead), ...(s.afaLines ?? []).map(lineHead)],
  });
  return {
    einnahmen: summary(t.einnahmen),
    werbungskosten: summary(t.werbungskosten),
    result: resultDto(t.result),
    capitalized: { total: t.capitalized.total.toJSON() },
  };
}

/** Exported for the cockpit's types only (`client-contract.ts`, VC-X-131 code PR 1); the answer is unchanged. */
export function taxYearDto(v: TaxYearView) {
  return {
    propertyReferenceId: v.propertyReferenceId,
    year: v.year,
    ownerPartyId: v.ownerPartyId,
    level: v.level,
    computedOn: v.computedOn,
    einnahmen: sectionDto(v.einnahmen),
    werbungskosten: sectionDto(v.werbungskosten),
    depreciation: depreciationDto(v.depreciation),
    result: resultDto(v.result),
    capitalized: { total: v.capitalized.total.toJSON(), items: v.capitalized.items.map(capitalizedItemDto) },
    notInView: { items: v.notInView.items.map(taxYearItemDto) },
    unclassified: { items: v.unclassified.items.map(taxYearItemDto) },
    notAttributed: { items: v.notAttributed.items.map(taxYearItemDto) },
    acquisitions: v.acquisitions.map((a) => ({
      acquisitionId: a.acquisitionId,
      transferDate: a.transferDate,
      window: a.window,
      status: a.status,
      final: a.final,
      notFinalReasons: a.notFinalReasons,
      href: a.href,
    })),
    owners: v.owners === null ? null : v.owners.map((o) => ({ ownerPartyId: o.ownerPartyId, ownershipIds: o.ownershipIds, ...totalsDto(o) })),
    notOwned: v.notOwned === null ? null : totalsDto(v.notOwned),
    flags: flagsDto(v.flags),
    review: v.review,
    ruleVersions: v.ruleVersions,
    use: useDto(v.use),
  };
}

/** §58ZA rule 10 (VC-X-134): the year's use after `ruleVersions`; the rents as money, the fractions as integer strings. */
function useDto(u: TaxYearUse) {
  return {
    statementId: u.statementId,
    periods: u.periods.map((p) => ({
      from: p.from,
      until: p.until,
      days: p.days,
      use: p.use,
      agreedRent: p.agreedRent?.toJSON() ?? null,
      localRent: p.localRent?.toJSON() ?? null,
      localRentBasis: p.localRentBasis,
      ratio: p.ratio,
      ratioPercent: p.ratioPercent,
      forecast: p.forecast,
      band: p.band,
      tier: p.tier,
      share: p.share,
      applied: p.applied,
    })),
    uncovered: u.uncovered.map((r) => ({ from: r.from, until: r.until, days: r.days })),
    ruleVersion: u.ruleVersion,
  };
}
