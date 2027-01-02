import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_baseline.js';
import * as m0002 from './0002_property_reference.js';
import * as m0003 from './0003_property_reference_refresh.js';
import * as m0004 from './0004_financial_account.js';
import * as m0005 from './0005_ledger_transaction.js';
import * as m0006 from './0006_bank_import.js';
import * as m0007 from './0007_import_review.js';
import * as m0008 from './0008_transaction_split.js';
import * as m0009 from './0009_confirm_transaction.js';
import * as m0010 from './0010_confirm_split_invariant.js';
import * as m0011 from './0011_correct_transaction.js';
import * as m0012 from './0012_reverse_transaction.js';
import * as m0013 from './0013_freeze_transaction_version.js';
import * as m0014 from './0014_reversal_mirrors_splits.js';
import * as m0015 from './0015_transaction_page_index.js';
import * as m0016 from './0016_party.js';
import * as m0017 from './0017_party_external_reference.js';
import * as m0018 from './0018_party_guards.js';
import * as m0019 from './0019_ownership.js';
import * as m0020 from './0020_acquisition.js';
import * as m0021 from './0021_acquisition_cost.js';
import * as m0022 from './0022_acquisition_confirm.js';
import * as m0023 from './0023_land_building_allocation.js';
import * as m0024 from './0024_loan.js';
import * as m0025 from './0025_loan_terms.js';
import * as m0026 from './0026_loan_allocation.js';
import * as m0027 from './0027_loan_payment.js';
import * as m0028 from './0028_loan_balance_statement.js';
import * as m0029 from './0029_loan_close.js';
import * as m0030 from './0030_rent_payment_reconciliation.js';
import * as m0031 from './0031_rent_reconciliation_suggestions.js';
import * as m0032 from './0032_rent_reconciliation_write_back.js';
import * as m0033 from './0033_rent_reconciliation_removal.js';
import * as m0034 from './0034_import_balance_identity.js';
import * as m0035 from './0035_correction_counterparty.js';
import * as m0036 from './0036_rent_suggestion_reasons.js';
import * as m0037 from './0037_security_deposit.js';
import * as m0038 from './0038_security_deposit_split.js';
import * as m0039 from './0039_security_deposit_close.js';
import * as m0040 from './0040_weg.js';
import * as m0041 from './0041_weg_plan_and_splits.js';
import * as m0042 from './0042_weg_annual_statement.js';
import * as m0043 from './0043_weg_statement_settlement.js';
import * as m0044 from './0044_weg_special_assessment.js';
import * as m0045 from './0045_tax_classification.js';
import * as m0046 from './0046_tax_year_and_income.js';
import * as m0047 from './0047_tax_weg_spending.js';
import * as m0048 from './0048_tax_year_view.js';
import * as m0049 from './0049_depreciation_asset.js';
import * as m0050 from './0050_acquisition_increase.js';
import * as m0051 from './0051_depreciation_separate_asset.js';
import * as m0052 from './0052_depreciation_schedule_version.js';
import * as m0053 from './0053_depreciation_purchase_method.js';
import * as m0054 from './0054_acquisition_cost_classification.js';
import * as m0055 from './0055_construction_period_interest.js';
import * as m0056 from './0056_shorter_life_valuation_date.js';
import * as m0057 from './0057_rent_due_day_evidence.js';
import * as m0058 from './0058_classification_performance.js';
import * as m0059 from './0059_shorter_life_valuation_not_after_evidence.js';
import * as m0060 from './0060_tax_year_acknowledgements.js';
import * as m0061 from './0061_shorter_life_declared_afa.js';
import * as m0062 from './0062_classification_partial_treatment.js';
import * as m0063 from './0063_tax_year_part_acknowledgements.js';
import * as m0064 from './0064_tax_year_further_inputs.js';
import * as m0065 from './0065_tax_year_deposit_and_correction_movers.js';
import * as m0066 from './0066_anschaffungsnahe_transfer_date.js';
import * as m0067 from './0067_acquisition_transfer_date_record.js';
import * as m0068 from './0068_hausgeld_cost_line_classification.js';
import * as m0069 from './0069_loan_interest_period.js';
import * as m0070 from './0070_loan_terms_payment_interval.js';
import * as m0071 from './0071_tax_year_loan_schedule_part_kinds.js';
import * as m0072 from './0072_ownership_extend_to_economic_transfer.js';
import * as m0073 from './0073_ownership_start_on_confirm.js';
import * as m0074 from './0074_idempotency_key_retention.js';
import * as m0075 from './0075_land_building_allocation_plausibility.js';
import * as m0076 from './0076_audit_record_pseudonymisation.js';
import * as m0077 from './0077_loan_allocation_outside_letting.js';
import * as m0078 from './0078_import_batch_list_index.js';
import * as m0079 from './0079_import_batch_continuity_missing.js';
import * as m0080 from './0080_shorter_life_first_open_year.js';
import * as m0081 from './0081_depreciation_asset_item_role.js';
import * as m0082 from './0082_schedule_version_year_parts.js';
import * as m0083 from './0083_hausgeld_cost_line_capitalized.js';
import * as m0084 from './0084_shorter_life_released_values.js';
import * as m0085 from './0085_loan_allocation_letting_end.js';
import * as m0086 from './0086_land_building_allocation_movable_part.js';
import * as m0087 from './0087_schedule_version_purchase_part.js';
import * as m0088 from './0088_rent_suggestion_hint.js';
import * as m0089 from './0089_rent_return_acknowledgement.js';
import * as m0090 from './0090_anschaffungsnahe_extension.js';
import * as m0091 from './0091_audit_value_classes_and_holds.js';
import * as m0092 from './0092_purchase_part_confirmation.js';
import * as m0093 from './0093_anschaffungsnahe_treatment.js';
import * as m0094 from './0094_distribution_82b_partial_sale_acknowledgement.js';
import * as m0095 from './0095_shorter_life_switch_year_forecast.js';
import * as m0096 from './0096_treatment_part_before_transfer.js';
import * as m0097 from './0097_shorter_life_declared_afa_from_start.js';
import * as m0098 from './0098_use_statement.js';
import * as m0099 from './0099_party_reference_indexes.js';
import * as m0100 from './0100_depreciation_later_item_classification.js';
import * as m0100b from './0100_loan_borrower_period.js';

/**
 * All DE migrations, in order. Listed statically (instead of scanning the
 * directory at runtime) so the same set runs from `src/` in tests and from the
 * compiled `dist/` in containers. Names are permanent once released — never
 * rename or edit an applied migration; add a new one.
 */
export const migrations: Record<string, Migration> = {
  '0001_baseline': m0001,
  '0002_property_reference': m0002,
  '0003_property_reference_refresh': m0003,
  '0004_financial_account': m0004,
  '0005_ledger_transaction': m0005,
  '0006_bank_import': m0006,
  '0007_import_review': m0007,
  '0008_transaction_split': m0008,
  '0009_confirm_transaction': m0009,
  '0010_confirm_split_invariant': m0010,
  '0011_correct_transaction': m0011,
  '0012_reverse_transaction': m0012,
  '0013_freeze_transaction_version': m0013,
  '0014_reversal_mirrors_splits': m0014,
  '0015_transaction_page_index': m0015,
  '0016_party': m0016,
  '0017_party_external_reference': m0017,
  '0018_party_guards': m0018,
  '0019_ownership': m0019,
  '0020_acquisition': m0020,
  '0021_acquisition_cost': m0021,
  '0022_acquisition_confirm': m0022,
  '0023_land_building_allocation': m0023,
  '0024_loan': m0024,
  '0025_loan_terms': m0025,
  '0026_loan_allocation': m0026,
  '0027_loan_payment': m0027,
  '0028_loan_balance_statement': m0028,
  '0029_loan_close': m0029,
  '0030_rent_payment_reconciliation': m0030,
  '0031_rent_reconciliation_suggestions': m0031,
  '0032_rent_reconciliation_write_back': m0032,
  '0033_rent_reconciliation_removal': m0033,
  '0034_import_balance_identity': m0034,
  '0035_correction_counterparty': m0035,
  '0036_rent_suggestion_reasons': m0036,
  '0037_security_deposit': m0037,
  '0038_security_deposit_split': m0038,
  '0039_security_deposit_close': m0039,
  '0040_weg': m0040,
  '0041_weg_plan_and_splits': m0041,
  '0042_weg_annual_statement': m0042,
  '0043_weg_statement_settlement': m0043,
  '0044_weg_special_assessment': m0044,
  '0045_tax_classification': m0045,
  '0046_tax_year_and_income': m0046,
  '0047_tax_weg_spending': m0047,
  '0048_tax_year_view': m0048,
  '0049_depreciation_asset': m0049,
  '0050_acquisition_increase': m0050,
  '0051_depreciation_separate_asset': m0051,
  '0052_depreciation_schedule_version': m0052,
  '0053_depreciation_purchase_method': m0053,
  '0054_acquisition_cost_classification': m0054,
  '0055_construction_period_interest': m0055,
  '0056_shorter_life_valuation_date': m0056,
  '0057_rent_due_day_evidence': m0057,
  '0058_classification_performance': m0058,
  '0059_shorter_life_valuation_not_after_evidence': m0059,
  '0060_tax_year_acknowledgements': m0060,
  '0061_shorter_life_declared_afa': m0061,
  '0062_classification_partial_treatment': m0062,
  '0063_tax_year_part_acknowledgements': m0063,
  '0064_tax_year_further_inputs': m0064,
  '0065_tax_year_deposit_and_correction_movers': m0065,
  '0066_anschaffungsnahe_transfer_date': m0066,
  '0067_acquisition_transfer_date_record': m0067,
  '0068_hausgeld_cost_line_classification': m0068,
  '0069_loan_interest_period': m0069,
  '0070_loan_terms_payment_interval': m0070,
  '0071_tax_year_loan_schedule_part_kinds': m0071,
  '0072_ownership_extend_to_economic_transfer': m0072,
  '0073_ownership_start_on_confirm': m0073,
  '0074_idempotency_key_retention': m0074,
  '0075_land_building_allocation_plausibility': m0075,
  '0076_audit_record_pseudonymisation': m0076,
  '0077_loan_allocation_outside_letting': m0077,
  '0078_import_batch_list_index': m0078,
  '0079_import_batch_continuity_missing': m0079,
  '0080_shorter_life_first_open_year': m0080,
  '0081_depreciation_asset_item_role': m0081,
  '0082_schedule_version_year_parts': m0082,
  '0083_hausgeld_cost_line_capitalized': m0083,
  '0084_shorter_life_released_values': m0084,
  '0085_loan_allocation_letting_end': m0085,
  '0086_land_building_allocation_movable_part': m0086,
  '0087_schedule_version_purchase_part': m0087,
  '0088_rent_suggestion_hint': m0088,
  '0089_rent_return_acknowledgement': m0089,
  '0090_anschaffungsnahe_extension': m0090,
  '0091_audit_value_classes_and_holds': m0091,
  '0092_purchase_part_confirmation': m0092,
  '0093_anschaffungsnahe_treatment': m0093,
  '0094_distribution_82b_partial_sale_acknowledgement': m0094,
  '0095_shorter_life_switch_year_forecast': m0095,
  '0096_treatment_part_before_transfer': m0096,
  '0097_shorter_life_declared_afa_from_start': m0097,
  '0098_use_statement': m0098,
  '0099_party_reference_indexes': m0099,
  '0100_depreciation_later_item_classification': m0100,
  '0100_loan_borrower_period': m0100b,
};
