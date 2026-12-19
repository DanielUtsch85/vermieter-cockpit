import { LAND_BUILDING_PLAUSIBILITY, type LandBuildingPlausibilityParameters } from '../../acquisition/index.js';
import type { BusinessDate, RuleVersion } from '../../../shared/index.js';

/**
 * `DE_LAND_BUILDING_PLAUSIBILITY` (api-design.md §58T rule 5, VC-X-44; Entscheidung des Projektinhabers, 2026-11-06,
 * question 9): the threshold of the plausibility warning on a land/building allocation, its directions, the methods
 * whose allocation without a comparison carries the informative hint, and the review states that close the warning
 * without a reason (question 5). It decides **no figure**: it is not named by a component's year, not listed in §59A's
 * `ruleVersions` and not in a recorded version's inputs; the flag names it in `details.rule`. Pinned on its own in
 * `frozen-rules.test.ts`.
 *
 * The threshold of 10 percentage points (warning from ten points inclusive) is an **internal reason to review**, never a
 * legal threshold or tolerance. `landShareDeviationVerified: true` (in place, 2026-12-18, before the first enablement of
 * stage 1, as §60 open question 11 allows; the pin updated explicitly) means **confirmed as a reason to review**: the tax
 * research of 2026-12-18, S-B4 (Frage 17), confirmed orally by the tax advisor on 2026-12-18 to the document with
 * checksum 60add355… (laut Projektinhaber), calls a deviation of more than ten points defensible as a reason to review;
 * DE warns from ten inclusive (Entscheidung des Projektinhabers, 2026-12-18; api-design §58T). It does **not** mean
 * „Rechtsgrenze“: the law names no threshold. Before (provisional, question 2): `false`.
 */
export const DE_LAND_BUILDING_PLAUSIBILITY_V1: RuleVersion<LandBuildingPlausibilityParameters> = {
  ruleCode: LAND_BUILDING_PLAUSIBILITY,
  version: 1,
  title: 'Plausibilisierung der Aufteilung Grund und Boden / Gebäude',
  legalBasis: 'keine Schwelle im Gesetz; Plausibilisierung nach Prüfbericht 2026-11-01, Frage 17 (BFH IX R 12/14, VERIFY)',
  effectiveFrom: '2006-01-01' as BusinessDate,
  effectiveTo: null,
  parameters: {
    landShareDeviation: '0.10',
    // Confirmed as a reason to review (B4, 2026-12-18), not a legal tolerance; see the comment above.
    landShareDeviationVerified: true,
    directions: ['LAND_SHARE_LOWER', 'LAND_SHARE_HIGHER'],
    notCheckedMethods: ['PURCHASE_CONTRACT', 'OTHER'],
    closingReviewStates: ['ADVISOR_CONFIRMED'],
  },
  source:
    'api-design §58T; Prüfbericht 2026-11-01, Frage 17 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidung des Projektinhabers, 2026-11-06 (Fragen 1 bis 10; Schwelle vorläufig, beratungsfragen.md §2); in place 2026-12-18: landShareDeviationVerified true, als Prüfanlass bestätigt, keine gesetzliche Toleranz (Steuerrecherche 2026-12-18, B4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18)',
};
