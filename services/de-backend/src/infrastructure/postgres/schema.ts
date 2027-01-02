import type { ColumnType, Generated } from 'kysely';

/**
 * Kysely table types for the DE database, matching the migrations. Snake_case
 * columns stay inside infrastructure; repositories map them to domain types.
 */

/** jsonb: written as a JSON string, read back parsed by `pg`. */
type Json<T> = ColumnType<T, string, string>;

export interface PropertyReferenceTable {
  id: Generated<string>;
  mre_realm_id: string;
  mre_property_id: string;
  external_reference_state: string;
  display_name: string | null;
  cached_address: Json<Record<string, string> | null> | null;
  /** NUMERIC: written and read as a decimal string. */
  cached_surface: string | null;
  last_refreshed_at: Date | null;
  last_observed_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface AuditRecordTable {
  id: Generated<string>;
  entity_type: string;
  entity_id: string;
  action: string;
  occurred_at: Generated<Date>;
  actor_type: 'USER' | 'SYSTEM';
  actor_id: string | null;
  metadata: Json<Record<string, unknown> | null> | null;
  previous_version: number | null;
  new_version: number | null;
  /** VC-X-24 Part 2 (migration 0091, replacing 0076's `pseudonymised_at`): when the contact values were erased; `NULL` on insert. */
  contact_erased_at: Generated<Date | null>;
  /** VC-X-24 Part 2 (migration 0091): when the names and the registration number were erased; `NULL` on insert. */
  identity_erased_at: Generated<Date | null>;
}

/** VC-X-24 Part 2 (migration 0091, §58U Amendment of 2026-12-27 rule 5): a hold on a Party's creation year. */
export interface AuditRetentionHoldTable {
  id: Generated<string>;
  mre_realm_id: string;
  party_id: string;
  year: number;
  reason: string;
  created_at: Generated<Date>;
  released_at: Date | null;
}

export interface FinancialAccountTable {
  id: Generated<string>;
  mre_realm_id: string;
  account_type: string;
  display_name: string;
  currency: string;
  iban: string | null;
  status: string;
  closed_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface PartyTable {
  id: Generated<string>;
  mre_realm_id: string;
  party_type: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  legal_name: string | null;
  registration_number: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  deactivated_at: Date | null;
  deactivation_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface PartyExternalReferenceTable {
  id: Generated<string>;
  party_id: string;
  mre_realm_id: string;
  system: string;
  entity_type: string;
  external_id: string;
  status: string;
  ended_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface OwnershipTable {
  id: Generated<string>;
  mre_realm_id: string;
  property_reference_id: string;
  owner_party_id: string;
  share_numerator: number;
  share_denominator: number;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char` (the pg driver would make them local Dates). */
  valid_from: string;
  valid_until: string | null;
  status: string;
  voided_at: Date | null;
  acquisition_id: string | null;
  void_reason: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface AcquisitionTable {
  id: Generated<string>;
  mre_realm_id: string;
  property_reference_id: string;
  status: string;
  purchase_price: string;
  currency: string;
  acquired_share_numerator: number;
  acquired_share_denominator: number;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  contract_date: string;
  economic_transfer_date: string | null;
  /** 0067 (§58N): set with the date by `POST …/economic-transfer-date`, `NULL` otherwise. */
  economic_transfer_recorded_at: Date | null;
  economic_transfer_source_references: string[] | null;
  /** 0072 (§58Q): set with its evidence by `POST …/align-ownerships-to-transfer`, `NULL` otherwise. */
  ownership_aligned_at: Date | null;
  ownership_alignment_source_references: string[] | null;
  /** 0073 (§58R): `economic_transfer_date`, stored by `acquisition_step` on the transition to `CONFIRMED`; `NULL` otherwise. */
  confirmed_ownership_start: string | null;
  land_registry_transfer_date: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  confirmed_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface AcquisitionPartyTable {
  acquisition_id: string;
  mre_realm_id: string;
  party_id: string;
  role: string;
  position: number;
}

export interface AcquisitionCostTable {
  id: Generated<string>;
  mre_realm_id: string;
  acquisition_id: string;
  category: string;
  amount: string;
  currency: string;
  /** `date` column: written as `YYYY-MM-DD`, read through `to_char`. */
  incurred_date: string | null;
  counterparty_party_id: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  status: string;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

/** §59D (VC-X-42, migration 0054): the purpose of one cost, superseded only (as `land_building_allocation`). */
export interface AcquisitionCostClassificationTable {
  id: Generated<string>;
  mre_realm_id: string;
  acquisition_id: string;
  cost_id: string;
  description: string;
  source_references: Generated<string[]>;
  review_state: string;
  advisor_party_id: string | null;
  notes: string | null;
  /** §59J amendment (VC-X-147, migration 0092): `SHARED` or `PROPERTY_ONLY`; the default `SHARED` for rows of before. */
  movable_part_share: Generated<string>;
  supersedes_id: string | null;
  superseded_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  created_txid: Generated<string>;
}

export interface AcquisitionCostClassificationPartTable {
  classification_id: string;
  position: number;
  purpose: string;
  amount: string;
  currency: string;
  created_txid: Generated<string>;
}

export interface AcquisitionPaymentTable {
  id: Generated<string>;
  mre_realm_id: string;
  acquisition_id: string;
  acquisition_cost_id: string | null;
  transaction_id: string;
  amount: string;
  currency: string;
  unlinked_at: Date | null;
  unlink_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface LoanTable {
  id: Generated<string>;
  mre_realm_id: string;
  status: string;
  lender_party_id: string;
  borrower_party_ids: string[];
  principal_original: string;
  currency: string;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  start_date: string;
  disbursement_date: string | null;
  maturity_date: string | null;
  contract_number: string | null;
  acquisition_id: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  closing_date: string | null;
  closing_reason: string | null;
  refinanced_by_loan_id: string | null;
  closing_note: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface SecurityDepositTable {
  id: Generated<string>;
  mre_realm_id: string;
  status: string;
  mre_tenant_id: string;
  expected_amount: string;
  currency: string;
  expected_amount_source: string;
  holding_financial_account_id: string | null;
  interest_bearing: boolean;
  notes: string | null;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  /** `date` column: written as `YYYY-MM-DD`, read through `to_char`. */
  closing_date: string | null;
  closing_reason: string | null;
  closing_note: string | null;
  held_at_closing: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegTable {
  id: Generated<string>;
  mre_realm_id: string;
  status: string;
  display_name: string;
  administrator_party_id: string | null;
  financial_year_start_month: number;
  notes: string | null;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegMembershipTable {
  id: Generated<string>;
  mre_realm_id: string;
  weg_id: string;
  property_reference_id: string;
  /** `numeric(12,3)`: written and read as text. */
  mea_numerator: string;
  mea_denominator: string;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  valid_from: string;
  valid_until: string | null;
  status: string;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegEconomicPlanTable {
  id: Generated<string>;
  mre_realm_id: string;
  membership_id: string;
  financial_year: number;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  effective_from: string;
  resolution_date: string | null;
  /** VC-7-02 (0046): the advances' due day, 1–31, or null. */
  advance_due_day: Generated<number | null>;
  /** `numeric` columns: written and read as text. */
  monthly_hausgeld: string;
  monthly_reserve_contribution: string;
  recoverable_costs: string;
  non_recoverable_costs: string;
  income: string | null;
  annual_reserve_contribution: string | null;
  currency: string;
  /** `jsonb`: an array of cost lines (api-design §49.5). */
  cost_lines: Generated<unknown>;
  status: string;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegAnnualStatementTable {
  id: Generated<string>;
  mre_realm_id: string;
  membership_id: string;
  financial_year: number;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  period_from: string;
  period_until: string;
  document_date: string | null;
  resolution_date: string | null;
  due_date: string | null;
  supersedes_id: string | null;
  superseded_by_id: string | null;
  /** `numeric` columns: written and read as text, signed. */
  recoverable_subtotal: string;
  non_recoverable_subtotal: string;
  total_costs: string;
  hausgeld_requested: string;
  hausgeld_paid: string;
  reserve_requested: string | null;
  reserve_paid: string | null;
  settlement_peak: string;
  settlement_result: string | null;
  currency: string;
  /** `jsonb`: the reserve section (api-design §50) or null. */
  reserve: unknown;
  status: string;
  confirmed_at: Date | null;
  confirmed_by: string | null;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegSpecialAssessmentTable {
  id: Generated<string>;
  mre_realm_id: string;
  membership_id: string;
  description: string;
  /** `date` column: written as `YYYY-MM-DD`, read through `to_char`. */
  resolution_date: string;
  purpose: string;
  /** `numeric` columns: written and read as text. */
  total_amount: string | null;
  unit_share: string;
  currency: string;
  /** `jsonb`: the instalments and the uses (api-design §51A). */
  instalments: unknown;
  uses: Generated<unknown>;
  status: string;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface WegStatementCostLineTable {
  id: Generated<string>;
  mre_realm_id: string;
  statement_id: string;
  position: number;
  account: string;
  cost_group: string;
  allocation_key: string;
  /** `numeric(15,3)`, written and read as text. */
  allocation_total: string | null;
  allocation_share: string | null;
  total_amount: string;
  unit_share: string;
  currency: string;
  classification: string;
  classification_source: string;
}

/** VC-X-149 (0101): a Loan's borrower period; `loan.borrower_party_ids` mirrors the latest `VALID` one. */
export interface LoanBorrowerPeriodTable {
  id: Generated<string>;
  mre_realm_id: string;
  loan_id: string;
  status: string;
  /** `date` column: written as `YYYY-MM-DD`, read through `to_char`. */
  valid_from: string;
  borrower_party_ids: string[];
  /** `NULL` only on the first period (the Loan's own list from its start date). */
  reason: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface LoanTermsTable {
  id: Generated<string>;
  mre_realm_id: string;
  loan_id: string;
  status: string;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  valid_from: string;
  interest_rate: string;
  repayment_model: string;
  scheduled_payment: string | null;
  first_payment_date: string;
  principal_at_start: string | null;
  fixed_rate_until: string | null;
  initial_repayment_rate: string | null;
  special_repayment_limit: string | null;
  /** §58O (VC-X-53, 0070): 1, 3, 6 or 12; default 1. */
  payment_interval_months: Generated<number>;
  currency: string;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface LoanBalanceStatementTable {
  id: Generated<string>;
  mre_realm_id: string;
  loan_id: string;
  status: string;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  statement_date: string;
  balance: string;
  currency: string;
  source: string;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

/** VC-X-137 (api-design §37.15, migration 0089): the user's acknowledgement of a returned rent; append-only. */
export interface RentReturnAcknowledgementTable {
  id: Generated<string>;
  mre_realm_id: string;
  reconciliation_id: string;
  return_transaction_id: string;
  acknowledged_at: Generated<Date>;
  acknowledged_by: string;
}

export interface RentPaymentReconciliationTable {
  id: Generated<string>;
  mre_realm_id: string;
  status: string;
  transaction_id: string;
  mre_tenant_id: string;
  mre_rent_term: string;
  matched_amount: string;
  currency: string;
  confidence: string | null;
  suggestion_reason: string | null;
  /** VC-X-136 (§37.14 rule 3): `OLDER_TERM_OPEN` and the older open term's key, both or none (migration 0088). */
  suggestion_hint: string | null;
  older_open_term: string | null;
  confirmed_at: Date | null;
  confirmed_by: string | null;
  released_at: Date | null;
  released_by: string | null;
  release_reason: string | null;
  rejected_at: Date | null;
  rejected_by: string | null;
  reject_reason: string | null;
  notes: string | null;
  mre_write_back_state: Generated<string>;
  mre_write_back_attempt_id: string | null;
  mre_write_back_lease_until: Date | null;
  mre_written_back_at: Date | null;
  mre_written_back_by: string | null;
  mre_payment: unknown;
  mre_write_back_error: string | null;
  mre_write_back_failed_at: Date | null;
  mre_last_lease_until: Date | null;
  mre_removed_at: Date | null;
  mre_removed_by: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface LoanAllocationSetTable {
  id: Generated<string>;
  mre_realm_id: string;
  loan_id: string;
  status: string;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  valid_from: string;
  basis: string;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
  /** 0077 (§58V): where the use of the funds is documented; required with an `OUTSIDE_LETTING` row. */
  use_evidence: string[] | null;
  /** 0085 (§58V amendment of 2026-12-22, VC-X-115): `SELF_USE` only on a set wholly outside letting, else `NULL`. */
  letting_end: string | null;
}

export interface LoanAllocationTable {
  set_id: string;
  mre_realm_id: string;
  position: number;
  /** 0077 (§58V): `null` exactly on the `OUTSIDE_LETTING` row. */
  property_reference_id: string | null;
  /** 0077: `LETTING` (default) or `OUTSIDE_LETTING`. */
  use: Generated<string>;
  /** `numeric` integers: written and read as text (exact, unbounded). */
  share_numerator: string;
  share_denominator: string;
  acquisition_id: string | null;
}

export interface LandBuildingAllocationTable {
  id: Generated<string>;
  mre_realm_id: string;
  acquisition_id: string;
  total_allocable_amount: string;
  land_amount: string;
  building_amount: string;
  currency: string;
  method: string;
  review_state: string;
  /** `date` column: written as `YYYY-MM-DD`, read through `to_char`. */
  effective_date: string;
  advisor_party_id: string | null;
  source_references: Generated<string[]>;
  notes: string | null;
  supersedes_id: string | null;
  superseded_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  /** §58T (VC-X-44, migration 0075): the comparison, all four set or none, and the reason (only with a comparison). */
  comparison_method: string | null;
  comparison_land_value: string | null;
  comparison_building_value: string | null;
  comparison_source_references: string[] | null;
  deviation_reason: string | null;
}

/** §59J (VC-X-114, migration 0086): a purchase-price share of an allocation for a separate asset, frozen with it. */
export interface LandBuildingAllocationMovablePartTable {
  allocation_id: string;
  mre_realm_id: string;
  position: number;
  property_reference_id: string;
  depreciation_asset_id: string;
  amount: string;
  currency: string;
  remaining_useful_life_months: number;
  remaining_useful_life_basis: string;
}

export interface IdempotencyKeyTable {
  mre_realm_id: string;
  scope: string;
  key: string;
  request_fingerprint: string;
  resource_id: string | null;
  result: Json<unknown> | null;
  created_at: Generated<Date>;
}

export interface LedgerTransactionTable {
  id: Generated<string>;
  mre_realm_id: string;
  financial_account_id: string;
  /** NUMERIC: written and read as a decimal string (money-column.ts). */
  amount: string;
  currency: string;
  direction: string;
  /** date: always read through to_char as `YYYY-MM-DD` (transaction-repository.ts), never as a JS Date. */
  booking_date: string;
  value_date: string | null;
  description: string | null;
  property_reference_id: string | null;
  provenance: string;
  status: string;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
  /** Import identity (§70); null for manual Transactions. */
  import_batch_id: string | null;
  external_transaction_id: string | null;
  counterparty_name_raw: string | null;
  counterparty_iban_raw: string | null;
  adapter_id: string | null;
  adapter_version: string | null;
  source_statement_key: string | null;
  source_row_key: string | null;
  content_fingerprint: string | null;
  /** Set when a review item's `CREATE` resolution created this Transaction (§20A). */
  import_review_item_id: string | null;
  /** The bank's running balance after the booking, as imported (§70.6); fixed after creation. */
  source_balance_after: string | null;
  /** Set exactly for confirmed Transactions (CONFIRMED, RECONCILED, CORRECTED). */
  confirmed_at: Date | null;
  confirmed_by: string | null;
  /** Correction chain (VC-1-11): the original this reversal or replacement belongs to. */
  correction_of_transaction_id: string | null;
  correction_role: string | null;
}

export interface ImportBatchTable {
  id: string;
  mre_realm_id: string;
  financial_account_id: string;
  adapter_id: string;
  adapter_version: string;
  source_filename: string | null;
  content_hash: string;
  provenance: string;
  status: string;
  transaction_count: number;
  duplicate_count: number;
  needs_review_count: number;
  error_count: number;
  skipped_count: number;
  rows: Json<unknown[]>;
  imported_at: Generated<Date>;
  imported_by: string;
  /** The continuity report (§70.6); null for a file without a balance column. */
  continuity: Json<unknown> | null;
  /** Why `continuity` is null (0079, VC-X-77); null while a report exists and for v2 batches stored before 0079. */
  continuity_missing: Generated<string | null>;
}

export interface ImportReviewItemTable {
  id: string;
  import_batch_id: string;
  mre_realm_id: string;
  financial_account_id: string;
  adapter_id: string;
  adapter_version: string;
  source_statement_key: string;
  source_row_key: string;
  content_fingerprint: string;
  normalized_row: Json<Record<string, unknown>>;
  ambiguity_reason: string;
  conflicting_transaction_ids: string[];
  prior_review_item_ids: string[];
  status: string;
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: Date | null;
  created_transaction_id: string | null;
  created_at: Generated<Date>;
}

export interface FinancialCategoryTable {
  id: Generated<string>;
  code: string;
  name: string;
  category_type: string;
  active: Generated<boolean>;
}

export interface TransactionSplitTable {
  id: Generated<string>;
  transaction_id: string;
  mre_realm_id: string;
  position: number;
  /** NUMERIC: written and read as a decimal string (money-column.ts). */
  amount: string;
  currency: string;
  financial_category_id: string;
  property_reference_id: string | null;
  /** VC-3-05; optional on insert (NULL: no Loan). */
  loan_id: Generated<string | null>;
  /** VC-5-02; optional on insert (NULL: no SecurityDeposit). */
  security_deposit_id: Generated<string | null>;
  weg_annual_statement_id: Generated<string | null>;
  weg_special_assessment_id: Generated<string | null>;
  description: string | null;
  created_at: Generated<Date>;
  created_by: string;
}

export interface TaxClassificationTable {
  id: Generated<string>;
  mre_realm_id: string;
  source_type: string;
  /** The source of VC-7-01 (api-design §57); later items add their columns. */
  transaction_split_id: string | null;
  tax_category: string;
  treatment: string | null;
  review_state: string;
  /** The applied rule as `ruleCode@version` (P7-D1): the registry is code, not a table. */
  rule_code: string;
  rule_version: number;
  advisor_party_id: string | null;
  notes: string | null;
  source_references: Generated<string[]>;
  supersedes_id: string | null;
  superseded_by: string | null;
  superseded_at: Date | null;
  created_at: Generated<Date>;
  created_by: string;
  version: Generated<number>;
  /** VC-7-02 (0046): the tax year overriding the rule, and the year a refund refunds. */
  tax_year: Generated<number | null>;
  refund_of_year: Generated<number | null>;
  /** The source of `DEPOSIT_CLOSING` (0046), with the closing it classifies (`date` as `YYYY-MM-DD`, `numeric` as text). */
  security_deposit_id: Generated<string | null>;
  deposit_closing_date: Generated<string | null>;
  deposit_retained_amount: Generated<string | null>;
  /** VC-7-03 (0047): the WEG sources, by row and position, with the amount (and date) classified. */
  weg_annual_statement_id: Generated<string | null>;
  weg_reserve_position: Generated<number | null>;
  weg_withdrawal_unit_share: Generated<string | null>;
  weg_special_assessment_id: Generated<string | null>;
  weg_use_position: Generated<number | null>;
  weg_use_date: Generated<string | null>;
  weg_use_unit_share: Generated<string | null>;
  /** VC-7-03 (0047): the fields of §58B and the second rule reference. */
  net_amount: Generated<string | null>;
  annually_recurring: Generated<boolean>;
  distribution_years: Generated<number | null>;
  mostly_residential_confirmed: Generated<boolean | null>;
  anschaffungsnahe_acquisition_id: Generated<string | null>;
  treatment_rule_code: Generated<string | null>;
  treatment_rule_version: Generated<number | null>;
  /** VC-X-36 (0055, §59E): the construction-period record of an interest split (Bauzeitzinsen). */
  construction_period_interest_id: Generated<string | null>;
  /** VC-X-38 (0058, §59F): the period of performance (`YYYY-MM-DD` via `to_char` on read) and whether its points are estimated. */
  performed_from: Generated<string | null>;
  performed_until: Generated<string | null>;
  performance_progress_estimated: Generated<boolean | null>;
  /** 0058: the inserting transaction (set by default), so the points are inserted only by it. */
  created_txid: Generated<string | null>;
  /** VC-X-38 Part 2 (0062, §59F): the parts in `tax_classification_treatment_part` (window part CAPITALIZED, rest DEDUCTIBLE). */
  partial_treatment: Generated<boolean>;
  /** VC-X-27 (0068, §58M): a cost line of `weg_annual_statement_id` by position, with its printed unit share as classified. */
  weg_cost_line_position: Generated<number | null>;
  weg_cost_line_unit_share: Generated<string | null>;
  /** VC-X-40 (0069, §58L L4): the recorded interest period of a Loan's interest split; both or neither. */
  interest_period_from: Generated<string | null>;
  interest_period_until: Generated<string | null>;
  /** VC-X-56 (0083, §58M Amendment): a `MAINTENANCE` cost line's measures evidenced one by one; `CAPITALIZED` needs it. */
  cost_line_itemized: Generated<boolean>;
  /**
   * VC-X-138 Part 2 (0093, §58B Amendment of 2026-12-27): `COUNTS`, `EXCLUDED` or `OPEN`, and with `EXCLUDED` its reason;
   * 0090's `anschaffungsnahe_extension` became `EXCLUDED`/`EXTENSION`.
   */
  anschaffungsnahe_treatment: Generated<string | null>;
  anschaffungsnahe_exclusion_reason: Generated<string | null>;
}

/** §59F (VC-X-38 Part 2, migration 0062): the two parts of a partial treatment, summing to the source's amount. */
export interface TaxClassificationTreatmentPartTable {
  classification_id: string;
  position: number;
  /** `null` exactly for position 0, the part before the transfer (VC-X-156, 0096). */
  treatment: string | null;
  amount: string;
  /** VC-X-156 (0096): the person's category of the part before the transfer (position 0 only). */
  category: Generated<string | null>;
  created_txid: Generated<string>;
}

/** §59F (VC-X-38, migration 0058): the evidenced cumulative shares of a classification's period of performance. */
export interface TaxClassificationPerformanceProgressTable {
  classification_id: string;
  position: number;
  through: string;
  amount: string;
  created_txid: Generated<string>;
}

/** §59E (VC-X-36, migration 0055): the facts of the interest of one financing of one Herstellung measure. */
export interface ConstructionPeriodInterestTable {
  id: Generated<string>;
  mre_realm_id: string;
  loan_id: string | null;
  measure: string;
  /** `date` columns as `YYYY-MM-DD` via `to_char` on read. */
  herstellung_from: string;
  herstellung_until: string | null;
  use_intent: string;
  advance_expense_deductible: boolean;
  building_funds_share_numerator: string;
  building_funds_share_denominator: string;
  earlier_years_treatment: string;
  source_references: string[];
  notes: string | null;
  review_state: string;
  advisor_party_id: string | null;
  status: Generated<string>;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface ConstructionPeriodInterestPropertyTable {
  record_id: string;
  mre_realm_id: string;
  property_reference_id: string;
}

/** VC-7-02 (0046, api-design §58A): the minimal RentalContractReference. */
export interface RentalContractReferenceTable {
  id: Generated<string>;
  mre_realm_id: string;
  mre_tenant_id: string;
  /** `jsonb`: `[{ validFrom, day }]`, checked by `rental_contract_reference_due_days_valid`. */
  rent_due_days: Generated<unknown>;
  notes: string | null;
  source_references: Generated<string[]>;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

/** VC-8-01 (0049, api-design §59): the DepreciationAsset; no basis, rate, start or amount. */
export interface DepreciationAssetTable {
  id: Generated<string>;
  mre_realm_id: string;
  property_reference_id: string;
  asset_type: string;
  status: string;
  building_completion_year: number | null;
  /** VC-8-03 (0051): a separate asset's facts, `null` on a building. `acquired_on` is a `date`, read as `YYYY-MM-DD`. */
  description: string | null;
  useful_life_years: number | null;
  useful_life_basis: string | null;
  acquired_on: string | null;
  source_references: Generated<string[]>;
  depreciation_method: string;
  review_state: string;
  advisor_party_id: string | null;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  version: Generated<number>;
}

/** VC-8-01 (0049): a shorter useful life per Acquisition, as rows of the asset. */
export interface DepreciationAssetUsefulLifeTable {
  asset_id: string;
  mre_realm_id: string;
  property_reference_id: string;
  acquisition_id: string;
  useful_life_years: number;
  evidence_source: string;
  /** `date`, read as `YYYY-MM-DD`. */
  evidence_date: string;
  evidence_document_reference: string | null;
  review_state: string;
  advisor_party_id: string | null;
  /**
   * VC-X-41 (0056, api-design §59G): the Bewertungsstichtag, apart from the document's `evidence_date`; `NULL` only on a
   * row from before 0056 that no write has touched since ("not stated", never read as the document date).
   */
  valuation_date: string | null;
  /** VC-X-41 (0056): the release note (Freigabevermerk), 1–500. */
  release_note: string | null;
  /**
   * VC-X-41 Part 2 (0061, api-design §59G): per owner, the declared AfA `{ partyId, throughYear, amount, evidenceReference }`
   * (`amount` a decimal string); `[]` for none.
   */
  declared_afa: ColumnType<DeclaredAfaRow[], string | undefined, string>;
  /**
   * VC-X-102 (api-design §59I): the first assessment year still open by the release; `NULL` for none (no backfill: a value
   * would be a statement nobody made). Checked against the contract year and today by the command, a plain year here.
   */
  first_open_year: ColumnType<number | null, number | null | undefined, number | null>;
  /**
   * VC-X-111 (0084, api-design §59I "Amendment: the release confirms the three values"): the switch month `S` and the
   * last month `L` the release confirmed (`YYYY-MM`, both or neither), only on an `ADVISOR_CONFIRMED` entry; the owners'
   * residual values in `depreciation_asset_useful_life_release_value`. No backfill.
   */
  released_switch_month: ColumnType<string | null, string | null | undefined, string | null>;
  released_last_month: ColumnType<string | null, string | null | undefined, string | null>;
  /**
   * VC-X-154 (0095, api-design §59I "Amendment: the release also confirms the forecast for the switch year"): the fourth
   * statement of the release, `true` exactly with a release under it, `NULL` otherwise (a release from before reads as
   * not released; no backfill).
   */
  released_switch_year_forecast: ColumnType<boolean | null, boolean | null | undefined, boolean | null>;
}

/** VC-X-111 (0084): one owner part's residual value `R_i` the release confirmed; removed with its entry. */
export interface DepreciationAssetUsefulLifeReleaseValueTable {
  asset_id: string;
  acquisition_id: string;
  mre_realm_id: string;
  /** `OWNER:{partyId}` or `NOT_OWNED`. */
  part_key: string;
  owner_party_id: string | null;
  /** NUMERIC: written and read as a decimal string. */
  amount: string;
  currency: string;
}

export interface DeclaredAfaRow {
  partyId: string;
  throughYear: number;
  amount: string;
  evidenceReference: string;
}

/** VC-X-37 (0053, api-design §59C): the method entry of a purchase, one per Acquisition of a building asset. */
export interface DepreciationAssetPurchaseMethodTable {
  asset_id: string;
  mre_realm_id: string;
  property_reference_id: string;
  acquisition_id: string;
  consideration: string;
  method: string;
  special_depreciation: string[];
  subsidies_received: boolean;
  new_building_by_conversion: boolean;
  other_special_case: boolean;
  other_special_case_note: string | null;
  evidence_source: string;
  /** `date`, read as `YYYY-MM-DD`. */
  evidence_date: string;
  evidence_document_reference: string | null;
  review_state: string;
  advisor_party_id: string | null;
  notes: string | null;
}

/** VC-8-03 (0051): the capitalised items a separate asset consists of, as rows; `asset_status` follows the asset's. */
export interface DepreciationAssetItemTable {
  asset_id: string;
  mre_realm_id: string;
  property_reference_id: string;
  asset_status: string;
  source_type: string;
  source_id: string;
  source_position: number | null;
  /** 0081 (VC-X-101, api-design §59H): `ACQUISITION_COST` or `ADDITION`. */
  role: Generated<string>;
  created_at: Generated<Date>;
  created_by: string;
}

/** 0060 (VC-X-28, api-design.md §58E): the acknowledgement of one attribution change of a PropertyReference and year. */
export interface TaxYearAcknowledgementTable {
  id: Generated<string>;
  mre_realm_id: string;
  property_reference_id: string;
  tax_year: number;
  audit_record_id: string;
  change_kind: string;
  change_entity_type: string;
  change_entity_id: string;
  change_recorded_at: Date;
  change_fingerprint: string;
  reason: string;
  acknowledged_at: Generated<Date>;
  acknowledged_by: string;
  status: string;
  withdrawn_at: Date | null;
  withdrawn_by: string | null;
  withdraw_reason: string | null;
  version: Generated<number>;
  created_txid: Generated<string>;
}

export interface TaxYearAcknowledgementItemTable {
  acknowledgement_id: string;
  mre_realm_id: string;
  source_id: string;
  /** 0065 (VC-X-50, §58I): `null` in no year, under a deposit kind only (the shape guard). */
  year_before: number | null;
  year_after: number | null;
}

/** 0063 (VC-X-48, §58G): an item of a part change, P's state and part (numeric as text, EUR) before and after. */
export interface TaxYearAcknowledgementPartItemTable {
  acknowledgement_id: string;
  mre_realm_id: string;
  source_type: string;
  source_id: string;
  tax_year: number;
  state_before: string;
  part_before: string | null;
  state_after: string;
  part_after: string | null;
}

/** 0060: the tax confirmation of a multi-entry `PURCHASE_PRICE` allocation set as a whole. */
export interface LoanAllocationTaxConfirmationTable {
  id: Generated<string>;
  mre_realm_id: string;
  allocation_set_id: string;
  reason: string;
  advisor_party_id: string | null;
  confirmed_at: Generated<Date>;
  confirmed_by: string;
  status: string;
  withdrawn_at: Date | null;
  withdrawn_by: string | null;
  withdraw_reason: string | null;
  version: Generated<number>;
}

/** §59J amendment (VC-X-147, migration 0092): a user's confirmation of the purchase parts of one Acquisition. */
export interface AcquisitionPurchasePartConfirmationTable {
  id: Generated<string>;
  mre_realm_id: string;
  acquisition_id: string;
  allocation_id: string;
  fingerprint: string;
  reason: string | null;
  confirmed_at: Generated<Date>;
  confirmed_by: string;
  status: string;
  withdrawn_at: Date | null;
  withdrawn_by: string | null;
  withdraw_reason: string | null;
  version: Generated<number>;
}

/**
 * §59H amendment of 2027-01-01 (VC-X-158, migration 0100): the user's documented classification of a later item of a
 * separate asset as acquisition cost of that asset, with the fingerprint over what was classified.
 */
export interface DepreciationLaterItemClassificationTable {
  id: Generated<string>;
  mre_realm_id: string;
  asset_id: string;
  property_reference_id: string;
  source_type: string;
  source_id: string;
  source_position: number | null;
  classification: string;
  reason: string;
  source_references: Generated<string[]>;
  fingerprint: string;
  classified_at: Generated<Date>;
  classified_by: string;
  status: string;
  withdrawn_at: Date | null;
  withdrawn_by: string | null;
  withdraw_reason: string | null;
  version: Generated<number>;
}

/** §58ZA (VC-X-134, migration 0098): a user's statement of a PropertyReference's use in one tax year. */
export interface UseStatementTable {
  id: Generated<string>;
  mre_realm_id: string;
  property_reference_id: string;
  tax_year: number;
  status: string;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  created_at: Generated<Date>;
  created_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
  /** `bigint`: read as a string; never written (the inserting transaction's). */
  created_txid: Generated<string>;
}

/** §58ZA (migration 0098): a period of a use statement; the inputs of a reduced rent exactly on `REDUCED_RENT`. */
export interface UseStatementPeriodTable {
  statement_id: string;
  mre_realm_id: string;
  position: number;
  /** `date` columns: written as `YYYY-MM-DD`, read through `to_char`. */
  period_from: string;
  period_until: string;
  use: string;
  agreed_rent_amount: string | null;
  agreed_rent_currency: string | null;
  agreed_rent_evidence: string[] | null;
  local_rent_amount: string | null;
  local_rent_currency: string | null;
  local_rent_basis: string | null;
  local_rent_evidence: string[] | null;
  forecast: string | null;
  forecast_evidence: string[] | null;
}

export interface Database {
  property_reference: PropertyReferenceTable;
  audit_record: AuditRecordTable;
  audit_retention_hold: AuditRetentionHoldTable;
  financial_account: FinancialAccountTable;
  idempotency_key: IdempotencyKeyTable;
  party: PartyTable;
  party_external_reference: PartyExternalReferenceTable;
  ownership: OwnershipTable;
  acquisition: AcquisitionTable;
  acquisition_party: AcquisitionPartyTable;
  acquisition_cost: AcquisitionCostTable;
  acquisition_payment: AcquisitionPaymentTable;
  acquisition_cost_classification: AcquisitionCostClassificationTable;
  acquisition_cost_classification_part: AcquisitionCostClassificationPartTable;
  land_building_allocation: LandBuildingAllocationTable;
  land_building_allocation_movable_part: LandBuildingAllocationMovablePartTable;
  loan: LoanTable;
  security_deposit: SecurityDepositTable;
  weg: WegTable;
  weg_membership: WegMembershipTable;
  weg_economic_plan: WegEconomicPlanTable;
  weg_annual_statement: WegAnnualStatementTable;
  weg_statement_cost_line: WegStatementCostLineTable;
  weg_special_assessment: WegSpecialAssessmentTable;
  loan_terms: LoanTermsTable;
  loan_borrower_period: LoanBorrowerPeriodTable;
  loan_allocation_set: LoanAllocationSetTable;
  loan_allocation: LoanAllocationTable;
  loan_balance_statement: LoanBalanceStatementTable;
  rent_payment_reconciliation: RentPaymentReconciliationTable;
  rent_return_acknowledgement: RentReturnAcknowledgementTable;
  ledger_transaction: LedgerTransactionTable;
  import_batch: ImportBatchTable;
  import_review_item: ImportReviewItemTable;
  financial_category: FinancialCategoryTable;
  transaction_split: TransactionSplitTable;
  tax_classification: TaxClassificationTable;
  tax_classification_performance_progress: TaxClassificationPerformanceProgressTable;
  tax_classification_treatment_part: TaxClassificationTreatmentPartTable;
  construction_period_interest: ConstructionPeriodInterestTable;
  construction_period_interest_property: ConstructionPeriodInterestPropertyTable;
  rental_contract_reference: RentalContractReferenceTable;
  depreciation_asset: DepreciationAssetTable;
  depreciation_asset_useful_life: DepreciationAssetUsefulLifeTable;
  depreciation_asset_useful_life_release_value: DepreciationAssetUsefulLifeReleaseValueTable;
  depreciation_asset_purchase_method: DepreciationAssetPurchaseMethodTable;
  depreciation_asset_item: DepreciationAssetItemTable;
  tax_year_acknowledgement: TaxYearAcknowledgementTable;
  tax_year_acknowledgement_item: TaxYearAcknowledgementItemTable;
  tax_year_acknowledgement_part_item: TaxYearAcknowledgementPartItemTable;
  loan_allocation_tax_confirmation: LoanAllocationTaxConfirmationTable;
  acquisition_purchase_part_confirmation: AcquisitionPurchasePartConfirmationTable;
  depreciation_later_item_classification: DepreciationLaterItemClassificationTable;
  use_statement: UseStatementTable;
  use_statement_period: UseStatementPeriodTable;
}
