import { divideHalfUp, moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import { ZERO, add, cmp, monthLabel, mul, yearOfDate, yearOfMonth } from './exact.js';
import type { Part, Work } from './purchase-work.js';
import type { ShorterUsefulLifeParameters } from './rules/de-afa-building-linear.js';
import type { Flag } from './schedule-model.js';
import { isFullRelease } from './released-key.js';
import { switchPlanOf } from './shorter-life.js';

/**
 * §59I "Amendment: the release confirms the three values" (VC-X-111; Entscheidung des Projektinhabers, 2026-12-20, open
 * questions 1–6 as proposed): the release of a late entry confirms the switch month `S`, each owner's residual value
 * `R_i = b_i − round(b_i · C_i(S − 1))` and the last month `L` exactly as §59I computes them. The schedule shows them
 * (`shorterUsefulLifeRelease`, before and after the release), the release sends them back (`confirmedRelease`), DE
 * compares them per part to the cent and stores them with the entry, and a later difference ends the release
 * (`SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED`). Nothing here moves `S`, `L`, `R_i` or a yearly figure.
 *
 * §59I "Amendment: the release also confirms the forecast for the switch year" (VC-X-154; Entscheidung des
 * Projektinhabers, 2026-12-29, #687 questions 1–6 as proposed): the block shows the switch year `year(S)`, the text names
 * the forecast for it, the release confirms it (`confirmedRelease.switchYearForecast`, only `true`) and it is stored with
 * the released months. A release stored without it (before this amendment) reads as not released. DE does not compute
 * or check the forecast; no computation changes („kein Rechenwechsel“).
 */

/** One part's residual value at the switch: `OWNER:{partyId}` (or `NOT_OWNED` with `ownerPartyId` `null`). */
export interface ReleaseValue {
  readonly partKey: string;
  readonly ownerPartyId: string | null;
  readonly amount: Money;
}

/** The three values a release confirmed, stored with an `ADVISOR_CONFIRMED` entry (migration 0084); months as `YYYY-MM`. */
export interface ReleasedValues {
  readonly switchMonth: string;
  readonly lastMonth: string;
  readonly residualValues: readonly ReleaseValue[];
  /**
   * VC-X-154 (migration 0095): the fourth statement, the forecast for the switch year, confirmed with the three values.
   * `false` for a release stored before the amendment (no backfill): such an entry reads as not released.
   */
  readonly switchYearForecast: boolean;
}

/** What a release sends (rule 3): the values of the schedule's block as DE showed them, copied, never typed. */
export interface ConfirmedRelease {
  readonly switchMonth: string;
  readonly lastMonth: string;
  readonly residualValues: readonly { readonly partKey: string; readonly amount: Money }[];
  /** VC-X-154 rule 3: the forecast for the switch year confirmed; required, only `true` (the DTO refuses anything else). */
  readonly switchYearForecast: true;
}

export type ReleaseState = 'NOT_RELEASED' | 'RELEASED' | 'VALUES_CHANGED';

/** The block of rule 1, without its text (`releaseText` adds it with the owners' names). */
export interface ReleaseBlock {
  readonly acquisitionId: string;
  readonly valuationDate: BusinessDate;
  /** `null` while the first open year is missing (`S` is not known then). */
  readonly switchMonth: string | null;
  /** VC-X-154 rule 1: the switch year `year(S)`; `null` wherever `switchMonth` is `null`. */
  readonly switchYear: number | null;
  /** `L = B + 12·n − 1`; it does not depend on the first open year. */
  readonly lastMonth: string;
  readonly firstOpenYear: number | null;
  /** In `partKey` order; `null` without `S`, when `S > L`, or when a part's basis or months are not known. */
  readonly residualValues: readonly ReleaseValue[] | null;
  /** Whether the stored values of the release are the computed ones. */
  readonly state: ReleaseState;
  /** `S > L` (`SHORTER_USEFUL_LIFE_ENDED_BEFORE_OPEN_YEAR`): no residual value is left to confirm. */
  readonly endedBeforeOpenYear: boolean;
}

/** §59I amendment (VC-X-155, rule 7): where the entry sheet is and the SHA-256 its route would answer now. */
export interface EntrySheetRef {
  readonly path: string;
  readonly sha256: string;
  readonly version: number;
}

/** The block as the schedule shows it (`GET …/schedule`, rule 2's text included). */
export interface ReleaseBlockView extends Omit<ReleaseBlock, 'endedBeforeOpenYear'> {
  readonly text: string;
  /** VC-X-155 rule 7: set by the read (`withEntrySheets`); `null` where the sheet is not applicable. */
  readonly entrySheet?: EntrySheetRef | null;
}

export const CONFIRMED_VALUES = 'SWITCH_MONTH_RESIDUAL_PER_OWNER_LAST_MONTH_SWITCH_YEAR_FORECAST';

/** `R_i` of one part at `S`: `b_i − round(b_i · C_i(S − 1))` from the walked months; 0 for a part no longer held at `S`. */
function residualOf(w: Pick<Work, 'firstMonth' | 'monthly' | 'bandMonthly'>, p: Part, switchMonth: number): bigint | null {
  if (p.basisCents === null || p.fractionAt === null || w.firstMonth === null) return null;
  // Not held at `S` (`heldAtSwitch` NONE; not imported, `residual-value.ts` reads this module).
  if (cmp(p.fractionAt(switchMonth), ZERO) === 0) return 0n;
  // §59K (VC-X-160): an owner whose declared AfA matched the band-rate series follows it (`monthsOf`, not imported:
  // `purchase-tenure.ts` reads this module); `R_i = b_i − declaredAfa_i` either way.
  const monthly = p.closedSeries?.matched === 'BAND' && w.bandMonthly !== null ? w.bandMonthly : w.monthly;
  let cumulative = ZERO;
  for (let m = w.firstMonth; m < switchMonth; m++) cumulative = add(cumulative, mul(p.fractionAt(m), monthly.get(m) ?? ZERO));
  const b = p.basisCents;
  return b === 0n ? 0n : b - divideHalfUp(b * cumulative.n, cumulative.d);
}

/**
 * The block of a purchase component with a late entry (rule 1), whatever the entry's review state: it is what the
 * advisor's statement is compared with before the release. `null` for a `FROM_START` entry, an entry not judged (no
 * Stichtag, a Stichtag before the contract year, no start) and under a rule without `confirmedValues`.
 */
export function releaseBlockOf(w: Work, parameters: ShorterUsefulLifeParameters | undefined): ReleaseBlock | null {
  const entry = w.entry;
  const valuationDate = entry?.evidence.valuationDate ?? null;
  if (entry === undefined || valuationDate === null || parameters === undefined || w.firstMonth === null) return null;
  if (parameters.lateEvidenceRelease.confirmedValues !== CONFIRMED_VALUES) return null;
  if (yearOfDate(valuationDate) < yearOfDate(w.acquisition.contractDate)) return null;
  const plan = switchPlanOf({
    firstMonth: w.firstMonth,
    valuationDate,
    evidenceDate: entry.evidence.date,
    firstOpenYear: entry.firstOpenYear,
    usefulLifeYears: entry.usefulLifeYears,
    parameters,
  });
  if (plan.kind === 'FROM_START') return null;
  const known = !plan.firstOpenYearMissing;
  const endedBeforeOpenYear = plan.switchMonth > plan.lastMonth;
  let residualValues: ReleaseValue[] | null = null;
  if (known && !endedBeforeOpenYear && w.lastMonth !== null && w.parts.length > 0) {
    const currency = w.cost.basisAmount?.currency ?? 'EUR';
    const values = w.parts.map((p) => ({ p, cents: residualOf(w, p, plan.switchMonth) }));
    residualValues = values.some((v) => v.cents === null)
      ? null
      : values
          .map(({ p, cents }) => ({ partKey: `OWNER:${p.ownerPartyId}`, ownerPartyId: p.ownerPartyId, amount: moneyOfCents(cents as bigint, currency) }))
          .sort((x, y) => (x.partKey < y.partKey ? -1 : x.partKey > y.partKey ? 1 : 0));
  }
  const computed = {
    switchMonth: known ? monthLabel(plan.switchMonth) : null,
    switchYear: known ? yearOfMonth(plan.switchMonth) : null,
    lastMonth: monthLabel(plan.lastMonth),
    residualValues,
  };
  // VC-X-154 rule 4: a release stored without the forecast for the switch year reads as not released.
  const released = entry.reviewState === 'ADVISOR_CONFIRMED' && isFullRelease(entry.releasedValues) ? entry.releasedValues : null;
  const state: ReleaseState = released === null ? 'NOT_RELEASED' : sameValues(released, computed) ? 'RELEASED' : 'VALUES_CHANGED';
  return { acquisitionId: entry.acquisitionId, valuationDate, firstOpenYear: entry.firstOpenYear, ...computed, state, endedBeforeOpenYear };
}

type Values = {
  readonly switchMonth: string | null;
  readonly lastMonth: string;
  readonly residualValues: readonly { readonly partKey: string; readonly amount: Money }[] | null;
};

/** Equal exactly (rule 3, edge case 8): the months, and per part the amount to the cent; no tolerance, never the sum. */
export function sameValues(a: Values, b: Values): boolean {
  if (a.switchMonth === null || a.switchMonth !== b.switchMonth || a.lastMonth !== b.lastMonth) return false;
  const x = a.residualValues;
  const y = b.residualValues;
  if (x === null || y === null || x.length !== y.length) return false;
  // Each part once on both sides: with a part sent twice, another part would never be confirmed (review of #538).
  if (new Set(x.map((v) => v.partKey)).size !== x.length || new Set(y.map((v) => v.partKey)).size !== y.length) return false;
  return x.every((v) => {
    const other = y.filter((w) => w.partKey === v.partKey);
    return other.length === 1 && (other[0] as { amount: Money }).amount.equals(v.amount);
  });
}

/** The values as the API and the reasons show them (`amount` as `{ amount, currency }`). */
export const valuesJson = (v: {
  readonly switchMonth: string | null;
  readonly lastMonth: string;
  readonly residualValues: readonly ReleaseValue[] | null;
}) => ({
  switchMonth: v.switchMonth,
  lastMonth: v.lastMonth,
  residualValues:
    v.residualValues === null ? null : v.residualValues.map((r) => ({ partKey: r.partKey, ownerPartyId: r.ownerPartyId, amount: r.amount.toJSON() })),
});

/** Rule 4: an `ADVISOR_CONFIRMED` entry whose stored values differ from the computed ones, as an owner's open reason. */
export function valuesChangedReason(block: ReleaseBlock | null, released: ReleasedValues | null | undefined): Flag | null {
  if (block === null || block.state !== 'VALUES_CHANGED' || released === null || released === undefined) return null;
  return {
    code: 'SHORTER_USEFUL_LIFE_RELEASE_VALUES_CHANGED',
    details: { acquisitionId: block.acquisitionId, released: valuesJson(released), computed: valuesJson(block) },
  };
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** `2024-07` → „Juli 2024“. */
export const germanMonth = (label: string) => `${MONTHS[Number(label.slice(5, 7)) - 1]} ${label.slice(0, 4)}`;

/** `2024-07-01` → „01.07.2024“. */
export const germanDate = (date: BusinessDate) => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;

/** 27300000 cents → „273.000,00 €“. */
export function germanAmount(money: Money): string {
  const [whole = '0', fraction = '00'] = money.amount.replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${money.isNegative() ? '-' : ''}${grouped},${fraction.padEnd(2, '0')} €`;
}

/**
 * Rule 2's text (German, fixed, the values inserted; one line per owner, „nicht zugeordnet“ for a part without owner).
 * Where `S` or `R_i` is not known the text says what is missing instead of a value. Names and amounts are the user's own
 * data and never appear in logs.
 */
export function releaseText(block: ReleaseBlock, nameOf: (partyId: string) => string | undefined): string {
  const head = `Freigabe der kürzeren Nutzungsdauer laut Gutachten zum Stichtag ${germanDate(block.valuationDate)}`;
  const last = germanMonth(block.lastMonth);
  if (block.switchMonth === null) {
    return `${head}: DE rechnet mit letztem Monat ${last}; Umstellungsmonat und Restwert je Eigentümer stehen erst mit dem ersten offenen Jahr fest, das in der Freigabe fehlt. Freigeben erst, wenn das erste offene Jahr erfasst ist und die Kanzlei die dann angezeigten Werte bestätigt.`;
  }
  const open = `erstes offenes Jahr ${block.firstOpenYear ?? ''} (Angabe der Freigabe, von DE nicht geprüft)`;
  if (block.endedBeforeOpenYear) {
    return `${head}: Die Restnutzungsdauer endet mit ${last} vor dem Umstellungsmonat ${germanMonth(block.switchMonth)}; ${open}. Es bleibt kein Restwert zu verteilen und kein Wert zu bestätigen.`;
  }
  if (block.residualValues === null) {
    return `${head}: DE rechnet mit Umstellung ab ${germanMonth(block.switchMonth)} und letztem Monat ${last}; ${open}. Den Restwert je Eigentümer kann DE noch nicht berechnen (siehe Gründe der Komponente); freigeben erst, wenn er angezeigt wird.`;
  }
  const owners = block.residualValues
    .map((r) => `${r.ownerPartyId === null ? 'nicht zugeordnet' : (nameOf(r.ownerPartyId) ?? 'Partei ohne Namen')}: ${germanAmount(r.amount)}`)
    .join('\n');
  // VC-X-154 rule 2: the forecast for the switch year after the last month, before the first open year.
  const forecast = forecastStatement(block.switchYear, block.lastMonth);
  return `${head}: DE rechnet mit Umstellung ab ${germanMonth(block.switchMonth)}, Restwert zum Umstellungsmonat ${owners} und letztem Monat ${last}; ${forecast}; ${open}. Freigeben nur, wenn die Kanzlei genau diese Werte und die Prognose für das Wechseljahr bestätigt. Weicht ihre Aussage ab, kann der Eintrag in DE nicht freigegeben werden.`;
}

/** VC-X-154 rule 2's forecast part (also the entry sheet's line, VC-X-155 rule 3.7). */
export function forecastStatement(switchYear: number | null, lastMonth: string): string {
  const y = switchYear ?? '';
  return `Prognose für das Wechseljahr ${y}: Die Restnutzungsdauer ab dem Stichtag trägt unter Einschluss der Änderungen bis ${y} die Monate bis ${germanMonth(lastMonth)} (Aussage der Kanzlei, von DE nicht geprüft)`;
}

/** The block with its text, as the schedule's component carries it. */
export function releaseView(block: ReleaseBlock | null, nameOf: (partyId: string) => string | undefined): ReleaseBlockView | null {
  if (block === null) return null;
  const { endedBeforeOpenYear, ...shown } = block;
  void endedBeforeOpenYear;
  return { ...shown, text: releaseText(block, nameOf) };
}
