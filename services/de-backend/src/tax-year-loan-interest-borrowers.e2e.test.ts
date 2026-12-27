import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';
import { codes, type Json as View } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-146 end to end, wired as in main.ts (api/taxation.md §58D "Amendment of 2026-12-27: interest goes to the borrowers
 * among the owners"; Entscheidung des Projektinhabers, 2026-12-27, Abend, questions 1–6 as proposed): P1 owned by A and B
 * 1/2 each; Loan L of borrower A alone with a set P1 1/1 from 2024-01-01; 1,000.00 interest booked 2025-06-30. The
 * interest goes to A alone; an amend of L's borrowers to A and B moves the owners' figures back to half each; a borrower
 * who is no owner of P1 raises the open item flag `LOAN_BORROWER_NOT_OWNER`. P1's figures never move. Synthetic Parties,
 * ids, texts and amounts only.
 */
const P1 = '0000a146-0000-4000-8000-0000000000c1';
const [A, B, D] = ['0000b146-0000-4000-8000-0000000000ca', '0000b146-0000-4000-8000-0000000000cb', '0000b146-0000-4000-8000-0000000000cd'];
const BANK = '0000b146-0000-4000-8000-0000000000c9';

describe.skipIf(databaseUrl === undefined)('the interest of a Loan goes to its borrowers among the owners (VC-X-146)', { timeout: 30_000 }, () => {
  const { ctx, call, json, eur } = usePhase2App('tax_year_loan_interest_borrowers_e2e', { taxStatements: true });
  let pool: pg.Pool;
  const created = async (path: string, body: unknown, key: string) =>
    (await json<Record<string, string>>(await call(REALM_A, 'POST', path, body), 201))[key] as string;
  const view = async (owner?: string) =>
    json<View>(await call(REALM_A, 'GET', `/property-references/${P1}/tax-years/2025${owner === undefined ? '' : `?ownerPartyId=${owner}`}`), 200);
  const interest = (v: View) => (v.werbungskosten.lines.find((l: View) => l.taxCategory === 'LOAN_INTEREST')?.items ?? []) as View[];
  const interestTotal = (v: View) => v.werbungskosten.lines.find((l: View) => l.taxCategory === 'LOAN_INTEREST')?.total.amount;
  const ownersOf = (v: View) => (v.owners as View[]).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);
  const amend = async (borrowerPartyIds: readonly string[]) => json(await call(REALM_A, 'POST', `/loans/${loanId}/amend`, { borrowerPartyIds }), 200);
  let loanId: string;
  let splitId: string;

  beforeAll(async () => {
    ({ pool } = ctx);
    await pool.query(
      `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
      [P1, REALM_A, '6512f0c2a1b2c3d4e5f6c146'],
    );
    for (const [id, display, type] of [
      [A, 'Eigentümerin A', 'PERSON'],
      [B, 'Miteigentümer B', 'PERSON'],
      [D, 'Ehepartner D', 'PERSON'],
      [BANK, 'Bank Beispiel', 'ORGANIZATION'],
    ] as const) {
      await pool.query(`INSERT INTO party (id, mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, $2, $3, $4, 'ACTIVE', 'x')`, [
        id,
        REALM_A,
        type,
        display,
      ]);
    }
    for (const party of [A, B])
      await created('/ownerships', { propertyReferenceId: P1, ownerPartyId: party, share: '1/2', validFrom: '2024-01-01' }, 'ownershipId');
    const giro = await created('/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }, 'financialAccountId');
    loanId = await created('/loans', { lenderPartyId: BANK, borrowerPartyIds: [A], principalOriginal: eur('100000.00'), startDate: '2024-01-01' }, 'loanId');
    await created(
      `/loans/${loanId}/terms`,
      { validFrom: '2024-01-01', interestRate: '3.000', repaymentModel: 'INTEREST_ONLY', firstPaymentDate: '2024-01-31' },
      'termsId',
    );
    await created(`/loans/${loanId}/allocations`, { validFrom: '2024-01-01', allocations: [{ propertyReferenceId: P1, share: '1/1' }] }, 'allocationSetId');
    const t = await created(
      '/transactions',
      { financialAccountId: giro, amount: eur('1000.00'), direction: 'OUTFLOW', bookingDate: '2025-06-30' },
      'transactionId',
    );
    const res = await json<{ splits: { splitId: string }[] }>(
      await call(REALM_A, 'PUT', `/transactions/${t}/splits`, { splits: [{ amount: eur('1000.00'), financialCategoryCode: 'LOAN_INTEREST', loanId }] }),
      200,
    );
    await json(await call(REALM_A, 'POST', `/transactions/${t}/confirm`), 200);
    splitId = res.splits[0]?.splitId as string;
  });

  it('borrower A alone: A 1,000.00, B nothing and not listed in B’s view; P1’s 1,000.00 unchanged; no open point of its own', async () => {
    const v = await view();
    expect([interestTotal(v), ownersOf(v), v.notOwned]).toEqual(['1000.00', [[A, '1000.00']], null]);
    expect(codes(v.review.open)).not.toContain('LOAN_BORROWER_NOT_OWNER');
    expect(interest(await view(A)).map((i) => [i.sourceId, i.share.share, i.share.amount.amount])).toEqual([[splitId, '1/2', '1000.00']]);
    const b = await view(B);
    expect([interest(b), interestTotal(b)]).toEqual([[], '0.00']);
  });

  it('an amend of the borrowers to A and B moves the owners’ figures back to half each (question 6: for every date)', async () => {
    await amend([A, B]);
    const v = await view();
    expect([interestTotal(v), ownersOf(v)]).toEqual([
      '1000.00',
      [
        [A, '500.00'],
        [B, '500.00'],
      ],
    ]);
    expect(interest(await view(B)).map((i) => [i.share.share, i.share.amount.amount])).toEqual([['1/2', '500.00']]);
  });

  it('a borrower who is no owner (D): the open item flag naming D at P1 and in A’s view; the year not final', async () => {
    await amend([A, D]);
    const v = await view();
    expect([interestTotal(v), ownersOf(v)]).toEqual(['1000.00', [[A, '1000.00']]]);
    const flag = interest(v)[0]?.flags.find((f: View) => f.code === 'LOAN_BORROWER_NOT_OWNER');
    expect(flag).toEqual({ code: 'LOAN_BORROWER_NOT_OWNER', level: 'OPEN', details: { loanId, borrowersNotOwners: [D] } });
    expect([codes(v.review.open), v.review.final]).toEqual([expect.arrayContaining(['LOAN_BORROWER_NOT_OWNER']), false]);
    const a = await view(A);
    expect([codes(a.review.open), a.review.final]).toEqual([expect.arrayContaining(['LOAN_BORROWER_NOT_OWNER']), false]);
    // Realm B sees neither the PropertyReference nor its year.
    expect((await call(REALM_B, 'GET', `/property-references/${P1}/tax-years/2025`)).status).toBe(404);
  });
});
