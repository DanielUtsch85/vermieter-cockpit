import type { BusinessDate } from '../../shared/index.js';
import { isConfirmed, type ShorterUsefulLife } from './asset.js';
import { monthLabel, monthOf, yearOfDate } from './exact.js';
import type { ShorterUsefulLifeParameters } from './rules/de-afa-building-linear.js';
import type { Flag } from './schedule-model.js';

/**
 * From when a confirmed shorter useful life applies (api-design.md §59G, VC-X-41; Prüfbericht 2026-11-01, Frage 8; the
 * owner's decisions of 2026-11-02). Judged per purchase component on the entry's **valuation date** (Bewertungsstichtag),
 * never on the document's date:
 *
 * - no valuation date (an entry from before migration 0056): not computed in any year (`USEFUL_LIFE_VALUATION_DATE_MISSING`);
 * - its year before the contract year: not the buyer's remaining life (`USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE`; open
 *   question 5, Entscheidung des Projektinhabers, 2026-11-02: stays not computable);
 * - its year not after the component's first year: `1/n` from the start (`FROM_START`), the figures of before VC-X-41;
 * - its year after the first year (`FROM_EVIDENCE_YEAR`): the band's rate before the switch month `S` and, when shorter,
 *   the carried-forward residual value spread from `S` through the last month `L` (Part 2, `residual-value.ts`); with
 *   the rule's `fromEvidenceYear: NOT_COMPUTABLE` (Part 1's guard) not computed from its year.
 *
 * Shorter, for a late evidence (open question 4, Entscheidung des Projektinhabers, 2026-11-02): the useful life from the
 * component's first year, `(YE − Y1) + n`, below the band's `shorterThanYears` of the version selected for `YE`
 * (§ 7 Abs. 4 S. 2 EStG compares the building's actual useful life, which for a buyer runs from the purchase).
 *
 * An entry not confirmed, or a component without a start, is not judged here (`USEFUL_LIFE_NOT_CONFIRMED` and
 * `TRANSFER_DATE_MISSING` stop it already).
 */

export const SHORTER_LIFE_BLOCKING_REASONS = ['USEFUL_LIFE_VALUATION_DATE_MISSING', 'USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE'] as const;
export const isShorterLifeBlockingReason = (code: string) => (SHORTER_LIFE_BLOCKING_REASONS as readonly string[]).includes(code);

export type ShorterLifeCase =
  | { readonly kind: 'NOT_JUDGED' }
  | { readonly kind: 'BLOCKED'; readonly reason: Flag }
  | { readonly kind: 'FROM_START'; readonly entry: ShorterUsefulLife; readonly firstYear: number }
  | {
      readonly kind: 'FROM_EVIDENCE_YEAR';
      readonly entry: ShorterUsefulLife;
      readonly firstYear: number;
      readonly fromYear: number;
      /** The switch month `S = max(B, January of O)` (§59I rule 3); with `FIRST_OPEN_YEAR` missing, `B` (a late Stichtag) or `F`. */
      readonly switchMonth: number;
      /** The last month `L = B + 12·n − 1` (§59I rule 4), never moved by a held-back switch. */
      readonly lastMonth: number;
      /** §59I: the years from `B`'s year through `O − 1` when the switch is held back to the first open year, else `null`. */
      readonly closedYears: { readonly from: number; readonly to: number; readonly firstOpenYear: number } | null;
      /** §59I edge case 5: the remaining life ended before the first open year (`S > L`). */
      readonly endedBeforeOpenYear: boolean;
      /**
       * §59K (VC-X-160): an entry from the start (Stichtag and document in or before the first year) held back to its
       * first open year `O > Y1`, or still without one: the closed years run at `1/n` from `F` (or, per owner, at the band
       * if the declared AfA matches that series), and the declared AfA is compared with both series.
       */
      readonly fromStart: boolean;
      readonly shorter: boolean;
      readonly shorterThanYears: number | null;
      /** `(YE − Y1) + n`: the useful life from the component's first year, judged against `shorterThanYears`. */
      readonly yearsFromFirstYear: number;
      /** What the release lacks on the entry itself (`lateEvidenceRelease`, without the per-owner `DECLARED_AFA`); `[]` when released. */
      readonly releaseMissing: readonly string[];
      /** Part 2 (`RESIDUAL_OVER_REMAINING_LIFE`) or Part 1's guard (`NOT_COMPUTABLE`). */
      readonly fromEvidenceYear: ShorterUsefulLifeParameters['fromEvidenceYear'];
    };

/**
 * What the release of a late evidence lacks on the entry for the rule's `lateEvidenceRelease`, in this order; `[]` when
 * released. The evidence is the entry's own `evidence.documentReference` alone (`ENTRY_DOCUMENT_REFERENCE`): the asset's
 * `sourceReferences` name no dated evidence and do not count (§59G; Entscheidung des Projektinhabers, 2026-11-02, 238-3).
 * The declared AfA is per owner (`declaredAfaMissing`), so it follows these.
 */
export function releaseMissing(entry: ShorterUsefulLife, release: ShorterUsefulLifeParameters['lateEvidenceRelease']): string[] {
  const missing: string[] = [];
  if (entry.reviewState !== release.reviewState) missing.push(release.reviewState);
  if (release.evidence === 'ENTRY_DOCUMENT_REFERENCE' && entry.evidence.documentReference === null) missing.push('EVIDENCE');
  if (release.releaseNote && entry.releaseNote === null) missing.push('RELEASE_NOTE');
  return missing;
}

/**
 * §59I (VC-X-102; Entscheidung des Projektinhabers, 2026-12-15): where a confirmed entry switches, from the component's
 * first month `F`, the Stichtag, the document's date and the first open year `O`. Shared by the schedule and by
 * `computeSchedule(storedInputs)`, so both derive the same `S` and `L`.
 *
 * - the base month `B`: `F` for a Stichtag in or before the first year (the cases' borders by the Stichtag's year), else
 *   the Stichtag's month (`FROM_VALUATION_MONTH`; `FROM_JANUARY`, kept for a test registry, January of `YE`);
 * - the first open year is needed for a late Stichtag, under `lateDocument` for a document dated after the first year,
 *   and under `fromStartClosedYears` (§59K, VC-X-160) for an entry from the start: with `O ≤ Y1` it stays `FROM_START`;
 * - `S = max(B, January of O)` (`switchNotBefore: FIRST_OPEN_YEAR`), else `B`; `L = B + 12·n − 1`;
 * - `FROM_START` exactly when `S = F` and nothing is missing.
 */
export function switchPlanOf(c: {
  readonly firstMonth: number;
  readonly valuationDate: BusinessDate;
  readonly evidenceDate: BusinessDate;
  readonly firstOpenYear: number | null;
  readonly usefulLifeYears: number;
  readonly parameters: Pick<
    ShorterUsefulLifeParameters,
    'evidenceYearCounts' | 'switchNotBefore' | 'lateDocument' | 'lateEvidenceRelease' | 'fromStartClosedYears'
  >;
}):
  | { readonly kind: 'FROM_START' }
  | {
      readonly kind: 'SWITCH';
      readonly baseMonth: number;
      readonly switchMonth: number;
      readonly lastMonth: number;
      readonly firstOpenYearMissing: boolean;
      readonly closedYears: { readonly from: number; readonly to: number; readonly firstOpenYear: number } | null;
      /** §59K: an entry from the start that switches (its first open year after the first year, or still missing). */
      readonly fromStart: boolean;
    } {
  const { parameters: p, firstMonth } = c;
  const firstYear = Math.floor(firstMonth / 12);
  const evidenceYear = yearOfDate(c.valuationDate);
  const late = evidenceYear > firstYear;
  const base = !late ? firstMonth : p.evidenceYearCounts === 'FROM_VALUATION_MONTH' ? monthOf(c.valuationDate) : evidenceYear * 12;
  const lateDocument = p.lateDocument === 'FIRST_YEAR_BY_DOCUMENT_DATE' && yearOfDate(c.evidenceDate) > firstYear;
  // §59K rule 1 (VC-X-160): an entry from the start needs the first open year as a late evidence does.
  const fromStart = !late && !lateDocument && p.fromStartClosedYears === 'LATE_EVIDENCE_RELEASE';
  const needsOpenYear = p.switchNotBefore === 'FIRST_OPEN_YEAR' && (late || lateDocument || fromStart);
  const open = needsOpenYear ? c.firstOpenYear : null;
  const firstOpenYearMissing = needsOpenYear && open === null && p.lateEvidenceRelease.firstOpenYear;
  const switchMonth = open === null ? base : Math.max(base, open * 12);
  if (switchMonth === firstMonth && !firstOpenYearMissing) return { kind: 'FROM_START' };
  const closedYears = open !== null && open * 12 > base ? { from: Math.floor(base / 12), to: open - 1, firstOpenYear: open } : null;
  return {
    kind: 'SWITCH',
    baseMonth: base,
    switchMonth,
    lastMonth: base + 12 * c.usefulLifeYears - 1,
    firstOpenYearMissing,
    closedYears,
    fromStart: needsOpenYear && fromStart,
  };
}

/**
 * §59G Part 2 (Entscheidung des Projektinhabers, 2026-11-02, open question 11): an owner's declared AfA through `YE − 1`,
 * or `undefined` when none is recorded for the owner. One declared through another year is counted as none (#250's
 * reading): it does not state the AfA behind the residual value at the switch.
 */
export const declaredAfaOf = (entry: ShorterUsefulLife, partyId: string, fromYear: number) =>
  entry.declaredAfa.find((r) => r.partyId === partyId && r.throughYear === fromYear - 1);

export function shorterLifeCaseOf(c: {
  readonly entry: ShorterUsefulLife | undefined;
  readonly contractDate: BusinessDate;
  /** The component's first month `F`; `null` without a start. */
  readonly firstMonth: number | null;
  /** Of the version of the component's first year, else the latest; `undefined` without any version. */
  readonly parameters: ShorterUsefulLifeParameters | undefined;
  /** The band's `shorterThanYears` in the version selected for `year`; `null` when it cannot be read. */
  readonly thresholdOf: (year: number) => number | null;
}): ShorterLifeCase {
  const { entry, parameters } = c;
  if (entry === undefined || !isConfirmed(entry.reviewState) || parameters === undefined) return { kind: 'NOT_JUDGED' };
  const valuationDate = entry.evidence.valuationDate;
  const evidenceDate = entry.evidence.date;
  if (valuationDate === null) {
    return { kind: 'BLOCKED', reason: { code: 'USEFUL_LIFE_VALUATION_DATE_MISSING', details: { acquisitionId: entry.acquisitionId, evidenceDate } } };
  }
  const evidenceYear = yearOfDate(valuationDate);
  if (evidenceYear < yearOfDate(c.contractDate)) {
    return {
      kind: 'BLOCKED',
      reason: {
        code: 'USEFUL_LIFE_EVIDENCE_BEFORE_PURCHASE',
        details: { acquisitionId: entry.acquisitionId, evidenceDate, valuationDate, contractDate: c.contractDate },
      },
    };
  }
  if (c.firstMonth === null) return { kind: 'NOT_JUDGED' };
  const firstYear = Math.floor(c.firstMonth / 12);
  const n = entry.usefulLifeYears;
  const plan = switchPlanOf({ firstMonth: c.firstMonth, valuationDate, evidenceDate, firstOpenYear: entry.firstOpenYear, usefulLifeYears: n, parameters });
  if (plan.kind === 'FROM_START') return { kind: 'FROM_START', entry, firstYear };
  // Open question 4: the useful life from the first year (`thresholdYears: FROM_FIRST_YEAR`), never `n` alone; a late
  // document with an early Stichtag is judged as from the start (`max(YE, Y1)`).
  const judgedYear = Math.max(evidenceYear, firstYear);
  const shorterThanYears = c.thresholdOf(judgedYear);
  const yearsFromFirstYear = judgedYear - firstYear + n;
  const missing = releaseMissing(entry, parameters.lateEvidenceRelease);
  return {
    kind: 'FROM_EVIDENCE_YEAR',
    entry,
    firstYear,
    fromYear: Math.floor(plan.switchMonth / 12),
    switchMonth: plan.switchMonth,
    lastMonth: plan.lastMonth,
    closedYears: plan.closedYears,
    endedBeforeOpenYear: plan.switchMonth > plan.lastMonth,
    fromStart: plan.fromStart,
    // A threshold that cannot be read is never taken as "not shorter": the years from the evidence stay not computed.
    shorter: shorterThanYears === null || yearsFromFirstYear < shorterThanYears,
    shorterThanYears,
    yearsFromFirstYear,
    // §59I rule 2: the first open year after the release note, before the per-owner `DECLARED_AFA`.
    // §59I amendment (VC-X-111, rule 4): the confirmed values after the first open year (none stored: not released).
    // VC-X-154 rule 4: a release stored without the forecast for the switch year is not released either (no backfill).
    releaseMissing: [
      ...missing,
      ...(plan.firstOpenYearMissing ? ['FIRST_OPEN_YEAR'] : []),
      ...(parameters.lateEvidenceRelease.confirmedValues === 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST' &&
      entry.releasedValues?.switchYearForecast !== true
        ? ['CONFIRMED_VALUES']
        : []),
    ],
    fromEvidenceYear: parameters.fromEvidenceYear,
  };
}

/** The informative `SHORTER_USEFUL_LIFE` of a component whose shorter life applies (§59G "Reasons, flags"). */
export function shorterLifeFlag(c: Extract<ShorterLifeCase, { kind: 'FROM_START' | 'FROM_EVIDENCE_YEAR' }>, lastMonth: number | null): Flag {
  return {
    code: 'SHORTER_USEFUL_LIFE',
    details: {
      usefulLifeYears: c.entry.usefulLifeYears,
      valuationDate: c.entry.evidence.valuationDate,
      evidenceDate: c.entry.evidence.date,
      method: c.kind,
      fromYear: c.kind === 'FROM_START' ? c.firstYear : c.fromYear,
      lastMonth: lastMonth === null ? null : monthLabel(lastMonth),
    },
  };
}
