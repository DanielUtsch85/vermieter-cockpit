import type { RuleVersion } from '../../../shared/index.js';
import { DE_AFA_BUILDING_LINEAR_V1, DE_AFA_BUILDING_LINEAR_V2 } from './de-afa-building-linear.js';
import { DE_AFA_MOVABLE_LINEAR_V1 } from './de-afa-movable-linear.js';
import { DE_LAND_BUILDING_ALLOCATION_REGIME_V1, DE_LAND_BUILDING_ALLOCATION_REGIME_V2 } from './de-land-building-allocation-regime.js';
import { DE_LAND_BUILDING_PLAUSIBILITY_V1 } from './de-land-building-plausibility.js';

/**
 * Depreciation's rule versions (api-design.md §59, §59A, §59B, P8-D11): `domains/tax-rules/` composes them into
 * `TAX_RULES`. §58T's `DE_LAND_BUILDING_PLAUSIBILITY@1` decides no figure (never in `ruleVersions`), only a flag; nor
 * does `DE_LAND_BUILDING_ALLOCATION_REGIME@1`/`@2` (§58T amendment of 2026-12-23, VC-X-123), only the regime and two hints.
 */
export const DEPRECIATION_RULE_VERSIONS: readonly RuleVersion[] = [
  DE_AFA_BUILDING_LINEAR_V1,
  DE_AFA_BUILDING_LINEAR_V2,
  DE_AFA_MOVABLE_LINEAR_V1,
  DE_LAND_BUILDING_PLAUSIBILITY_V1,
  DE_LAND_BUILDING_ALLOCATION_REGIME_V1,
  DE_LAND_BUILDING_ALLOCATION_REGIME_V2,
];
