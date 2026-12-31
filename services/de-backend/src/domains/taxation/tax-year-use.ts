import { addDays, type BusinessDate, type Money, type RuleRegistry, type RuleVersion } from '../../shared/index.js';
import { daysIn } from './loan-interest-periods.js';
import { REDUCED_RENT, type ReducedRentParameters } from './rules/de-reduced-rent.js';
import type { ViewFlag } from './tax-year-response.js';
import type { OwnershipPeriod } from '../ownership/index.js';
import {
  isBelowOne,
  periodShare,
  ratioPercent,
  reduced,
  type Band,
  type Forecast,
  type Fraction,
  type LocalRentBasis,
  type Tier,
  type Use,
  type UseStatement,
} from './use-statement.js';

/**
 * The view's block `use` and its flags (api-design.md §58ZA rules 5, 8, 10; VC-X-134 code PR 1). The same at both levels:
 * the use is the property's (question 8). Code PR 1 applies no share to a figure (rule 9, `released: false`): every money
 * figure of the view stays as before; only `use`, the flags, `review` and `final` change.
 */

export const USE_STATUS_MISSING = 'USE_STATUS_MISSING';
export const USE_REDUCTION_NOT_APPLIED = 'USE_REDUCTION_NOT_APPLIED';
export const USE_OWN_OR_FREE = 'USE_OWN_OR_FREE';
export const USE_REDUCED_RENT = 'USE_REDUCED_RENT';
export const USE_VACANT = 'USE_VACANT';
/** Rule 8: the two open flags of the year (§58C's review table); the other three are informative. */
export const OPEN_USE_FLAGS = [USE_STATUS_MISSING, USE_REDUCTION_NOT_APPLIED] as const;

/** A fraction in the answer: integer strings, so no ratio of large rents loses a digit in JSON. */
export interface FractionText {
  readonly numerator: string;
  readonly denominator: string;
}

export interface TaxYearUsePeriod {
  readonly from: BusinessDate;
  readonly until: BusinessDate;
  readonly days: number;
  readonly use: Use;
  readonly agreedRent: Money | null;
  readonly localRent: Money | null;
  readonly localRentBasis: LocalRentBasis | null;
  readonly ratio: FractionText | null;
  readonly ratioPercent: string | null;
  readonly forecast: Forecast | null;
  readonly band: Band | null;
  readonly tier: Tier | null;
  readonly share: FractionText;
  readonly applied: boolean;
}

/** Rule 10: `use: { statementId | null, periods, uncovered, ruleVersion }`. */
export interface TaxYearUse {
  readonly statementId: string | null;
  readonly periods: readonly TaxYearUsePeriod[];
  readonly uncovered: readonly { readonly from: BusinessDate; readonly until: BusinessDate; readonly days: number }[];
  readonly ruleVersion: string | null;
}

const text = (f: Fraction): FractionText => ({ numerator: f.numerator.toString(), denominator: f.denominator.toString() });
const fraction = (f: FractionText): Fraction => ({ numerator: BigInt(f.numerator), denominator: BigInt(f.denominator) });

/**
 * The version of `DE_REDUCED_RENT` for `year`, chosen on 1 January (question 7: none before 2021). Code PR 1 builds no
 * reduction: a released version reaching this point is refused loudly rather than shown as applied while no figure is
 * reduced (rule 9; the release is code PR 3).
 */
export function reducedRentRuleOf(registry: RuleRegistry, year: number): RuleVersion<ReducedRentParameters> | undefined {
  const rule = registry.select(REDUCED_RENT, `${String(year).padStart(4, '0')}-01-01` as BusinessDate) as RuleVersion<ReducedRentParameters> | undefined;
  if (rule?.parameters.released === true)
    throw new Error(`${REDUCED_RENT}@${rule.version} is released, but the reduction is not built (§58ZA rule 9, code PR 3)`);
  return rule;
}

/** The owned days of `year` without a period of the statement, as runs (statement item 3; question 2). */
export function uncoveredDays(
  year: number,
  ownerships: readonly OwnershipPeriod[],
  periods: readonly { readonly from: BusinessDate; readonly until: BusinessDate }[],
): { from: BusinessDate; until: BusinessDate; days: number }[] {
  const first = `${String(year).padStart(4, '0')}-01-01` as BusinessDate;
  const last = `${String(year).padStart(4, '0')}-12-31` as BusinessDate;
  const runs: { from: BusinessDate; until: BusinessDate; days: number }[] = [];
  let open: BusinessDate | null = null;
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const owned = ownerships.some((o) => o.validFrom <= day && (o.validUntil === null || o.validUntil >= day));
    const covered = periods.some((p) => p.from <= day && p.until >= day);
    if (owned && !covered) {
      if (open === null) open = day;
    } else if (open !== null) {
      runs.push({ from: open, until: addDays(day, -1), days: daysIn(open, addDays(day, -1)) });
      open = null;
    }
  }
  if (open !== null) runs.push({ from: open, until: last, days: daysIn(open, last) });
  return runs;
}

/** Rule 10: the block of `year` from the `VALID` statement (or none) and the PropertyReference's `VALID` Ownerships. */
export function useOfYear(statement: UseStatement | null, ownerships: readonly OwnershipPeriod[], year: number, registry: RuleRegistry): TaxYearUse {
  const rule = reducedRentRuleOf(registry, year);
  const periods = (statement?.periods ?? []).map((p): TaxYearUsePeriod => {
    const computed = periodShare(p, rule);
    return {
      from: p.from,
      until: p.until,
      days: daysIn(p.from, p.until),
      use: p.use,
      agreedRent: p.agreedRent,
      localRent: p.localRent,
      localRentBasis: p.localRentBasis,
      ratio: computed.ratio === null ? null : text(computed.ratio),
      ratioPercent: computed.ratio === null ? null : ratioPercent(computed.ratio),
      forecast: p.forecast,
      band: computed.band,
      tier: computed.tier,
      share: text(computed.share),
      // Rule 9: a share is applied only by a released version (`reducedRentRuleOf` refuses one in code PR 1).
      applied: rule?.parameters.released === true,
    };
  });
  return {
    statementId: statement?.id ?? null,
    periods,
    uncovered: uncoveredDays(year, ownerships, periods),
    ruleVersion: rule === undefined ? null : `${rule.ruleCode}@${rule.version}`,
  };
}

/**
 * Rule 5: the share of a year amount that is deductible, `1 − Σ(days of p × (1 − share of p)) / days of the year`; a day
 * without a period, uncovered or not owned, keeps share 1. Exact; computed in code PR 1, applied in code PR 3.
 */
export function deductibleShareOfYear(use: TaxYearUse, year: number): Fraction {
  const yearDays = BigInt(daysIn(`${String(year).padStart(4, '0')}-01-01` as BusinessDate, `${String(year).padStart(4, '0')}-12-31` as BusinessDate));
  let n = 0n;
  let d = 1n;
  for (const p of use.periods) {
    const share = fraction(p.share);
    // n/d += days × (1 − share) = days × (sd − sn) / sd
    const termN = BigInt(p.days) * (share.denominator - share.numerator);
    const next = reduced(n * share.denominator + termN * d, d * share.denominator);
    n = next.numerator;
    d = next.denominator;
  }
  return reduced(yearDays * d - n, yearDays * d);
}

const periodKey = (p: TaxYearUsePeriod) => ({ from: p.from, until: p.until });

/** Rule 8: the use flags of the year, the same at both levels. */
export function useFlags(use: TaxYearUse): ViewFlag[] {
  const flags: ViewFlag[] = [];
  if (use.statementId === null || use.uncovered.length > 0) {
    flags.push({ code: USE_STATUS_MISSING, details: { uncovered: use.uncovered.map((u) => ({ from: u.from, until: u.until })) } });
  }
  const notApplied = use.periods.filter((p) => !p.applied && isBelowOne(fraction(p.share)));
  if (notApplied.length > 0) {
    flags.push({
      code: USE_REDUCTION_NOT_APPLIED,
      details: { periods: notApplied.map((p) => ({ ...periodKey(p), use: p.use, tier: p.tier, ratio: p.ratio })) },
    });
  }
  // Rule 8: the hint that AfA and interest of the period are not deducted is true only once a share is applied.
  const ownUse = use.periods.filter((p) => p.use === 'OWN_USE_OR_FREE' && p.applied);
  if (ownUse.length > 0) flags.push({ code: USE_OWN_OR_FREE, details: { periods: ownUse.map(periodKey) } });
  const reducedRent = use.periods.filter((p) => p.use === 'REDUCED_RENT');
  if (reducedRent.length > 0) {
    flags.push({
      code: USE_REDUCED_RENT,
      details: { periods: reducedRent.map((p) => ({ ...periodKey(p), ratio: p.ratio, tier: p.tier, forecast: p.forecast })) },
    });
  }
  const vacant = use.periods.filter((p) => p.use === 'VACANT');
  if (vacant.length > 0) flags.push({ code: USE_VACANT, details: { periods: vacant.map(periodKey) } });
  return flags;
}
