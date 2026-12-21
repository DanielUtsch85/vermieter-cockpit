import { sql, type Kysely } from 'kysely';

/**
 * VC-X-111 (api-design.md §59I "Amendment: the release confirms the three values"; Entscheidung des Projektinhabers,
 * 2026-12-20, open questions 1–6 as proposed): the release of a late shorter useful life stores the three values DE
 * computed and the release confirmed, the switch month `S`, the last month `L` and each owner's residual value `R_i`.
 *
 * - `depreciation_asset_useful_life` (0049) gains `released_switch_month` and `released_last_month` (`YYYY-MM`, both or
 *   neither, `S <= L`), set only on an `ADVISOR_CONFIRMED` entry (CHECKs `depreciation_asset_useful_life_released_months`
 *   and `depreciation_asset_useful_life_released_state`), and the key `(asset_id, acquisition_id, mre_realm_id)` the
 *   values refer to with the Realm.
 * - `depreciation_asset_useful_life_release_value`: one row per part (`OWNER:{partyId}` or `NOT_OWNED`) with its amount,
 *   referring to its entry by the composite key with the Realm (never into another Realm), the owner to a Party of the
 *   same Realm; money as `amount numeric` (scale ≤ 2, ≥ 0) with `currency` `EUR`. Removed with its entry (`ON DELETE
 *   CASCADE`). The guard `depreciation_asset_useful_life_release_value_guard` refuses a value of an asset that is not
 *   `ACTIVE` and a value of an entry without released months; `depreciation_asset_useful_life_released_guard` refuses to
 *   clear or change an entry's released months while values of the old release are stored.
 * - `depreciation_schedule_version_component` (0052) gains `shorter_life_released_values` (`jsonb`, an object or `NULL`),
 *   set only beside a Stichtag: the released values among a recorded version's inputs (§60; rule 8).
 * - **No backfill** (open question 4): an entry released before this migration holds no values and reads
 *   `CONFIRMED_VALUES` in `missing` until it is released again; a value nobody confirmed is never written.
 * - `down` refuses while a value, a released month or a recorded version's released values are stored; else it drops
 *   what `up` added.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      ADD COLUMN released_switch_month text,
      ADD COLUMN released_last_month text,
      ADD CONSTRAINT depreciation_asset_useful_life_released_months CHECK (
        (released_switch_month IS NULL AND released_last_month IS NULL)
        OR (
          -- Both named explicitly: a NULL month would make the comparisons NULL, and a NULL CHECK passes.
          released_switch_month IS NOT NULL
          AND released_last_month IS NOT NULL
          AND released_switch_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
          AND released_last_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
          AND released_switch_month <= released_last_month
        )
      ),
      ADD CONSTRAINT depreciation_asset_useful_life_released_state CHECK (released_switch_month IS NULL OR review_state = 'ADVISOR_CONFIRMED'),
      ADD CONSTRAINT depreciation_asset_useful_life_realm_key UNIQUE (asset_id, acquisition_id, mre_realm_id)
  `.execute(db);
  await sql`
    CREATE TABLE depreciation_asset_useful_life_release_value (
      asset_id uuid NOT NULL,
      acquisition_id uuid NOT NULL,
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      part_key text NOT NULL,
      owner_party_id uuid,
      amount numeric NOT NULL CHECK (scale(amount) <= 2 AND amount >= 0 AND amount < 1e18),
      currency text NOT NULL CHECK (currency IN ('EUR')),
      CONSTRAINT depreciation_asset_useful_life_release_value_key PRIMARY KEY (asset_id, acquisition_id, part_key),
      CONSTRAINT depreciation_asset_useful_life_release_value_entry_fk FOREIGN KEY (asset_id, acquisition_id, mre_realm_id)
        REFERENCES depreciation_asset_useful_life (asset_id, acquisition_id, mre_realm_id) ON DELETE CASCADE,
      CONSTRAINT depreciation_asset_useful_life_release_value_owner_fk FOREIGN KEY (owner_party_id, mre_realm_id) REFERENCES party (id, mre_realm_id),
      CONSTRAINT depreciation_asset_useful_life_release_value_part CHECK (
        (part_key = 'NOT_OWNED' AND owner_party_id IS NULL) OR (owner_party_id IS NOT NULL AND part_key = 'OWNER:' || owner_party_id::text)
      )
    )
  `.execute(db);
  await sql`
    CREATE FUNCTION depreciation_asset_useful_life_release_value_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      v record;
      asset_status text;
      switch_month text;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        v := OLD;
      ELSE
        v := NEW;
      END IF;
      SELECT status INTO asset_status FROM depreciation_asset WHERE id = v.asset_id;
      IF asset_status IS DISTINCT FROM 'ACTIVE' THEN
        RAISE EXCEPTION 'DepreciationAsset %: % takes no change of its released values (ASSET_NOT_ACTIVE)', v.asset_id, coalesce(asset_status, 'unknown')
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      SELECT released_switch_month INTO switch_month FROM depreciation_asset_useful_life WHERE asset_id = NEW.asset_id AND acquisition_id = NEW.acquisition_id;
      IF switch_month IS NULL THEN
        RAISE EXCEPTION 'DepreciationAsset %: a released value belongs only to an entry released with its months (api-design §59I, VC-X-111)', NEW.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER depreciation_asset_useful_life_release_value_guard
      BEFORE INSERT OR UPDATE OR DELETE ON depreciation_asset_useful_life_release_value
      FOR EACH ROW EXECUTE FUNCTION depreciation_asset_useful_life_release_value_guard()
  `.execute(db);
  await sql`
    CREATE FUNCTION depreciation_asset_useful_life_released_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NEW.released_switch_month, NEW.released_last_month) IS DISTINCT FROM (OLD.released_switch_month, OLD.released_last_month)
         AND EXISTS (
           SELECT 1 FROM depreciation_asset_useful_life_release_value
           WHERE asset_id = OLD.asset_id AND acquisition_id = OLD.acquisition_id
         ) THEN
        RAISE EXCEPTION 'DepreciationAsset %: the released months change only once the values of the old release are removed (api-design §59I, VC-X-111)', OLD.asset_id
          USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER depreciation_asset_useful_life_released_guard
      BEFORE UPDATE ON depreciation_asset_useful_life
      FOR EACH ROW EXECUTE FUNCTION depreciation_asset_useful_life_released_guard()
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      ADD COLUMN shorter_life_released_values jsonb,
      ADD CONSTRAINT depreciation_schedule_version_component_released_values CHECK (
        shorter_life_released_values IS NULL
        OR (shorter_life_valuation_date IS NOT NULL AND jsonb_typeof(shorter_life_released_values) = 'object')
      )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: a confirmed release and a recorded version are never dropped silently.
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_asset_useful_life_release_value)
         OR EXISTS (SELECT 1 FROM depreciation_asset_useful_life WHERE released_switch_month IS NOT NULL) THEN
        RAISE EXCEPTION 'depreciation_asset_useful_life: released values are stored; they are never dropped silently (api-design §59I, VC-X-111)'
          USING ERRCODE = 'check_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM depreciation_schedule_version_component WHERE shorter_life_released_values IS NOT NULL) THEN
        RAISE EXCEPTION 'depreciation_schedule_version_component: a recorded version holds released values; they are never dropped silently (api-design §59I, VC-X-111)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_released_values,
      DROP COLUMN shorter_life_released_values
  `.execute(db);
  await sql`DROP TRIGGER depreciation_asset_useful_life_released_guard ON depreciation_asset_useful_life`.execute(db);
  await sql`DROP FUNCTION depreciation_asset_useful_life_released_guard()`.execute(db);
  await sql`DROP TABLE depreciation_asset_useful_life_release_value`.execute(db);
  await sql`DROP FUNCTION depreciation_asset_useful_life_release_value_guard()`.execute(db);
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      DROP CONSTRAINT depreciation_asset_useful_life_realm_key,
      DROP CONSTRAINT depreciation_asset_useful_life_released_state,
      DROP CONSTRAINT depreciation_asset_useful_life_released_months,
      DROP COLUMN released_last_month,
      DROP COLUMN released_switch_month
  `.execute(db);
}
