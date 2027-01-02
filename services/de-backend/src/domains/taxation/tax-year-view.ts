import { moneyOfCents, type BusinessDate, type Fingerprinter, type RuleRegistry } from '../../shared/index.js';
import type { Borrowers, LoanAllocationSetView } from '../financing/index.js';
import type { AnschaffungsnaheCheck, NotFinalReason } from './anschaffungsnahe.js';
import { attributionChanges, changeEntry, type AttributionInput, type MarkedChange } from './attribution-changes.js';
import { PROPERTY_PART_CHANGED, partChangeEntry, partChanges, partItemFlags, type MarkedPartChange, type PartChangeInput } from './attribution-parts.js';
import type { TaxListItem } from './classification.js';
import type { DepositTaxMeaning } from './deposit-closing.js';
import { deriveItems, notAttributedItem, type Derived } from './tax-year-items.js';
import { distributionPeriodFlags } from './distribution-period-flag.js';
import { assessmentChangeFlags, costLineItems, reversalExceedsFlags, type CapitalizedCostLine } from './hausgeld-capitalized.js';
import {
  deriveLoanItem,
  inListOrder,
  loanInterestOf,
  notAttributedInterestDetails,
  notAttributedLoanItem,
  outsideLettingDetails,
  LOAN_INTEREST_OUTSIDE_LETTING,
  type LoanInterestCase,
  type LoanInterestSplit,
} from './tax-year-loan-interest.js';
import type { InterestFacts } from './construction-period-interest.js';
import { withInterestFlags, withLoanInterestFlags } from './tax-year-interest.js';
import { leveledFlag, reviewOf, ruleVersionsOf } from './tax-year-review.js';
import { lettingEndInView, type BorrowerHolding } from './tax-year-letting-end.js';
import { OWNERSHIP_EXTENDED_FLAG, ownershipAlignmentChanges, ownershipAlignmentEntry, type OwnershipAlignmentFact } from './ownership-alignment-changes.js';
import { OWNERSHIP_START_FLAG, ownershipStartChanges, ownershipStartEntry, type OwnershipStartFact } from './ownership-start-changes.js';
import { PARTIAL_SALE_FLAG, partialSaleChanges, partialSaleEntry, type ShareReductionFact } from './share-reduction-changes.js';
import type { TaxYearAcquisition, TaxYearItem, TaxYearTotals, TaxYearView, ViewFlag } from './tax-year-response.js';
import { afaComponentCount, afaOf, afaParticipants, componentOfItem, type TaxYearDepreciation } from './tax-year-depreciation.js';
import { sectionsOf, withAfa, withoutItems } from './tax-year-sections.js';
import { NOT_OWNED, type ViewOwnership } from './tax-year-shares.js';
import { PROPOSED_BY_10_DAY_RULE, type ProposedSplit } from './ten-day-proposal.js';
import { matchAcknowledgement, type LoanAllocationTaxConfirmation, type TaxYearAcknowledgement } from './tax-statements.js';
import { useFlags, useOfYear } from './tax-year-use.js';
import type { UseStatement } from './use-statement.js';

/**
 * The tax-year view (api-design.md §58C, phase-7-plan P7-D7, P7-D8): §55's per-year list, with the interest of the
 * allocated Loans (§58D), grouped and summed into Einnahmen, Werbungskosten (with the AfA lines of VC-8-05, P8-D12) and
 * the result, per PropertyReference and per owner. Derived on every read from
 * one snapshot (the repository's), never stored; it applies no tax rule of its own and writes nothing. Every figure is
 * exact in cents (`bigint`), and the owners' figures with `NOT_OWNED` sum to the property's to the cent.
 */

// The view's parts, re-exported for the importers of this module (index.ts, the tests, capitalized-items.ts).
export { EINNAHMEN_LINES, TAX_YEAR_PLACES, WERBUNGSKOSTEN_LINES, placementOf, signedCents } from './tax-year-placement.js';
export type { Placement, Section } from './tax-year-placement.js';
export { NOT_OWNED, foldPerOwner, participantsOn, shareOut } from './tax-year-shares.js';
export type { FoldedParts, Participant, ViewOwnership } from './tax-year-shares.js';
export type {
  AfaItem,
  AfaItemFlag,
  AfaLine,
  CapitalizedComponent,
  ItemFlag,
  Level,
  TaxYearAcquisition,
  TaxYearDepreciationBlock,
  TaxYearItem,
  TaxYearLine,
  TaxYearLoanAllocation,
  TaxYearResult,
  TaxYearReview,
  TaxYearRuleVersion,
  TaxYearSection,
  TaxYearTotals,
  TaxYearView,
  ViewFlag,
} from './tax-year-response.js';
export { sourceKeyOf } from './tax-year-items.js';
export { AFA_LINES, NO_DEPRECIATION, OPEN_AFA_YEAR_FLAGS, afaOf, componentOfItem } from './tax-year-depreciation.js';
export type {
  AfaLineCode,
  DepreciationFlag,
  DepreciationSourceRef,
  TaxYearDepreciation,
  TaxYearDepreciationAsset,
  TaxYearDepreciationComponent,
  TaxYearDepreciationPart,
} from './tax-year-depreciation.js';
export { flagIsOpen, leveledFlag, notCountedIsOpen, reviewOf, ruleVersionsOf } from './tax-year-review.js';
export {
  INTEREST_PERIOD_UNKNOWN,
  LOAN_ALLOCATION_BY_PURCHASE_PRICE_TO_VERIFY,
  LOAN_INTEREST_CAPITALIZED_NOT_IN_BASIS,
  LOAN_INTEREST_OUTSIDE_LETTING,
  loanInterestOf,
} from './tax-year-loan-interest.js';
export type { LoanInterestCase, LoanInterestSplit, NotAttributedReason } from './tax-year-loan-interest.js';

/**
 * At most this many items over all places, `notInView` and everything not attributed included (§58C, §58D), and the
 * AfA components the response lists (decided 2026-10-31, second set, VC-8-05 open question 1).
 */
export const TAX_YEAR_ITEM_LIMIT = 5000;

/** What the view reads, in one snapshot (§58C "One snapshot"). */
export interface TaxYearRead {
  readonly propertyReferenceId: string;
  /** `null` without `ownerPartyId`; else whether it names a Party of the Realm. */
  readonly ownerPartyFound: boolean | null;
  /**
   * §55's per-year list (in its order), with the earlier § 82b sources whose §58B parts have none in `year` beside it
   * (`listed: false`): the per-owner fold may still give them one.
   */
  readonly sources: readonly { readonly item: TaxListItem; readonly listed: boolean }[];
  /**
   * The deposit closings of the Realm closed in `year` without a PropertyReference that count by the deposit (§58A),
   * their classification fitting or not (§58J: `counts: false` here is only `NOT_COUNTED` with `CLOSING_CHANGED`).
   */
  readonly unattributedDeposits: readonly DepositTaxMeaning[];
  readonly ownerships: readonly ViewOwnership[];
  /** The anschaffungsnahe checks of the PropertyReference's Acquisitions, from the same derivation as the list's. */
  readonly checks: readonly AnschaffungsnaheCheck[];
  readonly attribution: AttributionInput;
  /** §58G: the Loans any of whose sets names the PropertyReference, their interest splits of `year` and sets' records. */
  readonly parts?: PartChangeInput;
  /**
   * The counting `LOAN_INTEREST` splits of `year` (§58A's tax year, as the list derives it; the split's own meaning, no
   * treatment effects of the PropertyReference) of the Loans with a `VALID` LoanAllocation set naming this
   * PropertyReference, in the list's order. A split with a `loanId` carries no PropertyReference (0027): which set and
   * part apply is §58D's (`loanInterestOf`).
   */
  readonly allocatedLoanInterest: readonly LoanInterestSplit[];
  /** Every set, `VALID` and `VOID`, of each Loan in `allocatedLoanInterest`, with `validUntil` derived (§41.3). */
  readonly loanAllocationSets: ReadonlyMap<string, readonly LoanAllocationSetView[]>;
  /**
   * VC-X-115 (§58V amendment of 2026-12-22, rules 6, 9, 10): the borrowers (§41.1) of each Loan of `loanAllocationSets`,
   * from the same snapshot; absent: no end of letting is derived.
   */
  readonly loanBorrowers?: ReadonlyMap<string, Borrowers>;
  /**
   * VC-X-146 (§58D Amendment of 2026-12-27, rule 6 as decided on the code PR): the `VALID` Ownerships of each Loan's
   * borrowers on the other PropertyReferences its sets name, from the same snapshot; absent: none.
   */
  readonly loanBorrowerHoldings?: ReadonlyMap<string, readonly BorrowerHolding[]>;
  /** VC-8-05: every `ACTIVE` asset's live schedule of `year` and its `CURRENT` recorded version, from the same snapshot. */
  readonly depreciation: TaxYearDepreciation;
  /**
   * §59E: the conditions' facts of each interest split listed or attributed whose current classification is
   * `CAPITALIZED` or names a construction-period record, by split id, from the same snapshot.
   */
  readonly interest?: ReadonlyMap<string, InterestFacts>;
  /**
   * §58F: the PropertyReference's counting splits of another year whose 10-day proposal names `year`
   * (`proposedSplits`, from the same derivation as the list's). Shown as the year flag, never summed.
   */
  readonly proposedSplits?: readonly ProposedSplit[];
  /** §58E: the `ACTIVE` acknowledgements of the PropertyReference and `year`, from the same snapshot. */
  readonly acknowledgements?: readonly TaxYearAcknowledgement[];
  /** §58N: the PropertyReference's Acquisitions dated later than their Ownerships began, from the same snapshot. */
  readonly ownershipStarts?: readonly OwnershipStartFact[];
  /** §58Q: the PropertyReference's Acquisitions whose Ownerships were aligned to the transfer, from the same snapshot. */
  readonly ownershipAlignments?: readonly OwnershipAlignmentFact[];
  /** VC-X-157: the reductions of the owners' shares with the records of the Ownerships that ended, from the same snapshot. */
  readonly shareReductions?: readonly ShareReductionFact[];
  /** §58E: the `ACTIVE` tax confirmations of the sets of `loanAllocationSets`, by set id, from the same snapshot. */
  readonly taxConfirmations?: ReadonlyMap<string, LoanAllocationTaxConfirmation>;
  /**
   * VC-X-56 (§58M Amendment): the cost lines of the PropertyReference's `CONFIRMED` statements classified `CAPITALIZED` on
   * the check, from the same snapshot; each reverses its share on `WEG_HAUSGELD` and enters `capitalized` in its year.
   */
  readonly capitalizedCostLines?: readonly CapitalizedCostLine[];
  /** §58ZA (VC-X-134): the PropertyReference's `VALID` use statement of `year`, from the same snapshot; absent or `null`: none. */
  readonly useStatement?: UseStatement | null;
}

export type TaxYearOutcome =
  | { readonly kind: 'VIEW'; readonly view: TaxYearView }
  | { readonly kind: 'NOT_AN_OWNER_IN_YEAR' }
  | { readonly kind: 'TAX_YEAR_TOO_LARGE'; readonly itemCount: number; readonly limit: number };

/**
 * The view of `year` at the property level (`ownerPartyId` null) or of one owner, in §58C's order of checks after the
 * reads: `NOT_AN_OWNER_IN_YEAR` (no `VALID` Ownership overlapping the year and no part in an item of it), then the cap.
 */
export function buildTaxYearView(
  read: TaxYearRead,
  options: {
    readonly year: number;
    readonly ownerPartyId: string | null;
    readonly today: BusinessDate;
    readonly registry: RuleRegistry;
    /** §58E: the change fingerprints (SHA-256 in production). */
    readonly fingerprinter: Fingerprinter;
  },
): TaxYearOutcome {
  const { year, ownerPartyId, today, registry } = options;
  const currency = 'EUR';
  const derivedChanges = attributionChanges(read.attribution, year, registry, {
    propertyReferenceId: read.propertyReferenceId,
    fingerprinter: options.fingerprinter,
  });
  // §58E: each change with the ACTIVE acknowledgement that matches it (same auditRecordId and fingerprint), or null.
  const marked: MarkedChange[] = derivedChanges.changes.map((c) => ({ ...c, acknowledgement: matchAcknowledgement(c, read.acknowledgements ?? []) }));
  const attribution = { changes: marked, inconsistent: derivedChanges.inconsistent };
  // §58G: the part changes of the allocation sets, marked the same way.
  const derivedParts = partChanges(read.parts, year, { propertyReferenceId: read.propertyReferenceId, fingerprinter: options.fingerprinter, registry });
  const parts: MarkedPartChange[] = derivedParts.changes.map((c) => ({ ...c, acknowledgement: matchAcknowledgement(c, read.acknowledgements ?? []) }));
  // §58N: the Acquisitions whose Ownerships began before the recorded transfer, marked the same way.
  const starts = ownershipStartChanges(read.ownershipStarts, year, { propertyReferenceId: read.propertyReferenceId, fingerprinter: options.fingerprinter }).map(
    (c) => ({ ...c, acknowledgement: matchAcknowledgement(c, read.acknowledgements ?? []) }),
  );
  // §58Q: the aligned Acquisitions whose former gap touches the year, marked the same way.
  const alignments = ownershipAlignmentChanges(read.ownershipAlignments, year, {
    propertyReferenceId: read.propertyReferenceId,
    fingerprinter: options.fingerprinter,
  }).map((c) => ({ ...c, acknowledgement: matchAcknowledgement(c, read.acknowledgements ?? []) }));
  const interest = read.interest ?? new Map<string, InterestFacts>();
  const listed = read.sources
    .flatMap((s) => deriveItems(s.item, year, read.ownerships, attribution.changes))
    .map((d) => withInterestFlags(d, interest.get(d.source.sourceId), read.propertyReferenceId))
    // §58H Part 2: the item flag on a deposit in P's view that a part change moved; §58I Part 2: on a split a correction moved.
    .map((d) =>
      d.source.sourceType === 'DEPOSIT_CLOSING' || d.source.sourceType === 'TRANSACTION_SPLIT'
        ? { ...d, flags: [...d.flags, ...partItemFlags(d.source.sourceId, parts)] }
        : d,
    );
  // §58D, §58L: the interest of the allocated Loans, by the sets on each day of each split's interest period.
  const loanCases = loanInterestOf(read.propertyReferenceId, read.allocatedLoanInterest, read.loanAllocationSets);
  // VC-X-115: the end of letting of each Loan for P (the review, rule 9's splits, rule 10's receivers).
  const lettingEnd = lettingEndInView(
    read.propertyReferenceId,
    loanCases,
    read.loanAllocationSets,
    read.loanBorrowers,
    read.ownerships,
    read.loanBorrowerHoldings,
  );
  const attributedLoans = loanCases
    .filter((c): c is Extract<LoanInterestCase, { kind: 'ATTRIBUTED' }> => c.kind === 'ATTRIBUTED')
    .map((c) => {
      const d = deriveLoanItem(c, year, read.ownerships, attribution.changes, read.taxConfirmations);
      return d === undefined ? undefined : lettingEnd.withReceivers(d, c);
    })
    .filter((d): d is Derived => d !== undefined)
    // §59E: the flag dropped only with the component on P's building whose basis equals P's part, at every participant.
    .map((d) => withLoanInterestFlags(d, interest.get(d.source.sourceId), read.propertyReferenceId, read.depreciation))
    // §58G: the item flag on an attributed item a part change moved.
    .map((d) => ({ ...d, flags: [...d.flags, ...partItemFlags(d.source.sourceId, parts)] }));
  const unattributedLoans = loanCases.filter((c): c is Extract<LoanInterestCase, { kind: 'NOT_ATTRIBUTED' }> => c.kind === 'NOT_ATTRIBUTED');
  // VC-X-56: a cost line capitalised on the check, its reversal on WEG_HAUSGELD and its item, after the list's items.
  const derived = [...inListOrder(listed, attributedLoans), ...costLineItems(read.capitalizedCostLines ?? [], year, read.ownerships)];

  // The deposits not attributed (§58C): NO_RECONCILED_RENT in every view, SEVERAL_PROPERTY_REFERENCES in each candidate's.
  // §58J (VC-X-51): also one whose classification names an earlier closing (counts: false, NOT_COUNTED CLOSING_CHANGED,
  // open); the read passes only closings that count by the deposit, so no other non-counting deposit reaches this list.
  const unattributed = read.unattributedDeposits.filter((d) => d.propertyCandidates.length === 0 || d.propertyCandidates.includes(read.propertyReferenceId));

  if (ownerPartyId !== null) {
    const owns = read.ownerships.some(
      (o) => o.partyId === ownerPartyId && o.validFrom <= `${year}-12-31` && (o.validUntil === null || o.validUntil >= `${year}-01-01`),
    );
    if (!owns && !derived.some((d) => d.parts.has(ownerPartyId))) return { kind: 'NOT_AN_OWNER_IN_YEAR' };
  }
  const itemCount = derived.length + unattributed.length + unattributedLoans.length + afaComponentCount(read.depreciation);
  if (itemCount > TAX_YEAR_ITEM_LIMIT) return { kind: 'TAX_YEAR_TOO_LARGE', itemCount, limit: TAX_YEAR_ITEM_LIMIT };

  const participant = ownerPartyId ?? undefined;
  // VC-8-05: the AfA of the level, from the schedule's parts (never re-split), its lines in the Werbungskosten.
  const afa = afaOf(read.depreciation, currency, participant);
  const sections = withAfa(sectionsOf(derived, year, currency, participant), afa, currency);
  // §58G, §58H: the item flag a part change raised, with its level as every item flag's (Entscheidung des Projektinhabers, 2026-11-09).
  const withPartFlags = (item: TaxYearItem): TaxYearItem => ({
    ...item,
    flags: [...item.flags, ...partItemFlags(item.sourceId, parts).map((f) => leveledFlag(f, item))],
  });
  const notAttributedDeposits = unattributed.map((d) => withPartFlags(notAttributedItem(d)));
  const notAttributed = [...notAttributedDeposits, ...unattributedLoans.map((c) => withPartFlags(notAttributedLoanItem(c, year)))];

  // The flags of the year.
  const flags: ViewFlag[] = [...afa.yearFlags];
  // VC-X-56 items 10 and 15: a reversal above the Hausgeld deducted (open); a year already assessed to change (informative).
  flags.push(...reversalExceedsFlags(derived, participant, currency));
  flags.push(...assessmentChangeFlags(read.checks, year, today));
  // §58B amendment (VC-X-113): two § 82b elections of one first year with different periods, informative.
  flags.push(...distributionPeriodFlags(read.sources, year, read.propertyReferenceId));
  if (attribution.changes.length > 0) flags.push({ code: 'ATTRIBUTION_INPUT_CHANGED', details: attribution.changes.map(changeEntry) });
  if (parts.length > 0) flags.push({ code: PROPERTY_PART_CHANGED, details: parts.map(partChangeEntry) });
  if (starts.length > 0) flags.push({ code: OWNERSHIP_START_FLAG, details: starts.map(ownershipStartEntry) });
  if (alignments.length > 0) flags.push({ code: OWNERSHIP_EXTENDED_FLAG, details: alignments.map(ownershipAlignmentEntry) });
  // VC-X-157 (§58C Amendment): the reductions of a share the § 82b fold moved into this year, one entry per source, each
  // with its change (the Ownership's record) and the matching acknowledgement; at the owner level that owner's only.
  const saleChanges = partialSaleChanges(read.shareReductions, year, { propertyReferenceId: read.propertyReferenceId, fingerprinter: options.fingerprinter });
  const sales = derived
    .flatMap((d) =>
      (d.folded?.reductions ?? [])
        .filter((r) => r.year === year && (participant === undefined || r.ownerPartyId === participant))
        .map((r) => {
          const change = saleChanges.find((c) => c.entityId === r.closedOwnershipId) ?? null;
          return partialSaleEntry({
            sourceId: d.source.sourceId,
            reduction: r,
            foldedAmount: moneyOfCents(r.foldedCents, currency).toJSON(),
            change,
            acknowledgement: change === null ? null : matchAcknowledgement(change, read.acknowledgements ?? []),
          });
        }),
    )
    .sort((a, b) => (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : a.ownerPartyId < b.ownerPartyId ? -1 : 1));
  if (sales.length > 0) flags.push({ code: PARTIAL_SALE_FLAG, details: sales });
  // §58E: the entity of an unusable history; a reference keeps `rentalContractReferenceId`. §58G adds the sets, §58H the
  // Loan, §58I the deposit and the Transaction; a reconciliation read by both flags is named once.
  const named = new Set<string>();
  for (const e of [...attribution.inconsistent, ...derivedParts.inconsistent]) {
    if (named.has(`${e.entityType}/${e.entityId}`)) continue;
    named.add(`${e.entityType}/${e.entityId}`);
    flags.push({
      code: 'ATTRIBUTION_HISTORY_INCONSISTENT',
      details: {
        entityType: e.entityType,
        entityId: e.entityId,
        ...(e.entityType === 'RentalContractReference' ? { rentalContractReferenceId: e.entityId } : {}),
      },
    });
  }
  const incomplete = derived.filter((d) => d.parts.has(NOT_OWNED));
  if (incomplete.length > 0) {
    const notOwnedResult = incomplete.reduce((s, d) => {
      if (d.placement.place !== 'LINE') return s;
      const part = d.parts.get(NOT_OWNED) ?? 0n;
      return d.placement.section === 'EINNAHMEN' ? s + part : s - part;
    }, 0n);
    flags.push({
      code: 'OWNERSHIP_INCOMPLETE',
      details: {
        itemCount: incomplete.length,
        notOwnedTotal: moneyOfCents(notOwnedResult, currency).toJSON(),
        firstDate: incomplete.map((d) => d.date).sort()[0],
      },
    });
  }
  // The deposits only: interest not attributed has its own flag, so no split is counted twice in review.open (§58D).
  if (notAttributedDeposits.length > 0) flags.push({ code: 'UNATTRIBUTED_ITEMS', details: { count: notAttributedDeposits.length } });
  // Interest of an allocated Loan without a usable set on its booking date (§58D): flagged at both levels, never summed.
  if (unattributedLoans.length > 0) flags.push({ code: 'LOAN_INTEREST_NOT_ATTRIBUTED', details: notAttributedInterestDetails(unattributedLoans, currency) });
  // §58V: the interest outside letting of the attributed splits, informative, summed into nothing.
  const outsideLetting = outsideLettingDetails(attributedLoans, currency, lettingEnd.whollyOutside);
  if (outsideLetting !== undefined) flags.push({ code: LOAN_INTEREST_OUTSIDE_LETTING, details: outsideLetting });
  // VC-X-115 (rule 6): the open review of a Loan whose end of letting of P a split of the year reaches; holds the year open.
  flags.push(...lettingEnd.flags);
  // §58F: the proposal is visible in both years it may belong to; here as the year flag, its amounts not summed.
  const proposed = read.proposedSplits ?? [];
  if (proposed.length > 0) flags.push({ code: PROPOSED_BY_10_DAY_RULE, details: { count: proposed.length, items: proposed } });
  // §58K (VC-X-34): a check without a transfer date has no window; it can lie anywhere from the contract date on, so it is
  // listed in every year from the contract's year on (never before: 0020's `acquisition_transfer_dates`).
  const checkInYear = (c: (typeof read.checks)[number]) =>
    c.window === null
      ? c.transferDate === null && Number(c.contractDate.slice(0, 4)) <= year
      : c.window.from <= `${year}-12-31` && c.window.until >= `${year}-01-01`;
  const acquisitions: TaxYearAcquisition[] = read.checks
    .filter((c) => c.acquisitionStatus !== 'CANCELLED' && checkInYear(c))
    .map((c) => {
      const notFinal = c.flags.find((f) => f.code === 'NOT_FINAL');
      return {
        acquisitionId: c.acquisitionId,
        transferDate: c.transferDate,
        window: c.window,
        status: c.status,
        final: c.final,
        notFinalReasons: notFinal === undefined ? [] : (notFinal.details as { reasons: readonly NotFinalReason[] }).reasons,
        href: `/api/v1/acquisitions/${c.acquisitionId}/anschaffungsnahe-herstellungskosten`,
      };
    });
  const notFinal = acquisitions.filter((a) => !a.final || a.status === 'NOT_COMPUTABLE');
  if (notFinal.length > 0) flags.push({ code: 'ANSCHAFFUNGSNAHE_CHECK_NOT_FINAL', details: { acquisitionIds: notFinal.map((a) => a.acquisitionId) } });
  // §58ZA rules 8 and 10 (VC-X-134): the year's use and its flags, the same at both levels; no figure depends on them (rule 9).
  const use = useOfYear(read.useStatement ?? null, read.ownerships, year, registry);
  flags.push(...useFlags(use));

  // The owners and NOT_OWNED at the property level: summed from their parts, never distributed (§27.4's F4b).
  let owners: TaxYearView['owners'] = null;
  let notOwned: TaxYearTotals | null = null;
  if (ownerPartyId === null) {
    const keys = new Set([...derived.flatMap((d) => [...d.parts.keys()]), ...afaParticipants(read.depreciation)]);
    const totalsOf = (key: string): TaxYearTotals => {
      const s = withAfa(sectionsOf(derived, year, currency, key), afaOf(read.depreciation, currency, key), currency);
      return {
        einnahmen: withoutItems(s.einnahmen),
        werbungskosten: withoutItems(s.werbungskosten),
        result: s.result,
        capitalized: { total: s.capitalized.total },
      };
    };
    owners = [...keys]
      .filter((k) => k !== NOT_OWNED)
      .sort()
      .map((key) => ({
        ownerPartyId: key,
        ownershipIds: [
          ...new Set(derived.filter((d) => d.parts.has(key)).flatMap((d) => d.participants.find((p) => p.key === key)?.ownershipIds ?? [])),
        ].sort(),
        ...totalsOf(key),
      }));
    notOwned = keys.has(NOT_OWNED) ? totalsOf(NOT_OWNED) : null;
  }

  const capitalized = {
    total: sections.capitalized.total,
    items: sections.capitalized.items.map((item) => ({ ...item, component: componentOfItem(read.depreciation, item) })),
  };
  const placed = [
    ...sections.einnahmen.lines.flatMap((l) => l.items),
    ...sections.werbungskosten.lines.flatMap((l) => l.items),
    ...sections.capitalized.items,
    ...sections.notInView.items,
    ...sections.unclassified.items,
    ...notAttributed,
  ];
  return {
    kind: 'VIEW',
    view: {
      propertyReferenceId: read.propertyReferenceId,
      year,
      ownerPartyId,
      level: ownerPartyId === null ? 'PROPERTY' : 'OWNER',
      computedOn: today,
      einnahmen: sections.einnahmen,
      werbungskosten: sections.werbungskosten,
      depreciation: afa.block,
      result: sections.result,
      capitalized,
      notInView: sections.notInView,
      unclassified: sections.unclassified,
      notAttributed: { items: notAttributed },
      acquisitions,
      owners,
      notOwned,
      flags,
      review: reviewOf(flags, placed, afa.reviewUnits),
      ruleVersions: ruleVersionsOf(
        placed,
        read.checks.filter((c) => acquisitions.some((a) => a.acquisitionId === c.acquisitionId)),
        registry,
        today,
        afa.ruleRefs,
      ),
      use,
    },
  };
}
