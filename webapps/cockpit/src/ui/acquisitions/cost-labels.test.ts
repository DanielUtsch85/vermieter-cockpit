import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import { costRefusalText } from './cost-labels';

/**
 * The refusal texts of a movable part's asset (§58T, `MovablePartAssetReason` in the backend's
 * `domains/acquisition/allocation.ts`): each code the backend sends has its own text (#623 step 1: the backend sends
 * `ASSET_VOID`; the cockpit knew only `ASSET_INACTIVE`, a code the backend never sends). Synthetic data only.
 */
describe('costRefusalText for a movable part’s asset (#623 step 1)', () => {
  it.each([
    ['ASSET_NOT_SEPARATE', 'Ein beweglicher Anteil nennt ein Wirtschaftsgut, das kein gesondertes Wirtschaftsgut ist.'],
    ['ASSET_OTHER_PROPERTY', 'Ein beweglicher Anteil nennt ein Wirtschaftsgut eines anderen Objekts.'],
    ['ASSET_VOID', 'Ein beweglicher Anteil nennt ein Wirtschaftsgut, das nicht aktiv ist.'],
  ])('%s has its own text, not „Unbekannter Grund“', (code, text) => {
    const refused = new ApiError(422, code, 'x', { field: 'movableParts.0.depreciationAssetId' });
    expect(costRefusalText(refused, 'Nicht gespeichert')).toBe(`Nicht gespeichert. ${text}`);
  });
});
