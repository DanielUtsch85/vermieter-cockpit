import { sql, type Kysely } from 'kysely';

/**
 * VC-X-157: the acknowledgement of the year flag `DISTRIBUTION_82B_PARTIAL_SALE` (api-design.md §58C Amendment "§ 82b,
 * an owner reduces their share during a distribution"; Entscheidung des Projektinhabers, 2026-12-29, question 4: „offenes
 * Jahresflag DISTRIBUTION_82B_PARTIAL_SALE plus neue Kenntnisnahme-Art in §58E Teil 2 mit Pflichtvermerk zur
 * Bestätigung der Kanzlei, Migration erweitert den CHECK“).
 *
 * - `tax_year_acknowledgement` (0072's CHECKs): the kind `DISTRIBUTION_82B_PARTIAL_SALE` on the entity `Ownership` (the
 *   Ownership with the larger share, ending the day before the reduction; the change is its latest AuditRecord). Its
 *   `reason` is the required note naming the Kanzlei's confirmation (no document stored).
 * - The shape guard (0065's function as 0072 patched it): the new kind takes no item, as §58N's and §58Q's kinds.
 * - Existing rows: none touched; no column, no backfill, no conversion. The function is patched in place
 *   (`pg_get_functiondef`, the passage checked to occur exactly once); `down` replaces it back, so 0072's function
 *   returns verbatim. `down` refuses while an acknowledgement of the new kind exists (a person's statement is never
 *   dropped silently).
 */

const KIND = 'DISTRIBUTION_82B_PARTIAL_SALE';

/** 0072's kinds of `tax_year_acknowledgement`, restored by `down`. */
const KINDS_0072 = `'RENT_DUE_DAYS_AMENDED', 'RENT_DUE_DAYS_CREATED', 'RECONCILIATION_CONFIRMED', 'RECONCILIATION_RELEASED', 'LOAN_TERMS_ADDED', 'LOAN_TERMS_VOIDED', 'LOAN_ALLOCATION_SET_ADDED', 'LOAN_ALLOCATION_SET_VOIDED', 'LOAN_CLOSED', 'DEPOSIT_RECONCILIATION_CONFIRMED', 'DEPOSIT_RECONCILIATION_RELEASED', 'DEPOSIT_REOPENED', 'DEPOSIT_CLOSED', 'TRANSACTION_CORRECTED', 'TRANSACTION_REVERSED', 'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'LOAN_TERMS_PART_ADDED', 'LOAN_TERMS_PART_VOIDED', 'LOAN_CLOSED_PART', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER'`;
/** 0067's entity types, restored by `down`. */
const ENTITIES_0067 = `'RentalContractReference', 'RentPaymentReconciliation', 'LoanTerms', 'LoanAllocationSet', 'Loan', 'SecurityDeposit', 'Transaction', 'Acquisition'`;
const kindEntity = (
  ownership: boolean,
) => `(change_entity_type = 'RentalContractReference') = (change_kind IN ('RENT_DUE_DAYS_AMENDED', 'RENT_DUE_DAYS_CREATED'))
        AND (change_entity_type = 'RentPaymentReconciliation') = (change_kind IN ('RECONCILIATION_CONFIRMED', 'RECONCILIATION_RELEASED', 'DEPOSIT_RECONCILIATION_CONFIRMED', 'DEPOSIT_RECONCILIATION_RELEASED'))
        AND (change_entity_type = 'LoanAllocationSet') = (change_kind IN ('LOAN_ALLOCATION_SET_ADDED', 'LOAN_ALLOCATION_SET_VOIDED'))
        AND (change_entity_type = 'Loan') = (change_kind IN ('LOAN_CLOSED', 'LOAN_CLOSED_PART'))
        AND (change_entity_type = 'SecurityDeposit') = (change_kind IN ('DEPOSIT_REOPENED', 'DEPOSIT_CLOSED'))
        AND (change_entity_type = 'Transaction') = (change_kind IN ('TRANSACTION_CORRECTED', 'TRANSACTION_REVERSED'))
        AND (change_entity_type = 'Acquisition') = (change_kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER'))${
          ownership ? `\n        AND (change_entity_type = 'Ownership') = (change_kind = '${KIND}')` : ''
        }`;

/** The shape guard (0065, as 0072 patched it): the new kind takes no item either. */
const SHAPE_FROM = `      IF kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER') THEN`;
const SHAPE_TO = `      IF kind IN ('OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER', 'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER', '${KIND}') THEN`;
const SHAPE_FN = 'tax_year_acknowledgement_item_shape()';

/** Replaces `from` by `to` in the function's current definition, which must hold `from` exactly once (as 0067). */
async function patchFunction(db: Kysely<unknown>, fn: string, from: string, to: string): Promise<void> {
  const { rows } = await sql<{ def: string }>`SELECT pg_get_functiondef(${fn}::regprocedure) AS def`.execute(db);
  const def = rows[0]?.def ?? '';
  const count = def.split(from).length - 1;
  if (count !== 1) throw new Error(`0094: ${fn} holds the passage to replace ${count} times, expected once`);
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

export async function up(db: Kysely<unknown>): Promise<void> {
  await constraints(db, `${KINDS_0072}, '${KIND}'`, `${ENTITIES_0067}, 'Ownership'`, kindEntity(true));
  await patchFunction(db, SHAPE_FN, SHAPE_FROM, SHAPE_TO);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is changed (§58E: a person's statement is never dropped silently).
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM tax_year_acknowledgement WHERE change_kind = ${sql.lit(KIND)}) THEN
        RAISE EXCEPTION 'tax_year_acknowledgement: an acknowledgement of DISTRIBUTION_82B_PARTIAL_SALE exists and has no place in the old schema (api-design §58C, VC-X-157)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await patchFunction(db, SHAPE_FN, SHAPE_TO, SHAPE_FROM);
  await constraints(db, KINDS_0072, ENTITIES_0067, kindEntity(false));
}
