import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';
import { codes, type Json as View } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-115 end to end, wired as in main.ts (api-design.md §58V "Amendment of 2026-12-22", rules 6, 9 and 10;
 * Entscheidung des Projektinhabers, 2026-12-22, questions 2 and 6): the tax-year views of a sold PropertyReference. P1
 * owned by A and B 1/2 each, P2 by A; Loan L of borrower A with S1 (P1 1/2, P2 1/2), Loan L2 of A with P1 1/1, both from
 * 2024-01-01, monthly interest due on the last day. S2 of L from 2025-04-01 (P1 1/12, P2 1/2, outside letting 5/12) is
 * appended after 2025 (a part change of 2025, acknowledged); then A's half of P1 is sold to C with the transfer on
 * 2025-04-01 (E). Since VC-X-146 (§58D Amendment of 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27, Abend)
 * the interest goes to the borrowers among the owners, A alone here: the owners' figures below changed explicitly with it.
 * Synthetic Parties, ids, texts and amounts only.
 */
const P1 = '0000a115-0000-4000-8000-0000000000c1';
const P2 = '0000a115-0000-4000-8000-0000000000c2';
const [A, B, C] = ['0000b115-0000-4000-8000-0000000000ca', '0000b115-0000-4000-8000-0000000000cb', '0000b115-0000-4000-8000-0000000000cc'];
const BANK = '0000b115-0000-4000-8000-0000000000c9';
const E = '2025-04-01';
const EVIDENCE = ['Notarvertrag Verkauf vom 2025-02-01, Übergang 2025-04-01 (synthetisch)'];

describe.skipIf(databaseUrl === undefined)('the tax-year views after the end of letting (VC-X-115, §58V amendment)', { timeout: 30_000 }, () => {
  const { ctx, call, json, eur } = usePhase2App('tax_year_loan_letting_end_e2e', { taxStatements: true });
  let pool: pg.Pool;
  const created = async (path: string, body: unknown, key: string) =>
    (await json<Record<string, string>>(await call(REALM_A, 'POST', path, body), 201))[key] as string;
  const view = async (pr: string, owner?: string) =>
    json<View>(await call(REALM_A, 'GET', `/property-references/${pr}/tax-years/2025${owner === undefined ? '' : `?ownerPartyId=${owner}`}`), 200);
  const interest = (v: View) => (v.werbungskosten.lines.find((l: View) => l.taxCategory === 'LOAN_INTEREST')?.items ?? []) as View[];
  const ownersOf = (v: View) => (v.owners as View[]).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);
  const flagsOf = (v: View, code: string) => (v.flags as View[]).filter((f) => f.code === code).map((f) => f.details);
  /** S2's entry of `PROPERTY_PART_CHANGED` (S1 and L2's first set, appended after 2025 too, are entries of their own). */
  const s2Entry = (v: View): View => (flagsOf(v, 'PROPERTY_PART_CHANGED')[0] as View[]).find((e) => e.entityId === ids['S2']);
  const ids: Record<string, string> = {};
  let giro: string;
  const own = new Map<string, string>();

  const loan = async (allocations: readonly { propertyReferenceId: string; share: string }[]) => {
    const id = await created('/loans', { lenderPartyId: BANK, borrowerPartyIds: [A], principalOriginal: eur('100000.00'), startDate: '2024-01-01' }, 'loanId');
    await created(
      `/loans/${id}/terms`,
      { validFrom: '2024-01-01', interestRate: '3.000', repaymentModel: 'INTEREST_ONLY', firstPaymentDate: '2024-01-31' },
      'termsId',
    );
    await created(`/loans/${id}/allocations`, { validFrom: '2024-01-01', allocations }, 'allocationSetId');
    return id;
  };
  const debit = async (bookingDate: string, amount: string, loanId: string) => {
    const t = await created('/transactions', { financialAccountId: giro, amount: eur(amount), direction: 'OUTFLOW', bookingDate }, 'transactionId');
    const res = await json<{ splits: { splitId: string }[] }>(
      await call(REALM_A, 'PUT', `/transactions/${t}/splits`, { splits: [{ amount: eur(amount), financialCategoryCode: 'LOAN_INTEREST', loanId }] }),
      200,
    );
    await json(await call(REALM_A, 'POST', `/transactions/${t}/confirm`), 200);
    return res.splits[0]?.splitId as string;
  };

  beforeAll(async () => {
    ({ pool } = ctx);
    for (const [i, id] of [P1, P2].entries()) {
      await pool.query(
        `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
        [id, REALM_A, `6512f0c2a1b2c3d4e5f6c11${i + 1}`],
      );
    }
    for (const [id, display, type] of [
      [A, 'Eigentümerin A', 'PERSON'],
      [B, 'Miteigentümer B', 'PERSON'],
      [C, 'Käuferin C', 'PERSON'],
      [BANK, 'Bank Beispiel', 'ORGANIZATION'],
    ] as const) {
      await pool.query(`INSERT INTO party (id, mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, $2, $3, $4, 'ACTIVE', 'x')`, [
        id,
        REALM_A,
        type,
        display,
      ]);
    }
    for (const [key, pr, party, share] of [
      ['A1', P1, A, '1/2'],
      ['B1', P1, B, '1/2'],
      ['A2', P2, A, '1/1'],
    ] as const) {
      own.set(key, await created('/ownerships', { propertyReferenceId: pr, ownerPartyId: party, share, validFrom: '2024-01-01' }, 'ownershipId'));
    }
    giro = await created('/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }, 'financialAccountId');
    ids['L'] = await loan([
      { propertyReferenceId: P1, share: '1/2' },
      { propertyReferenceId: P2, share: '1/2' },
    ]);
    ids['L2'] = await loan([{ propertyReferenceId: P1, share: '1/1' }]);
    ids['march'] = await debit('2025-03-31', '450.00', ids['L']);
    ids['april'] = await debit('2025-04-30', '600.00', ids['L']);
    ids['may'] = await debit('2025-05-31', '100.00', ids['L2']);
  });

  it('before the sale: no review; S2 appended after 2025 moves P1’s April part 300.00 → 50.00, acknowledged; the owners on the booking date', async () => {
    expect(flagsOf(await view(P1), 'LOAN_LETTING_ENDED_REVIEW')).toEqual([]);
    ids['S2'] = await created(
      `/loans/${ids['L']}/allocations`,
      {
        validFrom: E,
        allocations: [
          { propertyReferenceId: P1, share: '1/12' },
          { propertyReferenceId: P2, share: '1/2' },
        ],
        outsideLetting: { share: '5/12' },
        useEvidence: EVIDENCE,
      },
      'allocationSetId',
    );
    const v = await view(P1);
    const entry = s2Entry(v);
    expect(entry.items.map((i: View) => [i.sourceId, i.partBefore.amount, i.partAfter.amount])).toEqual([[ids['april'], '300.00', '50.00']]);
    const ack = await json<View>(
      await call(REALM_A, 'POST', `/property-references/${P1}/tax-years/2025/acknowledgements`, {
        auditRecordId: entry.auditRecordId,
        kind: entry.kind,
        expectedFingerprint: entry.changeFingerprint,
        reason: 'Erklärung noch nicht abgegeben (synthetisch)',
      }),
      201,
    );
    ids['ack'] = ack.acknowledgementId as string;
    ids['fingerprint'] = entry.changeFingerprint as string;
    const acknowledged = await view(P1);
    expect(s2Entry(acknowledged).acknowledgement?.acknowledgementId).toBe(ids['ack']);
    // March 225.00, April 50.00, May 100.00 (L2): the borrower A among the owners on the booking dates, A alone
    // (VC-X-146; before: A 187.50, B 187.50).
    expect(ownersOf(acknowledged)).toEqual([[A, '375.00']]);
  });

  it('after the sale (E = 2025-04-01): the open review of L2 only in P1’s views; the days from E to A, B and C nothing', async () => {
    await json(
      await call(REALM_A, 'POST', `/property-references/${P1}/ownership-changes`, {
        effectiveDate: E,
        reason: 'Verkauf des Anteils von A (synthetisch)',
        close: [own.get('A1')],
        create: [{ ownerPartyId: C, share: '1/2' }],
      }),
      201,
    );
    const v = await view(P1);
    // L is resolved by S2 (from E exactly); L2's review is open and holds the year open.
    expect(flagsOf(v, 'LOAN_LETTING_ENDED_REVIEW')).toEqual([{ loanId: ids['L2'], lettingEndedOn: E, splitIds: [ids['may']] }]);
    expect([codes(v.review.open), v.review.final]).toEqual([expect.arrayContaining(['LOAN_LETTING_ENDED_REVIEW']), false]);
    // March (before E, booked before it), April's 50.00 and May's 100.00 (from E) to the borrower A among the owners on
    // the booking date and on E − 1; B and C nothing (VC-X-146; before: A and B half each).
    expect(interest(v).map((i) => [i.sourceId, i.lineAmount.amount])).toEqual([
      [ids['march'], '225.00'],
      [ids['april'], '50.00'],
      [ids['may'], '100.00'],
    ]);
    expect([ownersOf(v), v.notOwned]).toEqual([[[A, '375.00']], null]);
    expect(interest(await view(P1, C))).toEqual([]);
    expect(interest(await view(P1, B))).toEqual([]);
    // A's `share` stays the Ownership's share (§58D Amendment of 2026-12-27, rule 8).
    expect(interest(await view(P1, A)).map((i) => [i.sourceId, i.share.share, i.share.amount.amount])).toEqual([
      [ids['march'], '1/2', '225.00'],
      [ids['april'], '1/2', '50.00'],
      [ids['may'], '1/2', '100.00'],
    ]);
    // P2 (A keeps it) has no end of letting: no review, its figures by the booking date.
    const v2 = await view(P2);
    expect([flagsOf(v2, 'LOAN_LETTING_ENDED_REVIEW'), ownersOf(v2)]).toEqual([[], [[A, '525.00']]]);
  });

  it('the acknowledged part change of 2025 still matches: its receivers were A alone before the sale and are after it', async () => {
    // VC-X-146 (rule 11): before the sale the receivers already differed from §58C's distribution (A alone of A and B),
    // so they were hashed; after it rule 10 gives the days from E to the borrower among the owners on E − 1, A alone
    // again. The fingerprint is the same, the acknowledgement holds. (Before VC-X-146: the sale moved the fingerprint.)
    const v = await view(P1);
    const entry = s2Entry(v);
    expect([entry.changeFingerprint === ids['fingerprint'], entry.acknowledgement?.acknowledgementId]).toEqual([true, ids['ack']]);
    expect(entry.items.map((i: View) => [i.sourceId, i.partBefore.amount, i.partAfter.amount])).toEqual([[ids['april'], '300.00', '50.00']]);
    // The entry's items keep their shape and parts; the receivers are hashed only.
    expect(entry.items.map((i: View) => Object.keys(i))).toEqual([
      ['sourceType', 'sourceId', 'taxYear', 'stateBefore', 'partBefore', 'stateAfter', 'partAfter'],
    ]);
  });

  it('rule 9: L2 wholly outside letting from E resolves its review; May is listed by LOAN_INTEREST_OUTSIDE_LETTING, in no figure', async () => {
    await created(
      `/loans/${ids['L2']}/allocations`,
      { validFrom: E, allocations: [], outsideLetting: { share: '1/1' }, useEvidence: EVIDENCE },
      'allocationSetId',
    );
    const v = await view(P1);
    expect(flagsOf(v, 'LOAN_LETTING_ENDED_REVIEW')).toEqual([]);
    expect(interest(v).map((i) => i.sourceId)).toEqual([ids['march'], ids['april']]);
    expect(flagsOf(v, 'LOAN_INTEREST_OUTSIDE_LETTING')).toEqual([
      { loanIds: [ids['L'], ids['L2']].sort(), interestTotal: eur('350.00'), splitIds: [ids['april'], ids['may']].sort() },
    ]);
    expect(codes(v.review.open)).not.toContain('LOAN_LETTING_ENDED_REVIEW');
    // Realm B sees neither the PropertyReference nor its year.
    expect((await call(REALM_B, 'GET', `/property-references/${P1}/tax-years/2025`)).status).toBe(404);
  });
});
