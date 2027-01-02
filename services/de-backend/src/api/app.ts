import express, { type Express } from 'express';
import type { PrincipalVerifier } from '../application/index.js';
import { principalOf, requireDeAccess } from './access-middleware.js';
import { acquisitionCostRoutes, type AcquisitionCostCommands } from './acquisition-costs.js';
import { acquisitionRoutes, type AcquisitionCommands } from './acquisitions.js';
import { noStore, unconditionalReads } from './caching.js';
import { depreciationAssetRoutes, type DepreciationAssetCommandsWithVersions } from './depreciation-assets.js';
import { errorHandler } from './errors.js';
import { optionsAsExpress4, slashAfterMountAsExpress4 } from './express-compat.js';
import { exportRoutes, type ExportCommands } from './exports.js';
import { financialAccountRoutes, type FinancialAccountCommands } from './financial-accounts.js';
import { financialCategoryRoutes, type FinancialCategoryQueries } from './financial-categories.js';
import { importRoutes, type ImportCommands } from './imports.js';
import { costClassificationRoutes, type CostClassificationCommands } from './acquisition-cost-classifications.js';
import { purchasePartConfirmationRoutes, type PurchasePartConfirmationCommands } from './purchase-part-confirmations.js';
import { laterItemClassificationRoutes, type LaterItemClassificationCommands } from './later-item-classifications.js';
import { useStatementRoutes, type UseStatementCommands } from './use-statements.js';
import { constructionPeriodInterestRoutes, type ConstructionPeriodInterestCommands } from './construction-period-interest.js';
import { landBuildingAllocationRoutes, type LandBuildingAllocationCommands } from './land-building-allocations.js';
import { loanAllocationRoutes, type LoanAllocationCommands } from './loan-allocations.js';
import { loanBorrowerChangeRoutes, type LoanBorrowerChangeCommands } from './loan-borrower-changes.js';
import { loanDebtRoutes, type LoanDebtCommands } from './loan-debt.js';
import { loanTermsRoutes, type LoanTermsCommands } from './loan-terms.js';
import { loanRoutes, type LoanCommands } from './loans.js';
import { securityDepositRoutes, type SecurityDepositCommands } from './security-deposits.js';
import { taxationRoutes, type TaxationCommands } from './tax-classifications.js';
import { taxStatementRoutes, type TaxStatementCommands } from './tax-statements.js';
import { ownerAllocationRoutes, type OwnerAllocationCommands } from './owner-allocation.js';
import { ownershipRoutes, type OwnershipCommands } from './ownerships.js';
import { partyRoutes, type PartyCommands } from './parties.js';
import { externalReferenceRoutes, type ExternalReferenceCommands } from './party-external-references.js';
import { mrePropertyRoutes, type MrePropertyCommands } from './mre-properties.js';
import { mreTenantLeaseRoutes, type MreTenantLeaseCommands } from './mre-tenant-lease.js';
import { rentNoticeRoutes, type RentNoticeCommands } from './mre-rent-notices.js';
import { propertyReferenceRoutes, type PropertyReferenceCommands } from './property-references.js';
import type { RateLimiter } from './rate-limit.js';
import { requestLog, type RequestLogOptions } from './request-log.js';
import { rentReconciliationRoutes, type RentReconciliationCommands } from './rent-reconciliations.js';
import { rentalContractReferenceRoutes, type RentalContractReferenceCommands } from './rental-contract-references.js';
import { transactionRoutes, type TransactionCommands } from './transactions.js';
import { wegAnnualStatementRoutes, type WegAnnualStatementCommands } from './weg-annual-statements.js';
import { wegEconomicPlanRoutes, type WegEconomicPlanCommands } from './weg-economic-plans.js';
import { wegSpecialAssessmentRoutes, type WegSpecialAssessmentCommands } from './weg-special-assessments.js';
import { wegRoutes, type WegCommands } from './wegs.js';
import { NO_QUERY, readQuery, refuseQuery } from './validation.js';

/**
 * HTTP application (ADR-026, api-design.md). Infrastructure is injected by the
 * composition root (`main.ts`), so the API layer never imports adapters directly.
 *
 * The commands come grouped per module, each group typed by its route factory's own interface: a new operation of a
 * module that is already wired changes that interface, its routes and `main.ts`, never this file (#89).
 */
export interface AppCommands {
  /** Property references (VC-1-01, VC-1-02). */
  readonly propertyReferences: PropertyReferenceCommands;
  /** MRE properties edited through the DE backend (VC-X-98, api-design.md §37.11). */
  readonly mreProperties: MrePropertyCommands;
  readonly mreTenantLeases: MreTenantLeaseCommands;
  readonly rentNotices: RentNoticeCommands;
  /** Parties (VC-2-01). */
  readonly parties: PartyCommands;
  /** Party external references (VC-2-02). */
  readonly externalReferences: ExternalReferenceCommands;
  /** Ownership and its changes (VC-2-03, VC-2-04). */
  readonly ownerships: OwnershipCommands;
  /** Acquisitions (VC-2-05, VC-2-07). */
  readonly acquisitions: AcquisitionCommands;
  /** Owner-level allocation (VC-2-09). */
  readonly ownerAllocation: OwnerAllocationCommands;
  /** Land/building allocation (VC-2-08). */
  readonly landBuildingAllocations: LandBuildingAllocationCommands;
  /** Acquisition costs and payment links (VC-2-06). */
  readonly acquisitionCosts: AcquisitionCostCommands;
  /** The classification of an acquisition cost (VC-X-42, §59D). */
  readonly costClassifications: CostClassificationCommands;
  /** The confirmation of an Acquisition's purchase parts (VC-X-147, §59J amendment of 2026-12-27). */
  readonly purchasePartConfirmations: PurchasePartConfirmationCommands;
  /** The documented classification of a separate asset's later item (VC-X-158, §59H amendment of 2027-01-01). */
  readonly laterItemClassifications: LaterItemClassificationCommands;
  /** §58ZA (VC-X-134): the use statements of a PropertyReference per tax year. */
  readonly useStatements: UseStatementCommands;
  /** Loans, including closing (VC-3-01, VC-3-07). */
  readonly loans: LoanCommands;
  readonly securityDeposits: SecurityDepositCommands;
  /** WEG and membership (VC-6-01). */
  readonly wegs: WegCommands;
  /** Wirtschaftsplan and Hausgeld proposal (VC-6-02). */
  readonly wegEconomicPlans: WegEconomicPlanCommands;
  readonly wegAnnualStatements: WegAnnualStatementCommands;
  readonly wegSpecialAssessments: WegSpecialAssessmentCommands;
  /** Tax rules, tax meanings and TaxClassification (VC-7-01, VC-7-02). */
  readonly taxation: TaxationCommands;
  /** VC-X-28 (§58E): acknowledgements and tax confirmations of the tax-year view. */
  readonly taxStatements: TaxStatementCommands;
  /** The construction-period records of Bauzeitzinsen (VC-X-36, §59E). */
  readonly constructionPeriodInterest: ConstructionPeriodInterestCommands;
  /** The minimal RentalContractReference with the rent's due day over time (VC-7-02). */
  readonly rentalContractReferences: RentalContractReferenceCommands;
  /** The DepreciationAsset and the rate of a year (VC-8-01). */
  readonly depreciationAssets: DepreciationAssetCommandsWithVersions;
  /** Rent reconciliation, coverage, suggestions, write-back and removal (VC-4-01 … VC-4-05). */
  readonly rentReconciliations: RentReconciliationCommands;
  /** Loan terms, schedule and payment proposal (VC-3-02, VC-3-04, VC-3-05). */
  readonly loanTerms: LoanTermsCommands;
  /** Remaining debt, payments and lender statements (VC-3-06). */
  readonly loanDebt: LoanDebtCommands;
  /** Loan allocation sets (VC-3-03). */
  readonly loanAllocations: LoanAllocationCommands;
  /** A dated history of a Loan's borrowers (VC-X-149). */
  readonly loanBorrowerChanges: LoanBorrowerChangeCommands;
  /** FinancialAccounts (VC-1-03). */
  readonly financialAccounts: FinancialAccountCommands;
  /** Transactions: create, read, splits, confirm, correct, reverse, amend, ignore, restore (VC-1-04 … VC-X-21). */
  readonly transactions: TransactionCommands;
  /** Bank import and its review items (VC-1-05, VC-1-06, VC-1-06a). */
  readonly imports: ImportCommands;
  /** Financial categories, read-only (VC-1-07). */
  readonly financialCategories: FinancialCategoryQueries;
  /** Data export: the Kassenbuch as CSV, a PropertyReference as JSON (VC-X-04, §58S). */
  readonly exports: ExportCommands;
}

export interface AppDependencies extends AppCommands {
  /** Resolves true when the DE backend can serve requests (e.g. PostgreSQL reachable). */
  readonly isReady: () => Promise<boolean>;
  /** Verifies MRE identity and Realm membership (VC-0-08). */
  readonly verifyPrincipal: PrincipalVerifier;
  /**
   * VC-X-10 (api-design.md §93A): where the request lines go and how the client address is tagged and found. `main.ts`
   * writes to stdout; without it (tests) the lines are dropped, the request id is still sent.
   */
  readonly requestLog?: RequestLogOptions;
  /** VC-X-10 (§93A rule 6): the limiter in front of the access guard; `main.ts` always passes it, a test may leave it out. */
  readonly rateLimiter?: RateLimiter;
}

const DROPPED: RequestLogOptions = { write: () => undefined, clientKey: () => '00000000' };

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  const log = deps.requestLog ?? DROPPED;
  // §93A rule 8: Express trusts exactly the one proxy address, nothing else (no `true`, no hop count, no subnet).
  if (log.trustedProxy !== undefined) app.set('trust proxy', log.trustedProxy);
  // VC-X-126 (api-design §16.2): no answer of the app may be kept by a browser or proxy.
  app.use(noStore);
  // §93A rules 1 and 3: right after noStore (which only sets a header), so every answer carries the id and is logged.
  app.use(requestLog(log));

  // Liveness: the process is up. Unauthenticated and free of data, for orchestrators.
  app.get('/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: dependencies are reachable. A failing or throwing check is "not ready".
  app.get('/health/ready', (_req, res) => {
    void deps
      .isReady()
      .catch(() => false)
      .then((ready) => {
        res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
      });
  });

  // Business API: every route below requires a verified principal with DE access.
  const api = express.Router();
  // VC-X-10 (§93A rule 6): the limiter before the access guard, so a blocked address never reaches MRE.
  if (deps.rateLimiter !== undefined) api.use(deps.rateLimiter.middleware);
  // VC-X-126 (api-design §16.2): no `304` under /api/v1; the ETag stays the version for If-Match.
  api.use(unconditionalReads);
  // VC-X-66: two routing answers of Express 4 kept on Express 5 (express-compat.ts).
  api.use(slashAfterMountAsExpress4);
  api.use(requireDeAccess(deps.verifyPrincipal));
  api.use(optionsAsExpress4(api));
  api.get('/health', (req, res) => {
    const query = readQuery(NO_QUERY, req);
    if (refuseQuery(res, query)) return;
    const principal = principalOf(res);
    res.json({ status: 'ok', mreRealmId: principal.mreRealmId });
  });
  api.use(propertyReferenceRoutes(deps.propertyReferences));
  api.use(mrePropertyRoutes(deps.mreProperties));
  api.use(mreTenantLeaseRoutes(deps.mreTenantLeases));
  api.use(rentNoticeRoutes(deps.rentNotices));
  api.use(partyRoutes(deps.parties));
  api.use(externalReferenceRoutes(deps.externalReferences));
  api.use(ownershipRoutes(deps.ownerships));
  api.use(acquisitionRoutes(deps.acquisitions));
  api.use(ownerAllocationRoutes(deps.ownerAllocation));
  api.use(landBuildingAllocationRoutes(deps.landBuildingAllocations));
  api.use(acquisitionCostRoutes(deps.acquisitionCosts));
  api.use(costClassificationRoutes(deps.costClassifications));
  api.use(purchasePartConfirmationRoutes(deps.purchasePartConfirmations));
  api.use(useStatementRoutes(deps.useStatements));
  api.use(loanRoutes(deps.loans));
  api.use(securityDepositRoutes(deps.securityDeposits));
  api.use(wegRoutes(deps.wegs));
  api.use(wegEconomicPlanRoutes(deps.wegEconomicPlans));
  api.use(wegAnnualStatementRoutes(deps.wegAnnualStatements));
  api.use(wegSpecialAssessmentRoutes(deps.wegSpecialAssessments));
  api.use(taxationRoutes(deps.taxation));
  api.use(taxStatementRoutes(deps.taxStatements));
  api.use(constructionPeriodInterestRoutes(deps.constructionPeriodInterest));
  api.use(rentalContractReferenceRoutes(deps.rentalContractReferences));
  api.use(depreciationAssetRoutes(deps.depreciationAssets));
  api.use(laterItemClassificationRoutes(deps.laterItemClassifications));
  api.use(rentReconciliationRoutes(deps.rentReconciliations));
  api.use(loanTermsRoutes(deps.loanTerms));
  api.use(loanDebtRoutes(deps.loanDebt));
  api.use(loanAllocationRoutes(deps.loanAllocations));
  api.use(loanBorrowerChangeRoutes(deps.loanBorrowerChanges));
  api.use(financialAccountRoutes(deps.financialAccounts));
  api.use(transactionRoutes(deps.transactions));
  api.use(importRoutes(deps.imports));
  api.use(financialCategoryRoutes(deps.financialCategories));
  api.use(exportRoutes(deps.exports));
  app.use('/api/v1', api);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  app.use(errorHandler);

  return app;
}
