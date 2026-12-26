import type { TaxYearDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';

export type { TaxYearDto };

/**
 * The cockpit's area „Steuern“, code PR 1 (taxation.md amendment of 2026-12-25, VC-X-131 rules 2 and 5; edge case
 * „Answers of another Realm, property or year“): the one read of a view, `GET …/tax-years/{year}`, with `ownerPartyId`
 * at the owner level. No other tax route and never an AfA route (`USED_ROUTES`, gate/backend-pin.ts).
 *
 * The view names no Realm; an answer for another property, year or owner than the one asked for, or of the other level,
 * is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : a.toLowerCase() === b.toLowerCase());

export async function getTaxYear(
  client: DeClient,
  propertyReferenceId: string,
  year: number,
  ownerPartyId: string | null,
  signal?: AbortSignal,
): Promise<TaxYearDto> {
  const { data } = await client.get<TaxYearDto>(apiPath`/property-references/${propertyReferenceId}/tax-years/${String(year)}`, {
    ...(ownerPartyId === null ? {} : { query: { ownerPartyId } }),
    ...withSignal(signal),
  });
  const level = ownerPartyId === null ? 'PROPERTY' : 'OWNER';
  if (
    typeof data.propertyReferenceId !== 'string' ||
    !same(data.propertyReferenceId, propertyReferenceId) ||
    data.year !== year ||
    !same(data.ownerPartyId, ownerPartyId) ||
    data.level !== level
  ) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another property, year, owner or level than the one asked for.');
  }
  return data;
}
