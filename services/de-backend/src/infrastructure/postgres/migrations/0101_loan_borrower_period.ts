import { sql, type Kysely } from 'kysely';

/**
 * VC-X-149: a dated history of a Loan's borrowers (api-design.md §41, `financing.md` "Amendment of 2027-01-01: a dated
 * history of a Loan's borrowers", rules 1–5 and "Migration"; Entscheidung des Projektinhabers, 2027-01-02, questions
 * 1–4 as proposed: „Migration legt nur an“). It only adds: a table, its backfill, triggers and one widened function. No
 * existing row is changed or deleted.
 *
 * - `loan_borrower_period`: the borrower periods of a Loan of the same Realm (composite foreign key to `loan`);
 *   `borrower_party_ids uuid[]` with 0024's rules (one-dimensional, 1–20, no `NULL`, no duplicate, the lender never one);
 *   status `VALID` → `VOID`, `VOID` exactly with its time and reason; `reason` 1–500 (`NULL` only on the first period,
 *   which is the Loan's own list from `start_date`); one `VALID` period per start day.
 * - `loan_borrower_period_append`: locks the Loan row `FOR UPDATE` first (as §41.3's sets, so appends to one Loan
 *   serialise and a stale one fails under REPEATABLE READ); only inserted `VALID`, v1; the first period from the Loan's
 *   `start_date` exactly, every later one with a reason, after the latest `VALID` period's start, only on an `ACTIVE`
 *   Loan; every newly named Party (not in the latest `VALID` period) of the Realm and `ACTIVE`, read `FOR SHARE`.
 * - `loan_borrower_period_frozen`: never deleted; id, Realm, Loan, `valid_from`, reason and creation never change; the
 *   only steps, each with `version` + 1 on an `ACTIVE` Loan and only on the latest `VALID` period, are `VALID` → `VOID`
 *   (never of the first period) and the correction of rule 5 (`borrower_party_ids` of the latest `VALID` period, the
 *   amend's correction; newly named Parties checked as above).
 * - `loan_borrower_period_first` (AFTER INSERT on `loan`): writes the first period of a new Loan in its transaction
 *   (rule 2: `POST /loans` writes its first period).
 * - `loan_borrower_period_correct` (AFTER UPDATE OF `borrower_party_ids` on `loan`): the amend of the list corrects the
 *   latest `VALID` period (rule 5, decided question 1); a write that already made the period equal (a change, a void)
 *   changes nothing here.
 * - `loan_borrower_period_mirror` (deferred, at commit; on both tables): `loan.borrower_party_ids` is exactly the list of
 *   the latest `VALID` period, and the lender is a borrower of no `VALID` period (rule 2, edge case 6).
 * - `party_named_by_loan` widened: a Party of any period (`VALID` or `VOID`) is never deleted (rule 9).
 * - **Backfill** (deterministic): one `VALID` period per Loan, `VOID` and `CLOSED` ones included, from its `start_date`
 *   (never `debtFrom`: no gap before a disbursement) with its current `borrower_party_ids`, its `created_at` and
 *   `created_by`, reason `NULL`; written before the triggers, so nothing is checked or moved.
 * - `down`: refused while any Loan has more than one period (whatever their status); else the triggers and the table
 *   dropped and 0024's `party_named_by_loan` restored verbatim.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE loan_borrower_period (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL,
      loan_id uuid NOT NULL,
      status text NOT NULL CHECK (status IN ('VALID', 'VOID')),
      valid_from date NOT NULL,
      borrower_party_ids uuid[] NOT NULL,
      reason text CHECK (length(reason) BETWEEN 1 AND 500),
      voided_at timestamptz,
      void_reason text CHECK (length(void_reason) BETWEEN 1 AND 500),
      created_at timestamptz NOT NULL DEFAULT now(),
      created_by text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      version integer NOT NULL DEFAULT 1,
      CONSTRAINT loan_borrower_period_loan_fk FOREIGN KEY (loan_id, mre_realm_id) REFERENCES loan (id, mre_realm_id),
      CONSTRAINT loan_borrower_period_borrowers CHECK (
        array_ndims(borrower_party_ids) = 1 AND cardinality(borrower_party_ids) BETWEEN 1 AND 20
        AND array_position(borrower_party_ids, NULL) IS NULL
      ),
      CONSTRAINT loan_borrower_period_status_fields CHECK ((status = 'VOID') = (voided_at IS NOT NULL) AND (voided_at IS NULL) = (void_reason IS NULL))
    )
  `.execute(db);
  await sql`CREATE UNIQUE INDEX loan_borrower_period_valid_from ON loan_borrower_period (loan_id, valid_from) WHERE status = 'VALID'`.execute(db);
  await sql`CREATE INDEX loan_borrower_period_loan_idx ON loan_borrower_period (loan_id, valid_from, created_at)`.execute(db);
  await sql`CREATE INDEX loan_borrower_period_borrowers_idx ON loan_borrower_period USING gin (borrower_party_ids)`.execute(db);

  // The backfill, before any trigger: one VALID period per Loan from its start_date with today's list.
  await sql`
    INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_at, created_by, updated_at)
    SELECT mre_realm_id, id, 'VALID', start_date, borrower_party_ids, NULL, created_at, created_by, created_at FROM loan ORDER BY id
  `.execute(db);

  await sql`
    CREATE FUNCTION loan_borrower_period_parties(period_id uuid, realm text, lender uuid, named uuid[], before uuid[]) RETURNS void LANGUAGE plpgsql AS $$
    DECLARE
      p uuid;
      party_status text;
    BEGIN
      -- A NULL element is left to the CHECK loan_borrower_period_borrowers (as 0024's loan_parties).
      IF (SELECT count(DISTINCT b) <> count(b) FROM unnest(named) AS b) THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: a borrower is named twice', period_id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF lender = ANY (named) THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: the lender % is never a borrower (LENDER_IS_BORROWER)', period_id, lender
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      -- In id order; only the Parties this write names anew.
      FOR p IN SELECT b FROM unnest(named) AS b WHERE b IS NOT NULL AND (before IS NULL OR NOT (b = ANY (before))) ORDER BY b LOOP
        SELECT status INTO party_status FROM party WHERE id = p AND mre_realm_id = realm FOR SHARE;
        IF party_status IS NULL THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod %: Party % is not a Party of the Realm', period_id, p USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF party_status <> 'ACTIVE' THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod %: Party % is %; a new borrower must be ACTIVE (PARTY_INACTIVE)', period_id, p, party_status
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
      END LOOP;
    END $$
  `.execute(db);

  await sql`
    CREATE FUNCTION loan_borrower_period_append() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      l record;
      last record;
    BEGIN
      IF NEW.status <> 'VALID' OR NEW.version <> 1 THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod: only inserted VALID with version 1 (VC-X-149)' USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      -- The Loan row first, so appends, voids and corrections of one Loan serialise.
      SELECT status, start_date, lender_party_id INTO l FROM loan WHERE id = NEW.loan_id FOR UPDATE;
      IF l.status IS NULL THEN
        RETURN NEW; -- an unknown Loan is left to the foreign key
      END IF;
      IF l.status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod: Loan % is %; borrowers change only on an ACTIVE Loan (LOAN_NOT_ACTIVE)', NEW.loan_id, l.status
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      SELECT id, valid_from, borrower_party_ids INTO last FROM loan_borrower_period
       WHERE loan_id = NEW.loan_id AND status = 'VALID' ORDER BY valid_from DESC LIMIT 1;
      IF last.id IS NULL THEN
        IF NEW.valid_from <> l.start_date THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod: the first period starts on the Loan''s start date %, not % (BORROWER_CHANGE_NOT_APPENDED)', l.start_date, NEW.valid_from
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
      ELSE
        IF NEW.valid_from <= last.valid_from THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod: % is not after the latest period from % (BORROWER_CHANGE_NOT_APPENDED)', NEW.valid_from, last.valid_from
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.reason IS NULL THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod: a change of borrowers needs its reason (VC-X-149 rule 3)' USING ERRCODE = 'integrity_constraint_violation';
        END IF;
      END IF;
      PERFORM loan_borrower_period_parties(NEW.id, NEW.mre_realm_id, l.lender_party_id, NEW.borrower_party_ids, last.borrower_party_ids);
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`CREATE TRIGGER loan_borrower_period_append BEFORE INSERT ON loan_borrower_period FOR EACH ROW EXECUTE FUNCTION loan_borrower_period_append()`.execute(
    db,
  );

  await sql`
    CREATE FUNCTION loan_borrower_period_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      l record;
      later uuid;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: never deleted; void it instead (VC-X-149)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF (NEW.id, NEW.mre_realm_id, NEW.loan_id, NEW.valid_from, NEW.reason, NEW.created_at, NEW.created_by)
         IS DISTINCT FROM
         (OLD.id, OLD.mre_realm_id, OLD.loan_id, OLD.valid_from, OLD.reason, OLD.created_at, OLD.created_by) THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: periods are never edited; void the latest change and add it anew (VC-X-149)', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW IS NOT DISTINCT FROM OLD THEN
        RETURN NEW;
      END IF;
      IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: every step raises version by exactly one', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      SELECT status, start_date, lender_party_id INTO l FROM loan WHERE id = OLD.loan_id FOR UPDATE;
      IF l.status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: Loan % is % (LOAN_NOT_ACTIVE)', OLD.id, OLD.loan_id, l.status USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF OLD.status <> 'VALID' THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: a VOID period is final (VC-X-149)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      SELECT id INTO later FROM loan_borrower_period
       WHERE loan_id = OLD.loan_id AND status = 'VALID' AND valid_from > OLD.valid_from ORDER BY valid_from LIMIT 1;
      IF later IS NOT NULL THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: period % follows it; only the latest period changes (BORROWER_CHANGE_NOT_LAST)', OLD.id, later
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW.status = 'VOID' THEN
        IF NEW.borrower_party_ids IS DISTINCT FROM OLD.borrower_party_ids THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod %: a void changes nothing else', OLD.id USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF OLD.valid_from = l.start_date THEN
          RAISE EXCEPTION 'LoanBorrowerPeriod %: the borrowers from the start of the Loan are never voided (FIRST_BORROWER_PERIOD)', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
      END IF;
      -- Rule 5: the correction of the latest VALID period's list (the amend), nothing else.
      IF (NEW.status, NEW.voided_at, NEW.void_reason) IS DISTINCT FROM (OLD.status, OLD.voided_at, OLD.void_reason) THEN
        RAISE EXCEPTION 'LoanBorrowerPeriod %: the only steps are VALID → VOID and the correction of the latest list', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      PERFORM loan_borrower_period_parties(OLD.id, OLD.mre_realm_id, l.lender_party_id, NEW.borrower_party_ids, OLD.borrower_party_ids);
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER loan_borrower_period_frozen BEFORE UPDATE OR DELETE ON loan_borrower_period FOR EACH ROW EXECUTE FUNCTION loan_borrower_period_frozen()
  `.execute(db);

  await sql`
    CREATE FUNCTION loan_borrower_period_first() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_at, created_by)
      VALUES (NEW.mre_realm_id, NEW.id, 'VALID', NEW.start_date, NEW.borrower_party_ids, NULL, NEW.created_at, NEW.created_by);
      RETURN NULL;
    END $$
  `.execute(db);
  await sql`CREATE TRIGGER loan_borrower_period_first AFTER INSERT ON loan FOR EACH ROW EXECUTE FUNCTION loan_borrower_period_first()`.execute(db);

  await sql`
    CREATE FUNCTION loan_borrower_period_correct() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      last record;
    BEGIN
      SELECT id, borrower_party_ids INTO last FROM loan_borrower_period
       WHERE loan_id = NEW.id AND status = 'VALID' ORDER BY valid_from DESC LIMIT 1;
      IF last.id IS NOT NULL AND last.borrower_party_ids IS DISTINCT FROM NEW.borrower_party_ids THEN
        UPDATE loan_borrower_period SET borrower_party_ids = NEW.borrower_party_ids, version = version + 1, updated_at = now() WHERE id = last.id;
      END IF;
      RETURN NULL;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER loan_borrower_period_correct AFTER UPDATE OF borrower_party_ids ON loan
      FOR EACH ROW WHEN (NEW.borrower_party_ids IS DISTINCT FROM OLD.borrower_party_ids) EXECUTE FUNCTION loan_borrower_period_correct()
  `.execute(db);

  await sql`
    CREATE FUNCTION loan_borrower_period_mirror() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      target uuid;
      l record;
      latest uuid[];
    BEGIN
      -- One function for both tables; each branch is planned only when it runs (NEW is a loan or a period row).
      IF TG_TABLE_NAME = 'loan' THEN
        target := NEW.id;
      ELSE
        target := NEW.loan_id;
      END IF;
      SELECT borrower_party_ids, lender_party_id INTO l FROM loan WHERE id = target;
      SELECT borrower_party_ids INTO latest FROM loan_borrower_period
       WHERE loan_id = target AND status = 'VALID' ORDER BY valid_from DESC LIMIT 1;
      IF latest IS DISTINCT FROM l.borrower_party_ids THEN
        RAISE EXCEPTION 'Loan %: borrower_party_ids % is not the list % of its latest VALID borrower period (VC-X-149 rule 2)', target, l.borrower_party_ids, latest
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM loan_borrower_period WHERE loan_id = target AND status = 'VALID' AND l.lender_party_id = ANY (borrower_party_ids)) THEN
        RAISE EXCEPTION 'Loan %: the lender % is a borrower of a VALID period (LENDER_IS_BORROWER)', target, l.lender_party_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END $$
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER loan_borrower_period_mirror AFTER INSERT OR UPDATE ON loan_borrower_period
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION loan_borrower_period_mirror()
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER loan_borrower_period_mirror AFTER INSERT OR UPDATE OF borrower_party_ids, lender_party_id ON loan
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION loan_borrower_period_mirror()
  `.execute(db);

  await sql`
    CREATE OR REPLACE FUNCTION party_named_by_loan() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM loan WHERE lender_party_id = OLD.id OR borrower_party_ids @> ARRAY[OLD.id])
         OR EXISTS (SELECT 1 FROM loan_borrower_period WHERE borrower_party_ids @> ARRAY[OLD.id]) THEN
        RAISE EXCEPTION 'Party %: a Loan names it; it is never deleted (api-design §41.1)', OLD.id USING ERRCODE = 'foreign_key_violation';
      END IF;
      RETURN OLD;
    END $$
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    DECLARE
      dated uuid;
    BEGIN
      SELECT loan_id INTO dated FROM loan_borrower_period GROUP BY loan_id HAVING count(*) > 1 ORDER BY loan_id LIMIT 1;
      IF dated IS NOT NULL THEN
        RAISE EXCEPTION 'Loan %: it has a dated change of borrowers; 0101 cannot be rolled back without dropping it (VC-X-149)', dated
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END $$
  `.execute(db);
  // 0024's function, verbatim.
  await sql`
    CREATE OR REPLACE FUNCTION party_named_by_loan() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM loan WHERE lender_party_id = OLD.id OR borrower_party_ids @> ARRAY[OLD.id]) THEN
        RAISE EXCEPTION 'Party %: a Loan names it; it is never deleted (api-design §41.1)', OLD.id USING ERRCODE = 'foreign_key_violation';
      END IF;
      RETURN OLD;
    END $$
  `.execute(db);
  await sql`DROP TRIGGER loan_borrower_period_mirror ON loan`.execute(db);
  await sql`DROP TRIGGER loan_borrower_period_correct ON loan`.execute(db);
  await sql`DROP TRIGGER loan_borrower_period_first ON loan`.execute(db);
  await sql`DROP TABLE loan_borrower_period`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_mirror()`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_correct()`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_first()`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_frozen()`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_append()`.execute(db);
  await sql`DROP FUNCTION loan_borrower_period_parties(uuid, text, uuid, uuid[], uuid[])`.execute(db);
}
