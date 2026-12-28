import type pg from 'pg';
import { expect } from 'vitest';

/**
 * VC-X-145, the pre-go-live alternative (Anweisung des Projektinhabers, 2026-12-26, C6 zu #629: „vorher nur die
 * Alternative: je Tabelle ein Test, der einen Datensatz mit allen Feldern schreibt und liest“). Test support only.
 *
 * One table at a time: records are written and read back through the table's repository; this then checks them
 * against the stored rows, column by column, with three guards:
 * - every column of the table (from `information_schema`, so a new column is caught) has a reader in the map;
 * - every column holds a value (not NULL) in at least one of the records, so a column the repository forgets to write
 *   is caught (the records together set every column, also the ones only one state fills, e.g. `voided_at`);
 * - every column with a reader equals what the repository read, so a column the repository forgets or swaps when it
 *   reads is caught.
 * A column the domain object deliberately does not carry (bookkeeping such as `updated_at`) names its reason; it is
 * still checked by the second guard.
 */
export type ColumnReader<R> = ((record: R) => unknown) | { readonly notRead: string };
export type ColumnMap<R> = Readonly<Record<string, ColumnReader<R>>>;

/** A record as the repository read it, and the stored row it came from. */
export interface StoredRecord<R> {
  readonly record: R;
  /** The row's key, column by column (compared as text); `{ id }` unless the table has another key. */
  readonly where: Readonly<Record<string, string>>;
}

export const byId = <R extends { readonly id: string }>(record: R): StoredRecord<R> => ({ record, where: { id: record.id } });

/** The columns of `table` in the current schema, with their `data_type`. */
export async function tableColumns(pool: pg.Pool, table: string): Promise<ReadonlyMap<string, string>> {
  const { rows } = await pool.query<{ column_name: string; data_type: string }>(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return new Map(rows.map((r) => [r.column_name, r.data_type]));
}

export async function expectRoundTrip<R>(pool: pg.Pool, table: string, map: ColumnMap<R>, records: readonly StoredRecord<R>[]): Promise<void> {
  const columns = await tableColumns(pool, table);
  expect(columns.size, `${table}: the table exists`).toBeGreaterThan(0);
  expect(Object.keys(map).sort(), `${table}: every column has a reader (or the reason it is not read)`).toEqual([...columns.keys()].sort());
  expect(records.length, `${table}: at least one record`).toBeGreaterThan(0);

  const written = new Set<string>();
  for (const { record, where } of records) {
    const keys = Object.entries(where);
    const condition = keys.map(([column], i) => `"${column}"::text = $${i + 1}`).join(' AND ');
    const { rows } = await pool.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t WHERE ${condition}`,
      keys.map(([, value]) => value),
    );
    expect(rows, `${table}: exactly one row where ${JSON.stringify(where)}`).toHaveLength(1);
    const row = rows[0]!.row;
    for (const [column, reader] of Object.entries(map)) {
      const stored = row[column];
      if (stored !== null && stored !== undefined) written.add(column);
      if (typeof reader === 'function') expectSame(`${table}.${column}`, reader(record), stored);
    }
  }
  expect(
    [...columns.keys()].filter((c) => !written.has(c)),
    `${table}: columns no record holds a value in (forgotten by the repository's write?)`,
  ).toEqual([]);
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
