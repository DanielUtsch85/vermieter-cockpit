import type { Insertable } from 'kysely';

/**
 * The values of an INSERT that name every column of `Table` except those in `Left` (#629, VC-X-145).
 *
 * Kysely lets an INSERT leave out every nullable or generated column, so a column added to the table and forgotten in
 * the INSERT would be written as NULL or its default without any error. Checking the values with
 * `satisfies EveryColumn<…>` turns that into a type error: a new column must be written or added to `Left`, the
 * columns the INSERT leaves to the database on purpose.
 */
export type EveryColumn<Table, Left extends keyof Table> = Required<Omit<Insertable<Table>, Left>> &
  Partial<Pick<Insertable<Table>, Left & keyof Insertable<Table>>>;
