import { sql, type Kysely } from 'kysely';

/**
 * VC-X-102 (api-design.md §59I; Entscheidung des Projektinhabers, 2026-12-15): the switch to a shorter useful life at the
 * Stichtag, never before the first open year of the release.
 *
 * - `up` refuses while any `depreciation_schedule_version` row exists: a recorded version's inputs gain the first open
 *   year and the document's date, and nothing productive is recorded (the switch has never been on).
 * - `depreciation_asset_useful_life` (0049) gains `first_open_year` (`integer`, `NULL` for none; **no backfill**: a value
 *   would be a statement nobody made). CHECK `depreciation_asset_useful_life_first_open_year`: a plain year 1900–2999;
 *   its bounds against the contract year and today are the command's (`422 FIRST_OPEN_YEAR_OUT_OF_RANGE`).
 * - The guard of 0061 (`depreciation_asset_useful_life_declared_afa`) also accepts a declared AfA on an entry whose
 *   **document** lies after its contract year (§59I rule 2: a late document with an early Stichtag needs the release of a
 *   late evidence, its declared AfA included); everything else it checks is unchanged.
 * - `depreciation_schedule_version_component` (0052) gains `shorter_life_first_open_year` and `shorter_life_evidence_date`,
 *   set only beside a Stichtag (CHECK `depreciation_schedule_version_component_first_open_year`): the stored inputs that
 *   re-derive `S` and `L` (§60).
 * - `down` refuses while an entry states a first open year, a declared AfA only the new guard allows, or a recorded
 *   version exists; else it restores 0061's guard and drops the columns.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_schedule_version) THEN
        RAISE EXCEPTION 'depreciation_schedule_version: recorded versions exist; 0080 (api-design §59I) needs a database without them: reset this non-production database'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      ADD COLUMN first_open_year integer,
      ADD CONSTRAINT depreciation_asset_useful_life_first_open_year CHECK (first_open_year IS NULL OR first_open_year BETWEEN 1900 AND 2999)
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION depreciation_asset_useful_life_declared_afa() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      row jsonb;
      named_party text;
      contract_year integer;
    BEGIN
      -- The shape first (the CHECK says the same; a trigger runs before it).
      IF jsonb_typeof(NEW.declared_afa) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.declared_afa) > 20 THEN
        RAISE EXCEPTION 'DepreciationAsset %: the declared AfA is an array of at most 20 (api-design §59G Part 2)', NEW.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      IF jsonb_array_length(NEW.declared_afa) = 0 THEN
        RETURN NEW;
      END IF;
      SELECT extract(year FROM contract_date)::int INTO contract_year FROM acquisition WHERE id = NEW.acquisition_id;
      IF NEW.valuation_date IS NULL OR contract_year IS NULL
         OR (extract(year FROM NEW.valuation_date)::int <= contract_year AND extract(year FROM NEW.evidence_date)::int <= contract_year) THEN
        RAISE EXCEPTION 'DepreciationAsset %: a declared AfA belongs only to an entry whose Stichtag or document lies after its contract year (api-design §59G Part 2, §59I)', NEW.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      FOR row IN SELECT value FROM jsonb_array_elements(NEW.declared_afa) LOOP
        IF jsonb_typeof(row) <> 'object'
           OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(row) AS k) IS DISTINCT FROM ARRAY['amount', 'evidenceReference', 'partyId', 'throughYear']
           OR jsonb_typeof(row -> 'partyId') <> 'string'
           OR jsonb_typeof(row -> 'amount') <> 'string'
           OR (row ->> 'amount') !~ '^(0|[1-9][0-9]{0,12})[.][0-9]{2}$'
           OR jsonb_typeof(row -> 'throughYear') <> 'number'
           OR (row ->> 'throughYear') !~ '^[0-9]{4}$'
           OR (row ->> 'throughYear')::int NOT BETWEEN 2000 AND 2100
           OR jsonb_typeof(row -> 'evidenceReference') <> 'string'
           OR length(row ->> 'evidenceReference') NOT BETWEEN 1 AND 500 THEN
          RAISE EXCEPTION 'DepreciationAsset %: a declared AfA is { partyId, throughYear 2000–2100, amount >= 0.00, evidenceReference 1–500 } (api-design §59G Part 2)', NEW.asset_id
            USING ERRCODE = 'check_violation';
        END IF;
        named_party := row ->> 'partyId';
        IF NOT EXISTS (SELECT 1 FROM party WHERE party.id::text = named_party AND party.mre_realm_id = NEW.mre_realm_id) THEN
          RAISE EXCEPTION 'DepreciationAsset %: the declared AfA names Party %, not one of the Realm (api-design §59G Part 2)', NEW.asset_id, named_party
            USING ERRCODE = 'foreign_key_violation';
        END IF;
      END LOOP;
      IF (SELECT count(DISTINCT value ->> 'partyId') FROM jsonb_array_elements(NEW.declared_afa)) <> jsonb_array_length(NEW.declared_afa) THEN
        RAISE EXCEPTION 'DepreciationAsset %: at most one declared AfA per owner (api-design §59G Part 2)', NEW.asset_id
          USING ERRCODE = 'unique_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      ADD COLUMN shorter_life_first_open_year integer,
      ADD COLUMN shorter_life_evidence_date date,
      ADD CONSTRAINT depreciation_schedule_version_component_first_open_year CHECK (
        shorter_life_valuation_date IS NOT NULL OR (shorter_life_first_open_year IS NULL AND shorter_life_evidence_date IS NULL)
      )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: a person's statement and a recorded version are never dropped silently.
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_asset_useful_life WHERE first_open_year IS NOT NULL) THEN
        RAISE EXCEPTION 'depreciation_asset_useful_life: an entry states a first open year; it is never dropped silently (api-design §59I)'
          USING ERRCODE = 'check_violation';
      END IF;
      IF EXISTS (
        SELECT 1 FROM depreciation_asset_useful_life u JOIN acquisition a ON a.id = u.acquisition_id
        WHERE u.declared_afa <> '[]'::jsonb AND extract(year FROM u.valuation_date)::int <= extract(year FROM a.contract_date)::int
      ) THEN
        RAISE EXCEPTION 'depreciation_asset_useful_life: a declared AfA of a late document exists; 0061''s guard would refuse it (api-design §59I)'
          USING ERRCODE = 'check_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM depreciation_schedule_version) THEN
        RAISE EXCEPTION 'depreciation_schedule_version: a recorded version exists; its inputs are never dropped silently (api-design §59I)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_first_open_year,
      DROP COLUMN shorter_life_evidence_date,
      DROP COLUMN shorter_life_first_open_year
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION depreciation_asset_useful_life_declared_afa() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      row jsonb;
      named_party text;
      contract_year integer;
    BEGIN
      -- The shape first (the CHECK says the same; a trigger runs before it).
      IF jsonb_typeof(NEW.declared_afa) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.declared_afa) > 20 THEN
        RAISE EXCEPTION 'DepreciationAsset %: the declared AfA is an array of at most 20 (api-design §59G Part 2)', NEW.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      IF jsonb_array_length(NEW.declared_afa) = 0 THEN
        RETURN NEW;
      END IF;
      SELECT extract(year FROM contract_date)::int INTO contract_year FROM acquisition WHERE id = NEW.acquisition_id;
      IF NEW.valuation_date IS NULL OR contract_year IS NULL OR extract(year FROM NEW.valuation_date)::int <= contract_year THEN
        RAISE EXCEPTION 'DepreciationAsset %: a declared AfA belongs only to an entry whose Stichtag lies after its contract year (api-design §59G Part 2)', NEW.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      FOR row IN SELECT value FROM jsonb_array_elements(NEW.declared_afa) LOOP
        IF jsonb_typeof(row) <> 'object'
           OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(row) AS k) IS DISTINCT FROM ARRAY['amount', 'evidenceReference', 'partyId', 'throughYear']
           OR jsonb_typeof(row -> 'partyId') <> 'string'
           OR jsonb_typeof(row -> 'amount') <> 'string'
           OR (row ->> 'amount') !~ '^(0|[1-9][0-9]{0,12})[.][0-9]{2}$'
           OR jsonb_typeof(row -> 'throughYear') <> 'number'
           OR (row ->> 'throughYear') !~ '^[0-9]{4}$'
           OR (row ->> 'throughYear')::int NOT BETWEEN 2000 AND 2100
           OR jsonb_typeof(row -> 'evidenceReference') <> 'string'
           OR length(row ->> 'evidenceReference') NOT BETWEEN 1 AND 500 THEN
          RAISE EXCEPTION 'DepreciationAsset %: a declared AfA is { partyId, throughYear 2000–2100, amount >= 0.00, evidenceReference 1–500 } (api-design §59G Part 2)', NEW.asset_id
            USING ERRCODE = 'check_violation';
        END IF;
        named_party := row ->> 'partyId';
        IF NOT EXISTS (SELECT 1 FROM party WHERE party.id::text = named_party AND party.mre_realm_id = NEW.mre_realm_id) THEN
          RAISE EXCEPTION 'DepreciationAsset %: the declared AfA names Party %, not one of the Realm (api-design §59G Part 2)', NEW.asset_id, named_party
            USING ERRCODE = 'foreign_key_violation';
        END IF;
      END LOOP;
      IF (SELECT count(DISTINCT value ->> 'partyId') FROM jsonb_array_elements(NEW.declared_afa)) <> jsonb_array_length(NEW.declared_afa) THEN
        RAISE EXCEPTION 'DepreciationAsset %: at most one declared AfA per owner (api-design §59G Part 2)', NEW.asset_id
          USING ERRCODE = 'unique_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      DROP CONSTRAINT depreciation_asset_useful_life_first_open_year,
      DROP COLUMN first_open_year
  `.execute(db);
}
