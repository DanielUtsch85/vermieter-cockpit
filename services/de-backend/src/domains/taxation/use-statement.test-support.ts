import type { BusinessDate } from '../../shared/index.js';
import type { UsePeriod, UseStatement } from './use-statement.js';

/** Synthetic ids of the use statements in the domain tests (§58ZA, VC-X-134). */
export const USE_STATEMENT_ID = '0000e5e5-0000-4000-8000-000000000001';

/** A period without the inputs of a reduced rent (FULL_RENT, VACANT, OWN_USE_OR_FREE). */
export const usePeriod = (from: string, until: string, use: UsePeriod['use'] = 'FULL_RENT'): UsePeriod => ({
  from: from as BusinessDate,
  until: until as BusinessDate,
  use,
  agreedRent: null,
  agreedRentEvidence: null,
  localRent: null,
  localRentBasis: null,
  localRentEvidence: null,
  forecast: null,
  forecastEvidence: null,
});

export const useStatementOf = (year: number, periods: readonly UsePeriod[], id = USE_STATEMENT_ID): UseStatement => ({
  id,
  propertyReferenceId: '0000e5e5-0000-4000-8000-0000000000ff',
  year,
  status: 'VALID',
  periods,
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date(`${year}-01-01T00:00:00Z`),
  version: 1,
});

/**
 * §58ZA (VC-X-134): a `VALID` FULL_RENT statement over the whole of `year`, so every owned day has a period. The
 * fixture of the tests written before §58ZA that assert `final` or a list of flags: without a statement every year is
 * provisional (`USE_STATUS_MISSING`, open); with this one no use flag is raised and no figure changes.
 */
export const fullRentYear = (year: number): UseStatement => useStatementOf(year, [usePeriod(`${year}-01-01`, `${year}-12-31`)]);

/**
 * The read with `fullRentYear(year)` unless it names its own `useStatement` (`null` included): the tests of before
 * §58ZA keep asserting `final` and their flags unchanged, the figures untouched (VC-X-134, ACC7).
 */
export const withFullRent = <R extends { readonly useStatement?: UseStatement | null }>(read: R, year: number): R =>
  'useStatement' in read ? read : { ...read, useStatement: fullRentYear(year) };
