/** A connection or pool that runs one parameterised statement (`pg.Pool`, `pg.Client`, `pg.PoolClient`). */
interface Queryable {
  query(text: string, values: readonly unknown[]): Promise<unknown>;
}

/**
 * §58ZA (VC-X-134), test support only: a `VALID` statement with one FULL_RENT period over the whole of each year, for
 * the database and end-to-end tests written before §58ZA that assert `final` or a year's flags. Without a statement
 * every year is provisional (`USE_STATUS_MISSING`, open); with this one no use flag is raised and no figure changes.
 *
 * Written by SQL in one statement (the period in its statement's transaction, as 0098's guard requires) and without an
 * AuditRecord, so that no `ATTRIBUTION_INPUT_CHANGED` follows from the moment the test runs (a statement recorded
 * after its year's end would raise one, decided question 11). A PropertyReference unknown in the Realm gets none (a
 * test's read of another Realm); `null` for the PropertyReference's own Realm. The statement itself passes every guard of 0098; the
 * route and the repository are tested in `use-statement-repository.test.ts` and `api/use-statements.test.ts`.
 */
export async function insertFullRentYears(db: Queryable, mreRealmId: string | null, propertyReferenceId: string, years: readonly number[]): Promise<void> {
  for (const year of years) {
    await db.query(
      `WITH s AS (
         INSERT INTO use_statement (mre_realm_id, property_reference_id, tax_year, status, created_by)
         SELECT mre_realm_id, id, $3, 'VALID', 'test-support' FROM property_reference WHERE ($1::text IS NULL OR mre_realm_id = $1) AND id::text = $2
         RETURNING id, mre_realm_id
       )
       INSERT INTO use_statement_period (statement_id, mre_realm_id, position, period_from, period_until, use)
       SELECT id, mre_realm_id, 0, make_date($3, 1, 1), make_date($3, 12, 31), 'FULL_RENT' FROM s`,
      [mreRealmId, propertyReferenceId, year],
    );
  }
}

/**
 * `insertFullRentYears` once per PropertyReference and year, for a test's view helper: the first read of a year writes
 * its statement, later reads find it (one `VALID` per year, 0098). `db` is read on each call (a test context's pool is
 * set in `beforeAll`).
 */
export function fullRentOnce(db: () => Queryable, mreRealmId: string): (propertyReferenceId: string, year: number) => Promise<void> {
  const done = new Set<string>();
  return async (propertyReferenceId, year) => {
    const key = `${propertyReferenceId}/${year}`;
    if (done.has(key)) return;
    done.add(key);
    await insertFullRentYears(db(), mreRealmId, propertyReferenceId, [year]);
  };
}
