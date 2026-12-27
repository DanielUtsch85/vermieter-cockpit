import { sql, type Kysely } from 'kysely';

/**
 * VC-X-147 (G4; api-design.md §59J "Amendment of 2026-12-27"; Entscheidung des Projektinhabers, 2026-12-27, Abend,
 * questions 1–5 as proposed): incidental costs per kind, and the confirmation of a purchase part per Acquisition.
 *
 * - `acquisition_cost_classification.movable_part_share`: `SHARED` (by the price quota over land, building and every
 *   movable part) or `PROPERTY_ONLY` (land and building only). Existing rows read `SHARED` by the column's default, which
 *   is the rule of before; no other backfill. Frozen with the classification by 0054's `…_frozen` (it compares the whole
 *   row except `superseded_at`), so nothing is added there.
 * - `acquisition_purchase_part_confirmation`: a user's confirmation, for one Acquisition and its current allocation, of
 *   the price assignment of its movable parts, the cost split and each part's remaining life, as the fingerprint over
 *   them (SHA-256, the command's). Realm-bound; the allocation belongs to the Acquisition (0023's
 *   `land_building_allocation_chain_key`); `ACTIVE` → `WITHDRAWN` with the three withdrawal fields set together, as
 *   §58E's statements; one `ACTIVE` per Acquisition and fingerprint (unique, partial).
 * - Guards: `…_insert` writes the Acquisition row first (the lock order of the Acquisition's writers, §27.2) and admits
 *   only `ACTIVE`, version 1, no withdrawal, of the Acquisition's current allocation with at least one movable part.
 *   `…_frozen` is 0060's `tax_statement_frozen()`: the only change is `ACTIVE` → `WITHDRAWN` with its reason and version
 *   + 1; never deleted.
 * - Not here: whether the flag is informative (a derivation of the schedule, which compares the fingerprints).
 * - `down` refuses while a classification is `PROPERTY_ONLY` or a confirmation exists (neither has a place in the schema
 *   before), else drops the table, its function and the column.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE acquisition_cost_classification
      ADD COLUMN movable_part_share text NOT NULL DEFAULT 'SHARED'
      CONSTRAINT acquisition_cost_classification_movable_part_share CHECK (movable_part_share IN ('SHARED', 'PROPERTY_ONLY'))
  `.execute(db);

  const reason = (column: string) => sql.raw(`${column} = btrim(${column}) AND length(${column}) BETWEEN 1 AND 500`);
  await sql`
    CREATE TABLE acquisition_purchase_part_confirmation (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      acquisition_id uuid NOT NULL,
      allocation_id uuid NOT NULL,
      fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
      reason text CHECK (${reason('reason')}),
      confirmed_at timestamptz NOT NULL DEFAULT now(),
      confirmed_by text NOT NULL CHECK (length(confirmed_by) BETWEEN 1 AND 500),
      status text NOT NULL CHECK (status IN ('ACTIVE', 'WITHDRAWN')),
      withdrawn_at timestamptz,
      withdrawn_by text,
      withdraw_reason text CHECK (${reason('withdraw_reason')}),
      version integer NOT NULL DEFAULT 1,
      CONSTRAINT acquisition_purchase_part_confirmation_withdrawal CHECK (
        (status = 'WITHDRAWN') = (withdrawn_at IS NOT NULL) AND (status = 'WITHDRAWN') = (withdrawn_by IS NOT NULL)
        AND (status = 'WITHDRAWN') = (withdraw_reason IS NOT NULL)
      ),
      CONSTRAINT acquisition_purchase_part_confirmation_acquisition_fk FOREIGN KEY (acquisition_id, mre_realm_id)
        REFERENCES acquisition (id, mre_realm_id),
      CONSTRAINT acquisition_purchase_part_confirmation_allocation_fk FOREIGN KEY (allocation_id, acquisition_id)
        REFERENCES land_building_allocation (id, acquisition_id),
      CONSTRAINT acquisition_purchase_part_confirmation_realm_key UNIQUE (id, mre_realm_id)
    )
  `.execute(db);
  await sql`
    CREATE UNIQUE INDEX acquisition_purchase_part_confirmation_active
      ON acquisition_purchase_part_confirmation (acquisition_id, fingerprint) WHERE status = 'ACTIVE'
  `.execute(db);
  await sql`
    CREATE INDEX acquisition_purchase_part_confirmation_acquisition_idx ON acquisition_purchase_part_confirmation (acquisition_id, confirmed_at DESC)
  `.execute(db);

  await sql`
    CREATE FUNCTION acquisition_purchase_part_confirmation_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      current_allocation uuid;
      parts integer;
    BEGIN
      -- The Acquisition row first: the lock order of every writer of the Acquisition and its allocation (§27.2, §27.3).
      UPDATE acquisition SET version = version WHERE id = NEW.acquisition_id;
      SELECT id INTO current_allocation FROM land_building_allocation WHERE acquisition_id = NEW.acquisition_id AND superseded_at IS NULL;
      SELECT count(*) INTO parts FROM land_building_allocation_movable_part WHERE allocation_id = NEW.allocation_id;
      IF current_allocation IS DISTINCT FROM NEW.allocation_id OR parts = 0 THEN
        RAISE EXCEPTION 'AcquisitionPurchasePartConfirmation: only the current allocation with a movable part is confirmed (api-design §59J)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW.status <> 'ACTIVE' OR NEW.version <> 1 OR NEW.withdrawn_at IS NOT NULL OR NEW.withdrawn_by IS NOT NULL OR NEW.withdraw_reason IS NOT NULL THEN
        RAISE EXCEPTION 'AcquisitionPurchasePartConfirmation: only inserted ACTIVE with version 1, not withdrawn (api-design §59J)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER acquisition_purchase_part_confirmation_insert BEFORE INSERT ON acquisition_purchase_part_confirmation
      FOR EACH ROW EXECUTE FUNCTION acquisition_purchase_part_confirmation_insert()
  `.execute(db);
  // 0060's function: the only change is ACTIVE → WITHDRAWN with its three fields and version + 1; never deleted.
  await sql`
    CREATE TRIGGER acquisition_purchase_part_confirmation_frozen BEFORE UPDATE OR DELETE ON acquisition_purchase_part_confirmation
      FOR EACH ROW EXECUTE FUNCTION tax_statement_frozen()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: neither value has a place in the schema before (api-design §59J).
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM acquisition_purchase_part_confirmation)
         OR EXISTS (SELECT 1 FROM acquisition_cost_classification WHERE movable_part_share <> 'SHARED') THEN
        RAISE EXCEPTION 'acquisition_purchase_part_confirmation / movable_part_share: a confirmation or a PROPERTY_ONLY classification exists; it is never dropped silently (api-design §59J)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`DROP TABLE acquisition_purchase_part_confirmation`.execute(db);
  await sql`DROP FUNCTION acquisition_purchase_part_confirmation_insert()`.execute(db);
  await sql`ALTER TABLE acquisition_cost_classification DROP COLUMN movable_part_share`.execute(db);
}
