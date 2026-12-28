import { sql, type Kysely } from 'kysely';

/**
 * VC-X-138 Part 2: the anschaffungsnahe treatment of a source (api/taxation.md §58B „Amendment of 2026-12-27: the
 * anschaffungsnahe treatment of a source“, „Migration“; Entscheidung des Projektinhabers, 2026-12-27 Abend, Punkt 7:
 * „Migration von 0090 (true → EXCLUDED/EXTENSION)“; Entscheidung des Projektinhabers, 2026-12-28, questions 2 with its
 * deviation, 3 and 6). 0090's Boolean `anschaffungsnahe_extension` is replaced by two columns.
 *
 * - `tax_classification` gains `anschaffungsnahe_treatment` (`text`, NULL or `COUNTS`, `EXCLUDED`, `OPEN`) and
 *   `anschaffungsnahe_exclusion_reason` (`text`, NULL or `EXTENSION`, `ANNUAL_MAINTENANCE`, `LATER_DAMAGE`,
 *   `NOT_BUILDING_WORK`).
 * - `tax_classification_anschaffungsnahe_treatment_fit` (rules 2 and 4): the reason exactly with `EXCLUDED`; the treatment
 *   only on `MAINTENANCE` or `WEG_SPENDING` without `anschaffungsnahe_acquisition_id`, with `CAPITALIZED` (any value) or
 *   with `DEDUCTIBLE` (only `EXCLUDED` with `LATER_DAMAGE` or `NOT_BUILDING_WORK`); `ANNUAL_MAINTENANCE` only with
 *   `CAPITALIZED` and `annually_recurring`; with `annually_recurring` only `EXCLUDED`/`ANNUAL_MAINTENANCE`. A WEG
 *   statement cost line never takes it (its `CAPITALIZED` carries the link, 0083; its `DEDUCTIBLE` is refused by the API,
 *   and the CHECK names the source type so it stays so past the API). The evidence of a deductible exclusion is the
 *   command's (`422 EXCLUSION_EVIDENCE_REQUIRED`), as `ITEMIZED_EVIDENCE_REQUIRED` is: no CHECK on `source_references`.
 * - The stored rows: every row with `anschaffungsnahe_extension` gets `EXCLUDED`/`EXTENSION` (decided question 6), in
 *   this transaction, with 0045's `tax_classification_frozen` off for the one statement (as 0091 does for its guard); no
 *   version moves and no AuditRecord is written or rewritten (earlier `TAX_CLASSIFIED` records keep
 *   `anschaffungsnaheExtension: true` as written). A row with the marker and `annually_recurring` (0090 allowed it, rule 4
 *   does not) has no decided conversion: `up` refuses while one exists (reserved, AGENTS.md §33A.2).
 * - Then 0090's CHECK `tax_classification_anschaffungsnahe_extension_fit` and the column are dropped, and 0083's frozen
 *   guard `tax_classification_weg_source_fixed()` holds the two new columns instead.
 *
 * `down` refuses while a row carries another value than `EXCLUDED`/`EXTENSION`; else it restores the column and its
 * CHECK, sets it on those rows, restores 0090's guard verbatim and drops the CHECK and the two columns.
 */

/** 0083's frozen guard of the WEG source and §58B's/§59F's/§58M's/§58L's fields (verbatim, as in 0090); `extra` adds columns. */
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
      ADD COLUMN anschaffungsnahe_treatment text,
      ADD COLUMN anschaffungsnahe_exclusion_reason text,
      ADD CONSTRAINT tax_classification_anschaffungsnahe_treatment_fit CHECK (
        (anschaffungsnahe_treatment IS NULL OR anschaffungsnahe_treatment IN ('COUNTS', 'EXCLUDED', 'OPEN'))
        AND (anschaffungsnahe_exclusion_reason IS NULL
          OR anschaffungsnahe_exclusion_reason IN ('EXTENSION', 'ANNUAL_MAINTENANCE', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'))
        AND ((anschaffungsnahe_exclusion_reason IS NOT NULL) = (anschaffungsnahe_treatment IS NOT DISTINCT FROM 'EXCLUDED'))
        AND (anschaffungsnahe_treatment IS NULL OR (
          source_type <> 'WEG_STATEMENT_COST_LINE'
          AND tax_category IN ('MAINTENANCE', 'WEG_SPENDING')
          AND anschaffungsnahe_acquisition_id IS NULL
          AND (treatment = 'CAPITALIZED'
            OR (treatment = 'DEDUCTIBLE' AND anschaffungsnahe_treatment = 'EXCLUDED'
              AND anschaffungsnahe_exclusion_reason IN ('LATER_DAMAGE', 'NOT_BUILDING_WORK')))
          AND (anschaffungsnahe_exclusion_reason IS DISTINCT FROM 'ANNUAL_MAINTENANCE' OR (treatment = 'CAPITALIZED' AND annually_recurring))
          AND (NOT annually_recurring OR anschaffungsnahe_exclusion_reason IS NOT DISTINCT FROM 'ANNUAL_MAINTENANCE')
        ))
      )
  `.execute(db);
  // Decided question 6: the marker becomes EXCLUDED/EXTENSION; 0045's guard (version + 1 on every update, superseded rows
  // final) would refuse a conversion, so it is off for this one statement, in the migration's transaction.
  // 0090 allowed the marker beside `annually_recurring`; rule 4 refuses EXTENSION there, and how such a row converts is
  // not decided (reserved, AGENTS.md §33A.2): the migration refuses rather than choose.
  await sql`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM tax_classification WHERE anschaffungsnahe_extension AND annually_recurring) THEN
        RAISE EXCEPTION 'up 0093: a classification marked as an anschaffungsnahe extension is annually recurring; EXCLUDED/EXTENSION cannot hold it (§58B rule 4)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`ALTER TABLE tax_classification DISABLE TRIGGER tax_classification_frozen`.execute(db);
  await sql`
    UPDATE tax_classification
       SET anschaffungsnahe_treatment = 'EXCLUDED', anschaffungsnahe_exclusion_reason = 'EXTENSION'
     WHERE anschaffungsnahe_extension
  `.execute(db);
  // The UPDATE queued the deferred checks of the changed rows (tax_classification_chain, 0045); the Migrator runs the
  // migrations in one transaction, where ALTER TABLE refuses a table with pending trigger events. They run now, then
  // every deferrable constraint is back to its initial mode (all are INITIALLY DEFERRED).
  await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(db);
  await sql`SET CONSTRAINTS ALL DEFERRED`.execute(db);
  await sql`ALTER TABLE tax_classification ENABLE TRIGGER tax_classification_frozen`.execute(db);
  await sql.raw(wegSourceFixed(['cost_line_itemized', 'anschaffungsnahe_treatment', 'anschaffungsnahe_exclusion_reason'])).execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_anschaffungsnahe_extension_fit,
      DROP COLUMN anschaffungsnahe_extension
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM tax_classification
         WHERE anschaffungsnahe_treatment IS NOT NULL
           AND (anschaffungsnahe_treatment, anschaffungsnahe_exclusion_reason) IS DISTINCT FROM ('EXCLUDED', 'EXTENSION')
      ) THEN
        RAISE EXCEPTION 'down 0093: a classification carries an anschaffungsnahe treatment other than EXCLUDED/EXTENSION; 0092 cannot hold it'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE tax_classification
      ADD COLUMN anschaffungsnahe_extension boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT tax_classification_anschaffungsnahe_extension_fit CHECK (
        NOT anschaffungsnahe_extension
          OR (treatment = 'CAPITALIZED' AND tax_category IN ('MAINTENANCE', 'WEG_SPENDING') AND anschaffungsnahe_acquisition_id IS NULL)
      )
  `.execute(db);
  await sql`ALTER TABLE tax_classification DISABLE TRIGGER tax_classification_frozen`.execute(db);
  await sql`UPDATE tax_classification SET anschaffungsnahe_extension = true WHERE anschaffungsnahe_treatment = 'EXCLUDED'`.execute(db);
  // The UPDATE queued the deferred checks of the changed rows (tax_classification_chain, 0045); the Migrator runs the
  // migrations in one transaction, where ALTER TABLE refuses a table with pending trigger events. They run now, then
  // every deferrable constraint is back to its initial mode (all are INITIALLY DEFERRED).
  await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(db);
  await sql`SET CONSTRAINTS ALL DEFERRED`.execute(db);
  await sql`ALTER TABLE tax_classification ENABLE TRIGGER tax_classification_frozen`.execute(db);
  await sql.raw(wegSourceFixed(['cost_line_itemized', 'anschaffungsnahe_extension'])).execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_anschaffungsnahe_treatment_fit,
      DROP COLUMN anschaffungsnahe_exclusion_reason,
      DROP COLUMN anschaffungsnahe_treatment
  `.execute(db);
}
