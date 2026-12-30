import { sql, type Kysely, type Selectable, type Transaction } from 'kysely';
import {
  AUDIT_CONTACT_YEARS,
  AUDIT_MARKER,
  AUDIT_PSEUDONYMISABLE_ACTION,
  AUDIT_PSEUDONYMISABLE_ENTITY_TYPES,
  AUDIT_VALUES_ERASED_ACTION,
  auditClassDueFrom,
  auditRetentionCutoff,
  eraseAuditMetadata,
  isAuditContactDue,
  type AuditValueClass,
  type PseudonymisedMetadata,
} from '../../domains/audit/index.js';
import type { CleanupTimers } from './idempotency-retention.js';
import { type AuditRecordLeftToTheDatabase } from './audit.js';
import { type EveryColumn } from './every-column.js';
import type { AuditRecordTable, Database } from './schema.js';

/**
 * VC-X-24 (api/audit.md §58U; Entscheidung des Projektinhabers, 2026-11-06) as amended by Part 2 (§58U Amendment of
 * 2026-12-27, G7; Entscheidung des Projektinhabers, 2026-12-27, Abend): the personal values in the history of an
 * `AMENDED` Party record are erased, each replaced by the marker `[entfernt:v1]`; the record stays. Two classes, each
 * written once (migration 0091):
 * - `CONTACT` (e-mail, phone) two calendar years after the change, in Europe/Berlin; holds do not delay it;
 * - `IDENTITY` (names, registration number) from `01.01.(Y + 11)`, unless an unreleased hold covers the record's Party
 *   and creation year `Y` (`audit_retention_hold`).
 * The job runs once on start, before the server listens, and once a day (`main.ts`, as VC-X-12); the erasure procedure
 * (`audit-erasure.ts`) uses the same write. The replacement counts as a deletion of the replaced content (rule 8).
 *
 * Each batch is one transaction: the due records of a class are locked `FOR UPDATE SKIP LOCKED` (a second run at the
 * same time takes other records or none; the row lock re-reads the class's column, so a class is never replaced twice,
 * and 0091's guard refuses a second write anyway), each gets its markers and its column, and one `AUDIT_VALUES_ERASED`
 * record on the same entity documents it. A record without a value of a class is left unchanged for that class. The job
 * needs no Realm: the marker is the same in every Realm, and the record keeps its entity, so the documenting record
 * belongs to the entity's Realm as the original does. The contact values go first, so a record never has its names
 * erased before its contact values.
 */
export const AUDIT_PSEUDONYMISATION_BATCH = 500;
export const AUDIT_PSEUDONYMISATION_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AUDIT_RETENTION_ACTOR = 'audit-retention';

export type PseudonymisationBasis = 'RETENTION_EXPIRED' | 'ERASURE_REQUEST';

/** The record as the retention pass selects it; derived from the table, so the two cannot drift apart (#629, VC-X-145). */
export type AuditRecordRow = Readonly<Pick<Selectable<AuditRecordTable>, 'id' | 'entity_type' | 'entity_id' | 'occurred_at' | 'metadata'>>;

const COLUMN = { CONTACT: 'contact_erased_at', IDENTITY: 'identity_erased_at' } as const satisfies Record<AuditValueClass, string>;

/**
 * Erases the values of one class of one locked record and writes its `AUDIT_VALUES_ERASED` record; answers the new
 * metadata and the replaced paths, or `undefined` when the record holds none of the class (then nothing is written). `dueSince` is the instant the
 * class became due, or `now` when a request erases it earlier (rule 6).
 */
export async function eraseAuditRecordClass(
  trx: Transaction<Database>,
  row: AuditRecordRow,
  valueClass: AuditValueClass,
  now: Date,
  basis: PseudonymisationBasis,
): Promise<PseudonymisedMetadata | undefined> {
  const replaced = eraseAuditMetadata(row.entity_type, valueClass, row.metadata);
  if (replaced === undefined) return undefined;
  const column = COLUMN[valueClass];
  const updated = await trx
    .updateTable('audit_record')
    .set({ metadata: JSON.stringify(replaced.metadata), [column]: now })
    .where('id', '=', row.id)
    .where(column, 'is', null)
    .executeTakeFirst();
  if (Number(updated.numUpdatedRows) !== 1) return undefined;
  const due = auditClassDueFrom(valueClass, row.occurred_at);
  await trx
    .insertInto('audit_record')
    .values({
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      action: AUDIT_VALUES_ERASED_ACTION,
      actor_type: 'SYSTEM',
      actor_id: AUDIT_RETENTION_ACTOR,
      previous_version: null,
      new_version: null,
      metadata: JSON.stringify({
        auditRecordId: row.id,
        class: valueClass,
        paths: replaced.paths,
        marker: AUDIT_MARKER,
        basis,
        dueSince: (due.getTime() <= now.getTime() ? due : now).toISOString(),
      }),
    } satisfies EveryColumn<AuditRecordTable, AuditRecordLeftToTheDatabase>)
    .execute();
  return replaced;
}

/** The Berlin creation year of `occurred_at`, as SQL (the hold's year). */
export const creationYearSql = sql<number>`EXTRACT(YEAR FROM occurred_at AT TIME ZONE 'Europe/Berlin')::int`;

/** An unreleased hold on the record's Party and creation year (`audit_record` has no Realm; the Party id is unique). */
const heldSql = sql<boolean>`EXISTS (SELECT 1 FROM audit_retention_hold h
  WHERE h.released_at IS NULL AND h.party_id::text = audit_record.entity_id AND h.year = ${creationYearSql})`;

export interface AuditErasureRun {
  /** The value sets erased: one per record and class. */
  readonly erased: number;
  readonly contact: number;
  readonly identity: number;
  /** The unreleased holds at the run. */
  readonly holds: number;
}

async function eraseDueClass(db: Kysely<Database>, valueClass: AuditValueClass, now: Date, batchSize: number): Promise<number> {
  const column = COLUMN[valueClass];
  // CONTACT: a coarse bound for the index (two years less two days covers 29 February and the daylight-saving hour); the
  // exact Berlin rule decides per record. IDENTITY: the exact cutoff, and no unreleased hold.
  const bound = new Date(now.getTime());
  bound.setUTCFullYear(bound.getUTCFullYear() - AUDIT_CONTACT_YEARS);
  bound.setUTCDate(bound.getUTCDate() + 2);
  const cutoff = valueClass === 'CONTACT' ? bound : auditRetentionCutoff(now);
  let after: string | undefined;
  let total = 0;
  for (;;) {
    const { selected, last, erased } = await db.transaction().execute(async (trx) => {
      const rows = await trx
        .selectFrom('audit_record')
        .select(['id', 'entity_type', 'entity_id', 'occurred_at', 'metadata'])
        .where('action', '=', AUDIT_PSEUDONYMISABLE_ACTION)
        .where(column, 'is', null)
        .where('entity_type', 'in', AUDIT_PSEUDONYMISABLE_ENTITY_TYPES)
        .where('occurred_at', '<', cutoff)
        .$if(valueClass === 'IDENTITY', (qb) => qb.where(sql<boolean>`NOT ${heldSql}`))
        .$if(after !== undefined, (qb) => qb.where(sql<boolean>`id > ${after}::uuid`))
        .orderBy('id')
        .limit(batchSize)
        .forUpdate()
        .skipLocked()
        .execute();
      let count = 0;
      for (const row of rows) {
        if (valueClass === 'CONTACT' && !isAuditContactDue(row.occurred_at, now)) continue;
        if ((await eraseAuditRecordClass(trx, row, valueClass, now, 'RETENTION_EXPIRED')) !== undefined) count += 1;
      }
      return { selected: rows.length, last: rows.at(-1)?.id, erased: count };
    });
    total += erased;
    if (selected < batchSize || last === undefined) return total;
    after = last;
  }
}

/**
 * Erases every due value set: first the contact values (two years from the change), then the identity values (created
 * before `auditRetentionCutoff(now)`, no unreleased hold), in batches of `batchSize`, one transaction each, in `id`
 * order; answers the counts and the number of unreleased holds.
 */
export async function pseudonymiseDueAuditRecords(db: Kysely<Database>, now: Date, options: { readonly batchSize?: number } = {}): Promise<AuditErasureRun> {
  const batchSize = options.batchSize ?? AUDIT_PSEUDONYMISATION_BATCH;
  const contact = await eraseDueClass(db, 'CONTACT', now, batchSize);
  const identity = await eraseDueClass(db, 'IDENTITY', now, batchSize);
  const held = await db
    .selectFrom('audit_retention_hold')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('released_at', 'is', null)
    .executeTakeFirstOrThrow();
  return { erased: contact + identity, contact, identity, holds: Number(held.n) };
}

/** The log line of a run (rule 8): the value sets erased and the unreleased holds. */
export function pseudonymisationLogLine(run: Pick<AuditErasureRun, 'erased' | 'holds'>): string {
  return `audit erasure: ${run.erased} value set(s) erased (contact 2 years, identity 10 years, ${run.holds} hold(s))`;
}

export interface AuditPseudonymisation {
  /** The run on start; settles after its log line, never rejects (a failure is logged). */
  readonly firstRun: Promise<void>;
  /** Clears the daily interval (on shutdown). */
  stop(): void;
}

const nodeTimers: CleanupTimers<NodeJS.Timeout> = {
  setInterval: (run, ms) => setInterval(run, ms),
  clearInterval: (handle) => clearInterval(handle),
};

/**
 * Runs `pseudonymise` once now and then once a day; the interval is `unref()`'d and `stop()` clears it. Each run logs one
 * line with the counts; a failed run logs the error and does not stop the start, the next run tries again.
 */
export function startAuditPseudonymisation<H extends { unref(): unknown } = NodeJS.Timeout>(deps: {
  readonly pseudonymise: (now: Date) => Promise<Pick<AuditErasureRun, 'erased' | 'holds'>>;
  readonly log: (line: string) => void;
  readonly logError: (line: string) => void;
  readonly now?: () => Date;
  readonly timers?: CleanupTimers<H>;
}): AuditPseudonymisation {
  const now = deps.now ?? (() => new Date());
  const timers = deps.timers ?? (nodeTimers as unknown as CleanupTimers<H>);
  const run = async (): Promise<void> => {
    const at = now();
    try {
      deps.log(pseudonymisationLogLine(await deps.pseudonymise(at)));
    } catch (error) {
      deps.logError(`audit erasure failed: ${String(error)}`);
    }
  };
  const firstRun = run();
  const handle = timers.setInterval(() => void run(), AUDIT_PSEUDONYMISATION_INTERVAL_MS);
  handle.unref();
  return { firstRun, stop: () => timers.clearInterval(handle) };
}
