import { moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import type { CheckSource } from './anschaffungsnahe.js';
import { capitalisesCostLines, type HausgeldMaintenanceParameters } from './rules/de-anschaffungsnahe.js';

/**
 * Above 15 % with a cost line among the summed sources (api-design.md §58M "Amendment: the Hausgeld maintenance share
 * above 15 %", VC-X-56, items 4–6; Entscheidung des Projektinhabers, 2026-12-18 and 2026-12-20; D1, D3 of the tax
 * research of 2026-12-18, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18). With a rule
 * whose `aboveThreshold` capitalises cost lines, an itemised line performed wholly in the window is suggested
 * `CAPITALIZED`, and `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` holds only the lines not yet capitalised on this Acquisition,
 * each with its `cause`. A rule with `"NO_SUGGESTION_MANUAL_REVIEW"` keeps VC-X-27's behaviour: no suggestion, every
 * summed line open, no `cause`.
 */

type Range = { readonly from: BusinessDate; readonly until: BusinessDate };

/** Why a summed cost line still holds the check open (item 5). */
export type HausgeldLineCause = 'NOT_CLASSIFIED' | 'NOT_ITEMIZED' | 'STRADDLES_WINDOW';

/** A line of `HAUSGELD_MAINTENANCE_ANSCHAFFUNGSNAH`; `cause` only with a rule that capitalises cost lines. */
export interface HausgeldAboveLine {
  readonly statementId: string;
  readonly position: number;
  readonly inWindow: { readonly lower: Money; readonly upper: Money };
  readonly cause?: HausgeldLineCause;
}

const whollyIn = (s: CheckSource, window: Range) => s.performance !== null && s.performance.from >= window.from && s.performance.until <= window.until;

/** Item 4: a summed cost line is suggested `CAPITALIZED` when the rule capitalises lines, it is itemised and wholly in the window. */
export function costLineSuggested(s: CheckSource, window: Range, q: HausgeldMaintenanceParameters | undefined): boolean {
  return capitalisesCostLines(q) && s.costLine?.itemized === true && whollyIn(s, window);
}

/** Item 5: the line is capitalised on this check (with its link, as a split following the suggestion, §58B). */
const capitalisedOn = (s: CheckSource, acquisitionId: string) => s.treatment === 'CAPITALIZED' && s.anschaffungsnaheAcquisitionId === acquisitionId;

/**
 * The summed cost lines that hold `HAUSGELD_MAINTENANCE_ABOVE_THRESHOLD` (item 5) on a check `ABOVE_THRESHOLD`, in the
 * sources' order: every one under VC-X-27's rule; with VC-X-56's, those not capitalised on this Acquisition, with the
 * cause: not itemised first (it can never be capitalised, item 6), then across the window, else not yet followed.
 */
export function hausgeldAboveLines(
  summed: readonly { readonly s: CheckSource; readonly lower: bigint; readonly upper: bigint }[],
  acquisitionId: string,
  window: Range,
  q: HausgeldMaintenanceParameters | undefined,
): HausgeldAboveLine[] {
  const capitalises = capitalisesCostLines(q);
  return summed
    .filter((x) => x.s.costLine !== undefined && !(capitalises && capitalisedOn(x.s, acquisitionId)))
    .map((x) => {
      const line = {
        statementId: x.s.sourceId,
        position: x.s.sourcePosition as number,
        inWindow: { lower: moneyOfCents(x.lower), upper: moneyOfCents(x.upper) },
      };
      if (!capitalises) return line;
      const cause: HausgeldLineCause = x.s.costLine?.itemized !== true ? 'NOT_ITEMIZED' : whollyIn(x.s, window) ? 'NOT_CLASSIFIED' : 'STRADDLES_WINDOW';
      return { ...line, cause };
    });
}
