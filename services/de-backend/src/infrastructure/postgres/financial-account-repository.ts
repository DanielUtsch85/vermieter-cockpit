import { sql, type Kysely, type Selectable } from 'kysely';
import {
  accountRefused,
  planClose,
  type AccountStatus,
  type AccountType,
  type CloseOutcome,
  type CreateOutcome,
  type FinancialAccount,
  type FinancialAccountFilter,
  type FinancialAccountId,
  type FinancialAccountPage,
  type FinancialAccountRepository,
  type NewFinancialAccount,
} from '../../domains/ledger/index.js';
import type { AuditActor, CurrencyCode } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { claimIdempotencyKey, recordIdempotentResult } from './idempotency.js';
import { type EveryColumn } from './every-column.js';
import type { Database, FinancialAccountTable } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'FinancialAccount';
const CREATE_SCOPE = 'financial-account.create';
const notFound = (financialAccountId: string) => accountRefused({ reason: 'FINANCIAL_ACCOUNT_NOT_FOUND', details: { financialAccountId } });

/**
 * Columns the INSERT of `create` leaves to the database: the generated ones, and `closed_at`, which the close writes.
 * Every other column must be written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type LeftToTheDatabase = 'id' | 'created_at' | 'updated_at' | 'version' | 'closed_at';

/** PostgreSQL implementation of the FinancialAccount persistence port. */
export class PostgresFinancialAccountRepository implements FinancialAccountRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(account: NewFinancialAccount, actor: AuditActor, idempotency?: { readonly key: string; readonly fingerprint: string }): Promise<CreateOutcome> {
    // READ COMMITTED explicitly: the idempotency claim relies on it (idempotency.ts).
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx) => {
        const keyed =
          idempotency === undefined
            ? undefined
            : {
                ref: { mreRealmId: account.mreRealmId, scope: CREATE_SCOPE, key: idempotency.key },
                fingerprint: idempotency.fingerprint,
              };
        if (keyed !== undefined) {
          const claim = await claimIdempotencyKey(trx, keyed.ref, keyed.fingerprint);
          if (claim.kind === 'CONFLICT') return accountRefused({ reason: 'IDEMPOTENCY_CONFLICT', details: {} });
          // The account as the first request created it, not as it is now (idempotency.ts).
          if (claim.kind === 'REPLAY') return { kind: 'REPLAYED', account: fromSnapshot(claim.result) };
        }

        const inserted = await trx
          .insertInto('financial_account')
          .values({
            mre_realm_id: account.mreRealmId,
            account_type: account.accountType,
            display_name: account.displayName,
            currency: account.currency,
            iban: account.iban,
            status: 'OPEN' satisfies AccountStatus,
            created_by: actor.actorId,
          } satisfies EveryColumn<FinancialAccountTable, LeftToTheDatabase>)
          .returningAll()
          .executeTakeFirstOrThrow();
        const created = toFinancialAccount(inserted);
        if (keyed !== undefined) await recordIdempotentResult(trx, keyed.ref, inserted.id, toSnapshot(created));
        await writeAudit(trx, { type: ENTITY_TYPE, id: inserted.id }, 'CREATED', actor, {
          newVersion: inserted.version,
          metadata: { accountType: inserted.account_type, currency: inserted.currency },
        });
        return { kind: 'CREATED', account: created };
      });
  }

  async findById(id: string, mreRealmId: string): Promise<FinancialAccount | undefined> {
    if (!UUID.test(id)) return undefined;
    const row = await this.db.selectFrom('financial_account').selectAll().where('id', '=', id).where('mre_realm_id', '=', mreRealmId).executeTakeFirst();
    return row === undefined ? undefined : toFinancialAccount(row);
  }

  async list(mreRealmId: string, filter: FinancialAccountFilter, page: { readonly page: number; readonly pageSize: number }): Promise<FinancialAccountPage> {
    const filtered = (trx: Kysely<Database>) => {
      let query = trx.selectFrom('financial_account').where('mre_realm_id', '=', mreRealmId);
      if (filter.statuses !== undefined) query = query.where('status', 'in', filter.statuses);
      if (filter.accountTypes !== undefined) query = query.where('account_type', 'in', filter.accountTypes);
      return query;
    };
    // Count and page in one snapshot, so `total` and `items` agree.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute(async (trx) => {
        const { n } = await filtered(trx)
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .executeTakeFirstOrThrow();
        const rows = await filtered(trx)
          .selectAll()
          .orderBy(sql`lower(display_name)`)
          .orderBy('created_at')
          .orderBy('id')
          .limit(page.pageSize)
          .offset((page.page - 1) * page.pageSize)
          .execute();
        return { items: rows.map(toFinancialAccount), page: page.page, pageSize: page.pageSize, total: Number(n) };
      });
  }

  async close(id: FinancialAccountId, mreRealmId: string, at: Date, actor: AuditActor): Promise<CloseOutcome> {
    if (!UUID.test(id)) return notFound(id);
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<CloseOutcome> => {
        const row = await trx
          .selectFrom('financial_account')
          .selectAll()
          .where('id', '=', id)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        // Returned, not thrown: the transaction commits without writing, as before (VC-X-142).
        if (row === undefined) return notFound(id);

        const current = toFinancialAccount(row);
        const { next, changed } = planClose(current, at);
        if (!changed) return { kind: 'CLOSED', account: current };
        const updated = await trx
          .updateTable('financial_account')
          .set({ status: next.status, closed_at: next.closedAt, version: next.version, updated_at: at })
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirstOrThrow();
        await writeAudit(trx, { type: ENTITY_TYPE, id }, 'CLOSED', actor, {
          previousVersion: current.version,
          newVersion: next.version,
          metadata: {},
        });
        return { kind: 'CLOSED', account: toFinancialAccount(updated) };
      });
  }
}

export function toFinancialAccount(row: Selectable<FinancialAccountTable>): FinancialAccount {
  return {
    id: row.id as FinancialAccountId,
    mreRealmId: row.mre_realm_id,
    accountType: row.account_type as AccountType,
    displayName: row.display_name,
    currency: row.currency as CurrencyCode,
    iban: row.iban,
    status: row.status as AccountStatus,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    version: row.version,
  };
}

/** The created account as JSON for the idempotency store; dates as ISO strings. */
interface AccountSnapshot {
  readonly id: string;
  readonly mreRealmId: string;
  readonly accountType: string;
  readonly displayName: string;
  readonly currency: string;
  readonly iban: string | null;
  readonly status: string;
  readonly createdAt: string;
  readonly closedAt: string | null;
  readonly version: number;
}

function toSnapshot(account: FinancialAccount): AccountSnapshot {
  return { ...account, createdAt: account.createdAt.toISOString(), closedAt: account.closedAt?.toISOString() ?? null };
}

/** Written by toSnapshot in the same codebase, so its shape is trusted. */
function fromSnapshot(result: unknown): FinancialAccount {
  const snapshot = result as AccountSnapshot;
  return {
    id: snapshot.id as FinancialAccountId,
    mreRealmId: snapshot.mreRealmId,
    accountType: snapshot.accountType as AccountType,
    displayName: snapshot.displayName,
    currency: snapshot.currency as CurrencyCode,
    iban: snapshot.iban,
    status: snapshot.status as AccountStatus,
    createdAt: new Date(snapshot.createdAt),
    closedAt: snapshot.closedAt === null ? null : new Date(snapshot.closedAt),
    version: snapshot.version,
  };
}
