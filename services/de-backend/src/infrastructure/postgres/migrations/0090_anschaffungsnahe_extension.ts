import { sql, type Kysely } from 'kysely';

/**
 * VC-X-138: the extension marker of a capitalised source without a link (api/taxation.md §58B „Amendment of 2026-12-26:
 * a capitalised source in the window without a link“, „Migration“; Anweisung des Projektinhabers, 2026-12-26, B4;
 * Entscheidung des Projektinhabers, 2026-12-27, open question 3: „Neues Feld anschaffungsnaheExtension: true mit
 * Migration.“). A person marks a `CAPITALIZED` Erhaltung source without `anschaffungsnahe_acquisition_id` as an extension
 * (§ 255 Abs. 2 Satz 1 HGB), so the anschaffungsnahe check skips it instead of listing it in `unlinkedCapitalized`.
 *
 * - `tax_classification` gains `anschaffungsnahe_extension` (`boolean NOT NULL DEFAULT false`).
 * - `tax_classification_anschaffungsnahe_extension_fit`: the marker only with `treatment` `CAPITALIZED`, a `tax_category`
 *   of `MAINTENANCE` or `WEG_SPENDING`, and never with `anschaffungsnahe_acquisition_id` (so never on a WEG statement cost
 *   line, whose `CAPITALIZED` always carries the link, 0083).
 * - Frozen with the other fields: 0083's `tax_classification_weg_source_fixed()` is replaced with the column added.
 *
 * No stored row changes; no backfill (open question 5: „Keine bestehende Einordnung wird geändert“): every existing
 * classification gets `false`. `down` refuses while a classification carries the marker; else it restores 0083's guard
 * verbatim and drops the constraint and the column.
 */

/** 0083's frozen guard of the WEG source and §58B's/§59F's/§58M's/§58L's fields (verbatim); `extra` adds columns. */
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

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE tax_classification
      ADD COLUMN anschaffungsnahe_extension boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT tax_classification_anschaffungsnahe_extension_fit CHECK (
        NOT anschaffungsnahe_extension
          OR (treatment = 'CAPITALIZED' AND tax_category IN ('MAINTENANCE', 'WEG_SPENDING') AND anschaffungsnahe_acquisition_id IS NULL)
      )
  `.execute(db);
  await sql.raw(wegSourceFixed(['cost_line_itemized', 'anschaffungsnahe_extension'])).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM tax_classification WHERE anschaffungsnahe_extension) THEN
        RAISE EXCEPTION 'down 0090: a classification is marked as an anschaffungsnahe extension; 0089 cannot hold it'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  await sql.raw(wegSourceFixed(['cost_line_itemized'])).execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_anschaffungsnahe_extension_fit,
      DROP COLUMN anschaffungsnahe_extension
  `.execute(db);
}
