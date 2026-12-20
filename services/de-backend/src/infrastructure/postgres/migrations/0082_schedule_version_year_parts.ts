import { sql, type Kysely } from 'kysely';

/**
 * VC-X-110 (api-design.md §59F "Amendment: work across a year end, and the owner's start", rule item 11; Entscheidung des
 * Projektinhabers, 2026-12-18, E1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; the
 * spec decided on 2026-12-19): a recorded item component whose work spans a year end stores its years of origin.
 *
 * - `depreciation_schedule_version_component` (0052) gains `item_year_parts` (`jsonb`: an array of 2–6
 *   `{ year, through, shareNumerator, shareDenominator }`, the shares as text) and `item_amount_used` (the amount the
 *   points are recorded on, > 0, at most two decimals): set together, only on a `CAPITALIZED_ITEM`, exactly when
 *   `start_date_source` is `PERFORMANCE_YEAR_END_PROGRESS` (CHECK `depreciation_schedule_version_component_year_parts`).
 *   `computeSchedule(storedInputs)` splits each owner's stored part again by them; the input fingerprint covers them.
 * - 0058's `depreciation_schedule_version_component_performance` is widened to the new `start_date_source`: the period of
 *   the work is stored with it too, and `start_date` is then the first point's day (31 December of `performed_from`'s
 *   year), with `PERFORMANCE_UNTIL` the completion as before.
 * - No existing row changes; no backfill (no recorded version holds the new source before this migration).
 * - `down` refuses while a recorded version stores a year part (it has no place in 0058's schema); else it drops the
 *   columns and restores 0058's CHECK verbatim.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      ADD COLUMN item_year_parts jsonb,
      ADD COLUMN item_amount_used numeric,
      ADD CONSTRAINT depreciation_schedule_version_component_year_parts CHECK (
        (item_year_parts IS NULL) = (item_amount_used IS NULL)
          AND (start_date_source = 'PERFORMANCE_YEAR_END_PROGRESS') = (item_year_parts IS NOT NULL)
          AND (
            item_year_parts IS NULL
              OR (
                kind = 'CAPITALIZED_ITEM'
                  AND jsonb_typeof(item_year_parts) = 'array'
                  AND jsonb_array_length(item_year_parts) BETWEEN 2 AND 6
                  AND scale(item_amount_used) <= 2
                  AND item_amount_used > 0
                  AND abs(item_amount_used) < 1e18
              )
          )
      )
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_performance,
      ADD CONSTRAINT depreciation_schedule_version_component_performance CHECK (
        (item_performed_from IS NULL) = (item_performed_until IS NULL)
          AND (item_performed_from IS NULL OR (kind = 'CAPITALIZED_ITEM' AND item_performed_from <= item_performed_until))
          AND (start_date_source IN ('PERFORMANCE_UNTIL', 'PERFORMANCE_YEAR_END_PROGRESS')) = (item_performed_until IS NOT NULL)
          AND (
            item_performed_until IS NULL
              OR (start_date_source = 'PERFORMANCE_UNTIL' AND start_date = item_performed_until)
              OR (
                start_date_source = 'PERFORMANCE_YEAR_END_PROGRESS'
                  AND date_part('year', item_performed_from) < date_part('year', item_performed_until)
                  AND start_date = make_date(date_part('year', item_performed_from)::integer, 12, 31)
              )
          )
      )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: a recorded version's year parts are never dropped silently.
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_schedule_version_component WHERE item_year_parts IS NOT NULL) THEN
        RAISE EXCEPTION 'depreciation_schedule_version: a recorded version stores the year parts of an item; they are never dropped silently (api-design §59F, VC-X-110)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  // 0058's CHECK, restored verbatim.
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_year_parts,
      DROP COLUMN item_amount_used,
      DROP COLUMN item_year_parts,
      DROP CONSTRAINT depreciation_schedule_version_component_performance,
      ADD CONSTRAINT depreciation_schedule_version_component_performance CHECK (
        (item_performed_from IS NULL) = (item_performed_until IS NULL)
          AND (item_performed_from IS NULL OR (kind = 'CAPITALIZED_ITEM' AND item_performed_from <= item_performed_until))
          AND (start_date_source = 'PERFORMANCE_UNTIL') = (item_performed_until IS NOT NULL)
          AND (item_performed_until IS NULL OR start_date = item_performed_until)
      )
  `.execute(db);
}
