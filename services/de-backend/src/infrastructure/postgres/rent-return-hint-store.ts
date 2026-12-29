import { sql, type Kysely, type Transaction } from 'kysely';
import {
  RENT_CATEGORIES,
  RETURN_WINDOW_DAYS,
  acknowledgementKey,
  returnHintsOf,
  type AcknowledgeReturnOutcome,
  type MatchedInflow,
  type RentReturn,
  type RentReturnHints,
  type ReturnHint,
} from '../../domains/rent-reconciliation/index.js';
import { addDays, type AuditActor, type BusinessDate } from '../../shared/index.js';
import { writeAudit } from './audit.js';
import { type EveryColumn } from './every-column.js';
import { fromNumericAmount } from './money-column.js';
import type { Database, RentReturnAcknowledgementTable } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = 'RentPaymentReconciliation';
/**
 * Columns the INSERT of an acknowledgement leaves to the database: the generated `id` and `acknowledged_at` (the time of
 * the INSERT). Every other column must be written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type AcknowledgementLeftToTheDatabase = 'id' | 'acknowledged_at';
const RENT_CODES = () => sql.join(RENT_CATEGORIES.map((c) => sql`${c}`));
/** §37.1's "counted": `CONFIRMED` or `RECONCILED`, not a reversal (a corrected Transaction is `CORRECTED`). */
const COUNTED = sql`t.status IN ('CONFIRMED', 'RECONCILED') AND t.correction_role IS DISTINCT FROM 'REVERSAL'`;

type Db = Kysely<Database> | Transaction<Database>;

/**
 * §37.15 rules 1–3: the hints of the named reconciliations of the Realm, computed from the database as it stands in
 * the caller's snapshot. Three reads: the targets (`CONFIRMED`, counted inflow with an IBAN), the returns that could
 * reach them (counted `OUTFLOW` with a rent split, the same IBAN, within 60 days after a target), and every matched
 * inflow those returns could pick instead (rule 2's „the newest“ is chosen among all of them, not only the targets).
 */
async function hintsIn(db: Db, mreRealmId: string, reconciliationIds: readonly string[]): Promise<ReadonlyMap<string, ReturnHint>> {
  const ids = reconciliationIds.filter((id) => UUID.test(id));
  if (ids.length === 0) return new Map();
  const targets = await sql<{ iban: string; booking_date: string }>`
    SELECT DISTINCT t.counterparty_iban_raw AS iban, to_char(t.booking_date, 'YYYY-MM-DD') AS booking_date
    FROM rent_payment_reconciliation r JOIN ledger_transaction t ON t.id = r.transaction_id AND t.mre_realm_id = r.mre_realm_id
    WHERE r.mre_realm_id = ${mreRealmId} AND r.id IN (${sql.join(ids)}) AND r.status = 'CONFIRMED'
      AND t.direction = 'INFLOW' AND ${COUNTED} AND t.counterparty_iban_raw IS NOT NULL`.execute(db);
  if (targets.rows.length === 0) return new Map();
  const ibans = [...new Set(targets.rows.map((r) => r.iban))];
  const dates = targets.rows.map((r) => r.booking_date).sort();
  const returns = await sql<{ id: string; booking_date: string; amount: string; currency: string; iban: string }>`
    SELECT t.id, to_char(t.booking_date, 'YYYY-MM-DD') AS booking_date, t.amount::text AS amount, t.currency, t.counterparty_iban_raw AS iban
    FROM ledger_transaction t
    WHERE t.mre_realm_id = ${mreRealmId} AND t.direction = 'OUTFLOW' AND ${COUNTED}
      AND t.counterparty_iban_raw IN (${sql.join(ibans)})
      AND t.booking_date BETWEEN ${dates[0]} AND ${addDays(dates[dates.length - 1] as BusinessDate, RETURN_WINDOW_DAYS)}
      AND EXISTS (SELECT 1 FROM transaction_split s JOIN financial_category c ON c.id = s.financial_category_id
        WHERE s.transaction_id = t.id AND c.code IN (${RENT_CODES()}))`.execute(db);
  if (returns.rows.length === 0) return new Map();
  const rentReturns: RentReturn[] = returns.rows.map((r) => ({
    transactionId: r.id,
    bookingDate: r.booking_date as BusinessDate,
    amount: fromNumericAmount(r.amount, r.currency),
    counterpartyIban: r.iban,
  }));
  const returnDates = rentReturns.map((r) => r.bookingDate).sort();
  const inflows = await sql<{ id: string; booking_date: string; amount: string; currency: string; iban: string; reconciliation_ids: string[] }>`
    SELECT t.id, to_char(t.booking_date, 'YYYY-MM-DD') AS booking_date, t.amount::text AS amount, t.currency, t.counterparty_iban_raw AS iban,
      array_agg(r.id::text ORDER BY r.id) AS reconciliation_ids
    FROM ledger_transaction t JOIN rent_payment_reconciliation r ON r.transaction_id = t.id AND r.mre_realm_id = t.mre_realm_id AND r.status = 'CONFIRMED'
    WHERE t.mre_realm_id = ${mreRealmId} AND t.direction = 'INFLOW' AND ${COUNTED}
      AND t.counterparty_iban_raw IN (${sql.join([...new Set(rentReturns.map((r) => r.counterpartyIban as string))])})
      AND t.booking_date BETWEEN ${addDays(returnDates[0] as BusinessDate, -RETURN_WINDOW_DAYS)} AND ${returnDates[returnDates.length - 1]}
    GROUP BY t.id`.execute(db);
  const matched: MatchedInflow[] = inflows.rows.map((r) => ({
    transactionId: r.id,
    bookingDate: r.booking_date as BusinessDate,
    amount: fromNumericAmount(r.amount, r.currency),
    counterpartyIban: r.iban,
    confirmedReconciliationIds: r.reconciliation_ids,
  }));
  const acknowledged = await db
    .selectFrom('rent_return_acknowledgement')
    .select(['reconciliation_id', 'return_transaction_id'])
    .where('mre_realm_id', '=', mreRealmId)
    .where('reconciliation_id', 'in', ids)
    .execute();
  const all = returnHintsOf(rentReturns, matched, new Set(acknowledged.map((a) => acknowledgementKey(a.reconciliation_id, a.return_transaction_id))));
  return new Map(ids.flatMap((id) => (all.has(id) ? [[id, all.get(id) as ReturnHint] as const] : [])));
}

/** §37.15 (VC-X-137, migration 0089): the computed hint and the stored acknowledgement. */
export class PostgresRentReturnHints implements RentReturnHints {
  constructor(private readonly db: Kysely<Database>) {}

  /** The hints of the named reconciliations, in one `REPEATABLE READ READ ONLY` snapshot; another Realm's ids give none. */
  hintsFor(mreRealmId: string, reconciliationIds: readonly string[]): Promise<ReadonlyMap<string, ReturnHint>> {
    if (reconciliationIds.length === 0) return Promise.resolve(new Map());
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute((trx) => hintsIn(trx, mreRealmId, reconciliationIds));
  }

  /**
   * „Zur Kenntnis genommen, Zuordnung bleibt“ (Frage 1): stores the acknowledgement of exactly the hint the
   * reconciliation carries now, with its AuditRecord `RETURN_ACKNOWLEDGED`, in one transaction under the
   * reconciliation's row lock. The reconciliation itself is not changed (no new version). The same pair again is
   * answered `changed: false` and writes nothing.
   */
  async acknowledge(mreRealmId: string, reconciliationId: string, returnTransactionId: string, actor: AuditActor): Promise<AcknowledgeReturnOutcome> {
    if (!UUID.test(reconciliationId)) return { kind: 'NOT_FOUND' };
    return this.db
      .transaction()
      .setIsolationLevel('read committed')
      .execute(async (trx): Promise<AcknowledgeReturnOutcome> => {
        const row = await trx
          .selectFrom('rent_payment_reconciliation')
          .select('id')
          .where('id', '=', reconciliationId)
          .where('mre_realm_id', '=', mreRealmId)
          .forUpdate()
          .executeTakeFirst();
        if (row === undefined) return { kind: 'NOT_FOUND' };
        if (UUID.test(returnTransactionId)) {
          const done = await trx
            .selectFrom('rent_return_acknowledgement')
            .select('id')
            .where('reconciliation_id', '=', reconciliationId)
            .where('return_transaction_id', '=', returnTransactionId)
            .executeTakeFirst();
          if (done !== undefined) return { kind: 'ACKNOWLEDGED', changed: false };
        }
        const hint = (await hintsIn(trx, mreRealmId, [reconciliationId])).get(reconciliationId);
        if (hint === undefined || hint.returnTransactionId !== returnTransactionId) return { kind: 'NO_RETURN_HINT', current: hint ?? null };
        const created = await trx
          .insertInto('rent_return_acknowledgement')
          .values({
            mre_realm_id: mreRealmId,
            reconciliation_id: reconciliationId,
            return_transaction_id: returnTransactionId,
            acknowledged_by: actor.actorId,
          } satisfies EveryColumn<RentReturnAcknowledgementTable, AcknowledgementLeftToTheDatabase>)
          .returning(['id', 'acknowledged_at'])
          .executeTakeFirstOrThrow();
        await writeAudit(trx, { type: ENTITY_TYPE, id: reconciliationId }, 'RETURN_ACKNOWLEDGED', actor, {
          metadata: { acknowledgementId: created.id, returnTransactionId, returnBookingDate: hint.returnBookingDate },
        });
        return { kind: 'ACKNOWLEDGED', changed: true };
      });
  }
}
