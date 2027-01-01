import { sql, type Kysely } from 'kysely';

/**
 * VC-X-167 (api-design.md §19.2, „Migration“; Entscheidung des Projektinhabers, 2027-01-01): the Party's reads carry
 * `uses`, one `EXISTS` per reference to `party`, and `deactivate` refuses a Party in use with the same `EXISTS`. The
 * plan test (`party-uses-plan.test.ts`, §19.2 test 6) showed a sequential scan for each reference below, which had no
 * index on its column (the loan, WEG, Ownership, Acquisition and external-reference columns have theirs). The
 * nullable columns get partial indexes over the rows that name a Party; `audit_retention_hold` had only its partial
 * index over open holds, and released ones count too. Indexes only: no row changes, no rule changes.
 */
const INDEXES: readonly { readonly name: string; readonly table: string; readonly column: string; readonly nullable: boolean }[] = [
  { name: 'acquisition_cost_counterparty_idx', table: 'acquisition_cost', column: 'counterparty_party_id', nullable: true },
  { name: 'land_building_allocation_advisor_idx', table: 'land_building_allocation', column: 'advisor_party_id', nullable: true },
  { name: 'tax_classification_advisor_idx', table: 'tax_classification', column: 'advisor_party_id', nullable: true },
  { name: 'depreciation_asset_advisor_idx', table: 'depreciation_asset', column: 'advisor_party_id', nullable: true },
  { name: 'depreciation_asset_useful_life_advisor_idx', table: 'depreciation_asset_useful_life', column: 'advisor_party_id', nullable: true },
  { name: 'depreciation_asset_purchase_method_advisor_idx', table: 'depreciation_asset_purchase_method', column: 'advisor_party_id', nullable: true },
  { name: 'acquisition_cost_classification_advisor_idx', table: 'acquisition_cost_classification', column: 'advisor_party_id', nullable: true },
  { name: 'construction_period_interest_advisor_idx', table: 'construction_period_interest', column: 'advisor_party_id', nullable: true },
  { name: 'loan_allocation_tax_confirmation_advisor_idx', table: 'loan_allocation_tax_confirmation', column: 'advisor_party_id', nullable: true },
  { name: 'depreciation_schedule_version_part_owner_idx', table: 'depreciation_schedule_version_part', column: 'owner_party_id', nullable: true },
  {
    name: 'depreciation_asset_useful_life_release_value_owner_idx',
    table: 'depreciation_asset_useful_life_release_value',
    column: 'owner_party_id',
    nullable: true,
  },
  { name: 'audit_retention_hold_party_idx', table: 'audit_retention_hold', column: 'party_id', nullable: false },
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const { name, table, column, nullable } of INDEXES) {
    const where = nullable ? sql` WHERE ${sql.ref(column)} IS NOT NULL` : sql``;
    await sql`CREATE INDEX ${sql.id(name)} ON ${sql.table(table)} (${sql.ref(column)})${where}`.execute(db);
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const { name } of [...INDEXES].reverse()) await sql`DROP INDEX ${sql.id(name)}`.execute(db);
}
