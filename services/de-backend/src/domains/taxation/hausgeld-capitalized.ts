import { moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import type { AnschaffungsnaheCheck } from './anschaffungsnahe.js';
import { yearOf } from './cash-timing.js';
import type { TaxListItem } from './classification.js';
import type { TaxClassification } from './tax-classification.js';
import { deriveItem, type Derived } from './tax-year-items.js';
import type { ViewFlag } from './tax-year-response.js';
import { NOT_OWNED, type ViewOwnership } from './tax-year-shares.js';
import type { TreatmentPart } from './treatment-parts.js';
import type { WegTaxMeaning, WegTaxMeaningFlag } from './weg-sources.js';

/**
 * A WEG statement cost line capitalised on the anschaffungsnahe check, in the tax-year view and the AfA (api-design.md
 * §58M "Amendment: the Hausgeld maintenance share above 15 %", VC-X-56, items 7–15; Entscheidung des Projektinhabers,
 * 2026-12-18 and 2026-12-20; D1–D4 of the tax research of 2026-12-18, mündlich bestätigt durch den Steuerberater, laut
 * Projektinhaber am 2026-12-18). Only a person's classification `MAINTENANCE`/`CAPITALIZED` on the check moves a figure
 * (open question 1): in the year of the statement's `periodFrom` (item 7, D2) the line `WEG_HAUSGELD` gains a negative
 * entry for the capitalised gross share, and `capitalized` gains the line as an item with the same per-owner parts on the
 * line's date (item 8, open question 3), so the Werbungskosten fall by exactly what `capitalized` gains. Derived on read;
 * nothing is stored. The other `WEG_HAUSGELD` entries are unchanged (D4).
 */

/** A cost line of a `CONFIRMED` statement of the PropertyReference whose current classification is `CAPITALIZED`. */
export interface CapitalizedCostLine {
  readonly statementId: string;
  readonly membershipId: string;
  readonly propertyReferenceId: string;
  readonly periodFrom: BusinessDate;
  readonly periodUntil: BusinessDate;
  readonly position: number;
  readonly account: string;
  /** The printed unit share, signed (a credit line negative). */
  readonly unitShare: Money;
  readonly classification: TaxClassification;
  /** §50's `LINE_SHARE_DIFFERS` of the line (the printed share against the key), `null` when they agree. */
  readonly lineShareDiffers: { readonly derived: Money; readonly printed: Money } | null;
}

/** VC-X-56 item 8: the informative flag of the reversal on `WEG_HAUSGELD`. */
export const HAUSGELD_SHARE_CAPITALIZED = 'HAUSGELD_SHARE_CAPITALIZED';
/** VC-X-56 item 10 (open question 8): open, per owner whose reversals exceed the Hausgeld deducted in the year. */
export const HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED = 'HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED';
/** VC-X-56 item 15 (open question 7): informative, on a year that has ended. */
export const ASSESSMENT_CHANGE_175_AO = 'ASSESSMENT_CHANGE_175_AO';

/** The capitalised gross part of a partially treated line (open question 5), signed as the line; `null` without parts. */
function capitalizedPartOf(line: CapitalizedCostLine): TreatmentPart | null {
  const part = (line.classification.treatmentParts ?? []).find((p) => p.treatment === 'CAPITALIZED');
  if (part === undefined) return null;
  return line.unitShare.isNegative() ? { ...part, amount: part.amount.negate() } : part;
}

/**
 * The line as a source of the view and of Depreciation's items (§59B): dated by its statement's `periodUntil` (the date
 * of the owners' parts), in the tax year of `periodFrom` (item 7), its amount the printed share (item 12, D3 „brutto“).
 */
export function costLineMeaning(line: CapitalizedCostLine): WegTaxMeaning {
  const c = line.classification;
  const taxYear = yearOf(line.periodFrom);
  const flags: WegTaxMeaningFlag[] =
    line.lineShareDiffers === null
      ? []
      : [{ code: 'LINE_SHARE_DIFFERS', details: { statementId: line.statementId, position: line.position, ...line.lineShareDiffers } }];
  return {
    sourceType: 'WEG_STATEMENT_COST_LINE',
    sourceId: line.statementId,
    sourcePosition: line.position,
    membershipId: line.membershipId,
    propertyReferenceId: line.propertyReferenceId,
    date: line.periodUntil,
    dateSource: 'STATEMENT_PERIOD_END',
    description: line.account,
    amount: line.unitShare,
    netAmount: c.netAmount,
    performance: c.performance,
    treatmentParts: c.treatmentParts ?? null,
    counts: true,
    notCountedReason: null,
    taxYear,
    attribution: { rule: null, proposedYear: taxYear, overridden: false },
    taxCategory: c.taxCategory,
    treatment: c.treatment,
    reviewState: c.reviewState,
    origin: 'CLASSIFICATION',
    rule: c.rule,
    treatmentRule: c.treatmentRule,
    classificationId: c.id,
    distribution: null,
    suggestion: null,
    flags,
  };
}

/** The reversal entry and the capitalised item of each line whose tax year is `year` (items 7–9), each pair with equal parts. */
export function costLineItems(lines: readonly CapitalizedCostLine[], year: number, ownerships: readonly ViewOwnership[]): Derived[] {
  return lines.flatMap((line): Derived[] => {
    const meaning = costLineMeaning(line);
    const source: TaxListItem = { ...meaning, yearAmount: meaning.amount };
    const item = deriveItem(source, year, ownerships, [], null, capitalizedPartOf(line));
    if (item === undefined || item.lineCents === null) return [];
    const reversed = new Map([...item.parts].map(([key, cents]) => [key, -cents]));
    const reversal: Derived = {
      source: { ...source, amount: moneyOfCents(-item.lineCents, line.unitShare.currency), flags: [] },
      placement: { place: 'LINE', section: 'WERBUNGSKOSTEN', line: 'WEG_HAUSGELD' },
      date: item.date,
      participants: item.participants,
      lineCents: -item.lineCents,
      parts: reversed,
      folded: null,
      flags: [
        {
          code: HAUSGELD_SHARE_CAPITALIZED,
          details: {
            acquisitionId: line.classification.anschaffungsnaheAcquisitionId,
            statementId: line.statementId,
            position: line.position,
            account: line.account,
          },
        },
      ],
      loanAllocation: null,
    };
    return [reversal, item];
  });
}

const isReversal = (d: Derived) => d.flags.some((f) => f.code === HAUSGELD_SHARE_CAPITALIZED);

/**
 * Item 10 (open question 8): per owner (or `NOT_OWNED`) of the level whose reversals in the year exceed the `WEG_HAUSGELD`
 * deducted before them, the open year flag; the reversal stands.
 */
export function reversalExceedsFlags(derived: readonly Derived[], participant: string | undefined, currency: string): ViewFlag[] {
  const hausgeld = derived.filter((d) => d.placement.place === 'LINE' && d.placement.line === 'WEG_HAUSGELD');
  const reversals = hausgeld.filter(isReversal);
  if (reversals.length === 0) return [];
  const keys = [...new Set(reversals.flatMap((d) => [...d.parts.keys()]))].filter((k) => participant === undefined || k === participant).sort();
  return keys.flatMap((key): ViewFlag[] => {
    const sum = (ds: readonly Derived[]) => ds.reduce((s, d) => s + (d.parts.get(key) ?? 0n), 0n);
    const deducted = sum(hausgeld.filter((d) => !isReversal(d)));
    const reversed = -sum(reversals);
    if (reversed <= deducted) return [];
    return [
      {
        code: HAUSGELD_REVERSAL_EXCEEDS_DEDUCTED,
        details: { ownerPartyId: key === NOT_OWNED ? null : key, deducted: moneyOfCents(deducted, currency), reversed: moneyOfCents(reversed, currency) },
      },
    ];
  });
}

/**
 * Item 15 (open question 7, D4): on a year `year` that has ended on `today`, per Acquisition whose check is above and
 * lists `year` in `affectedYears` (the suggested sources of the year), or is not above and has a source of the year still
 * capitalised on it (`ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE`): „Bescheid nach § 175 Abs. 1 S. 1 Nr. 2 AO zu ändern“. Informative.
 */
export function assessmentChangeFlags(checks: readonly AnschaffungsnaheCheck[], year: number, today: BusinessDate): ViewFlag[] {
  if (!(`${year}-12-31` < today)) return [];
  return checks.flatMap((c): ViewFlag[] => {
    const entries = [...c.sources, ...c.undetermined].filter((e) => e.taxYear === year);
    const above = c.status === 'ABOVE_THRESHOLD' && (c.affectedYears ?? []).includes(year);
    const chosen = above
      ? entries.filter((e) => e.suggestedTreatment === 'CAPITALIZED')
      : c.status === 'NOT_ABOVE_THRESHOLD'
        ? entries.filter((e) => e.flags.some((f) => f.code === 'ANSCHAFFUNGSNAHE_NO_LONGER_ABOVE'))
        : [];
    if (chosen.length === 0) return [];
    return [
      {
        code: ASSESSMENT_CHANGE_175_AO,
        details: {
          acquisitionId: c.acquisitionId,
          direction: above ? 'ABOVE' : 'NO_LONGER_ABOVE',
          sources: chosen.map((e) => ({ sourceType: e.sourceType, sourceId: e.sourceId, sourcePosition: e.sourcePosition })),
        },
      },
    ];
  });
}
