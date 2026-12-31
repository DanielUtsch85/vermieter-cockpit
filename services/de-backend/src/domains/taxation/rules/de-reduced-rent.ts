import type { BusinessDate, RuleVersion } from '../../../shared/index.js';

/** An exact fraction of a rule parameter (never a float, never rounded). */
export interface RuleFraction {
  readonly numerator: number;
  readonly denominator: number;
}

/** The parameters of a reduced rent (api-design.md §58ZA rule 7). */
export interface ReducedRentParameters {
  /** Below this ratio the deduction is in the ratio (`PARTIAL`, band `BELOW_HALF`). */
  readonly partialBelow: RuleFraction;
  /** From this ratio the deduction is full (`FULL`, band `FROM_66`); between both the forecast decides. */
  readonly fullFrom: RuleFraction;
  /** The agreed and the local rent are compared warm (Kaltmiete plus the operating costs, § 21 Abs. 2 S. 1 EStG). */
  readonly comparedRent: 'WARM';
  /** DE does not compute the Totalüberschussprognose: the user states it with evidence. */
  readonly forecast: 'USER_STATEMENT';
  /**
   * Rule 9 (frame (f)): `false` while the Kanzlei has not confirmed the rule and the owner has not released it; the view
   * then computes ratio, tier and share and applies no share to a figure.
   */
  readonly released: boolean;
}

export const REDUCED_RENT = 'DE_REDUCED_RENT';

/**
 * Version 1 (§58ZA rule 7, VC-X-134; Entscheidung des Projektinhabers, 2026-12-31): the tiers of § 21 Abs. 2 EStG in the
 * version from the assessment period 2021 on, compared warm, the forecast a user statement; not released (rule 9). A
 * year before 2021 has no applicable version (open question 7). The release is `@2` (open question 10).
 */
export const DE_REDUCED_RENT_V1: RuleVersion<ReducedRentParameters> = {
  ruleCode: REDUCED_RENT,
  version: 1,
  title: 'Verbilligte Vermietung: Entgeltverhältnis zur ortsüblichen Miete (§ 21 Abs. 2 EStG)',
  legalBasis: '§ 21 Abs. 2 EStG in der Fassung ab dem Veranlagungszeitraum 2021',
  effectiveFrom: '2021-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    partialBelow: { numerator: 1, denominator: 2 },
    fullFrom: { numerator: 66, denominator: 100 },
    comparedRent: 'WARM',
    forecast: 'USER_STATEMENT',
    released: false,
  },
  source:
    'api-design §58ZA (VC-X-134, spec pull request #758; Entscheidung des Projektinhabers, 2026-12-31, frame (a)–(f) and questions 1–14); docs/germany/steuerrecherche-2026-12-27.md G5a–G5d (S-G5, Recherche, keine Bestätigung)',
};
