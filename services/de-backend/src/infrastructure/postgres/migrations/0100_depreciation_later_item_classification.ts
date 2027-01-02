import { sql, type Kysely } from 'kysely';

/**
 * VC-X-158 (api-design.md §59H "Amendment of 2027-01-01", rule 2 and "Migration"; Entscheidung des Projektinhabers,
 * 2026-12-28, point 7; decided 2027-01-02, both open questions as proposed): the user's documented classification of a
 * later item of a separate asset.
 *
 * - `depreciation_later_item_classification`: one record per asset and linked item, Realm-bound by the composite foreign
 *   key to the asset `(id, mre_realm_id, property_reference_id)` (0049's key), with the link's source columns (as 0051's
 *   CHECKs), `classification` (`ACQUISITION_COST` only), `reason` (1–500, trimmed), `source_references` (as the asset's),
 *   `fingerprint` (SHA-256, the command's) and `ACTIVE` → `WITHDRAWN` with the three withdrawal fields set together, as
 *   §58E's statements; one `ACTIVE` per asset, source and fingerprint (unique, partial).
 * - Guards: `…_insert` writes the PropertyReference row first (the lock order of every writer of the asset and its links,
 *   §59, 0051's `depreciation_asset_item_guard`) and admits only a record of an `ACTIVE` link of an `ACTIVE` separate
 *   asset in the same Realm, `ACTIVE`, version 1, no withdrawal. `…_frozen` is 0060's `tax_statement_frozen()`: the only
 *   change is `ACTIVE` → `WITHDRAWN` with its reason and version + 1; never deleted.
 * - Not here: whether the item is a later item or the link an `ADDITION` (the command's `409`s), and whether the flag is
 *   informative (a derivation of the schedule, which compares the fingerprints). No existing row changes.
 * - `down` refuses while a record exists (it has no place in the schema before), else drops the table and its function.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  const text = (column: string) => sql.raw(`${column} = btrim(${column}) AND length(${column}) BETWEEN 1 AND 500`);
  await sql`
    CREATE TABLE depreciation_later_item_classification (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      asset_id uuid NOT NULL,
      property_reference_id uuid NOT NULL,
      source_type text NOT NULL CHECK (source_type IN ('TRANSACTION_SPLIT', 'WEG_RESERVE_WITHDRAWAL', 'WEG_ASSESSMENT_USE')),
      source_id uuid NOT NULL,
      source_position integer,
      classification text NOT NULL CHECK (classification IN ('ACQUISITION_COST')),
      reason text NOT NULL CHECK (${text('reason')}),
      source_references text[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(source_references) <= 20 AND array_position(source_references, NULL) IS NULL AND depreciation_asset_texts_valid(source_references)),
      fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
      classified_at timestamptz NOT NULL DEFAULT now(),
      classified_by text NOT NULL CHECK (length(classified_by) BETWEEN 1 AND 500),
      status text NOT NULL CHECK (status IN ('ACTIVE', 'WITHDRAWN')),
      withdrawn_at timestamptz,
      withdrawn_by text,
      withdraw_reason text CHECK (${text('withdraw_reason')}),
      version integer NOT NULL DEFAULT 1,
      CONSTRAINT depreciation_later_item_classification_position CHECK (
        CASE WHEN source_type = 'TRANSACTION_SPLIT' THEN source_position IS NULL ELSE source_position BETWEEN 1 AND 1000 END
      ),
      CONSTRAINT depreciation_later_item_classification_withdrawal CHECK (
        (status = 'WITHDRAWN') = (withdrawn_at IS NOT NULL) AND (status = 'WITHDRAWN') = (withdrawn_by IS NOT NULL)
        AND (status = 'WITHDRAWN') = (withdraw_reason IS NOT NULL)
      ),
      CONSTRAINT depreciation_later_item_classification_asset_fk FOREIGN KEY (asset_id, mre_realm_id, property_reference_id)
        REFERENCES depreciation_asset (id, mre_realm_id, property_reference_id),
      CONSTRAINT depreciation_later_item_classification_realm_key UNIQUE (id, mre_realm_id)
    )
  `.execute(db);
  await sql`
    CREATE UNIQUE INDEX depreciation_later_item_classification_active
      ON depreciation_later_item_classification (asset_id, source_type, source_id, coalesce(source_position, 0), fingerprint) WHERE status = 'ACTIVE'
  `.execute(db);
  await sql`
    CREATE INDEX depreciation_later_item_classification_asset_idx ON depreciation_later_item_classification (asset_id, classified_at DESC)
  `.execute(db);

  await sql`
    CREATE FUNCTION depreciation_later_item_classification_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      -- The PropertyReference first: the lock order of every writer of the asset and its links (§59, 0051).
      UPDATE property_reference SET version = version WHERE id = NEW.property_reference_id;
      IF NOT EXISTS (
        SELECT 1 FROM depreciation_asset_item i JOIN depreciation_asset a ON a.id = i.asset_id
         WHERE i.asset_id = NEW.asset_id AND i.mre_realm_id = NEW.mre_realm_id AND i.asset_status = 'ACTIVE'
           AND a.status = 'ACTIVE' AND a.asset_type = 'SEPARATE_ASSET'
           AND i.source_type = NEW.source_type AND i.source_id = NEW.source_id AND i.source_position IS NOT DISTINCT FROM NEW.source_position
      ) THEN
        RAISE EXCEPTION 'DepreciationLaterItemClassification: only an ACTIVE link of an ACTIVE separate asset of the Realm is classified (api-design §59H)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW.status <> 'ACTIVE' OR NEW.version <> 1 OR NEW.withdrawn_at IS NOT NULL OR NEW.withdrawn_by IS NOT NULL OR NEW.withdraw_reason IS NOT NULL THEN
        RAISE EXCEPTION 'DepreciationLaterItemClassification: only inserted ACTIVE with version 1, not withdrawn (api-design §59H)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER depreciation_later_item_classification_insert BEFORE INSERT ON depreciation_later_item_classification
      FOR EACH ROW EXECUTE FUNCTION depreciation_later_item_classification_insert()
  `.execute(db);
  // 0060's function: the only change is ACTIVE → WITHDRAWN with its three fields and version + 1; never deleted.
  await sql`
    CREATE TRIGGER depreciation_later_item_classification_frozen BEFORE UPDATE OR DELETE ON depreciation_later_item_classification
      FOR EACH ROW EXECUTE FUNCTION tax_statement_frozen()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: a documented classification has no place in the schema before (api-design §59H).
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_later_item_classification) THEN
        RAISE EXCEPTION 'depreciation_later_item_classification: a documented classification exists; it is never dropped silently (api-design §59H)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`DROP TABLE depreciation_later_item_classification`.execute(db);
  await sql`DROP FUNCTION depreciation_later_item_classification_insert()`.execute(db);
}
