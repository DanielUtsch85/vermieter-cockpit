import type { BusinessDate, RuleRegistry, RuleVersion } from '../../shared/index.js';
import type { DepreciationAsset } from './asset.js';
import { NOT_OWNED_PART } from './capitalized-item.js';
import { ZERO, add, byText, frac, monthLabel, monthOf, yearOfDate, type Frac, type RateEntry } from './exact.js';
import { bandRate, spreadRate, usefulLifeRate, type ItemContext, type ItemPart, type ItemWork, type PartRate, type Reading } from './item-part.js';
import { walkPools } from './item-pools.js';
import { remainingLifeRate } from './purchase-part.js';
import { splitBasis } from './year-parts.js';
import { buildingRuleOn } from './rate.js';
import { accumulateMonths, closedSeriesOf, monthsOf } from './purchase-tenure.js';
import { nominalMonths, type Part, type ResidualPlan, type Work } from './purchase-work.js';
import { heldAtSwitch } from './residual-value.js';
import { switchPlanOf } from './shorter-life.js';
import { AFA_BUILDING_LINEAR, type BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import { RANGE_MAX_YEAR } from './schedule-model.js';
import { entriesOf } from './version-inputs.js';
import type { VersionComponent, VersionEntry, VersionInputs, VersionPart } from './version-model.js';

/**
 * Stage 2 from stored inputs (api-design.md §60 "Reproducible"): a recorded version's components and owner parts,
 * read back from their rows, rebuilt as the derivation's components under work and run through the very same arithmetic
 * (`nominalMonths`, `accumulateMonths`, `walkPools`, `entriesOf`), under the rule versions the registry has. No
 * snapshot, no Ownership, no Acquisition is read: only the stored inputs.
 */

const parseFrac = (text: string): Frac => {
  const [n, d] = text.split('/') as [string, string];
  return frac(BigInt(n), BigInt(d));
};

/** The stored still-held fraction of a month: the last row at or before it (the first row's before the first). */
function fractionAtOf(rows: VersionPart['fractions']): ((m: number) => Frac) | null {
  if (rows.length === 0) return null;
  const steps = rows.map((r) => ({ m: monthOf(`${r.month}-01` as BusinessDate), f: parseFrac(r.fraction) }));
  return (m: number) => {
    let value = steps[0]?.f ?? ZERO;
    for (const s of steps) if (s.m <= m) value = s.f;
    return value;
  };
}

const emptyReading = (): Reading => ({ monthly: new Map(), counted: new Map(), lastMonth: null, exhaustedMonth: null });

/** The stored inputs as the derivation's components under work, their months and pools walked. */
export function rebuildWorks(inputs: VersionInputs, registry: RuleRegistry): { readonly works: Work[]; readonly itemWorks: ItemWork[] } {
  const facts = inputs.asset;
  const asset = {
    assetType: facts.assetType,
    buildingCompletionYear: facts.buildingCompletionYear,
    usefulLifeYears: facts.usefulLifeYears,
    acquiredOn: facts.acquiredOn,
  } as unknown as DepreciationAsset;
  const versions = registry.versions(AFA_BUILDING_LINEAR) as readonly RuleVersion<BuildingLinearParameters>[];
  const supportedFrom = versions[0]?.effectiveFrom ?? null;
  const supportedYear = supportedFrom === null ? RANGE_MAX_YEAR + 1 : yearOfDate(supportedFrom);
  const partsByPool = new Map<string, { w: Work; p: Part }[]>();

  const works: Work[] = [];
  for (const c of inputs.components.filter((x) => x.kind === 'ACQUISITION' && x.computable)) {
    const work = purchaseWork(c, registry, facts.buildingCompletionYear, supportedYear);
    works.push(work);
    c.parts.forEach((stored, i) => {
      const p = work.parts[i] as Part;
      if (stored.poolKey !== null) partsByPool.set(stored.poolKey, [...(partsByPool.get(stored.poolKey) ?? []), { w: work, p }]);
    });
  }

  const ctx: ItemContext = { registry, asset, assetReasons: [], works, ownerships: [], acquisitions: [] };
  const separate = facts.assetType === 'SEPARATE_ASSET';
  const itemWorks: ItemWork[] = inputs.components
    // §60B (VC-X-119): a stored purchase part is rebuilt as the derivation builds it, an item's series of its own.
    .filter((x) => (x.kind === 'CAPITALIZED_ITEM' || x.kind === 'PURCHASE_PART') && x.computable)
    .map((c) => itemWork(c, ctx, separate, partsByPool));
  walkPools(ctx, itemWorks);
  return { works, itemWorks };
}

function purchaseWork(c: VersionComponent, registry: RuleRegistry, completionYear: number | null, supportedYear: number): Work {
  const start = c.start.date as BusinessDate;
  const firstMonth = monthOf(`${c.start.month as string}-01` as BusinessDate);
  // §59G/§59I: a stored shorter life applies from the start, or from its switch `S` through `L`: the stored Stichtag, the
  // document's date and the first open year re-derive both under the registry's parameters (`switchPlanOf`, the same
  // function the schedule uses). A recorded component is computable, so its release was complete and its declared AfA
  // matched. No type cast.
  const years = c.rate.kind === 'SHORTER_USEFUL_LIFE' ? c.rate.usefulLifeYears : null;
  const valuationDate = c.acquisition?.shorterLifeValuationDate ?? null;
  const firstYear = Math.floor(firstMonth / 12);
  const versions = registry.versions(AFA_BUILDING_LINEAR) as readonly RuleVersion<BuildingLinearParameters>[];
  const shorterParameters = (buildingRuleOn(registry, firstYear) ?? versions[versions.length - 1])?.parameters.shorterUsefulLife;
  const plan =
    years === null || valuationDate === null || shorterParameters === undefined
      ? null
      : switchPlanOf({
          firstMonth,
          valuationDate,
          evidenceDate: c.acquisition?.shorterLifeEvidenceDate ?? valuationDate,
          firstOpenYear: c.acquisition?.shorterLifeFirstOpenYear ?? null,
          usefulLifeYears: years,
          parameters: shorterParameters,
        });
  const residual: ResidualPlan | null =
    plan !== null && plan.kind === 'SWITCH' && years !== null
      ? {
          switchMonth: plan.switchMonth,
          lastMonth: plan.lastMonth,
          fromYear: Math.floor(plan.switchMonth / 12),
          usefulLifeYears: years,
          fromStart: plan.fromStart,
        }
      : null;
  // §59K (VC-X-160): an entry from the start held back to its first open year runs at `1/n` before `S`, as the derivation.
  const entry: RateEntry | undefined =
    years !== null && (residual === null || residual.fromStart)
      ? { usefulLifeYears: years, reviewState: c.acquisition?.shorterLifeReviewState === 'ADVISOR_CONFIRMED' ? 'ADVISOR_CONFIRMED' : 'CONFIRMED' }
      : undefined;
  const nominal =
    completionYear === null
      ? { monthly: new Map<number, Frac>(), rates: new Map(), yearsWithoutRule: [], lastMonth: null }
      : nominalMonths(registry, { firstMonth, startYear: yearOfDate(start), completionYear, entry, supportedYear, residual });
  // §59K: the band-rate series beside it; each owner's stored declared AfA through `O − 1` picks the series (`closedSeriesOf`).
  const bandMonthly =
    residual?.fromStart === true && completionYear !== null
      ? nominalMonths(registry, { firstMonth, startYear: yearOfDate(start), completionYear, entry: undefined, supportedYear, residual }).monthly
      : null;
  const declaredOf = (partyId: string | null) =>
    c.acquisition?.shorterLifeDeclaredAfa?.find((r) => r.partyId === partyId && residual !== null && r.throughYear === residual.fromYear - 1)?.amount;
  const parts: Part[] = c.parts.map((stored) => {
    const fractionAt = fractionAtOf(stored.fractions);
    const part: Part = {
      ownerPartyId: stored.ownerPartyId as string,
      ownershipId: stored.ownershipIds[0] ?? '',
      share: parseFrac(stored.share),
      shareBefore: ZERO,
      acquired: parseFrac(stored.weight),
      weight: parseFrac(stored.weight),
      basisCents: stored.basis,
      tenureEnd: stored.lastDay,
      hasTenure: fractionAt !== null,
      lastDay: stored.lastDay,
      lastDaySource: stored.lastDaySource,
      changes: [],
      missingFrom: null,
      years: new Map(),
      disposals: new Map(),
      fractionAt,
      residualStop: null,
    };
    const spread =
      residual !== null && fractionAt !== null && heldAtSwitch(fractionAt, residual.switchMonth) === 'FULL'
        ? { switchMonth: residual.switchMonth, basisCents: stored.basis }
        : undefined;
    const months = { firstMonth, lastMonth: nominal.lastMonth, monthly: nominal.monthly, bandMonthly };
    part.closedSeries =
      spread !== undefined && fractionAt !== null && residual?.fromStart === true
        ? closedSeriesOf(months, fractionAt, stored.basis, spread.switchMonth, declaredOf(stored.ownerPartyId))
        : null;
    if (fractionAt !== null) accumulateMonths(monthsOf(months, part), part, fractionAt, spread);
    return part;
  });
  return {
    acquisition: { id: c.acquisition?.acquisitionId ?? '' } as Work['acquisition'],
    componentId: c.componentId,
    start,
    ownedFrom: start,
    firstMonth,
    firstYear: Math.floor(firstMonth / 12),
    cost: {} as Work['cost'],
    reasons: [],
    flags: [],
    entry: undefined,
    rateEntry: entry,
    shorterLife: { kind: 'NOT_JUDGED' },
    shorterLifeFrom: null,
    residual,
    // A recorded component is computable, so its method entry was a confirmed STANDARD one (§59C); the arithmetic does not read it.
    method: null,
    release: null,
    parts,
    computable: nominal.lastMonth !== null,
    monthly: nominal.monthly,
    bandMonthly,
    lastMonth: nominal.lastMonth,
    rates: nominal.rates,
  };
}

function itemWork(c: VersionComponent, ctx: ItemContext, separate: boolean, pools: Map<string, { w: Work; p: Part }[]>): ItemWork {
  const { registry, asset } = ctx;
  const itemDate = c.item?.itemDate ?? (c.start.date as BusinessDate);
  const versions = registry.versions(AFA_BUILDING_LINEAR) as readonly RuleVersion<BuildingLinearParameters>[];
  const rule = buildingRuleOn(registry, yearOfDate(itemDate)) ?? versions[versions.length - 1];
  const rateOf = (p: VersionPart): PartRate | null => {
    switch (p.rateKind) {
      case 'USEFUL_LIFE':
        return usefulLifeRate(registry, asset);
      case 'SHORTER_USEFUL_LIFE': {
        // §59G Part 2: with its pool's shorter-life purchase to that purchase's last month `L` (from its switch, or from
        // its first month for an evidence from the start), as the derivation's `spreadRate`.
        const pool = p.poolKey === null ? [] : (pools.get(p.poolKey) ?? []);
        const governing = pool.map(({ w }) => w).find((w) => [...w.rates.values()].some((r) => r.kind === 'SHORTER_USEFUL_LIFE'));
        if (governing === undefined || governing.lastMonth === null || governing.firstMonth === null) {
          const years = BigInt(p.usefulLifeYears ?? 0);
          return {
            kind: 'SHORTER_USEFUL_LIFE',
            usefulLifeYears: p.usefulLifeYears,
            annualOf: (y) => (buildingRuleOn(registry, y) === undefined || years < 1n ? undefined : frac(1n, years)),
          };
        }
        return spreadRate(registry, asset, {
          // §59K edge case 8: an entry from the start held back to its first open year, as `FROM_START` before `S` and
          // spread again from `S` (`restartMonth`), as the derivation's guard.
          switchMonth: governing.residual === null || governing.residual.fromStart ? governing.firstMonth : governing.residual.switchMonth,
          restartMonth:
            governing.residual?.fromStart === true && governing.residual.switchMonth <= governing.lastMonth ? governing.residual.switchMonth : undefined,
          lastMonth: governing.lastMonth,
          usefulLifeYears: p.usefulLifeYears ?? 0,
          firstMonth: monthOf(`${p.firstMonth}-01` as BusinessDate),
        });
      }
      case 'BAND':
        return bandRate(registry, asset);
      case 'REMAINING_USEFUL_LIFE': {
        // §60B rule 6: 1/R a month from the stored start through `start + R − 1`, the continuation after a partial sale
        // `(1 − used)/(L − m + 1)` (`remainingLifeRate`, the very function the derivation uses).
        const months = c.purchasePart?.remainingUsefulLifeMonths;
        if (months === undefined || c.start.month === null) return null;
        return remainingLifeRate(ctx, months, monthOf(`${c.start.month}-01` as BusinessDate) + months - 1);
      }
      default:
        return null;
    }
  };
  // §59F amendment (VC-X-110, item 11): an owner's stored part of an item across a year end is split again by the stored
  // year parts, exactly as the derivation splits it (`splitBasis`, each part from January of its year, never before the
  // owner's first month); every other item's stored part is one part, as before.
  const yearParts = c.item?.yearParts;
  let cumulative = ZERO;
  const years = (yearParts ?? []).map((y) => {
    cumulative = add(cumulative, parseFrac(y.share));
    return { year: y.year, cumulative };
  });
  const pieces = (stored: VersionPart) => {
    const storedFirst = monthOf(`${stored.firstMonth}-01` as BusinessDate);
    if (yearParts === undefined) return [{ basisCents: stored.basis, firstMonth: storedFirst, year: undefined }];
    const amounts = splitBasis(stored.basis, years);
    return years.flatMap((y, k) =>
      amounts[k] === 0n ? [] : [{ basisCents: amounts[k] as bigint, firstMonth: Math.max(y.year * 12, storedFirst), year: y.year }],
    );
  };
  const parts: ItemPart[] = c.parts
    .flatMap((stored) => pieces(stored).map((piece) => ({ stored, ...piece })))
    .map(({ stored, basisCents, firstMonth, year }) => {
      const fractionAt = fractionAtOf(stored.fractions) ?? (() => ZERO);
      const purchases = stored.poolKey === null ? [] : [...(pools.get(stored.poolKey) ?? [])];
      purchases.sort((x, y) => byText(x.w.ownedFrom, y.w.ownedFrom) || byText(x.w.componentId, y.w.componentId));
      return {
        ...(year === undefined ? {} : { year }),
        participant: stored.ownerPartyId ?? NOT_OWNED_PART,
        ownershipIds: stored.ownershipIds,
        share: parseFrac(stored.share),
        basisCents,
        firstMonth,
        tenureFrom: stored.tenureFrom,
        lastDay: stored.lastDay,
        lastDaySource: stored.lastDaySource,
        missingFrom: null,
        disposals: new Map(),
        changes: [],
        fractionAt,
        rate: rateOf({ ...stored, firstMonth: monthLabel(firstMonth) }),
        partReasons: [],
        stopFrom: null,
        poolKey: stored.poolKey ?? `${c.componentId}|${stored.partKey}`,
        purchases,
        pooled: emptyReading(),
        perItem: emptyReading(),
        endToVerify: null,
      };
    });
  return {
    item: null,
    ref: {
      sourceType: (c.item?.sourceType ?? 'TRANSACTION_SPLIT') as ItemWork['ref']['sourceType'],
      sourceId: c.item?.sourceId ?? '',
      sourcePosition: c.item?.sourcePosition ?? null,
    },
    componentId: c.componentId,
    separate,
    startDate: c.start.date,
    startDateSource: c.start.dateSource as ItemWork['startDateSource'],
    startMonth: c.start.month === null ? null : monthOf(`${c.start.month}-01` as BusinessDate),
    method: c.start.method as ItemWork['method'],
    reasons: [],
    flags: [],
    parts,
    selected: separate ? 'PER_ITEM_SERIES' : (rule?.parameters.subsequentCostEnd.method ?? 'POOLED_BASIS'),
    parameters: { disposalVerified: true, rateVerified: () => true },
    computable: true,
    // §59H: an addition is a later item (stage 3, §60A), so no recorded version holds one while stage 3 is locked.
    addition: null,
  };
}

/** `computeSchedule(storedInputs, registry)` of §60, restricted to the entries: what a version's check recomputes. */
export function computeVersionEntries(inputs: VersionInputs, registry: RuleRegistry, fromYear: number, throughYear: number): VersionEntry[] {
  const { works, itemWorks } = rebuildWorks(inputs, registry);
  return entriesOf(works, itemWorks, fromYear, throughYear).entries;
}
