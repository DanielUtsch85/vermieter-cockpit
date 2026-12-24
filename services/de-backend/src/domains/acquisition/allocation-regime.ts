import { centsOf, type BusinessDate, type RuleRegistry, type RuleVersion } from '../../shared/index.js';
import { comparisonDeviation, plausibilityRuleOn, type PlausibilitySubject } from './allocation-plausibility.js';

/**
 * § 6f EStG (JStG 2026 vom 21.12.2026, BGBl. 2026 I Nr. 408): the allocation regime of an Acquisition by its contract
 * date (api-design §58T, amendment of 2026-12-23, VC-X-123; Entscheidung des Projektinhabers, 2026-12-23). Derived on
 * read, never stored; it decides no figure. § 52 Abs. 14b EStG: § 6f applies to land acquired on a contract
 * „nach dem 22. Dezember 2026“, so a contract on 2026-12-22 is still `BFH_CASE_LAW`.
 */

export const LAND_BUILDING_ALLOCATION_REGIME = 'DE_LAND_BUILDING_ALLOCATION_REGIME';

export const ALLOCATION_REGIMES = ['BFH_CASE_LAW', 'ESTG_6F'] as const;
export type AllocationRegime = (typeof ALLOCATION_REGIMES)[number];

/** The parameters of `DE_LAND_BUILDING_ALLOCATION_REGIME` (rule 1): the regime of the version's contract dates. */
export interface LandBuildingAllocationRegimeParameters {
  readonly regime: AllocationRegime;
}

export const ALLOCATION_CONTRACT_SPLIT_ESTG_6F = 'ALLOCATION_CONTRACT_SPLIT_ESTG_6F';
export const ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F = 'ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F';

/** A § 6f hint (rule 3): always informative, never open, never on an AfA answer (rule 4). */
export interface AllocationRegimeHint {
  readonly code: typeof ALLOCATION_CONTRACT_SPLIT_ESTG_6F | typeof ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F;
  readonly level: 'INFORMATIVE';
  readonly details: Readonly<Record<string, unknown>>;
}

/** The version of the regime rule on the contract date (rule 1: never the transfer date, the tax year or `effectiveDate`). */
export function allocationRegimeRuleOn(registry: RuleRegistry, contractDate: BusinessDate): RuleVersion<LandBuildingAllocationRegimeParameters> {
  const rule = registry.select(LAND_BUILDING_ALLOCATION_REGIME, contractDate) as RuleVersion<LandBuildingAllocationRegimeParameters> | undefined;
  // Both versions together cover every business date from 1900-01-01 on (shared/business-date.ts).
  if (rule === undefined) throw new Error(`${LAND_BUILDING_ALLOCATION_REGIME}: no version on ${contractDate}`);
  return rule;
}

export const allocationRegimeOn = (registry: RuleRegistry, contractDate: BusinessDate): AllocationRegime =>
  allocationRegimeRuleOn(registry, contractDate).parameters.regime;

/**
 * The two hints of rule 3 on one allocation, only under `ESTG_6F`, each judged by the allocation's own data. A function of
 * its own, never part of `plausibilityFlags` (rule 4: that reaches §59A's component, where an unknown code counts as open).
 * (b) uses §58T rule 2's exact cents test with the threshold of `DE_LAND_BUILDING_PLAUSIBILITY` on the allocation's
 * `effectiveDate`, both directions, whatever closed §58T's warning; nothing is checked when `buildingAmount` is 0.
 */
export function allocationRegimeHints(a: PlausibilitySubject, contractDate: BusinessDate, registry: RuleRegistry): AllocationRegimeHint[] {
  const regimeRule = allocationRegimeRuleOn(registry, contractDate);
  if (regimeRule.parameters.regime !== 'ESTG_6F') return [];
  const rule = { ruleCode: regimeRule.ruleCode, version: regimeRule.version };
  const hints: AllocationRegimeHint[] = [];
  if (a.method === 'PURCHASE_CONTRACT') {
    hints.push({ code: ALLOCATION_CONTRACT_SPLIT_ESTG_6F, level: 'INFORMATIVE', details: { allocationId: a.id, contractDate, rule } });
  }
  const c = a.comparison;
  const plausibility = plausibilityRuleOn(registry, a.effectiveDate);
  if (c === null || c.method !== 'BMF_TOOL' || plausibility === undefined || a.buildingAmount.isZero()) return hints;
  // §59J rule 7: the base is land + building, as §58T.
  const land = centsOf(a.landAmount);
  const total = land + centsOf(a.buildingAmount);
  const cLand = centsOf(c.landValue);
  const cSum = cLand + centsOf(c.buildingValue);
  const threshold = plausibility.parameters.landShareDeviation;
  const [whole = '0', fraction = ''] = threshold.split('.');
  const tn = BigInt(`${whole}${fraction}`);
  const td = 10n ** BigInt(fraction.length);
  const difference = cLand * total - land * cSum;
  const magnitude = difference < 0n ? -difference : difference;
  if (magnitude * td < tn * total * cSum) return hints;
  // `deviation` and `direction` as §58T rule 4 shows them (the same exact difference, four places half-even).
  const shown = comparisonDeviation(a.landAmount.add(a.buildingAmount), a.landAmount, c);
  hints.push({
    code: ALLOCATION_DEVIATION_NEEDS_APPRAISAL_ESTG_6F,
    level: 'INFORMATIVE',
    details: {
      allocationId: a.id,
      contractDate,
      comparisonMethod: 'BMF_TOOL',
      deviation: shown.deviation,
      threshold,
      direction: shown.direction,
      rule,
    },
  });
  return hints;
}
