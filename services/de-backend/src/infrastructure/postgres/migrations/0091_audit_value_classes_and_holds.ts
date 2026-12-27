import { sql, type Kysely } from 'kysely';

/**
 * VC-X-24 Part 2 (api/audit.md §58U Amendment of 2026-12-27, G7; Entscheidung des Projektinhabers, 2026-12-27, Abend:
 * „1 bis 6 wie vorgeschlagen: ab dem Zeitpunkt der Änderung; zwei Spalten; Sperre nur für Namen und Registernummer;
 * AUDIT_VALUES_ERASED neu, alte Einträge bleiben; Satz in betrieb.md §12 mit Verweis aus §4; Sperre nach
 * Entstehungsjahr.“): the values of an `AMENDED` Party record fall into two classes, each replaced once and at its own
 * time, and holds per Party and creation year delay the second.
 *
 * - `audit_record.contact_erased_at` and `audit_record.identity_erased_at` (`timestamptz NULL`) replace 0076's
 *   `pseudonymised_at`: `NULL` on insert, each set once, by the write of its class (rule 4). Existing values move: every
 *   `pseudonymised_at` into `identity_erased_at`, and into `contact_erased_at` where the record holds a contact marker
 *   (0076 replaced all seven fields at once). Before the go-live none exist productively.
 * - `audit_metadata_erased(entity_type, class, old, new)`: 0076's check for the fields of one class
 *   (`domains/audit/personal-fields.ts` `AUDIT_FIELD_CLASSES`, written out again): `CONTACT` = email, phone; `IDENTITY` =
 *   displayName, firstName, lastName, legalName, registrationNumber.
 * - `audit_record_guard()` is replaced: `DELETE` and `TRUNCATE` refused; an `INSERT` with either column set refused; an
 *   `UPDATE` only of an `AMENDED` record that sets exactly one of the two columns from `NULL`, keeps the other and every
 *   other column, and changes only that class's paths, each from a non-null value to the marker. A second write of a
 *   class, a write that mixes the classes, a non-listed path, a plain value and a marker for `null` are refused.
 * - `audit_retention_hold` (rule 5): one row per hold on (Party, creation year), set and released only by the project
 *   owner's operations script; its Realm is the Party's (composite foreign key). At most one unreleased hold per (Party,
 *   year). Append and release only: an `INSERT` already released, any change but `released_at` from `NULL` to a value,
 *   `DELETE` and `TRUNCATE` are refused. Holds are never deleted.
 * - Indexes: `audit_record_contact_due_idx` and `audit_record_identity_due_idx` (the job's records per class) replace
 *   0076's `audit_record_retention_idx`.
 *
 * `down` is refused while a record has `contact_erased_at` without `identity_erased_at` (0076 knows no partial write) or a
 * hold exists (the old schema has no place for it); otherwise it moves `identity_erased_at` back into `pseudonymised_at`
 * and restores 0076's function, guard and index verbatim.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE audit_record ADD COLUMN contact_erased_at timestamptz NULL`.execute(db);
  await sql`ALTER TABLE audit_record ADD COLUMN identity_erased_at timestamptz NULL`.execute(db);
  await sql`ALTER TABLE audit_record DISABLE TRIGGER audit_record_update_guard`.execute(db);
  await sql`
    UPDATE audit_record SET identity_erased_at = pseudonymised_at,
      contact_erased_at = CASE WHEN EXISTS (
        SELECT 1 FROM unnest(ARRAY['email', 'phone']) AS f(field), unnest(ARRAY['from', 'to']) AS s(side)
        WHERE jsonb_typeof(metadata #> ARRAY['changes', f.field, s.side]) = 'string'
          AND (metadata #>> ARRAY['changes', f.field, s.side]) ~ '^[[]entfernt:v[1-9][0-9]*[]]$'
      ) THEN pseudonymised_at END
    WHERE pseudonymised_at IS NOT NULL
  `.execute(db);
  await sql`ALTER TABLE audit_record ENABLE TRIGGER audit_record_update_guard`.execute(db);
  await sql`DROP INDEX audit_record_retention_idx`.execute(db);
  await sql`
    CREATE FUNCTION audit_metadata_erased(entity_type text, value_class text, old_metadata jsonb, new_metadata jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE AS $$
    DECLARE
      fields text[] := CASE
        WHEN entity_type = 'Party' AND value_class = 'CONTACT' THEN ARRAY['email', 'phone']
        WHEN entity_type = 'Party' AND value_class = 'IDENTITY' THEN ARRAY['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber']
        ELSE ARRAY[]::text[] END;
      field text;
      side text;
      old_value jsonb;
      new_value jsonb;
      restored jsonb := new_metadata;
      changed integer := 0;
    BEGIN
      IF old_metadata IS NULL OR new_metadata IS NULL THEN
        RETURN false;
      END IF;
      FOREACH field IN ARRAY fields LOOP
        FOREACH side IN ARRAY ARRAY['from', 'to'] LOOP
          old_value := old_metadata #> ARRAY['changes', field, side];
          CONTINUE WHEN old_value IS NULL;
          new_value := new_metadata #> ARRAY['changes', field, side];
          IF new_value IS NULL THEN
            RETURN false;
          END IF;
          IF new_value IS DISTINCT FROM old_value THEN
            IF jsonb_typeof(old_value) = 'null' OR jsonb_typeof(new_value) <> 'string' OR (new_value #>> '{}') !~ '^[[]entfernt:v[1-9][0-9]*[]]$' THEN
              RETURN false;
            END IF;
            changed := changed + 1;
            restored := jsonb_set(restored, ARRAY['changes', field, side], old_value);
          END IF;
        END LOOP;
      END LOOP;
      RETURN changed > 0 AND restored = old_metadata;
    END
    $$
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION audit_record_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'AuditRecords cannot be truncated (VC-X-24)' USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'AuditRecord % cannot be deleted (VC-X-24)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.contact_erased_at IS NOT NULL OR NEW.identity_erased_at IS NOT NULL THEN
          RAISE EXCEPTION 'AuditRecord % cannot be written erased (VC-X-24)', NEW.id USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      IF OLD.action = 'AMENDED'
        AND (NEW.id, NEW.entity_type, NEW.entity_id, NEW.action, NEW.occurred_at, NEW.actor_type, NEW.actor_id, NEW.previous_version, NEW.new_version)
          IS NOT DISTINCT FROM (OLD.id, OLD.entity_type, OLD.entity_id, OLD.action, OLD.occurred_at, OLD.actor_type, OLD.actor_id, OLD.previous_version, OLD.new_version)
        AND (
          (OLD.contact_erased_at IS NULL AND NEW.contact_erased_at IS NOT NULL
            AND NEW.identity_erased_at IS NOT DISTINCT FROM OLD.identity_erased_at
            AND audit_metadata_erased(OLD.entity_type, 'CONTACT', OLD.metadata, NEW.metadata))
          OR
          (OLD.identity_erased_at IS NULL AND NEW.identity_erased_at IS NOT NULL
            AND NEW.contact_erased_at IS NOT DISTINCT FROM OLD.contact_erased_at
            AND audit_metadata_erased(OLD.entity_type, 'IDENTITY', OLD.metadata, NEW.metadata))
        )
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'AuditRecord % is immutable but for the erasure of one class of its personal values, once each (VC-X-24)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
    END
    $$
  `.execute(db);
  await sql`ALTER TABLE audit_record DROP COLUMN pseudonymised_at`.execute(db);
  await sql`DROP FUNCTION audit_metadata_pseudonymised(text, jsonb, jsonb)`.execute(db);
  await sql`CREATE INDEX audit_record_contact_due_idx ON audit_record (occurred_at) WHERE action = 'AMENDED' AND contact_erased_at IS NULL`.execute(db);
  await sql`CREATE INDEX audit_record_identity_due_idx ON audit_record (occurred_at) WHERE action = 'AMENDED' AND identity_erased_at IS NULL`.execute(db);
  await sql`
    CREATE TABLE audit_retention_hold (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      party_id uuid NOT NULL,
      year integer NOT NULL CONSTRAINT audit_retention_hold_year CHECK (year BETWEEN 2000 AND 2100),
      reason text NOT NULL CONSTRAINT audit_retention_hold_reason CHECK (char_length(reason) BETWEEN 1 AND 500 AND btrim(reason) <> ''),
      created_at timestamptz NOT NULL DEFAULT now(),
      released_at timestamptz NULL,
      CONSTRAINT audit_retention_hold_party_fk FOREIGN KEY (party_id, mre_realm_id) REFERENCES party (id, mre_realm_id),
      CONSTRAINT audit_retention_hold_release_after_set CHECK (released_at IS NULL OR released_at >= created_at)
    )
  `.execute(db);
  await sql`CREATE UNIQUE INDEX audit_retention_hold_open_key ON audit_retention_hold (party_id, year) WHERE released_at IS NULL`.execute(db);
  await sql`
    CREATE FUNCTION audit_retention_hold_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'AuditRetentionHolds cannot be truncated (VC-X-24)' USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'AuditRetentionHold % cannot be deleted (VC-X-24)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.released_at IS NOT NULL THEN
          RAISE EXCEPTION 'AuditRetentionHold % cannot be written released (VC-X-24)', NEW.id USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      IF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL
        AND (NEW.id, NEW.mre_realm_id, NEW.party_id, NEW.year, NEW.reason, NEW.created_at)
          IS NOT DISTINCT FROM (OLD.id, OLD.mre_realm_id, OLD.party_id, OLD.year, OLD.reason, OLD.created_at)
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'AuditRetentionHold % can only be released, once (VC-X-24)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
    END
    $$
  `.execute(db);
  await sql`CREATE TRIGGER audit_retention_hold_insert_guard BEFORE INSERT ON audit_retention_hold FOR EACH ROW EXECUTE FUNCTION audit_retention_hold_guard()`.execute(
    db,
  );
  await sql`CREATE TRIGGER audit_retention_hold_update_guard BEFORE UPDATE ON audit_retention_hold FOR EACH ROW EXECUTE FUNCTION audit_retention_hold_guard()`.execute(
    db,
  );
  await sql`CREATE TRIGGER audit_retention_hold_delete_guard BEFORE DELETE ON audit_retention_hold FOR EACH ROW EXECUTE FUNCTION audit_retention_hold_guard()`.execute(
    db,
  );
  await sql`CREATE TRIGGER audit_retention_hold_truncate_guard BEFORE TRUNCATE ON audit_retention_hold FOR EACH STATEMENT EXECUTE FUNCTION audit_retention_hold_guard()`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM audit_record WHERE contact_erased_at IS NOT NULL AND identity_erased_at IS NULL) THEN
        RAISE EXCEPTION 'down of 0091 refused: an AuditRecord has its contact values erased and its identity values not, 0076 knows no partial write (VC-X-24)'
          USING ERRCODE = 'check_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM audit_retention_hold) THEN
        RAISE EXCEPTION 'down of 0091 refused: an audit retention hold exists, the old schema has no place for it (VC-X-24)' USING ERRCODE = 'check_violation';
      END IF;
    END
    $$
  `.execute(db);
  await sql`DROP TABLE audit_retention_hold`.execute(db);
  await sql`DROP FUNCTION audit_retention_hold_guard()`.execute(db);
  await sql`DROP INDEX audit_record_identity_due_idx`.execute(db);
  await sql`DROP INDEX audit_record_contact_due_idx`.execute(db);
  await sql`ALTER TABLE audit_record ADD COLUMN pseudonymised_at timestamptz NULL`.execute(db);
  await sql`ALTER TABLE audit_record DISABLE TRIGGER audit_record_update_guard`.execute(db);
  await sql`UPDATE audit_record SET pseudonymised_at = identity_erased_at WHERE identity_erased_at IS NOT NULL`.execute(db);
  await sql`ALTER TABLE audit_record ENABLE TRIGGER audit_record_update_guard`.execute(db);
  // 0076's function and guard, verbatim.
  await sql`
    CREATE FUNCTION audit_metadata_pseudonymised(entity_type text, old_metadata jsonb, new_metadata jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE AS $$
    DECLARE
      fields text[] := CASE entity_type
        WHEN 'Party' THEN ARRAY['displayName', 'firstName', 'lastName', 'legalName', 'registrationNumber', 'email', 'phone']
        ELSE ARRAY[]::text[] END;
      field text;
      side text;
      old_value jsonb;
      new_value jsonb;
      restored jsonb := new_metadata;
      changed integer := 0;
    BEGIN
      IF old_metadata IS NULL OR new_metadata IS NULL THEN
        RETURN false;
      END IF;
      FOREACH field IN ARRAY fields LOOP
        FOREACH side IN ARRAY ARRAY['from', 'to'] LOOP
          old_value := old_metadata #> ARRAY['changes', field, side];
          CONTINUE WHEN old_value IS NULL;
          new_value := new_metadata #> ARRAY['changes', field, side];
          IF new_value IS NULL THEN
            RETURN false;
          END IF;
          IF new_value IS DISTINCT FROM old_value THEN
            IF jsonb_typeof(old_value) = 'null' OR jsonb_typeof(new_value) <> 'string' OR (new_value #>> '{}') !~ '^[[]entfernt:v[1-9][0-9]*[]]$' THEN
              RETURN false;
            END IF;
            changed := changed + 1;
            restored := jsonb_set(restored, ARRAY['changes', field, side], old_value);
          END IF;
        END LOOP;
      END LOOP;
      RETURN changed > 0 AND restored = old_metadata;
    END
    $$
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION audit_record_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'AuditRecords cannot be truncated (VC-X-24)' USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'AuditRecord % cannot be deleted (VC-X-24)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.pseudonymised_at IS NOT NULL THEN
          RAISE EXCEPTION 'AuditRecord % cannot be written pseudonymised (VC-X-24)', NEW.id USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      IF OLD.action = 'AMENDED'
        AND OLD.pseudonymised_at IS NULL
        AND NEW.pseudonymised_at IS NOT NULL
        AND (NEW.id, NEW.entity_type, NEW.entity_id, NEW.action, NEW.occurred_at, NEW.actor_type, NEW.actor_id, NEW.previous_version, NEW.new_version)
          IS NOT DISTINCT FROM (OLD.id, OLD.entity_type, OLD.entity_id, OLD.action, OLD.occurred_at, OLD.actor_type, OLD.actor_id, OLD.previous_version, OLD.new_version)
        AND audit_metadata_pseudonymised(OLD.entity_type, OLD.metadata, NEW.metadata)
      THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'AuditRecord % is immutable but for the pseudonymisation of its personal values after retention (VC-X-24)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
    END
    $$
  `.execute(db);
  await sql`DROP FUNCTION audit_metadata_erased(text, text, jsonb, jsonb)`.execute(db);
  await sql`ALTER TABLE audit_record DROP COLUMN identity_erased_at`.execute(db);
  await sql`ALTER TABLE audit_record DROP COLUMN contact_erased_at`.execute(db);
  await sql`CREATE INDEX audit_record_retention_idx ON audit_record (occurred_at) WHERE action = 'AMENDED' AND pseudonymised_at IS NULL`.execute(db);
}
