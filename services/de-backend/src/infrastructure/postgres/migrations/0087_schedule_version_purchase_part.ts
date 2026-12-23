import { sql, type Kysely } from 'kysely';

/**
 * VC-X-119: recorded depreciation schedule versions with a purchase part (api-design.md §60B, rules 2, 3 and 10;
 * Entscheidung des Projektinhabers, 2026-12-23: open questions 1–4 as proposed — the part's facts as columns on the
 * component row with a CHECK, the counted costs as inputs of the part, `calculationVersion` stays 1).
 *
 * - `depreciation_schedule_version_component.kind` gains `PURCHASE_PART`, its `rate_kind` and the part row's
 *   `rate_kind` gain `REMAINING_USEFUL_LIFE` (1/R a month from the months, §59J).
 * - Four columns, set exactly on a part (`..._purchase_part_fields`): `movable_part_position` (1–10, the part's row on
 *   the allocation of migration 0086), `movable_part_amount` (> 0, scale ≤ 2), `remaining_useful_life_months`
 *   (1–1188) and `remaining_useful_life_basis` (1–500 characters); `useful_life_years` stays NULL on a part.
 * - A part reuses the purchase columns (rule 2): `acquisition_id`, `purchase_price`, the counted and excluded cost ids
 *   and totals, `allocation_id`, `allocation_review_state`, `total_allocable_amount` and `cost_classification_ids` are
 *   set on it, `building_amount` and `shorter_life_review_state` stay NULL. 0052's `..._acquisition_fields` and 0054's
 *   `..._cost_classifications` are replaced accordingly; for `ACQUISITION` and `CAPITALIZED_ITEM` they check exactly
 *   what they checked.
 * - `..._movable_part_fk`: (`allocation_id`, `movable_part_position`) names a row of
 *   `land_building_allocation_movable_part` (rule 3); the part is frozen (0086), so the reference never moves.
 * - **No backfill:** no stored version holds a part (recording one was refused, and stage 3 stays locked).
 * - `down` (rule 10): refused while a stored component of kind `PURCHASE_PART` exists; else the foreign key, the CHECK
 *   and the columns dropped and 0052's and 0054's CHECKs restored verbatim.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_component_kind_check CHECK (kind IN ('ACQUISITION', 'CAPITALIZED_ITEM', 'PURCHASE_PART')),
      DROP CONSTRAINT depreciation_schedule_version_component_rate_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_component_rate_kind_check
        CHECK (rate_kind IN ('BAND', 'SHORTER_USEFUL_LIFE', 'USEFUL_LIFE', 'REMAINING_USEFUL_LIFE')),
      ADD COLUMN movable_part_position integer CONSTRAINT schedule_version_component_movable_part_position CHECK (movable_part_position BETWEEN 1 AND 10),
      ADD COLUMN movable_part_amount numeric CONSTRAINT schedule_version_component_movable_part_amount CHECK (movable_part_amount > 0 AND scale(movable_part_amount) <= 2 AND movable_part_amount < 1e18),
      ADD COLUMN remaining_useful_life_months integer CONSTRAINT schedule_version_component_remaining_life_months CHECK (remaining_useful_life_months BETWEEN 1 AND 1188),
      ADD COLUMN remaining_useful_life_basis text CONSTRAINT schedule_version_component_remaining_life_basis CHECK (char_length(remaining_useful_life_basis) BETWEEN 1 AND 500),
      ADD CONSTRAINT depreciation_schedule_version_component_purchase_part_fields CHECK (
        CASE kind
          WHEN 'PURCHASE_PART' THEN movable_part_position IS NOT NULL AND movable_part_amount IS NOT NULL
            AND remaining_useful_life_months IS NOT NULL AND remaining_useful_life_basis IS NOT NULL
            AND rate_kind = 'REMAINING_USEFUL_LIFE' AND useful_life_years IS NULL
          ELSE (movable_part_position, movable_part_amount, remaining_useful_life_months, remaining_useful_life_basis) IS NULL
            AND rate_kind <> 'REMAINING_USEFUL_LIFE'
        END
      ),
      ADD CONSTRAINT depreciation_schedule_version_component_movable_part_fk FOREIGN KEY (allocation_id, movable_part_position)
        REFERENCES land_building_allocation_movable_part (allocation_id, position),
      DROP CONSTRAINT depreciation_schedule_version_component_acquisition_fields,
      ADD CONSTRAINT depreciation_schedule_version_component_acquisition_fields CHECK (
        (kind IN ('ACQUISITION', 'PURCHASE_PART')) = (acquisition_id IS NOT NULL AND purchase_price IS NOT NULL AND counted_cost_ids IS NOT NULL
          AND counted_costs_total IS NOT NULL AND excluded_cost_ids IS NOT NULL AND excluded_costs_total IS NOT NULL
          AND allocation_id IS NOT NULL AND allocation_review_state IS NOT NULL AND total_allocable_amount IS NOT NULL)
        AND (kind = 'ACQUISITION') = (building_amount IS NOT NULL)
        AND (kind = 'ACQUISITION' OR shorter_life_review_state IS NULL)
        AND (kind IN ('ACQUISITION', 'PURCHASE_PART') OR (acquisition_id, purchase_price, counted_cost_ids, counted_costs_total, excluded_cost_ids,
          excluded_costs_total, allocation_id, allocation_review_state, total_allocable_amount, building_amount, shorter_life_review_state) IS NULL)
      ),
      DROP CONSTRAINT depreciation_schedule_version_component_cost_classifications,
      ADD CONSTRAINT depreciation_schedule_version_component_cost_classifications CHECK (
        CASE kind
          -- Set, without a NULL element (array_position of a NULL array is NULL, so the IS NOT NULL comes first).
          WHEN 'ACQUISITION' THEN cost_classification_ids IS NOT NULL AND array_position(cost_classification_ids, NULL) IS NULL
          WHEN 'PURCHASE_PART' THEN cost_classification_ids IS NOT NULL AND array_position(cost_classification_ids, NULL) IS NULL
          ELSE cost_classification_ids IS NULL
        END
      )
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_part
      DROP CONSTRAINT depreciation_schedule_version_part_rate_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_part_rate_kind_check
        CHECK (rate_kind IN ('BAND', 'SHORTER_USEFUL_LIFE', 'USEFUL_LIFE', 'REMAINING_USEFUL_LIFE'))
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const parts = await sql<{ n: string }>`SELECT count(*)::text AS n FROM depreciation_schedule_version_component WHERE kind = 'PURCHASE_PART'`.execute(db);
  if (parts.rows[0]?.n !== '0') {
    throw new Error('0087 down refused: a recorded version holds a purchase part (api-design §60B); it has no place in the schema before 0087');
  }
  await sql`
    ALTER TABLE depreciation_schedule_version_part
      DROP CONSTRAINT depreciation_schedule_version_part_rate_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_part_rate_kind_check CHECK (rate_kind IN ('BAND', 'SHORTER_USEFUL_LIFE', 'USEFUL_LIFE'))
  `.execute(db);
  await sql`
    ALTER TABLE depreciation_schedule_version_component
      DROP CONSTRAINT depreciation_schedule_version_component_cost_classifications,
      ADD CONSTRAINT depreciation_schedule_version_component_cost_classifications CHECK (
        CASE kind
          -- Set, without a NULL element (array_position of a NULL array is NULL, so the IS NOT NULL comes first).
          WHEN 'ACQUISITION' THEN cost_classification_ids IS NOT NULL AND array_position(cost_classification_ids, NULL) IS NULL
          ELSE cost_classification_ids IS NULL
        END
      ),
      DROP CONSTRAINT depreciation_schedule_version_component_acquisition_fields,
      ADD CONSTRAINT depreciation_schedule_version_component_acquisition_fields CHECK (
        (kind = 'ACQUISITION') = (acquisition_id IS NOT NULL AND purchase_price IS NOT NULL AND counted_cost_ids IS NOT NULL
          AND counted_costs_total IS NOT NULL AND excluded_cost_ids IS NOT NULL AND excluded_costs_total IS NOT NULL
          AND allocation_id IS NOT NULL AND allocation_review_state IS NOT NULL AND total_allocable_amount IS NOT NULL AND building_amount IS NOT NULL)
        AND (kind = 'ACQUISITION' OR (acquisition_id, purchase_price, counted_cost_ids, counted_costs_total, excluded_cost_ids, excluded_costs_total,
          allocation_id, allocation_review_state, total_allocable_amount, building_amount, shorter_life_review_state) IS NULL)
      ),
      DROP CONSTRAINT depreciation_schedule_version_component_movable_part_fk,
      DROP CONSTRAINT depreciation_schedule_version_component_purchase_part_fields,
      DROP COLUMN remaining_useful_life_basis,
      DROP COLUMN remaining_useful_life_months,
      DROP COLUMN movable_part_amount,
      DROP COLUMN movable_part_position,
      DROP CONSTRAINT depreciation_schedule_version_component_rate_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_component_rate_kind_check CHECK (rate_kind IN ('BAND', 'SHORTER_USEFUL_LIFE', 'USEFUL_LIFE')),
      DROP CONSTRAINT depreciation_schedule_version_component_kind_check,
      ADD CONSTRAINT depreciation_schedule_version_component_kind_check CHECK (kind IN ('ACQUISITION', 'CAPITALIZED_ITEM'))
  `.execute(db);
}
