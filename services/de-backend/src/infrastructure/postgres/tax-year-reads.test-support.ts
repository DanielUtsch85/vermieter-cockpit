import { Kysely, PostgresDialect, type PostgresPool, type PostgresPoolClient } from 'kysely';
import type pg from 'pg';
import type { TaxYearRead } from '../../domains/taxation/index.js';
import type { Database } from './schema.js';
import { readTaxYear } from './tax-year-reads.js';

/**
 * The first statement of the AfA adapter (`taxYearDepreciationIn`, step 1): the `ACTIVE` assets of the PropertyReference.
 * `readTaxYear` sends it right after the view's own reads, in the same transaction (§58C, P8-D14).
 */
const ADAPTER_FIRST_STATEMENT = /^select "id", "asset_type" from "depreciation_asset" /;

/**
 * VC-X-143 step 2: the one-snapshot tests' seam, outside the production interface. `readTaxYear` over `pool`, held
 * before the AfA adapter's first statement, i.e. between the view's own reads and the adapter's, while `hold` runs
 * (it commits on other connections); the read then goes on in its transaction. The seam sits on the connection, so no
 * SQL, transaction or lock order of the read changes. Throws if the read never reached the adapter.
 */
export async function readTaxYearHeld(
  pool: pg.Pool,
  hold: () => Promise<void>,
  ...args: Parameters<typeof readTaxYear> extends [unknown, ...infer Rest] ? Rest : never
): Promise<TaxYearRead | undefined> {
  let pending: (() => Promise<void>) | undefined = hold;
  const held: PostgresPool = {
    options: pool.options,
    end: async () => {},
    connect: async () => {
      const client = await pool.connect();
      const wrapped = {
        processID: (client as unknown as { processID?: number }).processID,
        query: async (...q: [string, readonly unknown[]]) => {
          const run = pending;
          if (run !== undefined && typeof q[0] === 'string' && ADAPTER_FIRST_STATEMENT.test(q[0])) {
            pending = undefined;
            await run();
          }
          return client.query(...(q as [string, unknown[]]));
        },
        release: (destroy?: boolean) => client.release(destroy),
      };
      return wrapped as unknown as PostgresPoolClient;
    },
  };
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool: held }) });
  try {
    const read = await readTaxYear(db, ...args);
    if (pending !== undefined) throw new Error('the read never reached the AfA adapter');
    return read;
  } finally {
    await db.destroy();
  }
}
