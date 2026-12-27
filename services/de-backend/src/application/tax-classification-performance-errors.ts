import type { CreateRefusal } from '../domains/taxation/index.js';
import type { BusinessDate, Money } from '../shared/index.js';

/** The refusals of a classification's period of performance (api-design.md §59F "API", VC-X-38). */

/** A split that is interest by §59E's list takes no performance (→ 400 NOT_ALLOWED at `performance`). */
export class PerformanceNotAllowedError extends Error {
  override readonly name = 'PerformanceNotAllowedError';

  constructor() {
    super('performance is not allowed on interest');
  }
}

/** A point not below the amount used (→ 422 PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT). */
export class PerformanceProgressExceedsAmountError extends Error {
  override readonly name = 'PerformanceProgressExceedsAmountError';

  constructor(
    readonly amountUsed: Money,
    readonly amount: Money,
  ) {
    super(`A point of ${amount.amount} is not below the amount used ${amountUsed.amount}`);
  }
}

/** Points without a source reference (→ 422 PERFORMANCE_EVIDENCE_REQUIRED, the owner's decision of 2026-11-02). */
export class PerformanceEvidenceRequiredError extends Error {
  override readonly name = 'PerformanceEvidenceRequiredError';

  constructor() {
    super('Points of performance need at least one source reference as evidence');
  }
}

/** VC-X-56 (§58M Amendment, D3): `itemized: true` without a source reference (→ 422 ITEMIZED_EVIDENCE_REQUIRED). */
export class ItemizedEvidenceRequiredError extends Error {
  override readonly name = 'ItemizedEvidenceRequiredError';

  constructor() {
    super('An itemised cost line needs at least one source reference as evidence');
  }
}

/**
 * VC-X-138 Part 2 (§58B Amendment of 2026-12-27, decided question 2): a `DEDUCTIBLE` source `EXCLUDED` from the
 * anschaffungsnahe check without a source reference (→ 422 EXCLUSION_EVIDENCE_REQUIRED).
 */
export class ExclusionEvidenceRequiredError extends Error {
  override readonly name = 'ExclusionEvidenceRequiredError';

  constructor() {
    super('An exclusion of an immediately deductible expense needs at least one source reference as evidence');
  }
}

/** A date outside the plausible years around the source's date (→ 422 PERFORMANCE_OUT_OF_RANGE). */
export class PerformanceOutOfRangeError extends Error {
  override readonly name = 'PerformanceOutOfRangeError';

  constructor(
    readonly details: {
      readonly sourceDate: BusinessDate;
      readonly from: BusinessDate;
      readonly until: BusinessDate;
      readonly allowedFrom: BusinessDate;
      readonly allowedUntil: BusinessDate;
    },
  ) {
    super(`The performance ${details.from}–${details.until} lies outside ${details.allowedFrom}–${details.allowedUntil}`);
  }
}

type PerformanceRefusal = Extract<
  CreateRefusal,
  {
    kind:
      | 'PERFORMANCE_NOT_ALLOWED'
      | 'PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT'
      | 'PERFORMANCE_EVIDENCE_REQUIRED'
      | 'PERFORMANCE_OUT_OF_RANGE'
      | 'ITEMIZED_EVIDENCE_REQUIRED'
      | 'EXCLUSION_EVIDENCE_REQUIRED';
  }
>;

/** The error of a refusal of the performance (§59F), of an itemised cost line's evidence (VC-X-56) or of an exclusion's (VC-X-138 Part 2). */
export function performanceRefusal(outcome: PerformanceRefusal): Error {
  switch (outcome.kind) {
    case 'PERFORMANCE_NOT_ALLOWED':
      return new PerformanceNotAllowedError();
    case 'PERFORMANCE_PROGRESS_EXCEEDS_AMOUNT':
      return new PerformanceProgressExceedsAmountError(outcome.amountUsed, outcome.amount);
    case 'PERFORMANCE_EVIDENCE_REQUIRED':
      return new PerformanceEvidenceRequiredError();
    case 'PERFORMANCE_OUT_OF_RANGE':
      return new PerformanceOutOfRangeError(outcome);
    case 'ITEMIZED_EVIDENCE_REQUIRED':
      return new ItemizedEvidenceRequiredError();
    case 'EXCLUSION_EVIDENCE_REQUIRED':
      return new ExclusionEvidenceRequiredError();
  }
}
