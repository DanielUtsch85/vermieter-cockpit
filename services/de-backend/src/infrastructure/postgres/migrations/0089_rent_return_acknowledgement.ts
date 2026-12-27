import { sql, type Kysely } from 'kysely';

/**
 * VC-X-137 (api/rent-reconciliation.md §37.15, Fragen 1 und 3; Entscheidung des Projektinhabers, 2026-12-27: „Hinweis
 * endet mit Freigabe der Zuordnung oder Kenntnisnahme („Zur Kenntnis genommen, Zuordnung bleibt“, auditiert), was
 * zuerst kommt; Migration für die Kenntnisnahme.“ and „Hinweis beim Lesen berechnet, nur die Kenntnisnahme
 * gespeichert.“): the user's acknowledgement that a returned rent leaves a reconciliation as it is.
 * - `rent_return_acknowledgement`: one row per (reconciliation, return), with the time and the acting user; its Realm
 *   is the reconciliation's and the return's (composite foreign keys, so a row never points into another Realm).
 * - The hint itself is not stored: it is computed on read (§37.15 rule 2). An acknowledgement ends the hint of that
 *   reconciliation for that return only; another return later gives a new hint.
 * - Append-only: a trigger refuses UPDATE and DELETE (the AuditRecord `RETURN_ACKNOWLEDGED` is written with it).
 * - `rent_payment_reconciliation_realm_key UNIQUE (id, mre_realm_id)` is added for the composite key; it changes no
 *   existing row (`id` is the primary key already).
 * Existing rows: none touched; a return confirmed before this migration gets its hint on read (Frage 4). `down`
 * refuses while an acknowledgement exists, since the old schema has no place for it.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE rent_payment_reconciliation ADD CONSTRAINT rent_payment_reconciliation_realm_key UNIQUE (id, mre_realm_id)`.execute(db);
  await sql`
    CREATE TABLE rent_return_acknowledgement (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      reconciliation_id uuid NOT NULL,
      return_transaction_id uuid NOT NULL,
      acknowledged_at timestamptz NOT NULL DEFAULT now(),
      acknowledged_by text NOT NULL CHECK (acknowledged_by <> ''),
      CONSTRAINT rent_return_acknowledgement_reconciliation_fk FOREIGN KEY (reconciliation_id, mre_realm_id)
        REFERENCES rent_payment_reconciliation (id, mre_realm_id),
      CONSTRAINT rent_return_acknowledgement_return_fk FOREIGN KEY (return_transaction_id, mre_realm_id)
        REFERENCES ledger_transaction (id, mre_realm_id),
      CONSTRAINT rent_return_acknowledgement_key UNIQUE (reconciliation_id, return_transaction_id)
    )
  `.execute(db);
  await sql`
    CREATE FUNCTION rent_return_acknowledgement_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'RentReturnAcknowledgement %: an acknowledgement is never changed or removed (api-design §37.15)', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER rent_return_acknowledgement_append_only BEFORE UPDATE OR DELETE ON rent_return_acknowledgement
      FOR EACH ROW EXECUTE FUNCTION rent_return_acknowledgement_append_only()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM rent_return_acknowledgement) THEN
        RAISE EXCEPTION 'down of 0089 refused: an acknowledged return has no place in the old schema (api-design §37.15)';
      END IF;
    END $$
  `.execute(db);
  await sql`DROP TABLE rent_return_acknowledgement`.execute(db);
  await sql`DROP FUNCTION rent_return_acknowledgement_append_only()`.execute(db);
  await sql`ALTER TABLE rent_payment_reconciliation DROP CONSTRAINT rent_payment_reconciliation_realm_key`.execute(db);
}
