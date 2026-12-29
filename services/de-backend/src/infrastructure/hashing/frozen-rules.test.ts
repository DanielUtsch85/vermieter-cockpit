import { describe, expect, it } from 'vitest';
import {
  DE_AFA_BUILDING_LINEAR_V1,
  DE_AFA_BUILDING_LINEAR_V2,
  DE_AFA_MOVABLE_LINEAR_V1,
  DE_LAND_BUILDING_ALLOCATION_REGIME_V1,
  DE_LAND_BUILDING_ALLOCATION_REGIME_V2,
  DE_LAND_BUILDING_PLAUSIBILITY_V1,
  ruleVersionHash,
} from '../../domains/depreciation/index.js';
import { DE_82B_DISTRIBUTION_V1, DE_ANSCHAFFUNGSNAHE_V1, DE_CASH_TIMING_V1, SHARE_REDUCTION_NOTE } from '../../domains/taxation/index.js';
import { TAX_RULES } from '../../domains/tax-rules/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { sha256Fingerprinter } from './sha256-fingerprinter.js';

/**
 * The frozen rule versions (api-design.md §60 "Rule versions: frozen from VC-8-04 on", decided 2026-10-31, third set,
 * open question 11): the `ruleVersionHash` of each, read from the registry, pinned as literals. Any edit of a covered
 * field (`title`, `legalBasis`, `effectiveFrom`, `parameters`, `source`) turns this red; an `effectiveTo` set does not.
 *
 * Until the first productive enablement of `DEPRECIATION_RECORDING_ENABLED` (the binding freeze point), the AfA versions
 * may still take the tax advisor's answers in place: such a change updates these literals explicitly, in the same
 * commit. From the first productive enablement on, a change is a new version and these literals are never updated.
 */
const PINNED: readonly (readonly [string, number, string])[] = [
  ['DE_CATEGORY_DEFAULTS', 1, '4f4564da44620baf6861f3a17505f92a6add75456a9d5de35e086944a21584de'],
  // Updated in place by §60 open question 11 (before the first productive enablement; recording still disabled) for the
  // tax review of 01.11.2026, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01
  // (docs/germany/pruefbericht-2026-11-01.md, "Nach Bestätigung auflösbare VERIFY-Punkte"): `verified.rates` of @1,
  // `end.disposal.verified`, the new `shareReduction`, and the sources. Before: @1 75dec496…3bc6, @2 6ccacf8e…6827,
  // movable @1 8a5d3a77…3ece (its `end` is the building rule's).
  // Again for @1 on 2026-11-01: `verified.shorterUsefulLifeThresholds` true (the owner decided that Frage 8 covers @1's
  // two bands of 50 and 40 years). Before: 6c590e6c…12ff.
  // Again for @1 and @2 for §59C (VC-X-37, decided by the owner on 2026-11-01; Prüfbericht 01.11.2026, Frage 2): the new
  // parameter `methodStatus` in both versions, the withdrawn DEPRECIATION_METHOD_UNKNOWN noted, and Frage 2 in both
  // sources. Recording is still disabled. Before: @1 a020ad6d…5f1f, @2 f8b7119c…1025.
  // Again for @1 and @2 for §59D (VC-X-42, decided by the owner on 2026-11-01; Prüfbericht 2026-11-01, Fragen 10 und 24,
  // mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01): the new parameter
  // `basis.costClassification` in both versions, and Frage 24 in both sources. Recording is still disabled.
  // Before: @1 0f63d02c…bb64, @2 4ff946eb…54c6.
  // Again for @1 and @2 for §59G Part 1 (VC-X-41; Prüfbericht 2026-11-01, Fragen 8 und 9, mündlich bestätigt durch den
  // Steuerberater, laut Projektinhaber am 2026-11-01; the owner's decisions of 2026-11-02): `shorterUsefulLife` gains the
  // Stichtag, the cases and the late evidence's release, `subsequentCostRate` drops `shorterLifeVerified` for
  // `shorterLife`/`afterRemainingLife` NOT_COMPUTABLE. Recording is still disabled. Before: @1 260758f8…4bda, @2 4b2b9c28…8c3a.
  // Again for @1 and @2 for §59F (VC-X-38; Prüfbericht 2026-11-01, Frage 5, mündlich bestätigt durch den Steuerberater,
  // laut Projektinhaber am 2026-11-01; the owner's decisions of 2026-11-02): `subsequentCostStart` takes the completion of
  // the work (`date`, `performanceRequired`, `spansYearEnd`, `exemptTaxCategories`), `verified` true for the confirmed
  // rule and `notBeforeOwnerStart` as an open reading of its own. Recording is still disabled.
  // Before: @1 b9e8bfd9…d21f, @2 efe5ba03…cf9e.
  // Again for @1 and @2 for §59G (VC-X-41; Entscheidung des Projektinhabers, 2026-11-02, 238-3): only the entry's own
  // `evidence.documentReference` counts as the late evidence, so `shorterUsefulLife.lateEvidenceRelease.evidence` is
  // `ENTRY_DOCUMENT_REFERENCE` (was `true`, which also took the asset's `sourceReferences`). Recording is still disabled.
  // Before: @1 4e3c7f46…678c, @2 bbe0fecc…2d84 (the counter-check below recomputes both).
  // Again for @1 and @2 for §59G Part 2 (VC-X-41 Part 2; Prüfbericht 2026-11-01, Fragen 8 und 9, mündlich bestätigt durch
  // den Steuerberater, laut Projektinhaber am 2026-11-01; Entscheidung des Projektinhabers, 2026-11-02, questions 2, 3, 4,
  // 8 and 11, landing before the first enablement): `fromEvidenceYear` RESIDUAL_OVER_REMAINING_LIFE, `residualValue`,
  // `evidenceYearCounts` FROM_JANUARY, `thresholdYears` FROM_FIRST_YEAR, `lateEvidenceRelease.declaredAfa`,
  // `declaredAfaDiffers`, the source; `subsequentCostRate.shorterLife` REMAINING_USEFUL_LIFE and `partsBeforeSwitch`.
  // Recording is still disabled. Before: @1 e7cc8abb…5fce, @2 b7cd96ab…33d8 (the counter-check below recomputes both).
  // Again for @1 and @2 for §59I (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15, replacing §59G open question
  // 2's January rule before the first enablement): `evidenceYearCounts` FROM_VALUATION_MONTH, the new `switchNotBefore`,
  // `lastMonthFrom` and `lateDocument`, `lateEvidenceRelease.firstOpenYear`, the source. Recording is still disabled.
  // Before: @1 faf89a3f…5d87, @2 cae4d35f…36f8 (the counter-check below recomputes both).
  // Again for @1 and @2 for §59F's amendment (VC-X-110; Steuerrecherche 2026-12-18, E1 und E2, mündlich bestätigt durch
  // den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18, in derselben
  // Version vor der ersten Freischaltung, §60 Frage 11): `subsequentCostStart.spansYearEnd` YEAR_END_PROGRESS with its
  // point day, estimated points, rounding, missing, legal basis and source; `notBeforeOwnerStart` verified true with E2's
  // source and its legal basis. Recording is still disabled. Before: @1 29152945…9ceb, @2 1e2d671e…19e1 (the
  // counter-check below recomputes both).
  // Again for @1 and @2 for §59I's amendment "the release confirms the three values" (VC-X-111; Entscheidung des
  // Projektinhabers, 2026-12-20, open question 3, in place before the first enablement, §60 Frage 11):
  // `lateEvidenceRelease.confirmedValues` SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH and the source naming the decision.
  // The computation (S, L, R_i, every yearly figure) is unchanged. Recording is still disabled. Before: @1 8415e76c…3514,
  // @2 982fab02…6728 (the counter-check below recomputes both).
  // Again for @1 and @2 for §59I's amendment "the yearly amount of the residual spread" (VC-X-150; Entscheidung des
  // Projektinhabers, 2026-12-28, Punkt 3 and #683, with the start go: „Pins von @1 und @2 ausdrücklich, vorher und
  // nachher im Kommentar“; Steuerrecherche 2026-12-28, H1a and H2a, mündlich bestätigt durch den Steuerberater zur
  // Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28), in place before the first enablement:
  // the new `shorterUsefulLife.spreadAmounts` FIXED_YEARLY_REMAINDER_IN_LAST_YEAR (the only value, #683 question 4) and the
  // source naming the decision. The yearly figures from `S`, and of later costs to the same `L`, change by cents; `S`,
  // `R_i`, `L` and the band years do not. Recording is still disabled.
  // Before: @1 b2bdf332…2da9, @2 50f1f848…aa5b. After: @1 1520932d…607e, @2 13258c9b…b1da (the counter-check below
  // recomputes the before).
  // Again for @1 only for §59A's amendment "`@1`'s shorter useful life confirmed by the advisor" (VC-X-151; Entscheidung des
  // Projektinhabers, 2026-12-28, Punkt 9: „eigener Code-PR mit ausdrücklichem Pin-Wechsel (vorher/nachher im Kommentar)“,
  // and on #684 questions 1–3; Steuerrecherche 2026-12-28, H5, mündlich bestätigt durch den Steuerberater zur
  // Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28), in place before the first enablement:
  // only the change note at the end of `source`; no parameter, no figure and no flag changes. @2 stays.
  // Before: @1 1520932d…607e. After: @1 06c00c18…f56d (the counter-check below recomputes the before).
  // Again for @1 and @2 for §59I's amendment "the release also confirms the forecast for the switch year" (VC-X-154;
  // Entscheidung des Projektinhabers, 2026-12-29, zu #687: „neuer Wert von confirmedValues, beide Pins in place,
  // Vorher-Wert ist der Stand von main beim Code-PR“), in place before the first enablement:
  // `lateEvidenceRelease.confirmedValues` SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST (the old value
  // leaves the type) and the source naming the decision. The computation (S, L, R_i, every yearly figure) is unchanged.
  // Recording is still disabled. Before (main 432cfc7): @1 06c00c18…f56d, @2 13258c9b…b1da.
  // After: @1 f5c98dd1…6850, @2 ee5bb792…0dce (the counter-check below recomputes the before).
  // Again for @1 and @2 for §59I's "Amendment VC-X-162: the fixed yearly amount rounded down when the remainder would be
  // negative" (Entscheidung des Projektinhabers, 2026-12-29, A2: „Pins von @1 und @2 in place mit Vermerk, weil sich die
  // Bedeutung von FIXED_YEARLY_REMAINDER_IN_LAST_YEAR ändert.“), in place before the first enablement: only the change
  // note at the end of `shorterUsefulLife.source`; the value's name stays. Every yearly figure whose half-up amounts left
  // a non-negative remainder is unchanged; a tiny value over many months (0.39 over 282 months), which threw before, now
  // shows amounts rounded down. Recording is still disabled.
  // Before (main aedd5a16, after VC-X-154): @1 f5c98dd1…6850, @2 ee5bb792…0dce. After: @1 e72955c8…d345, @2 40e36ccb…6daf (the counter-check below
  // recomputes the before).
  ['DE_AFA_BUILDING_LINEAR', 1, 'e72955c885bd9077e62e42989c3b2bb7aa61a01bbbdb21ea2bde1f850db9d345'],
  ['DE_AFA_BUILDING_LINEAR', 2, '40e36ccb166b66980db44a6d96997eb15ce2ea4d9a8de89001a28b9367f76daf'],
  // Changed in place for §59H (VC-X-101; Steuerrecherche 2026-12-18, S-C1 und S-C2, mündlich bestätigt durch den
  // Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-15 question 5 and
  // 2026-12-18, the code go), before the first enablement: the new `basis.laterItems.addition` (method, from the start of
  // the addition's year, legalBasis) and the change note in its `source`. Recording is still disabled.
  // Before: @1 85d92963…f06a (the counter-check below recomputes it).
  // Again for §59J (VC-X-114; Steuerrecherche 2026-12-22, S-F1, mündlich bestätigt durch den Steuerberater, laut
  // Projektinhaber am 2026-12-22; Entscheidung des Projektinhabers, 2026-12-22, questions 2 and 7), before the first
  // enablement: the new `purchasePart` (the life from the buyer's statement in months, the start in the month of the
  // buyer's economic transfer) and the change note in its `source`. Every existing figure is unchanged (ACC8, §59H's
  // examples). Recording is still disabled. Before: @1 c7f30cb8…1cc (the counter-check below recomputes it).
  // Again for §59J's amendment of 2026-12-27 (VC-X-147, G4; Steuerrecherche 2026-12-27, S-G4, mündlich bestätigt durch
  // den Steuerberater, laut Projektinhaber am 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27, Abend, question 4:
  // in place, the pin moved explicitly), before the first enablement: `purchasePart.costs` (only shared costs onto a
  // part) and `purchasePart.toVerify` (the confirmation per Acquisition), with the change note in its `source`. Every
  // figure without a property-only cost is unchanged. Recording is still disabled. Before: @1 147f9dc5…2e7a (the
  // counter-check below recomputes it).
  ['DE_AFA_MOVABLE_LINEAR', 1, '3ac0a376a709185c2396b72032a824132f662f95101d58cdfb03e228b308b1f5'],
  // A Phase-7 rule, pinned from §59D on (VC-X-42; §59D open question 3, decided by the owner on 2026-11-01): changed in
  // place by the parameter `costClassification` (Prüfbericht 2026-11-01, Fragen 10 und 24, mündlich bestätigt durch den
  // Steuerberater, laut Projektinhaber am 2026-11-01), with a change note in its `source`. Its freeze point is the
  // documented go-live of the first productive installation (the owner's version decision of 2026-11-01), not the
  // enablement of recording: until then a change updates this literal explicitly, in the same commit.
  // Again for §59F (VC-X-38; Prüfbericht 2026-11-01, Fragen 14 und 16, mündlich bestätigt durch den Steuerberater, laut
  // Projektinhaber am 2026-11-01; the owner's decisions of 2026-11-01 and 2026-11-02): the parameter `performance` and the
  // change note in its `source`. Before: e8e55a58…c3ff.
  // Again for VC-X-38 Part 2 (§59F; Entscheidung des Projektinhabers, 2026-11-02, 239-2): the parameter
  // `performance.partialTreatment` (the window part CAPITALIZED, the rest DEDUCTIBLE, the amounts from the evidenced
  // points) and the change note in its `source`. Recording is still disabled. Before: 6f14e4ac…1c57 (the counter-check
  // below recomputes it).
  // Again in the same PR (the owner's review of #252): `performance.partialTreatment.straddledEdge` "END", the partial
  // treatment across the window's end only; a source begun before the transfer date stays refused (`STRADDLES_START`)
  // until the owner and the advisor decide. Before: dadb1895…6587 (the counter-check below recomputes it).
  // Again for VC-X-27 (§58M; Prüfbericht 2026-11-01, Frage 16, mündlich bestätigt durch den Steuerberater, laut
  // Projektinhaber am 2026-11-01; Entscheidung des Projektinhabers, 2026-11-04, M8: in `@1` with a parameter): the
  // parameter `hausgeldMaintenance` and the change note in its `source`. Recording is still disabled. Before:
  // d4e797c4…9f45 (the counter-check below recomputes it).
  // Again on 2026-12-18 (Entscheidung des Projektinhabers, 2026-12-18; Steuerrecherche 2026-12-18, S-B1c, mündlich
  // bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18): `performance.legalBasis` cites BMF 26.01.2026,
  // BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017) instead of „BMF 20.10.2017, Rn. 1 ff.“; the Fundstelle only, no
  // parameter changes. Before the documented go-live, so in place. Before: 7cbb166d…5eae (the counter-check below
  // recomputes it).
  // Again for VC-X-56 (§58M Amendment; Steuerrecherche 2026-12-18, D1–D4, mündlich bestätigt durch den Steuerberater,
  // laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20, open question 11):
  // `hausgeldMaintenance.lines` gains MAINTENANCE/CAPITALIZED, `aboveThreshold` becomes the capitalisation of an
  // itemised line, and the change note in its `source`. Before the documented go-live, so in place. Hash davor:
  // cc6c1494…f2c2 (the counter-check below recomputes it).
  // Again for VC-X-138 (§58B Amendment of 2026-12-26; Entscheidung des Projektinhabers, 2026-12-27, questions 1–5 as
  // proposed): the parameter `unlinkedCapitalized` (a `CAPITALIZED` Erhaltung source without the link is listed, in the
  // upper bound only, and holds the check `NOT_FINAL`) and the change note in its `source`. The reading is research, not
  // confirmed by a professional (beratungsfragen.md §14). Before the documented go-live, so in place. Before:
  // 0152f9a9…5c47 (the counter-check below recomputes it).
  // Again for VC-X-138 Part 2 (§58B Amendment of 2026-12-27; Entscheidung des Projektinhabers, 2026-12-28, questions 1–10,
  // question 2 with its deviation; Steuerrecherche 2026-12-27, G2c, mündlich bestätigt durch den Steuerberater, laut
  // Projektinhaber am 2026-12-27): the parameter `treatment` (`COUNTS`, `EXCLUDED` with its four reasons, `OPEN`) and the
  // change note in its `source`. Before the documented go-live, so in place. Before: @1 b59b3661…12c3 (the counter-check
  // below recomputes it).
  // Again for VC-X-156 (§59F Amendment "work across the transfer date, the split at the window's start"; Entscheidung des
  // Projektinhabers, 2026-12-28, H1–H8, point 8, and 2026-12-29, questions 1–7 as proposed; Steuerrecherche 2026-12-28, H4,
  // mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am
  // 28.12.2026): `performance.partialTreatment.straddledEdge` `START_AND_END`, the parameters `beforeTransferPart` and
  // `beforeTransferCategories` and the change note in its `source`. Before the start-day freeze, so in place. Before: @1
  // 9f916261…6ad0 (the counter-check below recomputes it).
  ['DE_ANSCHAFFUNGSNAHE', 1, '9bf345a5f804f02c4c33cbc27a3e80d085899cb9cf2fa65cb775ec7a4f0f03c1'],
  // New with §59E (VC-X-36, decided by the owner on 2026-11-01; Prüfbericht 2026-11-01, Frage 23, mündlich bestätigt
  // durch den Steuerberater, laut Projektinhaber am 2026-11-01): a classification's `treatmentRule`, so pinned from its
  // first commit on; a change is `@2` (§59E "Frozen rules"). The AfA rules and DE_CATEGORY_DEFAULTS@1 are unchanged.
  ['DE_CONSTRUCTION_PERIOD_INTEREST', 1, '554fb1d188d9e4660e4628f4b35c9ed855f91cc312627e630e400af917b9809b'],
  // A Phase-7 rule, pinned from §58F on (VC-X-39): changed in place by the parameter `dueDate.recordedSources` and a
  // change note in its `source` (Prüfbericht 2026-11-01, Frage 18, mündlich bestätigt durch den Steuerberater, laut
  // Projektinhaber am 2026-11-01; owner decisions 2026-11-01 and 2026-11-02: no 10-day shift without a recorded due
  // date, parameter and hash updated explicitly, no backfill). Before (never pinned): b7fa5cf1…87f8. Its freeze point is
  // the documented go-live of the first productive installation: until then a change updates this literal explicitly,
  // in the same commit; after it, a change is `@2`.
  ['DE_CASH_TIMING', 1, 'dab6ce4e53383d47c0505dee9988316075c9c25cc2bb28abfb2ff75b292241cf'],
  // New with §58T (VC-X-44; Entscheidung des Projektinhabers, 2026-11-06, question 9): a pin of its own, added; no existing
  // pin changes. It decides no figure (never in §59A's `ruleVersions`). Its threshold is provisional (question 2): an
  // advisor's answer before the first enablement of stage 1 is taken into @1 and updates this literal explicitly, in the
  // same commit (as §60 open question 11 allows); after it, the answer is @2.
  // Changed in place on 2026-12-18, before the first enablement of stage 1 (Entscheidung des Projektinhabers,
  // 2026-12-18; Steuerrecherche 2026-12-18, S-B4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am
  // 2026-12-18): `landShareDeviationVerified: true`, i.e. ten points confirmed as an internal reason to review, not a
  // legal tolerance; the change note in its `source`. The threshold itself is unchanged. Before: 7d8049fd…cef5 (the
  // counter-check below recomputes it).
  ['DE_LAND_BUILDING_PLAUSIBILITY', 1, 'eec408d299f26f190f9bd98904b426e438468fbc1d777188b77a47d7f4e23a2c'],
  // §58T amendment of 2026-12-23 (VC-X-123; Entscheidung des Projektinhabers, 2026-12-23, question 1; the owner's go of
  // 2026-12-24): the allocation regime by the contract date, both versions pinned. It decides no figure.
  ['DE_LAND_BUILDING_ALLOCATION_REGIME', 1, '87d239b79d289b8ad9b3709bd8e2274bb9df6d30c37136de9af65c430674ed0b'],
  ['DE_LAND_BUILDING_ALLOCATION_REGIME', 2, 'a3f840b6a78b35e1465acd2ac686d6653a7c0bd36690c775ccd39569f48072dc'],
  // A Phase-7 rule, pinned from VC-X-157 on (§58C Amendment "§ 82b, an owner reduces their share during a distribution";
  // Entscheidung des Projektinhabers, 2026-12-29, question 5: „Parameter shareReduction auf DE_82B_DISTRIBUTION@1 in
  // place, Pin ab diesem Commit“; Steuerrecherche 2026-12-28, H6, mündlich bestätigt durch den Steuerberater zur
  // Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28): changed in place by the parameter
  // `shareReduction` and the change note in its `source`. Before (never pinned): ba62639e…7af0 (the counter-check below
  // recomputes it). Its freeze point is the Phase-7 start-day entry (Entscheidung des Projektinhabers, 2026-12-28,
  // abends, point 2): until then a change updates this literal explicitly, in the same commit; after it, a change is `@2`.
  ['DE_82B_DISTRIBUTION', 1, '192268de82010e4742aebf5b5ecee5c7cd4aa6369cfbbbf5a49719b9b34dfe2f'],
];

/** The change note VC-X-38 Part 2 added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const PART_2_NOTE = '; VC-X-38 Part 2 in place: performance.partialTreatment, Entscheidung des Projektinhabers 2026-11-02 (239-2), api-design §59F';
/** The change note VC-X-27 (§58M) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const HAUSGELD_NOTE =
  '; VC-X-27 in place: hausgeldMaintenance, Prüfbericht 2026-11-01, Frage 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidung des Projektinhabers 2026-11-04, api-design §58M';
/** `performance.legalBasis` of `DE_ANSCHAFFUNGSNAHE@1` before 2026-12-18 (the Fundstelle BMF 20.10.2017). */
const LEGAL_BASIS_BEFORE_FUNDSTELLE = '§ 6 Abs. 1 Nr. 1a EStG; BMF 20.10.2017, Rn. 1 ff. (Durchführung der Maßnahme)';
/** The change note VC-X-56 (§58M Amendment) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_56_NOTE =
  '; VC-X-56 in place: hausgeldMaintenance.lines MAINTENANCE/CAPITALIZED and aboveThreshold, Steuerrecherche 2026-12-18, D1–D4 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18); Entscheidung des Projektinhabers 2026-12-18 und 2026-12-20, api-design §58M Amendment VC-X-56';
/** The change note VC-X-138 (§58B Amendment of 2026-12-26) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_138_NOTE =
  '; VC-X-138 in place: unlinkedCapitalized, Anweisung des Projektinhabers 2026-12-26 (B4) und Entscheidung des Projektinhabers 2026-12-27, api/taxation.md §58B Amendment of 2026-12-26; BFH 14.06.2016, IX R 25/14 (Recherche 2026-12-13, nicht von einer Fachperson bestätigt; beratungsfragen.md §14)';
/** The change note VC-X-138 Part 2 (§58B Amendment of 2026-12-27) added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_138_P2_NOTE =
  '; VC-X-138 Part 2 in place: treatment, Entscheidung des Projektinhabers 2026-12-28, api/taxation.md §58B Amendment of 2026-12-27; Steuerrecherche 2026-12-27, G2c (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27)';
/** The change note VC-X-156 (§59F Amendment "work across the transfer date") added to `DE_ANSCHAFFUNGSNAHE@1`'s `source`. */
const VC_X_156_NOTE =
  '; VC-X-156 in place: performance.partialTreatment at the window start (straddledEdge START_AND_END, beforeTransferPart, beforeTransferCategories), Entscheidung des Projektinhabers 2026-12-28 (H1–H8, Punkt 8) und 2026-12-29, api/depreciation.md §59F Amendment VC-X-156; Steuerrecherche 2026-12-28, H4 (mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 28.12.2026)';
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-156: `straddledEdge` `END`, without the part before the transfer and its change note. */
const beforeVcx156 = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const partial = v.parameters.performance.partialTreatment;
  if (partial === undefined) return v;
  const { beforeTransferPart: _part, beforeTransferCategories: _categories, ...rest } = partial;
  return {
    ...v,
    parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: { ...rest, straddledEdge: 'END' } } },
    source: v.source.replace(VC_X_156_NOTE, ''),
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-138 Part 2: without `treatment` and its change note (and before VC-X-156). */
const beforeVcx138p2 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx156(rule);
  const { treatment: _withdrawn, ...parameters } = v.parameters;
  return { ...v, parameters, source: v.source.replace(VC_X_138_P2_NOTE, '') };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-138: without `unlinkedCapitalized` and its change note (and before Part 2). */
const beforeVcx138 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx138p2(rule);
  const { unlinkedCapitalized: _withdrawn, ...parameters } = v.parameters;
  return { ...v, parameters, source: v.source.replace(VC_X_138_NOTE, '') };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-56: no capitalised line, manual review above 15 %, no change note (and before VC-X-138). */
const beforeVcx56 = (rule: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const v = beforeVcx138(rule);
  const q = v.parameters.hausgeldMaintenance;
  if (q === undefined) return v;
  const lines = q.lines.filter((line) => !(line.taxCategory === 'MAINTENANCE' && line.treatment === 'CAPITALIZED'));
  return {
    ...v,
    parameters: { ...v.parameters, hausgeldMaintenance: { ...q, lines, aboveThreshold: 'NO_SUGGESTION_MANUAL_REVIEW' } },
    source: v.source.replace(VC_X_56_NOTE, ''),
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before 2026-12-18: the old Fundstelle in `performance.legalBasis` (and before VC-X-56). */
const beforeFundstelle = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const old = beforeVcx56(v);
  return {
    ...old,
    parameters: { ...old.parameters, performance: { ...old.parameters.performance, legalBasis: LEGAL_BASIS_BEFORE_FUNDSTELLE } },
  };
};
/** `DE_ANSCHAFFUNGSNAHE@1` as it was before VC-X-27: without `hausgeldMaintenance` and its change note (and with the old Fundstelle). */
const beforeHausgeld = (v: typeof DE_ANSCHAFFUNGSNAHE_V1): typeof DE_ANSCHAFFUNGSNAHE_V1 => {
  const old = beforeFundstelle(v);
  const { hausgeldMaintenance: _withdrawn, ...parameters } = old.parameters;
  return { ...old, parameters, source: old.source.replace(HAUSGELD_NOTE, '') };
};
/** The change note of §59H (VC-X-101) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const ADDITION_NOTE =
  '; in place 2026-12-19: basis.laterItems.addition (api-design §59H, VC-X-101), Steuerrecherche 2026-12-18, S-C1 und S-C2, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18';
/** The change note of §59J (VC-X-114) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const PURCHASE_PART_NOTE =
  '; in place 2026-12-22: purchasePart (api-design §59J, VC-X-114), Steuerrecherche 2026-12-22, S-F1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-22; Entscheidung des Projektinhabers, 2026-12-22';
/** The change note of §59J's amendment of 2026-12-27 (VC-X-147, G4) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const G4_NOTE =
  '; in place 2026-12-27: purchasePart.costs and purchasePart.toVerify (api-design §59J Amendment of 2026-12-27, VC-X-147), Steuerrecherche 2026-12-27, S-G4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27';
/** `DE_AFA_MOVABLE_LINEAR@1` as it was before VC-X-147: without `purchasePart.costs`, `.toVerify` and their change note. */
const beforeG4 = (v: typeof DE_AFA_MOVABLE_LINEAR_V1) => {
  const { costs: _costs, toVerify: _toVerify, ...purchasePart } = v.parameters.purchasePart;
  return { ...v, parameters: { ...v.parameters, purchasePart }, source: v.source.replace(G4_NOTE, '') } as unknown as typeof DE_AFA_MOVABLE_LINEAR_V1;
};
/** `DE_AFA_MOVABLE_LINEAR@1` as it was before §59J: without `purchasePart` and its change note (and before VC-X-147). */
const beforePurchasePart = (v: typeof DE_AFA_MOVABLE_LINEAR_V1) => {
  const old = beforeG4(v);
  const { purchasePart: _added, ...parameters } = old.parameters;
  return { ...old, parameters, source: old.source.replace(PURCHASE_PART_NOTE, '') } as unknown as typeof DE_AFA_MOVABLE_LINEAR_V1;
};
/** The change note of 2026-12-18 in `DE_LAND_BUILDING_PLAUSIBILITY@1`'s `source`. */
const VERIFIED_NOTE =
  '; in place 2026-12-18: landShareDeviationVerified true, als Prüfanlass bestätigt, keine gesetzliche Toleranz (Steuerrecherche 2026-12-18, B4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18)';

/** The change note of 2026-12-28 at the end of `DE_AFA_BUILDING_LINEAR@1`'s `source` (VC-X-151, H5). */
const H5_NOTE =
  '; in place 2026-12-28: verified.shorterUsefulLifeThresholds bestätigt für 2006–2022 (< 50 / < 40 Jahre, Rechenweg; Steuerrecherche 2026-12-28, H5, mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28; Entscheidung des Projektinhabers, 2026-12-28, Punkt 9)';
/** The decision of 2026-12-29 at the end of the building rules' `shorterUsefulLife.source` (VC-X-154). */
const VC_X_154_SOURCE =
  '; Entscheidung des Projektinhabers vom 2026-12-29 (api-design §59I Nachtrag VC-X-154: die Freigabe bestätigt zusätzlich die Prognose für das Wechseljahr; Steuerrecherche 2026-12-28, H1a, mündlich bestätigt durch den Steuerberater zur Ausgangsfassung mit Prüfsumme 946b0d5e…fb28, laut Projektinhaber am 2026-12-28)';
/** `@1` as it stood before VC-X-151: the same rule without the H5 change note; the earlier counter-checks start from it. */
/** The change note of 2026-12-29 at the end of `shorterUsefulLife.source` of @1 and @2 (VC-X-162, A2). */
const SPREAD_FLOOR_NOTE =
  '; in place 2026-12-29: FIXED_YEARLY_REMAINDER_IN_LAST_YEAR rundet den Jahresbetrag ab (floor auf den Cent), wenn der Rest im letzten Jahr sonst negativ würde (Entscheidung des Projektinhabers vom 2026-12-29, A2; api-design §59I Nachtrag VC-X-162)';

/** §59I's amendment of 2026-12-29 (VC-X-162): the building rule without the change note of `shorterUsefulLife.source`. */
const before162Of = <R extends typeof DE_AFA_BUILDING_LINEAR_V1>(rule: R): R => ({
  ...rule,
  parameters: {
    ...rule.parameters,
    shorterUsefulLife: { ...rule.parameters.shorterUsefulLife, source: rule.parameters.shorterUsefulLife.source.replace(SPREAD_FLOOR_NOTE, '') },
  },
});

const V1_BEFORE_151 = before162Of({ ...DE_AFA_BUILDING_LINEAR_V1, source: DE_AFA_BUILDING_LINEAR_V1.source.replace(H5_NOTE, '') });

describe('the frozen rule versions (§60)', () => {
  it.each(PINNED)('%s@%i keeps its pinned hash', (ruleCode, version, hash) => {
    const rule = TAX_RULES.find({ ruleCode, version });
    expect(rule).toBeDefined();
    expect(ruleVersionHash(rule as NonNullable<typeof rule>, sha256Fingerprinter)).toBe(hash);
  });

  it('counter-checks on a copy of the plausibility rule (§58T): the threshold, a direction, a method and the closing states each move the hash; effectiveTo does not', () => {
    const v = DE_LAND_BUILDING_PLAUSIBILITY_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(hash(v)).toBe('eec408d299f26f190f9bd98904b426e438468fbc1d777188b77a47d7f4e23a2c');
    for (const parameters of [
      { ...v.parameters, landShareDeviation: '0.15' },
      { ...v.parameters, landShareDeviationVerified: false },
      { ...v.parameters, directions: ['LAND_SHARE_LOWER' as const] },
      { ...v.parameters, notCheckedMethods: ['PURCHASE_CONTRACT' as const] },
      { ...v.parameters, closingReviewStates: [] },
    ]) {
      expect(hash({ ...v, parameters })).not.toBe(hash(v));
    }
    expect(hash({ ...v, source: `${v.source} ` })).not.toBe(hash(v));
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it.each([
    [DE_LAND_BUILDING_ALLOCATION_REGIME_V1, '87d239b79d289b8ad9b3709bd8e2274bb9df6d30c37136de9af65c430674ed0b', 'ESTG_6F'],
    [DE_LAND_BUILDING_ALLOCATION_REGIME_V2, 'a3f840b6a78b35e1465acd2ac686d6653a7c0bd36690c775ccd39569f48072dc', 'BFH_CASE_LAW'],
  ] as const)(
    'counter-checks on a copy of the regime rule @%#(VC-X-123): the regime, effectiveFrom, legalBasis and source move the hash; effectiveTo does not',
    (v, pinned, other) => {
      const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
      expect(hash(v)).toBe(pinned);
      expect(hash({ ...v, parameters: { regime: other } })).not.toBe(pinned);
      expect(hash({ ...v, effectiveFrom: '2026-12-22' as BusinessDate })).not.toBe(pinned);
      expect(hash({ ...v, legalBasis: `${v.legalBasis} ` })).not.toBe(pinned);
      expect(hash({ ...v, title: `${v.title} ` })).not.toBe(pinned);
      expect(hash({ ...v, source: `${v.source} ` })).not.toBe(pinned);
      expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(pinned);
    },
  );

  it('counter-checks on a copy of the building rule: shorterThanYears, title or legalBasis change the hash; effectiveTo does not', () => {
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const bands = v.parameters.bands.map((b, i) =>
      i === 0 ? { ...b, shorterUsefulLife: { ...b.shorterUsefulLife, shorterThanYears: b.shorterUsefulLife.shorterThanYears + 1 } } : b,
    );
    expect(hash({ ...v, parameters: { ...v.parameters, bands } })).not.toBe(hash(v));
    expect(hash({ ...v, title: `${v.title} ` })).not.toBe(hash(v));
    expect(hash({ ...v, legalBasis: `${v.legalBasis} ` })).not.toBe(hash(v));
    // §59C: the method status's standard is a covered parameter too.
    const methodStatus = { ...v.parameters.methodStatus, confirmedReviewStates: ['ADVISOR_CONFIRMED'] };
    expect(hash({ ...v, parameters: { ...v.parameters, methodStatus } })).not.toBe(hash(v));
    // §59D: the cost classification policy is a covered parameter too.
    const basis = { ...v.parameters.basis, costClassification: { ...v.parameters.basis.costClassification, requiredFor: ['OTHER'] } };
    expect(hash({ ...v, parameters: { ...v.parameters, basis } })).not.toBe(hash(v));
    // §59F: the start's performance rule and its reading (confirmed with VC-X-110) are covered parameters too.
    const start = { ...v.parameters.subsequentCostStart, notBeforeOwnerStart: { ...v.parameters.subsequentCostStart.notBeforeOwnerStart, verified: false } };
    expect(hash({ ...v, parameters: { ...v.parameters, subsequentCostStart: start } })).not.toBe(hash(v));
    const spans = { ...v.parameters.subsequentCostStart, exemptTaxCategories: ['LOAN_INTEREST'] };
    expect(hash({ ...v, parameters: { ...v.parameters, subsequentCostStart: spans } })).not.toBe(hash(v));
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-check of VC-X-162 (§59I amendment of 2026-12-29, A2): the building rules without the change note had the former pinned hashes; the note is in both, once, and no parameter changed', () => {
    for (const rule of [DE_AFA_BUILDING_LINEAR_V1, DE_AFA_BUILDING_LINEAR_V2]) {
      expect(rule.parameters.shorterUsefulLife.source.endsWith(SPREAD_FLOOR_NOTE)).toBe(true);
      expect(rule.parameters.shorterUsefulLife.source.split(SPREAD_FLOOR_NOTE)).toHaveLength(2);
      expect(rule.parameters.shorterUsefulLife.spreadAmounts).toBe('FIXED_YEARLY_REMAINDER_IN_LAST_YEAR');
    }
    // The hashes before are main's at aedd5a16 (after VC-X-154).
    expect(ruleVersionHash(before162Of(DE_AFA_BUILDING_LINEAR_V1), sha256Fingerprinter)).toBe(
      'f5c98dd17c62b91808ce1728dcdb9e3ac845a559171ae8ff68bc4f328bc36850',
    );
    expect(ruleVersionHash(before162Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      'ee5bb7927eaa34e540d41f83c34cb1548cc8bedf6a548a64267c27ad67490dce',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const shorter = v.parameters.shorterUsefulLife;
    const changed = { ...v, parameters: { ...v.parameters, shorterUsefulLife: { ...shorter, source: `${shorter.source} ` } } };
    expect(ruleVersionHash(changed, sha256Fingerprinter)).not.toBe(ruleVersionHash(v, sha256Fingerprinter));
  });

  it('counter-check of VC-X-151 (§59A amendment of 2026-12-28, H5): @1 without the change note had the former pinned hash; the note is only in @1, and no parameter changed', () => {
    expect(DE_AFA_BUILDING_LINEAR_V1.source.endsWith(H5_NOTE)).toBe(true);
    expect(DE_AFA_BUILDING_LINEAR_V1.source.split(H5_NOTE)).toHaveLength(2);
    expect(ruleVersionHash(before154Of(V1_BEFORE_151), sha256Fingerprinter)).toBe('1520932ddd607d2cbd19516295bd9394399a85cfcd0f87325cc1b2f45399607e');
    expect(DE_AFA_BUILDING_LINEAR_V2.source).not.toContain(H5_NOTE);
    expect(DE_AFA_BUILDING_LINEAR_V2.source).not.toContain('H5');
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.verified).toEqual({ rates: true, shorterUsefulLifeThresholds: true });
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.bands.map((b) => b.shorterUsefulLife?.shorterThanYears)).toEqual([50, 40]);
  });

  /**
   * §59I's amendment of 2026-12-29 (VC-X-154): the building rule as VC-X-150 left it: `confirmedValues` the three values,
   * the source without the decision of 2026-12-29.
   */
  const before154Of = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    // VC-X-162's note came after VC-X-154's source, so it is taken out first.
    const rule = before162Of(current);
    const shorter = rule.parameters.shorterUsefulLife;
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        shorterUsefulLife: {
          ...shorter,
          lateEvidenceRelease: { ...shorter.lateEvidenceRelease, confirmedValues: 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH' },
          source: shorter.source.replace(VC_X_154_SOURCE, ''),
        },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-154 (§59I amendment of 2026-12-29): the building rules with the three values had the former pinned hashes, and another value moves the hash', () => {
    expect(before162Of(DE_AFA_BUILDING_LINEAR_V2).parameters.shorterUsefulLife.source.endsWith(VC_X_154_SOURCE)).toBe(true);
    expect(DE_AFA_BUILDING_LINEAR_V2.parameters.shorterUsefulLife.source.split(VC_X_154_SOURCE)).toHaveLength(2);
    expect(ruleVersionHash(before154Of(DE_AFA_BUILDING_LINEAR_V1), sha256Fingerprinter)).toBe(
      '06c00c18e6a4dc9ccca8db58a5f0ea0089e4be1a226a23445b8aa414bf4bf56d',
    );
    expect(ruleVersionHash(before154Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      '13258c9b40c73ff8da0389ec2d575883a557e5066ece0adb67834bb18364b1da',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const shorter = v.parameters.shorterUsefulLife;
    expect(shorter.lateEvidenceRelease.confirmedValues).toBe('SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST');
    for (const confirmedValues of ['NOT_REQUIRED', 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH'] as const) {
      const release = { ...shorter.lateEvidenceRelease, confirmedValues } as unknown as typeof shorter.lateEvidenceRelease;
      expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: { ...shorter, lateEvidenceRelease: release } } })).not.toBe(hash(v));
    }
    expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: { ...shorter, source: shorter.source.replace(VC_X_154_SOURCE, '') } } })).not.toBe(
      hash(v),
    );
    // Both versions carry the same release conditions; only the bands and `verified` differ (§59A).
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.shorterUsefulLife).toEqual(shorter);
  });

  /** §59I's amendment of 2026-12-28 (VC-X-150): the building rule as VC-X-111 left it: no `spreadAmounts`, the source before. */
  const before150Of = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    const rule = before154Of(current);
    const { spreadAmounts, ...shorter } = rule.parameters.shorterUsefulLife;
    void spreadAmounts;
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        shorterUsefulLife: {
          ...shorter,
          source:
            'Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidungen des Projektinhabers vom 2026-11-02 (api-design §59G Teil 1 und Teil 2: Fragen 2, 3, 4, 5, 8, 11); Entscheidung des Projektinhabers vom 2026-12-15 (api-design §59I: Umstellung zum Stichtag, frühestens im ersten offenen Jahr); Entscheidung des Projektinhabers vom 2026-12-20 (api-design §59I Nachtrag: die Freigabe bestätigt Umstellungsmonat, Restwert je Eigentümer und letzten Monat; Steuerrecherche 2026-12-18, S-A1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18)',
        },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-150 (§59I amendment of 2026-12-28): the building rules without spreadAmounts had the former pinned hashes, and changing the value moves the hash', () => {
    expect(ruleVersionHash(before150Of(V1_BEFORE_151), sha256Fingerprinter)).toBe('b2bdf3322740edcdfa1357e2e9e3ab4b7382cf37dd1541098deec1f0beb22da9');
    expect(ruleVersionHash(before150Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      '50f1f84859da77fa792ffa13df78296840329d4fc27eb699881904caf9cbaa5b',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const shorter = v.parameters.shorterUsefulLife;
    // The type carries only the decided value (#683 question 4), so the counter-check needs a cast for any other.
    const other = { ...shorter, spreadAmounts: 'CUMULATIVE_HALF_UP' } as unknown as typeof shorter;
    expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: other } })).not.toBe(hash(v));
    const { spreadAmounts, ...without } = shorter;
    void spreadAmounts;
    expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: without as typeof shorter } })).not.toBe(hash(v));
    // Both versions carry the same spread; only the bands and `verified` differ (§59A).
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.shorterUsefulLife).toEqual(shorter);
  });

  /** §59I's amendment (VC-X-111): the building rule as VC-X-110 left it: no `confirmedValues`, the source before. */
  const before111Of = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    const rule = before150Of(current);
    const { confirmedValues, ...release } = rule.parameters.shorterUsefulLife.lateEvidenceRelease;
    void confirmedValues;
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        shorterUsefulLife: {
          ...rule.parameters.shorterUsefulLife,
          lateEvidenceRelease: release,
          source:
            'Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidungen des Projektinhabers vom 2026-11-02 (api-design §59G Teil 1 und Teil 2: Fragen 2, 3, 4, 5, 8, 11); Entscheidung des Projektinhabers vom 2026-12-15 (api-design §59I: Umstellung zum Stichtag, frühestens im ersten offenen Jahr)',
        },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-111 (§59I amendment): the building rules without confirmedValues had the former pinned hashes, and the new value moves the hash', () => {
    expect(ruleVersionHash(before111Of(V1_BEFORE_151), sha256Fingerprinter)).toBe('8415e76c6a113883afa4a545020991744e569e2c1a74405543a09a8f55ae3514');
    expect(ruleVersionHash(before111Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      '982fab02c48b21120a672ba16ab3beb19dd4886b23adbdc5bbda44852b956728',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const shorter = v.parameters.shorterUsefulLife;
    const release = { ...shorter.lateEvidenceRelease, confirmedValues: 'NOT_REQUIRED' as const };
    expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: { ...shorter, lateEvidenceRelease: release } } })).not.toBe(hash(v));
    // Both versions carry the same release conditions; only the bands and `verified` differ (§59A).
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.shorterUsefulLife).toEqual(shorter);
  });

  /** §59F's amendment (VC-X-110): the building rule as §59I left it: the year end not computable, the reading unconfirmed. */
  const before110Of = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    const rule = before111Of(current);
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        subsequentCostStart: {
          ...rule.parameters.subsequentCostStart,
          spansYearEnd: 'NOT_COMPUTABLE',
          notBeforeOwnerStart: { value: true, verified: false, source: 'api-design §59F (reading of this spec, not confirmed)' },
        },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-110 (§59F amendment): the building rules with §59I’s values had the former pinned hashes, and each new value moves the hash', () => {
    expect(ruleVersionHash(before110Of(V1_BEFORE_151), sha256Fingerprinter)).toBe('291529458ebb2875aab8de2ae90e496bf56ef9dbfb27d1cfd3848abba48e9ceb');
    expect(ruleVersionHash(before110Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      '1e2d671ef5ef335766ad000eefa85456c40c4e9382f99dff21c69a1b14d719e1',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const start = v.parameters.subsequentCostStart;
    const spans = start.spansYearEnd;
    const changed: unknown[] = [
      { ...start, spansYearEnd: 'NOT_COMPUTABLE' },
      { ...start, spansYearEnd: { ...spans, method: 'OTHER' } },
      { ...start, spansYearEnd: { ...spans, pointDay: '12-30' } },
      { ...start, spansYearEnd: { ...spans, estimatedPoints: 'EVIDENCED' } },
      { ...start, spansYearEnd: { ...spans, rounding: 'PER_YEAR' } },
      { ...start, spansYearEnd: { ...spans, missing: 'COMPLETION_YEAR' } },
      { ...start, spansYearEnd: { ...spans, legalBasis: `${spans.legalBasis} ` } },
      { ...start, spansYearEnd: { ...spans, source: `${spans.source} ` } },
      { ...start, notBeforeOwnerStart: { ...start.notBeforeOwnerStart, verified: false } },
      { ...start, notBeforeOwnerStart: { ...start.notBeforeOwnerStart, source: `${start.notBeforeOwnerStart.source} ` } },
      { ...start, notBeforeOwnerStart: { ...start.notBeforeOwnerStart, legalBasis: `${start.notBeforeOwnerStart.legalBasis} ` } },
    ];
    for (const subsequentCostStart of changed) {
      expect(hash({ ...v, parameters: { ...v.parameters, subsequentCostStart } } as unknown as typeof v)).not.toBe(hash(v));
    }
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
    // E1 and E2 in both versions alike (the registry test asserts the whole parameters).
    expect(DE_AFA_BUILDING_LINEAR_V1.parameters.subsequentCostStart).toEqual(start);
  });

  /** §59I: the building rule as §59G Part 2 left it: §59I's parameters taken out, the January rule and the source back. */
  const before59IOf = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    const rule = before110Of(current);
    const { switchNotBefore, lastMonthFrom, lateDocument, ...shorter } = rule.parameters.shorterUsefulLife;
    void [switchNotBefore, lastMonthFrom, lateDocument];
    const { firstOpenYear, ...release } = shorter.lateEvidenceRelease;
    void firstOpenYear;
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        shorterUsefulLife: {
          ...shorter,
          evidenceYearCounts: 'FROM_JANUARY',
          lateEvidenceRelease: release,
          source:
            'Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidungen des Projektinhabers vom 2026-11-02 (api-design §59G Teil 1 und Teil 2: Fragen 2, 3, 4, 5, 8, 11)',
        },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-102 (§59I): the building rules with §59G Part 2’s values had the former pinned hashes, and each §59I value moves the hash', () => {
    expect(ruleVersionHash(before59IOf(V1_BEFORE_151), sha256Fingerprinter)).toBe('faf89a3f6c7f887429c55513b15c0e63424d006d75d767267d69328bcc7f5d87');
    expect(ruleVersionHash(before59IOf(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe(
      'cae4d35f4c1927c41ade1b9019f5cf90cd153a98dd1978fcd54e3166a57736f8',
    );
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const shorter = v.parameters.shorterUsefulLife;
    for (const changed of [
      { ...shorter, evidenceYearCounts: 'FROM_JANUARY' as const },
      { ...shorter, switchNotBefore: 'NONE' as const },
      { ...shorter, lateDocument: 'NONE' as const },
      { ...shorter, lateEvidenceRelease: { ...shorter.lateEvidenceRelease, firstOpenYear: false } },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: changed } })).not.toBe(hash(v));
    }
  });

  /** §59G: the building rule as Part 1 (#238, #244) left it: Part 2's parameters taken out, the values and source back. */
  const part1Of = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
    const rule = before59IOf(current);
    const { residualValue, evidenceYearCounts, thresholdYears, declaredAfaDiffers, ...shorter } = rule.parameters.shorterUsefulLife;
    void [residualValue, evidenceYearCounts, thresholdYears, declaredAfaDiffers];
    const { declaredAfa, ...release } = shorter.lateEvidenceRelease;
    void declaredAfa;
    const { partsBeforeSwitch, ...costRate } = rule.parameters.subsequentCostRate;
    void partsBeforeSwitch;
    return {
      ...rule,
      parameters: {
        ...rule.parameters,
        shorterUsefulLife: {
          ...shorter,
          fromEvidenceYear: 'NOT_COMPUTABLE',
          lateEvidenceRelease: release,
          source:
            'Prüfbericht 2026-11-01, Frage 8 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); Entscheidungen des Projektinhabers vom 2026-11-02 (api-design §59G Teil 1)',
        },
        subsequentCostRate: { ...costRate, shorterLife: 'NOT_COMPUTABLE' },
      },
    } as unknown as typeof rule;
  };

  it('counter-check of VC-X-41 Part 2 (§59G): the building rules with Part 1’s values had the former pinned hashes, and each Part 2 value moves the hash', () => {
    expect(ruleVersionHash(part1Of(V1_BEFORE_151), sha256Fingerprinter)).toBe('e7cc8abb4b2fdcf033f050137e6c2647ddf15786ec2c5d6ad854b61867875fce');
    expect(ruleVersionHash(part1Of(DE_AFA_BUILDING_LINEAR_V2), sha256Fingerprinter)).toBe('b7cd96ab674b84f672887fcff7dc8db1be2ceebacfdbe4a8c830c75ce07f33d8');
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const shorter = v.parameters.shorterUsefulLife;
    for (const changed of [
      { ...shorter, fromEvidenceYear: 'NOT_COMPUTABLE' as const },
      { ...shorter, evidenceYearCounts: 'FROM_JANUARY' as const },
      { ...shorter, lateEvidenceRelease: { ...shorter.lateEvidenceRelease, declaredAfa: 'NOT_REQUIRED' as const } },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: changed } })).not.toBe(hash(v));
    }
    const costRate = { ...v.parameters.subsequentCostRate, shorterLife: 'NOT_COMPUTABLE' as const };
    expect(hash({ ...v, parameters: { ...v.parameters, subsequentCostRate: costRate } })).not.toBe(hash(v));
  });

  it('counter-check of 238-3 (§59G): the building rules with the late release as before (evidence true) had the former pinned hashes', () => {
    const before = (current: typeof DE_AFA_BUILDING_LINEAR_V2) => {
      const rule = part1Of(current);
      const shorterUsefulLife = rule.parameters.shorterUsefulLife;
      const lateEvidenceRelease = { ...shorterUsefulLife.lateEvidenceRelease, evidence: true };
      return ruleVersionHash(
        { ...rule, parameters: { ...rule.parameters, shorterUsefulLife: { ...shorterUsefulLife, lateEvidenceRelease } } },
        sha256Fingerprinter,
      );
    };
    expect(before(V1_BEFORE_151)).toBe('4e3c7f46f55783d5846f66fcb37096d91416d6da5362d28734d4166c3488678c');
    expect(before(DE_AFA_BUILDING_LINEAR_V2)).toBe('bbe0feccf97fdbf76c0125cc33cb0c371202c9f2f5f2f27d5d11bb8033942d84');
    const v = DE_AFA_BUILDING_LINEAR_V2;
    const notRequired = {
      ...v.parameters.shorterUsefulLife,
      lateEvidenceRelease: { ...v.parameters.shorterUsefulLife.lateEvidenceRelease, evidence: 'NOT_REQUIRED' as const },
    };
    expect(ruleVersionHash({ ...v, parameters: { ...v.parameters, shorterUsefulLife: notRequired } }, sha256Fingerprinter)).not.toBe(
      ruleVersionHash(v, sha256Fingerprinter),
    );
  });

  it('counter-checks on a copy of the cash rule (§58F): recordedSources with PERIOD_START changes the hash; effectiveTo does not', () => {
    const v = DE_CASH_TIMING_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const dueDate = { ...v.parameters.dueDate, recordedSources: [...v.parameters.dueDate.recordedSources, 'PERIOD_START'] };
    expect(hash({ ...v, parameters: { ...v.parameters, dueDate } })).not.toBe(hash(v));
    // The rule as it was before VC-X-39 (no dueDate, the source without the change note): the hash never pinned.
    const before = {
      ...v,
      parameters: { windowDays: v.parameters.windowDays, recurringCategories: v.parameters.recurringCategories } as typeof v.parameters,
      source: 'docs/germany/taxation.md §3 (v0.2); phase-7-plan P7-D3 (review on #156); api-design §58A (review on #159); verification-checklist A4',
    };
    expect(hash(before)).toBe('b7fa5cf1648fb12179487933fd305f895983853021362877ff6c4c38a74487f8');
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the § 82b rule (VC-X-157): shareReduction moves the hash; without it and its note the hash before (never pinned); effectiveTo does not', () => {
    const v = DE_82B_DISTRIBUTION_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const { shareReduction: _added, ...parameters } = v.parameters;
    const before = { ...v, parameters: parameters as typeof v.parameters, source: v.source.replace(SHARE_REDUCTION_NOTE, '') };
    expect(before.source).toBe('docs/germany/taxation.md §6; phase-7-plan P7-D6; api-design §58B (review on #167); verification-checklist A5');
    expect(hash(before)).toBe('ba62639e438121e320a2154350c0f507b5f963da9258ea90614070b20c0b7af0');
    expect(hash({ ...v, parameters: parameters as typeof v.parameters })).not.toBe(hash(v));
    expect(hash({ ...v, parameters: { ...v.parameters, shareReduction: 'X' as typeof v.parameters.shareReduction } })).not.toBe(hash(v));
    expect(hash({ ...v, source: v.source.replace(SHARE_REDUCTION_NOTE, '') })).not.toBe(hash(v));
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the check rule (§59F): the search range days and the outer bound change the hash; the version before VC-X-38 had the pinned e8e55a58…c3ff', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    for (const performance of [
      { ...v.parameters.performance, undatedReadAfterWindowDays: 366 },
      { ...v.parameters.performance, plausibleYearsFromSourceDate: 4 },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, performance } })).not.toBe(hash(v));
    }
    const { performance: _withdrawn, ...withoutPerformance } = v.parameters;
    const before = {
      ...v,
      parameters: withoutPerformance as typeof v.parameters,
      source: v.source.replace(
        '; VC-X-38 in place: Prüfbericht 2026-11-01, Fragen 14, 16 (mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-11-01); owner decision 2026-11-01, api-design §59F' +
          PART_2_NOTE,
        '',
      ),
    };
    expect(hash(before)).toBe('e8e55a5894d1eed98cd53e772c539d06a4c7ca1e7ca1c93200e2dd81fdc7c3ff');
  });

  it('counter-checks on a copy of the check rule (VC-X-38 Part 2): the partial treatment changes the hash; the version before it had the pinned 6f14e4ac…1c57', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial).toBeDefined();
    const withPartial = (p: object | undefined) => ({
      ...v,
      parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } },
    });
    expect(hash(withPartial({ ...partial, grossWindowPart: 'PRO_RATA_HALF_EVEN' }) as typeof v)).not.toBe(hash(v));
    const { partialTreatment: _withdrawn, ...performanceBefore } = v.parameters.performance;
    const before = { ...v, parameters: { ...v.parameters, performance: performanceBefore }, source: v.source.replace(PART_2_NOTE, '') };
    expect(before.source).not.toBe(v.source);
    expect(hash(before)).toBe('6f14e4ac6a9639f1cabb134036519af8f64bbd73ae430c0b1e7f44cfc5111c57');
  });

  it('counter-checks on a copy of the check rule (review of #252): the straddled edge changes the hash; without it the pinned dadb1895…6587', () => {
    const v = beforeHausgeld(DE_ANSCHAFFUNGSNAHE_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial?.straddledEdge).toBe('END');
    const withPartial = (p: object) =>
      ({ ...v, parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } } }) as typeof v;
    expect(hash(withPartial({ ...partial, straddledEdge: 'BOTH' }))).not.toBe(hash(v));
    const { straddledEdge: _withdrawn, ...partialBefore } = partial ?? {};
    expect(hash(withPartial(partialBefore))).toBe('dadb1895baf30b42ea3dd5029e04a1888fc7dc96c1d7cab155efc397d7ad6587');
  });

  it('counter-checks on a copy of the check rule (VC-X-27, §58M): each Hausgeld parameter changes the hash; without it the former pinned d4e797c4…9f45', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const q = v.parameters.hausgeldMaintenance;
    expect(q?.statementsUntil).toBe('SEARCH_RANGE_END');
    expect(v.source).toContain(HAUSGELD_NOTE);
    for (const changed of [
      { ...q, statementsUntil: 'OUTER_BOUND_END' },
      { ...q, statementsFrom: 'SEARCH_RANGE_START' },
      { ...q, judgedLines: ['RECOVERABLE', 'NON_RECOVERABLE'] },
      { ...q, lines: [{ taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE' }] },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance: changed } } as typeof v)).not.toBe(hash(v));
    }
    expect(hash(beforeHausgeld(v))).toBe('d4e797c45dc1c24b7c2d389bdfaccd9a73756ec7e0b65c7413639fba712a9f45');
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the check rule (2026-12-18): the Fundstelle in performance.legalBasis changes the hash; with the old one the former pinned 7cbb166d…5eae', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.parameters.performance.legalBasis).toBe(
      '§ 6 Abs. 1 Nr. 1a EStG (Durchführung der Maßnahme); BMF 26.01.2026, BStBl I S. 272, Rn. 54–68 (ersetzt BMF 20.10.2017)',
    );
    expect(hash(beforeFundstelle(v))).not.toBe(hash(v));
    expect(hash(beforeFundstelle(v))).toBe('7cbb166d2593d3af818f039a68048bba8948cf672fd8b01bfa61dee8e78c5eae');
  });

  it('counter-checks on a copy of the check rule (VC-X-56, §58M Amendment): each aboveThreshold value and the new line change the hash; without them the former pinned cc6c1494…f2c2', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const q = v.parameters.hausgeldMaintenance;
    const above = q?.aboveThreshold;
    expect(typeof above).toBe('object');
    expect(q?.lines).toContainEqual({ taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED' });
    expect(v.source).toContain(VC_X_56_NOTE);
    for (const changed of [
      { suggestion: 'CAPITALIZED_ALL' },
      { notItemized: 'FINAL' },
      { reversal: 'STATEMENT_PERIOD_UNTIL_YEAR' },
      { basis: 'UNIT_SHARE_NET' },
      { legalBasis: '§ 6 Abs. 1 Nr. 1a EStG' },
      { source: 'Recherche' },
    ]) {
      const hausgeldMaintenance = { ...q, aboveThreshold: { ...(above as object), ...changed } };
      expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance } } as typeof v)).not.toBe(hash(v));
    }
    const oneLess = { ...q, lines: q?.lines.slice(0, 2) };
    expect(hash({ ...v, parameters: { ...v.parameters, hausgeldMaintenance: oneLess } } as typeof v)).not.toBe(hash(v));
    expect(hash(beforeVcx56(v))).toBe('cc6c149486bfe810ab8a4b65ccb489ee542f6c67356acf2643198a6f7df2fec2');
    expect(hash({ ...v, effectiveTo: '2040-01-01' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the check rule (VC-X-138, §58B Amendment of 2026-12-26): another unlinkedCapitalized value, or none, changes the hash; without it and its note the former pinned 0152f9a9…5c47', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.parameters.unlinkedCapitalized).toBe('LISTED_UPPER_BOUND_NOT_FINAL');
    expect(v.source).toContain(VC_X_138_NOTE);
    const other = { ...v, parameters: { ...v.parameters, unlinkedCapitalized: 'LISTED_ONLY' } } as unknown as typeof v;
    expect(hash(other)).not.toBe(hash(v));
    const { unlinkedCapitalized: _withdrawn, ...without } = v.parameters;
    expect(hash({ ...v, parameters: without })).not.toBe(hash(v));
    expect(hash(beforeVcx138(v))).toBe('0152f9a90222a3d2eede5c5b7e733707360f1c60b73b0d85d6dc9462531a5c47');
  });

  it('counter-checks on a copy of the check rule (VC-X-138 Part 2, §58B Amendment of 2026-12-27): another value or reason, or no parameter, changes the hash; without it and its note the former pinned b59b3661…12c3', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const t = v.parameters.treatment;
    expect(t).toEqual({ values: ['COUNTS', 'EXCLUDED', 'OPEN'], exclusionReasons: ['EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'] });
    expect(v.source).toContain(VC_X_138_P2_NOTE);
    for (const changed of [
      { ...t, values: ['COUNTS', 'EXCLUDED'] },
      { ...t, exclusionReasons: ['EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE'] },
    ]) {
      expect(hash({ ...v, parameters: { ...v.parameters, treatment: changed } } as typeof v)).not.toBe(hash(v));
    }
    const { treatment: _withdrawn, ...without } = v.parameters;
    expect(hash({ ...v, parameters: without })).not.toBe(hash(v));
    expect(hash(beforeVcx138p2(v))).toBe('b59b3661aed4c7baa2a5fddfc3cb9508e71a5b387cadc6138e31ed09cda612c3');
  });

  it('counter-checks on a copy of the check rule (VC-X-156, §59F Amendment): the straddled edge, the part before the transfer and each category change the hash; without them and the note the former pinned 9f916261…6ad0', () => {
    const v = DE_ANSCHAFFUNGSNAHE_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const partial = v.parameters.performance.partialTreatment;
    expect(partial?.straddledEdge).toBe('START_AND_END');
    expect(partial?.beforeTransferPart).toBe('OPEN_UNTIL_CLASSIFIED');
    expect(partial?.beforeTransferCategories).toEqual(['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST', 'ADVANCE_WERBUNGSKOSTEN']);
    expect(v.source).toContain(VC_X_156_NOTE);
    const withPartial = (p: object) =>
      ({ ...v, parameters: { ...v.parameters, performance: { ...v.parameters.performance, partialTreatment: p } } }) as typeof v;
    const { beforeTransferPart: _part, beforeTransferCategories: _categories, ...rest } = partial ?? {};
    for (const changed of [
      { ...partial, straddledEdge: 'END' },
      { ...partial, beforeTransferPart: 'DEDUCTIBLE' },
      { ...rest, beforeTransferCategories: partial?.beforeTransferCategories },
      { ...partial, beforeTransferCategories: ['BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST'] },
      { ...rest, beforeTransferPart: partial?.beforeTransferPart },
    ]) {
      expect(hash(withPartial(changed))).not.toBe(hash(v));
    }
    expect(hash({ ...v, source: v.source.replace(VC_X_156_NOTE, '') })).not.toBe(hash(v));
    expect(hash(beforeVcx156(v))).toBe('9f916261eb1941d904548f49de65251389cc09cc5e256961d903f2d09d6e6ad0');
  });

  it('counter-checks on a copy of the plausibility rule (2026-12-18): with verified false and without the change note the former pinned 7d8049fd…cef5', () => {
    const v = DE_LAND_BUILDING_PLAUSIBILITY_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.parameters.landShareDeviationVerified).toBe(true);
    expect(v.parameters.landShareDeviation).toBe('0.10');
    expect(v.source).toContain(VERIFIED_NOTE);
    const before = { ...v, parameters: { ...v.parameters, landShareDeviationVerified: false }, source: v.source.replace(VERIFIED_NOTE, '') };
    expect(hash(before)).toBe('7d8049fd4c45562bf0f1d1919094f5733ee6a03417c3adab32aa247764b6cef5');
  });

  it('counter-checks on a copy of the movable rule (§59H): without the addition and its change note the former pinned 85d92963…f06a; each addition value moves the hash', () => {
    const v = beforePurchasePart(DE_AFA_MOVABLE_LINEAR_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const addition = v.parameters.basis.laterItems.addition;
    // Mutation 11 of §59H: the legalBasis of LATER_ADDITION_RESIDUAL_METHOD is the rule's, pinned here.
    expect(addition).toEqual({
      method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE',
      from: 'START_OF_ADDITION_YEAR',
      legalBasis: 'R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026',
    });
    expect(v.parameters.basis.laterItems.verified).toBe(false);
    expect(v.source).toContain(ADDITION_NOTE);
    const { addition: _added, ...laterItems } = v.parameters.basis.laterItems;
    const before = { ...v, parameters: { ...v.parameters, basis: { ...v.parameters.basis, laterItems } }, source: v.source.replace(ADDITION_NOTE, '') };
    expect(hash(before as unknown as typeof v)).toBe('85d929633060b63636187e42a65e5856bdc58c65f86bd1ae22284a8278b1f06a');
    const changed = (a: Partial<typeof addition>) => ({
      ...v,
      parameters: { ...v.parameters, basis: { ...v.parameters.basis, laterItems: { ...v.parameters.basis.laterItems, addition: { ...addition, ...a } } } },
    });
    for (const a of [{ from: 'START_OF_ADDITION_MONTH' }, { legalBasis: 'R 7.4 Abs. 9 EStR' }, { method: 'OWN_SERIES' }]) {
      expect(hash(changed(a as Partial<typeof addition>))).not.toBe(hash(v));
    }
    expect(hash({ ...v, effectiveTo: '2099-12-31' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the movable rule (§59J): without purchasePart and its change note the former pinned c7f30cb8…1cc; each value moves the hash', () => {
    const v = DE_AFA_MOVABLE_LINEAR_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    // Decided questions 2 and 7: the statement in months, from the buyer's month of economic transfer.
    expect(v.parameters.purchasePart).toEqual({
      usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' },
      start: 'BUYER_ECONOMIC_TRANSFER_MONTH',
      costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED',
      toVerify: 'CONFIRMED_PER_ACQUISITION',
    });
    expect(v.source).toContain(PURCHASE_PART_NOTE);
    expect(hash(beforePurchasePart(v))).toBe('c7f30cb8463559389339891ef678c28a534803160a00d0e4c00b86b0ff43b1cc');
    const changed = (purchasePart: unknown) => ({ ...v, parameters: { ...v.parameters, purchasePart } }) as unknown as typeof v;
    const g4 = { costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED', toVerify: 'CONFIRMED_PER_ACQUISITION' };
    for (const p of [
      { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'YEARS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH', ...g4 },
      { usefulLife: { from: 'ASSET', unit: 'MONTHS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH', ...g4 },
      { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' }, start: 'ACQUIRED_ON', ...g4 },
    ]) {
      expect(hash(changed(p))).not.toBe(hash(v));
    }
  });

  it('counter-checks on a copy of the movable rule (§59J amendment, VC-X-147): without costs, toVerify and their change note the former pinned 147f9dc5…2e7a; each value moves the hash', () => {
    const v = DE_AFA_MOVABLE_LINEAR_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.source).toContain(G4_NOTE);
    expect(hash(beforeG4(v))).toBe('147f9dc5e35ede88bda82fdd61de3b602ad0c063402ae87bc85d290fb77b2e7a');
    const changed = (patch: Record<string, string>) =>
      ({ ...v, parameters: { ...v.parameters, purchasePart: { ...v.parameters.purchasePart, ...patch } } }) as unknown as typeof v;
    for (const p of [{ costs: 'ALL_BY_QUOTA' }, { toVerify: 'ADVISOR_ANSWER' }]) {
      expect(hash(changed(p))).not.toBe(hash(v));
    }
  });
});
