import type { BusinessDate, RuleVersion } from '../../../shared/index.js';
import type { TaxCategory } from '../vocabulary.js';

/** The parameters of the § 82b EStDV election (api-design.md §58B, P7-D6). */
export interface Distribution82bParameters {
  readonly minYears: number;
  readonly maxYears: number;
  /** Erhaltungsaufwand only. */
  readonly taxCategories: readonly TaxCategory[];
  /** The building serves mostly (> 50 %) residential purposes: the user confirms it with the election (§ 82b Abs. 1). */
  readonly requiresMostlyResidentialConfirmation: boolean;
  /**
   * An owner who reduces their share during the distribution (§58C Amendment VC-X-157; Entscheidung des
   * Projektinhabers, 2026-12-28, H6, and 2026-12-29): deducts, in the year of the first day with the smaller share, the
   * sold fraction of their open rest (each later year's part times the fraction, rounded half up); the rest stays.
   */
  readonly shareReduction: 'SOLD_FRACTION_OF_OPEN_REST_IN_REDUCTION_YEAR';
}

export const DISTRIBUTION_82B = 'DE_82B_DISTRIBUTION';

/**
 * The change note of VC-X-157 in `source` (in place, before the Phase-7 freeze point: Entscheidung des
 * Projektinhabers, 2026-12-28, abends, point 2).
 */
export const SHARE_REDUCTION_NOTE =
  '; in place 2026-12-29 (VC-X-157, api-design §58C Amendment): shareReduction, the sold fraction of the open rest in the year of the first day with the smaller share, the fold year of a tenure end the year of the day after it (Steuerrecherche 2026-12-28, H6, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-28; Entscheidung des Projektinhabers, 2026-12-28, H1–H8 point 10, and 2026-12-29)';

/**
 * Version 1 (§58B): Erhaltungsaufwand distributed evenly over 2 to 5 years; the rest falls into the year ownership
 * ends (§ 82b Abs. 2), the year of the day after the tenure's end; a reduced share folds its sold fraction (VC-X-157). From 2004-01-01 (§ 84 Abs. 4a EStDV: Erhaltungsaufwand after 31.12.2003; open question 9). The
 * database repeats the years and lines literally (0047's `tax_classification_distribution` and `_fit`).
 */
export const DE_82B_DISTRIBUTION_V1: RuleVersion<Distribution82bParameters> = {
  ruleCode: DISTRIBUTION_82B,
  version: 1,
  title: 'Verteilung größeren Erhaltungsaufwands (§ 82b EStDV)',
  legalBasis: '§ 82b EStDV; § 84 Abs. 4a EStDV',
  effectiveFrom: '2004-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    minYears: 2,
    maxYears: 5,
    taxCategories: ['MAINTENANCE', 'WEG_SPENDING'],
    requiresMostlyResidentialConfirmation: true,
    shareReduction: 'SOLD_FRACTION_OF_OPEN_REST_IN_REDUCTION_YEAR',
  },
  source: `docs/germany/taxation.md §6; phase-7-plan P7-D6; api-design §58B (review on #167); verification-checklist A5${SHARE_REDUCTION_NOTE}`,
};
