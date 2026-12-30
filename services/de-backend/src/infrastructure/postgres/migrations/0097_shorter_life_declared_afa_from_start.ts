import { sql, type Kysely } from 'kysely';

/**
 * VC-X-160 (api-design.md §59K "An Entry with Evidence from the Start, Entered after Earlier Years Are Closed";
 * Entscheidung des Projektinhabers, 2026-12-29, B1–B8 and the follow-up on question 3: „Start-Go für den Code-PR nach dem
 * Merge, mit Migration (erweiterter Guard aus 0080) …“): an entry whose Stichtag and document lie in its first year, but
 * whose first open year lies after it, needs the declared AfA per owner through the year before (§59K rule 3), so the
 * database must store it.
 *
 * - The guard of 0080 (`depreciation_asset_useful_life_declared_afa`) also accepts a declared AfA on an entry whose
 *   **first open year** lies after its contract year (§59K rule 5). A declared AfA on an entry whose Stichtag, document
 *   and first open year all lie in or before its contract year, or one without a first open year, is still refused;
 *   everything else the guard checks (the shape, the Parties of the Realm, one per owner) is 0080's, unchanged.
 * - No column, no CHECK, no backfill: existing rows are not touched (a value would be a statement nobody made). Recording
 *   is disabled and stage 3 is locked: no productive entry exists.
 * - `down` refuses while a declared AfA exists that only this guard allows (an entry from the start with a first open year
 *   after its contract year); else it restores 0080's function verbatim.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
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
         OR (extract(year FROM NEW.valuation_date)::int <= contract_year AND extract(year FROM NEW.evidence_date)::int <= contract_year
             AND (NEW.first_open_year IS NULL OR NEW.first_open_year <= contract_year)) THEN
        RAISE EXCEPTION 'DepreciationAsset %: a declared AfA belongs only to an entry whose Stichtag, document or first open year lies after its contract year (api-design §59G Part 2, §59I, §59K)', NEW.asset_id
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
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is replaced: a person's statement is never left behind a guard that would refuse it.
  await sql`
    DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM depreciation_asset_useful_life u JOIN acquisition a ON a.id = u.acquisition_id
        WHERE u.declared_afa <> '[]'::jsonb
          AND extract(year FROM u.valuation_date)::int <= extract(year FROM a.contract_date)::int
          AND extract(year FROM u.evidence_date)::int <= extract(year FROM a.contract_date)::int
      ) THEN
        RAISE EXCEPTION 'depreciation_asset_useful_life: a declared AfA of an entry from the start exists; 0080''s guard would refuse it (api-design §59K)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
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
}
