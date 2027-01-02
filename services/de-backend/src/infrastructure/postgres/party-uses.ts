import { sql, type RawBuilder } from 'kysely';
import { PARTY_ROLES, partyUses, type PartyRole, type PartyUses } from '../../domains/party/index.js';

/**
 * Where a Party is used (api-design §19.2, VC-X-167; Entscheidung des Projektinhabers, 2027-01-01): one `EXISTS` per
 * reference to `party`, read in the statement that reads the Party, so the list's `uses` come from its snapshot and
 * `deactivate`'s check runs under its row lock. Nothing is stored.
 */

/** A table's column that refers to a Party; `array` for the borrower arrays (an array carries no foreign key). */
export interface PartyReference {
  readonly table: string;
  readonly column: string;
  readonly array?: true;
  /**
   * VC-X-149 (`financing.md` "Amendment of 2027-01-01", rule 9): the table of the borrower periods whose array of the
   * same name also counts, so a former borrower stays in use (the Loan's own array is its latest `VALID` period).
   */
  readonly history?: string;
}

/** The borrower array of a Loan, with its dated history (VC-X-149, 0100). */
const BORROWER_ARRAY: PartyReference = { table: 'loan', column: 'borrower_party_ids', array: true, history: 'loan_borrower_period' };

/**
 * Every reference to `party` ("As the code stands" 4): each foreign key to it and the borrower array. `inUse` counts a
 * row of any of them, in any status (question 3). `party-uses.test.ts` checks this list against the catalog, so a new
 * foreign key to `party` without its entry here fails a test.
 */
export const PARTY_REFERENCES: readonly PartyReference[] = [
  { table: 'loan', column: 'lender_party_id' },
  BORROWER_ARRAY,
  { table: 'weg', column: 'administrator_party_id' },
  { table: 'ownership', column: 'owner_party_id' },
  { table: 'acquisition_party', column: 'party_id' },
  { table: 'acquisition_cost', column: 'counterparty_party_id' },
  { table: 'land_building_allocation', column: 'advisor_party_id' },
  { table: 'tax_classification', column: 'advisor_party_id' },
  { table: 'depreciation_asset', column: 'advisor_party_id' },
  { table: 'depreciation_asset_useful_life', column: 'advisor_party_id' },
  { table: 'depreciation_asset_purchase_method', column: 'advisor_party_id' },
  { table: 'acquisition_cost_classification', column: 'advisor_party_id' },
  { table: 'construction_period_interest', column: 'advisor_party_id' },
  { table: 'loan_allocation_tax_confirmation', column: 'advisor_party_id' },
  { table: 'depreciation_schedule_version_part', column: 'owner_party_id' },
  { table: 'depreciation_asset_useful_life_release_value', column: 'owner_party_id' },
  { table: 'party_external_reference', column: 'party_id' },
  { table: 'audit_retention_hold', column: 'party_id' },
];

/** The reference of each role; OWNER only in a `VALID` Ownership (§26: a `VOID` one counts nowhere as an owner). */
const ROLE_REFERENCE: Readonly<Record<PartyRole, { readonly reference: PartyReference; readonly validOnly?: true }>> = {
  LENDER: { reference: { table: 'loan', column: 'lender_party_id' } },
  BORROWER: { reference: BORROWER_ARRAY },
  WEG_ADMINISTRATOR: { reference: { table: 'weg', column: 'administrator_party_id' } },
  OWNER: { reference: { table: 'ownership', column: 'owner_party_id' }, validOnly: true },
};

/**
 * `EXISTS` for one reference to the Party of the outer `party` row, in its Realm. The array is matched with `@>`, which
 * the GIN indexes `loan_borrowers_idx` and `loan_borrower_period_borrowers_idx` serve (`= ANY` would not).
 */
function exists(reference: PartyReference, validOnly = false): RawBuilder<boolean> {
  const r = (column: string) => sql.ref(`r.${column}`);
  const match = reference.array === true ? sql`${r(reference.column)} @> ARRAY[party.id]` : sql`${r(reference.column)} = party.id`;
  const status = validOnly ? sql` AND r.status = 'VALID'` : sql``;
  const own = sql<boolean>`EXISTS (SELECT 1 FROM ${sql.table(reference.table)} AS r WHERE ${match} AND r.mre_realm_id = party.mre_realm_id${status})`;
  if (reference.history === undefined) return own;
  // A period of any status (VALID or VOID), as `party_named_by_loan` (0100).
  const h = (column: string) => sql.ref(`h.${column}`);
  return sql<boolean>`(${own} OR EXISTS (SELECT 1 FROM ${sql.table(reference.history)} AS h WHERE ${h(reference.column)} @> ARRAY[party.id] AND h.mre_realm_id = party.mre_realm_id))`;
}

const roleColumn = (role: PartyRole) => `uses_${role.toLowerCase()}`;

/** The select expressions of `uses` for a query on `party` (unaliased): one flag per role, and `uses_in_use`. */
export function usesColumns() {
  return [
    ...PARTY_ROLES.map((role) => exists(ROLE_REFERENCE[role].reference, ROLE_REFERENCE[role].validOnly).as(roleColumn(role))),
    inUseExpression().as('uses_in_use'),
  ];
}

/** Whether any row of the Realm refers to the Party of the outer `party` row (§19.2 rule 1, `inUse`). */
export function inUseExpression(): RawBuilder<boolean> {
  return sql<boolean>`(${sql.join(
    PARTY_REFERENCES.map((reference) => exists(reference)),
    sql` OR `,
  )})`;
}

/** `uses` from a row read with `usesColumns()`. */
export function usesOf(row: Readonly<Record<string, unknown>>): PartyUses {
  const holds = Object.fromEntries(PARTY_ROLES.map((role) => [role, row[roleColumn(role)] === true])) as Record<PartyRole, boolean>;
  return partyUses(holds, row['uses_in_use'] === true);
}
