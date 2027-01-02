import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { conditional } from './api/conditional-read.test-support.js';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-115 through the HTTP API and the database (api-design.md §58V "Amendment of 2026-12-22", rules 6 and 7, "Tests the
 * implementation needs": the review and the proposal; Entscheidung des Projektinhabers, 2026-12-22, questions 1, 2, 3
 * and 5). The section's example with synthetic figures: Loan L of borrower A, 180,000.00 from 2027-01-01, no payment
 * before the sale, so §41.6's `actual` on E − 1 is 180,000.00; A sells all of P1 to C (a `CONFIRMED` Acquisition of
 * 250,000.00, transfer 2028-04-01, recorded by §26.2's change), so E = 2028-04-01. Payments are `LOAN_PRINCIPAL` splits
 * of confirmed debits. Synthetic Parties, ids, texts and amounts only.
 */
const P1 = '0000a115-0000-4000-8000-0000000000b1';
const P2 = '0000a115-0000-4000-8000-0000000000b2';
const P3 = '0000a115-0000-4000-8000-0000000000b3';
const A = '0000b115-0000-4000-8000-0000000000ba';
const C = '0000b115-0000-4000-8000-0000000000bc';
const BANK = '0000b115-0000-4000-8000-0000000000b9';
const E = '2028-04-01';
const SALE = ['Notarvertrag Verkauf vom 2028-02-01, Übergang 2028-04-01 (synthetisch)'];

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the review LOAN_LETTING_ENDED_REVIEW and its proposal (VC-X-115, §58V amendment)', () => {
  const { ctx, call, json, eur } = usePhase2App('loan_letting_ended_review_e2e');
  let pool: pg.Pool;
  let giro: string;
  const own = new Map<string, string>();
  const created = async (path: string, body: unknown, key: string) => (await json<Json>(await call(REALM_A, 'POST', path, body), 201))[key] as string;
  const loan = async () => {
    const id = await created('/loans', { lenderPartyId: BANK, borrowerPartyIds: [A], principalOriginal: eur('180000.00'), startDate: '2027-01-01' }, 'loanId');
    await allocate(id, '2027-01-01', P1);
    return id;
  };
  const allocate = (loanId: string, validFrom: string, pr: string) =>
    created(`/loans/${loanId}/allocations`, { validFrom, allocations: [{ propertyReferenceId: pr, share: '1/1' }] }, 'allocationSetId');
  const outside = (loanId: string, validFrom: string) =>
    created(`/loans/${loanId}/allocations`, { validFrom, allocations: [], outsideLetting: { share: '1/1' }, useEvidence: SALE }, 'allocationSetId');
  /** A confirmed debit of `amount` booked on `bookingDate`, one `LOAN_PRINCIPAL` split of the Loan. */
  const repay = async (loanId: string, bookingDate: string, amount: string) => {
    const t = await created('/transactions', { financialAccountId: giro, amount: eur(amount), direction: 'OUTFLOW', bookingDate }, 'transactionId');
    await json(
      await call(REALM_A, 'PUT', `/transactions/${t}/splits`, { splits: [{ amount: eur(amount), financialCategoryCode: 'LOAN_PRINCIPAL', loanId }] }),
      200,
    );
    await json(await call(REALM_A, 'POST', `/transactions/${t}/confirm`), 200);
  };
  const getLoan = async (loanId: string) => json<Json & { reviews: Json[] }>(await call(REALM_A, 'GET', `/loans/${loanId}`), 200);
  const proposal = async (loanId: string, query: string, status = 200, realm = REALM_A) =>
    json<Json & { proposal: Json | null }>(await call(realm, 'GET', `/loans/${loanId}/reviews/letting-ended?${query}`), status);
  const review = (lettingEndedOn: string, open: boolean, resolvedBySetId: string | null, pr = P1) => ({
    code: 'LOAN_LETTING_ENDED_REVIEW',
    propertyReferenceId: pr,
    lettingEndedOn,
    open,
    resolvedBySetId,
    proposal: null,
  });

  beforeAll(async () => {
    ({ pool } = ctx);
    for (const [i, id] of [P1, P2, P3].entries()) {
      await pool.query(
        `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
        [id, REALM_A, `6512f0c2a1b2c3d4e5f6b12${i + 1}`],
      );
    }
    for (const [id, display, type] of [
      [A, 'Eigentümerin A', 'PERSON'],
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
    for (const pr of [P1, P2, P3])
      own.set(pr, await created('/ownerships', { propertyReferenceId: pr, ownerPartyId: A, share: '1/1', validFrom: '2026-01-01' }, 'ownershipId'));
    // P1: A sells all to C, a CONFIRMED Acquisition with the change at its transfer; P3: A sells half (a partial sale).
    const acquisition = await created(
      '/acquisitions',
      {
        propertyReferenceId: P1,
        purchasePrice: eur('250000.00'),
        acquiredShare: '1/1',
        contractDate: '2028-02-01',
        economicTransferDate: E,
        buyerPartyIds: [C],
        sellerPartyIds: [A],
      },
      'acquisitionId',
    );
    const change = async (pr: string, create: readonly (readonly [string, string])[], acquisitionId?: string) =>
      json(
        await call(REALM_A, 'POST', `/property-references/${pr}/ownership-changes`, {
          effectiveDate: E,
          reason: 'Verkauf (synthetisch)',
          close: [own.get(pr)],
          create: create.map(([ownerPartyId, share]) => ({ ownerPartyId, share })),
          ...(acquisitionId === undefined ? {} : { acquisitionId }),
        }),
        201,
      );
    await change(P1, [[C, '1/1']], acquisition);
    await json(await call(REALM_A, 'POST', `/acquisitions/${acquisition}/confirm`, {}), 200);
    await change(P3, [
      [A, '1/2'],
      [C, '1/2'],
    ]);
    giro = await created('/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }, 'financialAccountId');
  });

  describe('the review on GET /loans/{loanId} (rule 6)', () => {
    it('open from E; resolved by a set from E, not by one from E + 1; reopened by voiding it; only on the single read', async () => {
      const l = await loan();
      const read = await getLoan(l);
      expect(read.reviews).toEqual([review(E, true, null)]);
      expect(Object.keys(read).at(-1)).toBe('reviews');
      const later = await outside(l, '2028-04-02');
      expect((await getLoan(l)).reviews).toEqual([review(E, true, null)]);
      await json(await call(REALM_A, 'POST', `/loans/${l}/allocations/${later}/void`, { reason: 'Falsches Datum (synthetisch)' }), 200);
      const onE = await outside(l, E);
      expect((await getLoan(l)).reviews).toEqual([review(E, false, onE)]);
      await json(await call(REALM_A, 'POST', `/loans/${l}/allocations/${onE}/void`, { reason: 'Versehen (synthetisch)' }), 200);
      expect((await getLoan(l)).reviews).toEqual([review(E, true, null)]);
      // The list and the commands keep §41.1's DTO.
      const list = await json<{ items: Json[] }>(await call(REALM_A, 'GET', `/loans?partyId=${A}`), 200);
      expect(list.items.length).toBeGreaterThan(0);
      for (const item of list.items) expect(item).not.toHaveProperty('reviews');
    });

    it('VC-X-126 (§16.2 test 3): the set resolving the review leaves the ETag; read with the old tag: 200 with the review resolved', async () => {
      const l = await loan();
      const before = await call(REALM_A, 'GET', `/loans/${l}`);
      const etag = before.headers.get('etag') ?? '';
      expect((await json<Json & { reviews: Json[] }>(before, 200)).reviews).toEqual([review(E, true, null)]);
      const onE = await outside(l, E);
      const after = await call(REALM_A, 'GET', `/loans/${l}`, undefined, conditional(etag));
      expect([after.status, after.headers.get('etag'), after.headers.get('cache-control')]).toEqual([200, etag, 'no-store']);
      expect((await json<Json & { reviews: Json[] }>(after, 200)).reviews).toEqual([review(E, false, onE)]);
    });

    it('none while the borrower keeps P, on a partial sale, for self-use; Realm isolation', async () => {
      for (const pr of [P2, P3]) {
        const l = await created('/loans', { lenderPartyId: BANK, borrowerPartyIds: [A], principalOriginal: eur('1000.00'), startDate: '2027-01-01' }, 'loanId');
        await allocate(l, '2027-01-01', pr);
        expect((await getLoan(l)).reviews, pr).toEqual([]);
      }
      const selfUse = await created(
        '/loans',
        { lenderPartyId: BANK, borrowerPartyIds: [A], principalOriginal: eur('1000.00'), startDate: '2027-01-01' },
        'loanId',
      );
      await allocate(selfUse, '2027-01-01', P1);
      await created(
        `/loans/${selfUse}/allocations`,
        { validFrom: '2028-01-01', allocations: [], outsideLetting: { share: '1/1' }, useEvidence: SALE, lettingEnd: 'SELF_USE' },
        'allocationSetId',
      );
      expect((await getLoan(selfUse)).reviews).toEqual([]);
      const l = await loan();
      const other = await json<{ error: Json }>(await call(REALM_B, 'GET', `/loans/${l}`), 404);
      expect(other.error).toMatchObject({ code: 'NOT_FOUND', details: { loanId: l } });
      const otherProposal = await json<{ error: Json }>(
        await call(REALM_B, 'GET', `/loans/${l}/reviews/letting-ended?propertyReferenceId=${P1}&usableProceeds=150000.00`),
        404,
      );
      expect(otherProposal.error).toMatchObject({ code: 'NOT_FOUND', details: { loanId: l } });
    });
  });

  describe('the proposal read (rule 7)', () => {
    it('Case B: 1/6 on E by default, the sale price beside it; a later regular repayment does not change it (not 3/17)', async () => {
      const l = await loan();
      await repay(l, '2028-05-31', '10000.00');
      const answer = await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00`);
      expect(answer).toEqual({
        loanId: l,
        code: 'LOAN_LETTING_ENDED_REVIEW',
        propertyReferenceId: P1,
        lettingEndedOn: E,
        open: true,
        resolvedBySetId: null,
        remainingDebtAtEnd: { amount: '180000.00', currency: 'EUR' },
        salePrice: { amount: '250000.00', currency: 'EUR' },
        proposal: {
          asOf: E,
          usableProceeds: { amount: '150000.00', currency: 'EUR' },
          notRepayableDebt: { amount: '30000.00', currency: 'EUR' },
          continuedDebt: { amount: '180000.00', currency: 'EUR' },
          ratio: '1/6',
        },
      });
      // The trap the default avoids: the denominator after the regular repayment, 30,000 / 170,000.
      expect((await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00&asOf=2028-06-01`)).proposal).toMatchObject({ ratio: '3/17' });
    });

    it('Case A: on the day the proceeds repaid 150,000.00, 1/1; unchanged by a later regular repayment; capped at 1/1', async () => {
      const l = await loan();
      await repay(l, '2028-04-10', '150000.00');
      const before = await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00&asOf=2028-04-10`);
      expect(before.proposal).toEqual({
        asOf: '2028-04-10',
        usableProceeds: { amount: '150000.00', currency: 'EUR' },
        notRepayableDebt: { amount: '30000.00', currency: 'EUR' },
        continuedDebt: { amount: '30000.00', currency: 'EUR' },
        ratio: '1/1',
      });
      await repay(l, '2028-05-31', '1000.00');
      expect(await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00&asOf=2028-04-10`)).toEqual(before);
      // No proceeds counted: 180,000.00 not repayable against 30,000.00 bearing interest is at most 1/1.
      expect((await proposal(l, `propertyReferenceId=${P1}&usableProceeds=0.00&asOf=2028-04-10`)).proposal).toMatchObject({
        notRepayableDebt: { amount: '180000.00', currency: 'EUR' },
        ratio: '1/1',
      });
    });

    it('Case C: fully repayable, no ratio; null when nothing bears interest on asOf; the review resolved shows', async () => {
      const l = await loan();
      expect((await proposal(l, `propertyReferenceId=${P1}&usableProceeds=200000.00`)).proposal).toEqual({
        asOf: E,
        usableProceeds: { amount: '200000.00', currency: 'EUR' },
        notRepayableDebt: { amount: '0.00', currency: 'EUR' },
        continuedDebt: { amount: '180000.00', currency: 'EUR' },
        ratio: null,
      });
      await repay(l, '2028-04-10', '180000.00');
      expect((await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00&asOf=2028-04-10`)).proposal).toMatchObject({
        notRepayableDebt: { amount: '30000.00', currency: 'EUR' },
        continuedDebt: { amount: '0.00', currency: 'EUR' },
        ratio: null,
      });
      const onE = await outside(l, E);
      expect(await proposal(l, `propertyReferenceId=${P1}`)).toMatchObject({ open: false, resolvedBySetId: onE });
    });

    it('a missing input: no proceeds gives proposal null with the debt and the price', async () => {
      const l = await loan();
      const answer = await proposal(l, `propertyReferenceId=${P1}&asOf=2028-04-10`);
      expect(answer).toMatchObject({ remainingDebtAtEnd: { amount: '180000.00', currency: 'EUR' }, salePrice: { amount: '250000.00', currency: 'EUR' } });
      expect(answer.proposal).toBeNull();
    });

    it('VC-X-149 (§41 rule 7, question 4): the sale price by the borrowers on E − 1, not by a later period (A sells, the Loan passes to C after E)', async () => {
      const l = await loan();
      // A dated change to C from 2028-06-01, after E: the latest period names C alone, the period on E − 1 names A.
      await json(
        await call(REALM_A, 'POST', `/loans/${l}/borrower-changes`, {
          validFrom: '2028-06-01',
          borrowerPartyIds: [C],
          reason: 'Schuldübernahme durch C (synthetisch)',
        }),
        201,
      );
      expect((await getLoan(l)).reviews).toEqual([review(E, true, null)]);
      const answer = await proposal(l, `propertyReferenceId=${P1}&usableProceeds=150000.00`);
      expect(answer).toMatchObject({
        lettingEndedOn: E,
        remainingDebtAtEnd: { amount: '180000.00', currency: 'EUR' },
        salePrice: { amount: '250000.00', currency: 'EUR' },
      });
      expect(answer.proposal).toMatchObject({ asOf: E, ratio: '1/6' });
    });

    it('refusals: asOf before E 400 BEFORE_LETTING_END; the inputs 400; no end of letting for P 404', async () => {
      const l = await loan();
      const fields = async (query: string) =>
        (await json<{ error: { details: { fields: unknown } } }>(await call(REALM_A, 'GET', `/loans/${l}/reviews/letting-ended?${query}`), 400)).error.details
          .fields;
      expect(await fields(`propertyReferenceId=${P1}&usableProceeds=150000.00&asOf=2028-03-31`)).toEqual([{ field: 'asOf', code: 'BEFORE_LETTING_END' }]);
      expect(await fields(`propertyReferenceId=${P1}&asOf=2028-03-31`)).toEqual([{ field: 'asOf', code: 'BEFORE_LETTING_END' }]);
      expect(await fields(`usableProceeds=1.00`)).toEqual([{ field: 'propertyReferenceId', code: 'REQUIRED' }]);
      expect(await fields(`propertyReferenceId=x`)).toEqual([{ field: 'propertyReferenceId', code: 'INVALID_FORMAT' }]);
      expect(await fields(`propertyReferenceId=${P1}&usableProceeds=-1.00`)).toEqual([{ field: 'usableProceeds', code: 'NEGATIVE_AMOUNT' }]);
      expect(await fields(`propertyReferenceId=${P1}&usableProceeds=1.005`)).toEqual([{ field: 'usableProceeds', code: 'SCALE_EXCEEDED' }]);
      expect(await fields(`propertyReferenceId=${P1}&usableProceeds=abc`)).toEqual([{ field: 'usableProceeds', code: 'INVALID_FORMAT' }]);
      expect(await fields(`propertyReferenceId=${P1}&asOf=2028-02-30`)).toEqual([{ field: 'asOf', code: 'INVALID_FORMAT' }]);
      for (const pr of [P2, P3]) {
        const missing = await json<{ error: Json }>(await call(REALM_A, 'GET', `/loans/${l}/reviews/letting-ended?propertyReferenceId=${pr}`), 404);
        expect(missing.error).toMatchObject({ code: 'NOT_FOUND', details: { loanId: l, propertyReferenceId: pr } });
      }
    });
  });
});
