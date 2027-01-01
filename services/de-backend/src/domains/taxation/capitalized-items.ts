import { addDays, centsOf, moneyOfCents, type BusinessDate, type Money } from '../../shared/index.js';
import type { LoanAllocationSetView } from '../financing/index.js';
import type { TaxMeaning } from './classification.js';
import { STRICT_INTEREST_POLICY, interestReasonOf, type InterestFacts, type InterestReason } from './construction-period-interest.js';
import { borrowerReceivers } from './loan-letting-end.js';
import { participantsOn, placementOf, shareOut, signedCents, type ViewOwnership } from './tax-year-view.js';
import { beforeTransferPartOf, grossPartOf, partAmountOf } from './treatment-parts.js';
import type { ReviewState, TaxCategory, Treatment } from './vocabulary.js';
import type { WegTaxMeaning } from './weg-sources.js';

/**
 * The capitalised items of a PropertyReference (api-design.md §59B, P8-D2 (2), P8-D11): exactly the sources the
 * tax-year view places in `capitalized` (§58C), over every year, with the view's own signs and per-item parts. Only a
 * **classification** with `treatment` `CAPITALIZED` makes one: a default never does, and neither does the anschaffungsnahe
 * check's suggestion (§58B). Pure; Taxation does not know who reads it (Depreciation, through `infrastructure/`).
 */

/** A source as the repository derived it (§55, §58B), with its current classification's anschaffungsnahe link. */
export interface CapitalizedSourceInput {
  readonly meaning: TaxMeaning | WegTaxMeaning;
  readonly anschaffungsnaheAcquisitionId: string | null;
  /**
   * §59E: a Loan's interest split attributed to the PropertyReference by §58D and §58L (`loanInterestOf`: the sets over
   * its interest period, P's part by one `distribute` over the weights); absent or `null` for a split of the
   * PropertyReference. `set` is the one set covering the whole period; `null` when the period spans several sets (§58L
   * open question 9: no source, `SEVERAL_ALLOCATION_SETS`; 0055 stores one set per component). `borrowerPartyIds`: the
   * Loan's borrowers (§41.1); VC-X-148 (§59E "Amendment of 2026-12-28", rule 1): the owners' parts follow them as the
   * view's `capitalized` item does (`borrowerReceivers`). Absent: every owner receives a part (the rule before VC-X-148).
   */
  readonly loan?: {
    readonly loanId: string;
    readonly set: LoanAllocationSetView | null;
    readonly propertyCents: bigint;
    readonly borrowerPartyIds?: readonly string[];
  } | null;
  /** §59E: the conditions' facts of an interest split (`isInterestSplit`); absent or `null` for every other source. */
  readonly interest?: InterestFacts | null;
}

/** The Loan of a capitalised Loan interest source (§59E "The component"): the values of the view's `loanAllocation`. */
export interface CapitalizedSourceLoan {
  readonly loanId: string;
  readonly allocationSetId: string;
  /** P's share in the set, `"3/5"`. */
  readonly share: string;
  readonly propertyPart: Money;
}

export interface CapitalizedSource {
  /** VC-X-56: `WEG_STATEMENT_COST_LINE`, a cost line capitalised on the anschaffungsnahe check (a building's item only). */
  readonly sourceType: 'TRANSACTION_SPLIT' | 'WEG_RESERVE_WITHDRAWAL' | 'WEG_ASSESSMENT_USE' | 'WEG_STATEMENT_COST_LINE';
  readonly sourceId: string;
  readonly sourcePosition: number | null;
  readonly propertyReferenceId: string | null;
  /** The share date of the view (booking, withdrawal or use date) and its kind. */
  readonly date: BusinessDate;
  readonly dateSource: string;
  readonly taxYear: number;
  /** The signed amount in `capitalized` (§58C "Signs"): an `OUTFLOW`, a withdrawal or a use positive, a refund negative. */
  readonly lineAmount: Money;
  readonly netAmount: Money | null;
  readonly classificationId: string | null;
  readonly reviewState: ReviewState;
  readonly taxCategory: TaxCategory;
  readonly treatment: Treatment | null;
  readonly counts: boolean;
  readonly anschaffungsnaheAcquisitionId: string | null;
  /** §59E: the Loan of a Loan interest source (`null` for a split of the PropertyReference), and the record it names. */
  readonly loan: CapitalizedSourceLoan | null;
  readonly constructionPeriodInterestId: string | null;
  /** §59F (VC-X-38): the period of the work, which decides a building item's start; `null` without one. */
  readonly performance: { readonly from: BusinessDate; readonly until: BusinessDate } | null;
  /**
   * §59F (VC-X-110): the points of the performance on the amount used, whether estimated, and whether the source is
   * partially treated; `null` without points. Read by Depreciation only (a building's item across a year end).
   */
  readonly performanceProgress: {
    readonly points: readonly { readonly through: BusinessDate; readonly amount: Money }[];
    readonly estimated: boolean;
    readonly amountUsed: Money;
    readonly partial: boolean;
  } | null;
  /** §58C's per-item parts: the participants on the date (`NOT_OWNED` for the rest), by largest remainder. */
  readonly parts: readonly {
    readonly participant: string;
    readonly ownershipIds: readonly string[];
    readonly share: { readonly numerator: bigint; readonly denominator: bigint };
    readonly amount: Money;
  }[];
  readonly flags: readonly { readonly code: string; readonly details: Readonly<Record<string, unknown>> }[];
}

/**
 * §58L open question 9 (Entscheidung des Projektinhabers, 2026-11-04, L9): a capitalised Loan split whose interest period
 * spans more than one allocation set is no source (a recorded component holds one set, 0055).
 */
export const SEVERAL_ALLOCATION_SETS = 'SEVERAL_ALLOCATION_SETS';

/** An interest split classified `CAPITALIZED` that is no source of the PropertyReference, with the reason (§59E, §58L). */
export interface NotASource {
  readonly sourceId: string;
  readonly loanId: string | null;
  readonly reason: InterestReason | typeof SEVERAL_ALLOCATION_SETS;
}

/** Each counting source whose current classification places it in `capitalized`, in the input's order (§59B, §59E). */
export function capitalizedItemsOf(
  sources: readonly CapitalizedSourceInput[],
  ownerships: readonly ViewOwnership[],
  propertyReferenceId?: string,
): CapitalizedSource[] {
  return capitalizedSourcesOf(sources, ownerships, propertyReferenceId).items;
}

/**
 * The capitalised sources and, for the interest splits classified `CAPITALIZED` that fail §59E's conditions, the reasons.
 * A Loan's interest split enters with P's part (never the split's whole amount), on its booking date.
 */
export function capitalizedSourcesOf(
  sources: readonly CapitalizedSourceInput[],
  ownerships: readonly ViewOwnership[],
  propertyReferenceId?: string,
): { readonly items: CapitalizedSource[]; readonly notSources: NotASource[] } {
  const notSources: NotASource[] = [];
  const items = sources.flatMap(({ meaning, anschaffungsnaheAcquisitionId, loan = null, interest = null }): CapitalizedSource[] => {
    // A default (or a suggestion) never moves the basis: only the user's classification does (§58B, §59B).
    if (!meaning.counts || meaning.origin !== 'CLASSIFICATION') return [];
    const split = meaning.sourceType === 'TRANSACTION_SPLIT';
    const placement = placementOf({ taxCategory: meaning.taxCategory, treatment: meaning.treatment, refund: split ? meaning.refund : null });
    if (placement.place !== 'CAPITALIZED') return [];
    // §59E: interest is a source only with its conditions; a Loan's split only with P's part. A Loan's split is always
    // interest: read without its facts, it is held as without a record, never a source on a guess.
    const facts: InterestFacts | null =
      interest ??
      (loan === null || !split
        ? null
        : {
            splitId: meaning.sourceId,
            loanId: loan.loanId,
            bookingDate: meaning.bookingDate,
            amountCents: 0n,
            transactionInterestCents: 0n,
            constructionPeriodInterestId: null,
            record: null,
            policy: STRICT_INTEREST_POLICY,
          });
    if (facts !== null) {
      const reason = interestReasonOf(facts, propertyReferenceId ?? meaning.propertyReferenceId ?? '');
      if (reason !== null) {
        notSources.push({ sourceId: meaning.sourceId, loanId: loan?.loanId ?? null, reason });
        return [];
      }
    }
    if (loan !== null && loan.set === null) {
      notSources.push({ sourceId: meaning.sourceId, loanId: loan.loanId, reason: SEVERAL_ALLOCATION_SETS });
      return [];
    }
    const date = split ? meaning.bookingDate : meaning.date;
    // §59F (VC-X-38 Part 2): a partially treated source enters with its part in the window only (the rest is deductible).
    const amount =
      loan === null ? (partAmountOf(meaning.treatmentParts, 'CAPITALIZED') ?? meaning.amount) : moneyOfCents(loan.propertyCents, meaning.amount.currency);
    const lineCents = signedCents({ amount, direction: split ? meaning.direction : null, taxCategory: meaning.taxCategory }, placement);
    // VC-X-148 (§59E "Amendment of 2026-12-28", rules 1–4, decided 2026-12-28): a Loan source's owners' part goes to the
    // owners among the Loan's borrowers, by the view's own function, so view and component agree to the cent; without a
    // borrower among the owners, to `NOT_OWNED` (`CAPITALIZED_ITEM_NOT_OWNED` on the component). A PropertyReference's own
    // split has no borrowers and keeps §58C's parts. The share date stays the booking date (rule 5).
    const onDate = participantsOn(ownerships, date);
    const participants = loan?.borrowerPartyIds === undefined ? onDate : borrowerReceivers(onDate, loan.borrowerPartyIds).receivers;
    const parts = shareOut(lineCents, participants);
    const entry = loan?.set?.allocations.find((a) => a.propertyReferenceId === propertyReferenceId);
    // A Loan source reaches P only through P's entry of the covering set (§58D's ATTRIBUTED): anything else is a bug.
    if (loan !== null && entry === undefined) throw new Error(`Loan interest split ${meaning.sourceId}: the set ${loan.set?.id} names no entry for P`);
    return [
      {
        sourceType: meaning.sourceType,
        sourceId: meaning.sourceId,
        sourcePosition: split ? null : meaning.sourcePosition,
        propertyReferenceId: meaning.propertyReferenceId,
        date,
        dateSource: split ? 'BOOKING' : meaning.dateSource,
        taxYear: meaning.taxYear,
        lineAmount: moneyOfCents(lineCents, meaning.amount.currency),
        netAmount: meaning.netAmount,
        classificationId: meaning.classificationId,
        reviewState: meaning.reviewState,
        taxCategory: meaning.taxCategory,
        treatment: meaning.treatment,
        counts: meaning.counts,
        anschaffungsnaheAcquisitionId,
        loan:
          loan === null || loan.set === null || entry === undefined
            ? null
            : {
                loanId: loan.loanId,
                allocationSetId: loan.set.id,
                share: `${entry.share.numerator}/${entry.share.denominator}`,
                propertyPart: moneyOfCents(loan.propertyCents, meaning.amount.currency),
              },
        constructionPeriodInterestId: interest?.constructionPeriodInterestId ?? null,
        ...capitalizedPerformanceOf(meaning),
        parts: participants.map((p) => ({
          participant: p.key,
          ownershipIds: p.ownershipIds,
          share: p.share,
          amount: moneyOfCents(parts.get(p.key) ?? 0n, meaning.amount.currency),
        })),
        flags: meaning.flags.map((f) => ({ code: f.code, details: f.details as Readonly<Record<string, unknown>> })),
      },
    ];
  });
  return { items, notSources };
}

/**
 * §59F (VC-X-110, open question 8, decided 2026-12-20): the period and points of the capitalised work. A partially
 * treated source (VC-X-38 Part 2) across a year end is normalised to its capitalised part, the work up to the window's
 * end `W`: the period `from … W`, the points up to `W`, and the amount used `amount(W)`, so `cₖ = amount(Dₖ) / amount(W)`
 * and only the year ends before `W` are required. `W` is the evidenced point the capitalised part was derived from (the
 * only point whose gross part is that part, `grossPartOf`; the points ascend strictly and the amount used is at most the
 * gross amount). Without it the source keeps `partial` (not computable, item 13). A split at the transfer date (a part
 * 0, VC-X-156) is normalised to its stretch from `S` instead (VC-X-163, `stretchFromTransferOf`). A source within one
 * calendar year, or without a partial treatment, keeps its whole period and points.
 */
export function capitalizedPerformanceOf(meaning: CapitalizedSourceInput['meaning']): Pick<CapitalizedSource, 'performance' | 'performanceProgress'> {
  const p = meaning.performance;
  if (p === null) return { performance: null, performanceProgress: null };
  const whole = { performance: { from: p.from, until: p.until }, performanceProgress: performanceProgressOf(meaning) };
  const capitalized = partAmountOf(meaning.treatmentParts, 'CAPITALIZED');
  if (capitalized === undefined || p.from.slice(0, 4) === p.until.slice(0, 4) || p.progressEstimated === true) return whole;
  const gross = centsOf(meaning.amount);
  const used = centsOf(meaning.netAmount ?? meaning.amount);
  // VC-X-163: a split at the transfer date (a part 0) is normalised to the stretch from `S` (its capitalised part starts
  // at `S`, not at `from`); `W` is then read on the difference to `amount(S − 1)`, so no point is read as `W` by chance.
  const before = beforeTransferPartOf(meaning.treatmentParts);
  if (before !== undefined) return stretchFromTransferOf(meaning, p, gross, used, before.amount, capitalized) ?? whole;
  const atW = p.progress.filter((x) => grossPartOf(gross, used, centsOf(x.amount)) === centsOf(capitalized));
  const w = atW.length === 1 ? atW[0] : undefined;
  if (w === undefined) return whole;
  const points = p.progress.filter((x) => x.through <= w.through).map((x) => ({ through: x.through, amount: x.amount }));
  return {
    performance: { from: p.from, until: w.through },
    performanceProgress: { points, estimated: false, amountUsed: w.amount, partial: false },
  };
}

/**
 * §59F "Amendment: a work across a year end with a part before the transfer" (VC-X-163; Entscheidung des
 * Projektinhabers, 2027-01-01, questions 1–10 as proposed): a split at the transfer date `S` (VC-X-156, parts 0 and 1, and
 * 2 across both edges) reaches Depreciation normalised to its capitalised stretch `S … E` (rule items 1–3, 7): `S − 1` is
 * the one evidenced point whose gross part is part 0; `E` is `W` (across both edges: the one later point whose gross part
 * of `amount(W) − amount(S − 1)` is part 1), else `performance.until`. The period `S … E`, the points after `S − 1` up
 * to `E` with `amount(S − 1)` subtracted, and `amount(E) − amount(S − 1)` as the amount used, so `yearPlanOf` gives
 * `cₖ = (amount(Dₖ) − amount(S − 1)) / (amount(E) − amount(S − 1))` and requires exactly the year ends `S ≤ Dₖ < E`
 * (item 4); with `S` and `E` in one calendar year an item of that year completed at `E` (item 5). Without a match
 * (question 3) `undefined`: the caller keeps the whole performance and `partial` (not computable, as before).
 */
function stretchFromTransferOf(
  meaning: CapitalizedSourceInput['meaning'],
  p: NonNullable<CapitalizedSourceInput['meaning']['performance']>,
  gross: bigint,
  used: bigint,
  part0: Money,
  part1: Money,
): Pick<CapitalizedSource, 'performance' | 'performanceProgress'> | undefined {
  const atS1 = p.progress.filter((x) => grossPartOf(gross, used, centsOf(x.amount)) === centsOf(part0));
  const s1 = atS1.length === 1 ? atS1[0] : undefined;
  if (s1 === undefined) return undefined;
  const s1Cents = centsOf(s1.amount);
  const later = p.progress.filter((x) => x.through > s1.through);
  let end: { readonly through: BusinessDate; readonly cents: bigint };
  if (meaning.treatmentParts?.some((x) => x.position === 2) === true) {
    const atW = later.filter((x) => grossPartOf(gross, used, centsOf(x.amount) - s1Cents) === centsOf(part1));
    const w = atW.length === 1 ? atW[0] : undefined;
    if (w === undefined) return undefined;
    end = { through: w.through, cents: centsOf(w.amount) };
  } else {
    end = { through: p.until, cents: used };
  }
  if (end.cents - s1Cents <= 0n) return undefined;
  const currency = meaning.amount.currency;
  const points = later
    .filter((x) => x.through <= end.through)
    .map((x) => ({ through: x.through, amount: moneyOfCents(centsOf(x.amount) - s1Cents, currency) }));
  return {
    performance: { from: addDays(s1.through, 1), until: end.through },
    performanceProgress: { points, estimated: false, amountUsed: moneyOfCents(end.cents - s1Cents, currency), partial: false },
  };
}

/**
 * §59F (VC-X-110): a source's points as Depreciation reads them: on the amount used (`netAmount`, else the source's
 * amount, as the check records them, §58B), `null` without points.
 */
export function performanceProgressOf(meaning: CapitalizedSourceInput['meaning']): CapitalizedSource['performanceProgress'] {
  const p = meaning.performance;
  if (p === null || p.progress.length === 0) return null;
  return {
    points: p.progress.map((x) => ({ through: x.through, amount: x.amount })),
    estimated: p.progressEstimated === true,
    amountUsed: meaning.netAmount ?? meaning.amount,
    partial: partAmountOf(meaning.treatmentParts, 'CAPITALIZED') !== undefined,
  };
}
