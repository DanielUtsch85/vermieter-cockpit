import { sql, type Kysely } from 'kysely';

/**
 * VC-X-154 (api-design.md §59I "Amendment: the release also confirms the forecast for the switch year"; Entscheidung des
 * Projektinhabers, 2026-12-29, #687: „1–5 wie vorgeschlagen: Feld confirmedRelease.switchYearForecast, nur true,
 * Pflicht; gespeichert mit der Freigabe (eine Spalte, Migration im Code-PR); alte Freigaben gelten erst nach erneuter
 * Freigabe, kein Backfill …“): the release of a late shorter useful life stores its fourth statement, the forecast for
 * the switch year, beside the released months of 0084.
 *
 * - `depreciation_asset_useful_life` (0049, 0084) gains `released_switch_year_forecast` (`boolean`, `NULL` or `true`):
 *   `true` only together with the released months (CHECK `depreciation_asset_useful_life_released_forecast`). The command
 *   writes it exactly when it writes the released months (rule 4).
 * - **Existing rows:** none is touched, no backfill (question 3). An entry released before holds the months with `NULL`
 *   here and reads `CONFIRMED_VALUES` in `missing` until it is released again; a statement nobody made is never written.
 *   So the CHECK allows released months without the forecast (such a row exists only from before), not the reverse.
 *   Recording is disabled and stage 3 is locked: no productive release exists.
 * - The recorded version's `shorter_life_released_values` (`jsonb`, 0084) carries `switchYearForecast: true` (rule 7);
 *   no DDL.
 * - `down` refuses while a forecast is stored (a confirmation is never dropped silently); else it drops what `up` added.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      ADD COLUMN released_switch_year_forecast boolean,
      ADD CONSTRAINT depreciation_asset_useful_life_released_forecast CHECK (
        released_switch_year_forecast IS NULL
        -- Both named explicitly: a NULL month would make the comparison NULL, and a NULL CHECK passes.
        OR (released_switch_year_forecast IS TRUE AND released_switch_month IS NOT NULL AND released_last_month IS NOT NULL)
      )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Refused before anything is dropped: a confirmed forecast is never dropped silently.
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM depreciation_asset_useful_life WHERE released_switch_year_forecast IS NOT NULL) THEN
        RAISE EXCEPTION 'depreciation_asset_useful_life: a confirmed forecast for the switch year is stored; it is never dropped silently (api-design §59I, VC-X-154)'
          USING ERRCODE = 'check_violation';
      END IF;
    END $$
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_asset_useful_life
      DROP CONSTRAINT depreciation_asset_useful_life_released_forecast,
      DROP COLUMN released_switch_year_forecast
  `.execute(db);
}
