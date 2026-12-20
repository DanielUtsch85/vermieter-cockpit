import { sql, type Kysely } from 'kysely';

/**
 * VC-X-56: the Hausgeld maintenance share above 15 % (api-design.md §58M "Amendment: the Hausgeld maintenance share above
 * 15 %", "Migration"; Entscheidung des Projektinhabers, 2026-12-18, part 4, and 2026-12-20, open questions 1–14; the tax
 * research of 2026-12-18, D1–D4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18). A cost
 * line of a WEG annual statement can be classified `MAINTENANCE`/`CAPITALIZED` on the anschaffungsnahe check, once a
 * person states that its measures are evidenced one by one.
 *
 * - `tax_classification` gains `cost_line_itemized` (`boolean NOT NULL DEFAULT false`); frozen with the other fields
 *   (0069's `tax_classification_weg_source_fixed`, extended).
 * - 0068's `tax_classification_cost_line_fit` is replaced: a cost line is `MAINTENANCE`/`DEDUCTIBLE`, `NOT_RELEVANT`, or
 *   `MAINTENANCE`/`CAPITALIZED` with `anschaffungsnahe_acquisition_id`, `treatment_rule_code` `DE_ANSCHAFFUNGSNAHE` and
 *   `cost_line_itemized` true (open question 1, D3); only that pair may be partially treated (open question 5, 0062's
 *   `tax_classification_partial_treatment` keeps its conditions); `cost_line_itemized` only on a `MAINTENANCE` cost line.
 *   Every other field stays as 0068 wrote it.
 * - 0062's deferred `tax_classification_treatment_parts()` takes a cost line's amount from `abs(weg_cost_line_unit_share)`,
 *   so its two parts must sum to the printed share as for any other source.
 * - 0052's `source_type` CHECK of a recorded component gains `WEG_STATEMENT_COST_LINE` (a building's item, never a separate
 *   asset's link: 0051's CHECK is unchanged).
 *
 * No stored row changes; no backfill: every existing cost-line classification is `DEDUCTIBLE` or `NOT_RELEVANT` and gets
 * `cost_line_itemized` false. `down` refuses while a cost-line classification is `CAPITALIZED`, itemised or partially
 * treated, or a recorded component names a cost line; else it restores 0068's CHECK, 0062's function, 0069's guard and
 * 0052's CHECK verbatim and drops the column.
 */

/** 0069's frozen guard of the WEG source and §58B's/§59F's/§58M's/§58L's fields; `extra` adds columns. */
const wegSourceFixed = (extra: readonly string[]) => {
  const columns = (row: 'NEW' | 'OLD') =>
    [
      `${row}.weg_annual_statement_id, ${row}.weg_reserve_position, ${row}.weg_withdrawal_unit_share, ${row}.weg_special_assessment_id, ${row}.weg_use_position,`,
      `          ${row}.weg_use_date, ${row}.weg_use_unit_share, ${row}.net_amount, ${row}.annually_recurring, ${row}.distribution_years, ${row}.mostly_residential_confirmed,`,
      `          ${row}.anschaffungsnahe_acquisition_id, ${row}.treatment_rule_code, ${row}.treatment_rule_version,`,
      `          ${row}.performed_from, ${row}.performed_until, ${row}.performance_progress_estimated, ${row}.created_txid, ${row}.partial_treatment,`,
      `          ${row}.weg_cost_line_position, ${row}.weg_cost_line_unit_share, ${row}.interest_period_from, ${row}.interest_period_until${extra.map((c) => `, ${row}.${c}`).join('')}`,
    ].join('\n');
  return `
    CREATE OR REPLACE FUNCTION tax_classification_weg_source_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (${columns('NEW')})
         IS DISTINCT FROM
         (${columns('OLD')}) THEN
        RAISE EXCEPTION 'TaxClassification %: the WEG source and the fields of §58B and §59F never change (api-design §58B, §59F)', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$`;
};

/** 0068's `tax_classification_cost_line_fit`, verbatim. */
const FIT_0068 = `
      ADD CONSTRAINT tax_classification_cost_line_fit CHECK (
        source_type <> 'WEG_STATEMENT_COST_LINE' OR (
          ((tax_category = 'MAINTENANCE' AND treatment = 'DEDUCTIBLE') OR (tax_category = 'NOT_RELEVANT' AND treatment = 'NOT_RELEVANT'))
            AND rule_code = 'DE_ANSCHAFFUNGSNAHE'
            AND anschaffungsnahe_acquisition_id IS NULL AND NOT partial_treatment AND distribution_years IS NULL
            AND mostly_residential_confirmed IS NULL AND tax_year IS NULL AND refund_of_year IS NULL
            AND construction_period_interest_id IS NULL AND treatment_rule_code IS NULL
            AND (tax_category = 'MAINTENANCE' OR (net_amount IS NULL AND NOT annually_recurring AND performed_from IS NULL))
        )
      )`;

/** 0062's `tax_classification_treatment_parts()`; `costLine` adds the cost line's printed share as a source amount. */
const treatmentParts = (costLine: boolean) => `
    CREATE OR REPLACE FUNCTION tax_classification_treatment_parts() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      c record;
      parts integer;
      parts_sum numeric;
      source_amount numeric;
    BEGIN
      SELECT id, partial_treatment, transaction_split_id, weg_withdrawal_unit_share, weg_use_unit_share${costLine ? ', weg_cost_line_unit_share' : ''} INTO c FROM tax_classification WHERE id = NEW.id;
      SELECT count(*), coalesce(sum(amount), 0) INTO parts, parts_sum FROM tax_classification_treatment_part WHERE classification_id = c.id;
      IF NOT c.partial_treatment THEN
        IF parts > 0 THEN
          RAISE EXCEPTION 'TaxClassification %: parts without a partial treatment (api-design §59F)', c.id
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NULL;
      END IF;
      IF c.transaction_split_id IS NOT NULL THEN
        SELECT abs(s.amount) INTO source_amount FROM transaction_split s WHERE s.id = c.transaction_split_id;
      ELSE
        source_amount := coalesce(c.weg_withdrawal_unit_share, c.weg_use_unit_share${costLine ? ', abs(c.weg_cost_line_unit_share)' : ''});
      END IF;
      IF parts <> 2 OR source_amount IS NULL OR parts_sum <> source_amount THEN
        RAISE EXCEPTION 'TaxClassification %: a partial treatment has its two parts summing to the source''s amount (% parts, % of %) (api-design §59F)',
          c.id, parts, parts_sum, source_amount
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END $$`;

/** 0052's `source_type` CHECK of a recorded component; `costLine` adds the cost line. */
const componentSourceType = (costLine: boolean) => `
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_source_type_check,
      ADD CONSTRAINT depreciation_schedule_version_component_source_type_check
        CHECK (source_type IN ('TRANSACTION_SPLIT', 'WEG_RESERVE_WITHDRAWAL', 'WEG_ASSESSMENT_USE'${costLine ? ", 'WEG_STATEMENT_COST_LINE'" : ''}))`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE tax_classification
      ADD COLUMN cost_line_itemized boolean NOT NULL DEFAULT false,
      DROP CONSTRAINT tax_classification_cost_line_fit,
      -- DE_ANSCHAFFUNGSNAHE@1's hausgeldMaintenance (§58M, VC-X-56), literally: the three lines; only the capitalisation on
      -- the check carries the link and the second rule, and only an itemised line is capitalised (D3).
      ADD CONSTRAINT tax_classification_cost_line_fit CHECK (
        (source_type = 'WEG_STATEMENT_COST_LINE' OR NOT cost_line_itemized)
          AND (
            source_type <> 'WEG_STATEMENT_COST_LINE' OR (
              (
                (tax_category = 'MAINTENANCE' AND treatment = 'DEDUCTIBLE'
                  AND anschaffungsnahe_acquisition_id IS NULL AND NOT partial_treatment AND treatment_rule_code IS NULL)
                OR (tax_category = 'NOT_RELEVANT' AND treatment = 'NOT_RELEVANT' AND NOT cost_line_itemized
                  AND anschaffungsnahe_acquisition_id IS NULL AND NOT partial_treatment AND treatment_rule_code IS NULL)
                OR (tax_category = 'MAINTENANCE' AND treatment = 'CAPITALIZED' AND cost_line_itemized
                  AND anschaffungsnahe_acquisition_id IS NOT NULL AND treatment_rule_code = 'DE_ANSCHAFFUNGSNAHE')
              )
                AND rule_code = 'DE_ANSCHAFFUNGSNAHE'
                AND distribution_years IS NULL AND mostly_residential_confirmed IS NULL AND tax_year IS NULL AND refund_of_year IS NULL
                AND construction_period_interest_id IS NULL
                AND (tax_category = 'MAINTENANCE' OR (net_amount IS NULL AND NOT annually_recurring AND performed_from IS NULL))
            )
          )
      )
  `.execute(db);
  await sql.raw(wegSourceFixed(['cost_line_itemized'])).execute(db);
  await sql.raw(treatmentParts(true)).execute(db);
  await sql.raw(componentSourceType(true)).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM tax_classification
         WHERE source_type = 'WEG_STATEMENT_COST_LINE' AND (treatment = 'CAPITALIZED' OR cost_line_itemized OR partial_treatment)
      ) THEN
        RAISE EXCEPTION 'down 0083: a WEG statement cost line is classified CAPITALIZED, itemised or partially treated; 0082 cannot hold it'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM depreciation_schedule_version_component WHERE source_type = 'WEG_STATEMENT_COST_LINE') THEN
        RAISE EXCEPTION 'down 0083: a recorded depreciation component names a WEG statement cost line; 0082 cannot hold it'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  await sql.raw(componentSourceType(false)).execute(db);
  await sql.raw(treatmentParts(false)).execute(db);
  await sql.raw(wegSourceFixed([])).execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_cost_line_fit,
      ${sql.raw(FIT_0068)},
      DROP COLUMN cost_line_itemized
  `.execute(db);
}
