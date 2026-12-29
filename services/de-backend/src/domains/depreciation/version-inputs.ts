import { centsOf, type Money, type RuleRegistry } from '../../shared/index.js';
import { NOT_OWNED_PART } from './capitalized-item.js';
import { ZERO, add, byText, cmp, monthLabel, monthOf, show, yearOfDate, yearOfMonth, type Frac } from './exact.js';
import { ruleVersionHash, type Fingerprinter } from './fingerprint.js';
import type { ItemPart, ItemWork } from './item-part.js';
import { roundCents, tenureOf } from './item-part.js';
import { isFullRelease } from './released-key.js';
import { buildingRuleOn, movableRuleOn } from './rate.js';
import type { Part, Work } from './purchase-work.js';
import { SCHEDULE_CALCULATION_VERSION, scheduleWorks, type ScheduleWorks } from './schedule.js';
import type { ScheduleInput } from './schedule-model.js';
import type { PartRateKind, VersionComponent, VersionEntry, VersionFraction, VersionInputs, VersionPart, VersionRule } from './version-model.js';

/**
 * Stage 1 of a recorded version (api-design.md §60 "What a version stores"): the derivation's inputs read off the
 * derivation's components (`scheduleWorks`), as rows, and its output as entries per year, component and owner part.
 * `computeVersionEntries` (`version-compute.ts`) recomputes the same entries from these inputs alone; `entriesOf` is
 * the one function both read the entries with.
 */

const ownerKey = (participant: string) => (participant === NOT_OWNED_PART ? NOT_OWNED_PART : `OWNER:${participant}`);
const dec = (year: number) => year * 12 + 11;

/** The running fraction's changes from `firstMonth` through December of `horizon`. */
function fractionsOf(fractionAt: ((m: number) => Frac) | null, firstMonth: number | null, horizon: number): VersionFraction[] {
  if (fractionAt === null || firstMonth === null) return [];
  const rows: VersionFraction[] = [];
  let last: Frac | null = null;
  for (let m = firstMonth; m <= dec(horizon); m++) {
    const f = fractionAt(m);
    if (last === null || cmp(f, last) !== 0) rows.push({ month: monthLabel(m), fraction: show(f) });
    last = f;
  }
  return rows;
}

/** The first year a component is active in (§59A's default `from`), or `null` without a known start. */
export function firstYearOfComponent(c: Pick<VersionComponent, 'start'>): number | null {
  return c.start.month === null ? null : Number(c.start.month.slice(0, 4));
}

/** Whether a pool's purchases all compute (§59B: otherwise the pooled reading is not used). */
const purchasesKnown = (p: ItemPart) => p.purchases.every(({ w, p: q }) => w.computable && q.basisCents !== null && q.fractionAt !== null);

/**
 * The derivation inputs of the asset (§60 stage 1), with the fractions through December of `horizon`. Not-computable
 * components are kept as markers, so a fingerprint sees them; a recorded version holds none in its run (§60 step 4).
 */
export function resolveScheduleInputs(
  input: Omit<ScheduleInput, 'today' | 'from' | 'to' | 'ownerPartyId'>,
  registry: RuleRegistry,
  fingerprinter: Fingerprinter,
  horizon: number,
): { readonly inputs: VersionInputs; readonly works: ScheduleWorks } {
  const derived = scheduleWorks(input, registry);
  const { asset } = input;
  const currency = 'EUR';
  // The pools (§59B "The rate in a pool"): an item part's owner tenure; a purchase part's key is its owner's tenure on
  // its own start, whatever items exist, so a later item never changes an earlier year's inputs.
  const poolOf = new Map<ItemPart, string>();
  for (const w of derived.itemWorks) {
    for (const p of w.parts) {
      const unpooled = !w.separate && w.selected === 'POOLED_BASIS' && !purchasesKnown(p);
      poolOf.set(p, unpooled ? `UNPOOLED:${w.componentId}|${p.participant}` : p.poolKey);
    }
  }
  const purchasePool = new Map<Part, string>();
  for (const w of derived.works) {
    for (const p of w.parts) {
      const from = p.hasTenure
        ? tenureOf(
            input.ownerships.filter((o) => o.partyId === p.ownerPartyId),
            w.ownedFrom,
          )?.from
        : undefined;
      if (from !== undefined) purchasePool.set(p, `${p.ownerPartyId}|${from}`);
    }
  }
  const components: VersionComponent[] = [];
  for (const w of derived.works) components.push(purchaseComponent(w, components.length, asset.shorterUsefulLives, horizon, purchasePool));
  for (const w of derived.itemWorks) components.push(itemComponent(w, components.length, horizon, poolOf));
  const firstYears = components.map(firstYearOfComponent).filter((y): y is number => y !== null);
  const rules: VersionRule[] = [];
  if (firstYears.length > 0) {
    const ruleOn = (year: number) => (asset.assetType === 'SEPARATE_ASSET' ? movableRuleOn(registry, year) : buildingRuleOn(registry, year));
    for (let year = Math.min(...firstYears); year <= horizon; year++) {
      if (!firstYears.some((y) => y <= year)) continue;
      const rule = ruleOn(year);
      if (rule === undefined) continue;
      const last = rules[rules.length - 1];
      if (last !== undefined && last.ruleCode === rule.ruleCode && last.version === rule.version) {
        rules[rules.length - 1] = { ...last, lastYear: year };
      } else {
        rules.push({ ruleCode: rule.ruleCode, version: rule.version, ruleVersionHash: ruleVersionHash(rule, fingerprinter), firstYear: year, lastYear: year });
      }
    }
  }
  // §60B rule 9 (VC-X-119): the building rule of each purchase part's start year, whose cost policy the part's basis took,
  // is a rule of the version too (its hash in the start check and the reproduction; a change reads RULE_VERSION).
  for (const w of derived.itemWorks) {
    const rule = w.purchasePart?.buildingRule;
    if (w.startMonth === null || rule === undefined || !w.computable) continue;
    const year = yearOfMonth(w.startMonth);
    if (year > horizon) continue;
    const same = rules.findIndex((x) => x.ruleCode === rule.ruleCode && x.version === rule.version);
    const known = rules[same];
    if (known === undefined) {
      rules.push({ ruleCode: rule.ruleCode, version: rule.version, ruleVersionHash: ruleVersionHash(rule, fingerprinter), firstYear: year, lastYear: year });
    } else {
      rules[same] = { ...known, firstYear: Math.min(known.firstYear, year), lastYear: Math.max(known.lastYear, year) };
    }
  }
  rules.sort((a, b) => byText(a.ruleCode, b.ruleCode) || a.version - b.version);
  return {
    inputs: {
      currency,
      asset: {
        assetType: asset.assetType,
        depreciationMethod: asset.depreciationMethod,
        buildingCompletionYear: asset.buildingCompletionYear,
        description: asset.description,
        usefulLifeYears: asset.usefulLifeYears,
        acquiredOn: asset.acquiredOn,
        reviewState: asset.reviewState,
        assetVersion: asset.version,
      },
      calculationVersion: SCHEDULE_CALCULATION_VERSION,
      rules,
      components,
    },
    works: derived,
  };
}

function purchaseComponent(
  w: Work,
  position: number,
  entries: readonly { readonly acquisitionId: string; readonly usefulLifeYears: number }[],
  horizon: number,
  pools: Map<Part, string>,
): VersionComponent {
  const a = w.acquisition;
  // §59G: a shorter life is used from the start (`rateEntry`) or, under Part 2, from a late evidence's switch (`residual`):
  // the component's rate is then SHORTER_USEFUL_LIFE, and its Stichtag (with the declared AfA) re-derives the switch.
  const shorter = (w.rateEntry !== undefined || w.residual !== null) && [...w.rates.values()].some((r) => r.kind === 'SHORTER_USEFUL_LIFE');
  const declared =
    shorter && w.residual !== null && w.entry !== undefined
      ? w.entry.declaredAfa
          .filter((r) => r.throughYear === (w.residual as { fromYear: number }).fromYear - 1)
          .map((r) => ({ partyId: r.partyId, throughYear: r.throughYear, amount: centsOf(r.amount) }))
      : undefined;
  const rateKind: PartRateKind = shorter ? 'SHORTER_USEFUL_LIFE' : 'BAND';
  const usefulLifeYears = shorter ? (entries.find((e) => e.acquisitionId === a.id)?.usefulLifeYears ?? null) : null;
  // The costs as the basis treated them under the rule of the start (§59A, P8-D2 (1); §59D): the ids with an amount in
  // the basis and with an amount excluded (a cost of two parts in both), the totals, and the classifications that decided.
  const treated = w.cost.costs;
  const counted = treated.filter((c) => c.inBasis.isPositive());
  const excluded = treated.filter((c) => c.excluded.isPositive());
  const sum = (amounts: readonly Money[]) => amounts.reduce((s, m) => s + centsOf(m), 0n);
  const decided = treated.filter((c) => !c.unclassified && c.classificationId !== null).map((c) => c.classificationId as string);
  const parts: VersionPart[] = w.parts.map((p) => ({
    partKey: ownerKey(p.ownerPartyId),
    ownerPartyId: p.ownerPartyId,
    ownershipIds: [p.ownershipId],
    share: show(p.share),
    weight: show(p.weight),
    basis: p.basisCents ?? 0n,
    firstMonth: w.firstMonth === null ? monthLabel(monthOf(a.contractDate)) : monthLabel(w.firstMonth),
    rateKind,
    usefulLifeYears,
    tenureFrom: w.start,
    lastDay: p.lastDay,
    lastDaySource: p.lastDaySource,
    poolKey: pools.get(p) ?? null,
    fractions: p.hasTenure ? fractionsOf(p.fractionAt, w.firstMonth, horizon) : [],
  }));
  return {
    componentId: w.componentId,
    kind: 'ACQUISITION',
    position,
    computable: w.computable,
    basis: w.cost.basisAmount === null ? 0n : centsOf(w.cost.basisAmount),
    start: { date: w.start, dateSource: 'ECONOMIC_TRANSFER_DATE', method: 'TRANSFER_DATE', month: w.firstMonth === null ? null : monthLabel(w.firstMonth) },
    rate: { kind: rateKind, usefulLifeYears },
    acquisition:
      a.allocation === null
        ? null
        : {
            acquisitionId: a.id,
            purchasePrice: centsOf(a.purchasePrice),
            countedCostIds: counted.map((c) => c.costId).sort(byText),
            countedCostsTotal: sum(counted.map((c) => c.inBasis)),
            excludedCostIds: excluded.map((c) => c.costId).sort(byText),
            excludedCostsTotal: sum(excluded.map((c) => c.excluded)),
            costClassificationIds: [...decided].sort(byText),
            allocationId: a.allocation.id,
            allocationReviewState: a.allocation.reviewState,
            totalAllocableAmount: centsOf(a.allocation.totalAllocableAmount),
            buildingAmount: centsOf(a.allocation.buildingAmount),
            shorterLifeReviewState: shorter ? (w.entry?.reviewState ?? null) : null,
            ...(shorter ? { shorterLifeValuationDate: w.entry?.evidence.valuationDate ?? null } : {}),
            ...(declared === undefined ? {} : { shorterLifeDeclaredAfa: declared }),
            // §59I (VC-X-102): what re-derives `S` beside the Stichtag, only when a shorter life is used: the document's date
            // only when it lies after the first year (rule 2, a late document; any other date decides nothing), and the
            // first open year whenever the entry names one.
            ...(shorter && w.entry !== undefined && w.firstMonth !== null && Number(w.entry.evidence.date.slice(0, 4)) > Math.floor(w.firstMonth / 12)
              ? { shorterLifeEvidenceDate: w.entry.evidence.date }
              : {}),
            ...(shorter && w.entry !== undefined && w.entry.firstOpenYear !== null ? { shorterLifeFirstOpenYear: w.entry.firstOpenYear } : {}),
            // §59I amendment (VC-X-111, rule 8): the released values of a late evidence whose residual value is spread.
            // VC-X-154 rule 7: only a release that also confirmed the forecast for the switch year, which it carries.
            ...(w.residual !== null && isFullRelease(w.entry?.releasedValues)
              ? {
                  shorterLifeReleasedValues: {
                    switchMonth: w.entry.releasedValues.switchMonth,
                    lastMonth: w.entry.releasedValues.lastMonth,
                    residualValues: w.entry.releasedValues.residualValues.map((r) => ({ partKey: r.partKey, amount: centsOf(r.amount) })),
                    switchYearForecast: true as const,
                  },
                }
              : {}),
          },
    method:
      w.method === null
        ? null
        : {
            consideration: w.method.entry.consideration,
            method: w.method.entry.method,
            specialDepreciation: [...w.method.entry.specialDepreciation],
            subsidiesReceived: w.method.entry.subsidiesReceived,
            newBuildingByConversion: w.method.entry.newBuildingByConversion,
            otherSpecialCase: w.method.entry.otherSpecialCase,
            reviewState: w.method.entry.reviewState,
          },
    item: null,
    parts,
  };
}

function itemComponent(w: ItemWork, position: number, horizon: number, pools: Map<ItemPart, string>): VersionComponent {
  const item = w.item;
  const rate = w.parts.find((p) => p.rate !== null)?.rate ?? null;
  // §60B (VC-X-119): a purchase part runs 1/R a month (`remainingLifeRate`), stored as `REMAINING_USEFUL_LIFE`.
  const remaining = w.purchasePart !== undefined;
  // §59F amendment (VC-X-110): an owner's parts of an item across a year end are stored as one part (the basis summed,
  // the first month the earliest); `computeSchedule(storedInputs)` splits it again by the stored year parts (item 11).
  const owners = new Map<string, ItemPart[]>();
  for (const p of w.parts) owners.set(p.participant, [...(owners.get(p.participant) ?? []), p]);
  const merged = [...owners.values()].map((g) => ({
    p: g.reduce((a, b) => (b.firstMonth < a.firstMonth ? b : a)),
    basis: g.reduce((sum, q) => sum + q.basisCents, 0n),
  }));
  const parts: VersionPart[] = merged
    .sort((x, y) => byText(ownerKey(x.p.participant), ownerKey(y.p.participant)))
    .map(({ p, basis }) => ({
      partKey: ownerKey(p.participant),
      ownerPartyId: p.participant === NOT_OWNED_PART ? null : p.participant,
      ownershipIds: [...p.ownershipIds].sort(byText),
      share: show(p.share),
      weight: show(p.share),
      basis,
      firstMonth: monthLabel(p.firstMonth),
      rateKind: p.rate === null ? null : remaining ? 'REMAINING_USEFUL_LIFE' : p.rate.kind,
      usefulLifeYears: p.rate?.usefulLifeYears ?? null,
      tenureFrom: p.tenureFrom,
      lastDay: p.lastDay,
      lastDaySource: p.lastDaySource,
      poolKey: pools.get(p) ?? p.poolKey,
      fractions: fractionsOf(p.fractionAt, p.firstMonth, horizon),
    }));
  const part = w.purchasePart;
  return {
    componentId: w.componentId,
    kind: part === undefined ? 'CAPITALIZED_ITEM' : 'PURCHASE_PART',
    position,
    computable: w.computable && w.parts.every((p) => p.rate !== null && p.partReasons.length === 0),
    basis: part !== undefined ? (part.basis === null ? 0n : centsOf(part.basis)) : item === null ? 0n : centsOf(item.lineAmount),
    start: {
      date: w.startDate,
      dateSource: w.startDateSource,
      method: w.method,
      month: w.startMonth === null ? null : monthLabel(w.startMonth),
    },
    rate: { kind: remaining ? 'REMAINING_USEFUL_LIFE' : (rate?.kind ?? (w.separate ? 'USEFUL_LIFE' : 'BAND')), usefulLifeYears: rate?.usefulLifeYears ?? null },
    acquisition: null,
    method: null,
    item:
      item === null
        ? null
        : {
            sourceType: item.sourceType,
            sourceId: item.sourceId,
            sourcePosition: item.sourcePosition,
            classificationId: item.classificationId,
            classificationReviewState: item.reviewState,
            taxCategory: item.taxCategory,
            itemDate: item.date,
            itemDateSource: item.dateSource,
            itemTaxYear: item.taxYear,
            anschaffungsnaheAcquisitionId: item.anschaffungsnaheAcquisitionId,
            // §59F (migration 0058): the period of the work that decided the start, only where it did, so every other
            // item's inputs keep their shape.
            ...((w.startDateSource === 'PERFORMANCE_UNTIL' || w.startDateSource === 'PERFORMANCE_YEAR_END_PROGRESS') &&
            item.performance !== undefined &&
            item.performance !== null
              ? { performedFrom: item.performance.from, performedUntil: item.performance.until }
              : {}),
            // §59F amendment (VC-X-110, item 11): the years of origin and the amount used, only on such an item.
            ...(w.startDateSource !== 'PERFORMANCE_YEAR_END_PROGRESS' || w.yearShares === null || w.yearShares === undefined
              ? {}
              : {
                  yearParts: w.yearShares.map((y) => ({ year: y.year, through: y.through, share: show(y.share) })),
                  amountUsed: centsOf(w.amountUsed as Money),
                }),
            // §59E: only on a Loan interest source, so every other item's inputs keep their shape.
            ...(item.loan === undefined || item.loan === null
              ? {}
              : { loan: { ...item.loan }, constructionPeriodInterestId: item.constructionPeriodInterestId ?? null }),
          },
    // §59J: the purchase part's facts, only on one (no key on any other component).
    ...(part === undefined
      ? {}
      : {
          purchasePart: {
            acquisitionId: part.acquisitionId,
            allocationId: part.allocationId,
            allocationReviewState: part.allocationReviewState,
            purchasePrice: centsOf(part.purchasePrice),
            totalAllocableAmount: centsOf(part.totalAllocableAmount),
            amount: centsOf(part.amount),
            remainingUsefulLifeMonths: part.remainingUsefulLifeMonths,
            remainingUsefulLifeBasis: part.remainingUsefulLifeBasis,
            // §60B (VC-X-119): the part's row on the allocation and its costs (decided question 2).
            positionOnAllocation: part.positionOnAllocation,
            ...part.costs,
          },
        }),
    parts,
  };
}

/** The cumulative exact share of a purchase part to the end of `year`. */
function purchaseCumulative(p: Part, year: number): Frac {
  let value = ZERO;
  for (const [y, v] of [...p.years.entries()].sort(([x], [z]) => x - z)) if (y <= year) value = v.cumulative;
  return value;
}

/**
 * The entries of `fromYear … toYear` (§60, data-model §40) of the computable components, and each year's total and
 * residual value (the residual over every part of a component, a part already sold included, as §59A).
 */
export function entriesOf(
  works: readonly Work[],
  itemWorks: readonly ItemWork[],
  fromYear: number,
  toYear: number,
): { readonly entries: VersionEntry[]; readonly totals: Map<number, { amount: bigint; residualValue: bigint }> } {
  const entries: VersionEntry[] = [];
  const totals = new Map<number, { amount: bigint; residualValue: bigint }>();
  const tally = (year: number, amount: bigint, residual: bigint) => {
    const t = totals.get(year) ?? { amount: 0n, residualValue: 0n };
    totals.set(year, { amount: t.amount + amount, residualValue: t.residualValue + residual });
  };
  for (const w of works) {
    if (!w.computable || w.firstMonth === null) continue;
    const yearsWithMonths = w.parts.flatMap((p) => [...p.years.entries()].filter(([, v]) => v.months > 0).map(([y]) => y));
    const lastYear = Math.max(w.firstYear, ...yearsWithMonths);
    for (let year = Math.max(fromYear, w.firstYear); year <= Math.min(toYear, lastYear); year++) {
      for (const p of w.parts) {
        const b = p.basisCents as bigint;
        const rounded = (c: Frac) => roundCents({ n: b * c.n, d: c.d });
        const now = rounded(purchaseCumulative(p, year));
        tally(year, 0n, b - now);
        const end = p.lastDay === null ? lastYear : Math.min(lastYear, yearOfDate(p.lastDay));
        if (!p.hasTenure || year > end) continue;
        const amount = now - rounded(purchaseCumulative(p, year - 1));
        const y = p.years.get(year);
        tally(year, amount, 0n);
        entries.push({
          year,
          componentId: w.componentId,
          partKey: ownerKey(p.ownerPartyId),
          months: y?.months ?? 0,
          fraction: y === undefined || y.months === 0 ? null : show(y.fraction),
          amount,
          cumulative: now,
          residualValue: b - now,
        });
      }
    }
  }
  for (const w of itemWorks) {
    if (!w.computable || w.startMonth === null) continue;
    const componentFirst = yearOfMonth(w.startMonth);
    const lastOf = (p: ItemPart) => {
      const reading = p.stopFrom !== null ? p.perItem : w.selected === 'POOLED_BASIS' ? p.pooled : p.perItem;
      return Math.max(yearOfMonth(p.firstMonth), reading.lastMonth === null ? yearOfMonth(p.firstMonth) : yearOfMonth(reading.lastMonth));
    };
    const componentLast = Math.max(componentFirst, ...w.parts.map(lastOf));
    // §59F amendment (VC-X-110): an owner's parts of an item across a year end (one per year of origin) give one entry
    // per owner and year: the amounts summed, the cumulative and the residual over all of the owner's parts.
    const owners = new Map<
      string,
      { cumulative: bigint; residual: bigint; amount: bigint; counted: { months: number; fraction: Frac } | null; listed: boolean }
    >();
    for (const p of w.parts) {
      if (p.rate === null || p.partReasons.length > 0) continue;
      const reading = p.stopFrom !== null ? p.perItem : w.selected === 'POOLED_BASIS' ? p.pooled : p.perItem;
      const cumulative = (year: number) => {
        let total = ZERO;
        for (const [m, amount] of reading.monthly) if (yearOfMonth(m) <= year) total = add(total, amount);
        return roundCents(total);
      };
      const first = yearOfMonth(p.firstMonth);
      const last = lastOf(p);
      const end = p.lastDay === null ? last : Math.min(last, yearOfDate(p.lastDay));
      for (let year = Math.max(fromYear, componentFirst); year <= Math.min(toYear, componentLast); year++) {
        const now = cumulative(year);
        tally(year, 0n, p.basisCents - now);
        const key = `${ownerKey(p.participant)}|${year}`;
        const o = owners.get(key) ?? { cumulative: 0n, residual: 0n, amount: 0n, counted: null, listed: false };
        o.cumulative += now;
        o.residual += p.basisCents - now;
        owners.set(key, o);
        if (year < first || year > end) continue;
        const amount = now - cumulative(year - 1);
        const counted = reading.counted.get(year);
        tally(year, amount, 0n);
        o.amount += amount;
        o.listed = true;
        if (counted !== undefined && (o.counted === null || counted.months > o.counted.months)) o.counted = counted;
      }
    }
    for (const [key, o] of owners) {
      if (!o.listed) continue;
      const cut = key.lastIndexOf('|');
      entries.push({
        year: Number(key.slice(cut + 1)),
        componentId: w.componentId,
        partKey: key.slice(0, cut),
        months: o.counted?.months ?? 0,
        fraction: o.counted === null ? null : show(o.counted.fraction),
        amount: o.amount,
        cumulative: o.cumulative,
        residualValue: o.residual,
      });
    }
  }
  entries.sort((a, b) => a.year - b.year || byText(a.componentId, b.componentId) || byText(a.partKey, b.partKey));
  return { entries, totals };
}
