import { LAND_BUILDING_ALLOCATION_REGIME, type LandBuildingAllocationRegimeParameters } from '../../acquisition/index.js';
import type { BusinessDate, RuleVersion } from '../../../shared/index.js';

/**
 * `DE_LAND_BUILDING_ALLOCATION_REGIME` (api-design §58T, amendment of 2026-12-23, rule 1; VC-X-123; Entscheidung des
 * Projektinhabers, 2026-12-23, questions 1–6 as proposed): the allocation regime of an Acquisition, selected by the
 * registry **on its `contractDate`** only (never the economic transfer, the land registry entry, the allocation's
 * `effectiveDate` or the tax year). It decides **no figure**: never in §59A's `ruleVersions`, never in a recorded
 * version's inputs; the hints of rule 3 name it in `details.rule`. Composed beside `DE_LAND_BUILDING_PLAUSIBILITY` (the
 * registry composes Depreciation's versions; the Acquisition module has no rule list of its own). Both versions pinned
 * in `frozen-rules.test.ts`. The law text with its MD5: `docs/germany/estg-6f-jstg-2026.md`.
 */
const SOURCE =
  'api-design §58T, Ergänzung vom 2026-12-23 (VC-X-123); Entscheidung des Projektinhabers, 2026-12-23 (Fragen 1 bis 6 wie vorgeschlagen); Gesetzestext docs/germany/estg-6f-jstg-2026.md (BGBl. 2026 I Nr. 408, PDF-MD5 47d938258127d2126dae69e5dfc5afcb)';

export const DE_LAND_BUILDING_ALLOCATION_REGIME_V1: RuleVersion<LandBuildingAllocationRegimeParameters> = {
  ruleCode: LAND_BUILDING_ALLOCATION_REGIME,
  version: 1,
  title: 'Aufteilungsregime Grund und Boden / Gebäude nach Vertragsdatum: Rechtsprechung des BFH',
  legalBasis:
    'BFH IX R 12/14, IX R 26/19 (Aufteilung nach Verkehrswerten; vertragliche Aufteilung bindend, sofern nicht grundsätzlich verfehlt); § 52 Abs. 14b EStG (§ 6f nicht anzuwenden)',
  effectiveFrom: '1900-01-01' as BusinessDate,
  // The registry's `effectiveTo` is exclusive (shared/rule-version.ts; as DE_AFA_BUILDING_LINEAR@1 to 2023-01-01): @1
  // holds through 2026-12-22 inclusive, the spec's „effectiveTo 2026-12-22“ read as its last day (§ 52 Abs. 14b).
  effectiveTo: '2026-12-23' as BusinessDate,
  parameters: { regime: 'BFH_CASE_LAW' },
  source: SOURCE,
};

export const DE_LAND_BUILDING_ALLOCATION_REGIME_V2: RuleVersion<LandBuildingAllocationRegimeParameters> = {
  ruleCode: LAND_BUILDING_ALLOCATION_REGIME,
  version: 2,
  title: 'Aufteilungsregime Grund und Boden / Gebäude nach Vertragsdatum: § 6f EStG',
  legalBasis:
    '§ 6f EStG i. V. m. § 9 Abs. 5 Satz 2 EStG; erstmals anzuwenden nach § 52 Abs. 14b EStG (Vertrag nach dem 22.12.2026), JStG 2026 vom 21.12.2026, BGBl. 2026 I Nr. 408',
  effectiveFrom: '2026-12-23' as BusinessDate,
  effectiveTo: null,
  parameters: { regime: 'ESTG_6F' },
  source: SOURCE,
};
