import { centsOf, moneyOfCents, type BusinessDate } from '../../shared/index.js';
import { largestRemainder } from '../acquisition/index.js';
import { NOT_OWNED_PART, type CapitalizedItem, type CapitalizedItemPart } from './capitalized-item.js';
import type { ScheduleOwnership } from './schedule-model.js';

/**
 * §58C's per-item parts of an item on another day than its own share date (api-design.md §59H, VC-X-101): an addition
 * in scope is shared on its decisive date, so an owner who left between the invoice and the performance has no part and
 * one who joined has. The same method as Taxation's `participantsOn` and `shareOut` (`domains/taxation/tax-year-shares.ts`),
 * which Depreciation may not import (§59B): the Parties of the `VALID` Ownerships covering the day with their exact
 * shares summed, `NOT_OWNED` for the rest; the cents by largest remainder, ties by the larger share, then the Party,
 * `NOT_OWNED` last; a negative amount by its absolute value with the sign restored. The parts sum to the amount.
 */
export function itemPartsOn(ownerships: readonly ScheduleOwnership[], item: CapitalizedItem, day: BusinessDate): CapitalizedItemPart[] {
  type Share = CapitalizedItemPart['share'];
  const byParty = new Map<string, { ownershipIds: string[]; share: Share }>();
  const covering = ownerships.filter((o) => o.validFrom <= day && (o.validUntil === null || o.validUntil >= day));
  for (const o of [...covering].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const share = reduce(BigInt(o.share.numerator), BigInt(o.share.denominator));
    const seen = byParty.get(o.partyId);
    byParty.set(
      o.partyId,
      seen === undefined ? { ownershipIds: [o.id], share } : { ownershipIds: [...seen.ownershipIds, o.id], share: plus(seen.share, share) },
    );
  }
  const participants = [...byParty.entries()].map(([key, v]) => ({ key, ownershipIds: v.ownershipIds, share: v.share }));
  participants.sort((a, b) => {
    const left = a.share.numerator * b.share.denominator;
    const right = b.share.numerator * a.share.denominator;
    if (left !== right) return left > right ? -1 : 1;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  const sum = participants.reduce<Share>((s, p) => plus(s, p.share), { numerator: 0n, denominator: 1n });
  if (sum.numerator < sum.denominator)
    participants.push({ key: NOT_OWNED_PART, ownershipIds: [], share: reduce(sum.denominator - sum.numerator, sum.denominator) });
  const cents = centsOf(item.lineAmount);
  // largestRemainder breaks ties by key ascending: the keys carry the participants' order.
  const keyOf = (i: number) => String(i).padStart(6, '0');
  const split = largestRemainder(
    cents < 0n ? -cents : cents,
    participants.map((p, i) => ({ key: keyOf(i), weight: p.share })),
  );
  return participants.map((p, i) => ({
    participant: p.key,
    ownershipIds: p.ownershipIds,
    share: p.share,
    amount: moneyOfCents((cents < 0n ? -1n : 1n) * (split.get(keyOf(i)) ?? 0n), item.lineAmount.currency),
  }));
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const reduce = (numerator: bigint, denominator: bigint) => {
  const g = gcd(numerator, denominator);
  return g === 0n ? { numerator: 0n, denominator: 1n } : { numerator: numerator / g, denominator: denominator / g };
};
const plus = (a: CapitalizedItemPart['share'], b: CapitalizedItemPart['share']) =>
  reduce(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
