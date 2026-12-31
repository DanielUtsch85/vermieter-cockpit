import { ownershipAlignmentFactsOf, ownershipStartFactsOf } from './ownership-start-reads.js';
import { shareReductionFactsOf } from './share-reduction-reads.js';
import { type Kysely, type Transaction } from 'kysely';
import { withValidUntil, type LoanAllocationSetView } from '../../domains/financing/index.js';
import {
  NO_DEPRECIATION,
  depositNotCounted,
  deriveDepositTaxMeaning,
  partOf,
  proposedSplits,
  wegSourceKey,
  type DepositTaxMeaning,
  type ProposedSplit,
  type RuleRegistry,
  type MeaningSourceType,
  type TaxListItem,
  type TaxMeaning,
  type TaxYearRead,
  type WegSourceFacts,
  type WegTaxMeaning,
} from '../../domains/taxation/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import type { CapitalizedSourcesReader } from './capitalized-items.js';
import { attributionInputOf } from './attribution-reads.js';
import { partChangeInputOf, viewOwnershipsOf } from './part-reads.js';
import { loanBorrowerHoldingsOf, loanBorrowersOf } from './loan-review-reads.js';
import { capitalizedLoanInterestOf, refOf } from './capitalized-loan-interest.js';
import { interestFactsIn } from './construction-period-reads.js';
import { setsOfLoans } from './loan-allocation-repository.js';
import { deviationOfSplit, loanPeriodFactsOf, periodOfSplit } from './loan-interest-periods.js';
import { taxYearDepreciationIn } from './tax-year-depreciation.js';
import type { Database } from './schema.js';
import { UUID, currentOfDeposits } from './tax-classification-rows.js';
import { statementsOfYear } from './tax-statement-rows.js';
import { COUNTED, factsQuery, meaningsOf, yearWindow, overriddenTo, countingSplits, toRead, depositFactsOf } from './tax-source-facts.js';
import { type Effects, effectsOf, splitWithEffects, wegWithEffects } from './tax-treatment-effects.js';
import { capitalizedCostLineSources, capitalizedCostLinesOf } from './tax-cost-line-capitalized.js';
import { validUseStatementOf } from './use-statement-repository.js';

/**
 * The tax year (§58A–§58C): §55's items of a year as the list and the view read them, the view's other inputs, and the
 * capitalised sources Depreciation reads (§59B).
 */

/** On one date of the per-property list: splits, deposit closings, withdrawals, uses (§58B). */
// VC-X-56: a capitalised cost line is never in §55's list (it reaches only the view's reversal and `capitalized`).
const RANK: Record<MeaningSourceType | 'WEG_STATEMENT_COST_LINE', number> = {
  TRANSACTION_SPLIT: 0,
  DEPOSIT_CLOSING: 1,
  WEG_RESERVE_WITHDRAWAL: 2,
  WEG_ASSESSMENT_USE: 3,
  WEG_STATEMENT_COST_LINE: 4,
};
const dateOf = (m: TaxListItem): string =>
  m.sourceType === 'TRANSACTION_SPLIT' ? m.bookingDate : m.sourceType === 'DEPOSIT_CLOSING' ? (m.closingDate as string) : m.date;

/**
 * The snapshot of every tax read (§55, §58C): one `REPEATABLE READ READ ONLY` transaction, so a write inside it is
 * refused (`25006`) and nothing committed meanwhile is seen.
 */
export function taxYearSnapshot<T>(db: Kysely<Database>, work: (trx: Transaction<Database>) => Promise<T>): Promise<T> {
  return db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(work);
}

/**
 * The inputs of the tax-year view (§58C), in one `REPEATABLE READ READ ONLY` snapshot: the PropertyReference, the
 * owner's Party, §55's items of `year` (the very derivation of the list) with the earlier § 82b sources beside them,
 * the Realm's deposit closings of `year` without a PropertyReference, the Ownerships with their shares, the
 * anschaffungsnahe checks, the inputs of `ATTRIBUTION_INPUT_CHANGED` with their AuditRecords (§58E), the `ACTIVE`
 * acknowledgements and tax confirmations (§58E), and
 * (VC-8-05) the AfA: every `ACTIVE` asset's schedule and `CURRENT` recorded version through the adapter
 * `tax-year-depreciation.ts`, after the view's own reads and in the same transaction, so `capitalized` and the AfA
 * come from one state (P8-D14). No MRE call; nothing is written (the transaction is `READ ONLY`). `afterOwnReads` is a
 * test seam between the view's own reads and the adapter's (the one-snapshot tests); never set in production.
 */
export async function readTaxYear(
  db: Kysely<Database>,
  registry: RuleRegistry,
  propertyReferenceId: string,
  mreRealmId: string,
  year: number,
  ownerPartyId: string | null,
  today: BusinessDate,
  capitalizedSourcesOf: CapitalizedSourcesReader = (trx, realm, pr, day, also) => capitalizedSources(trx, registry, realm, pr, day, also),
  afterOwnReads?: () => Promise<void>,
): Promise<TaxYearRead | undefined> {
  if (!UUID.test(propertyReferenceId)) return undefined;
  return taxYearSnapshot(db, async (trx): Promise<TaxYearRead | undefined> => {
    const reference = await trx
      .selectFrom('property_reference')
      .select('id')
      .where('id', '=', propertyReferenceId)
      .where('mre_realm_id', '=', mreRealmId)
      .executeTakeFirst();
    if (reference === undefined) return undefined;
    const empty: TaxYearRead = {
      propertyReferenceId,
      ownerPartyFound: false,
      sources: [],
      unattributedDeposits: [],
      ownerships: [],
      checks: [],
      attribution: { references: [], candidates: [] },
      allocatedLoanInterest: [],
      loanAllocationSets: new Map(),
      depreciation: NO_DEPRECIATION(year),
    };
    if (ownerPartyId !== null) {
      const party = UUID.test(ownerPartyId)
        ? await trx.selectFrom('party').select('id').where('id', '=', ownerPartyId).where('mre_realm_id', '=', mreRealmId).executeTakeFirst()
        : undefined;
      if (party === undefined) return empty;
    }
    const { entries, effects, deposits, proposed } = await yearItems(trx, registry, mreRealmId, propertyReferenceId, year, today);
    const ownerships = await viewOwnershipsOf(trx, mreRealmId, propertyReferenceId);
    const attribution = await attributionInputOf(trx, mreRealmId, propertyReferenceId, year, registry);
    // §58G: one read of the Loans any of whose sets names P; the view's figures take §58D's Loans out of it.
    const wide = await allocatedLoanInterest(trx, registry, mreRealmId, propertyReferenceId, year, today, true);
    const loans = ofValidSets(wide, propertyReferenceId);
    const parts = await partChangeInputOf(trx, wide, mreRealmId, year, { propertyReferenceId, registry, today });
    // VC-X-115: the borrowers of the view's Loans, for the end of letting of P (§58V amendment of 2026-12-22).
    const loanBorrowers = await loanBorrowersOf(trx, mreRealmId, [...loans.loanAllocationSets.keys()].sort());
    // VC-X-146 (rule 6 as decided on the code PR): the borrowers' Ownerships on the Loans' other PropertyReferences.
    const loanBorrowerHoldings = await loanBorrowerHoldingsOf(trx, mreRealmId, propertyReferenceId, loanBorrowers, loans.loanAllocationSets);
    // §59E: the conditions' facts of the listed and the attributed interest splits, in this snapshot.
    const interest = await interestFactsIn(trx, registry, mreRealmId, [
      ...entries.flatMap((e) => (e.item.sourceType === 'TRANSACTION_SPLIT' ? [refOf(e.item, null)] : [])),
      ...loans.allocatedLoanInterest.map((l) => refOf(l.item as TaxMeaning, l.loanId)),
    ]);
    // §58E: the ACTIVE statements the view reads, in this snapshot.
    const statements = await statementsOfYear(
      trx,
      mreRealmId,
      propertyReferenceId,
      year,
      [...loans.loanAllocationSets.values()].flat().map((s) => s.id),
    );
    // §58N: the Acquisitions dated later than their Ownerships began, in this snapshot.
    const ownershipStarts = await ownershipStartFactsOf(trx, mreRealmId, propertyReferenceId);
    // §58Q: the Acquisitions whose Ownerships were aligned to the transfer, in this snapshot.
    const ownershipAlignments = await ownershipAlignmentFactsOf(trx, mreRealmId, propertyReferenceId);
    // VC-X-157: the reductions of the owners' shares and the records of the Ownerships that ended, in this snapshot.
    const shareReductions = await shareReductionFactsOf(trx, ownerships);
    // VC-X-56: the cost lines capitalised on the check, in this snapshot (their reversal and item).
    const capitalizedCostLines = await capitalizedCostLinesOf(trx, mreRealmId, propertyReferenceId);
    // VC-X-134 (§58ZA rule 10): the year's VALID use statement, in this snapshot.
    const useStatement = await validUseStatementOf(trx, mreRealmId, propertyReferenceId, year);
    if (afterOwnReads !== undefined) await afterOwnReads();
    const depreciation = await taxYearDepreciationIn(trx, {
      mreRealmId,
      propertyReferenceId,
      year,
      ownerPartyId,
      today,
      registry,
      capitalizedSources: capitalizedSourcesOf,
    });
    return {
      propertyReferenceId,
      ownerPartyFound: ownerPartyId === null ? null : true,
      sources: entries,
      unattributedDeposits: deposits.filter((d) => d.propertyReferenceId === null),
      ownerships,
      checks: effects.checks,
      attribution,
      parts,
      ...loans,
      loanBorrowers,
      loanBorrowerHoldings,
      depreciation,
      interest,
      proposedSplits: proposed,
      ...statements,
      ownershipStarts,
      ownershipAlignments,
      shareReductions,
      capitalizedCostLines,
      useStatement,
    };
  });
}

/**
 * The capitalised sources of a PropertyReference for Depreciation (api-design.md §59B; module-internal to
 * `infrastructure/postgres/`, not on Taxation's port), in the caller's transaction: every counting split of the
 * PropertyReference whose current classification is `CAPITALIZED` and every counting WEG source of its memberships,
 * over all years, each derived exactly as the list derives it (`meaningsOf`, `effectsOf`); and the sources named in
 * `also` (a separate asset's links) whatever their meaning, so a link whose item was reclassified is still shown.
 * Which of them Taxation places in `capitalized` is `capitalizedItemsOf`'s.
 */
export async function capitalizedSources(
  trx: Transaction<Database>,
  registry: RuleRegistry,
  mreRealmId: string,
  propertyReferenceId: string,
  today: BusinessDate,
  also: Parameters<CapitalizedSourcesReader>[4],
): ReturnType<CapitalizedSourcesReader> {
  const alsoSplits = also.filter((r) => r.sourceType === 'TRANSACTION_SPLIT').map((r) => r.sourceId);
  const rows = await factsQuery(trx, mreRealmId)
    .where('s.property_reference_id', '=', propertyReferenceId)
    .where((eb) => {
      // The counting splits with a current CAPITALIZED classification (the current-per-source index), and the linked ones.
      const capitalized = eb.and([
        eb('t.status', 'in', COUNTED),
        eb.or([eb('t.correction_role', 'is', null), eb('t.correction_role', '<>', 'REVERSAL')]),
        eb(
          's.id',
          'in',
          eb.selectFrom('tax_classification').select('transaction_split_id').where('superseded_at', 'is', null).where('treatment', '=', 'CAPITALIZED'),
        ),
      ]);
      return alsoSplits.length === 0 ? capitalized : eb.or([capitalized, eb('s.id', 'in', alsoSplits)]);
    })
    .orderBy('t.booking_date')
    .orderBy('t.id')
    .orderBy('s.position')
    .execute();
  const effects = await effectsOf(trx, registry, mreRealmId, propertyReferenceId, today);
  const pairs = await meaningsOf(trx, registry, mreRealmId, rows.map(toRead), today);
  // §59E: a PropertyReference's interest split is a source only with its conditions (open question 3).
  const interest = await interestFactsIn(
    trx,
    registry,
    mreRealmId,
    pairs.map((pair) => refOf(pair.meaning, null)),
  );
  const splits = pairs.map((pair) => ({
    meaning: splitWithEffects(pair, effects),
    anschaffungsnaheAcquisitionId: pair.classification?.anschaffungsnaheAcquisitionId ?? null,
    interest: interest.get(pair.meaning.sourceId) ?? null,
  }));
  // §59E: the second, disjoint read (0027: a split with a loanId has no PropertyReference): the Loans' interest, P's part.
  const loans = await capitalizedLoanInterestOf(trx, registry, mreRealmId, propertyReferenceId, today);
  const named = (f: WegSourceFacts) => also.some((r) => r.sourceType === f.sourceType && r.sourceId === f.sourceId && r.sourcePosition === f.sourcePosition);
  const weg = effects.weg.facts
    .filter((f) => f.notCounted === null || named(f))
    .map((f) => ({ facts: f, meaning: wegWithEffects(registry, f, effects, today) }))
    .filter(({ facts, meaning }) => (meaning.counts && meaning.treatment === 'CAPITALIZED') || named(facts))
    .map(({ facts, meaning }) => ({
      meaning,
      anschaffungsnaheAcquisitionId: effects.weg.current.get(wegSourceKey(facts))?.anschaffungsnaheAcquisitionId ?? null,
    }));
  // VC-X-56 (§59B, item 11): the cost lines capitalised on the check, a fourth source type (never linked to an asset).
  const costLines = await capitalizedCostLineSources(trx, mreRealmId, propertyReferenceId);
  return [...splits, ...loans, ...weg, ...costLines];
}

/**
 * The interest of the allocated Loans (§58D "What the view reads", §58L): the counting `LOAN_INTEREST` splits of the Loans
 * with a `VALID` allocation set naming the PropertyReference (the candidates, whatever the set's period and share:
 * which set applies is decided per split by `loanInterestOf`), selected as `yearItems` selects (the windows around
 * `year`, or overridden to it) and kept when §58A's derivation, the list's, puts them in `year`; each as a list item
 * with its own meaning (no treatment effects of the PropertyReference) and its interest period (§58L rule 1: the
 * classification's recorded one, else the Loan's schedule's, clipped at `debtFrom`). And every set, `VALID` and `VOID`, of their
 * Loans with `validUntil`, in the same snapshot. §58G (`anySet`): the Loans any of whose sets, `VALID` or `VOID`, names
 * the PropertyReference, the candidates of a part change (a void may have taken P out of every `VALID` set);
 * `ofValidSets` narrows that read to §58D's.
 */
export async function allocatedLoanInterest(
  trx: Transaction<Database>,
  registry: RuleRegistry,
  mreRealmId: string,
  propertyReferenceId: string,
  year: number,
  today: BusinessDate,
  anySet = false,
): Promise<Pick<TaxYearRead, 'allocatedLoanInterest' | 'loanAllocationSets'>> {
  const { from, to } = yearWindow(registry, year);
  const rows = await countingSplits(factsQuery(trx, mreRealmId))
    .where('c.code', '=', 'LOAN_INTEREST')
    .where((eb) =>
      eb(
        's.loan_id',
        'in',
        eb
          .selectFrom('loan_allocation_set as las')
          .innerJoin('loan_allocation as la', 'la.set_id', 'las.id')
          .select('las.loan_id')
          .where('las.mre_realm_id', '=', mreRealmId)
          .where('las.status', 'in', anySet ? ['VALID', 'VOID'] : ['VALID'])
          .where('la.property_reference_id', '=', propertyReferenceId),
      ),
    )
    .where((eb) => eb.or([eb.and([eb('t.booking_date', '>=', from), eb('t.booking_date', '<=', to)]), eb('s.id', 'in', overriddenTo(trx, year))]))
    .orderBy('t.booking_date')
    .orderBy('t.id')
    .orderBy('s.position')
    .execute();
  const meanings = await meaningsOf(trx, registry, mreRealmId, rows.map(toRead), today);
  // §58L: each Loan's debtFrom and schedule, in the same snapshot and Realm, for every candidate's interest period.
  const loans = await loanPeriodFactsOf(
    trx,
    mreRealmId,
    rows.map((r) => r.loan_id as string),
  );
  const interest = rows.flatMap((row, i) => {
    const pair = meanings[i];
    if (pair === undefined || pair.meaning.taxYear !== year) return [];
    const { meaning } = pair;
    const loanId = row.loan_id as string;
    return [
      {
        item: { ...meaning, yearAmount: meaning.amount },
        loanId,
        period: periodOfSplit(meaning.bookingDate, pair.classification, loans.get(loanId)),
        deviation: deviationOfSplit(meaning.bookingDate, pair.classification, loans.get(loanId)),
        recordedPeriod: pair.classification?.interestPeriod ?? null,
      },
    ];
  });
  const sets = await setsOfLoans(trx, mreRealmId, [...new Set(interest.map((i) => i.loanId))]);
  const loanAllocationSets = new Map<string, readonly LoanAllocationSetView[]>([...sets].map(([loanId, own]) => [loanId, withValidUntil(own)]));
  return { allocatedLoanInterest: interest, loanAllocationSets };
}

/** §58D's read out of §58G's wider one: only the Loans with a `VALID` set naming the PropertyReference. */
export function ofValidSets(
  wide: Pick<TaxYearRead, 'allocatedLoanInterest' | 'loanAllocationSets'>,
  propertyReferenceId: string,
): Pick<TaxYearRead, 'allocatedLoanInterest' | 'loanAllocationSets'> {
  const named = (loanId: string) =>
    (wide.loanAllocationSets.get(loanId) ?? []).some((s) => s.status === 'VALID' && s.allocations.some((a) => a.propertyReferenceId === propertyReferenceId));
  return {
    allocatedLoanInterest: wide.allocatedLoanInterest.filter((i) => named(i.loanId)),
    loanAllocationSets: new Map([...wide.loanAllocationSets].filter(([loanId]) => named(loanId))),
  };
}

/**
 * §55's items of `year` in the list's order (§58A, §58B), each with `listed`: false for an earlier § 82b source
 * whose §58B parts have none in `year` (the view's per-owner fold may still give it one, §58C); and the Realm's
 * deposit closings of `year`.
 */
export async function yearItems(
  trx: Transaction<Database>,
  registry: RuleRegistry,
  mreRealmId: string,
  propertyReferenceId: string,
  year: number,
  today: BusinessDate,
): Promise<{
  readonly entries: { readonly item: TaxListItem; readonly listed: boolean }[];
  readonly effects: Effects;
  readonly deposits: DepositTaxMeaning[];
  /** §58F: the splits read here, counted in another year, whose 10-day proposal names `year`. */
  readonly proposed: ProposedSplit[];
}> {
  // §58A: every split that can count in `year`: booked in it or in the windows around it, or overridden to it.
  const { from, to } = yearWindow(registry, year);
  const rows = await countingSplits(factsQuery(trx, mreRealmId).where('s.property_reference_id', '=', propertyReferenceId))
    .where((eb) =>
      eb.or([
        eb.and([eb('t.booking_date', '>=', from), eb('t.booking_date', '<=', to)]),
        eb('s.id', 'in', overriddenTo(trx, year)),
        // §58B: an election of an earlier year may have a part in `year` (at most 4 years back, 5 years).
        eb(
          's.id',
          'in',
          eb.selectFrom('tax_classification').select('transaction_split_id').where('superseded_at', 'is', null).where('treatment', '=', 'DISTRIBUTED_82B'),
        ),
      ]),
    )
    .orderBy('t.booking_date')
    .orderBy('t.id')
    .orderBy('s.position')
    .execute();
  const effects = await effectsOf(trx, registry, mreRealmId, propertyReferenceId, today);
  const splits = (await meaningsOf(trx, registry, mreRealmId, rows.map(toRead), today)).map((pair) => splitWithEffects(pair, effects));
  const deposits = await closedDepositsOf(trx, registry, mreRealmId, year, today);
  // §58B: the withdrawals of CONFIRMED statements and the uses of assessments not VOID; a superseded statement's
  // withdrawals do not count and are not listed.
  const weg = effects.weg.facts.filter((f) => f.notCounted === null).map((f) => wegWithEffects(registry, f, effects, today));
  const entries: { item: TaxListItem; listed: boolean }[] = [];
  for (const m of [...splits, ...weg]) {
    const part = m.distribution === null ? undefined : partOf(m.distribution, year);
    if (m.taxYear === year) entries.push({ item: { ...m, yearAmount: part ?? m.amount }, listed: true });
    else if (m.taxYear < year && m.counts && part !== undefined) entries.push({ item: { ...m, yearAmount: part }, listed: true });
    // §58C: the per-owner fold keeps a NOT_OWNED part in its year where §58B's fold moved it.
    else if (m.taxYear < year && m.counts && m.distribution !== null)
      entries.push({ item: { ...m, yearAmount: Money.zero(m.amount.currency) }, listed: false });
  }
  for (const d of deposits) if (d.propertyReferenceId === propertyReferenceId) entries.push({ item: { ...d, yearAmount: d.amount }, listed: true });
  // By date (booking, closing, withdrawal or use date); on one date splits, deposits, withdrawals, uses; splits in
  // §55's order (Transaction, position), the WEG sources by sourceId and position (§58B).
  const sorted = entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const [da, db] = [dateOf(a.entry.item), dateOf(b.entry.item)];
      if (da !== db) return da < db ? -1 : 1;
      const [ra, rb] = [RANK[a.entry.item.sourceType], RANK[b.entry.item.sourceType]];
      if (ra !== rb) return ra - rb;
      if (a.entry.item.sourceType === 'WEG_RESERVE_WITHDRAWAL' || a.entry.item.sourceType === 'WEG_ASSESSMENT_USE') {
        const [pa, pb] = [a.entry.item as WegTaxMeaning, b.entry.item as WegTaxMeaning];
        if (pa.sourceId !== pb.sourceId) return pa.sourceId < pb.sourceId ? -1 : 1;
        return pa.sourcePosition - pb.sourcePosition;
      }
      return a.index - b.index;
    })
    .map((x) => x.entry);
  // §58F: a split booked in a window around `year` and counted in the other year is read here already.
  return { entries: sorted, effects, deposits, proposed: proposedSplits(splits, year) };
}

/** The deposit closings of the Realm closed in `year` that count by the deposit (§58A), with their meanings. */
async function closedDepositsOf(
  trx: Transaction<Database>,
  registry: RuleRegistry,
  mreRealmId: string,
  year: number,
  today: BusinessDate,
): Promise<DepositTaxMeaning[]> {
  const closed = await trx
    .selectFrom('security_deposit')
    .select('id')
    .where('mre_realm_id', '=', mreRealmId)
    .where('status', '=', 'CLOSED')
    .where('closing_date', '>=', `${year}-01-01`)
    .where('closing_date', '<=', `${year}-12-31`)
    .orderBy('closing_date')
    .orderBy('id')
    .execute();
  const facts = (
    await depositFactsOf(
      trx,
      mreRealmId,
      closed.map((d) => d.id),
    )
  ).filter((f) => depositNotCounted(f, null) === null);
  const current = await currentOfDeposits(
    trx,
    facts.map((f) => f.securityDepositId),
  );
  return facts.map((f) => deriveDepositTaxMeaning(f, current.get(f.securityDepositId) ?? null, registry, today));
}
