import { addDays, centsOf, divideHalfUp, moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import { partInWindow, type Performance } from './performance.js';
import type { BeforeTransferCategory } from './rules/de-anschaffungsnahe.js';

/**
 * The partial treatment of a source straddling the anschaffungsnahe window (api-design.md §59F "As implemented (VC-X-38
 * Part 2)"; Entscheidung des Projektinhabers, 2026-11-02, 239-2; and "Amendment: work across the transfer date", VC-X-156,
 * Entscheidung des Projektinhabers, 2026-12-28, H1–H8, point 8, and 2026-12-29): one classification, its parts as the
 * parts of §59D.
 * - Across the window's end only (239-2): position 1 the part performed in the window `CAPITALIZED` on the check,
 *   position 2 the rest `DEDUCTIBLE`.
 * - Across the window's start (VC-X-156, „Teilung am Fristbeginn“, where the rule admits it): position 0 the part
 *   performed before the transfer (`BEFORE_TRANSFER`), with no treatment of DE's and an optional category of the person's;
 *   position 1 the part from the transfer on, with the classification's treatment (`CAPITALIZED` on the check, or
 *   `DEDUCTIBLE` without the link); across both edges and `CAPITALIZED`, position 2 the part after the window's end
 *   `DEDUCTIBLE`. A `DEDUCTIBLE` split has no end split (decided code question 2: the part after the end would be treated
 *   the same).
 * The amounts come from the evidenced progress points only: an estimated point is ignored (239-1), and nothing is spread by
 * calendar days. No cash correction: the source's amount, its cash year and its owners stay as they are.
 */

export interface TreatmentPart {
  /** 0 the part before the transfer (VC-X-156), 1 the part in the window (from the transfer on), 2 the rest after the window's end. */
  readonly position: 0 | 1 | 2;
  /** `null` exactly for position 0: DE gives the part before the transfer no treatment („ohne Vorgabe“). */
  readonly treatment: 'CAPITALIZED' | 'DEDUCTIBLE' | null;
  /** Of the source's amount (the split's amount, the withdrawal's or use's unit share), unsigned; > 0. */
  readonly amount: Money;
  /** Position 0 only: the category a person recorded (`null`: open); DE computes nothing from it. */
  readonly category?: BeforeTransferCategory | null;
}

/** Why the evidenced points do not determine a partial treatment (`422 ANSCHAFFUNGSNAHE_NOT_APPLICABLE`). */
export type PartialTreatmentRefusal =
  /**
   * The performance lies wholly in the window; or (VC-X-156) nothing was performed before the transfer (the point at the
   * day before is 0), or a `DEDUCTIBLE` split straddles only the window's end (decided code question 3).
   */
  | { readonly cause: 'NOT_STRADDLING' }
  /** The performance begins before the transfer date and the rule does not admit the start (a rule without VC-X-156). */
  | { readonly cause: 'STRADDLES_START' }
  /**
   * The evidenced points around an edge leave a part open (`lower` < `upper`); it is never estimated. `inWindow` bounds the
   * part in the window, `beforeTransfer` (VC-X-156) the part before the transfer, each on the amount used.
   */
  | {
      readonly cause: 'SPLIT_NOT_EVIDENCED';
      readonly lower: Money;
      readonly upper: Money;
      readonly beforeTransfer?: { readonly lower: Money; readonly upper: Money };
    };

/** How the parts are cut (from the rule and the classification). */
export interface PartialTreatmentMode {
  /** The classification's treatment: the treatment of the part from the transfer on. */
  readonly treatment: 'CAPITALIZED' | 'DEDUCTIBLE';
  /** The rule admits the window's start (`straddledEdge` `START_AND_END`, VC-X-156). */
  readonly admitsStart: boolean;
  /** The person's category of the part before the transfer (`null`: open). */
  readonly category: BeforeTransferCategory | null;
}

/**
 * The parts of `amount` for a performance straddling `window`, or why there are none. `amountUsed` is the amount the
 * points are stated in (`netAmount`, else the gross amount, §58B). A part is exact only where an evidenced point lies on
 * its edge: the window's last day `W`, and (VC-X-156) the day before the transfer `S − 1`. With a net amount the gross
 * part of an edge is `amount × part / amountUsed`, half-up to the cent (`grossWindowPart` `PRO_RATA_HALF_UP`), applied once
 * per edge in the order start, end; the last part is the remainder, so the parts sum to `amount` exactly (decided
 * question 4). Every part is > 0; a cut whose rounding would leave a part at 0 is refused as not evidenced.
 */
export function partialTreatmentParts(
  performance: Performance,
  amount: Money,
  amountUsed: Money,
  window: { readonly from: BusinessDate; readonly until: BusinessDate },
  mode: PartialTreatmentMode = { treatment: 'CAPITALIZED', admitsStart: false, category: null },
): { readonly parts: readonly TreatmentPart[] } | PartialTreatmentRefusal {
  if (performance.from >= window.from && performance.until <= window.until) return { cause: 'NOT_STRADDLING' };
  const used = centsOf(amountUsed);
  const gross = centsOf(amount);
  const currency = amount.currency;
  const money = (cents: bigint) => moneyOfCents(cents, currency);
  if (performance.from >= window.from) {
    // Across the end only: a DEDUCTIBLE split would change nothing (decided code question 3, NOT_STRADDLING).
    if (mode.treatment === 'DEDUCTIBLE') return { cause: 'NOT_STRADDLING' };
    const { lower, upper } = partInWindow(performance, used, window);
    if (lower !== upper || lower <= 0n || lower >= used) return { cause: 'SPLIT_NOT_EVIDENCED', lower: money(lower), upper: money(upper) };
    const capitalized = grossPartOf(gross, used, lower);
    return {
      parts: [
        { position: 1, treatment: 'CAPITALIZED', amount: money(capitalized) },
        { position: 2, treatment: 'DEDUCTIBLE', amount: money(gross - capitalized) },
      ],
    };
  }
  if (!mode.admitsStart) return { cause: 'STRADDLES_START' };
  // VC-X-156 rule 1: the part before the transfer, exact only with an evidenced point at S − 1.
  const before = partInWindow(performance, used, { from: performance.from, until: addDays(window.from, -1) });
  const inWindow = partInWindow(performance, used, window);
  if (before.lower !== before.upper) {
    return {
      cause: 'SPLIT_NOT_EVIDENCED',
      lower: money(inWindow.lower),
      upper: money(inWindow.upper),
      beforeTransfer: { lower: money(before.lower), upper: money(before.upper) },
    };
  }
  // Edge case: nothing performed before the transfer; the person corrects `performance.from`.
  if (before.lower <= 0n) return { cause: 'NOT_STRADDLING' };
  const beforeGross = grossPartOf(gross, used, before.lower);
  const part0: TreatmentPart = { position: 0, treatment: null, amount: money(beforeGross), category: mode.category };
  const notEvidenced = () => ({ cause: 'SPLIT_NOT_EVIDENCED' as const, lower: money(inWindow.lower), upper: money(inWindow.upper) });
  const acrossEnd = performance.until > window.until;
  if (!acrossEnd || mode.treatment === 'DEDUCTIBLE') {
    const rest = gross - beforeGross;
    if (rest <= 0n) return notEvidenced();
    return { parts: [part0, { position: 1, treatment: mode.treatment, amount: money(rest) }] };
  }
  // Across both edges, CAPITALIZED: the point at W is needed as today.
  if (inWindow.lower !== inWindow.upper || inWindow.lower <= 0n || before.lower + inWindow.lower >= used) return notEvidenced();
  const windowGross = grossPartOf(gross, used, inWindow.lower);
  const after = gross - beforeGross - windowGross;
  if (windowGross <= 0n || after <= 0n) return notEvidenced();
  return {
    parts: [part0, { position: 1, treatment: 'CAPITALIZED', amount: money(windowGross) }, { position: 2, treatment: 'DEDUCTIBLE', amount: money(after) }],
  };
}

/**
 * The gross part of `inUsedCents`, stated on the amount used (`grossWindowPart` `PRO_RATA_HALF_UP`): exact when the amount
 * used is the gross amount, else `gross × inUsed / used` half-up to the cent.
 */
export const grossPartOf = (grossCents: bigint, usedCents: bigint, inUsedCents: bigint): bigint =>
  usedCents === grossCents ? inUsedCents : divideHalfUp(grossCents * inUsedCents, usedCents);

/**
 * The parts as the API, the AuditRecord and the view show them; the part before the transfer (VC-X-156) additively
 * with `kind` `BEFORE_TRANSFER` and its `category`.
 */
export const treatmentPartsJson = (parts: readonly TreatmentPart[]) =>
  parts.map((p) =>
    p.position === 0
      ? { position: p.position, kind: 'BEFORE_TRANSFER', treatment: null, category: p.category ?? null, amount: p.amount.toJSON() }
      : { position: p.position, treatment: p.treatment, amount: p.amount.toJSON() },
  );

/** The amount of the part with `treatment`, or `undefined` (no partial treatment). */
export const partAmountOf = (parts: readonly TreatmentPart[] | null | undefined, treatment: 'CAPITALIZED' | 'DEDUCTIBLE'): Money | undefined =>
  parts?.find((p) => p.treatment === treatment)?.amount;

/** VC-X-156: the part before the transfer, or `undefined`. */
export const beforeTransferPartOf = (parts: readonly TreatmentPart[] | null | undefined): TreatmentPart | undefined => parts?.find((p) => p.position === 0);
