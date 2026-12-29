import { sql, type Kysely, type Transaction } from 'kysely';
import {
  RENT_NOTICE_SEND_SCOPE,
  type RentNoticeClaim,
  type RentNoticeSendRequest,
  type RentNoticeSendResult,
  type RentNoticeSendStore,
} from '../../domains/rent-reconciliation/index.js';
import type { AuditActor } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { type EveryColumn } from './every-column.js';
import { IDEMPOTENCY_RETENTION_MS } from './idempotency-retention.js';
import type { Database, IdempotencyKeyTable } from './schema.js';

/**
 * PostgreSQL side of `POST /mre-rent-notices/send` (api-design.md §37.12 rule 4). The idempotency row of the key **is**
 * the claim: inserted with `result` `NULL` before any MRE call, its `created_at` starts the lease (the table of migration
 * 0004 as it is; no migration). The table has no unique index on the fingerprint, so the claim transaction first takes
 * `pg_advisory_xact_lock` on (Realm, scope, fingerprint): for every request with the same notice, the check for a live
 * claim and the insert are one step. The lock ends with the short transaction, never held during an MRE call. All on the
 * database's clock (`now()`).
 */
/**
 * Columns the INSERT of a claim leaves to the database: the generated `created_at` (it starts the lease), and `result`,
 * which `record` writes. Every other column must be written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type ClaimLeftToTheDatabase = 'created_at' | 'result';

export class PostgresRentNoticeSendStore implements RentNoticeSendStore {
  constructor(private readonly db: Kysely<Database>) {}

  async claim(input: Parameters<RentNoticeSendStore['claim']>[0]): Promise<RentNoticeClaim> {
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`${input.mreRealmId}|${RENT_NOTICE_SEND_SCOPE}|${input.fingerprint}`}, 0))`.execute(trx);
        // VC-X-12: a key older than the retention is a new request (as `claimIdempotencyKey`).
        await trx
          .deleteFrom('idempotency_key')
          .where('mre_realm_id', '=', input.mreRealmId)
          .where('scope', '=', RENT_NOTICE_SEND_SCOPE)
          .where('key', '=', input.key)
          .where('created_at', '<=', sql<Date>`now() - make_interval(secs => ${IDEMPOTENCY_RETENTION_MS / 1000}::double precision)`)
          .execute();

        const own = await this.ownRow(trx, input.mreRealmId, input.key, input.leaseMs);
        if (own !== undefined) return this.decide(trx, own, input);

        // Another key of the same notice with a live claim: two dialogs cannot send it at the same moment.
        const live = await trx
          .selectFrom('idempotency_key')
          .select('key')
          .where('mre_realm_id', '=', input.mreRealmId)
          .where('scope', '=', RENT_NOTICE_SEND_SCOPE)
          .where('request_fingerprint', '=', input.fingerprint)
          .where('result', 'is', null)
          .where('created_at', '>', sql<Date>`now() - make_interval(secs => ${input.leaseMs / 1000}::double precision)`)
          .executeTakeFirst();
        if (live !== undefined) return { kind: 'IN_PROGRESS' };

        const inserted = await trx
          .insertInto('idempotency_key')
          .values({
            mre_realm_id: input.mreRealmId,
            scope: RENT_NOTICE_SEND_SCOPE,
            key: input.key,
            request_fingerprint: input.fingerprint,
            resource_id: input.request.mreTenantId,
          } satisfies EveryColumn<IdempotencyKeyTable, ClaimLeftToTheDatabase>)
          .onConflict((oc) => oc.columns(['mre_realm_id', 'scope', 'key']).doNothing())
          .returning('key')
          .executeTakeFirst();
        if (inserted !== undefined) return { kind: 'CLAIMED' };
        // The same key with another body, claimed under another fingerprint's lock a moment ago: decide on its row.
        const raced = await this.ownRow(trx, input.mreRealmId, input.key, input.leaseMs);
        if (raced === undefined) throw new Error('idempotency key vanished during its claim');
        return this.decide(trx, raced, input);
      });
  }

  async record(input: Parameters<RentNoticeSendStore['record']>[0]): Promise<'RECORDED' | 'LATE'> {
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const written = await trx
          .updateTable('idempotency_key')
          .set({ result: JSON.stringify(input.result) })
          .where('mre_realm_id', '=', input.mreRealmId)
          .where('scope', '=', RENT_NOTICE_SEND_SCOPE)
          .where('key', '=', input.key)
          .where('result', 'is', null)
          .returning('key')
          .executeTakeFirst();
        const late = written === undefined;
        await audit(trx, input.mreRealmId, input.request, input.result, input.actor, late);
        return late ? 'LATE' : 'RECORDED';
      });
  }

  async release(input: { readonly mreRealmId: string; readonly key: string }): Promise<void> {
    await this.db
      .deleteFrom('idempotency_key')
      .where('mre_realm_id', '=', input.mreRealmId)
      .where('scope', '=', RENT_NOTICE_SEND_SCOPE)
      .where('key', '=', input.key)
      .where('result', 'is', null)
      .execute();
  }

  private keyRows(trx: Transaction<Database>, mreRealmId: string, key: string) {
    return trx.selectFrom('idempotency_key').where('mre_realm_id', '=', mreRealmId).where('scope', '=', RENT_NOTICE_SEND_SCOPE).where('key', '=', key);
  }

  private ownRow(trx: Transaction<Database>, mreRealmId: string, key: string, leaseMs: number) {
    return this.keyRows(trx, mreRealmId, key)
      .select(['request_fingerprint', 'result'])
      .select(sql<boolean>`created_at > now() - make_interval(secs => ${leaseMs / 1000}::double precision)`.as('live'))
      .forUpdate()
      .executeTakeFirst();
  }

  private async decide(
    trx: Transaction<Database>,
    row: { readonly request_fingerprint: string; readonly result: unknown; readonly live: boolean },
    input: Parameters<RentNoticeSendStore['claim']>[0],
  ): Promise<RentNoticeClaim> {
    if (row.request_fingerprint !== input.fingerprint) return { kind: 'CONFLICT' };
    if (row.result !== null) return { kind: 'REPLAY', result: row.result as RentNoticeSendResult };
    if (row.live) return { kind: 'IN_PROGRESS' };
    // The claim expired without a result: the first request died between POST /emails and its record, or is late. It is
    // never sent again: UNKNOWN is recorded and answered, and a later replay answers the same.
    await trx
      .updateTable('idempotency_key')
      .set({ result: JSON.stringify(input.unknown) })
      .where('mre_realm_id', '=', input.mreRealmId)
      .where('scope', '=', RENT_NOTICE_SEND_SCOPE)
      .where('key', '=', input.key)
      .execute();
    await audit(trx, input.mreRealmId, input.request, input.unknown, input.actor, false);
    return { kind: 'EXPIRED', result: input.unknown };
  }
}

/** Rule 4's AuditRecord: the MRE Tenant id, term, document and outcome only; no name, no address, no e-mail. */
async function audit(
  trx: Transaction<Database>,
  mreRealmId: string,
  request: RentNoticeSendRequest,
  result: RentNoticeSendResult,
  actor: AuditActor,
  lateResult: boolean,
): Promise<void> {
  await writeAudit(trx, { type: 'MreRentNotice', id: request.mreTenantId }, 'SEND', actor, {
    metadata: {
      mreRealmId,
      mreTenantId: request.mreTenantId,
      term: request.term,
      document: request.document,
      outcome: result.kind === 'ANSWER' ? result.answer.outcome : 'MRE_SEND_FAILED',
      ...(lateResult ? { lateResult: true } : {}),
    },
  });
}
