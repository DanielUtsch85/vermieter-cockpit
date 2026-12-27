import { sql, type Kysely, type Transaction } from 'kysely';
import { propertiesNamedBy, withValidUntil, type LettingEndedInputs, type LoanReviewRepository, type SaleFacts } from '../../domains/financing/index.js';
import type { BorrowerHolding } from '../../domains/taxation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { setsOf } from './loan-allocation-repository.js';
import { tenuresOf } from './loan-allocation-letting-end.js';
import { inputsIn } from './loan-debt-repository.js';
import { readLoanIn } from './loan-repository.js';
import { fromNumericAmount } from './money-column.js';
import type { Database } from './schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The reads of the review `LOAN_LETTING_ENDED_REVIEW` and its proposal (api-design.md §58V "Amendment of 2026-12-22",
 * rules 6 and 7; VC-X-115): one read-only REPEATABLE READ snapshot each, in the caller's Realm; nothing is locked or
 * written (the review is derived, never stored).
 */
export class PostgresLoanReviewRepository implements LoanReviewRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async reviewInputs(loanId: string, mreRealmId: string) {
    if (!UUID.test(loanId)) return undefined;
    return this.snapshot(async (trx) => {
      const loan = await readLoanIn(trx, loanId, mreRealmId);
      if (loan === undefined) return undefined;
      const sets = withValidUntil(await setsOf(trx, loanId));
      return { loan, sets, ownerships: await tenuresOf(trx, mreRealmId, propertiesNamedBy(sets), false) };
    });
  }

  async proposalInputs(loanId: string, mreRealmId: string, propertyReferenceId: string): Promise<LettingEndedInputs | undefined> {
    if (!UUID.test(loanId)) return undefined;
    return this.snapshot(async (trx) => {
      const loan = await readLoanIn(trx, loanId, mreRealmId);
      if (loan === undefined) return undefined;
      const debt = await inputsIn(trx, loan);
      const ownerships = await tenuresOf(trx, mreRealmId, propertiesNamedBy(debt.sets), false);
      // Only a P a VALID set names can have a review; for any other id no Acquisition is read.
      const sales = ownerships.has(propertyReferenceId) ? await salesOf(trx, mreRealmId, propertyReferenceId) : [];
      return { loan, debt, ownerships, sales };
    });
  }

  private snapshot<T>(read: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
    return this.db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(read);
  }
}

/**
 * The borrowers (§41.1) of the given Loans of the Realm, keyed by `loanId` (a Loan of another Realm is absent): what the
 * tax-year view and the part change read to derive the end of letting of their PropertyReference (VC-X-115, rules 6, 9
 * and 10), in the caller's snapshot.
 */
export async function loanBorrowersOf(trx: Transaction<Database>, mreRealmId: string, loanIds: readonly string[]): Promise<Map<string, readonly string[]>> {
  if (loanIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom('loan')
    .select(['id', 'borrower_party_ids'])
    .where('id', 'in', [...loanIds])
    .where('mre_realm_id', '=', mreRealmId)
    .orderBy('id')
    .execute();
  return new Map(rows.map((r) => [r.id, [...r.borrower_party_ids]]));
}

/**
 * VC-X-146 (§58D Amendment of 2026-12-27, rule 6 as decided on the code PR, Entscheidung des Projektinhabers,
 * 2026-12-27): the `VALID` Ownerships of each Loan's borrowers on the PropertyReferences other than P that any of its
 * given sets names, in the caller's snapshot and the Realm, keyed by `loanId`; a Loan without any is absent.
 */
export async function loanBorrowerHoldingsOf(
  trx: Transaction<Database>,
  mreRealmId: string,
  propertyReferenceId: string,
  borrowers: ReadonlyMap<string, readonly string[]>,
  sets: ReadonlyMap<string, readonly { readonly allocations: readonly { readonly propertyReferenceId: string }[] }[]>,
): Promise<Map<string, BorrowerHolding[]>> {
  const holdings = new Map<string, BorrowerHolding[]>();
  for (const [loanId, partyIds] of borrowers) {
    const others = [...new Set((sets.get(loanId) ?? []).flatMap((s) => s.allocations.map((a) => a.propertyReferenceId)))]
      .filter((id) => id !== propertyReferenceId)
      .sort();
    if (others.length === 0 || partyIds.length === 0) continue;
    const rows = await trx
      .selectFrom('ownership')
      .select([
        'id',
        'owner_party_id',
        'property_reference_id',
        sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
        sql<string | null>`to_char(valid_until, 'YYYY-MM-DD')`.as('valid_until'),
      ])
      .where('mre_realm_id', '=', mreRealmId)
      .where('status', '=', 'VALID')
      .where('property_reference_id', 'in', others)
      .where('owner_party_id', 'in', [...partyIds])
      .orderBy('id')
      .execute();
    if (rows.length > 0)
      holdings.set(
        loanId,
        rows.map((r) => ({
          id: r.id,
          partyId: r.owner_party_id,
          propertyReferenceId: r.property_reference_id,
          validFrom: r.valid_from as BusinessDate,
          validUntil: r.valid_until as BusinessDate | null,
        })),
      );
  }
  return holdings;
}

/** The `CONFIRMED` Acquisitions of P in the Realm with their sellers, the price as text (exact). */
async function salesOf(trx: Transaction<Database>, mreRealmId: string, propertyReferenceId: string): Promise<SaleFacts[]> {
  const rows = await trx
    .selectFrom('acquisition')
    .select([
      'id',
      sql<string>`purchase_price::text`.as('purchase_price'),
      'currency',
      sql<string>`to_char(coalesce(economic_transfer_date, contract_date), 'YYYY-MM-DD')`.as('transfer_date'),
    ])
    .where('property_reference_id', '=', propertyReferenceId)
    .where('mre_realm_id', '=', mreRealmId)
    .where('status', '=', 'CONFIRMED')
    .orderBy('id')
    .execute();
  if (rows.length === 0) return [];
  const sellers = await trx
    .selectFrom('acquisition_party')
    .select(['acquisition_id', 'party_id'])
    .where(
      'acquisition_id',
      'in',
      rows.map((r) => r.id),
    )
    .where('role', '=', 'SELLER')
    .execute();
  return rows.map((r) => ({
    purchasePrice: fromNumericAmount(r.purchase_price, r.currency),
    sellerPartyIds: sellers.filter((s) => s.acquisition_id === r.id).map((s) => s.party_id),
    transferDate: r.transfer_date as BusinessDate,
  }));
}
