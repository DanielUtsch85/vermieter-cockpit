import type { BusinessDate, RuleRegistry } from '../../shared/index.js';
import { ALLOCATION_DEVIATES_FROM_COMPARISON, ALLOCATION_PLAUSIBILITY_NOT_CHECKED, deviationIsOpen } from '../acquisition/index.js';
import { byText } from './exact.js';
import type { AnyComponent, Flag, ScheduleYear } from './schedule-model.js';

/**
 * Open and informative codes, the merged flags of a year, the review and the rule versions of the schedule
 * (api-design.md §59A "A year's flags", P7-D8). Moved out of `schedule.ts` unchanged (issue #191).
 */

/** Open: a person must act (P7-D8); informative: nothing to do. Everything not listed here is open. */
export const INFORMATIVE_CODES: readonly string[] = [
  'SHORTER_USEFUL_LIFE',
  // §59I (Entscheidung des Projektinhabers, 2026-12-15): the AfA so far stays final in a closed year, a hint.
  'SHORTER_LIFE_YEAR_CLOSED',
  'ACQUISITION_COST_UNPAID',
  'OWNER_SHARE_CHANGED',
  // §59A amendment (VC-X-108): DE keeps the pro-rata reduction; the contract and the Grundbuch may assign it otherwise.
  'SHARE_REDUCTION_SPLIT_BY_CONTRACT',
  // §59B
  'ANSCHAFFUNGSNAHE_CAPITALIZED',
  'CAPITALIZED_REFUND',
  'WITHDRAWAL_DATE_ASSUMED',
  'GWG_THRESHOLD_MAY_APPLY',
  // §59H (VC-X-101): the confirmed method of an addition (S-C1, S-C2), and an addition after exhaustion (also open by
  // LATER_ITEM_TO_VERIFY beside it).
  'LATER_ADDITION_RESIDUAL_METHOD',
  'ADDITION_AFTER_EXHAUSTION',
  // §59H amendment of 2027-01-01 (VC-X-158, rule 6): a later item the user classified as acquisition cost, documented.
  'LATER_ITEM_CLASSIFIED',
  // §58N: the buyers' figures are right; the decided level (`details.level`) is held, and closed, in the tax-year view.
  'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
  // §58T (Entscheidung des Projektinhabers, 2026-11-06, question 7): the contract split without a comparison, a hint.
  ALLOCATION_PLAUSIBILITY_NOT_CHECKED,
  // §59J rule 4 (VC-X-114): a remaining life longer than the asset's own remaining months, shown beside it.
  'PURCHASE_PART_LIFE_EXCEEDS_ASSET',
];
export const isOpen = (code: string) => !INFORMATIVE_CODES.includes(code);

/**
 * §59F (the owner's decision 239-7, 2026-11-02): a level by state, as §58C's `ANSCHAFFUNGSNAHE_HERSTELLUNGSKOSTEN` and
 * §59E's `CONSTRUCTION_PERIOD_TREATMENT_MIXED`. `CAPITALIZED_YEAR_DIFFERS` is informative where the item's start comes
 * from its performance (`dateSource` `PERFORMANCE_UNTIL` or `PERFORMANCE_YEAR_END_PROGRESS`), open otherwise. Every other code keeps its level by code.
 */
const LEVEL_BY_DETAILS: Readonly<Record<string, (details: Readonly<Record<string, unknown>>) => boolean>> = {
  // VC-X-110 (rule item 7): informative for a start from the first point at 31 December too.
  CAPITALIZED_YEAR_DIFFERS: (details) => details['dateSource'] !== 'PERFORMANCE_UNTIL' && details['dateSource'] !== 'PERFORMANCE_YEAR_END_PROGRESS',
  // §58T (Entscheidung des Projektinhabers, 2026-11-06, questions 4 and 5): open until a reason or the advisor closes it.
  [ALLOCATION_DEVIATES_FROM_COMPARISON]: deviationIsOpen,
  // §59J rule 5 (Entscheidung des Projektinhabers, 2026-12-22, question 8): informative where the joining owner's purchase
  // part of the asset is recorded (`purchasePartAcquisitionId`), open otherwise, as before.
  ADDITION_OWNER_START_TO_VERIFY: (details) => details['purchasePartAcquisitionId'] === undefined,
  // §59J amendment (VC-X-147, rule 4; Entscheidung des Projektinhabers, 2026-12-27, Abend): informative while an ACTIVE
  // confirmation of the Acquisition matches its inputs, open otherwise (none, withdrawn, or `CHANGED`).
  PURCHASE_PART_TO_VERIFY: (details) => details['confirmation'] !== 'CONFIRMED',
};

/** Whether a flag as raised (its details intact) is open; a merged flag (details replaced) is judged by its sources. */
export const flagIsOpen = (flag: Flag): boolean => LEVEL_BY_DETAILS[flag.code]?.(flag.details) ?? isOpen(flag.code);

export const sortFlags = (flags: readonly Flag[]) => [...flags].sort((a, b) => byText(a.code, b.code));

/** Each code once, the components named (§59A "A year's flags"). */
export function mergeFlags(entries: readonly { componentId: string; flag: Flag }[]): Flag[] {
  const byCode = new Map<string, Set<string>>();
  for (const { componentId, flag } of entries) byCode.set(flag.code, (byCode.get(flag.code) ?? new Set()).add(componentId));
  return [...byCode.entries()].map(([code, ids]) => ({ code, details: { componentIds: [...ids].sort(byText) } }));
}

/** Each code once, the owners named. */
export function mergeOwnerFlags(entries: readonly { ownerPartyId: string; flags: readonly Flag[] }[]): Flag[] {
  const byCode = new Map<string, Set<string>>();
  for (const { ownerPartyId, flags } of entries) for (const f of flags) byCode.set(f.code, (byCode.get(f.code) ?? new Set()).add(ownerPartyId));
  return sortFlags([...byCode.entries()].map(([code, ids]) => ({ code, details: { ownerPartyIds: [...ids].sort(byText) } })));
}

/** Over the range: each code once with the number of components (or owner-years, or owner and year) carrying it. */
export function reviewOf(assetReasons: readonly Flag[], scheduleFlags: readonly Flag[], components: readonly AnyComponent[], years: readonly ScheduleYear[]) {
  // Each code once per carrier, counted where any of its flags there is open, else as informative (§59F, 239-7).
  const counts = { open: new Map<string, number>(), info: new Map<string, number>() };
  const count = (flags: readonly Flag[]) => {
    for (const code of new Set(flags.map((f) => f.code))) {
      const map = flags.some((f) => f.code === code && flagIsOpen(f)) ? counts.open : counts.info;
      map.set(code, (map.get(code) ?? 0) + 1);
    }
  };
  for (const r of [...assetReasons, ...scheduleFlags]) count([r]);
  for (const c of components) {
    count([...c.reasons, ...c.flags]);
    for (const y of c.years) for (const o of y.owners) count([...(c.status === 'COMPUTABLE' ? o.reasons : []), ...o.flags]);
  }
  for (const y of years) for (const f of y.flags) if (f.code === 'OWNER_WITHOUT_ACQUISITION') count([f]);
  const list = (map: Map<string, number>) => [...map.entries()].sort(([a], [b]) => byText(a, b)).map(([code, n]) => ({ code, count: n }));
  return { open: list(counts.open), info: list(counts.info) };
}

export function ruleVersionsOf(components: readonly AnyComponent[], registry: RuleRegistry, today: BusinessDate) {
  const named = new Map<string, { ruleCode: string; version: number; years: Set<number> }>();
  for (const c of components) {
    for (const y of c.years) {
      if (y.rule === null) continue;
      const key = `${y.rule.ruleCode}@${y.rule.version}`;
      const entry = named.get(key) ?? { ruleCode: y.rule.ruleCode, version: y.rule.version, years: new Set<number>() };
      entry.years.add(y.year);
      named.set(key, entry);
    }
  }
  return [...named.values()]
    .sort((a, b) => byText(a.ruleCode, b.ruleCode) || a.version - b.version)
    .flatMap((v) => {
      const rule = registry.find({ ruleCode: v.ruleCode, version: v.version });
      if (rule === undefined) return [];
      return [
        {
          ruleCode: v.ruleCode,
          version: v.version,
          title: rule.title,
          legalBasis: rule.legalBasis,
          status: registry.status(rule, today),
          years: [...v.years].sort((x, y) => x - y),
        },
      ];
    });
}
