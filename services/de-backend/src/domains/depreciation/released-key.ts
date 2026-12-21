import type { ReleasedValues } from './release-values.js';

/**
 * §59I amendment (VC-X-111): how an entry carries the values its release confirmed, apart from `release-values.ts` so the
 * entry model (`asset.ts`) imports no computation.
 */

/** The stored values as one comparable key (`sameEntry`); `null` for none. */
export const releasedKey = (v: ReleasedValues | null | undefined) =>
  v === null || v === undefined
    ? null
    : JSON.stringify([v.switchMonth, v.lastMonth, v.residualValues.map((r) => [r.partKey, r.ownerPartyId, r.amount.amount])]);

/** An entry without released values carries no `releasedValues` (absent and `null` read the same). */
export const releasedOf = (v: ReleasedValues | null | undefined) => (v === null || v === undefined ? {} : { releasedValues: v });
