/**
 * The types a DE client (`webapps/cockpit`) takes from the backend (ui-guide.md §7.1, technology.md §7.1: the DTO
 * types come from the backend's schemas, so the API has one source of truth). Exported to the workspace as
 * `@vermieter-cockpit/de-backend/client-contract` (package.json `exports`, `types` only).
 *
 * Types only, never a value: `export type` is erased at compile time, so nothing of the backend reaches a browser
 * bundle and this file changes no behaviour. A type is added here when a client slice first uses it.
 */
import type { createBody as createAccountBody, toDto as toFinancialAccountDto } from './financial-accounts.js';
import type { toDto as toFinancialCategoryDto } from './financial-categories.js';
import type { metadataSchema, resolveBody, toConflictDto, toDto as toImportBatchDto, toItemDto, toSummaryDto as toImportBatchSummaryDto } from './imports.js';
import type {
  alignBody as alignAcquisitionBody,
  cancelBody as cancelAcquisitionBody,
  createBody as createAcquisitionBody,
  toDto as toAcquisitionDto,
  transferDateBody as acquisitionTransferDateBody,
} from './acquisitions.js';
import type { costBody as acquisitionCostBody, costDto, paymentBody as acquisitionPaymentBody, paymentDto, priceDto, reasonBody } from './acquisition-costs.js';
import type { body as allocationBody, toDto as toLandBuildingAllocationDto } from './land-building-allocations.js';
import type { ownerAllocationDto } from './owner-allocation.js';
import type {
  changeBody as ownershipChangeBody,
  closeBody as closeOwnershipBody,
  createBody as createOwnershipBody,
  toDto as toOwnershipDto,
  voidBody as voidOwnershipBody,
} from './ownerships.js';
import type { createBody as createLoanAllocationBody, toDto as toLoanAllocationSetDto, wholeOutsideBody } from './loan-allocations.js';
import type { toProposalDto as toLettingEndedProposalDto, toReviewDto as toLettingEndedReviewDto } from './loan-reviews.js';
import type { createBody as createBalanceStatementBody, toDebtDto, toPaymentsDto, toStatementDto } from './loan-debt.js';
import type { createBody as createLoanTermsBody, toDto as toLoanTermsDto, toProposalDto, toScheduleDto } from './loan-terms.js';
import type { changeBody as borrowerChangeBody, toDto as toBorrowerPeriodDto } from './loan-borrower-changes.js';
import type { amendBody as amendLoanBody, closeBody as closeLoanBody, createBody as createLoanBody, toDto as toLoanDto, voidBody } from './loans.js';
import type {
  amendBody as amendPartyBody,
  createBody as createPartyBody,
  deactivateBody as deactivatePartyBody,
  toDto as toPartyDto,
  toDtoWithUses as toPartyWithUsesDto,
} from './parties.js';
import type {
  amendBody as amendDepositBody,
  closeBody as closeDepositBody,
  createBody as createDepositBody,
  toDto as toSecurityDepositDto,
  voidBody as voidDepositBody,
} from './security-deposits.js';
import type { linkBody, toDto as toPropertyReferenceDto } from './property-references.js';
import type {
  endBody as endWegMembershipBody,
  membershipAmendBody as amendWegMembershipBody,
  membershipBody as createWegMembershipBody,
  membershipDto as toWegMembershipDto,
  voidBody as voidWegBody,
  wegAmendBody as amendWegBody,
  wegBody as createWegBody,
  wegDto as toWegDto,
} from './wegs.js';
import type { planBody as createWegEconomicPlanBody, planDto as toWegEconomicPlanDto, proposalDto as toHausgeldProposalDto } from './weg-economic-plans.js';
import type {
  comparisonDto as toWegStatementComparisonDto,
  settlementDto as toSettlementProposalDto,
  statementBody as wegAnnualStatementBody,
  statementDto as toWegAnnualStatementDto,
} from './weg-annual-statements.js';
import type {
  amendBody as amendWegSpecialAssessmentBody,
  assessmentDto as toWegSpecialAssessmentDto,
  createBody as createWegSpecialAssessmentBody,
  usesBody as wegAssessmentUsesBody,
} from './weg-special-assessments.js';
import type { acknowledgeBody, acknowledgementDto, confirmBody as createTaxConfirmationBody, confirmationDto } from './tax-statements.js';
import type { advisorBody, classificationDto, createBody as createTaxClassificationBody, markBody } from './tax-classifications.js';
import type { checkDto as anschaffungsnaheCheckDto } from './tax-meanings.js';
import type { taxYearDto } from './tax-years.js';
import type { createUseStatementBody, useStatementDto, voidUseStatementBody } from './use-statements.js';
import type { amendMrePropertyBody } from './mre-properties.js';
import type { sendRentNoticeBody } from './mre-rent-notices.js';
import type { toMrePropertyDto } from './mre-property-dto.js';
import type { amendMreTenantLeaseBody } from './mre-tenant-lease.js';
import type { toMreTenantLeaseDto } from './mre-tenant-lease-dto.js';
import type { toMreLeaseDriftDto } from './mre-lease-drift-dto.js';
import type {
  confirmBody,
  createBody,
  releaseBody,
  splitProposalDto,
  suggestBody,
  toDto as toReconciliationDto,
  toReadDto as toReconciliationReadDto,
  toSuggestDto,
  toMonthTermsDto,
  toTenantDto,
  toTenantHistoryDto,
  toTenantTermsDto,
  toTermDto,
  toTransactionDto as toTransactionCoverageDto,
} from './rent-reconciliations.js';
import type { z } from 'zod';
import type {
  AlignBlocker,
  ConfirmationViolation,
  InvalidOwnershipError,
  OwnershipExtensionNotApplicableError,
  RentCategoryCode,
  RentNoticeSendAnswer,
} from '../application/index.js';
import type { correctBody, reverseBody, split, toDto as toTransactionDto, toRentAllocationDto, toSplitDto } from './transaction-dto.js';
import type { toSplitsDto } from './transaction-splits.js';

export type { FieldError } from './validation.js';
export type { FieldErrorCode } from './field-error-codes.js';
/** The two dialects of the Kassenbuch export, `rfc4180` (default) and `excel-de` (api-design.md §58S). */
export type { CsvDialect } from './transaction-csv.js';

/**
 * A DTO as it arrives as JSON. The backend brands some strings (ids, business dates) for its own type checks; on the
 * wire they are plain strings, so a client reads them as `string`. Literal unions (`'INFLOW' | 'OUTFLOW'`) stay.
 */
export type Wire<T> = T extends { readonly __brand: unknown }
  ? string
  : T extends readonly (infer E)[]
    ? readonly Wire<E>[]
    : T extends object
      ? { readonly [K in keyof T]: Wire<T[K]> }
      : T;

/** A page of a list (api-design.md §11, §41.1). */
export interface PageDto<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

/** A Transaction as `GET /transactions/{id}` (without `splits`) and the commands answer it (api-design.md §30.1, §31.2). */
export type TransactionDto = Wire<ReturnType<typeof toTransactionDto>>;
/** `rentAllocation` of a list item when it is not `null` (api-design.md §30.1A): the state and its three amounts. */
export type RentAllocationDto = Wire<NonNullable<ReturnType<typeof toRentAllocationDto>>>;
/**
 * An item of `GET /transactions` and `GET /property-references/{id}/transactions` (api-design.md §30.1, §30.1A): the
 * Transaction plus `rentAllocation`, `null` when the Transaction has nothing to allocate. Only the two lists carry it.
 */
export type TransactionListItemDto = TransactionDto & { readonly rentAllocation: RentAllocationDto | null };
/** One split of `GET /transactions/{id}` (api-design.md §33.2), in position order. */
export type TransactionSplitDto = Wire<ReturnType<typeof toSplitDto>>;
/** `GET /transactions/{id}` (api-design.md §30.1). */
export type TransactionDetailDto = TransactionDto & { readonly splits: readonly TransactionSplitDto[] };
/** `GET /financial-accounts` items (api-design.md §29.3). */
export type FinancialAccountDto = Wire<ReturnType<typeof toFinancialAccountDto>>;
/** `GET /property-references` items (api-design.md §23.3). */
export type PropertyReferenceDto = Wire<ReturnType<typeof toPropertyReferenceDto>>;
/** The request of `POST /financial-accounts` (api-design.md §29.1, §29.2), as the backend's schema reads it. */
export type CreateFinancialAccountInputDto = z.input<typeof createAccountBody>;
/** The request of `POST /property-references/link` (api-design.md §23.1), as the backend's schema reads it. */
export type LinkPropertyReferenceInputDto = z.input<typeof linkBody>;
/** `GET /financial-categories` items (api-design.md §36). */
export type FinancialCategoryDto = Wire<ReturnType<typeof toFinancialCategoryDto>>;
/** One split of the `PUT /transactions/{id}/splits` request, as the backend's schema reads it (api-design.md §33.2). */
export type SplitInputDto = z.input<typeof split>;
/** The answer of `PUT /transactions/{id}/splits` (api-design.md §33.2); its `ETag` is the next `If-Match`. */
export type TransactionSplitsDto = Wire<ReturnType<typeof toSplitsDto>>;
/** The request of `POST /transactions/{id}/correct` (api-design.md §35.2), as the backend's schema reads it. */
export type CorrectInputDto = z.input<typeof correctBody>;
/** The request of `POST /transactions/{id}/reverse` (api-design.md §35.9): only `reason`, as the backend's schema reads it. */
export type ReverseInputDto = z.input<typeof reverseBody>;
/**
 * The `201` answer of `POST /transactions/{id}/correct` (api-design.md §35.1, §35.4; `transaction-lifecycle.ts`): the
 * original (now `CORRECTED`), its reversal and its replacement, each as `toDto` maps it and with its own `version`; no
 * `ETag`. `replacement` is `null` only for `…/reverse` (§35.9), which shares the route's answer shape.
 */
export interface CorrectionResultDto {
  readonly original: TransactionDto;
  readonly reversal: TransactionDto;
  readonly replacement: TransactionDto | null;
}

/** The `201` answer of `POST /imports/bank-transactions` and the answer of `GET /imports/{id}` (api-design.md §32.1a). */
export type ImportBatchDto = Wire<ReturnType<typeof toImportBatchDto>>;
/** One row result of a batch (`created`, `duplicate`, `needs_review`, `error`, `skipped`; api-design.md §32.1, §32.1a). */
export type ImportRowDto = ImportBatchDto['rows'][number];
/** One item of `GET /imports` (api-design.md §32.6, #369): the batch without `rows` and `continuity`, newest first, paged as `PageDto`. */
export type ImportBatchSummaryDto = Wire<ReturnType<typeof toImportBatchSummaryDto>>;
/** A review item as `GET /imports/{id}/review-items` lists it and `…/resolve` answers it (api-design.md §32.3a). */
export type ReviewItemDto = Wire<ReturnType<typeof toItemDto>>;
/** A Transaction a review item may duplicate, listed next to the row (api-design.md §32.3a). */
export type ConflictingTransactionDto = Wire<ReturnType<typeof toConflictDto>>;
/** The request of `POST /imports/{importBatchId}/review-items/{reviewItemId}/resolve` (api-design.md §32.2). */
export type ResolveInputDto = z.input<typeof resolveBody>;
/** The fixed part of the upload's `metadata` part (api-design.md §32.1a); the adapter's options sit at the same level. */
export type ImportMetadataDto = Pick<z.input<typeof metadataSchema>, 'financialAccountId' | 'adapterId' | 'adapterVersion'>;

/** One rent reconciliation as every answer of §37.1–§37.5 maps it (`status` and `mreWriteBackState` side by side). */
export type RentReconciliationDto = Wire<ReturnType<typeof toReconciliationDto>>;
/** `GET /rent-reconciliations/{id}` (api-design.md §37.1, §37.4): the reconciliation with `mrePresence` and its `ETag`. */
export type RentReconciliationReadDto = Wire<ReturnType<typeof toReconciliationReadDto>>;
/** The request of `POST /rent-reconciliations/suggest` (api-design.md §37.3): `from`, `to` as `YYYY-MM`. */
export type SuggestInputDto = z.input<typeof suggestBody>;
/** The answer of `POST /rent-reconciliations/suggest` (api-design.md §37.3, §37.6): `{ from, to, items, skipped }`. */
export type SuggestResultDto = Wire<ReturnType<typeof toSuggestDto>>;
/** The request of `POST /rent-reconciliations/{id}/confirm` (api-design.md §37.3): an optional lower `matchedAmount`. */
export type ConfirmReconciliationInputDto = z.input<typeof confirmBody>;
/** The request of `POST /rent-reconciliations/{id}/reject` and `…/release` (api-design.md §37.1, §37.3): `{ reason }`. */
export type ReconciliationReasonInputDto = z.input<typeof releaseBody>;
/** The request of `POST /rent-reconciliations` (api-design.md §37.1): the manual match, created `CONFIRMED`. */
export type CreateReconciliationInputDto = z.input<typeof createBody>;
/** `GET /rent-reconciliations/split-proposal` (api-design.md §37.6): a read; the client applies it through `PUT …/splits`. */
export type RentSplitProposalDto = Wire<ReturnType<typeof splitProposalDto>>;
/** The rent categories (P4-D3, api-design.md §37.1): a split in one of them is rent cash. */
export type { RentCategoryCode };
/** `GET /rent-reconciliations/terms/{mreTenantId}/{mreRentTerm}` (api-design.md §37.2): DE and MRE side by side. */
export type TermCoverageDto = Wire<ReturnType<typeof toTermDto>>;
/** `GET /transactions/{transactionId}/rent-reconciliations` (api-design.md §37.2). */
export type TransactionRentCoverageDto = Wire<ReturnType<typeof toTransactionCoverageDto>>;
/** `GET /rent-reconciliations/tenants` items (api-design.md §37.7 (a)): the Realm's Tenants by MRE id, no name. */
export type RentTenantDto = Wire<ReturnType<typeof toTenantDto>>;
/** `GET /rent-reconciliations/terms/{mreTenantId}?from&to` (api-design.md §37.7 (b)): a Tenant's terms in a window. */
export type TenantTermsDto = Wire<ReturnType<typeof toTenantTermsDto>>;

/** A Loan as `GET /loans`, `GET /loans/{id}` and `POST /loans` answer it (api-design.md §41.1). */
export type LoanDto = Wire<ReturnType<typeof toLoanDto>>;
/** The review `LOAN_LETTING_ENDED_REVIEW` of `GET /loans/{id}` (api-design.md §58V amendment of 2026-12-22, rule 6); `proposal` always `null`. */
export type LoanLettingEndedReviewDto = Wire<ReturnType<typeof toLettingEndedReviewDto>>;
/** `GET /loans/{id}` only (§41.1, §58V amendment of 2026-12-22, rule 6): the Loan with its reviews; the list and the commands carry none. */
export type LoanDetailDto = LoanDto & { readonly reviews: readonly LoanLettingEndedReviewDto[] };
/** `GET /loans/{id}/reviews/letting-ended` (§58V amendment of 2026-12-22, rule 7): the review and the proposal of a ratio, never applied. */
export type LoanLettingEndedProposalDto = Wire<ReturnType<typeof toLettingEndedProposalDto>>;
/** The request of `POST /loans` (api-design.md §41.1), as the backend's schema reads it. */
export type CreateLoanInputDto = z.input<typeof createLoanBody>;
/** One period of a Loan's terms, as `GET /loans/{id}/terms` lists it and `POST …/terms` answers it (api-design.md §41.2). */
export type LoanTermsDto = Wire<ReturnType<typeof toLoanTermsDto>>;
/** The request of `POST /loans/{id}/terms` (api-design.md §41.2), as the backend's schema reads it. */
export type CreateLoanTermsInputDto = z.input<typeof createLoanTermsBody>;
/**
 * One period of a Loan's borrowers, as `GET /loans/{id}/borrower-changes` lists it and `POST …/borrower-changes` answers
 * it (`financing.md` Amendment of 2027-01-01, VC-X-149). The void's body is `VoidInputDto`.
 */
export type LoanBorrowerPeriodDto = Wire<ReturnType<typeof toBorrowerPeriodDto>>;
/** The request of `POST /loans/{id}/borrower-changes` (VC-X-149 rule 3), as the backend's schema reads it. */
export type CreateBorrowerChangeInputDto = z.input<typeof borrowerChangeBody>;
/** One allocation set of a Loan, as `GET /loans/{id}/allocations` lists it and `POST …/allocations` answers it (api-design.md §41.3). */
export type LoanAllocationSetDto = Wire<ReturnType<typeof toLoanAllocationSetDto>>;
/** The request of `POST /loans/{id}/allocations` (api-design.md §41.3), as the backend's schema reads it. */
export type CreateLoanAllocationInputDto = z.input<typeof createLoanAllocationBody>;
/** The request of `POST /loans/{id}/allocations` for a set wholly outside letting (§58V amendment of 2026-12-22, rule 3), as `wholeOutsideBody` reads it. */
export type CreateWhollyOutsideAllocationInputDto = z.input<typeof wholeOutsideBody>;

/**
 * The bodies of the Loan's corrections (§41 amendment of 2026-12-23, step F4, rule 7): `POST /loans/{loanId}/amend` without
 * the fixed fields (they are `400 NOT_AMENDABLE`, never sent), `…/close`, and the reason of every void (the void bodies of
 * the Loan, a terms period, an allocation set and a bank confirmation are equal).
 */
export type AmendLoanInputDto = Omit<z.input<typeof amendLoanBody>, 'principalOriginal' | 'startDate' | 'disbursementDate' | 'acquisitionId'>;

export type CloseLoanInputDto = z.input<typeof closeLoanBody>;

export type VoidInputDto = z.input<typeof voidBody>;

/**
 * The tax confirmation of a multi-entry `PURCHASE_PRICE` allocation set (taxation.md §58E Part 3; §41 amendment of
 * 2026-12-23, step F4, rule 6) as `GET …/tax-confirmations` lists it and every command answers it, and the body that
 * records one (`POST …/tax-confirmations`; its withdraw takes the reason of `VoidInputDto`).
 */
export type TaxConfirmationDto = Wire<ReturnType<typeof confirmationDto>>;

export type CreateTaxConfirmationInputDto = z.input<typeof createTaxConfirmationBody>;

/**
 * `GET /property-references/{id}/tax-years/{year}[?ownerPartyId=]` (taxation.md §58C; the cockpit's area „Steuern“,
 * VC-X-131 code PR 1): the tax-year view at the property or the owner level, exactly as the route answers it.
 */
export type TaxYearDto = Wire<ReturnType<typeof taxYearDto>>;

/**
 * The 15 % check of an Acquisition as `GET /acquisitions/{acquisitionId}/anschaffungsnahe-herstellungskosten` answers it
 * (taxation.md §58B, §58M, §59F; the amendment of 2026-12-26, VC-X-138: `unlinkedCapitalized`; the cockpit's area
 * „Steuern“, VC-X-131 code PR 3, rule 9).
 */
export type AnschaffungsnaheCheckDto = Wire<ReturnType<typeof anschaffungsnaheCheckDto>>;

/**
 * A tax classification as `GET /tax-classifications/{id}`, the history `GET /tax-classifications?sourceType=&sourceId=`
 * and every command answer it (taxation.md §56, §57; the cockpit's area „Steuern“, VC-X-131 code PR 2, rule 7), and the
 * bodies of `POST /tax-classifications` and of the two review steps that take one (`confirm` takes none).
 */
export type TaxClassificationDto = Wire<ReturnType<typeof classificationDto>>;
export type CreateTaxClassificationInputDto = z.input<typeof createTaxClassificationBody>;
export type AdvisorConfirmInputDto = NonNullable<z.input<typeof advisorBody>>;
export type MarkNeedsReviewInputDto = z.input<typeof markBody>;

/**
 * An acknowledgement of an attribution change as `GET …/tax-years/{year}/acknowledgements` lists it and its two commands
 * answer it (taxation.md §58E Part 2; VC-X-131 code PR 2, rule 8), and the body that records one (its withdraw takes the
 * reason of `VoidInputDto`).
 */
export type TaxYearAcknowledgementDto = Wire<ReturnType<typeof acknowledgementDto>>;
export type CreateAcknowledgementInputDto = z.input<typeof acknowledgeBody>;

/**
 * A use statement of a PropertyReference and year as `GET …/use-statements?year=` lists it and its two commands answer
 * it (taxation.md §58ZA; the cockpit's „Nutzung im Jahr“, VC-X-134 code PR 2), and the bodies of `POST
 * …/use-statements` and of `POST /use-statements/{statementId}/void`.
 */
export type UseStatementDto = Wire<ReturnType<typeof useStatementDto>>;
export type CreateUseStatementInputDto = z.input<typeof createUseStatementBody>;
export type VoidUseStatementInputDto = z.input<typeof voidUseStatementBody>;

/**
 * A security deposit as `GET /security-deposits`, `GET /security-deposits/{id}` and every command answer it (api-design.md
 * §47.1, §47.3, §47.4; the cockpit's area „Kautionen“, VC-X-125 rule 7). `cash` only on the single read, `mre` only with
 * `checkMre=true`.
 */
export type SecurityDepositDto = Wire<ReturnType<typeof toSecurityDepositDto>>;
/** The body of `POST /security-deposits` (§47.1). */
export type CreateSecurityDepositInputDto = z.input<typeof createDepositBody>;
/** The body of `POST /security-deposits/{id}/amend` (§47.1), without the fixed `mreTenantId`. */
export type AmendSecurityDepositInputDto = Omit<z.input<typeof amendDepositBody>, 'mreTenantId'>;
/** The body of `POST /security-deposits/{id}/close` (§47.4). */
export type CloseSecurityDepositInputDto = z.input<typeof closeDepositBody>;
/** The body of `POST /security-deposits/{id}/void` (§47.1): the reason, 1–500 characters. */
export type VoidSecurityDepositInputDto = z.input<typeof voidDepositBody>;
/**
 * A WEG as `GET /wegs`, `GET /wegs/{id}` and every WEG command answer it (api-design.md §49.1; the cockpit's area „WEG“,
 * weg.md amendment of 2026-12-24, VC-X-127 rule 12).
 */
export type WegDto = Wire<ReturnType<typeof toWegDto>>;
/** The body of `POST /wegs` (§49.1), without `administratorContractDocumentId` (documents do not exist yet: refused). */
export type CreateWegInputDto = Omit<z.input<typeof createWegBody>, 'administratorContractDocumentId'>;
/** The body of `POST /wegs/{id}/amend` (§49.1): only the changed fields. */
export type AmendWegInputDto = z.input<typeof amendWegBody>;
/** The body of every WEG void (`POST /wegs/{id}/void`, `/weg-memberships/{id}/void`, `/weg-economic-plans/{id}/void`): the reason, 1–500. */
export type VoidWegInputDto = z.input<typeof voidWegBody>;
/** A WEG membership as `GET /wegs/{id}/memberships`, `GET /weg-memberships/{id}` and every membership command answer it (§49.2). */
export type WegMembershipDto = Wire<ReturnType<typeof toWegMembershipDto>>;
/** The body of `POST /wegs/{id}/memberships` (§49.2): `miteigentumsanteil` as `"n/d"` with a decimal point; no `sourceDocumentId`. */
export type CreateWegMembershipInputDto = Omit<z.input<typeof createWegMembershipBody>, 'sourceDocumentId'>;
/** The body of `POST /weg-memberships/{id}/amend` (§49.2): only `sourceReferences` and `notes`; the rest is fixed. */
export type AmendWegMembershipInputDto = Pick<z.input<typeof amendWegMembershipBody>, 'sourceReferences' | 'notes'>;
/** The body of `POST /weg-memberships/{id}/end` (§49.2). */
export type EndWegMembershipInputDto = z.input<typeof endWegMembershipBody>;
/** A Wirtschaftsplan as `GET /weg-memberships/{id}/economic-plans`, `GET /weg-economic-plans/{id}` and its commands answer it (§49.5). */
export type WegEconomicPlanDto = Wire<ReturnType<typeof toWegEconomicPlanDto>>;
/** The body of `POST /weg-memberships/{id}/economic-plans` (§49.5), without `documentId` (refused). */
export type CreateWegEconomicPlanInputDto = Omit<z.input<typeof createWegEconomicPlanBody>, 'documentId'>;
/**
 * A Jahresabrechnung as `GET /weg-annual-statements/{id}` and its commands answer it (§50; VC-X-127 code PR 2), with its
 * cost lines, the flags and `byClassification`.
 */
export type WegAnnualStatementDto = Wire<ReturnType<typeof toWegAnnualStatementDto>>;
/** One entry of `GET /weg-memberships/{id}/annual-statements` (§50): the statement without its cost lines. */
export type WegAnnualStatementListItemDto = Omit<WegAnnualStatementDto, 'costLines'>;
/** The body of `POST /weg-memberships/{id}/annual-statements` and of `PUT /weg-annual-statements/{id}` (§50): the whole content, without `documentId` (refused). */
export type WegAnnualStatementInputDto = Omit<z.input<typeof wegAnnualStatementBody>, 'documentId'>;
/** `GET /weg-annual-statements/{id}/comparison` (§51): paid, actual and difference per class, the advances and the settlement. */
export type WegStatementComparisonDto = Wire<ReturnType<typeof toWegStatementComparisonDto>>;
/**
 * `GET /transactions/{id}/hausgeld-proposal` (§49.6; VC-X-127 code PR 3): the plan's split of an unconfirmed outflow,
 * with `case` and the flags; a read, applied only through the split editor's draft.
 */
export type HausgeldProposalDto = Wire<ReturnType<typeof toHausgeldProposalDto>>;
/** `GET /transactions/{id}/settlement-proposal?statementId=` (§51; code PR 3): the Abrechnungsspitze's split, with the flags. */
export type SettlementProposalDto = Wire<ReturnType<typeof toSettlementProposalDto>>;
/** A Sonderumlage as `GET /weg-special-assessments/{id}` and its commands answer it (§51A), with uses and payments. */
export type WegSpecialAssessmentDto = Wire<ReturnType<typeof toWegSpecialAssessmentDto>>;
/** One entry of `GET /weg-memberships/{id}/special-assessments` (§51A): without uses and payments. */
export type WegSpecialAssessmentListItemDto = Omit<WegSpecialAssessmentDto, 'uses' | 'payments'>;
/** The body of `POST /weg-memberships/{id}/special-assessments` (§51A), without `documentId` (refused). */
export type CreateWegSpecialAssessmentInputDto = Omit<z.input<typeof createWegSpecialAssessmentBody>, 'documentId'>;
/** The body of `POST /weg-special-assessments/{id}/amend` (§51A): the content without `resolutionDate`. */
export type AmendWegSpecialAssessmentInputDto = z.input<typeof amendWegSpecialAssessmentBody>;
/** The body of `PUT /weg-special-assessments/{id}/uses` (§51A): the whole list of uses. */
export type WegAssessmentUsesInputDto = z.input<typeof wegAssessmentUsesBody>;
/** `GET /loans/{id}/schedule` (api-design.md §41.4): the plan derived from the terms, rebased on the booked payments. */
export type LoanScheduleDto = Wire<ReturnType<typeof toScheduleDto>>;
/** A row of the plan (VC-X-164 rule 2): an entry or a special repayment between the entries, by `kind`. */
export type LoanScheduleItemDto = LoanScheduleDto['items'][number];
/** One entry of the plan (§41.4), with its flags (`BOOKED_SPLIT_DIFFERS_FROM_PLAN`, §58O question 12 (c)). */
export type LoanScheduleEntryDto = Extract<LoanScheduleItemDto, { readonly kind: 'INSTALMENT' }>;
/** A special repayment between the entries (VC-X-164 rule 2), not numbered, with its informative flags. */
export type LoanScheduleSpecialRepaymentDto = Extract<LoanScheduleItemDto, { readonly kind: 'SPECIAL_REPAYMENT' }>;
/**
 * `GET /loans/{id}/remaining-debt` (api-design.md §41.6): the Loan-level figures, and with `perProperty=true` also
 * `allocationSetId`, `items` and `outsideLetting` (optional members: they exist only in that answer).
 */
export type RemainingDebtDto = Wire<ReturnType<typeof toDebtDto>>;
/** A lender's statement with its comparison, as `GET/POST /loans/{id}/balance-statements` answer it (api-design.md §41.6). */
export type LoanBalanceStatementDto = Wire<ReturnType<typeof toStatementDto>>;
/** The request of `POST /loans/{id}/balance-statements` (api-design.md §41.6), as the backend's schema reads it. */
export type CreateLoanBalanceStatementInputDto = z.input<typeof createBalanceStatementBody>;
/**
 * `GET /loans/{id}/payments?year=` (api-design.md §41.6): the totals, and with `perProperty=true` `items` and
 * `outsideLetting` (§58V rule 7; optional members: they exist only in that answer).
 */
export type LoanPaymentsDto = Wire<ReturnType<typeof toPaymentsDto>>;
/**
 * `GET /loans/{id}/payment-proposal?transactionId=` (api-design.md §41.5): a proposal only (interest and principal splits
 * with the Loan, `unallocated`, `source`, the plan's split as the counter-check and the flags); never written by itself.
 */
export type LoanPaymentProposalDto = Wire<ReturnType<typeof toProposalDto>>;
/** A Party as the commands answer it (api-design.md §19.1): a PERSON or an ORGANIZATION with its display name. */
export type PartyDto = Wire<ReturnType<typeof toPartyDto>>;
/**
 * `GET /parties` items and `GET /parties/{id}` (api-design.md §19.1, §19.2 rule 1, VC-X-167): the Party with `uses`,
 * its roles `LENDER`, `BORROWER`, `WEG_ADMINISTRATOR`, `OWNER` in that order and `inUse` (any row refers to it).
 */
export type PartyWithUsesDto = Wire<ReturnType<typeof toPartyWithUsesDto>>;
/** The roles of `PartyWithUsesDto.uses`, in the fixed order of §19.2 rule 1. */
export type PartyRoleDto = PartyWithUsesDto['uses']['roles'][number];
/**
 * The request of `POST /parties` (api-design.md §19.1; „Person anlegen“, Issue #409). The route's schema is typed by its
 * output (`z.ZodType<…>`, whose input is `unknown`); the fields are strings in and out (trimmed, empty → `null`), so the
 * output type is the request's shape.
 */
export type CreatePartyInputDto = z.output<typeof createPartyBody>;
/**
 * The request of `POST /parties/{id}/amend` (§19.1), as „Umbenennen“ sends it (§19.2 rule 3): `displayName` and the
 * name fields of the type. Typed by its output for the reason `CreatePartyInputDto` is.
 */
export type AmendPartyInputDto = z.output<typeof amendPartyBody>;
/** The request of `POST /parties/{id}/deactivate` (§19.1, §19.2 rule 2): the reason, 1–500 characters. */
export type DeactivatePartyInputDto = z.input<typeof deactivatePartyBody>;
/** `GET /acquisitions` items (api-design.md §27.1). */
export type AcquisitionDto = Wire<ReturnType<typeof toAcquisitionDto>>;
/**
 * The requests of the area „Erwerbe“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 13): `POST /acquisitions`
 * (§27.1, without `notarialDocumentId`, which is refused), cancel, the economic transfer date (§58N) and the alignment
 * (§58Q); confirm takes `{}`.
 */
export type CreateAcquisitionInputDto = Omit<z.input<typeof createAcquisitionBody>, 'notarialDocumentId'>;
export type CancelAcquisitionInputDto = z.input<typeof cancelAcquisitionBody>;
export type AcquisitionTransferDateInputDto = z.input<typeof acquisitionTransferDateBody>;
export type AlignAcquisitionInputDto = z.input<typeof alignAcquisitionBody>;
/**
 * The reason codes of the area „Erwerbe“ that the cockpit translates (#623 step 2, VC-X-117: one code list per area as a
 * type, so a missing text or a code the backend does not send fails the cockpit's typecheck). Each is read from the
 * backend's own union, not repeated: the `code` of a confirmation violation (`422 CONFIRMATION_BLOCKED`, `409
 * OWNERSHIP_BASIS_INCOMPLETE`, §27.1, §58R), of a blocker of the alignment (`422 OWNERSHIP_EXTENSION_BLOCKED`, §58Q), the
 * `reason` of `422 OWNERSHIP_EXTENSION_NOT_APPLICABLE` (§58Q) and of `422 INVALID_OWNERSHIP` (§26.1).
 */
export type AcquisitionConfirmationViolationCode = ConfirmationViolation['code'];
export type AcquisitionAlignBlockerCode = AlignBlocker['code'];
export type AcquisitionNotApplicableReason = OwnershipExtensionNotApplicableError['reason'];
export type InvalidOwnershipReason = InvalidOwnershipError['reason'];
/** An Ownership (§26.1) as every Ownership read and command answers it. */
export type OwnershipDto = Wire<ReturnType<typeof toOwnershipDto>>;
/** `GET /property-references/{id}/ownerships?asOf=` (§26.1): the rows of one day, not paged. */
export interface OwnershipsOnDayDto {
  readonly propertyReferenceId: string;
  readonly asOf: string;
  readonly completeness: 'COMPLETE' | 'INCOMPLETE' | 'NONE';
  readonly shareSum: string;
  readonly items: readonly OwnershipDto[];
}
/** The answer of `POST /property-references/{id}/ownership-changes` (§26.2). */
export interface OwnershipChangeDto {
  readonly propertyReferenceId: string;
  readonly effectiveDate: string;
  readonly reason: string;
  readonly closed: readonly OwnershipDto[];
  readonly created: readonly OwnershipDto[];
  readonly completeness: 'COMPLETE' | 'INCOMPLETE' | 'NONE';
  readonly shareSum: string;
}
/** The answer of `POST /acquisitions/{id}/align-ownerships-to-transfer` (§58Q). */
export interface AlignedOwnershipsDto {
  readonly acquisition: AcquisitionDto;
  readonly extended: readonly OwnershipDto[];
  readonly moved: readonly OwnershipDto[];
  readonly completeness: 'COMPLETE' | 'INCOMPLETE' | 'NONE';
  readonly shareSum: string;
}
/** The requests of §25–§26: create (`POST /ownerships`), the ownership change, close and void. */
export type CreateOwnershipInputDto = z.input<typeof createOwnershipBody>;
export type OwnershipChangeInputDto = z.input<typeof ownershipChangeBody>;
export type CloseOwnershipInputDto = z.input<typeof closeOwnershipBody>;
export type VoidOwnershipInputDto = z.input<typeof voidOwnershipBody>;
/** A cost and a payment of an Acquisition (§27.2), and `GET …/payments` with the purchase price's own row. */
export type AcquisitionCostDto = Wire<ReturnType<typeof costDto>>;
export type AcquisitionPaymentDto = Wire<ReturnType<typeof paymentDto>>;
export interface AcquisitionPaymentsDto {
  readonly purchasePrice: Wire<ReturnType<typeof priceDto>>;
  readonly items: readonly AcquisitionPaymentDto[];
}
/** The requests of §27.2: a cost (without `documentId` and `taxClassificationId`, which are refused), a payment link, the reason of a void or unlink. */
export type AcquisitionCostInputDto = Omit<z.input<typeof acquisitionCostBody>, 'documentId' | 'taxClassificationId'>;
export type AcquisitionPaymentInputDto = z.input<typeof acquisitionPaymentBody>;
export type AcquisitionReasonInputDto = z.input<typeof reasonBody>;
/** A land/building allocation (§27.3) and `GET …/land-building-allocations` with `current` and the history. */
export type LandBuildingAllocationDto = Wire<ReturnType<typeof toLandBuildingAllocationDto>>;
export interface LandBuildingAllocationsDto {
  readonly current: LandBuildingAllocationDto | null;
  readonly items: readonly LandBuildingAllocationDto[];
}
export type LandBuildingAllocationInputDto = Omit<z.input<typeof allocationBody>, 'documentIds'>;
/** `GET /acquisitions/{id}/owner-allocation` (§27.4). */
export type OwnerAllocationDto = Wire<ReturnType<typeof ownerAllocationDto>>;
/** `GET /rent-reconciliations/months/{month}` (api-design.md §37.8): every rent term of a month, open terms first. */
export type MonthTermsDto = Wire<ReturnType<typeof toMonthTermsDto>>;
/** `GET /rent-reconciliations/tenants/{mreTenantId}/history` (api-design.md §37.10 rule 4): a Tenant's every term, newest first. */
export type TenantHistoryDto = Wire<ReturnType<typeof toTenantHistoryDto>>;
/**
 * `GET /mre-properties/{mrePropertyId}` and `POST …/amend` (api-design.md §37.11 rules 4 and 5): the seven editable
 * fields as MRE holds them, decimals as texts, the address with its six keys; the `ETag` is the response header.
 */
export type MrePropertyDto = Wire<ReturnType<typeof toMrePropertyDto>>;
/** The request of `POST /mre-properties/{mrePropertyId}/amend` (§37.11 rule 5): only the fields changed, never `price`. */
export type AmendMrePropertyInputDto = z.input<typeof amendMrePropertyBody>;
/**
 * `GET /mre-tenants/{mreTenantId}/lease` (api-design.md §37.13 rule 4): the lease fields of one MRE Tenant, amounts
 * rounded half-up to the cent, and `editable`; no name, no contact. The `ETag` (`"ml-…"`) is the response header.
 */
export type MreTenantLeaseDto = Wire<ReturnType<typeof toMreTenantLeaseDto>>;
/** The request of `POST /mre-tenants/{mreTenantId}/lease/amend` (§37.13 rule 5): one of the three changes. */
export type AmendMreTenantLeaseInputDto = z.input<typeof amendMreTenantLeaseBody>;
/** Its `200` (rule 7): the lease after, the counts of the terms touched, and the drift warning of step 9 when there is one. */
export type AmendedMreTenantLeaseDto = MreTenantLeaseDto & {
  readonly affectedTerms: { readonly dueChanged: number; readonly withDeMatch: number; readonly withMrePayment: number };
  readonly details?: { readonly warnings: readonly { readonly code: 'MRE_LEASE_DRIFT'; readonly terms: readonly string[] }[] };
};
/** One open task „Mietplan in MRE prüfen“ (`GET /mre-lease-drifts`, §37.13, decided 2026-12-16): ids, terms, the time. */
export type MreLeaseDriftDto = Wire<ReturnType<typeof toMreLeaseDriftDto>>;
/** The answer of `POST /mre-tenants/{mreTenantId}/lease/drift-checked`. */
export interface MreLeaseDriftCheckDto {
  readonly mreTenantId: string;
  readonly checkedAuditRecordId: string;
  readonly recorded: boolean;
}
/** `GET /mre-rent-notices/sending` (api-design.md §37.12 question 7): whether this installation lets the cockpit send. */
export interface RentNoticeSendingDto {
  readonly enabled: boolean;
}
/** The request of `POST /mre-rent-notices/send` (§37.12 rule 4): one Tenant, one term, one template. */
export type SendRentNoticeInputDto = z.input<typeof sendRentNoticeBody>;
/** Its answer: `outcome` is SENT, NOT_SENT, NOT_RECORDED or UNKNOWN; `sentAt` when the command handled the sending. */
export type RentNoticeSendDto = RentNoticeSendAnswer;
