import { sql, type Kysely } from 'kysely';

/**
 * VC-X-134 code PR 1: the use of a PropertyReference per tax year (api-design.md §58ZA "Migration"; Entscheidung des
 * Projektinhabers, 2026-12-31: „Start-Go für Code-PR 1 (Backend: Tabelle, Routen, Ansichtsblock, Flags, DE_REDUCED_RENT@1
 * mit released:false und Pin) nach Merge der Spec; die Migration legt nur an, wandelt keine Daten.“).
 *
 * - `use_statement`: one statement per PropertyReference and tax year (2000–2100), Realm-bound (composite foreign key);
 *   `VALID` → `VOID` with `voided_at` and `void_reason` set exactly on `VOID` (as 0026's sets); `notes` 1–2000 characters;
 *   one `VALID` per PropertyReference and year (the partial unique index `use_statement_valid`); `created_txid` the
 *   inserting transaction (as 0060).
 * - `use_statement_period`: its 1–12 periods by `position` (0–11), each an inclusive date range with one use. The money
 *   pairs `agreed_rent_*` and `local_rent_*` (`NUMERIC`, scale ≤ 2, `> 0`, `EUR`), `local_rent_basis`, the evidence
 *   arrays (1–10 texts of 1–500 characters after trimming, by the IMMUTABLE `use_statement_texts_valid`) and the
 *   forecast with its evidence: the rents and their evidence exactly on `REDUCED_RENT` (`…_reduced_rent_inputs`), the
 *   forecast only there and always with its evidence (`…_forecast`).
 * - Guards: `use_statement_insert` writes the PropertyReference row first (the lock order of its writers, as 0060's
 *   acknowledgements) and admits only `VALID`, version 1, not voided, `created_txid` the current transaction's.
 *   `use_statement_frozen`: never deleted; the only change is `VALID` → `VOID` with `version + 1`.
 *   `use_statement_period_insert`: a period only in its statement's own transaction (so a committed statement takes no
 *   further period), inside the statement's year (`PERIOD_OUTSIDE_YEAR`); `use_statement_period_frozen`: never updated
 *   or deleted. `use_statement_periods_valid` (deferred, at commit, on the statement and on each period): locks the
 *   statement row (`FOR UPDATE`, serialising every check of one statement), then 1–12 periods, contiguous positions,
 *   each starting after the one before (`PERIOD_ORDER`) and after its until (`PERIODS_OVERLAP`).
 * - Existing data: none touched. Two new tables, their functions and indexes; nothing is converted or backfilled (no
 *   statement is derived, §58ZA "No backfill"). `tax_year_acknowledgement` (0094's CHECKs and 0094's shape guard) takes
 *   the two kinds of §58ZA's `ATTRIBUTION_INPUT_CHANGED` changes (decided question 11), `USE_STATEMENT_CREATED` and
 *   `USE_STATEMENT_VOIDED` on the entity `UseStatement`, which move no item (as §58N's kinds); no row changes.
 * - `down` refuses while a statement or an acknowledgement of the new kinds exists (a person's statement is never
 *   dropped silently); then restores 0094's CHECKs and shape guard verbatim and drops the tables and functions.
 */

const KINDS = ['USE_STATEMENT_CREATED', 'USE_STATEMENT_VOIDED'] as const;
const QUOTED = KINDS.map((k) => `'${k}'`).join(', ');

/** 0094's kinds of `tax_year_acknowledgement`, restored by `down`. */
const KINDS_0094 = `'RENT_DUE_DAYS_AMENDED', 'RENT_DUE_DAYS_CREATED', 'RECONCILIATION_CONFIRMED', 'RECONCILIATION_RELEASED', 'LOAN_TERMS_ADDED', 'LOAN_TERMS_VOIDED', 'LOAN_ALLOCATION_SET_ADDED', 'LOAN_ALLOCATION_SET_VOIDED', 'LOAN_CLOSED', 'DEPOSIT_RECONCILIATION_CONFIRMED', 'DEPOSIT_RECONCILIATION_RELEASED', 'DEPOSIT_REOPENED', 'DEPOSIT_CLOSED', 'TRANSACTION_CORRECTED', 'TRANSACTION_REVERSED', 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'LOAN_TERMS_PART_ADDED', 'LOAN_TERMS_PART_VOIDED', 'LOAN_CLOSED_PART', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER', 'DISTRIBUTION_82B_PARTIAL_SALE'`;
/** 0094's entity types, restored by `down`. */
const ENTITIES_0094 = `'RentalContractReference', 'RentPaymentReconciliation', 'LoanTerms', 'LoanAllocationSet', 'Loan', 'SecurityDeposit', 'Transaction', 'Acquisition', 'Ownership'`;
const kindEntity = (use: boolean) => `(change_entity_type = 'RentalContractReference') = (change_kind IN ('RENT_DUE_DAYS_AMENDED', 'RENT_DUE_DAYS_CREATED'))
        AND (change_entity_type = 'RentPaymentReconciliation') = (change_kind IN ('RECONCILIATION_CONFIRMED', 'RECONCILIATION_RELEASED', 'DEPOSIT_RECONCILIATION_CONFIRMED', 'DEPOSIT_RECONCILIATION_RELEASED'))
        AND (change_entity_type = 'LoanAllocationSet') = (change_kind IN ('LOAN_ALLOCATION_SET_ADDED', 'LOAN_ALLOCATION_SET_VOIDED'))
        AND (change_entity_type = 'Loan') = (change_kind IN ('LOAN_CLOSED', 'LOAN_CLOSED_PART'))
        AND (change_entity_type = 'SecurityDeposit') = (change_kind IN ('DEPOSIT_REOPENED', 'DEPOSIT_CLOSED'))
        AND (change_entity_type = 'Transaction') = (change_kind IN ('TRANSACTION_CORRECTED', 'TRANSACTION_REVERSED'))
        AND (change_entity_type = 'Acquisition') = (change_kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER'))
        AND (change_entity_type = 'Ownership') = (change_kind = 'DISTRIBUTION_82B_PARTIAL_SALE')${
          use ? `\n        AND (change_entity_type = 'UseStatement') = (change_kind IN (${QUOTED}))` : ''
        }`;

/** The shape guard (0065, as 0094 patched it): the new kinds take no item either. */
const SHAPE_FROM = `      IF kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER', 'DISTRIBUTION_82B_PARTIAL_SALE') THEN`;
const SHAPE_TO = `      IF kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER', 'DISTRIBUTION_82B_PARTIAL_SALE', ${QUOTED}) THEN`;
const SHAPE_FN = 'tax_year_acknowledgement_item_shape()';

/** Replaces `from` by `to` in the function's current definition, which must hold `from` exactly once (as 0094). */
async function patchFunction(db: Kysely<unknown>, fn: string, from: string, to: string): Promise<void> {
  const { rows } = await sql<{ def: string }>`SELECT pg_get_functiondef(${fn}::regprocedure) AS def`.execute(db);
  const def = rows[0]?.def ?? '';
  const count = def.split(from).length - 1;
  if (count !== 1) throw new Error(`0098: ${fn} holds the passage to replace ${count} times, expected once`);
  await sql.raw(def.replace(from, () => to)).execute(db);
}

async function constraints(db: Kysely<unknown>, kinds: string, entities: string, kindEntityText: string): Promise<void> {
  await sql`
    ALTER TABLE tax_year_acknowledgement
      DROP CONSTRAINT tax_year_acknowledgement_change_kind_check,
      DROP CONSTRAINT tax_year_acknowledgement_change_entity_type_check,
      DROP CONSTRAINT tax_year_acknowledgement_kind_entity,
      ADD CONSTRAINT tax_year_acknowledgement_change_kind_check CHECK (change_kind IN (${sql.raw(kinds)})),
      ADD CONSTRAINT tax_year_acknowledgement_change_entity_type_check CHECK (change_entity_type IN (${sql.raw(entities)})),
      ADD CONSTRAINT tax_year_acknowledgement_kind_entity CHECK (${sql.raw(kindEntityText)})
  `.execute(db);
}

const money = (column: string) =>
  sql.raw(`${column}_amount numeric CHECK (scale(${column}_amount) <= 2 AND abs(${column}_amount) < 1e18 AND ${column}_amount > 0),
      ${column}_currency text CHECK (${column}_currency IN ('EUR'))`);
const evidence = (column: string) =>
  sql.raw(`${column} text[] CHECK (
        ${column} IS NULL
        OR (cardinality(${column}) BETWEEN 1 AND 10 AND array_position(${column}, NULL) IS NULL AND use_statement_texts_valid(${column}))
      )`);

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION use_statement_texts_valid(texts text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
      SELECT coalesce(bool_and(length(btrim(t)) BETWEEN 1 AND 500 AND length(t) <= 500), true) FROM unnest(texts) AS t
    $$
  `.execute(db);
  await sql`
    CREATE TABLE use_statement (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      property_reference_id uuid NOT NULL,
      tax_year integer NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
      status text NOT NULL CHECK (status IN ('VALID', 'VOID')),
      notes text CHECK (length(notes) BETWEEN 1 AND 2000),
      voided_at timestamptz,
      void_reason text CHECK (length(void_reason) BETWEEN 1 AND 500),
      created_at timestamptz NOT NULL DEFAULT now(),
      created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 500),
      updated_at timestamptz NOT NULL DEFAULT now(),
      version integer NOT NULL DEFAULT 1,
      created_txid bigint NOT NULL DEFAULT txid_current(),
      CONSTRAINT use_statement_property_reference_fk FOREIGN KEY (property_reference_id, mre_realm_id) REFERENCES property_reference (id, mre_realm_id),
      CONSTRAINT use_statement_realm_key UNIQUE (id, mre_realm_id),
      CONSTRAINT use_statement_status_fields CHECK ((status = 'VOID') = (voided_at IS NOT NULL) AND (voided_at IS NULL) = (void_reason IS NULL))
    )
  `.execute(db);
  await sql`CREATE UNIQUE INDEX use_statement_valid ON use_statement (property_reference_id, tax_year) WHERE status = 'VALID'`.execute(db);
  await sql`CREATE INDEX use_statement_property_year_idx ON use_statement (property_reference_id, tax_year, created_at)`.execute(db);

  await sql`
    CREATE TABLE use_statement_period (
      statement_id uuid NOT NULL,
      mre_realm_id text NOT NULL CHECK (mre_realm_id <> ''),
      position integer NOT NULL CHECK (position BETWEEN 0 AND 11),
      period_from date NOT NULL,
      period_until date NOT NULL,
      use text NOT NULL CHECK (use IN ('FULL_RENT', 'REDUCED_RENT', 'OWN_USE_OR_FREE', 'VACANT')),
      ${money('agreed_rent')},
      ${evidence('agreed_rent_evidence')},
      ${money('local_rent')},
      local_rent_basis text CHECK (local_rent_basis IN ('MIETSPIEGEL', 'MIETDATENBANK', 'GUTACHTEN', 'VERGLEICHSWOHNUNGEN')),
      ${evidence('local_rent_evidence')},
      forecast text CHECK (forecast IN ('POSITIVE', 'NEGATIVE')),
      ${evidence('forecast_evidence')},
      PRIMARY KEY (statement_id, position),
      CONSTRAINT use_statement_period_statement_fk FOREIGN KEY (statement_id, mre_realm_id) REFERENCES use_statement (id, mre_realm_id),
      CONSTRAINT use_statement_period_order CHECK (period_from <= period_until),
      CONSTRAINT use_statement_period_reduced_rent_inputs CHECK (
        (use = 'REDUCED_RENT') = (agreed_rent_amount IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (agreed_rent_currency IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (agreed_rent_evidence IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (local_rent_amount IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (local_rent_currency IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (local_rent_basis IS NOT NULL)
        AND (use = 'REDUCED_RENT') = (local_rent_evidence IS NOT NULL)
      ),
      CONSTRAINT use_statement_period_forecast CHECK (
        (forecast IS NULL) = (forecast_evidence IS NULL) AND (use = 'REDUCED_RENT' OR forecast IS NULL)
      )
    )
  `.execute(db);

  await sql`
    CREATE FUNCTION use_statement_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      -- The PropertyReference first: the lock order of every writer of it (§59, §58E "Concurrency"; §58ZA).
      UPDATE property_reference SET version = version WHERE id = NEW.property_reference_id;
      IF NEW.status <> 'VALID' OR NEW.version <> 1 OR NEW.voided_at IS NOT NULL OR NEW.void_reason IS NOT NULL THEN
        RAISE EXCEPTION 'UseStatement: only inserted VALID with version 1, not voided (api-design §58ZA)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW.created_txid <> txid_current() THEN
        RAISE EXCEPTION 'UseStatement: created_txid is the inserting transaction''s, never given (api-design §58ZA)'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`CREATE TRIGGER use_statement_insert BEFORE INSERT ON use_statement FOR EACH ROW EXECUTE FUNCTION use_statement_insert()`.execute(db);

  await sql`
    CREATE FUNCTION use_statement_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'UseStatement %: never deleted; void it instead (api-design §58ZA)', OLD.id USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF (NEW.id, NEW.mre_realm_id, NEW.property_reference_id, NEW.tax_year, NEW.notes, NEW.created_at, NEW.created_by, NEW.created_txid)
         IS DISTINCT FROM
         (OLD.id, OLD.mre_realm_id, OLD.property_reference_id, OLD.tax_year, OLD.notes, OLD.created_at, OLD.created_by, OLD.created_txid) THEN
        RAISE EXCEPTION 'UseStatement %: a statement is never edited; void it and create a new one (api-design §58ZA)', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NOT (OLD.status = 'VALID' AND NEW.status = 'VOID') OR NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'UseStatement %: the only step is VALID → VOID with version + 1 (api-design §58ZA)', OLD.id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`CREATE TRIGGER use_statement_frozen BEFORE UPDATE OR DELETE ON use_statement FOR EACH ROW EXECUTE FUNCTION use_statement_frozen()`.execute(db);

  await sql`
    CREATE FUNCTION use_statement_period_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      statement_year integer;
      statement_txid bigint;
    BEGIN
      SELECT tax_year, created_txid INTO statement_year, statement_txid FROM use_statement WHERE id = NEW.statement_id;
      IF statement_txid IS DISTINCT FROM txid_current() THEN
        RAISE EXCEPTION 'UseStatement %: a period is added only in its statement''s own transaction (api-design §58ZA)', NEW.statement_id
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF extract(year FROM NEW.period_from) <> statement_year OR extract(year FROM NEW.period_until) <> statement_year THEN
        RAISE EXCEPTION 'UseStatement %: the period % – % lies outside the year % (PERIOD_OUTSIDE_YEAR, api-design §58ZA)',
          NEW.statement_id, NEW.period_from, NEW.period_until, statement_year USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NEW;
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER use_statement_period_insert BEFORE INSERT ON use_statement_period FOR EACH ROW EXECUTE FUNCTION use_statement_period_insert()
  `.execute(db);
  await sql`
    CREATE FUNCTION use_statement_period_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'UseStatement %: a period is never updated or deleted (api-design §58ZA)', OLD.statement_id
        USING ERRCODE = 'integrity_constraint_violation';
    END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER use_statement_period_frozen BEFORE UPDATE OR DELETE ON use_statement_period FOR EACH ROW EXECUTE FUNCTION use_statement_period_frozen()
  `.execute(db);

  await sql`
    CREATE FUNCTION use_statement_periods_valid() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      target uuid;
      row record;
      seen integer := 0;
      previous_from date;
      previous_until date;
    BEGIN
      -- Separate statements: a field of NEW is resolved only when its statement runs.
      IF TG_TABLE_NAME = 'use_statement' THEN
        target := NEW.id;
      ELSE
        target := NEW.statement_id;
      END IF;
      -- Serialised on the statement: every check of one statement runs under its row lock.
      PERFORM 1 FROM use_statement WHERE id = target FOR UPDATE;
      FOR row IN SELECT position, period_from, period_until FROM use_statement_period WHERE statement_id = target ORDER BY position LOOP
        IF row.position <> seen THEN
          RAISE EXCEPTION 'UseStatement %: the periods'' positions are not 0, 1, … (api-design §58ZA)', target USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF previous_from IS NOT NULL AND row.period_from < previous_from THEN
          RAISE EXCEPTION 'UseStatement %: period % starts before the one before it (PERIOD_ORDER, api-design §58ZA)', target, row.position
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF previous_until IS NOT NULL AND row.period_from <= previous_until THEN
          RAISE EXCEPTION 'UseStatement %: period % overlaps the one before it (PERIODS_OVERLAP, api-design §58ZA)', target, row.position
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        previous_from := row.period_from;
        previous_until := row.period_until;
        seen := seen + 1;
      END LOOP;
      IF seen NOT BETWEEN 1 AND 12 THEN
        RAISE EXCEPTION 'UseStatement %: % periods, not 1–12 (api-design §58ZA)', target, seen USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END $$
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER use_statement_periods_valid AFTER INSERT ON use_statement
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION use_statement_periods_valid()
  `.execute(db);
  await sql`
    CREATE CONSTRAINT TRIGGER use_statement_period_periods_valid AFTER INSERT ON use_statement_period
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION use_statement_periods_valid()
  `.execute(db);

  await constraints(db, `${KINDS_0094}, ${QUOTED}`, `${ENTITIES_0094}, 'UseStatement'`, kindEntity(true));
  await patchFunction(db, SHAPE_FN, SHAPE_FROM, SHAPE_TO);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is changed (§58ZA, §58E: a person's statement is never dropped silently).
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM use_statement) OR EXISTS (SELECT 1 FROM tax_year_acknowledgement WHERE change_kind IN (${sql.raw(QUOTED)})) THEN
        RAISE EXCEPTION 'use_statement / tax_year_acknowledgement: a use statement or an acknowledgement of its change exists and has no place in the old schema (api-design §58ZA, VC-X-134)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await patchFunction(db, SHAPE_FN, SHAPE_TO, SHAPE_FROM);
  await constraints(db, KINDS_0094, ENTITIES_0094, kindEntity(false));
  await sql`DROP TABLE use_statement_period`.execute(db);
  await sql`DROP TABLE use_statement`.execute(db);
  await sql`DROP FUNCTION use_statement_periods_valid()`.execute(db);
  await sql`DROP FUNCTION use_statement_period_frozen()`.execute(db);
  await sql`DROP FUNCTION use_statement_period_insert()`.execute(db);
  await sql`DROP FUNCTION use_statement_frozen()`.execute(db);
  await sql`DROP FUNCTION use_statement_insert()`.execute(db);
  await sql`DROP FUNCTION use_statement_texts_valid(text[])`.execute(db);
}
