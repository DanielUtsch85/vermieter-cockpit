import { addDays, centsOf, divideHalfUp, type BusinessDate, type Money, type RuleRef } from '../../shared/index.js';
import { largestRemainder } from '../acquisition/index.js';
import { continuousOwners, type OwnershipPeriod } from '../ownership/index.js';
import { yearOf } from './cash-timing.js';
import { distribute } from './distribution-82b.js';

/**
 * The owners' parts in the tax-year view (api-design.md §58C, P7-D7): the participants of a share date, the per-item
 * rounding to the cent, and the per-owner fold of a § 82b distribution.
 */

/** The participant for the part of a share date's shares that sum to less than 1 (§26.1 `INCOMPLETE`/`NONE`). */
export const NOT_OWNED = 'NOT_OWNED';

// ——— Participants and the per-item rounding (P7-D7) ———

/** A `VALID` Ownership of the PropertyReference with its exact share (§26.1). */
export interface ViewOwnership extends OwnershipPeriod {
  readonly share: { readonly numerator: number; readonly denominator: number };
}

export interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const reduce = (numerator: bigint, denominator: bigint): Fraction => {
  const g = gcd(numerator, denominator);
  return g === 0n ? { numerator: 0n, denominator: 1n } : { numerator: numerator / g, denominator: denominator / g };
};
const addFraction = (a: Fraction, b: Fraction) => reduce(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);

/** One participant of a share date: a Party (its Ownerships on that day, shares summed) or `NOT_OWNED`. */
export interface Participant {
  /** The Party, or `NOT_OWNED`. */
  readonly key: string;
  readonly ownershipIds: readonly string[];
  readonly share: Fraction;
}

export const covers = (o: OwnershipPeriod, day: BusinessDate) => o.validFrom <= day && (o.validUntil === null || o.validUntil >= day);

/**
 * The participants on a share date (§58C): the Parties of the `VALID` Ownerships covering the day, each with its exact
 * share, and `NOT_OWNED` for the rest when the shares sum to less than 1. In the order the rounding gives the rest:
 * the larger share first, then `ownerPartyId` ascending, `NOT_OWNED` last.
 */
export function participantsOn(ownerships: readonly ViewOwnership[], day: BusinessDate): Participant[] {
  const byParty = new Map<string, { ownershipIds: string[]; share: Fraction }>();
  for (const o of ownerships.filter((x) => covers(x, day)).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const share = reduce(BigInt(o.share.numerator), BigInt(o.share.denominator));
    const seen = byParty.get(o.partyId);
    byParty.set(
      o.partyId,
      seen === undefined ? { ownershipIds: [o.id], share } : { ownershipIds: [...seen.ownershipIds, o.id], share: addFraction(seen.share, share) },
    );
  }
  const owners: Participant[] = [...byParty.entries()].map(([key, v]) => ({ key, ownershipIds: v.ownershipIds, share: v.share }));
  owners.sort((a, b) => {
    const left = a.share.numerator * b.share.denominator;
    const right = b.share.numerator * a.share.denominator;
    if (left !== right) return left > right ? -1 : 1;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  const sum = owners.reduce<Fraction>((s, p) => addFraction(s, p.share), { numerator: 0n, denominator: 1n });
  if (sum.numerator < sum.denominator) {
    owners.push({ key: NOT_OWNED, ownershipIds: [], share: reduce(sum.denominator - sum.numerator, sum.denominator) });
  }
  return owners;
}

/**
 * `cents` over the participants by their exact shares (§58C, §27.4's method): `floor(|A| × w)` each, the rest one cent
 * each to the largest fractional remainders, ties in the participants' order (the larger share, then `ownerPartyId`,
 * `NOT_OWNED` last); a negative amount by its absolute value with the sign restored. The parts sum to `cents`.
 */
export function shareOut(cents: bigint, participants: readonly Participant[]): Map<string, bigint> {
  // largestRemainder breaks ties by key ascending: the keys carry the participants' order.
  const keyOf = (i: number) => String(i).padStart(6, '0');
  const parts = largestRemainder(
    cents < 0n ? -cents : cents,
    participants.map((p, i) => ({ key: keyOf(i), weight: p.share })),
  );
  return new Map(participants.map((p, i) => [p.key, (cents < 0n ? -1n : 1n) * (parts.get(keyOf(i)) ?? 0n)]));
}

// ——— § 82b per owner ———

/** A participant's § 82b parts after the per-owner fold, by year; a year without an entry has no part. */
export type FoldedParts = ReadonlyMap<string, ReadonlyMap<number, bigint>>;

const compare = (a: Fraction, b: Fraction) => {
  const left = a.numerator * b.denominator;
  const right = b.numerator * a.denominator;
  return left < right ? -1 : left > right ? 1 : 0;
};
const minFraction = (a: Fraction, b: Fraction) => (compare(a, b) <= 0 ? a : b);
const ZERO: Fraction = { numerator: 0n, denominator: 1n };

/** A Party's share on `day`: its `VALID` Ownerships covering the day, summed (§26.1). */
function partyShareOn(ownerships: readonly ViewOwnership[], partyId: string, day: BusinessDate): Fraction {
  return ownerships
    .filter((o) => o.partyId === partyId && covers(o, day))
    .reduce<Fraction>((sum, o) => addFraction(sum, reduce(BigInt(o.share.numerator), BigInt(o.share.denominator))), ZERO);
}

/**
 * One reduction of a Party's share (§58C Amendment VC-X-157, rule item 1): on the day `reductionDate` (D, the first day
 * with the smaller share, `validUntil` + 1 of the Ownership with the larger share) the share falls from `shareBefore`
 * to `shareAfter`, with `0 < shareAfter < shareBefore`. A share of 0 is the end of the tenure, not a reduction.
 */
export interface ShareReduction {
  readonly ownerPartyId: string;
  /** The Ownership ending on D − 1 (the smallest id when several do): its record is the change §58E Part 2 names. */
  readonly closedOwnershipId: string;
  readonly reductionDate: BusinessDate;
  readonly shareBefore: Fraction;
  readonly shareAfter: Fraction;
}

/** Every reduction of each Party's share over the PropertyReference's `VALID` Ownerships, by Party, then by D. */
export function shareReductionsOf(ownerships: readonly ViewOwnership[]): ShareReduction[] {
  const found: ShareReduction[] = [];
  const parties = [...new Set(ownerships.map((o) => o.partyId))].sort();
  for (const partyId of parties) {
    const ending = ownerships
      .filter((o): o is ViewOwnership & { validUntil: BusinessDate } => o.partyId === partyId && o.validUntil !== null)
      .sort((a, b) => (a.validUntil < b.validUntil ? -1 : a.validUntil > b.validUntil ? 1 : a.id < b.id ? -1 : 1));
    const seen = new Set<string>();
    for (const o of ending) {
      if (seen.has(o.validUntil)) continue;
      seen.add(o.validUntil);
      const reductionDate = addDays(o.validUntil, 1);
      const shareBefore = partyShareOn(ownerships, partyId, o.validUntil);
      const shareAfter = partyShareOn(ownerships, partyId, reductionDate);
      if (shareAfter.numerator > 0n && compare(shareAfter, shareBefore) < 0) {
        found.push({ ownerPartyId: partyId, closedOwnershipId: o.id, reductionDate, shareBefore, shareAfter });
      }
    }
  }
  return found;
}

/** A reduction as the fold applied it to one source (VC-X-157): the year it folds into, the fraction and the cents. */
export interface AppliedReduction extends ShareReduction {
  /** E = max(firstYear, year(D)) (decided 2026-12-29, question 1). */
  readonly year: number;
  /** f = (b' − c') / b', with b', c' capped at the share the owner still bears of the source (question 2). */
  readonly soldFraction: Fraction;
  /** The cents moved from the later years into E. */
  readonly foldedCents: bigint;
}

/**
 * The per-owner fold of a § 82b distribution (§58C, §58B open question 10, P7-D6; VC-X-157): each base part (before any
 * fold) is shared out over the participants on the source's date. Then, per owner and in date order:
 * - a **reduction** of the share within the tenure (VC-X-157) in a year E before the last year moves, from each later
 *   year k, `round_half_up(p_k × f)` into E and leaves the rest in k; f is taken against the share just before the
 *   reduction, counting only the part below the share the owner still bears of the source (the share on the source's
 *   date, lowered by every earlier reduction; a later increase never raises it). No reduction by months.
 * - the **end of the tenure** (its continuous run of Ownerships) folds every later year's part into the year of the
 *   day after the tenure's last `validUntil` (decided 2026-12-29, question 1), when that year is before the last year.
 * `NOT_OWNED` and a Party that joins later keep or take nothing. A part never moves before the first year.
 */
export function foldPerOwner(
  source: { readonly amount: Money; readonly firstYear: number; readonly years: number; readonly rule: RuleRef; readonly date: BusinessDate },
  ownerships: readonly ViewOwnership[],
): {
  readonly participants: readonly Participant[];
  readonly parts: FoldedParts;
  readonly endYears: ReadonlyMap<string, number>;
  readonly reductions: readonly AppliedReduction[];
} {
  const base = distribute({ amount: source.amount, firstYear: source.firstYear, years: source.years, rule: source.rule, ownerships: [] }).distribution.parts;
  const participants = participantsOn(ownerships, source.date);
  const lastYear = source.firstYear + source.years - 1;
  const parts = new Map<string, Map<number, bigint>>(participants.map((p) => [p.key, new Map()]));
  for (const part of base) {
    for (const [key, cents] of shareOut(centsOf(part.amount), participants)) {
      const own = parts.get(key) as Map<number, bigint>;
      own.set(part.year, (own.get(part.year) ?? 0n) + cents);
    }
  }
  // The end of each owner's tenure (VC-7-03's continuous ownership): the year of the day after it (question 1).
  const partyOf = new Map(ownerships.map((o) => [o.id, o.partyId]));
  const tenureEnds = new Map<string, BusinessDate | null>();
  const endYears = new Map<string, number>();
  for (const owner of continuousOwners(ownerships, source.date)) {
    const party = partyOf.get(owner.id);
    if (party === undefined) continue;
    tenureEnds.set(party, owner.validUntil);
    if (owner.validUntil !== null && yearOf(addDays(owner.validUntil, 1)) < lastYear) {
      endYears.set(party, Math.max(source.firstYear, yearOf(addDays(owner.validUntil, 1))));
    }
  }
  // VC-X-157: the reductions within each participant's tenure, after the source's date, in date order.
  const reductions: AppliedReduction[] = [];
  const all = shareReductionsOf(ownerships);
  for (const participant of participants) {
    if (participant.key === NOT_OWNED || !tenureEnds.has(participant.key)) continue;
    const end = tenureEnds.get(participant.key) ?? null;
    const own = parts.get(participant.key) as Map<number, bigint>;
    let borne = participant.share;
    for (const r of all.filter((x) => x.ownerPartyId === participant.key && x.reductionDate > source.date && (end === null || x.reductionDate <= end))) {
      const before = minFraction(r.shareBefore, borne);
      const after = minFraction(r.shareAfter, borne);
      if (compare(after, before) >= 0) continue;
      borne = after;
      const year = Math.max(source.firstYear, yearOf(r.reductionDate));
      if (year >= lastYear) continue;
      // f = (b' − c') / b' = (c'.d · b'.n − c'.n · b'.d) / (c'.d · b'.n), exact.
      const soldFraction = reduce(after.denominator * before.numerator - after.numerator * before.denominator, after.denominator * before.numerator);
      let foldedCents = 0n;
      for (const [k, cents] of [...own.entries()].filter(([k]) => k > year)) {
        const moved = divideHalfUp(cents * soldFraction.numerator, soldFraction.denominator);
        own.set(k, cents - moved);
        foldedCents += moved;
      }
      own.set(year, (own.get(year) ?? 0n) + foldedCents);
      reductions.push({ ...r, year, soldFraction, foldedCents });
    }
  }
  for (const [key, end] of endYears) {
    const own = parts.get(key);
    if (own === undefined) continue;
    let folded = 0n;
    for (const [k, cents] of [...own.entries()].filter(([k]) => k > end)) {
      folded += cents;
      own.delete(k);
    }
    own.set(end, (own.get(end) ?? 0n) + folded);
  }
  return { participants, parts, endYears, reductions };
}
