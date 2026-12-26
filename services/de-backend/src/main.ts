import { createApp, createRateLimiter } from './api/index.js';
import { loadConfig } from './config.js';
import {
  closeFinancialAccount,
  exportProperty,
  exportTransactions,
  confirmTransaction,
  correctTransaction,
  reverseTransaction,
  getTransaction,
  listPropertyReferenceTransactions,
  listTransactions,
  amendTransaction,
  ignoreTransaction,
  restoreTransaction,
  amendParty,
  createFinancialAccount,
  getFinancialAccount,
  getPropertyReference,
  listFinancialAccounts,
  listPropertyReferences,
  createParty,
  amendDepreciationAsset,
  confirmDepreciationAsset,
  createDepreciationAsset,
  getDepreciationAsset,
  getDepreciationSchedule,
  getScheduleVersion,
  listScheduleVersions,
  recordScheduleVersion,
  listPropertyDepreciationAssets,
  voidDepreciationAsset,
  deactivateParty,
  createExternalReference,
  endExternalReference,
  listExternalReferences,
  changeOwnership,
  cancelAcquisition,
  confirmAcquisition,
  recordEconomicTransferDate,
  alignOwnershipsToTransfer,
  createCostClassification,
  constructionPeriodInterestCommands,
  createLandBuildingAllocation,
  listCostClassifications,
  listLandBuildingAllocations,
  getOwnerAllocation,
  createAcquisitionCost,
  voidAcquisitionCost,
  listAcquisitionCosts,
  linkAcquisitionPayment,
  unlinkAcquisitionPayment,
  listAcquisitionPayments,
  createDeposit,
  getDeposit,
  listDeposits,
  amendDeposit,
  voidDeposit,
  closeDeposit,
  reopenDeposit,
  createEconomicPlan,
  getEconomicPlan,
  listEconomicPlans,
  voidEconomicPlan,
  getHausgeldProposal,
  amendSpecialAssessment,
  createSpecialAssessment,
  getSpecialAssessment,
  listSpecialAssessments,
  replaceAssessmentUses,
  voidSpecialAssessment,
  confirmAnnualStatement,
  createAnnualStatement,
  getAnnualStatement,
  getSettlementProposal,
  getStatementComparison,
  listAnnualStatements,
  replaceAnnualStatement,
  voidAnnualStatement,
  createWeg,
  getWeg,
  listWegs,
  amendWeg,
  voidWeg,
  createMembership,
  getMembership,
  listMemberships,
  readUnitMemberships,
  amendMembership,
  endMembership,
  voidMembership,
  createReconciliation,
  getReconciliation,
  listReconciliations,
  releaseReconciliation,
  getTermCoverage,
  getTransactionCoverage,
  suggestReconciliations,
  confirmReconciliation,
  rejectReconciliation,
  writeBackToMre,
  getReconciliationWithPresence,
  getRentSplitProposal,
  getMonthTerms,
  getReturnHint,
  acknowledgeReturn,
  getTenantTerms,
  getTenantHistory,
  listRentTenants,
  removeFromMre,
  createBalanceStatement,
  createLoanTerms,
  getLoanPayments,
  getRemainingDebt,
  listBalanceStatements,
  voidBalanceStatement,
  listLoanTerms,
  voidLoanTerms,
  getLoanSchedule,
  getPaymentProposal,
  createLoanAllocation,
  getLoanAllocationOn,
  listLoanAllocations,
  listPropertyLoans,
  voidLoanAllocation,
  createAcquisition,
  getAcquisition,
  listAcquisitions,
  listPropertyAcquisitions,
  closeOwnership,
  createOwnership,
  getOwnership,
  readPropertyOwnerships,
  voidOwnership,
  getParty,
  listParties,
  createManualTransaction,
  getFinancialCategory,
  getImportBatch,
  listImportBatches,
  importBankStatement,
  linkPropertyReference,
  listFinancialCategories,
  listReviewItems,
  refreshPropertyReference,
  resolveReviewItem,
  setTransactionSplits,
  createTaxClassification,
  getTaxClassification,
  getTaxMeaning,
  getDepositTaxMeaning,
  getAnschaffungsnaheCheck,
  getUseTaxMeaning,
  getWithdrawalTaxMeaning,
  createRentalContractReference,
  getRentalContractReference,
  listRentalContractReferences,
  amendRentalContractReference,
  getTaxRule,
  listTaxClassificationHistory,
  listTaxMeanings,
  getTaxYearView,
  acknowledgeAttributionChange,
  confirmAllocationSet,
  listAcknowledgements,
  listConfirmations,
  withdrawAcknowledgement,
  withdrawConfirmation,
  listTaxRules,
  reviewTaxClassification,
} from './application/index.js';
import {
  PostgresFinancialAccountRepository,
  PostgresPartyRepository,
  PostgresPartyExternalReferenceRepository,
  PostgresOwnershipRepository,
  PostgresAcquisitionCostRepository,
  PostgresAcquisitionCostClassificationRepository,
  PostgresConstructionPeriodInterestRepository,
  PostgresLandBuildingAllocationRepository,
  PostgresSecurityDepositRepository,
  PostgresWegRepository,
  PostgresWegAnnualStatementRepository,
  PostgresWegEconomicPlanRepository,
  PostgresWegSpecialAssessmentRepository,
  PostgresTaxClassificationRepository,
  PostgresTaxStatementRepository,
  PostgresDepreciationAssetRepository,
  PostgresDepreciationScheduleSource,
  PostgresScheduleVersionRepository,
  PostgresRentalContractReferenceRepository,
  PostgresLoanDebtRepository,
  PostgresLoanTermsRepository,
  PostgresLoanAllocationRepository,
  PostgresRentReconciliationRepository,
  PostgresRentReturnHints,
  PostgresRentTenantTermQueries,
  PostgresOwnerAllocationSource,
  PostgresAcquisitionRepository,
  PostgresFinancialCategoryRepository,
  PostgresImportRepository,
  PostgresImportBatchQueries,
  PostgresPropertyReferenceRepository,
  PostgresCorrectionRepository,
  PostgresTransactionQueries,
  PostgresTransactionExport,
  PostgresPropertyExportSnapshots,
  PostgresUnconfirmedTransactionRepository,
  PostgresTransactionRepository,
  PostgresTransactionSplitRepository,
  checkStoredRuleReferences,
  createDatabase,
  purgeExpiredIdempotencyKeys,
  startIdempotencyKeyCleanup,
  pseudonymiseDueAuditRecords,
  startAuditPseudonymisation,
  createPool,
  isDatabaseReachable,
  exitUnlessFitToStart,
} from './infrastructure/postgres/index.js';
import { sha256Fingerprinter } from './infrastructure/hashing/index.js';
import { findBankStatementAdapter } from './integrations/bank-import/index.js';
import { HttpMreClient } from './integrations/mre/index.js';
import {
  cachingPrincipalVerifier,
  mrePrincipalVerifier,
  mrePropertyLookup,
  mreRentTermLookup,
  mreTenantDepositReader,
  mreMonthReader,
  mreTenantRentsReader,
  mreRentBreakdownReader,
  mreWriteBackTermReader,
  mreWriteBackTermWriter,
  mreRentTermReader,
  mreTenantLookup,
  mreEditCommands,
  rentNoticeCommands,
  loanCommands,
} from './wiring.js';
import { clientTagger, processLog, writeStdout } from './observability.js';

/** Composition root: wires configuration, infrastructure and the HTTP app. */
const config = loadConfig(process.env);
const pool = createPool(config.DATABASE_URL);
const db = createDatabase(pool);
const mreClient = new HttpMreClient({ apiBaseUrl: config.MRE_API_URL, timeoutMs: config.MRE_TIMEOUT_MS });
const propertyReferences = {
  repository: new PostgresPropertyReferenceRepository(db),
  lookupMreProperty: mrePropertyLookup(mreClient),
};
const financialAccounts = new PostgresFinancialAccountRepository(db);
const parties = new PostgresPartyRepository(db);
const externalReferences = new PostgresPartyExternalReferenceRepository(db);
const ownerships = new PostgresOwnershipRepository(db);
const acquisitions = new PostgresAcquisitionRepository(db);
const acquisitionCosts = new PostgresAcquisitionCostRepository(db);
const constructionPeriodInterest = new PostgresConstructionPeriodInterestRepository(db);
const securityDeposits = new PostgresSecurityDepositRepository(db);
const wegs = new PostgresWegRepository(db);
const wegPlans = new PostgresWegEconomicPlanRepository(db);
const wegStatements = new PostgresWegAnnualStatementRepository(db);
const wegAssessments = new PostgresWegSpecialAssessmentRepository(db);
const taxClassifications = new PostgresTaxClassificationRepository(db);
const taxStatements = new PostgresTaxStatementRepository(db);
const rentalContractReferences = new PostgresRentalContractReferenceRepository(db);
// §59B: Depreciation reads the capitalised items through the tax repository's reader, in infrastructure/ (P8-D11).
const depreciationAssets = new PostgresDepreciationAssetRepository(db, { capitalizedSources: taxClassifications.capitalizedSources });
// §60: the recorded schedule versions; the record command is behind the installation's switch, read once above.
const scheduleVersions = new PostgresScheduleVersionRepository(db, taxClassifications.capitalizedSources);
const loanTerms = new PostgresLoanTermsRepository(db);
const loanAllocations = new PostgresLoanAllocationRepository(db);
const loanDebt = new PostgresLoanDebtRepository(db);
const rentReconciliations = new PostgresRentReconciliationRepository(db);
const rentTenantTerms = new PostgresRentTenantTermQueries(db);
// §37.15 (VC-X-137): the return hints, computed on read, and their acknowledgement.
const rentReturnHints = new PostgresRentReturnHints(db);
const imports = new PostgresImportRepository(db);
const transactions = new PostgresTransactionRepository(db);
const unconfirmed = new PostgresUnconfirmedTransactionRepository(db);
const categories = new PostgresFinancialCategoryRepository(db);
// VC-X-10 (api-design.md §93A): a JSON line per request on stdout, the limiter before the guard; start line without address.
const rateLimiter = createRateLimiter({
  signin: config.DE_RATE_LIMIT_SIGNIN,
  requests: config.DE_RATE_LIMIT_REQUESTS,
  requestsPerMinute: config.DE_RATE_LIMIT_REQUESTS_PER_MINUTE,
});
const app = createApp({
  requestLog: { write: writeStdout, clientKey: clientTagger(), trustedProxy: config.DE_TRUSTED_PROXY },
  rateLimiter,
  isReady: () => isDatabaseReachable(pool),
  verifyPrincipal: cachingPrincipalVerifier(mrePrincipalVerifier(mreClient)),
  propertyReferences: {
    link: linkPropertyReference(propertyReferences),
    refresh: refreshPropertyReference(propertyReferences),
    get: getPropertyReference({ repository: propertyReferences.repository }),
    list: listPropertyReferences({ repository: propertyReferences.repository }),
  },
  // §37.11 (VC-X-98) and §37.13 (VC-X-103): MRE's property and a Tenant's lease, read from the Realm's lists and changed by a PATCH under
  // the caller's own token; §37.12 (VC-X-100): the sending.
  ...mreEditCommands(mreClient, db, sha256Fingerprinter),
  rentNotices: rentNoticeCommands(mreClient, db, config, sha256Fingerprinter),
  parties: {
    create: createParty({ repository: parties }),
    get: getParty({ repository: parties }),
    list: listParties({ repository: parties }),
    amend: amendParty({ repository: parties }),
    deactivate: deactivateParty({ repository: parties }),
  },
  externalReferences: {
    create: createExternalReference({ repository: externalReferences, lookupMreTenant: mreTenantLookup(mreClient) }),
    end: endExternalReference({ repository: externalReferences }),
    list: listExternalReferences({ repository: externalReferences }),
  },
  ownerships: {
    create: createOwnership({ repository: ownerships }),
    get: getOwnership({ repository: ownerships }),
    close: closeOwnership({ repository: ownerships }),
    void: voidOwnership({ repository: ownerships }),
    read: readPropertyOwnerships({ repository: ownerships }),
    change: changeOwnership({ repository: ownerships }),
  },
  acquisitions: {
    create: createAcquisition({ repository: acquisitions }),
    get: getAcquisition({ repository: acquisitions }),
    list: listAcquisitions({ repository: acquisitions }),
    listForPropertyReference: listPropertyAcquisitions({ repository: acquisitions, propertyReferences: propertyReferences.repository }),
    cancel: cancelAcquisition({ repository: acquisitions }),
    confirm: confirmAcquisition({ repository: acquisitions }),
    recordEconomicTransferDate: recordEconomicTransferDate({ repository: acquisitions }),
    alignOwnershipsToTransfer: alignOwnershipsToTransfer({ repository: acquisitions }),
  },
  ownerAllocation: { get: getOwnerAllocation({ source: new PostgresOwnerAllocationSource(db) }) },
  constructionPeriodInterest: constructionPeriodInterestCommands(constructionPeriodInterest),
  costClassifications: {
    create: createCostClassification({ repository: new PostgresAcquisitionCostClassificationRepository(db) }),
    list: listCostClassifications({ repository: new PostgresAcquisitionCostClassificationRepository(db) }),
  },
  landBuildingAllocations: {
    create: createLandBuildingAllocation({ repository: new PostgresLandBuildingAllocationRepository(db) }),
    list: listLandBuildingAllocations({ repository: new PostgresLandBuildingAllocationRepository(db) }),
  },
  acquisitionCosts: {
    createCost: createAcquisitionCost({ repository: acquisitionCosts }),
    voidCost: voidAcquisitionCost({ repository: acquisitionCosts }),
    listCosts: listAcquisitionCosts({ repository: acquisitionCosts }),
    linkPayment: linkAcquisitionPayment({ repository: acquisitionCosts }),
    unlinkPayment: unlinkAcquisitionPayment({ repository: acquisitionCosts }),
    listPayments: listAcquisitionPayments({ repository: acquisitionCosts }),
  },
  loans: loanCommands(db),
  securityDeposits: {
    create: createDeposit({ repository: securityDeposits, readMreTenant: mreTenantDepositReader(mreClient) }),
    get: getDeposit({ repository: securityDeposits, readMreTenant: mreTenantDepositReader(mreClient) }),
    list: listDeposits({ repository: securityDeposits }),
    amend: amendDeposit({ repository: securityDeposits }),
    void: voidDeposit({ repository: securityDeposits }),
    close: closeDeposit({ repository: securityDeposits }),
    reopen: reopenDeposit({ repository: securityDeposits }),
  },
  wegs: {
    createWeg: createWeg({ repository: wegs }),
    getWeg: getWeg({ repository: wegs }),
    listWegs: listWegs({ repository: wegs }),
    amendWeg: amendWeg({ repository: wegs }),
    voidWeg: voidWeg({ repository: wegs }),
    createMembership: createMembership({ repository: wegs }),
    getMembership: getMembership({ repository: wegs }),
    listMemberships: listMemberships({ repository: wegs }),
    readUnitMemberships: readUnitMemberships({ repository: wegs }),
    amendMembership: amendMembership({ repository: wegs }),
    endMembership: endMembership({ repository: wegs }),
    voidMembership: voidMembership({ repository: wegs }),
  },
  wegEconomicPlans: {
    create: createEconomicPlan({ repository: wegPlans }),
    get: getEconomicPlan({ repository: wegPlans }),
    list: listEconomicPlans({ repository: wegPlans }),
    void: voidEconomicPlan({ repository: wegPlans }),
    hausgeldProposal: getHausgeldProposal({ repository: wegPlans }),
  },
  wegAnnualStatements: {
    create: createAnnualStatement({ repository: wegStatements }),
    get: getAnnualStatement({ repository: wegStatements }),
    list: listAnnualStatements({ repository: wegStatements }),
    replace: replaceAnnualStatement({ repository: wegStatements }),
    confirm: confirmAnnualStatement({ repository: wegStatements }),
    void: voidAnnualStatement({ repository: wegStatements }),
    comparison: getStatementComparison({ repository: wegStatements }),
    settlementProposal: getSettlementProposal({ repository: wegStatements }),
  },
  wegSpecialAssessments: {
    create: createSpecialAssessment({ repository: wegAssessments }),
    get: getSpecialAssessment({ repository: wegAssessments }),
    list: listSpecialAssessments({ repository: wegAssessments }),
    amend: amendSpecialAssessment({ repository: wegAssessments }),
    replaceUses: replaceAssessmentUses({ repository: wegAssessments }),
    void: voidSpecialAssessment({ repository: wegAssessments }),
  },
  taxation: {
    create: createTaxClassification({ repository: taxClassifications }),
    get: getTaxClassification({ repository: taxClassifications }),
    history: listTaxClassificationHistory({ repository: taxClassifications }),
    review: reviewTaxClassification({ repository: taxClassifications }),
    taxMeaning: getTaxMeaning({ repository: taxClassifications }),
    depositTaxMeaning: getDepositTaxMeaning({ repository: taxClassifications }),
    withdrawalTaxMeaning: getWithdrawalTaxMeaning({ repository: taxClassifications }),
    useTaxMeaning: getUseTaxMeaning({ repository: taxClassifications }),
    anschaffungsnahe: getAnschaffungsnaheCheck({ repository: taxClassifications }),
    taxMeanings: listTaxMeanings({ repository: taxClassifications }),
    taxYear: getTaxYearView({ repository: taxClassifications, fingerprinter: sha256Fingerprinter }),
    listRules: listTaxRules(),
    getRule: getTaxRule(),
  },
  taxStatements: {
    acknowledge: acknowledgeAttributionChange({ repository: taxStatements, fingerprinter: sha256Fingerprinter }),
    listAcknowledgements: listAcknowledgements({ repository: taxStatements }),
    withdrawAcknowledgement: withdrawAcknowledgement({ repository: taxStatements }),
    confirm: confirmAllocationSet({ repository: taxStatements }),
    listConfirmations: listConfirmations({ repository: taxStatements }),
    withdrawConfirmation: withdrawConfirmation({ repository: taxStatements }),
  },
  rentalContractReferences: {
    create: createRentalContractReference({ repository: rentalContractReferences, lookupMreTenant: mreTenantLookup(mreClient) }),
    get: getRentalContractReference({ repository: rentalContractReferences }),
    list: listRentalContractReferences({ repository: rentalContractReferences }),
    amend: amendRentalContractReference({ repository: rentalContractReferences }),
  },
  depreciationAssets: {
    create: createDepreciationAsset({ repository: depreciationAssets }),
    get: getDepreciationAsset({ repository: depreciationAssets }),
    listForPropertyReference: listPropertyDepreciationAssets({ repository: depreciationAssets }),
    amend: amendDepreciationAsset({ repository: depreciationAssets }),
    confirm: confirmDepreciationAsset({ repository: depreciationAssets }),
    void: voidDepreciationAsset({ repository: depreciationAssets }),
    schedule: getDepreciationSchedule({
      source: new PostgresDepreciationScheduleSource(db, taxClassifications.capitalizedSources),
      recordingEnabled: config.DEPRECIATION_RECORDING_ENABLED,
      releasedStage: config.DEPRECIATION_RECORDING_STAGE,
      fingerprinter: sha256Fingerprinter,
    }),
    recordVersion: recordScheduleVersion({
      repository: scheduleVersions,
      recordingEnabled: config.DEPRECIATION_RECORDING_ENABLED,
      releasedStage: config.DEPRECIATION_RECORDING_STAGE,
      fingerprinter: sha256Fingerprinter,
    }),
    listVersions: listScheduleVersions({ repository: scheduleVersions }),
    getVersion: getScheduleVersion({ repository: scheduleVersions, fingerprinter: sha256Fingerprinter }),
  },
  rentReconciliations: {
    create: createReconciliation({ repository: rentReconciliations, lookupMreRentTerm: mreRentTermLookup(mreClient) }),
    get: getReconciliation({ repository: rentReconciliations }),
    list: listReconciliations({ repository: rentReconciliations }),
    release: releaseReconciliation({ repository: rentReconciliations }),
    termCoverage: getTermCoverage({ repository: rentReconciliations, readMreRentTerm: mreRentTermReader(mreClient) }),
    transactionCoverage: getTransactionCoverage({ repository: rentReconciliations }),
    suggest: suggestReconciliations({ repository: rentReconciliations, readMreMonth: mreMonthReader(mreClient) }),
    confirm: confirmReconciliation({ repository: rentReconciliations, readMreRentTerm: mreRentTermReader(mreClient) }),
    reject: rejectReconciliation({ repository: rentReconciliations }),
    // §37.4: the lease outlives a PATCH still in flight, assuming MRE finishes a request within twice the timeout.
    writeBack: writeBackToMre({
      repository: rentReconciliations,
      readTerm: mreWriteBackTermReader(mreClient),
      writeTerm: mreWriteBackTermWriter(mreClient),
      leaseMs: 2 * config.MRE_TIMEOUT_MS,
    }),
    getWithPresence: getReconciliationWithPresence({ repository: rentReconciliations, readTerm: mreWriteBackTermReader(mreClient) }),
    splitProposal: getRentSplitProposal({
      queries: new PostgresTransactionQueries(db),
      readBreakdown: mreRentBreakdownReader(mreClient),
      findLinkedPropertyReference: (mreRealmId, mrePropertyIds) => propertyReferences.repository.findLinkedIds(mreRealmId, mrePropertyIds),
    }),
    // §37.7 (#364): the Tenants from DE alone; a Tenant's terms from MRE's month reads beside DE's matches.
    tenants: listRentTenants({ queries: rentTenantTerms }),
    tenantTerms: getTenantTerms({ queries: rentTenantTerms, lookupMreTenant: mreTenantLookup(mreClient), readMreMonth: mreMonthReader(mreClient) }),
    // §37.8 (#440): every term of a month, one MRE month read beside DE's matches of the month.
    monthTerms: getMonthTerms({ queries: rentTenantTerms, readMreMonth: mreMonthReader(mreClient), returnHints: rentReturnHints }),
    returnHint: getReturnHint({ hints: rentReturnHints }),
    acknowledgeReturn: acknowledgeReturn({ hints: rentReturnHints }),
    // §37.10 rule 4 (VC-X-97): a Tenant's every term, one MRE call beside every DE match of the Tenant.
    tenantHistory: getTenantHistory({ queries: rentTenantTerms, readMreTenantRents: mreTenantRentsReader(mreClient) }),
    // §37.5: a removal waits one MRE timeout past the last lease (review on #82).
    removeFromMre: removeFromMre({
      repository: rentReconciliations,
      readTerm: mreWriteBackTermReader(mreClient),
      writeTerm: mreWriteBackTermWriter(mreClient),
      leaseMs: 2 * config.MRE_TIMEOUT_MS,
      marginMs: config.MRE_TIMEOUT_MS,
    }),
  },
  loanTerms: {
    create: createLoanTerms({ repository: loanTerms }),
    void: voidLoanTerms({ repository: loanTerms }),
    list: listLoanTerms({ repository: loanTerms }),
    schedule: getLoanSchedule({ repository: loanTerms }),
    proposal: getPaymentProposal({ repository: loanTerms }),
  },
  loanDebt: {
    remainingDebt: getRemainingDebt({ repository: loanDebt }),
    payments: getLoanPayments({ repository: loanDebt }),
    createStatement: createBalanceStatement({ repository: loanDebt }),
    voidStatement: voidBalanceStatement({ repository: loanDebt }),
    listStatements: listBalanceStatements({ repository: loanDebt }),
  },
  loanAllocations: {
    create: createLoanAllocation({ repository: loanAllocations }),
    void: voidLoanAllocation({ repository: loanAllocations }),
    list: listLoanAllocations({ repository: loanAllocations }),
    on: getLoanAllocationOn({ repository: loanAllocations }),
    propertyLoans: listPropertyLoans({ repository: loanAllocations }),
  },
  financialAccounts: {
    create: createFinancialAccount({ repository: financialAccounts }),
    close: closeFinancialAccount({ repository: financialAccounts }),
    get: getFinancialAccount({ repository: financialAccounts }),
    list: listFinancialAccounts({ repository: financialAccounts }),
  },
  transactions: {
    createManual: createManualTransaction({ repository: transactions }),
    confirm: confirmTransaction({ repository: transactions }),
    correct: correctTransaction({ repository: new PostgresCorrectionRepository(db) }),
    reverse: reverseTransaction({ repository: new PostgresCorrectionRepository(db) }),
    get: getTransaction({ queries: new PostgresTransactionQueries(db) }),
    list: listTransactions({ queries: new PostgresTransactionQueries(db) }),
    listForPropertyReference: listPropertyReferenceTransactions({
      queries: new PostgresTransactionQueries(db),
      propertyReferences: propertyReferences.repository,
    }),
    amend: amendTransaction({ repository: unconfirmed }),
    ignore: ignoreTransaction({ repository: unconfirmed }),
    restore: restoreTransaction({ repository: unconfirmed }),
    setSplits: setTransactionSplits({ repository: new PostgresTransactionSplitRepository(db) }),
  },
  imports: {
    importStatement: importBankStatement({ imports, accounts: financialAccounts, findAdapter: findBankStatementAdapter }),
    getBatch: getImportBatch({ imports }),
    // §32.6 (#369): the Realm's imports, newest first.
    listBatches: listImportBatches({ queries: new PostgresImportBatchQueries(db) }),
    listReviewItems: listReviewItems({ imports }),
    resolveReviewItem: resolveReviewItem({ imports }),
  },
  financialCategories: { list: listFinancialCategories({ categories }), get: getFinancialCategory({ categories }) },
  // VC-X-04 (§58S): both exports read in one snapshot each, from DE's rows only (no MRE call).
  exports: {
    transactions: exportTransactions({ queries: new PostgresTransactionExport(db) }),
    property: exportProperty({ snapshots: new PostgresPropertyExportSnapshots(db) }),
  },
});

// VC-X-63 (api-design.md §58Z rule 5): no migration here (`de-migrate` runs them as the owner); exits 1 as a superuser,
// an owner of the schema or on an unmigrated database, naming the remedy.
await exitUnlessFitToStart(pool, processLog.error);
// Every stored rule reference (Taxation's and Depreciation's, §59) resolves against the registry, or the start aborts
// naming the missing ones (§58).
try {
  const rules = await checkStoredRuleReferences(db);
  processLog.info(`tax rule references resolved: ${rules.length === 0 ? 'none stored' : rules.map((r) => `${r.ruleCode}@${r.version}`).join(', ')}`);
} catch (error) {
  processLog.error(String(error));
  await pool.end();
  process.exit(1);
}

// VC-X-12 (api-design.md §15 "Retention"): expired Idempotency-Keys deleted once now and once a day, no external
// scheduler; the interval is unref()'d and cleared on shutdown. The claim treats an expired key as new even before this.
const idempotencyCleanup = startIdempotencyKeyCleanup({
  purge: (now) => purgeExpiredIdempotencyKeys(db, now),
  log: processLog.info,
  logError: processLog.error,
});
await idempotencyCleanup.firstRun;
// VC-X-24 (api-design.md §58U): personal values in AMENDED history past ten years replaced by the marker, once now (also
// after a restore of an older copy, before the first response) and once a day; unref()'d, cleared on shutdown.
const auditPseudonymisation = startAuditPseudonymisation({
  pseudonymise: (now) => pseudonymiseDueAuditRecords(db, now),
  log: processLog.info,
  logError: processLog.error,
});
await auditPseudonymisation.firstRun;

const server = app.listen(config.PORT, (error?: Error) => {
  // Express 5 hands a listen error (a port in use) to this callback, where Express 4 left it unhandled and the process
  // stopped: thrown here, the start fails as before instead of logging "listening" without a server (VC-X-66).
  if (error !== undefined) throw error;
  processLog.info(`de-backend listening on port ${config.PORT}`);
  processLog.info(
    `depreciation schedule recording: ${config.DEPRECIATION_RECORDING_ENABLED ? 'enabled' : 'disabled'}, released stage ${config.DEPRECIATION_RECORDING_STAGE}`,
  );
  processLog.info(`sending rent notices: ${config.DE_ALLOW_SENDING_EMAILS ? 'enabled' : 'disabled'}`);
  processLog.info(
    `rate limit: client address from ${config.DE_TRUSTED_PROXY === undefined ? 'socket address' : 'X-Forwarded-For of the trusted proxy'}, sign-in ${config.DE_RATE_LIMIT_SIGNIN}, requests ${config.DE_RATE_LIMIT_REQUESTS} at ${config.DE_RATE_LIMIT_REQUESTS_PER_MINUTE} a minute`,
  );
});

function shutdown(signal: string): void {
  processLog.info(`${signal} received, shutting down`);
  idempotencyCleanup.stop();
  rateLimiter.stop();
  auditPseudonymisation.stop();
  server.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
