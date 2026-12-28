import type pg from 'pg';
import { expect } from 'vitest';

/**
 * VC-X-145, the pre-go-live alternative (Anweisung des Projektinhabers, 2026-12-26, C6 zu #629: „vorher nur die
 * Alternative: je Tabelle ein Test, der einen Datensatz mit allen Feldern schreibt und liest“). Test support only.
 *
 * One table at a time: records are written and read back through the table's repository; this then checks them
 * against the stored rows, column by column, with four guards:
 * - every column of the table (from `information_schema`, so a new column is caught) has a reader in the map;
 * - every column holds a value (not NULL) in at least one of the records, so a column the repository forgets to write
 *   is caught (the records together set every column, also the ones only one state fills, e.g. `voided_at`);
 * - every column with a reader equals what the repository read, so a column the repository forgets or swaps when it
 *   reads is caught;
 * - every `jsonb` column equals the value the test expects for it (`StoredRecord.jsonb`, written out in the stored
 *   form, independent of the repository), and the expected values together give every field inside it a value other
 *   than `null` at least once (an expected `null` states that the row stores NULL and gives no field a value):
 *   so a field inside the JSON that the repository forgets when it writes is caught (the third guard compares only the
 *   stored with the read value, and a field missing on both sides would pass it).
 * - (the fifth guard) every column equals the value the test wrote into it (`StoredRecord.expected`, written out from
 *   the test's input in the stored form, independent of the repository), unless the repository sets the column itself
 *   (a generated key, a timestamp, the version, a transaction id) and the table's `repositorySet` names the reason; a
 *   `jsonb` column is covered by the fourth guard. Every column is either expected in every record or named there, so
 *   no column skips it silently: a column the repository writes wrongly (a wrong value other than NULL, two columns
 *   swapped) is caught, which the third guard cannot see, since the repository reads the wrong value back as stored.
 * A column the domain object deliberately does not carry (bookkeeping such as `updated_at`) names its reason; it is
 * still checked by the second guard (and the fifth, unless the repository sets it).
 */
export type ColumnReader<R> = ((record: R) => unknown) | { readonly notRead: string };
export type ColumnMap<R> = Readonly<Record<string, ColumnReader<R>>>;
/** The columns the repository sets itself rather than from the test's input, each with the reason (the fifth guard). */
export type RepositorySet = Readonly<Record<string, string>>;

/** A record as the repository read it, and the stored row it came from. */
export interface StoredRecord<R> {
  readonly record: R;
  /** The row's key, column by column (compared as text); `{ id }` unless the table has another key. */
  readonly where: Readonly<Record<string, string>>;
  /**
   * The expected stored value of each `jsonb` column that holds a value in this row (the fourth guard); `null` states
   * that the row stores NULL in a nullable `jsonb` column (optional: a NULL without an entry is accepted too).
   */
  readonly jsonb?: Readonly<Record<string, unknown>>;
  /**
   * The fifth guard: the value the test wrote into each column, in the stored form (a date as `YYYY-MM-DD`, an amount
   * as its decimal text, a moment as a Date), taken from the test's input and not from the repository; every column
   * that is neither `jsonb` nor named in the table's `repositorySet` has an entry (`null` where the row stores NULL).
   */
  readonly expected: Readonly<Record<string, unknown>>;
  /**
   * Columns of this one row that the test did not write through a repository (a legacy row inserted by SQL as a
   * fixture), each with the reason; the fifth guard skips them in this row only. Use rarely.
   */
  readonly notWrittenHere?: Readonly<Record<string, string>>;
}

export const byId = <R extends { readonly id: string }>(record: R, expected: Readonly<Record<string, unknown>>): StoredRecord<R> => ({
  record,
  where: { id: record.id },
  expected,
});

/** The columns of `table` in the current schema, with their `data_type`. */
export async function tableColumns(pool: pg.Pool, table: string): Promise<ReadonlyMap<string, string>> {
  const { rows } = await pool.query<{ column_name: string; data_type: string }>(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return new Map(rows.map((r) => [r.column_name, r.data_type]));
}

export async function expectRoundTrip<R>(
  pool: pg.Pool,
  table: string,
  map: ColumnMap<R>,
  records: readonly StoredRecord<R>[],
  repositorySet: RepositorySet,
): Promise<void> {
  const columns = await tableColumns(pool, table);
  expect(columns.size, `${table}: the table exists`).toBeGreaterThan(0);
  expect(Object.keys(map).sort(), `${table}: every column has a reader (or the reason it is not read)`).toEqual([...columns.keys()].sort());
  expect(records.length, `${table}: at least one record`).toBeGreaterThan(0);
  expect(
    Object.keys(repositorySet).filter((c) => !columns.has(c) || columns.get(c) === 'jsonb'),
    `${table}: repositorySet names only columns of the table that are not jsonb`,
  ).toEqual([]);
  const writtenByTest = [...columns].filter(([c, type]) => type !== 'jsonb' && !(c in repositorySet)).map(([c]) => c);

  const written = new Set<string>();
  const jsonbColumns = [...columns].filter(([, type]) => type === 'jsonb').map(([column]) => column);
  const expectedPaths = new Map<string, Map<string, boolean>>(jsonbColumns.map((c) => [c, new Map<string, boolean>()]));
  for (const { record, where, jsonb = {}, expected, notWrittenHere = {} } of records) {
    const keys = Object.entries(where);
    const condition = keys.map(([column], i) => `"${column}"::text = $${i + 1}`).join(' AND ');
    const { rows } = await pool.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t WHERE ${condition}`,
      keys.map(([, value]) => value),
    );
    expect(rows, `${table}: exactly one row where ${JSON.stringify(where)}`).toHaveLength(1);
    const row = rows[0]!.row;
    // The fifth guard: every column the test wrote holds what it wrote.
    const checked = writtenByTest.filter((c) => !(c in notWrittenHere));
    expect(
      Object.keys(expected).filter((c) => !checked.includes(c)),
      `${table}: expected values only for columns the test writes (not jsonb, not in repositorySet or notWrittenHere)`,
    ).toEqual([]);
    expect(
      Object.keys(notWrittenHere).filter((c) => !writtenByTest.includes(c)),
      `${table}: notWrittenHere names only columns the fifth guard would check`,
    ).toEqual([]);
    expect(
      checked.filter((c) => !(c in expected)),
      `${table} ${JSON.stringify(where)}: columns with neither an expected value nor a reason in repositorySet (fifth guard)`,
    ).toEqual([]);
    for (const column of checked)
      expectSame(`${table}.${column} ${JSON.stringify(where)}: stored as the test wrote it (fifth guard)`, expected[column], row[column]);
    for (const [column, reader] of Object.entries(map)) {
      const stored = row[column];
      if (stored !== null && stored !== undefined) written.add(column);
      if (typeof reader === 'function') expectSame(`${table}.${column}`, reader(record), stored);
    }
    expect(
      Object.keys(jsonb).filter((c) => !jsonbColumns.includes(c)),
      `${table}: expected jsonb values only for jsonb columns`,
    ).toEqual([]);
    for (const column of jsonbColumns) {
      const stored = row[column] ?? null;
      if (stored === null && !(column in jsonb)) continue;
      expect(column in jsonb, `${table}.${column}: the test gives the expected stored value (fourth guard)`).toBe(true);
      expect(stored, `${table}.${column}: stored as the test expects (a field forgotten by the write?)`).toEqual(jsonb[column]);
      // An expected `null` states that this row stores NULL (a nullable column); it gives no field a value, and the
      // check below still needs another record whose expected value is not `null`.
      if (jsonb[column] !== null) fieldPaths(jsonb[column], '', expectedPaths.get(column)!);
    }
  }
  for (const [column, paths] of expectedPaths) {
    expect(paths.size, `${table}.${column}: some record expects a value`).toBeGreaterThan(0);
    expect(
      [...paths].filter(([, hasValue]) => !hasValue).map(([path]) => path),
      `${table}.${column}: fields the expected values never give a value (other than null)`,
    ).toEqual([]);
  }
  expect(
    [...columns.keys()].filter((c) => !written.has(c)),
    `${table}: columns no record holds a value in (forgotten by the repository's write?)`,
  ).toEqual([]);
}

/**
 * The field paths of a JSON value (array elements share one path, `lines[].closing.amount`), each with whether it holds
 * a value other than `null` somewhere.
 */
function fieldPaths(value: unknown, path: string, into: Map<string, boolean>): void {
  if (path !== '' && value !== null && typeof value === 'object') into.set(path, true);
  if (Array.isArray(value)) {
    for (const element of value) fieldPaths(element, `${path}[]`, into);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) fieldPaths(inner, path === '' ? key : `${path}.${key}`, into);
    return;
  }
  into.set(path, (into.get(path) ?? false) || (value !== null && value !== undefined));
}

/**
 * `to_jsonb` gives timestamps as ISO text with microseconds, dates as `YYYY-MM-DD`, numerics as JSON numbers, `jsonb`
 * and arrays as JSON. The repository's value is compared in that form: a Date by its instant (milliseconds, as `pg`
 * reads it), a number, bigint, Money amount or ExactDecimal by its numeric value, everything else as JSON.
 */
function expectSame(label: string, read: unknown, stored: unknown): void {
  if (read instanceof Date) {
    expect(typeof stored, label).toBe('string');
    expect(Math.floor(Date.parse(stored as string)), label).toBe(read.getTime());
    return;
  }
  if (typeof stored === 'number') {
    expect(read, label).not.toBeNull();
    expect(Number(String(read)), label).toBe(stored);
    return;
  }
  expect(read ?? null, label).toEqual(stored ?? null);
}
