import { sql, type Kysely } from 'kysely';

/**
 * VC-X-136 (api/rent-reconciliation.md §37.14 rule 3, Frage 4; Entscheidung des Projektinhabers, 2026-12-27: „Spalte
 * suggestion_hint mit Migration, olderOpenTerm im DTO.“): why a suggestion is capped at `MEDIUM`.
 * - `suggestion_hint`: `OLDER_TERM_OPEN` or `NULL`; set only on a row created as a suggestion (`suggestion_reason`).
 * - `older_open_term`: the key of the older open term the hint names (`YYYYMMDDHH`, earlier than `mre_rent_term`);
 *   set exactly when `suggestion_hint` is.
 * Both are fixed after creation, like `confidence` and `suggestion_reason`: their own trigger refuses a change, so the
 * frozen-fields function of 0033 stays as it is. Existing rows keep `NULL` (no backfill: a stored suggestion is not
 * rewritten, §37.14). `down` refuses while a row carries a hint, since the old schema has no place for it.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE rent_payment_reconciliation
      ADD COLUMN suggestion_hint text,
      ADD COLUMN older_open_term text,
      ADD CONSTRAINT rent_payment_reconciliation_suggestion_hint CHECK (
        (suggestion_hint IS NULL) = (older_open_term IS NULL)
        AND (suggestion_hint IS NULL OR (suggestion_hint = 'OLDER_TERM_OPEN' AND suggestion_reason IS NOT NULL))
        AND (older_open_term IS NULL OR (older_open_term ~ '^[0-9]{10}$' AND older_open_term < mre_rent_term))
      )
  `.execute(db);
  await sql`
    CREATE FUNCTION rent_payment_reconciliation_hint_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NEW.suggestion_hint, NEW.older_open_term) IS DISTINCT FROM (OLD.suggestion_hint, OLD.older_open_term) THEN
        RAISE EXCEPTION 'RentPaymentReconciliation %: the suggestion hint is fixed after creation (api-design §37.14)', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER rent_payment_reconciliation_hint_frozen BEFORE UPDATE ON rent_payment_reconciliation
      FOR EACH ROW EXECUTE FUNCTION rent_payment_reconciliation_hint_frozen()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM rent_payment_reconciliation WHERE suggestion_hint IS NOT NULL) THEN
        RAISE EXCEPTION 'down of 0088 refused: rent_payment_reconciliation rows carry a suggestion hint (api-design §37.14)';
      END IF;
    END $$
  `.execute(db);
  await sql`DROP TRIGGER rent_payment_reconciliation_hint_frozen ON rent_payment_reconciliation`.execute(db);
  await sql`DROP FUNCTION rent_payment_reconciliation_hint_frozen()`.execute(db);
  await sql`
    ALTER TABLE rent_payment_reconciliation
      DROP CONSTRAINT rent_payment_reconciliation_suggestion_hint,
      DROP COLUMN older_open_term,
      DROP COLUMN suggestion_hint
  `.execute(db);
}
