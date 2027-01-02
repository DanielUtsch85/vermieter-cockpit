import type { Kysely } from 'kysely';
import {
  PostgresAcquisitionCostClassificationRepository,
  PostgresAcquisitionCostRepository,
  PostgresAcquisitionRepository,
  PostgresConstructionPeriodInterestRepository,
  PostgresCorrectionRepository,
  PostgresDepreciationAssetRepository,
  PostgresDepreciationScheduleSource,
  PostgresFinancialAccountRepository,
  PostgresFinancialCategoryRepository,
  PostgresImportBatchQueries,
  PostgresImportRepository,
  PostgresLandBuildingAllocationRepository,
  PostgresLoanAllocationRepository,
  PostgresLoanBorrowerPeriodRepository,
  PostgresLoanDebtRepository,
  PostgresLoanTermsRepository,
  PostgresOwnerAllocationSource,
  PostgresOwnershipRepository,
  PostgresPartyExternalReferenceRepository,
  PostgresPartyRepository,
  PostgresPropertyExportSnapshots,
  PostgresPropertyReferenceRepository,
  PostgresRentalContractReferenceRepository,
  PostgresRentReconciliationRepository,
  PostgresScheduleVersionRepository,
  PostgresSecurityDepositRepository,
  PostgresTaxClassificationRepository,
  PostgresTaxStatementRepository,
  PostgresPurchasePartConfirmationRepository,
  PostgresLaterItemClassificationRepository,
  PostgresUseStatementRepository,
  PostgresTransactionExport,
  PostgresTransactionQueries,
  PostgresTransactionRepository,
  PostgresTransactionSplitRepository,
  PostgresUnconfirmedTransactionRepository,
  PostgresWegAnnualStatementRepository,
  PostgresWegEconomicPlanRepository,
  PostgresWegRepository,
  PostgresWegSpecialAssessmentRepository,
  type Database,
} from './infrastructure/postgres/index.js';

/**
 * VC-X-141 (api-design.md §96A rule 1): the repositories `createCommands` builds, split from `composition.ts` for the
 * file-size limit. `overrides` (edge case 3) replaces exactly the named ones; every other one is built as in production.
 */
/** Every repository `createCommands` builds, one field each; the groups of `wiring.ts` build their own inside. */
export interface BackendRepositories {
  readonly propertyReferences: PostgresPropertyReferenceRepository;
  readonly financialAccounts: PostgresFinancialAccountRepository;
  readonly parties: PostgresPartyRepository;
  readonly externalReferences: PostgresPartyExternalReferenceRepository;
  readonly ownerships: PostgresOwnershipRepository;
  readonly acquisitions: PostgresAcquisitionRepository;
  readonly ownerAllocationSource: PostgresOwnerAllocationSource;
  readonly acquisitionCosts: PostgresAcquisitionCostRepository;
  readonly costClassifications: PostgresAcquisitionCostClassificationRepository;
  /** VC-X-147 (§59J amendment of 2026-12-27): the confirmation of an Acquisition's purchase parts. */
  readonly purchasePartConfirmations: PostgresPurchasePartConfirmationRepository;
  /** VC-X-158 (§59H amendment of 2027-01-01): the documented classification of a separate asset's later item. */
  readonly laterItemClassifications: PostgresLaterItemClassificationRepository;
  readonly useStatements: PostgresUseStatementRepository;
  readonly landBuildingAllocations: PostgresLandBuildingAllocationRepository;
  readonly constructionPeriodInterest: PostgresConstructionPeriodInterestRepository;
  readonly securityDeposits: PostgresSecurityDepositRepository;
  readonly wegs: PostgresWegRepository;
  readonly wegPlans: PostgresWegEconomicPlanRepository;
  readonly wegStatements: PostgresWegAnnualStatementRepository;
  readonly wegAssessments: PostgresWegSpecialAssessmentRepository;
  readonly taxClassifications: PostgresTaxClassificationRepository;
  readonly taxStatements: PostgresTaxStatementRepository;
  readonly rentalContractReferences: PostgresRentalContractReferenceRepository;
  readonly depreciationAssets: PostgresDepreciationAssetRepository;
  readonly depreciationScheduleSource: PostgresDepreciationScheduleSource;
  readonly scheduleVersions: PostgresScheduleVersionRepository;
  readonly rentReconciliations: PostgresRentReconciliationRepository;
  readonly loanTerms: PostgresLoanTermsRepository;
  readonly loanDebt: PostgresLoanDebtRepository;
  readonly loanAllocations: PostgresLoanAllocationRepository;
  readonly loanBorrowerPeriods: PostgresLoanBorrowerPeriodRepository;
  readonly transactions: PostgresTransactionRepository;
  readonly unconfirmedTransactions: PostgresUnconfirmedTransactionRepository;
  readonly corrections: PostgresCorrectionRepository;
  readonly transactionSplits: PostgresTransactionSplitRepository;
  readonly transactionQueries: PostgresTransactionQueries;
  readonly imports: PostgresImportRepository;
  readonly importBatchQueries: PostgresImportBatchQueries;
  readonly financialCategories: PostgresFinancialCategoryRepository;
  readonly transactionExport: PostgresTransactionExport;
  readonly propertyExportSnapshots: PostgresPropertyExportSnapshots;
}

/** The system clock: the wiring's clock when none is passed, as in `main.ts` (§96A, clock in the wiring, condition 1). */
export const systemClock = (): Date => new Date();

/**
 * Every repository of `createCommands` on `db`, a named one replaced by `overrides` (exactly that one). `now` reaches
 * the repositories that read the clock themselves (Entscheidung des Projektinhabers, 2026-12-27, Testuhr in der
 * Verdrahtung); without it they get the system clock. Nothing in the environment or the configuration sets it.
 */
export function createRepositories(db: Kysely<Database>, overrides: Partial<BackendRepositories> = {}, now: () => Date = systemClock): BackendRepositories {
  const taxClassifications = overrides.taxClassifications ?? new PostgresTaxClassificationRepository(db, undefined, now);
  const built: BackendRepositories = {
    propertyReferences: new PostgresPropertyReferenceRepository(db),
    financialAccounts: new PostgresFinancialAccountRepository(db),
    parties: new PostgresPartyRepository(db),
    externalReferences: new PostgresPartyExternalReferenceRepository(db),
    ownerships: new PostgresOwnershipRepository(db),
    acquisitions: new PostgresAcquisitionRepository(db),
    ownerAllocationSource: new PostgresOwnerAllocationSource(db),
    acquisitionCosts: new PostgresAcquisitionCostRepository(db),
    costClassifications: new PostgresAcquisitionCostClassificationRepository(db),
    purchasePartConfirmations: new PostgresPurchasePartConfirmationRepository(db),
    useStatements: new PostgresUseStatementRepository(db),
    landBuildingAllocations: new PostgresLandBuildingAllocationRepository(db),
    constructionPeriodInterest: new PostgresConstructionPeriodInterestRepository(db),
    securityDeposits: new PostgresSecurityDepositRepository(db),
    wegs: new PostgresWegRepository(db),
    wegPlans: new PostgresWegEconomicPlanRepository(db),
    wegStatements: new PostgresWegAnnualStatementRepository(db),
    wegAssessments: new PostgresWegSpecialAssessmentRepository(db),
    taxClassifications,
    taxStatements: new PostgresTaxStatementRepository(db),
    rentalContractReferences: new PostgresRentalContractReferenceRepository(db),
    // §59B: Depreciation reads the capitalised items through the tax repository's reader, in infrastructure/ (P8-D11).
    depreciationAssets: new PostgresDepreciationAssetRepository(db, { capitalizedSources: taxClassifications.capitalizedSources, now }),
    depreciationScheduleSource: new PostgresDepreciationScheduleSource(db, taxClassifications.capitalizedSources, now),
    laterItemClassifications: new PostgresLaterItemClassificationRepository(db, taxClassifications.capitalizedSources, now),
    // §60: the recorded schedule versions; the record command is behind the installation's switch.
    scheduleVersions: new PostgresScheduleVersionRepository(db, taxClassifications.capitalizedSources, now),
    rentReconciliations: new PostgresRentReconciliationRepository(db),
    loanTerms: new PostgresLoanTermsRepository(db),
    loanDebt: new PostgresLoanDebtRepository(db),
    loanAllocations: new PostgresLoanAllocationRepository(db),
    loanBorrowerPeriods: new PostgresLoanBorrowerPeriodRepository(db),
    transactions: new PostgresTransactionRepository(db),
    unconfirmedTransactions: new PostgresUnconfirmedTransactionRepository(db),
    corrections: new PostgresCorrectionRepository(db),
    transactionSplits: new PostgresTransactionSplitRepository(db),
    transactionQueries: new PostgresTransactionQueries(db),
    imports: new PostgresImportRepository(db),
    importBatchQueries: new PostgresImportBatchQueries(db),
    financialCategories: new PostgresFinancialCategoryRepository(db),
    transactionExport: new PostgresTransactionExport(db, now),
    propertyExportSnapshots: new PostgresPropertyExportSnapshots(db, now),
  };
  return { ...built, ...overrides };
}
