import { sql, type Kysely } from 'kysely';

/**
 * VC-X-101 (api-design.md §59H; Entscheidung des Projektinhabers, 2026-12-15 question 1 and 2026-12-18, the code go):
 * a separate asset's link says what the item is for the asset.
 *
 * - `depreciation_asset_item` (0051) gains `role` (`text NOT NULL DEFAULT 'ACQUISITION_COST'`), CHECK
 *   `depreciation_asset_item_role`: `ACQUISITION_COST` or `ADDITION` („wird Teil der Küche“). Every existing link keeps
 *   what it was, acquisition cost, by the default; no other backfill.
 * - The guard of 0051 (`depreciation_asset_item_guard`) also lets an `ACTIVE` link of an `ACTIVE` separate asset change
 *   its `role` and nothing else (the amend writes the difference, never the whole list); the void's cascade keeps the
 *   role as it keeps every other field. Insert and delete are checked as before.
 * - Whether an `ADDITION` lies after `acquiredOn`'s year is the command's (`400 ADDITION_IN_ACQUISITION_YEAR`) and the
 *   read's (rule 1 is judged on every read): a later change of the asset or of the item is never refused here.
 * - `down` refuses while a link is an `ADDITION` (its role has no place in 0051's schema); else it restores 0051's guard
 *   verbatim and drops the column.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE depreciation_asset_item
      ADD COLUMN role text NOT NULL DEFAULT 'ACQUISITION_COST',
      ADD CONSTRAINT depreciation_asset_item_role CHECK (role IN ('ACQUISITION_COST', 'ADDITION'))
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION depreciation_asset_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      link record;
      a record;
      found boolean;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        link := OLD;
      ELSE
        link := NEW;
      END IF;
      -- The PropertyReference first: the lock order of every writer of it (§26.1, §28.1, §59).
      UPDATE property_reference SET version = version WHERE id = link.property_reference_id;
      IF TG_OP = 'UPDATE' THEN
        -- Only the cascade of a void (0051's foreign key), ACTIVE → VOID with the role kept; or, 0081 (§59H), the role of
        -- an ACTIVE link of an ACTIVE separate asset and nothing else.
        IF (NEW.asset_id, NEW.mre_realm_id, NEW.property_reference_id, NEW.source_type, NEW.source_id, NEW.source_position, NEW.created_at, NEW.created_by)
              IS DISTINCT FROM
              (OLD.asset_id, OLD.mre_realm_id, OLD.property_reference_id, OLD.source_type, OLD.source_id, OLD.source_position, OLD.created_at, OLD.created_by)
           OR NOT (
             (OLD.asset_status = 'ACTIVE' AND NEW.asset_status = 'VOID' AND NEW.role = OLD.role)
             OR (OLD.asset_status = 'ACTIVE' AND NEW.asset_status = 'ACTIVE' AND NEW.role <> OLD.role)
           ) THEN
          RAISE EXCEPTION 'DepreciationAsset %: a link changes only by the void of its asset, or by its role (api-design §59B, §59H)', OLD.asset_id
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.asset_status = 'ACTIVE' THEN
          SELECT status, asset_type INTO a FROM depreciation_asset WHERE id = NEW.asset_id;
          IF a.status IS DISTINCT FROM 'ACTIVE' OR a.asset_type IS DISTINCT FROM 'SEPARATE_ASSET' THEN
            RAISE EXCEPTION 'DepreciationAsset %: items are linked or unlinked only on an ACTIVE separate asset (ASSET_NOT_ACTIVE)', NEW.asset_id
              USING ERRCODE = 'integrity_constraint_violation';
          END IF;
        END IF;
        RETURN NEW;
      END IF;
      SELECT status, asset_type INTO a FROM depreciation_asset WHERE id = link.asset_id;
      IF a.status IS DISTINCT FROM 'ACTIVE' OR a.asset_type IS DISTINCT FROM 'SEPARATE_ASSET' THEN
        RAISE EXCEPTION 'DepreciationAsset %: items are linked or unlinked only on an ACTIVE separate asset (ASSET_NOT_ACTIVE)', link.asset_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      IF NEW.source_type = 'TRANSACTION_SPLIT' THEN
        found := EXISTS (SELECT 1 FROM transaction_split s
                          WHERE s.id = NEW.source_id AND s.mre_realm_id = NEW.mre_realm_id AND s.property_reference_id = NEW.property_reference_id);
      ELSIF NEW.source_type = 'WEG_RESERVE_WITHDRAWAL' THEN
        found := EXISTS (SELECT 1 FROM weg_annual_statement st JOIN weg_membership m ON m.id = st.membership_id
                          CROSS JOIN LATERAL jsonb_array_elements(coalesce(st.reserve -> 'lines', '[]'::jsonb)) AS l
                          WHERE st.id = NEW.source_id AND st.mre_realm_id = NEW.mre_realm_id AND m.property_reference_id = NEW.property_reference_id
                            AND (l ->> 'position')::integer = NEW.source_position AND l ->> 'kind' = 'WITHDRAWAL');
      ELSE
        found := EXISTS (SELECT 1 FROM weg_special_assessment sa JOIN weg_membership m ON m.id = sa.membership_id
                          CROSS JOIN LATERAL jsonb_array_elements(sa.uses) AS u
                          WHERE sa.id = NEW.source_id AND sa.mre_realm_id = NEW.mre_realm_id AND m.property_reference_id = NEW.property_reference_id
                            AND (u ->> 'position')::integer = NEW.source_position);
      END IF;
      IF NOT found THEN
        RAISE EXCEPTION 'DepreciationAsset %: % % (position %) is no source of this Realm and PropertyReference (api-design §59B)',
          NEW.asset_id, NEW.source_type, NEW.source_id, NEW.source_position USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF (SELECT count(*) FROM depreciation_asset_item WHERE asset_id = NEW.asset_id) >= 50 THEN
        RAISE EXCEPTION 'DepreciationAsset %: at most 50 items (api-design §59B)', NEW.asset_id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_asset_item WHERE role <> 'ACQUISITION_COST') THEN
        RAISE EXCEPTION 'depreciation_asset_item: a link is an ADDITION (api-design §59H); 0081 cannot be undone without losing it'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  // 0051's guard, verbatim.
  await sql`
    CREATE OR REPLACE FUNCTION depreciation_asset_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      link record;
      a record;
      found boolean;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        link := OLD;
      ELSE
        link := NEW;
      END IF;
      -- The PropertyReference first: the lock order of every writer of it (§26.1, §28.1, §59).
      UPDATE property_reference SET version = version WHERE id = link.property_reference_id;
      IF TG_OP = 'UPDATE' THEN
        -- Only the cascade of a void (0051's foreign key): ACTIVE → VOID, nothing else.
        IF NOT (OLD.asset_status = 'ACTIVE' AND NEW.asset_status = 'VOID')
           OR (NEW.asset_id, NEW.mre_realm_id, NEW.property_reference_id, NEW.source_type, NEW.source_id, NEW.source_position, NEW.created_at, NEW.created_by)
              IS DISTINCT FROM
              (OLD.asset_id, OLD.mre_realm_id, OLD.property_reference_id, OLD.source_type, OLD.source_id, OLD.source_position, OLD.created_at, OLD.created_by) THEN
          RAISE EXCEPTION 'DepreciationAsset %: a link changes only by the void of its asset (api-design §59B)', OLD.asset_id
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      SELECT status, asset_type INTO a FROM depreciation_asset WHERE id = link.asset_id;
      IF a.status IS DISTINCT FROM 'ACTIVE' OR a.asset_type IS DISTINCT FROM 'SEPARATE_ASSET' THEN
        RAISE EXCEPTION 'DepreciationAsset %: items are linked or unlinked only on an ACTIVE separate asset (ASSET_NOT_ACTIVE)', link.asset_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      IF NEW.source_type = 'TRANSACTION_SPLIT' THEN
        found := EXISTS (SELECT 1 FROM transaction_split s
                          WHERE s.id = NEW.source_id AND s.mre_realm_id = NEW.mre_realm_id AND s.property_reference_id = NEW.property_reference_id);
      ELSIF NEW.source_type = 'WEG_RESERVE_WITHDRAWAL' THEN
        found := EXISTS (SELECT 1 FROM weg_annual_statement st JOIN weg_membership m ON m.id = st.membership_id
                          CROSS JOIN LATERAL jsonb_array_elements(coalesce(st.reserve -> 'lines', '[]'::jsonb)) AS l
                          WHERE st.id = NEW.source_id AND st.mre_realm_id = NEW.mre_realm_id AND m.property_reference_id = NEW.property_reference_id
                            AND (l ->> 'position')::integer = NEW.source_position AND l ->> 'kind' = 'WITHDRAWAL');
      ELSE
        found := EXISTS (SELECT 1 FROM weg_special_assessment sa JOIN weg_membership m ON m.id = sa.membership_id
                          CROSS JOIN LATERAL jsonb_array_elements(sa.uses) AS u
                          WHERE sa.id = NEW.source_id AND sa.mre_realm_id = NEW.mre_realm_id AND m.property_reference_id = NEW.property_reference_id
                            AND (u ->> 'position')::integer = NEW.source_position);
      END IF;
      IF NOT found THEN
        RAISE EXCEPTION 'DepreciationAsset %: % % (position %) is no source of this Realm and PropertyReference (api-design §59B)',
          NEW.asset_id, NEW.source_type, NEW.source_id, NEW.source_position USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF (SELECT count(*) FROM depreciation_asset_item WHERE asset_id = NEW.asset_id) >= 50 THEN
        RAISE EXCEPTION 'DepreciationAsset %: at most 50 items (api-design §59B)', NEW.asset_id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`ALTER TABLE depreciation_asset_item DROP CONSTRAINT depreciation_asset_item_role, DROP COLUMN role`.execute(db);
}
