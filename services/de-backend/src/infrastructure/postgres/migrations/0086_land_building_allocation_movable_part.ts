import { sql, type Kysely } from 'kysely';

/**
 * VC-X-114: a purchase-price share for an existing movable asset at acquisition (api-design.md §59J, rule 1 and
 * "Migration"; Entscheidung des Projektinhabers, 2026-12-22, questions 1 and 2: the share is entered on the land/building
 * allocation of §27.3, its remaining useful life in whole months 1–1188).
 *
 * - `land_building_allocation_movable_part`: 0–10 parts of one allocation (`position` 1–10), each naming a separate
 *   asset of the Acquisition's PropertyReference in the same Realm (a composite FK to 0049's
 *   `depreciation_asset_entry_key`), an `amount` > 0 in EUR (scale ≤ 2), `remaining_useful_life_months` 1–1188 and
 *   `remaining_useful_life_basis` 1–500 characters. One asset at most once per allocation.
 * - `land_building_allocation_movable_part_insert`: a part is inserted only for an allocation created in the same
 *   transaction (its `created_at` is the transaction's `now()`), on an Acquisition of the part's PropertyReference, and
 *   only for an `ACTIVE` `SEPARATE_ASSET` (a later void keeps the part as history, §59J edge case 2).
 * - `land_building_allocation_movable_part_frozen`: a part never changes and is never deleted (frozen like its
 *   allocation; a correction is a superseding allocation).
 * - The sum rule `land + building + Σ parts = total` becomes a deferred constraint trigger
 *   `land_building_allocation_sum` on both tables (checked at commit for every allocation written or given a part); it
 *   replaces 0023's CHECK of the same name, which cannot be deferred in PostgreSQL. Without parts it checks exactly what
 *   the CHECK checked.
 * - `land_building_allocation_realm_key UNIQUE (id, mre_realm_id)`, so a part never names another Realm's allocation.
 * - **No backfill:** no allocation has a part; every existing figure is unchanged.
 * - `down`: refused while a part exists; else the trigger, the table and the functions dropped, 0023's CHECK restored
 *   verbatim and the key dropped.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE land_building_allocation ADD CONSTRAINT land_building_allocation_realm_key UNIQUE (id, mre_realm_id)`.execute(db);
  await sql`
    CREATE TABLE land_building_allocation_movable_part (
      allocation_id uuid NOT NULL,
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      position integer NOT NULL CHECK (position BETWEEN 1 AND 10),
      property_reference_id uuid NOT NULL,
      depreciation_asset_id uuid NOT NULL,
      amount numeric NOT NULL CHECK (scale(amount) <= 2 AND amount > 0 AND amount < 1e18),
      currency text NOT NULL CHECK (currency IN ('EUR')),
      remaining_useful_life_months integer NOT NULL CHECK (remaining_useful_life_months BETWEEN 1 AND 1188),
      remaining_useful_life_basis text NOT NULL CHECK (length(remaining_useful_life_basis) BETWEEN 1 AND 500),
      PRIMARY KEY (allocation_id, position),
      CONSTRAINT land_building_allocation_movable_part_allocation_fk FOREIGN KEY (allocation_id, mre_realm_id)
        REFERENCES land_building_allocation (id, mre_realm_id),
      CONSTRAINT land_building_allocation_movable_part_asset_fk FOREIGN KEY (depreciation_asset_id, mre_realm_id, property_reference_id)
        REFERENCES depreciation_asset (id, mre_realm_id, property_reference_id),
      CONSTRAINT land_building_allocation_movable_part_once UNIQUE (allocation_id, depreciation_asset_id)
    )
  `.execute(db);
  await sql`CREATE INDEX land_building_allocation_movable_part_asset_idx ON land_building_allocation_movable_part (depreciation_asset_id)`.execute(db);

  await sql`
    CREATE FUNCTION land_building_allocation_movable_part_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      allocation record;
      asset record;
    BEGIN
      SELECT a.created_at, q.property_reference_id INTO allocation
        FROM land_building_allocation a JOIN acquisition q ON q.id = a.acquisition_id
        WHERE a.id = NEW.allocation_id;
      IF allocation.created_at IS DISTINCT FROM now() THEN
        RAISE EXCEPTION 'LandBuildingAllocation %: a movable part is only written with its allocation (api-design §59J)', NEW.allocation_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF allocation.property_reference_id IS DISTINCT FROM NEW.property_reference_id THEN
        RAISE EXCEPTION 'LandBuildingAllocation %: a movable part names an asset of another PropertyReference (api-design §59J)', NEW.allocation_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      SELECT asset_type, status INTO asset FROM depreciation_asset WHERE id = NEW.depreciation_asset_id;
      IF asset.asset_type IS DISTINCT FROM 'SEPARATE_ASSET' OR asset.status IS DISTINCT FROM 'ACTIVE' THEN
        RAISE EXCEPTION 'LandBuildingAllocation %: a movable part names only an ACTIVE separate asset (api-design §59J)', NEW.allocation_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER land_building_allocation_movable_part_insert BEFORE INSERT ON land_building_allocation_movable_part
      FOR EACH ROW EXECUTE FUNCTION land_building_allocation_movable_part_insert()
  `.execute(db);
  await sql`
    CREATE FUNCTION land_building_allocation_movable_part_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'LandBuildingAllocation %: a movable part never changes and is never deleted; supersede the allocation (api-design §59J)',
        OLD.allocation_id USING ERRCODE = 'integrity_constraint_violation';
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER land_building_allocation_movable_part_frozen BEFORE UPDATE OR DELETE ON land_building_allocation_movable_part
      FOR EACH ROW EXECUTE FUNCTION land_building_allocation_movable_part_frozen()
  `.execute(db);

  await sql`ALTER TABLE land_building_allocation DROP CONSTRAINT land_building_allocation_sum`.execute(db);
  await sql`
    CREATE FUNCTION land_building_allocation_sum() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      target uuid;
      row record;
      parts numeric;
    BEGIN
      -- Each branch reads only its own table's column (a record field is resolved when the statement runs).
      IF TG_TABLE_NAME = 'land_building_allocation' THEN
        target := NEW.id;
      ELSE
        target := NEW.allocation_id;
      END IF;
      SELECT total_allocable_amount, land_amount, building_amount INTO row FROM land_building_allocation WHERE id = target;
      SELECT coalesce(sum(amount), 0) INTO parts FROM land_building_allocation_movable_part WHERE allocation_id = target;
      IF row.land_amount + row.building_amount + parts <> row.total_allocable_amount THEN
        RAISE EXCEPTION 'LandBuildingAllocation %: land + building + movable parts must equal the total exactly (api-design §27.3, §59J)', target
          USING ERRCODE = 'check_violation';
      END IF;
      RETURN NULL;
    END $$
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER land_building_allocation_sum AFTER INSERT ON land_building_allocation
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION land_building_allocation_sum()
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER land_building_allocation_movable_part_sum AFTER INSERT ON land_building_allocation_movable_part
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION land_building_allocation_sum()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const parts = await sql<{ n: string }>`SELECT count(*)::text AS n FROM land_building_allocation_movable_part`.execute(db);
  if (parts.rows[0]?.n !== '0') {
    throw new Error('0086 down refused: a land/building allocation has a movable part (api-design §59J); it has no place in the schema before 0086');
  }
  await sql`DROP TRIGGER land_building_allocation_sum ON land_building_allocation`.execute(db);
  await sql`DROP TABLE land_building_allocation_movable_part`.execute(db);
  await sql`DROP FUNCTION land_building_allocation_sum()`.execute(db);
  await sql`DROP FUNCTION land_building_allocation_movable_part_frozen()`.execute(db);
  await sql`DROP FUNCTION land_building_allocation_movable_part_insert()`.execute(db);
  await sql`ALTER TABLE land_building_allocation ADD CONSTRAINT land_building_allocation_sum CHECK (land_amount + building_amount = total_allocable_amount)`.execute(
    db,
  );
  await sql`ALTER TABLE land_building_allocation DROP CONSTRAINT land_building_allocation_realm_key`.execute(db);
}
