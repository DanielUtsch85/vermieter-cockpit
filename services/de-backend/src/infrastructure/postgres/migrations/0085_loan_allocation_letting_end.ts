import { sql, type Kysely } from 'kysely';
import { COMPLETE_0077, SET_FROZEN_0077 } from './0077_loan_allocation_outside_letting.js';

/**
 * VC-X-115: a Loan after the end of letting (api-design.md §58V "Amendment of 2026-12-22: a Loan after the end of
 * letting", rule 3 and "Migration"; Entscheidung des Projektinhabers, 2026-12-22, F3 point 1 and questions 4 and 7;
 * Steuerrecherche 2026-12-22, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 22.12.2026). The
 * decision of 2026-11-07 (§58V question 4, a set keeps at least one PropertyReference) is lifted for a set wholly
 * outside letting.
 *
 * - `loan_allocation_set.letting_end text NULL` with CHECK `loan_allocation_set_letting_end` (`letting_end IN
 *   ('SELF_USE')`): self-use as the reason of a set wholly outside letting (question 4: stored on the set).
 * - `loan_allocation_set_frozen` replaced: 0077's with `letting_end` in both tuples, so it never changes either.
 * - `loan_allocation_complete` replaced (deferred, at commit): 0077's, with one change: a set without a `LETTING` row is
 *   accepted when its rows are exactly one `OUTSIDE_LETTING` row of `1/1` on a `MANUAL` set (the sum, the basis and the
 *   evidence checks of 0077 stay as they are and still refuse it without `use_evidence`, on `PURCHASE_PRICE`, or with a
 *   share below `1/1`; a second outside row is refused by 0077's `loan_allocation_outside_letting_once`). New in the same
 *   check: `letting_end` only on a set wholly outside letting (the rows decide it, so a CHECK cannot).
 * - **Not here:** the end-of-letting condition (rule 3) is checked by the API in the appending transaction under the
 *   locks of rule 11 (question 7); the database does not derive tenure.
 * - **No backfill:** the column is nullable without a default; every existing set reads `letting_end NULL`, none is
 *   wholly outside letting (0077 refused it).
 * - `down`: refused while a set wholly outside letting exists (whatever its status; 0077's function refuses it); else
 *   the column dropped and 0077's two functions verbatim.
 */

/** `text` with `from` replaced exactly once; a passage not found (or found twice) refuses to load the migration. */
function replaceOnce(text: string, from: string, to: string): string {
  const at = text.indexOf(from);
  if (at === -1 || text.indexOf(from, at + 1) !== -1) throw new Error(`0085: the passage ${JSON.stringify(from)} is not in 0077's function exactly once`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

/** 0085's `loan_allocation_set_frozen`: 0077's with `letting_end` in both tuples. */
export const SET_FROZEN_0085 = replaceOnce(
  replaceOnce(SET_FROZEN_0077, 'NEW.use_evidence)', 'NEW.use_evidence, NEW.letting_end)'),
  'OLD.use_evidence)',
  'OLD.use_evidence, OLD.letting_end)',
);

/** 0085's `loan_allocation_complete`: 0077's, a set wholly outside letting accepted and `letting_end` checked. */
export const COMPLETE_0085 = [
  ['      set_evidence text[];\n', '      set_evidence text[];\n      set_letting_end text;\n'],
  [
    'SELECT basis, use_evidence INTO set_basis, set_evidence FROM',
    'SELECT basis, use_evidence, letting_end INTO set_basis, set_evidence, set_letting_end FROM',
  ],
  // The one changed rule: without a LETTING row, exactly one OUTSIDE_LETTING row on a MANUAL set. Its share is then 1/1
  // by the sum above, the row is unique by 0077's index, and its evidence is required by the unchanged check below.
  ['      IF letting = 0 THEN\n', "      IF letting = 0 AND NOT (outside = 1 AND set_basis = 'MANUAL') THEN\n"],
  [
    '      RETURN NULL;\n    END ',
    `      IF set_letting_end IS NOT NULL AND letting > 0 THEN
        RAISE EXCEPTION 'LoanAllocationSet %: letting_end only on a set wholly outside letting (NOT_ALLOWED_FOR_SET, api-design §58V amendment of 2026-12-22)', target
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      RETURN NULL;
    END `,
  ],
].reduce((text, [from, to]) => replaceOnce(text, from as string, to as string), COMPLETE_0077);

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE loan_allocation_set
      ADD COLUMN letting_end text,
      ADD CONSTRAINT loan_allocation_set_letting_end CHECK (letting_end IN ('SELF_USE'))
  `.execute(db);
  await sql.raw(`CREATE OR REPLACE FUNCTION loan_allocation_set_frozen() RETURNS trigger LANGUAGE plpgsql AS $$${SET_FROZEN_0085}$$`).execute(db);
  await sql.raw(`CREATE OR REPLACE FUNCTION loan_allocation_complete() RETURNS trigger LANGUAGE plpgsql AS $$${COMPLETE_0085}$$`).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$
    DECLARE
      outside uuid;
    BEGIN
      SELECT s.id INTO outside FROM loan_allocation_set s
       WHERE NOT EXISTS (SELECT 1 FROM loan_allocation a WHERE a.set_id = s.id AND a.use = 'LETTING') LIMIT 1;
      IF outside IS NOT NULL THEN
        RAISE EXCEPTION 'LoanAllocationSet %: wholly outside letting; 0085 cannot be rolled back without dropping it (api-design §58V amendment of 2026-12-22)', outside
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql.raw(`CREATE OR REPLACE FUNCTION loan_allocation_complete() RETURNS trigger LANGUAGE plpgsql AS $$${COMPLETE_0077}$$`).execute(db);
  await sql.raw(`CREATE OR REPLACE FUNCTION loan_allocation_set_frozen() RETURNS trigger LANGUAGE plpgsql AS $$${SET_FROZEN_0077}$$`).execute(db);
  await sql`
    ALTER TABLE loan_allocation_set
      DROP CONSTRAINT loan_allocation_set_letting_end,
      DROP COLUMN letting_end
  `.execute(db);
}
