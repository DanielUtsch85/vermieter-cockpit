import { sql, type Kysely } from 'kysely';

/**
 * VC-X-156: work across the transfer date, the split at the window's start (api/depreciation.md §59F "Amendment: work
 * across the transfer date, the split at the window's start", "Migration"; Entscheidung des Projektinhabers, 2026-12-28,
 * H1–H8, point 8, and 2026-12-29, questions 1–7 as proposed, the advance rule on the code questions and C1, C2). A
 * partially treated source may begin before the transfer date: its part before the transfer is a part of its own,
 * position 0 `BEFORE_TRANSFER`, with no treatment of DE's and an optional category of the person's.
 *
 * - `tax_classification_treatment_part.treatment` becomes nullable and the table gains `category` (`text`, nullable).
 *   0062's `tax_classification_treatment_part_kind` is replaced: position 0 has no treatment, position 1 is `CAPITALIZED`
 *   or `DEDUCTIBLE`, position 2 `DEDUCTIBLE`. `tax_classification_treatment_part_category`: a category only on position 0,
 *   one of the four decided values (point 8).
 * - 0062's `tax_classification_partial_treatment` is replaced: a partial treatment is `CAPITALIZED` with the anschaffungsnahe
 *   link (as before), or newly `DEDUCTIBLE` without the link and without an anschaffungsnahe treatment (decided question 2);
 *   the other conditions are 0062's.
 * - 0083's deferred `tax_classification_treatment_parts()` is replaced: besides the sum (0083's source amounts), the parts
 *   are exactly those the dates call for, on the transfer date of the linked Acquisition or, without the link, of the
 *   property's one confirmed Acquisition: position 0 exactly when the work began before the transfer, position 1 always
 *   with the classification's treatment, position 2 exactly for a `CAPITALIZED` source completed after the window's end.
 *   So a split without the link has its part before the transfer (the owner's advance rule: „eine Teilung ohne Verknüpfung
 *   nur mit einem BEFORE_TRANSFER-Teil“), and a `DEDUCTIBLE` split has no end split.
 * - 0066's `tax_classification_anschaffungsnahe()` is replaced: a linked partial treatment is admitted across the end (as
 *   before) or begun before the transfer and completed on or after it (the start, or both edges); a partial treatment
 *   without the link needs exactly one `CONFIRMED` Acquisition of the source's PropertyReference in the Realm, with a
 *   transfer date, and work begun before it and completed on or after it (decided code question 1, C1). Every other
 *   link keeps 0066's rule. The trigger stays `BEFORE INSERT`, so stored rows are not re-checked.
 *
 * No stored row changes; no backfill: every existing part is position 1 or 2 with its treatment and gets no category.
 * `down` refuses while a part before the transfer or a `DEDUCTIBLE` partial treatment exists; else it restores 0066's
 * guard, 0083's function, 0062's two CHECKs and the `NOT NULL` verbatim and drops the column.
 */

/** The PropertyReference of the classification's source (0066's lookup), into `source_reference`. */
const SOURCE_REFERENCE = `
      IF NEW.transaction_split_id IS NOT NULL THEN
        SELECT s.property_reference_id INTO source_reference FROM transaction_split s WHERE s.id = NEW.transaction_split_id;
      ELSIF NEW.weg_annual_statement_id IS NOT NULL THEN
        SELECT m.property_reference_id INTO source_reference
          FROM weg_annual_statement st JOIN weg_membership m ON m.id = st.membership_id WHERE st.id = NEW.weg_annual_statement_id;
      ELSIF NEW.weg_special_assessment_id IS NOT NULL THEN
        SELECT m.property_reference_id INTO source_reference
          FROM weg_special_assessment a JOIN weg_membership m ON m.id = a.membership_id WHERE a.id = NEW.weg_special_assessment_id;
      END IF;`;

const GUARD_0096 = `
    CREATE OR REPLACE FUNCTION tax_classification_anschaffungsnahe() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      acq record;
      confirmed integer;
      source_reference uuid;
      window_until date;
    BEGIN
      IF NEW.anschaffungsnahe_acquisition_id IS NULL AND NOT NEW.partial_treatment THEN
        RETURN NEW;
      END IF;
      ${SOURCE_REFERENCE}
      IF NEW.anschaffungsnahe_acquisition_id IS NULL THEN
        -- VC-X-156 (C1): a split without the link, on the transfer date of the property's one confirmed Acquisition.
        SELECT count(*) INTO confirmed FROM acquisition
          WHERE mre_realm_id = NEW.mre_realm_id AND property_reference_id = source_reference AND status = 'CONFIRMED';
        IF confirmed <> 1 THEN
          RAISE EXCEPTION 'TaxClassification: a partial treatment without the link needs exactly one confirmed Acquisition of its property, found %: % (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)',
            confirmed, CASE WHEN confirmed = 0 THEN 'ACQUISITION_MISSING' ELSE 'ACQUISITION_AMBIGUOUS' END
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        SELECT id, economic_transfer_date AS transfer_date INTO acq FROM acquisition
          WHERE mre_realm_id = NEW.mre_realm_id AND property_reference_id = source_reference AND status = 'CONFIRMED';
        IF acq.transfer_date IS NULL THEN
          RAISE EXCEPTION 'TaxClassification: Acquisition % has no economic transfer date, TRANSFER_DATE_MISSING (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)', acq.id
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.performed_from IS NULL OR NEW.performed_until IS NULL
           OR NOT (NEW.performed_from < acq.transfer_date AND NEW.performed_until >= acq.transfer_date) THEN
          RAISE EXCEPTION 'TaxClassification: a partial treatment without the link is a split at the transfer date % of Acquisition %; the work performed % to % does not cross it (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)',
            acq.transfer_date, acq.id, NEW.performed_from, NEW.performed_until
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      SELECT id, status, property_reference_id, economic_transfer_date AS transfer_date INTO acq
        FROM acquisition WHERE id = NEW.anschaffungsnahe_acquisition_id AND mre_realm_id = NEW.mre_realm_id;
      IF acq.id IS NULL THEN
        RETURN NEW; -- left to the foreign key
      END IF;
      -- §58K (VC-X-34): without the transfer of economic ownership the check has no window; never the contract date.
      IF acq.transfer_date IS NULL THEN
        RAISE EXCEPTION 'TaxClassification: Acquisition % has no economic transfer date, TRANSFER_DATE_MISSING (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)', acq.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      window_until := acq.transfer_date + interval '3 years';
      -- DE_ANSCHAFFUNGSNAHE@1 (§58B, §59F): the work performed wholly within the transfer date and three years later; a
      -- partial treatment (VC-X-38 Part 2) for work straddling the window's end: begun within it, completed after it; or
      -- (VC-X-156) begun before the transfer date and completed on or after it (the start, or both edges).
      IF acq.status <> 'CONFIRMED' OR acq.property_reference_id IS DISTINCT FROM source_reference
         OR NEW.performed_from IS NULL OR NEW.performed_until IS NULL
         OR (NOT NEW.partial_treatment AND (NEW.performed_from < acq.transfer_date OR NEW.performed_until > window_until))
         OR (NEW.partial_treatment
             AND NOT (NEW.performed_from >= acq.transfer_date AND NEW.performed_from <= window_until AND NEW.performed_until > window_until)
             AND NOT (NEW.performed_from < acq.transfer_date AND NEW.performed_until >= acq.transfer_date)) THEN
        RAISE EXCEPTION 'TaxClassification: Acquisition % is % and does not hold the work performed % to % (partial: %) (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)',
          acq.id, acq.status, NEW.performed_from, NEW.performed_until, NEW.partial_treatment
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$`;

/** 0066's function, verbatim. */
const GUARD_0066 = `
    CREATE OR REPLACE FUNCTION tax_classification_anschaffungsnahe() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      acq record;
      source_reference uuid;
      window_until date;
    BEGIN
      IF NEW.anschaffungsnahe_acquisition_id IS NULL THEN
        RETURN NEW;
      END IF;
      SELECT id, status, property_reference_id, economic_transfer_date AS transfer_date INTO acq
        FROM acquisition WHERE id = NEW.anschaffungsnahe_acquisition_id AND mre_realm_id = NEW.mre_realm_id;
      IF acq.id IS NULL THEN
        RETURN NEW; -- left to the foreign key
      END IF;
      -- §58K (VC-X-34): without the transfer of economic ownership the check has no window; never the contract date.
      IF acq.transfer_date IS NULL THEN
        RAISE EXCEPTION 'TaxClassification: Acquisition % has no economic transfer date, TRANSFER_DATE_MISSING (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)', acq.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW.transaction_split_id IS NOT NULL THEN
        SELECT s.property_reference_id INTO source_reference FROM transaction_split s WHERE s.id = NEW.transaction_split_id;
      ELSIF NEW.weg_annual_statement_id IS NOT NULL THEN
        SELECT m.property_reference_id INTO source_reference
          FROM weg_annual_statement st JOIN weg_membership m ON m.id = st.membership_id WHERE st.id = NEW.weg_annual_statement_id;
      ELSIF NEW.weg_special_assessment_id IS NOT NULL THEN
        SELECT m.property_reference_id INTO source_reference
          FROM weg_special_assessment a JOIN weg_membership m ON m.id = a.membership_id WHERE a.id = NEW.weg_special_assessment_id;
      END IF;
      window_until := acq.transfer_date + interval '3 years';
      -- DE_ANSCHAFFUNGSNAHE@1 (§58B, §59F): the work performed wholly within the transfer date and three years later; a
      -- partial treatment (VC-X-38 Part 2) only for work straddling the window's end: begun within it, completed after it.
      IF acq.status <> 'CONFIRMED' OR acq.property_reference_id IS DISTINCT FROM source_reference
         OR NEW.performed_from IS NULL OR NEW.performed_until IS NULL
         OR (NOT NEW.partial_treatment AND (NEW.performed_from < acq.transfer_date OR NEW.performed_until > window_until))
         OR (NEW.partial_treatment AND (NEW.performed_from < acq.transfer_date OR NEW.performed_from > window_until
                                        OR NEW.performed_until <= window_until)) THEN
        RAISE EXCEPTION 'TaxClassification: Acquisition % is % and does not hold the work performed % to % (partial: %) (ANSCHAFFUNGSNAHE_NOT_APPLICABLE)',
          acq.id, acq.status, NEW.performed_from, NEW.performed_until, NEW.partial_treatment
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$`;

const PARTS_0096 = `
    CREATE OR REPLACE FUNCTION tax_classification_treatment_parts() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      c record;
      parts integer;
      parts_sum numeric;
      positions integer[];
      window_treatment text;
      source_amount numeric;
      source_reference uuid;
      transfer date;
      expected integer[];
    BEGIN
      SELECT id, mre_realm_id, partial_treatment, treatment, anschaffungsnahe_acquisition_id, performed_from, performed_until,
             transaction_split_id, weg_annual_statement_id, weg_special_assessment_id,
             weg_withdrawal_unit_share, weg_use_unit_share, weg_cost_line_unit_share INTO c FROM tax_classification WHERE id = NEW.id;
      SELECT count(*), coalesce(sum(amount), 0), coalesce(array_agg(position ORDER BY position), '{}'),
             max(treatment) FILTER (WHERE position = 1)
        INTO parts, parts_sum, positions, window_treatment FROM tax_classification_treatment_part WHERE classification_id = c.id;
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
        source_amount := coalesce(c.weg_withdrawal_unit_share, c.weg_use_unit_share, abs(c.weg_cost_line_unit_share));
      END IF;
      -- VC-X-156: the transfer date the parts are cut at (the linked Acquisition's, else the property's one confirmed).
      IF c.anschaffungsnahe_acquisition_id IS NOT NULL THEN
        SELECT economic_transfer_date INTO transfer FROM acquisition WHERE id = c.anschaffungsnahe_acquisition_id;
      ELSE
        IF c.transaction_split_id IS NOT NULL THEN
          SELECT s.property_reference_id INTO source_reference FROM transaction_split s WHERE s.id = c.transaction_split_id;
        ELSIF c.weg_annual_statement_id IS NOT NULL THEN
          SELECT m.property_reference_id INTO source_reference
            FROM weg_annual_statement st JOIN weg_membership m ON m.id = st.membership_id WHERE st.id = c.weg_annual_statement_id;
        ELSIF c.weg_special_assessment_id IS NOT NULL THEN
          SELECT m.property_reference_id INTO source_reference
            FROM weg_special_assessment a JOIN weg_membership m ON m.id = a.membership_id WHERE a.id = c.weg_special_assessment_id;
        END IF;
        SELECT CASE WHEN count(*) = 1 THEN max(economic_transfer_date) END INTO transfer FROM acquisition
          WHERE mre_realm_id = c.mre_realm_id AND property_reference_id = source_reference AND status = 'CONFIRMED';
      END IF;
      expected := CASE WHEN c.performed_from < transfer THEN ARRAY[0] ELSE '{}'::integer[] END || ARRAY[1]
        || CASE WHEN c.treatment = 'CAPITALIZED' AND c.performed_until > transfer + interval '3 years' THEN ARRAY[2] ELSE '{}'::integer[] END;
      IF transfer IS NULL OR positions IS DISTINCT FROM expected OR (c.treatment = 'DEDUCTIBLE' AND NOT 0 = ANY (positions))
         OR window_treatment IS DISTINCT FROM c.treatment OR source_amount IS NULL OR parts_sum <> source_amount THEN
        RAISE EXCEPTION 'TaxClassification %: a partial treatment has the parts its dates call for, the window part with its treatment, summing to the source''s amount: positions %, expected %, transfer date %, window part treatment %, sum % of % (api-design §59F)',
          c.id, positions, expected, transfer, window_treatment, parts_sum, source_amount
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END $$`;

/** 0083's function, verbatim (0083's `treatmentParts(true)`). */
const PARTS_0083 = `
    CREATE OR REPLACE FUNCTION tax_classification_treatment_parts() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      c record;
      parts integer;
      parts_sum numeric;
      source_amount numeric;
    BEGIN
      SELECT id, partial_treatment, transaction_split_id, weg_withdrawal_unit_share, weg_use_unit_share, weg_cost_line_unit_share INTO c FROM tax_classification WHERE id = NEW.id;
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
        source_amount := coalesce(c.weg_withdrawal_unit_share, c.weg_use_unit_share, abs(c.weg_cost_line_unit_share));
      END IF;
      IF parts <> 2 OR source_amount IS NULL OR parts_sum <> source_amount THEN
        RAISE EXCEPTION 'TaxClassification %: a partial treatment has its two parts summing to the source''s amount (% parts, % of %) (api-design §59F)',
          c.id, parts, parts_sum, source_amount
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END $$`;

/** 0062's `tax_classification_partial_treatment`, verbatim. */
const PARTIAL_0062 = `
      ADD CONSTRAINT tax_classification_partial_treatment CHECK (
        NOT partial_treatment OR (
          treatment = 'CAPITALIZED'
            AND anschaffungsnahe_acquisition_id IS NOT NULL
            AND performed_from IS NOT NULL
            AND tax_category IN ('MAINTENANCE', 'WEG_SPENDING')
            AND source_type <> 'DEPOSIT_CLOSING'
            AND distribution_years IS NULL
        )
      )`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE tax_classification_treatment_part
      ALTER COLUMN treatment DROP NOT NULL,
      ADD COLUMN category text,
      DROP CONSTRAINT tax_classification_treatment_part_kind,
      ADD CONSTRAINT tax_classification_treatment_part_kind CHECK (
        (position = 0 AND treatment IS NULL)
          OR (position = 1 AND treatment IS NOT NULL AND treatment IN ('CAPITALIZED', 'DEDUCTIBLE'))
          OR (position = 2 AND treatment IS NOT NULL AND treatment = 'DEDUCTIBLE')
      ),
      ADD CONSTRAINT tax_classification_treatment_part_category CHECK (
        category IS NULL
          OR (position = 0 AND category IN ('BUILDING_ACQUISITION_COST', 'ADDITIONAL_PURCHASE_PRICE', 'PRODUCTION_COST', 'ADVANCE_WERBUNGSKOSTEN'))
      )
  `.execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_partial_treatment,
      ADD CONSTRAINT tax_classification_partial_treatment CHECK (
        NOT partial_treatment OR (
          (
            (treatment = 'CAPITALIZED' AND anschaffungsnahe_acquisition_id IS NOT NULL)
              OR (treatment = 'DEDUCTIBLE' AND anschaffungsnahe_acquisition_id IS NULL AND anschaffungsnahe_treatment IS NULL)
          )
            AND performed_from IS NOT NULL
            AND tax_category IN ('MAINTENANCE', 'WEG_SPENDING')
            AND source_type <> 'DEPOSIT_CLOSING'
            AND distribution_years IS NULL
        )
      )
  `.execute(db);
  await sql.raw(PARTS_0096).execute(db);
  await sql.raw(GUARD_0096).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything changes: a person's split at the transfer date is never dropped silently.
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM tax_classification_treatment_part WHERE position = 0)
         OR EXISTS (SELECT 1 FROM tax_classification WHERE partial_treatment AND treatment = 'DEDUCTIBLE') THEN
        RAISE EXCEPTION 'down 0096: a classification is split at the transfer date (VC-X-156); 0095 cannot hold it'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  await sql.raw(GUARD_0066).execute(db);
  await sql.raw(PARTS_0083).execute(db);
  await sql`
    ALTER TABLE tax_classification
      DROP CONSTRAINT tax_classification_partial_treatment,
      ${sql.raw(PARTIAL_0062)}
  `.execute(db);
  await sql`
    ALTER TABLE tax_classification_treatment_part
      DROP CONSTRAINT tax_classification_treatment_part_category,
      DROP CONSTRAINT tax_classification_treatment_part_kind,
      ADD CONSTRAINT tax_classification_treatment_part_kind CHECK ((position = 1 AND treatment = 'CAPITALIZED') OR (position = 2 AND treatment = 'DEDUCTIBLE')),
      DROP COLUMN category,
      ALTER COLUMN treatment SET NOT NULL
  `.execute(db);
}
