import type { TaxListItem } from './classification.js';
import type { ViewFlag } from './tax-year-response.js';

/**
 * §58B "Amendment: one § 82b period per object and payment year" (VC-X-113; Entscheidung des Projektinhabers,
 * 2026-12-18, S-E4, and 2026-12-21: the payment year is the source's first year, `meaning.taxYear` with the 10-day rule).
 * Informative: „Je Objekt und Zahlungsjahr ein Zeitraum; Wahl prüfen.“ Nothing is refused or recomputed („kein Verbot“).
 */
export const DISTRIBUTION_82B_PERIOD_DIFFERS = 'DISTRIBUTION_82B_PERIOD_DIFFERS';

export interface SourceKey {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly sourcePosition: number | null;
}

const positionOf = (m: TaxListItem): number | null =>
  m.sourceType === 'WEG_RESERVE_WITHDRAWAL' || m.sourceType === 'WEG_ASSESSMENT_USE' || m.sourceType === 'WEG_STATEMENT_COST_LINE' ? m.sourcePosition : null;

/**
 * By `sourceType`, then `sourceId`, then `sourcePosition` (`null` first), as the view's items are keyed. Exported for its
 * own test (review on #548, nit 1): through the flag a `null` and a number never meet on one type and id.
 */
export const byKey = (a: SourceKey, b: SourceKey): number =>
  a.sourceType !== b.sourceType
    ? a.sourceType < b.sourceType
      ? -1
      : 1
    : a.sourceId !== b.sourceId
      ? a.sourceId < b.sourceId
        ? -1
        : 1
      : (a.sourcePosition ?? -1) - (b.sourcePosition ?? -1);

/**
 * The flags of `year` for one PropertyReference's view: one per first year F whose § 82b parts reach `year`
 * (F ≤ year < F + the longest period) and whose counting § 82b sources, of every source type, have more than one
 * `distributionYears`. `sources` are the view's read (rule 4: the earlier years' sources, `listed: false`, included).
 */
export function distributionPeriodFlags(sources: readonly { readonly item: TaxListItem }[], year: number, propertyReferenceId: string): ViewFlag[] {
  const byFirstYear = new Map<number, Map<number, SourceKey[]>>();
  for (const { item } of sources) {
    // One object (rule 1): another PropertyReference's election is another view's, never compared.
    if (item.sourceType === 'DEPOSIT_CLOSING' || !item.counts || item.distribution === null || item.propertyReferenceId !== propertyReferenceId) continue;
    const { firstYear, years } = item.distribution;
    const periods = byFirstYear.get(firstYear) ?? new Map<number, SourceKey[]>();
    periods.set(years, [...(periods.get(years) ?? []), { sourceType: item.sourceType, sourceId: item.sourceId, sourcePosition: positionOf(item) }]);
    byFirstYear.set(firstYear, periods);
  }
  return [...byFirstYear.entries()]
    .filter(([firstYear, periods]) => periods.size > 1 && firstYear <= year && year < firstYear + Math.max(...periods.keys()))
    .sort(([a], [b]) => a - b)
    .map(([firstYear, periods]) => ({
      code: DISTRIBUTION_82B_PERIOD_DIFFERS,
      details: {
        firstYear,
        periods: [...periods.entries()].sort(([a], [b]) => a - b).map(([distributionYears, keys]) => ({ distributionYears, sources: [...keys].sort(byKey) })),
      },
    }));
}
