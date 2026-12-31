import { centsOf, decimalOf, divideHalfEven, type AuditActor, type BusinessDate, type Money, type RuleVersion } from '../../shared/index.js';
import type { ReducedRentParameters, RuleFraction } from './rules/de-reduced-rent.js';

/**
 * The use of a PropertyReference per tax year (api-design.md §58ZA, VC-X-134; Entscheidung des Projektinhabers,
 * 2026-12-31): the user's statement (statement items 1–4) and its rule (rules 1–3). DE derives no use from rents,
 * contracts or MRE data (frame (a)); the statement is frozen once created and corrected by void and a new one.
 */

export const USES = ['FULL_RENT', 'REDUCED_RENT', 'OWN_USE_OR_FREE', 'VACANT'] as const;
export type Use = (typeof USES)[number];
export const LOCAL_RENT_BASES = ['MIETSPIEGEL', 'MIETDATENBANK', 'GUTACHTEN', 'VERGLEICHSWOHNUNGEN'] as const;
export type LocalRentBasis = (typeof LOCAL_RENT_BASES)[number];
export const FORECASTS = ['POSITIVE', 'NEGATIVE'] as const;
export type Forecast = (typeof FORECASTS)[number];
export const USE_STATEMENT_STATUSES = ['VALID', 'VOID'] as const;
export type UseStatementStatus = (typeof USE_STATEMENT_STATUSES)[number];
export type Band = 'BELOW_HALF' | 'FORECAST_DECIDES' | 'FROM_66';
export type Tier = 'FULL' | 'PARTIAL';

/** Statement item 1: 1–12 periods. Item 2: 1–10 evidence texts of 1–500 characters. */
export const MAX_USE_PERIODS = 12;
export const MAX_USE_EVIDENCE = 10;

/** A period of a statement (items 1, 2): the inputs of `REDUCED_RENT` exactly on that use, else all `null`. */
export interface UsePeriod {
  readonly from: BusinessDate;
  readonly until: BusinessDate;
  readonly use: Use;
  readonly agreedRent: Money | null;
  readonly agreedRentEvidence: readonly string[] | null;
  readonly localRent: Money | null;
  readonly localRentBasis: LocalRentBasis | null;
  readonly localRentEvidence: readonly string[] | null;
  readonly forecast: Forecast | null;
  readonly forecastEvidence: readonly string[] | null;
}

export interface UseStatementRequest {
  readonly year: number;
  readonly periods: readonly UsePeriod[];
  readonly notes: string | null;
}

export interface UseStatement {
  readonly id: string;
  readonly propertyReferenceId: string;
  readonly year: number;
  readonly status: UseStatementStatus;
  readonly periods: readonly UsePeriod[];
  readonly notes: string | null;
  readonly voidedAt: Date | null;
  readonly voidReason: string | null;
  readonly createdAt: Date;
  readonly version: number;
}

/** A refusal of §58ZA "Routes" (→ 422 with the code and its details). */
export type UseStatementRefusal =
  | { readonly kind: 'PERIOD_OUTSIDE_YEAR'; readonly index: number; readonly year: number }
  | { readonly kind: 'PERIOD_ORDER'; readonly index: number }
  | { readonly kind: 'PERIODS_OVERLAP'; readonly index: number }
  | { readonly kind: 'REDUCED_RENT_INPUT_MISSING'; readonly index: number; readonly fields: readonly string[] }
  | { readonly kind: 'REDUCED_RENT_INPUT_NOT_ALLOWED'; readonly index: number; readonly fields: readonly string[] }
  | { readonly kind: 'RENT_NOT_POSITIVE'; readonly index: number; readonly fields: readonly string[] };

const REQUIRED_ON_REDUCED = ['agreedRent', 'agreedRentEvidence', 'localRent', 'localRentBasis', 'localRentEvidence'] as const;
const INPUTS = [...REQUIRED_ON_REDUCED, 'forecast', 'forecastEvidence'] as const;

/**
 * §58ZA's validation of a statement, in this order over all periods: inside the year, then ordered (`from ≤ until`, each
 * period starting after the one before), then without overlap, then the inputs of item 2 (missing on `REDUCED_RENT`, a
 * forecast without its evidence or the reverse; any of them on another use), then the rents above zero. The first
 * refusal found, or `undefined`. The database repeats each rule (migration 0098).
 */
export function checkUseStatement(request: UseStatementRequest): UseStatementRefusal | undefined {
  const { year, periods } = request;
  const yearText = String(year).padStart(4, '0');
  for (const [index, p] of periods.entries()) {
    if (!p.from.startsWith(`${yearText}-`) || !p.until.startsWith(`${yearText}-`)) return { kind: 'PERIOD_OUTSIDE_YEAR', index, year };
  }
  for (const [index, p] of periods.entries()) {
    const previous = index === 0 ? undefined : periods[index - 1];
    if (p.from > p.until || (previous !== undefined && p.from < previous.from)) return { kind: 'PERIOD_ORDER', index };
  }
  for (const [index, p] of periods.entries()) {
    const previous = index === 0 ? undefined : periods[index - 1];
    if (previous !== undefined && p.from <= previous.until) return { kind: 'PERIODS_OVERLAP', index };
  }
  for (const [index, p] of periods.entries()) {
    if (p.use !== 'REDUCED_RENT') continue;
    const missing: string[] = REQUIRED_ON_REDUCED.filter((field) => p[field] === null);
    if (p.forecast !== null && p.forecastEvidence === null) missing.push('forecastEvidence');
    if (p.forecast === null && p.forecastEvidence !== null) missing.push('forecast');
    if (missing.length > 0) return { kind: 'REDUCED_RENT_INPUT_MISSING', index, fields: missing };
  }
  for (const [index, p] of periods.entries()) {
    if (p.use === 'REDUCED_RENT') continue;
    const given = INPUTS.filter((field) => p[field] !== null);
    if (given.length > 0) return { kind: 'REDUCED_RENT_INPUT_NOT_ALLOWED', index, fields: given };
  }
  for (const [index, p] of periods.entries()) {
    const notPositive = (['agreedRent', 'localRent'] as const).filter((field) => p[field] !== null && !p[field].isPositive());
    if (notPositive.length > 0) return { kind: 'RENT_NOT_POSITIVE', index, fields: notPositive };
  }
  return undefined;
}

/** An exact, reduced fraction (rule 1: never rounded before a threshold is compared). */
export interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
export const reduced = (numerator: bigint, denominator: bigint): Fraction => {
  const g = gcd(numerator, denominator);
  return g === 0n ? { numerator: 0n, denominator: 1n } : { numerator: numerator / g, denominator: denominator / g };
};
const ONE: Fraction = { numerator: 1n, denominator: 1n };
const ZERO: Fraction = { numerator: 0n, denominator: 1n };
const below = (a: Fraction, b: Fraction) => a.numerator * b.denominator < b.numerator * a.denominator;
const ofRule = (f: RuleFraction): Fraction => ({ numerator: BigInt(f.numerator), denominator: BigInt(f.denominator) });

/** Rule 1: `agreedRent / localRent`, exact in cents and reduced. */
export const rentRatio = (agreedRent: Money, localRent: Money): Fraction => reduced(centsOf(agreedRent), centsOf(localRent));

/** The ratio as a percentage with two decimals, half even (rule 1: for display only; never compared). */
export const ratioPercent = (ratio: Fraction): string => decimalOf(divideHalfEven(ratio.numerator * 10_000n, ratio.denominator), 2);

/** Rule 2: the band of `q` by the rule version's thresholds (exactly 1/2 is the middle band, exactly 66/100 `FROM_66`). */
export function bandOf(ratio: Fraction, parameters: ReducedRentParameters): Band {
  if (below(ratio, ofRule(parameters.partialBelow))) return 'BELOW_HALF';
  return below(ratio, ofRule(parameters.fullFrom)) ? 'FORECAST_DECIDES' : 'FROM_66';
}

/** Rule 2: the tier; in the middle band `FULL` only with a `POSITIVE` forecast (frame (b) „sonst anteilig“; question 5). */
export function tierOf(band: Band, forecast: Forecast | null): Tier {
  if (band === 'FROM_66') return 'FULL';
  if (band === 'FORECAST_DECIDES' && forecast === 'POSITIVE') return 'FULL';
  return 'PARTIAL';
}

/** What rules 1–3 give a period. */
export interface PeriodShare {
  readonly ratio: Fraction | null;
  readonly band: Band | null;
  readonly tier: Tier | null;
  readonly share: Fraction;
}

/**
 * Rule 3: `FULL_RENT` and `VACANT` 1, `OWN_USE_OR_FREE` 0, `REDUCED_RENT` by its tier (`FULL` 1, `PARTIAL` `q`). Without
 * an applicable version (a year before 2021, question 7) a `REDUCED_RENT` period has no band and no tier, and its share
 * is `q` up to 1: never applied, and below 1 it keeps `USE_REDUCTION_NOT_APPLIED` open for good.
 */
export function periodShare(period: UsePeriod, rule: RuleVersion<ReducedRentParameters> | undefined): PeriodShare {
  if (period.use === 'OWN_USE_OR_FREE') return { ratio: null, band: null, tier: null, share: ZERO };
  if (period.use !== 'REDUCED_RENT' || period.agreedRent === null || period.localRent === null) return { ratio: null, band: null, tier: null, share: ONE };
  const ratio = rentRatio(period.agreedRent, period.localRent);
  const upToOne = below(ratio, ONE) ? ratio : ONE;
  if (rule === undefined) return { ratio, band: null, tier: null, share: upToOne };
  const band = bandOf(ratio, rule.parameters);
  const tier = tierOf(band, period.forecast);
  return { ratio, band, tier, share: tier === 'FULL' ? ONE : upToOne };
}

/** A share below 1 (`PARTIAL`, `OWN_USE_OR_FREE`, or a reduced rent without a version). */
export const isBelowOne = (share: Fraction) => share.numerator < share.denominator;

/** The created statement or why not (the repository's outcome). */
export type CreateUseStatementOutcome =
  | { readonly kind: 'CREATED'; readonly statement: UseStatement }
  | { readonly kind: 'REPLAYED'; readonly statement: UseStatement }
  | { readonly kind: 'IDEMPOTENCY_CONFLICT' }
  | { readonly kind: 'PROPERTY_REFERENCE_NOT_FOUND' }
  | { readonly kind: 'REFUSED'; readonly refusal: UseStatementRefusal }
  | { readonly kind: 'USE_STATEMENT_EXISTS'; readonly statementId: string };

export type VoidUseStatementOutcome =
  | { readonly kind: 'VOIDED'; readonly statement: UseStatement; readonly changed: boolean }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'VERSION_CONFLICT'; readonly expectedVersions: readonly number[]; readonly currentVersion: number };

/** Persistence port (implemented in infrastructure/postgres); everything is scoped to the given Realm. */
export interface UseStatementRepository {
  /**
   * The key, then the PropertyReference row (a no-op write: the lock order of its statements' writers), then
   * `checkUseStatement`, then one `VALID` per year, then the insert with its AuditRecord, in one transaction.
   */
  create(
    propertyReferenceId: string,
    mreRealmId: string,
    request: UseStatementRequest,
    actor: AuditActor,
    idempotency?: { readonly key: string; readonly fingerprint: string },
  ): Promise<CreateUseStatementOutcome>;
  /** `VALID` → `VOID` with `version + 1`; a `VOID` statement is answered unchanged (no-op, the first reason kept). */
  void(
    statementId: string,
    mreRealmId: string,
    reason: string,
    at: Date,
    actor: AuditActor,
    expectedVersions?: readonly number[],
  ): Promise<VoidUseStatementOutcome>;
  /** The PropertyReference's statements of `year`, `VALID` and `VOID`, by `createdAt`; undefined for an unknown or foreign PropertyReference. */
  list(propertyReferenceId: string, mreRealmId: string, year: number): Promise<readonly UseStatement[] | undefined>;
}
