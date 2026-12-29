import type { BusinessDate, Money, RuleRef } from '../../shared/index.js';
import type { Performance } from './performance.js';
import type { BeforeTransferCategory } from './rules/de-anschaffungsnahe.js';
import type { TreatmentPart } from './treatment-parts.js';
import type {
  AnschaffungsnaheExclusionReason,
  AnschaffungsnaheTreatment,
  CreateReviewState,
  SourceType,
  StoredReviewState,
  TaxCategory,
  Treatment,
} from './vocabulary.js';

/**
 * TaxClassification (data-model.md §36, api-design.md §55–§58A, phase-7-plan P7-D2, P7-D4): the stored interpretation
 * of a split, or of a retained deposit (VC-7-02), made when a user confirms or changes the default. It never changes its
 * source, the split's amount, category or Transaction, or the deposit (ADR-006). One current classification per
 * source; a change supersedes it.
 */

export type TaxClassificationId = string & { readonly __brand: 'TaxClassificationId' };

export interface TaxClassification {
  readonly id: TaxClassificationId;
  readonly mreRealmId: string;
  readonly sourceType: SourceType;
  readonly sourceId: string;
  readonly taxCategory: TaxCategory;
  readonly treatment: Treatment | null;
  readonly reviewState: StoredReviewState;
  readonly rule: RuleRef;
  readonly advisorPartyId: string | null;
  readonly notes: string | null;
  readonly sourceReferences: readonly string[];
  /** VC-7-02 (§58A): the tax year a split counts in, overriding the rule; `null` keeps the rule's year. */
  readonly taxYear: number | null;
  /** VC-7-02: the year a refund refunds (or a repayment repays, for information). */
  readonly refundOfYear: number | null;
  /** A `DEPOSIT_CLOSING`'s closing, as it was when classified; a later closing needs a new classification. */
  readonly depositClosing: { readonly closingDate: BusinessDate; readonly retainedAmount: Money } | null;
  /** VC-7-03 (§58B): the reserve line's or the use's `position` of a WEG source; `null` for a split or a deposit. */
  readonly sourcePosition: number | null;
  /** The withdrawal's unit share as classified (a confirmed statement never changes it). */
  readonly reserveWithdrawal: { readonly unitShare: Money } | null;
  /** The use as classified: a replace of the uses that changes it stops the classification counting. */
  readonly assessmentUse: { readonly date: BusinessDate; readonly unitShare: Money } | null;
  /**
   * VC-X-27 (§58M): a WEG statement cost line's printed unit share as classified (signed; a confirmed statement never
   * changes it). Absent or `null` for every other source. VC-X-56: `itemized`, the person's statement that the line's
   * measures are evidenced one by one (`false` before VC-X-56 and on `NOT_RELEVANT`).
   */
  readonly costLine?: { readonly unitShare: Money; readonly itemized: boolean } | null;
  /** The amount without VAT, for the anschaffungsnahe check only (P7-D6). */
  readonly netAmount: Money | null;
  /** Annually recurring maintenance: left out of the anschaffungsnahe check (A2). */
  readonly annuallyRecurring: boolean;
  /** The § 82b election: its years (2–5) and the user's confirmation that the building is mostly residential. */
  readonly distributionYears: number | null;
  readonly mostlyResidentialConfirmed: boolean | null;
  /** A capitalisation that follows the anschaffungsnahe check of this Acquisition. */
  readonly anschaffungsnaheAcquisitionId: string | null;
  /**
   * VC-X-138 Part 2 (§58B Amendment of 2026-12-27): how the anschaffungsnahe check takes this source (`COUNTS`,
   * `EXCLUDED`, `OPEN`), and with `EXCLUDED` its reason. Present only when stored; a row marked as an extension before
   * migration 0093 reads `EXCLUDED`/`EXTENSION`.
   */
  readonly anschaffungsnaheTreatment?: AnschaffungsnaheTreatment;
  readonly anschaffungsnaheExclusionReason?: AnschaffungsnaheExclusionReason;
  /** §59E: the construction-period record (Bauzeitzinsen) of an interest split classified `CAPITALIZED` or `DEDUCTIBLE`. */
  readonly constructionPeriodInterestId: string | null;
  /** §59F (VC-X-38): when the work was carried out; `null` when not stated (every classification before 0058). */
  readonly performance: Performance | null;
  /**
   * §59F (VC-X-38 Part 2, 239-2): the partial treatment of a source straddling the window, derived from the evidenced
   * points at the create: the part in the window `CAPITALIZED`, the rest `DEDUCTIBLE`, summing to the source's amount.
   * `null` (or absent) for every other classification; `treatment` is then `CAPITALIZED` with the anschaffungsnahe link.
   */
  readonly treatmentParts?: readonly TreatmentPart[] | null;
  /**
   * §58L (VC-X-40, L4): the interest period a Loan's interest split pays for, as the lender's statement states it; it
   * wins over the schedule's for the allocation only, never for the 10-day rule. Present only when recorded.
   */
  readonly interestPeriod?: { readonly from: BusinessDate; readonly until: BusinessDate } | null;
  /**
   * The second rule reference: `DE_82B_DISTRIBUTION` for an election, `DE_ANSCHAFFUNGSNAHE` for such a capitalisation,
   * `DE_CONSTRUCTION_PERIOD_INTEREST` for a classification naming a construction-period record (§59E).
   */
  readonly treatmentRule: RuleRef | null;
  readonly supersedes: string | null;
  readonly supersededBy: string | null;
  readonly supersededAt: Date | null;
  readonly createdAt: Date;
  readonly createdBy: string;
  readonly version: number;
}

/** What a create carries (§56, §58A). */
export interface NewTaxClassification {
  readonly mreRealmId: string;
  readonly sourceType: SourceType;
  readonly sourceId: string;
  readonly taxCategory: TaxCategory;
  readonly treatment: Treatment | null;
  readonly reviewState: CreateReviewState;
  readonly supersedes: string | null;
  readonly notes: string | null;
  readonly sourceReferences: readonly string[];
  /** Splits (§58A) and undated withdrawals (§58B) only; omitted means `null`. */
  readonly taxYear?: number | null;
  readonly refundOfYear?: number | null;
  /** VC-7-03 (§58B): the WEG sources' `position`; the fields below, each omitted meaning `null` (or `false`). */
  readonly sourcePosition?: number | null;
  readonly netAmount?: Money | null;
  readonly annuallyRecurring?: boolean;
  readonly distributionYears?: number | null;
  readonly mostlyResidentialConfirmed?: boolean | null;
  readonly anschaffungsnaheAcquisitionId?: string | null;
  /** VC-X-138 Part 2 (§58B Amendment of 2026-12-27): omitted means not stated (as `OPEN` in the check). */
  readonly anschaffungsnaheTreatment?: AnschaffungsnaheTreatment | null;
  /** Required with `EXCLUDED`, refused otherwise (the API's field rules). */
  readonly anschaffungsnaheExclusionReason?: AnschaffungsnaheExclusionReason | null;
  /** §59E: splits only; omitted means `null`. */
  readonly constructionPeriodInterestId?: string | null;
  /** §59F: omitted means `null`. */
  readonly performance?: Performance | null;
  /** §59F (VC-X-38 Part 2): the partial treatment asked for; DE derives its parts from the evidenced points. */
  readonly partialTreatment?: boolean;
  /** VC-X-156: the person's category of the part before the transfer; only with `partialTreatment`; omitted means open. */
  readonly beforeTransferCategory?: BeforeTransferCategory | null;
  /** VC-X-56 (§58M Amendment): a `MAINTENANCE` cost line's fact `itemized`; omitted means `false`. */
  readonly itemized?: boolean;
  /** §58L (VC-X-40): a Loan's `LOAN_INTEREST` split only; omitted means `null`. */
  readonly interestPeriod?: { readonly from: BusinessDate; readonly until: BusinessDate } | null;
}

/** The Acquisition a capitalisation following the check names, as a create reads it (without a lock, §58B). */
export interface AcquisitionFacts {
  readonly id: string;
  readonly propertyReferenceId: string;
  readonly status: string;
  /** §58K (VC-X-34): `economicTransferDate`, never the contract date; `null` without it. */
  readonly transferDate: BusinessDate | null;
}

/** Identity of a create for `Idempotency-Key` replays. */
export function classificationFingerprint(c: NewTaxClassification): string {
  const years = (c.taxYear ?? null) === null && (c.refundOfYear ?? null) === null ? [] : [c.taxYear ?? null, c.refundOfYear ?? null];
  const fields = [
    c.sourcePosition ?? null,
    c.netAmount?.amount ?? null,
    c.annuallyRecurring ?? false,
    c.distributionYears ?? null,
    c.mostlyResidentialConfirmed ?? null,
    c.anschaffungsnaheAcquisitionId ?? null,
  ];
  // VC-7-03's fields only when one is given (§58B): a body without them keeps the fingerprint of VC-7-02.
  const later = JSON.stringify(fields) === JSON.stringify([null, null, false, null, null, null]) ? [] : [{ vc703: fields }];
  // §59E's record only when given, so a key stored before VC-X-36 still replays.
  const record = (c.constructionPeriodInterestId ?? null) === null ? [] : [{ vcx36: c.constructionPeriodInterestId }];
  // §59F's performance only when given, so a key stored before VC-X-38 still replays.
  const p = c.performance ?? null;
  const performance = p === null ? [] : [{ vcx38: [p.from, p.until, p.progress.map((x) => [x.through, x.amount.amount]), p.progressEstimated] }];
  // VC-X-38 Part 2's partial treatment only when asked for, so a key stored before still replays.
  const partial = c.partialTreatment === true ? [{ vcx38p2: true }] : [];
  // VC-X-156's category only when given, so a key stored before still replays.
  const category = (c.beforeTransferCategory ?? null) === null ? [] : [{ vcx156: c.beforeTransferCategory }];
  // VC-X-56's itemised line only when stated, so a key stored before still replays.
  const itemized = c.itemized === true ? [{ vcx56: true }] : [];
  // VC-X-138's extension marker is `EXCLUDED`/`EXTENSION` now and keeps its part, so a key stored with the marker still
  // replays (Part 2, decided question 6); every other value its own, and none without the field.
  const treatment = c.anschaffungsnaheTreatment ?? null;
  const reason = c.anschaffungsnaheExclusionReason ?? null;
  const extension = treatment === null ? [] : treatment === 'EXCLUDED' && reason === 'EXTENSION' ? [{ vcx138: true }] : [{ vcx138p2: [treatment, reason] }];
  // §58L's interest period only when given, so a key stored before VC-X-40 still replays.
  const period = (c.interestPeriod ?? null) === null ? [] : [{ vcx40: [c.interestPeriod?.from, c.interestPeriod?.until] }];
  // VC-7-01's fingerprint unchanged without the years, so a key stored before VC-7-02 still replays.
  return JSON.stringify([
    c.sourceType,
    c.sourceId,
    c.taxCategory,
    c.treatment,
    c.reviewState,
    c.supersedes,
    c.notes,
    c.sourceReferences,
    ...years,
    ...later,
    ...record,
    ...performance,
    ...partial,
    ...category,
    ...itemized,
    ...extension,
    ...period,
  ]);
}
