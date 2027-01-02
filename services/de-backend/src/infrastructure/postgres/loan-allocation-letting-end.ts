import { sql, type Transaction } from 'kysely';
import {
  checkLettingEnded,
  setOn,
  type LettingEnd,
  type LettingNotEnded,
  type Loan,
  type LoanAllocationSetView,
  type Tenure,
} from '../../domains/financing/index.js';
import { addDays, type BusinessDate } from '../../shared/index.js';
import { loanBorrowersOf } from './loan-borrower-period-repository.js';
import type { Database } from './schema.js';

/**
 * §58V amendment of 2026-12-22, rule 3 under the locks of rule 11 (VC-X-115; decided question 7): whether a set wholly
 * outside letting may be appended from `validFrom`. Called by the append after the Loan's row is held `FOR UPDATE`
 * (`lockLoan`) and its sets are read; never before, so the order Loan → Ownership cannot invert (no Ownership writer
 * takes the Loan's row).
 *
 * - The set it follows is the `VALID` set covering `validFrom − 1`. None (the Loan's first set): refused with both details
 *   `null` (a Loan never used for letting is not DE's), also with `lettingEnd: "SELF_USE"`.
 * - `SELF_USE`: no end of letting is derived or checked, so no Ownership is read or locked.
 * - Otherwise the PropertyReferences that set names are taken `FOR SHARE` in id order (slice B's addition, below), then
 *   the `VALID` Ownerships of each of them `FOR SHARE`, ordered by
 *   `property_reference_id`, then `id`: an ownership change (§26.2) or an Acquisition's alignment (§58Q) closing one
 *   takes it `FOR UPDATE`, so it either committed before (and READ COMMITTED's lock re-reads the closed row) or waits for
 *   this transaction. Then each PropertyReference in id order: the first one not ended by `validFrom` is the refusal.
 */
export async function refuseBeforeLettingEnd(
  trx: Transaction<Database>,
  mreRealmId: string,
  loan: Loan,
  sets: readonly LoanAllocationSetView[],
  validFrom: BusinessDate,
  lettingEnd: LettingEnd | null,
): Promise<LettingNotEnded | undefined> {
  const previous = setOn(sets, addDays(validFrom, -1));
  if (previous === null) return { kind: 'LETTING_NOT_ENDED', propertyReferenceId: null, lettingEndedOn: null };
  if (lettingEnd === 'SELF_USE') return undefined;
  const properties = [...new Set(previous.allocations.map((a) => a.propertyReferenceId))].sort();
  // A set wholly outside letting following one: no PropertyReference is named, nothing is still let.
  if (properties.length === 0) return undefined;
  // The deviation of slice B (VC-X-115, documented in the report of the code PR): the named PropertyReferences first,
  // `FOR SHARE` in id order. Every Ownership writer writes its PropertyReference's row before any Ownership (the API's
  // writers explicitly, and 0019's `ownership_invariants` on every insert or update), so a writer that only inserts a
  // borrower's Ownership, which conflicts with no Ownership's `FOR SHARE`, still waits for this append or is waited for.
  // No Ownership writer takes a Loan's row, so the order Loan → PropertyReference → Ownership cannot invert.
  await trx
    .selectFrom('property_reference')
    .select('id')
    .where('id', 'in', properties)
    .where('mre_realm_id', '=', mreRealmId)
    .orderBy('id')
    .forShare()
    .execute();
  const tenures = await tenuresOf(trx, mreRealmId, properties, true);
  // VC-X-149 (rule 7): each day scanned with the borrowers of its own period, read under the Loan's lock (a change of
  // borrowers takes the same row).
  const borrowers = (await loanBorrowersOf(trx, mreRealmId, [loan.id])).get(loan.id) ?? loan.borrowerPartyIds;
  for (const propertyReferenceId of properties) {
    const refusal = checkLettingEnded(borrowers, tenures.get(propertyReferenceId) ?? [], propertyReferenceId, sets, validFrom);
    if (refusal !== undefined) return { kind: 'LETTING_NOT_ENDED', propertyReferenceId, lettingEndedOn: refusal.lettingEndedOn };
  }
  return undefined;
}

/**
 * The `VALID` Ownerships of the given PropertyReferences of the Realm as `Tenure`s, keyed by `propertyReferenceId` (each
 * given id present, `[]` without a row), read in the order `property_reference_id`, `id`; with `lock` `FOR SHARE`
 * (rule 11). Shared by the append above and the review reads of rule 6 (`loan-review-reads.ts`, unlocked).
 */
export async function tenuresOf(
  trx: Transaction<Database>,
  mreRealmId: string,
  propertyReferenceIds: readonly string[],
  lock: boolean,
): Promise<Map<string, Tenure[]>> {
  const byProperty = new Map<string, Tenure[]>(propertyReferenceIds.map((id) => [id, []]));
  if (propertyReferenceIds.length === 0) return byProperty;
  const query = trx
    .selectFrom('ownership')
    .select([
      'property_reference_id',
      'owner_party_id',
      'status',
      sql<string>`to_char(valid_from, 'YYYY-MM-DD')`.as('valid_from'),
      sql<string | null>`to_char(valid_until, 'YYYY-MM-DD')`.as('valid_until'),
    ])
    .where('property_reference_id', 'in', [...propertyReferenceIds])
    .where('mre_realm_id', '=', mreRealmId)
    .where('status', '=', 'VALID')
    .orderBy('property_reference_id')
    .orderBy('id');
  for (const r of await (lock ? query.forShare() : query).execute()) {
    byProperty.get(r.property_reference_id)?.push({
      ownerPartyId: r.owner_party_id,
      status: r.status,
      validFrom: r.valid_from as BusinessDate,
      validUntil: r.valid_until as BusinessDate | null,
    });
  }
  return byProperty;
}
