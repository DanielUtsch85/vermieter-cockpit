import { describe, expect, it } from 'vitest';
import { itemPartsOn } from './item-shares.js';
import { A, B, C, W, X, capitalized, day, ownership } from './schedule.test-support.js';

const ITEM = '0000eeee-0000-4000-8000-000000000171';
const parts = (amount: string, owners: ReturnType<typeof ownership>[], on: string) =>
  itemPartsOn(owners, capitalized(ITEM, '2031-06-20', amount), day(on)).map((p) => [
    p.participant,
    p.amount.amount,
    `${p.share.numerator}/${p.share.denominator}`,
  ]);

describe('§59H: an item’s parts on its decisive date, by §58C’s method (VC-X-101)', () => {
  it('the owners covering the day, not those of the item’s date; the larger share first', () => {
    const owners = [ownership(A, '3/5', '2026-07-01', null, W), ownership(B, '2/5', '2026-07-01', '2031-06-30', W), ownership(C, '2/5', '2031-07-01', null, X)];
    expect(parts('1500.00', owners, '2031-06-20')).toEqual([
      [A, '900.00', '3/5'],
      [B, '600.00', '2/5'],
    ]);
    expect(parts('1500.00', owners, '2031-10-08')).toEqual([
      [A, '900.00', '3/5'],
      [C, '600.00', '2/5'],
    ]);
  });

  it('the rest to NOT_OWNED, the cents by largest remainder summing to the amount, a refund with its sign', () => {
    const owners = [ownership(A, '1/3', '2026-07-01', null, W), ownership(B, '1/3', '2026-07-01', null, W)];
    // 100.00 × 1/3 = 33.333…: one cent of rest, ties by Party, NOT_OWNED last.
    expect(parts('100.00', owners, '2031-10-08')).toEqual([
      [A, '33.34', '1/3'],
      [B, '33.33', '1/3'],
      ['NOT_OWNED', '33.33', '1/3'],
    ]);
    expect(parts('-100.00', owners, '2031-10-08').map((p) => p[1])).toEqual(['-33.34', '-33.33', '-33.33']);
  });

  it('two Ownerships of one Party on the day are one part with the shares summed', () => {
    const owners = [ownership(A, '1/5', '2026-07-01', null, W), ownership(A, '2/5', '2029-01-01', null, X), ownership(B, '2/5', '2026-07-01', null, W)];
    expect(parts('1000.00', owners, '2031-10-08')).toEqual([
      [A, '600.00', '3/5'],
      [B, '400.00', '2/5'],
    ]);
  });
});
