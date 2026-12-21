import type { Treatment } from './vocabulary.js';

/**
 * Capitalisation of Loan interest is excluded for this portfolio (api-design §59E, "Amendment: capitalisation excluded
 * for this portfolio"; VC-X-36 follow-up). The owner's decision, not a legal rule, so a constant and not a parameter of
 * `DE_CONSTRUCTION_PERIOD_INTEREST@1` (whose pin stays): „Alle Darlehen des Bestands finanzieren erworbene
 * Bestandsobjekte ohne eigene Herstellung […] Aktivierung von Darlehenszinsen ausgeschlossen“ (Entscheidung des
 * Projektinhabers, 2026-12-18, question 23); the answer form `422 TREATMENT_NOT_ALLOWED` decided on 2026-12-21.
 */
export const LOAN_INTEREST_CAPITALIZATION_EXCLUDED = 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED';

/** The German `message` of the refusal, as decided. */
export const LOAN_INTEREST_CAPITALIZATION_EXCLUDED_MESSAGE =
  'Darlehenszinsen werden in diesem Bestand nicht aktiviert (Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23).';

export interface CapitalizationExcluded {
  readonly kind: 'TREATMENT_NOT_ALLOWED';
  readonly categoryType: string;
  readonly allowed: readonly Treatment[];
  readonly reason: typeof LOAN_INTEREST_CAPITALIZATION_EXCLUDED;
}

/**
 * §59E amendment rule 1: `CAPITALIZED` on an interest split (`isInterestSplit`, with or without a Loan) is refused;
 * `allowed` is the category's treatments without `CAPITALIZED`. Runs after `TREATMENT_NOT_ALLOWED` and before
 * `constructionPeriodCheck` (rule 2), so a named record, valid or not, does not change the answer.
 */
export function capitalizationLock(
  interest: boolean,
  treatment: Treatment | null,
  categoryType: string,
  allowedTreatments: readonly Treatment[],
): CapitalizationExcluded | undefined {
  if (!interest || treatment !== 'CAPITALIZED') return undefined;
  return {
    kind: 'TREATMENT_NOT_ALLOWED',
    categoryType,
    allowed: allowedTreatments.filter((t) => t !== 'CAPITALIZED'),
    reason: LOAN_INTEREST_CAPITALIZATION_EXCLUDED,
  };
}
