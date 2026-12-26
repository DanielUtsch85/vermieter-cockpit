import type { AcquisitionCostInputDto, AcquisitionPaymentInputDto, LandBuildingAllocationDto, LandBuildingAllocationInputDto } from '../api/acquisition-costs';
import { lines, MAX_NOTES, MAX_REFERENCE_LENGTH, MAX_REFERENCES, type DraftResult } from '../financing/loan-draft';
import { parseAmountInput } from '../transactions/split-amount';

/**
 * The forms of the area „Erwerbe“, code PR 2 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 7 and 8, decided
 * questions 1 and 5), as pure functions: the typed values in, the request body or the problems out. Only what one field
 * can know is checked. The cockpit adds nothing up (rule 8, mutation 4): land + building + parts = total is the backend's
 * `ALLOCATION_SUM_MISMATCH`, a payment's cap is its `PAYMENT_EXCEEDS_*`. Amounts go out as the API's decimal strings in the
 * Acquisition's currency.
 */

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const optionalText = (value: string) => (value.trim() === '' ? undefined : value.trim());
/** §58T: a deviation reason has at most 2000 characters (`MAX_DEVIATION_REASON_LENGTH`). */
export const MAX_DEVIATION_REASON = 2000;

export const COST_CATEGORIES = ['REAL_ESTATE_TRANSFER_TAX', 'NOTARY', 'LAND_REGISTRY', 'BROKER', 'FINANCING_RELATED', 'OTHER'] as const;
export const ALLOCATION_METHODS = ['PURCHASE_CONTRACT', 'BMF_TOOL', 'APPRAISAL', 'ADVISOR', 'OTHER'] as const;
export const COMPARISON_METHODS = ['BMF_TOOL', 'APPRAISAL', 'MARKET_VALUE', 'OTHER'] as const;
/** §27.3's review states; „Vorschlag“ is not one of them and is never offered (rule 8). */
export const REVIEW_STATES = ['UNREVIEWED', 'NEEDS_REVIEW', 'CONFIRMED', 'ADVISOR_CONFIRMED'] as const;

type SourceProblem = 'TOO_MANY_SOURCES' | 'SOURCE_TOO_LONG';

function sourceProblems(text: string): SourceProblem[] {
  const list = lines(text);
  return [
    ...(list.length > MAX_REFERENCES ? (['TOO_MANY_SOURCES'] as const) : []),
    ...(list.some((line) => line.length > MAX_REFERENCE_LENGTH) ? (['SOURCE_TOO_LONG'] as const) : []),
  ];
}

const positive = (text: string) => {
  const parsed = parseAmountInput(text);
  return parsed.ok && parsed.cents !== '0' ? parsed.amount : undefined;
};
const zeroOrMore = (text: string) => {
  const parsed = parseAmountInput(text);
  return parsed.ok ? parsed.amount : undefined;
};

/* ------------------------------------------------------------------ Kosten erfassen (§27.2) */

export type CostProblem = 'CATEGORY_MISSING' | 'AMOUNT_INVALID' | 'DATE_INVALID' | SourceProblem | 'NOTES_TOO_LONG';

export interface CostForm {
  readonly category: string;
  readonly amount: string;
  /** „Datum“ (`incurredDate`), optional. */
  readonly incurredDate: string;
  /** „Gegenpartei“, any status (rule 7), optional. */
  readonly counterpartyPartyId: string;
  readonly sourceReferences: string;
  readonly notes: string;
}

export const EMPTY_COST_FORM: CostForm = { category: '', amount: '', incurredDate: '', counterpartyPartyId: '', sourceReferences: '', notes: '' };

export function checkCost(form: CostForm, currency: string): DraftResult<AcquisitionCostInputDto, CostProblem> {
  const problems: CostProblem[] = [];
  if (!(COST_CATEGORIES as readonly string[]).includes(form.category)) problems.push('CATEGORY_MISSING');
  const amount = positive(form.amount);
  if (amount === undefined) problems.push('AMOUNT_INVALID');
  const date = form.incurredDate.trim();
  if (date !== '' && !isDate(date)) problems.push('DATE_INVALID');
  problems.push(...sourceProblems(form.sourceReferences));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || amount === undefined) return { ok: false, problems };
  const sources = lines(form.sourceReferences);
  const notes = optionalText(form.notes);
  return {
    ok: true,
    body: {
      category: form.category as AcquisitionCostInputDto['category'],
      amount: { amount, currency },
      ...(date === '' ? {} : { incurredDate: date }),
      ...(form.counterpartyPartyId === '' ? {} : { counterpartyPartyId: form.counterpartyPartyId }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === undefined ? {} : { notes }),
    },
  };
}

/* ------------------------------------------------------------------ Zahlung verknüpfen (§27.2, decided question 5) */

export type PaymentProblem = 'BOOKING_MISSING' | 'TARGET_MISSING' | 'AMOUNT_INVALID';

/** „Kaufpreis“ in the target choice: sent as `acquisitionCostId: null`. */
export const PRICE_TARGET = 'kaufpreis';

export interface PaymentForm {
  readonly transactionId: string;
  /** A cost's id or `PRICE_TARGET`. */
  readonly target: string;
  /** Prefilled with the booking's amount as sent, changeable; the backend caps it. */
  readonly amount: string;
}

export const EMPTY_PAYMENT_FORM: PaymentForm = { transactionId: '', target: '', amount: '' };

export function checkPayment(form: PaymentForm, currency: string): DraftResult<AcquisitionPaymentInputDto, PaymentProblem> {
  const problems: PaymentProblem[] = [];
  if (form.transactionId === '') problems.push('BOOKING_MISSING');
  if (form.target === '') problems.push('TARGET_MISSING');
  const amount = positive(form.amount);
  if (amount === undefined) problems.push('AMOUNT_INVALID');
  if (problems.length > 0 || amount === undefined) return { ok: false, problems };
  return {
    ok: true,
    body: { transactionId: form.transactionId, acquisitionCostId: form.target === PRICE_TARGET ? null : form.target, amount: { amount, currency } },
  };
}

/* ------------------------------------------------------------------ Neue Aufteilung erfassen (§27.3, §58T, question 1) */

export type AllocationProblem =
  | 'TOTAL_INVALID'
  | 'LAND_INVALID'
  | 'BUILDING_INVALID'
  | 'METHOD_MISSING'
  | 'REVIEW_STATE_MISSING'
  | 'DATE_INVALID'
  | 'COMPARISON_METHOD_MISSING'
  | 'COMPARISON_LAND_INVALID'
  | 'COMPARISON_BUILDING_INVALID'
  | 'COMPARISON_SOURCES_MISSING'
  | 'COMPARISON_TOO_MANY_SOURCES'
  | 'COMPARISON_SOURCE_TOO_LONG'
  | 'DEVIATION_REASON_TOO_LONG'
  | SourceProblem
  | 'NOTES_TOO_LONG';

export interface AllocationForm {
  readonly totalAllocableAmount: string;
  /** Land and building may be 0 (edge case 8: Erbbaurecht, no building). */
  readonly landAmount: string;
  readonly buildingAmount: string;
  readonly method: string;
  readonly reviewState: string;
  /** „gilt ab“: empty sends nothing and the backend applies the transfer date. */
  readonly effectiveDate: string;
  readonly advisorPartyId: string;
  readonly sourceReferences: string;
  readonly notes: string;
  /** „Vergleich“ is optional; the reason exists only with it. */
  readonly withComparison: boolean;
  readonly comparisonMethod: string;
  readonly comparisonLandValue: string;
  readonly comparisonBuildingValue: string;
  readonly comparisonSources: string;
  readonly deviationReason: string;
}

export const EMPTY_ALLOCATION_FORM: AllocationForm = {
  totalAllocableAmount: '',
  landAmount: '',
  buildingAmount: '',
  method: '',
  reviewState: 'UNREVIEWED',
  effectiveDate: '',
  advisorPartyId: '',
  sourceReferences: '',
  notes: '',
  withComparison: false,
  comparisonMethod: '',
  comparisonLandValue: '',
  comparisonBuildingValue: '',
  comparisonSources: '',
  deviationReason: '',
};

const oneOf = (values: readonly string[], value: string) => values.includes(value);

/**
 * The body of „Neue Aufteilung erfassen“: `supersedes` the current allocation's id (`null` for the first), and the current
 * allocation's movable parts carried over unchanged (decided question 1, variant B; mutation 12), never added, changed or
 * dropped here. Nothing is summed: the parts' amounts go out as the backend sent them.
 */
export function checkAllocation(
  form: AllocationForm,
  current: LandBuildingAllocationDto | null,
  currency: string,
): DraftResult<LandBuildingAllocationInputDto, AllocationProblem> {
  const problems: AllocationProblem[] = [];
  const total = positive(form.totalAllocableAmount);
  if (total === undefined) problems.push('TOTAL_INVALID');
  const land = zeroOrMore(form.landAmount);
  if (land === undefined) problems.push('LAND_INVALID');
  const building = zeroOrMore(form.buildingAmount);
  if (building === undefined) problems.push('BUILDING_INVALID');
  if (!oneOf(ALLOCATION_METHODS, form.method)) problems.push('METHOD_MISSING');
  if (!oneOf(REVIEW_STATES, form.reviewState)) problems.push('REVIEW_STATE_MISSING');
  const date = form.effectiveDate.trim();
  if (date !== '' && !isDate(date)) problems.push('DATE_INVALID');
  problems.push(...sourceProblems(form.sourceReferences));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  let comparison: LandBuildingAllocationInputDto['comparison'];
  let deviationReason: string | undefined;
  if (form.withComparison) {
    if (!oneOf(COMPARISON_METHODS, form.comparisonMethod)) problems.push('COMPARISON_METHOD_MISSING');
    const landValue = zeroOrMore(form.comparisonLandValue);
    if (landValue === undefined) problems.push('COMPARISON_LAND_INVALID');
    const buildingValue = zeroOrMore(form.comparisonBuildingValue);
    if (buildingValue === undefined) problems.push('COMPARISON_BUILDING_INVALID');
    const sources = lines(form.comparisonSources);
    if (sources.length === 0) problems.push('COMPARISON_SOURCES_MISSING');
    if (sources.length > MAX_REFERENCES) problems.push('COMPARISON_TOO_MANY_SOURCES');
    if (sources.some((line) => line.length > MAX_REFERENCE_LENGTH)) problems.push('COMPARISON_SOURCE_TOO_LONG');
    deviationReason = optionalText(form.deviationReason);
    if (deviationReason !== undefined && [...deviationReason].length > MAX_DEVIATION_REASON) problems.push('DEVIATION_REASON_TOO_LONG');
    if (landValue !== undefined && buildingValue !== undefined) {
      comparison = {
        method: form.comparisonMethod as (typeof COMPARISON_METHODS)[number],
        landValue: { amount: landValue, currency },
        buildingValue: { amount: buildingValue, currency },
        sourceReferences: [...sources],
      };
    }
  }
  if (problems.length > 0 || total === undefined || land === undefined || building === undefined) return { ok: false, problems };
  const sources = lines(form.sourceReferences);
  const notes = optionalText(form.notes);
  const movableParts = (current?.movableParts ?? []).map((part) => ({
    depreciationAssetId: part.depreciationAssetId,
    amount: { amount: part.amount.amount, currency: part.amount.currency },
    remainingUsefulLifeMonths: part.remainingUsefulLifeMonths,
    remainingUsefulLifeBasis: part.remainingUsefulLifeBasis,
  }));
  return {
    ok: true,
    body: {
      totalAllocableAmount: { amount: total, currency },
      landAmount: { amount: land, currency },
      buildingAmount: { amount: building, currency },
      method: form.method as (typeof ALLOCATION_METHODS)[number],
      reviewState: form.reviewState as (typeof REVIEW_STATES)[number],
      ...(date === '' ? {} : { effectiveDate: date }),
      ...(form.advisorPartyId === '' ? {} : { advisorPartyId: form.advisorPartyId }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === undefined ? {} : { notes }),
      supersedes: current?.allocationId ?? null,
      ...(comparison === undefined ? {} : { comparison }),
      ...(comparison === undefined || deviationReason === undefined ? {} : { deviationReason }),
      ...(movableParts.length === 0 ? {} : { movableParts }),
    },
  };
}
