import { describe, expect, it } from 'vitest';
import { ACQUISITION_STATUSES } from '../acquisition/index.js';
import { isListedPurchase } from './listed-purchase.js';

/** §59A's listed purchase, without a database (#626 step 1): every status, carried by an Ownership or not. */
describe('isListedPurchase (§59A)', () => {
  const expected: Record<string, readonly [boolean, boolean]> = {
    // [carried by an Ownership, not carried]
    CONFIRMED: [true, true],
    DRAFT: [true, false],
    CANCELLED: [false, false],
  };

  it('covers every status of an Acquisition', () => {
    expect([...ACQUISITION_STATUSES].sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('%s: carried %s', (status, [carried, notCarried]) => {
    expect(isListedPurchase(status, true)).toBe(carried);
    expect(isListedPurchase(status, false)).toBe(notCarried);
  });
});
