import { describe, expect, it } from 'vitest';
import { moneyOfCents } from '../../shared/index.js';
import { testFingerprinter as fingerprinter } from './fingerprinter.test-support.js';
import { withValidUntil, type LoanAllocationSet } from '../financing/index.js';
import { loanCase, rec, terms } from './attribution-loan-schedule-parts.test-support.js';
import { partMoved, type Part } from './attribution-part-rule.js';
import { partChanges, type AllocationSetHistory, type PartChange, type PartChangeInput } from './attribution-parts.js';
import type { TaxMeaning } from './classification.js';
import type { OwnerCents } from './loan-letting-end.js';
import type { TaxYearAcknowledgement } from './tax-statements.js';
import { NO_DEPRECIATION } from './tax-year-depreciation.js';
import type { LoanInterestSplit, TaxYearRead, TaxYearView, ViewOwnership } from './tax-year-view.js';
import {
  A,
  B,
  C,
  L,
  P1,
  P2,
  TAX_RULES,
  day,
  eur,
  interestLine,
  readOf,
  recorded,
  scheduled,
  set,
  split,
  viewOf,
  views,
} from './tax-year-loan-periods.test-support.js';

/**
 * VC-X-115 (api-design.md §58V "Amendment of 2026-12-22", rules 6, 9 and 10; Entscheidung des Projektinhabers,
 * 2026-12-22, questions 2 and 6): the open year flag `LOAN_LETTING_ENDED_REVIEW` only in P's views and only in years with
 * a split period from `E`; `LOAN_INTEREST_OUTSIDE_LETTING` for a split wholly outside letting from `E`; the receivers of
 * P's part of the days from `E` (the owners on `E − 1`), the days before `E` (the owners on the booking date); no `E` and
 * self-use; the fingerprint of an acknowledged part change moved by rule 10. Since VC-X-146 (§58D Amendment of 2026-12-27,
 * rules 1, 5 and 7; Entscheidung des Projektinhabers, 2026-12-27, Abend) each side goes to the borrowers among those
 * owners only, and a side without one to `NOT_OWNED` with `LOAN_BORROWER_NOT_OWNER`: the receivers below changed
 * explicitly with it (edge case 8: A alone, B nothing). Loan L of borrower A; P1 owned by
 * A and B `1/2` each; A sells their half to C with the transfer on 2028-04-01, so `E` = 2028-04-01. Synthetic data only.
 */

const E = '2028-04-01';
const EVIDENCE = ['Notarvertrag Verkauf vom 2028-02-01, Übergang 2028-04-01 (synthetisch)'];
let seq = 0;
const own = (party: string, share: string, from: string, until: string | null = null): ViewOwnership => {
  const [n, d] = share.split('/').map(Number) as [number, number];
  return {
    id: `0000e115-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
    partyId: party,
    share: { numerator: n, denominator: d },
    validFrom: day(from),
    validUntil: until === null ? null : day(until),
  };
};
/** The co-owner example of rule 10: A sells their half to C; B keeps theirs. */
const SOLD = [own(A, '1/2', '2026-01-01', '2028-03-31'), own(B, '1/2', '2026-01-01'), own(C, '1/2', E)];
/** The buyer not recorded: A's half ends, nobody holds it (NOT_OWNED on the booking date). */
const UNRECORDED = [own(A, '1/2', '2026-01-01', '2028-03-31'), own(B, '1/2', '2026-01-01')];
/** A partial sale: A keeps a quarter (no end of letting, question 3). */
const PARTIAL = [own(A, '1/2', '2026-01-01', '2028-03-31'), own(B, '1/2', '2026-01-01'), own(A, '1/4', E), own(C, '1/4', E)];

const outside = (s: LoanAllocationSet, share: string, o: Partial<LoanAllocationSet> = {}): LoanAllocationSet => {
  const [n, d] = share.split('/') as [string, string];
  return { ...s, outsideLetting: { share: { numerator: BigInt(n), denominator: BigInt(d) } }, useEvidence: EVIDENCE, ...o };
};
const S1 = set('2026-01-01', [
  [P1, '1/2'],
  [P2, '1/2'],
]);
const S1_ALONE = set('2026-01-01', [[P1, '1/1']]);
const S1_P1 = set('2027-01-01', [[P1, '1/1']]);
/** Case B: P1 1/6, outside letting 5/6 from E. */
const S2B = outside(set(E, [[P1, '1/6']]), '5/6');
/** Case C: wholly outside letting from E. */
const S2C = outside(set(E, []), '1/1');

const april = (amount = '600.00') => split(amount, '2028-04-30', scheduled('2028-04-30', '2027-01-01', '2027-01-31'));
const march = split('450.00', '2028-03-31', scheduled('2028-03-31', '2027-01-01', '2027-01-31'));
const borrowers = new Map([[L, [A]]]);
const read = (
  pr: string,
  splits: readonly LoanInterestSplit[],
  sets: readonly LoanAllocationSet[],
  ownerships: readonly ViewOwnership[],
  extra: Partial<TaxYearRead> = {},
) => readOf(pr, splits, views(sets), { ownerships, loanBorrowers: borrowers, depreciation: NO_DEPRECIATION(2028), ...extra });
const flag = (v: TaxYearView, code = 'LOAN_LETTING_ENDED_REVIEW') => v.flags.filter((f) => f.code === code).map((f) => f.details);
const opens = (v: TaxYearView, code: string) => v.review.open.some((o) => o.code === code);
const lines = (v: TaxYearView) => (interestLine(v)?.items ?? []).map((i) => i.lineAmount?.amount ?? null);
const ownersOf = (v: TaxYearView) => (v.owners ?? []).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);

describe('rule 6: the open year flag LOAN_LETTING_ENDED_REVIEW in P’s tax-year views', () => {
  const s = april();
  it('open in P1’s 2028 view with { loanId, lettingEndedOn, splitIds }, the year not final; the figures as the sets give them', () => {
    const v = viewOf(read(P1, [march, s], [S1], SOLD), 2028);
    expect(flag(v)).toEqual([{ loanId: L, lettingEndedOn: E, splitIds: [s.item.sourceId] }]);
    expect([v.review.open, v.review.final]).toEqual([[{ code: 'LOAN_LETTING_ENDED_REVIEW', count: 1 }], false]);
    expect(lines(v)).toEqual(['225.00', '300.00']);
    // The owner level shows the year flag unfiltered, as every year flag.
    expect(flag(viewOf(read(P1, [march, s], [S1], SOLD), 2028, B))).toEqual(flag(v));
  });

  it('not in the view of P2, the other PropertyReference of the set (question 2), nor without a split from E', () => {
    expect(flag(viewOf(read(P2, [s], [S1], [own(C, '1/1', '2026-01-01')]), 2028))).toEqual([]);
    expect(flag(viewOf(read(P1, [march], [S1], SOLD), 2028))).toEqual([]);
    // A split booked after E whose recorded period lies wholly before E does not reach it.
    const late = split('100.00', '2028-04-05', recorded('2028-03-01', '2028-03-31'));
    expect(flag(viewOf(read(P1, [late], [S1], SOLD), 2028))).toEqual([]);
    // Without the borrowers (a read that does not carry them), nothing is derived.
    expect(flag(viewOf(readOf(P1, [s], views([S1]), { ownerships: SOLD }), 2028))).toEqual([]);
  });

  it('a split period across E reaches it; a later year with a split is flagged as well', () => {
    const across = split('450.00', '2028-04-15', recorded('2028-03-16', '2028-04-15'));
    expect(flag(viewOf(read(P1, [across], [S1], SOLD), 2028))).toEqual([{ loanId: L, lettingEndedOn: E, splitIds: [across.item.sourceId] }]);
    const next = split('500.00', '2029-01-31', scheduled('2029-01-31', '2027-01-01', '2027-01-31'));
    expect(flag(viewOf(read(P1, [next], [S1], SOLD, { depreciation: NO_DEPRECIATION(2029) }), 2029))).toEqual([
      { loanId: L, lettingEndedOn: E, splitIds: [next.item.sourceId] },
    ]);
  });

  it('resolved by a set from E: no flag and final; a set from E + 1 leaves it open; no end of letting (partial sale): none', () => {
    const resolved = viewOf(read(P1, [s], [S1_ALONE, S2B], SOLD), 2028);
    expect([flag(resolved), resolved.review.final]).toEqual([[], true]);
    const later = outside(set('2028-04-02', [[P1, '1/6']]), '5/6');
    expect(flag(viewOf(read(P1, [s], [S1_ALONE, later], SOLD), 2028))).toHaveLength(1);
    expect(flag(viewOf(read(P1, [s], [S1_ALONE], PARTIAL), 2028))).toEqual([]);
  });
});

describe('rule 9: LOAN_INTEREST_OUTSIDE_LETTING for a split wholly outside letting under a set from E', () => {
  it('Case C: April’s 600.00 is ELSEWHERE in P1’s view and listed by the informative flag; no figure', () => {
    const s = april();
    const v = viewOf(read(P1, [s], [S1_ALONE, S2C], SOLD), 2028);
    expect(lines(v)).toEqual([]);
    expect(flag(v, 'LOAN_INTEREST_OUTSIDE_LETTING')).toEqual([
      { loanIds: [L], interestTotal: { amount: '600.00', currency: 'EUR' }, splitIds: [s.item.sourceId] },
    ]);
    expect(opens(v, 'LOAN_INTEREST_OUTSIDE_LETTING')).toBe(false);
    // Resolved by S2C (from E exactly): no review flag; the year is final.
    expect([flag(v), v.review.final]).toEqual([[], true]);
  });

  it('not without an end of letting (self-use, the borrower keeps P), nor in another PropertyReference’s view', () => {
    const s = april();
    const selfUse = outside(set(E, []), '1/1', { lettingEnd: 'SELF_USE' });
    expect(
      flag(viewOf(read(P1, [s], [S1_ALONE, selfUse], [own(A, '1/2', '2026-01-01'), own(B, '1/2', '2026-01-01')]), 2028), 'LOAN_INTEREST_OUTSIDE_LETTING'),
    ).toEqual([]);
    const both = [S1, outside(set(E, []), '1/1')];
    expect(flag(viewOf(read(P2, [s], both, [own(C, '1/1', '2026-01-01')]), 2028), 'LOAN_INTEREST_OUTSIDE_LETTING')).toEqual([]);
  });
});

describe('rule 8 and rule 10: the day accrual across E and the receivers of the days from E', () => {
  it('the example’s period across E (March 16 – April 15, 450.00, Case B): P 268.55, outside letting 181.45, to the cent', () => {
    const across = split('450.00', '2028-04-15', recorded('2028-03-16', '2028-04-15'));
    const v = viewOf(read(P1, [across], [S1_ALONE, S2B], SOLD), 2028);
    const item = interestLine(v)?.items[0];
    expect([item?.lineAmount?.amount, item?.loanAllocation?.outsideLetting]).toEqual(['268.55', { share: '25/62', part: eur('181.45') }]);
    // P's 268.55 split by the day weights 16/31 and 15/186 (32/37, 5/37): from E 36.29 to the borrowers among the owners
    // on E − 1 (A, B: A alone). Before E 232.26 to the borrowers among the owners on the booking date (B, C): none, so
    // NOT_OWNED with the open flag naming A (VC-X-146, rules 5 and 7; before: A 18.15, B 134.27, C 116.13).
    expect(ownersOf(v)).toEqual([[A, '36.29']]);
    expect(v.notOwned?.werbungskosten.total.amount).toBe('232.26');
    expect(item?.flags.filter((f) => f.code === 'LOAN_BORROWER_NOT_OWNER')).toEqual([
      { code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId: L, borrowersNotOwners: [A] } },
    ]);
  });

  it('the co-owner example (Case B, edge case 8 of VC-X-146): April’s P part 100.00 to A alone; B and C nothing, in no view', () => {
    const v = viewOf(read(P1, [april()], [S1_ALONE, S2B], SOLD), 2028);
    expect(lines(v)).toEqual(['100.00']);
    // VC-X-146 (rule 5): the borrowers among the owners on E − 1 (A, B) are A alone (before: A 50.00, B 50.00).
    expect([ownersOf(v), v.notOwned]).toEqual([[[A, '100.00']], null]);
    const views = [A, B, C].map((p) => viewOf(read(P1, [april()], [S1_ALONE, S2B], SOLD), 2028, p));
    // A's `share` stays the Ownership's share (rule 8).
    expect(views.map((x) => interestLine(x)?.items.map((i) => [i.share?.share, i.share?.amount?.amount]) ?? [])).toEqual([[['1/2', '100.00']], [], []]);
  });

  it('the buyer not recorded: NOT_OWNED receives nothing of the days from E, and the year is not incomplete', () => {
    const v = viewOf(read(P1, [april()], [S1_ALONE, S2B], UNRECORDED), 2028);
    // VC-X-146 (rule 5): A alone (before: A 50.00, B 50.00).
    expect([ownersOf(v), v.notOwned, flag(v, 'OWNERSHIP_INCOMPLETE')]).toEqual([[[A, '100.00']], null, []]);
  });

  it('the days before E to the borrowers among the owners on the booking date (VC-X-146, rule 5)', () => {
    // March, booked before E: the owners A and B, the borrower A alone (before: A 225.00, B 225.00).
    expect(ownersOf(viewOf(read(P1, [march], [S1_ALONE], SOLD), 2028))).toEqual([[A, '450.00']]);
    // March's days booked after E: the owners on the booking date are B and C, no borrower among them, so NOT_OWNED with
    // the open flag naming A (rule 7, question 4; before: B 50.00, C 50.00).
    const late = split('100.00', '2028-04-05', recorded('2028-03-01', '2028-03-31'));
    const v = viewOf(read(P1, [late], [S1_ALONE], SOLD), 2028);
    expect([ownersOf(v), v.notOwned?.werbungskosten.total.amount, opens(v, 'LOAN_BORROWER_NOT_OWNER'), v.review.final]).toEqual([[], '100.00', true, false]);
  });

  it('no E (a borrower keeps a share) and self-use: the borrowers among the owners on the booking date (VC-X-146)', () => {
    // A 1/4, B 1/2 and C 1/4 on the booking date; the borrower A alone (before: A 150.00, B 300.00, C 150.00).
    expect(ownersOf(viewOf(read(P1, [april()], [S1_ALONE], PARTIAL), 2028))).toEqual([[A, '600.00']]);
    // Self-use from 2028-04-16 by a set wholly outside letting: no E, the part before it to the owners on the booking date.
    const selfUse = outside(set('2028-04-16', []), '1/1', { lettingEnd: 'SELF_USE' });
    const kept = [own(A, '1/2', '2026-01-01'), own(B, '1/2', '2026-01-01')];
    const v = viewOf(read(P1, [april()], [S1_ALONE, selfUse], kept), 2028);
    // VC-X-146: A alone (before: A 150.00, B 150.00).
    expect([lines(v), ownersOf(v), flag(v)]).toEqual([['300.00'], [[A, '300.00']], []]);
  });
});

describe('rule 10 and the fingerprints (§58G): an acknowledged year moved by rule 10 shows as changed', () => {
  const s = april();
  const S2_RECORDED = '2029-02-01T10:00:00Z';
  const histories = (sets: readonly LoanAllocationSet[]): AllocationSetHistory[] =>
    sets.map((x, i) => ({
      set: x,
      records: [{ auditRecordId: `r-${i}`, action: 'CREATED', occurredAt: new Date(i === 0 ? '2026-01-01T10:00:00Z' : S2_RECORDED) }],
    }));
  const input = (ownerships: readonly ViewOwnership[] | undefined, borrowerPartyIds: readonly string[] = [A]): PartChangeInput => ({
    loans: [
      {
        loanId: L,
        candidates: [{ sourceId: s.item.sourceId, bookingDate: (s.item as TaxMeaning).bookingDate, amount: s.item.amount, period: s.period }],
        sets: histories([S1_ALONE, S2B]),
        ...(ownerships === undefined ? {} : { borrowerPartyIds }),
      },
    ],
    ...(ownerships === undefined ? {} : { ownerships }),
  });
  const changeOf = (i: PartChangeInput): PartChange => {
    const [c] = partChanges(i, 2028, { propertyReferenceId: P1, fingerprinter }).changes;
    if (c === undefined) throw new Error('no change');
    return c;
  };
  const ack = (c: PartChange): TaxYearAcknowledgement => ({
    acknowledgementId: 'ack-115',
    propertyReferenceId: P1,
    year: 2028,
    status: 'ACTIVE',
    change: {
      auditRecordId: c.auditRecordId,
      kind: c.kind,
      entityType: c.entityType,
      entityId: c.entityId,
      recordedAt: c.amendedAt,
      fingerprint: c.changeFingerprint,
      items: c.items,
    },
    reason: 'Erklärung noch nicht abgegeben (synthetisch)',
    acknowledgedAt: new Date('2029-03-01T10:00:00Z'),
    acknowledgedBy: 'anna@example.com',
    withdrawnAt: null,
    withdrawnBy: null,
    withdrawReason: null,
    version: 1,
  });
  const viewWith = (ownerships: readonly ViewOwnership[], acknowledged: PartChange, borrowerPartyIds: readonly string[] = [A]) =>
    viewOf(
      read(P1, [s], [S1_ALONE, S2B], ownerships, {
        loanAllocationSets: new Map([[L, withValidUntil([S1_ALONE, S2B])]]),
        loanBorrowers: new Map([[L, borrowerPartyIds]]),
        parts: input(ownerships, borrowerPartyIds),
        acknowledgements: [ack(acknowledged)],
      }),
      2028,
    );
  const entry = (v: TaxYearView) => (flag(v, 'PROPERTY_PART_CHANGED')[0] as { acknowledgement: unknown; items: unknown[] }[])[0];

  it('S2 appended after 2028: P1 600.00 → 100.00 either way; with the end of letting the fingerprint differs from before', () => {
    const [before, after] = [changeOf(input(undefined)), changeOf(input(SOLD))];
    expect([before.items[0]?.partBefore, before.items[0]?.partAfter]).toEqual([eur('600.00'), eur('100.00')]);
    // VC-X-146 (rule 5): the borrower A alone among the owners on E − 1 (before: A and B half each on both sides).
    expect(after.items[0]?.receivers).toEqual({ before: [{ ownerKey: A, cents: 60_000n }], after: [{ ownerKey: A, cents: 10_000n }] });
    expect(after.changeFingerprint).not.toBe(before.changeFingerprint);
    // An acknowledgement of the fingerprint as it was before rule 10 no longer matches: the year shows as changed.
    const v = viewWith(SOLD, before);
    expect([entry(v)?.acknowledgement, opens(v, 'PROPERTY_PART_CHANGED'), v.review.final]).toEqual([null, true, false]);
    // The flag's entry keeps its shape (the receivers are hashed, never shown).
    expect(Object.keys(entry(v)?.items[0] as object)).toEqual(['sourceType', 'sourceId', 'taxYear', 'stateBefore', 'partBefore', 'stateAfter', 'partAfter']);
    // Acknowledged anew with the current fingerprint: informative again.
    expect(entry(viewWith(SOLD, after))?.acknowledgement).not.toBeNull();
  });

  it('without an end of letting and every owner a borrower, the fingerprint is the one of before: the acknowledgement holds', () => {
    const [before, now] = [changeOf(input(undefined)), changeOf(input(PARTIAL, [A, B, C]))];
    expect([now.items[0]?.receivers, now.changeFingerprint]).toEqual([undefined, before.changeFingerprint]);
    expect(entry(viewWith(PARTIAL, before, [A, B, C]))?.acknowledgement).not.toBeNull();
  });

  it('VC-X-146 rule 11 and question 3: without an end of letting but not every owner a borrower, the receivers are hashed and the acknowledgement reopens', () => {
    const [before, now] = [changeOf(input(undefined)), changeOf(input(PARTIAL))];
    // A alone of A 1/4, B 1/2 and C 1/4 on the booking date: 600.00 → 100.00 to A only.
    expect(now.items[0]?.receivers).toEqual({ before: [{ ownerKey: A, cents: 60_000n }], after: [{ ownerKey: A, cents: 10_000n }] });
    expect(now.changeFingerprint).not.toBe(before.changeFingerprint);
    const v = viewWith(PARTIAL, before);
    expect([entry(v)?.acknowledgement, opens(v, 'PROPERTY_PART_CHANGED'), v.review.final]).toEqual([null, true, false]);
    expect(entry(viewWith(PARTIAL, now))?.acknowledgement).not.toBeNull();
  });
});

describe('rule 10 and §58P (K1): a terms record that moves only the receivers is a part change', () => {
  /** Loan L monthly at month end from 2027 (Tm, known in 2028); Tn, recorded in 2029, pays on the 15th from 2028-03-01. */
  const TM = terms('0000e115-0000-4000-8000-0000000000a1', { repaymentModel: 'INTEREST_ONLY', scheduledPayment: null, firstPaymentDate: day('2027-01-31') });
  const TN = terms('0000e115-0000-4000-8000-0000000000a2', {
    validFrom: day('2028-03-01'),
    repaymentModel: 'INTEREST_ONLY',
    scheduledPayment: null,
    firstPaymentDate: day('2028-04-15'),
  });
  const c = loanCase({
    terms: [
      { period: TM, validNow: true, records: [rec('r-tm', 'CREATED', '2027-01-02T10:00:00Z')] },
      { period: TN, validNow: true, records: [rec('r-tn', 'CREATED', '2029-02-10T09:00:00Z')] },
    ],
    sets: [{ set: S1_P1, records: [rec('r-s1', 'CREATED', '2027-01-02T10:00:00Z')] }],
    debits: [{ amount: '450.00', bookingDate: '2028-04-12' }],
  });
  const input = (ownerships: readonly ViewOwnership[]): PartChangeInput => ({
    loans: c.input.loans.map((l) => ({ ...l, borrowerPartyIds: [A] })),
    ownerships,
  });
  const changes = (i: PartChangeInput) => partChanges(i, 2028, { propertyReferenceId: P1, fingerprinter, registry: TAX_RULES }).changes;

  it('the period moves from March (before E) to 2028-03-01 – 04-15 (across E); P1’s part stays 450.00, the receivers move', () => {
    expect(c.splits[0]?.period).toEqual({ from: '2028-03-01', until: '2028-04-15', source: 'LOAN_SCHEDULE' });
    const [change, ...rest] = changes(input(SOLD));
    expect(rest).toEqual([]);
    expect([change?.kind, change?.auditRecordId, change?.entityId]).toEqual(['LOAN_TERMS_PART_ADDED', 'r-tn', TN.id]);
    const item = change?.items[0];
    expect([item?.stateBefore, item?.partBefore, item?.stateAfter, item?.partAfter]).toEqual(['ATTRIBUTED', eur('450.00'), 'ATTRIBUTED', eur('450.00')]);
    // VC-X-146 (rules 5, 7 and 11). Before: no days from E; the booking date's owners (B, C) have no borrower among them,
    // so NOT_OWNED, which differs from §58C's distribution and is hashed. After: 31/46 of 450.00 (303.26) the same way to
    // NOT_OWNED, 15/46 (146.74) to the borrower among the owners on E − 1 (A). (Before VC-X-146: no receivers before;
    // after A 73.37, B 225.00, C 151.63.)
    expect(item?.receivers).toEqual({
      before: [{ ownerKey: 'NOT_OWNED', cents: 45_000n }],
      after: [
        { ownerKey: 'NOT_OWNED', cents: 30_326n },
        { ownerKey: A, cents: 14_674n },
      ],
    });
  });

  it('without an end of letting (a borrower keeps a share) nothing moves: no part change', () => {
    expect(changes(input(PARTIAL))).toEqual([]);
  });
});

describe('partMoved (K1): equal cents with other receivers moved', () => {
  const at = (cents: bigint, receivers?: readonly OwnerCents[]): Part => ({
    state: 'ATTRIBUTED',
    part: moneyOfCents(cents, 'EUR'),
    ...(receivers === undefined ? {} : { receivers }),
  });
  const ab = [
    { ownerKey: A, cents: 5_000n },
    { ownerKey: B, cents: 5_000n },
  ];
  const bc = [
    { ownerKey: B, cents: 5_000n },
    { ownerKey: C, cents: 5_000n },
  ];
  it('other receivers: moved; the same receivers: not; receivers on one side only: moved; on neither: not', () => {
    expect(partMoved(at(10_000n, ab), at(10_000n, bc))).toBe(true);
    expect(partMoved(at(10_000n, ab), at(10_000n, [...ab]))).toBe(false);
    expect(partMoved(at(10_000n), at(10_000n, ab))).toBe(true);
    expect(partMoved(at(10_000n, ab), at(10_000n))).toBe(true);
    expect(partMoved(at(10_000n), at(10_000n))).toBe(false);
  });
});
