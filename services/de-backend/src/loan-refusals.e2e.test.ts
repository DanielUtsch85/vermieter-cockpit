import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-142 (Issue #624), step 1: every refusal of `application/loans.ts` (create, read, amend, void, close; §41.1,
 * §41.7) through the HTTP API and the database, wired as in main.ts, each answer pinned whole: status, `code`,
 * `message`, `details` (or `details.fields`). The repository, the application and the error table together, so a later
 * change of how a refusal travels between them must leave each answer as it is. One `it` per refusal. Fixed business
 * dates only; nothing here depends on today's date. Synthetic Parties, ids, texts and amounts only.
 */
const BANK = '0000c142-0000-4000-8000-0000000000b1';
const ANNA = '0000c142-0000-4000-8000-0000000000a1';
const BEN = '0000c142-0000-4000-8000-0000000000a2';
const GONE = '0000c142-0000-4000-8000-0000000000a9';
/** A Party of Realm B: from Realm A it is not found, as an unknown one. */
const FOREIGN = '0000c142-0000-4000-8000-0000000000f1';
const UNKNOWN = '0000c142-0000-4000-8000-0000000000ff';

type Json = Record<string, unknown>;

describe.skipIf(databaseUrl === undefined)('the refusals of the Loan commands over HTTP (VC-X-142, §41.1, §41.7)', () => {
  const { ctx, call, json, eur } = usePhase2App('loan_refusals_e2e');
  let pool: pg.Pool;
  let giro: string;

  /** The whole answer: status and body. */
  const answerOf = async (res: Response) => ({ status: res.status, body: (await res.json()) as Json });
  const refused = (status: number, code: string, message: string, details?: Json) => ({
    status,
    body: { error: { code, message, ...(details === undefined ? {} : { details }) } },
  });
  const create = (body: Json, extra: Record<string, string> = {}) => call(REALM_A, 'POST', '/loans', body, extra);
  const loanBody = (extra: Json = {}) => ({
    lenderPartyId: BANK,
    borrowerPartyIds: [ANNA],
    principalOriginal: eur('100000.00'),
    startDate: '2027-01-01',
    ...extra,
  });
  const loan = async (extra: Json = {}) => (await json<Json>(await create(loanBody(extra)), 201))['loanId'] as string;
  const voided = async () => {
    const id = await loan();
    await json(await call(REALM_A, 'POST', `/loans/${id}/void`, { reason: 'Doppelt erfasst' }), 200);
    return id;
  };
  const closed = async () => {
    const id = await loan();
    await json(await call(REALM_A, 'POST', `/loans/${id}/close`, { closingDate: '2027-06-30', reason: 'OTHER', closingNote: 'Vergleich' }), 200);
    return id;
  };
  /** An unconfirmed debit of 100.00 booked on `bookingDate`, one `LOAN_PRINCIPAL` split of the Loan. */
  const split = async (loanId: string, bookingDate: string) => {
    const t = (
      await json<Json>(
        await call(REALM_A, 'POST', '/transactions', { financialAccountId: giro, amount: eur('100.00'), direction: 'OUTFLOW', bookingDate }),
        201,
      )
    )['transactionId'] as string;
    await json(
      await call(REALM_A, 'PUT', `/transactions/${t}/splits`, { splits: [{ amount: eur('100.00'), financialCategoryCode: 'LOAN_PRINCIPAL', loanId }] }),
      200,
    );
    return t;
  };

  beforeAll(async () => {
    ({ pool } = ctx);
    for (const [id, realm, display, type] of [
      [BANK, REALM_A, 'Bank Beispiel', 'ORGANIZATION'],
      [ANNA, REALM_A, 'Eigentümerin A', 'PERSON'],
      [BEN, REALM_A, 'Eigentümer B', 'PERSON'],
      [GONE, REALM_A, 'Ehemalige C', 'PERSON'],
      [FOREIGN, REALM_B, 'Fremde D', 'PERSON'],
    ] as const) {
      await pool.query(`INSERT INTO party (id, mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, $2, $3, $4, 'ACTIVE', 'x')`, [
        id,
        realm,
        type,
        display,
      ]);
    }
    // A fixed instant, not today: the deactivation is data here, no rule reads its time.
    await pool.query(
      `UPDATE party SET status = 'INACTIVE', deactivated_at = '2026-12-01T00:00:00Z', deactivation_reason = 'Verstorben (synthetisch)' WHERE id = $1`,
      [GONE],
    );
    giro = (await json<Json>(await call(REALM_A, 'POST', '/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }), 201))[
      'financialAccountId'
    ] as string;
  });

  describe('POST /loans (createLoan)', () => {
    it('PARTY_NOT_FOUND: a lender of another Realm → 404 with details.partyId', async () => {
      expect(await answerOf(await create(loanBody({ lenderPartyId: FOREIGN })))).toEqual(refused(404, 'NOT_FOUND', 'Party not found.', { partyId: FOREIGN }));
    });

    it('PARTY_NOT_FOUND: an unknown borrower → 404 with details.partyId', async () => {
      expect(await answerOf(await create(loanBody({ borrowerPartyIds: [ANNA, UNKNOWN] })))).toEqual(
        refused(404, 'NOT_FOUND', 'Party not found.', { partyId: UNKNOWN }),
      );
    });

    it('ACQUISITION_NOT_FOUND: an unknown Acquisition → 404 with details.acquisitionId', async () => {
      expect(await answerOf(await create(loanBody({ acquisitionId: UNKNOWN })))).toEqual(
        refused(404, 'NOT_FOUND', 'Acquisition not found.', { acquisitionId: UNKNOWN }),
      );
    });

    it('PARTY_INACTIVE: an inactive borrower → 422 PARTY_INACTIVE with details.partyId', async () => {
      expect(await answerOf(await create(loanBody({ borrowerPartyIds: [GONE] })))).toEqual(
        refused(422, 'PARTY_INACTIVE', 'A Party named here must be active.', { partyId: GONE }),
      );
    });

    it('IDEMPOTENCY_CONFLICT: the same Idempotency-Key with another payload → 409 CONFLICT without details', async () => {
      await json(await create(loanBody(), { 'idempotency-key': 'vc-x-142-create' }), 201);
      expect(await answerOf(await create(loanBody({ notes: 'anders' }), { 'idempotency-key': 'vc-x-142-create' }))).toEqual(
        refused(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
      );
    });
  });

  describe('GET /loans/{loanId} (getLoan)', () => {
    it('NOT_FOUND: unknown, and a Loan of another Realm alike → 404 with details.loanId', async () => {
      const id = await loan();
      expect(await answerOf(await call(REALM_A, 'GET', `/loans/${UNKNOWN}`))).toEqual(refused(404, 'NOT_FOUND', 'Loan not found.', { loanId: UNKNOWN }));
      expect(await answerOf(await call(REALM_B, 'GET', `/loans/${id}`))).toEqual(refused(404, 'NOT_FOUND', 'Loan not found.', { loanId: id }));
    });
  });

  describe('POST /loans/{loanId}/amend (amendLoan)', () => {
    const amend = (id: string, body: Json, extra: Record<string, string> = {}) => call(REALM_A, 'POST', `/loans/${id}/amend`, body, extra);

    it('NOT_FOUND → 404 with details.loanId', async () => {
      expect(await answerOf(await amend(UNKNOWN, { notes: 'x' }))).toEqual(refused(404, 'NOT_FOUND', 'Loan not found.', { loanId: UNKNOWN }));
    });

    it('LOAN_NOT_ACTIVE: a VOID Loan → 409 CONFLICT with reason and status', async () => {
      expect(await answerOf(await amend(await voided(), { notes: 'x' }))).toEqual(
        refused(409, 'CONFLICT', 'The Loan is VOID.', { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' }),
      );
    });

    it('LOAN_NOT_ACTIVE: a CLOSED Loan → 409 CONFLICT with reason and status', async () => {
      expect(await answerOf(await amend(await closed(), { notes: 'x' }))).toEqual(
        refused(409, 'CONFLICT', 'The Loan is CLOSED.', { reason: 'LOAN_NOT_ACTIVE', status: 'CLOSED' }),
      );
    });

    it('INVALID: the new lender is a borrower → 400 VALIDATION_ERROR, borrowerPartyIds.<i> LENDER_IS_BORROWER', async () => {
      expect(await answerOf(await amend(await loan({ borrowerPartyIds: [BEN, ANNA] }), { lenderPartyId: ANNA }))).toEqual(
        refused(400, 'VALIDATION_ERROR', 'Validation failed.', { fields: [{ field: 'borrowerPartyIds.1', code: 'LENDER_IS_BORROWER' }] }),
      );
    });

    it('INVALID: a maturity not after the debt start → 400 VALIDATION_ERROR, maturityDate NOT_AFTER_DISBURSEMENT', async () => {
      expect(await answerOf(await amend(await loan({ disbursementDate: '2027-02-01' }), { maturityDate: '2027-02-01' }))).toEqual(
        refused(400, 'VALIDATION_ERROR', 'Validation failed.', { fields: [{ field: 'maturityDate', code: 'NOT_AFTER_DISBURSEMENT' }] }),
      );
    });

    it('PARTY_NOT_FOUND: a newly named borrower of another Realm → 404 with details.partyId', async () => {
      expect(await answerOf(await amend(await loan(), { borrowerPartyIds: [ANNA, FOREIGN] }))).toEqual(
        refused(404, 'NOT_FOUND', 'Party not found.', { partyId: FOREIGN }),
      );
    });

    it('PARTY_INACTIVE: a newly named inactive lender → 422 PARTY_INACTIVE with details.partyId', async () => {
      expect(await answerOf(await amend(await loan(), { lenderPartyId: GONE }))).toEqual(
        refused(422, 'PARTY_INACTIVE', 'A Party named here must be active.', { partyId: GONE }),
      );
    });

    it('VERSION_CONFLICT: a stale If-Match → 412 with expectedVersions and currentVersion', async () => {
      expect(await answerOf(await amend(await loan(), { notes: 'x' }, { 'if-match': '"7", "8"' }))).toEqual(
        refused(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', { expectedVersions: [7, 8], currentVersion: 1 }),
      );
    });
  });

  describe('POST /loans/{loanId}/void (voidLoan)', () => {
    const voidOf = (id: string, extra: Record<string, string> = {}) => call(REALM_A, 'POST', `/loans/${id}/void`, { reason: 'Doppelt erfasst' }, extra);

    it('NOT_FOUND → 404 with details.loanId', async () => {
      expect(await answerOf(await voidOf(UNKNOWN))).toEqual(refused(404, 'NOT_FOUND', 'Loan not found.', { loanId: UNKNOWN }));
    });

    it('LOAN_CLOSED: a CLOSED Loan → 409 CONFLICT with reason and loanId', async () => {
      const id = await closed();
      expect(await answerOf(await voidOf(id))).toEqual(refused(409, 'CONFLICT', 'A closed Loan is final.', { reason: 'LOAN_CLOSED', loanId: id }));
    });

    it('LOAN_HAS_SPLITS: a split names the Loan → 409 CONFLICT with reason and transactionIds', async () => {
      const id = await loan();
      const t = await split(id, '2027-02-28');
      expect(await answerOf(await voidOf(id))).toEqual(
        refused(409, 'CONFLICT', 'Splits reference the Loan.', { reason: 'LOAN_HAS_SPLITS', transactionIds: [t] }),
      );
    });

    it('LOAN_REFINANCES: a CLOSED Loan names this one as its refinancing → 409 CONFLICT with reason and loanIds', async () => {
      const [old, successor] = [await loan(), await loan({ startDate: '2027-07-01' })];
      await json(await call(REALM_A, 'POST', `/loans/${old}/close`, { closingDate: '2027-06-30', reason: 'REFINANCED', refinancedByLoanId: successor }), 200);
      expect(await answerOf(await voidOf(successor))).toEqual(
        refused(409, 'CONFLICT', 'A closed Loan names this one as its refinancing.', { reason: 'LOAN_REFINANCES', loanIds: [old] }),
      );
    });

    it('VERSION_CONFLICT: a stale If-Match → 412 with expectedVersions and currentVersion', async () => {
      expect(await answerOf(await voidOf(await loan(), { 'if-match': '"2"' }))).toEqual(
        refused(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', { expectedVersions: [2], currentVersion: 1 }),
      );
    });
  });

  describe('POST /loans/{loanId}/close (closeLoan)', () => {
    const close = (id: string, body: Json, extra: Record<string, string> = {}) => call(REALM_A, 'POST', `/loans/${id}/close`, body, extra);
    const other = { closingDate: '2027-06-30', reason: 'OTHER', closingNote: 'Vergleich' };

    it('NOT_FOUND → 404 with details.loanId', async () => {
      expect(await answerOf(await close(UNKNOWN, other))).toEqual(refused(404, 'NOT_FOUND', 'Loan not found.', { loanId: UNKNOWN }));
    });

    it('LOAN_NOT_ACTIVE: a VOID Loan → 409 CONFLICT with reason and status', async () => {
      expect(await answerOf(await close(await voided(), other))).toEqual(
        refused(409, 'CONFLICT', 'The Loan is VOID.', { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' }),
      );
    });

    it('CLOSING_BEFORE_DEBT: a closing date before the disbursement → 422 CLOSING_BEFORE_DEBT with details.debtFrom', async () => {
      expect(await answerOf(await close(await loan({ disbursementDate: '2027-02-01' }), { ...other, closingDate: '2027-01-31' }))).toEqual(
        refused(422, 'CLOSING_BEFORE_DEBT', 'The closing date is before the debt starts.', { debtFrom: '2027-02-01' }),
      );
    });

    it('REFINANCING_LOAN_NOT_FOUND: an unknown refinancing Loan → 404 with details.refinancedByLoanId', async () => {
      expect(await answerOf(await close(await loan(), { closingDate: '2027-06-30', reason: 'REFINANCED', refinancedByLoanId: UNKNOWN }))).toEqual(
        refused(404, 'NOT_FOUND', 'Refinancing Loan not found.', { refinancedByLoanId: UNKNOWN }),
      );
    });

    it('REFINANCING_LOAN_NOT_ACTIVE: a VOID refinancing Loan → 422 REFINANCING_LOAN_NOT_ACTIVE with details.status', async () => {
      const successor = await voided();
      expect(await answerOf(await close(await loan(), { closingDate: '2027-06-30', reason: 'REFINANCED', refinancedByLoanId: successor }))).toEqual(
        refused(422, 'REFINANCING_LOAN_NOT_ACTIVE', 'The refinancing Loan must be ACTIVE.', { status: 'VOID' }),
      );
    });

    it('SPLITS_AFTER_CLOSING: a split booked after the closing date → 409 CONFLICT with reason and transactionIds', async () => {
      const id = await loan();
      await split(id, '2027-06-30');
      const after = await split(id, '2027-07-01');
      expect(await answerOf(await close(id, other))).toEqual(
        refused(409, 'CONFLICT', 'Splits name the Loan after the closing date.', { reason: 'SPLITS_AFTER_CLOSING', transactionIds: [after] }),
      );
    });

    it('REMAINING_DEBT_NOT_ZERO: REPAID with nothing repaid → 409 CONFLICT with reason and the actual remaining debt', async () => {
      expect(await answerOf(await close(await loan(), { closingDate: '2027-06-30', reason: 'REPAID' }))).toEqual(
        refused(409, 'CONFLICT', 'The remaining debt on the closing date is not 0.', { reason: 'REMAINING_DEBT_NOT_ZERO', actual: eur('100000.00') }),
      );
    });

    it('VERSION_CONFLICT: a stale If-Match → 412 with expectedVersions and currentVersion', async () => {
      expect(await answerOf(await close(await loan(), other, { 'if-match': '"3"' }))).toEqual(
        refused(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', { expectedVersions: [3], currentVersion: 1 }),
      );
    });
  });
});
