import type { Transaction } from 'kysely';
import { borrowersOn, withValidUntil, type LoanAllocationSetView } from '../../domains/financing/index.js';
import { loanInterestOf, type CapitalizedSourceInput, type RuleRegistry, type TaxMeaning } from '../../domains/taxation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { interestFactsIn, type InterestSplitRef } from './construction-period-reads.js';
import { setsOfLoans } from './loan-allocation-repository.js';
import { loanBorrowersOf } from './loan-review-reads.js';
import { loanPeriodFactsOf, periodOfSplit } from './loan-interest-periods.js';
import type { Database } from './schema.js';
import { countingSplits, factsQuery, meaningsOf, toRead } from './tax-source-facts.js';

/**
 * The capitalised Loan interest sources of a PropertyReference (api-design.md §59E "What becomes a capitalised source",
 * condition 3), the second of the two disjoint reads of `capitalizedSources`: the counting `LOAN_INTEREST` splits with a
 * `loanId` (0027: never with a PropertyReference) of the Loans whose `VALID` sets name P, with a current `CAPITALIZED`
 * classification, over every year; each attributed to P by §58D's and §58L's `loanInterestOf` (the sets over its
 * interest period, P's part by one `distribute` over the weights) and given its conditions' facts. `ELSEWHERE` and `NOT_ATTRIBUTED` splits
 * give no source of P. In the caller's transaction.
 */
export async function capitalizedLoanInterestOf(
  trx: Transaction<Database>,
  registry: RuleRegistry,
  mreRealmId: string,
  propertyReferenceId: string,
  today: BusinessDate,
): Promise<CapitalizedSourceInput[]> {
  const rows = await countingSplits(factsQuery(trx, mreRealmId))
    .where('c.code', '=', 'LOAN_INTEREST')
    .where('s.loan_id', 'is not', null)
    .where((eb) =>
      eb(
        's.loan_id',
        'in',
        eb
          .selectFrom('loan_allocation_set as las')
          .innerJoin('loan_allocation as la', 'la.set_id', 'las.id')
          .select('las.loan_id')
          .where('las.mre_realm_id', '=', mreRealmId)
          .where('las.status', '=', 'VALID')
          .where('la.property_reference_id', '=', propertyReferenceId),
      ),
    )
    .where((eb) =>
      eb(
        's.id',
        'in',
        eb.selectFrom('tax_classification').select('transaction_split_id').where('superseded_at', 'is', null).where('treatment', '=', 'CAPITALIZED'),
      ),
    )
    .orderBy('t.booking_date')
    .orderBy('t.id')
    .orderBy('s.position')
    .execute();
  if (rows.length === 0) return [];
  const pairs = await meaningsOf(trx, registry, mreRealmId, rows.map(toRead), today);
  const splits = rows.map((row, i) => ({ row, pair: pairs[i] as (typeof pairs)[number] }));
  const sets = await setsOfLoans(trx, mreRealmId, [...new Set(rows.map((r) => r.loan_id as string))]);
  const views = new Map<string, readonly LoanAllocationSetView[]>([...sets].map(([loanId, own]) => [loanId, withValidUntil(own)]));
  const loans = await loanPeriodFactsOf(
    trx,
    mreRealmId,
    rows.map((r) => r.loan_id as string),
  );
  const cases = loanInterestOf(
    propertyReferenceId,
    splits.map(({ row, pair }) => ({
      item: { ...pair.meaning, yearAmount: pair.meaning.amount },
      loanId: row.loan_id as string,
      period: periodOfSplit(pair.meaning.bookingDate, pair.classification, loans.get(row.loan_id as string)),
    })),
    views,
  );
  const facts = await interestFactsIn(
    trx,
    registry,
    mreRealmId,
    splits.map(({ row, pair }) => refOf(pair.meaning, row.loan_id)),
  );
  // VC-X-148 (§59E "Amendment of 2026-12-28", rule 2): the Loans' borrowers (§41.1) in the same snapshot, so the owners'
  // parts follow them as the view's `capitalized` item does. VC-X-149 (rule 8): the borrowers of the period valid on the
  // booking date, as the view's item reads them.
  const borrowers = await loanBorrowersOf(trx, mreRealmId, [...new Set(rows.map((r) => r.loan_id as string))].sort());
  return cases.flatMap((c, i): CapitalizedSourceInput[] => {
    if (c.kind !== 'ATTRIBUTED') return [];
    const { pair } = splits[i] as (typeof splits)[number];
    return [
      {
        meaning: pair.meaning,
        anschaffungsnaheAcquisitionId: pair.classification?.anschaffungsnaheAcquisitionId ?? null,
        // §58L open question 9: a period over several sets carries no single set (SEVERAL_ALLOCATION_SETS).
        loan: {
          loanId: c.split.loanId,
          set: c.sets.length === 1 ? (c.sets[0] ?? null) : null,
          propertyCents: c.propertyCents,
          ...(borrowers.has(c.split.loanId)
            ? { borrowerPartyIds: borrowersOn(borrowers.get(c.split.loanId) as NonNullable<ReturnType<typeof borrowers.get>>, pair.meaning.bookingDate) }
            : {}),
        },
        interest: facts.get(pair.meaning.sourceId) ?? null,
      },
    ];
  });
}

/** A split's meaning as the conditions read it. */
export const refOf = (m: TaxMeaning, loanId: string | null): InterestSplitRef => ({
  splitId: m.sourceId,
  transactionId: m.transactionId,
  loanId,
  propertyReferenceId: m.propertyReferenceId,
  financialCategoryCode: m.financialCategoryCode,
  bookingDate: m.bookingDate,
  amount: m.amount,
  taxCategory: m.taxCategory,
  treatment: m.treatment,
});
