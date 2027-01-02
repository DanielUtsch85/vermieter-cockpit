import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, REALM_B, usePhase2App } from './phase-2-acceptance.test-support.js';
import { codes, type Json as View } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-149 end to end, wired as in main.ts (`financing.md` "Amendment of 2027-01-01: a dated history of a Loan's
 * borrowers"; Entscheidung des Projektinhabers, 2027-01-02, questions 1–4 as proposed): the routes of rules 3 and 4 with
 * their refusals in order, idempotency, `If-Match`, the reads with `asOf` and Realm isolation; the amendment's example
 * (P owned by A and B 1/2 each; Loan L from 2024-03-01 of A and B; B released from 2025-07-01; 900.00 interest booked
 * 2025-06-30 and 2025-07-31: A 450.00 / B 450.00, then A 900.00, P 1,800.00); an acknowledged part change of 2025
 * reopened by the dated change (rule 10); a change to a borrower who owns nothing as an end of letting with its review
 * (question 4); the tax-year view byte for byte without a change. Synthetic Parties, ids, texts and amounts only.
 */
const [P, P2, P3] = ['0000a149-0000-4000-8000-0000000000c1', '0000a149-0000-4000-8000-0000000000c2', '0000a149-0000-4000-8000-0000000000c3'];
const [A, B, C, D] = [
  '0000b149-0000-4000-8000-0000000000ca',
  '0000b149-0000-4000-8000-0000000000cb',
  '0000b149-0000-4000-8000-0000000000cc',
  '0000b149-0000-4000-8000-0000000000cd',
];
const [BANK, GONE] = ['0000b149-0000-4000-8000-0000000000c9', '0000b149-0000-4000-8000-0000000000ce'];
const REASON = 'Entlassung aus der Mithaft durch die Bank (synthetisch)';

describe.skipIf(databaseUrl === undefined)('a dated history of a Loan’s borrowers (VC-X-149)', { timeout: 30_000 }, () => {
  const { ctx, call, json, eur } = usePhase2App('loan_borrower_history_e2e');
  let pool: pg.Pool;
  const created = async (path: string, body: unknown, key: string) =>
    (await json<Record<string, string>>(await call(REALM_A, 'POST', path, body), 201))[key] as string;
  const view = async (pr: string, owner?: string) =>
    json<View>(await call(REALM_A, 'GET', `/property-references/${pr}/tax-years/2025${owner === undefined ? '' : `?ownerPartyId=${owner}`}`), 200);
  const interest = (v: View) => (v.werbungskosten.lines.find((l: View) => l.taxCategory === 'LOAN_INTEREST')?.items ?? []) as View[];
  const interestTotal = (v: View) => v.werbungskosten.lines.find((l: View) => l.taxCategory === 'LOAN_INTEREST')?.total.amount;
  const ownersOf = (v: View) => (v.owners as View[]).map((o) => [o.ownerPartyId, o.werbungskosten.total.amount]);
  const flagsOf = (v: View, code: string) => (v.flags as View[]).filter((f) => f.code === code).map((f) => f.details);
  const changeOf = (loanId: string, body: unknown, headers: Record<string, string> = {}) =>
    call(REALM_A, 'POST', `/loans/${loanId}/borrower-changes`, body, headers);
  const voidOf = (loanId: string, periodId: string, headers: Record<string, string> = {}) =>
    call(REALM_A, 'POST', `/loans/${loanId}/borrower-changes/${periodId}/void`, { reason: 'falsch erfasst (synthetisch)' }, headers);
  const errorOf = async (res: Response, status: number) => (await json<{ error: View }>(res, status)).error;
  const ids: Record<string, string> = {};
  let giro: string;

  const loan = async (borrowerPartyIds: readonly string[], allocations: readonly { propertyReferenceId: string; share: string }[]) => {
    const id = await created('/loans', { lenderPartyId: BANK, borrowerPartyIds, principalOriginal: eur('100000.00'), startDate: '2024-03-01' }, 'loanId');
    await created(
      `/loans/${id}/terms`,
      { validFrom: '2024-03-01', interestRate: '3.000', repaymentModel: 'INTEREST_ONLY', firstPaymentDate: '2024-03-31' },
      'termsId',
    );
    await created(`/loans/${id}/allocations`, { validFrom: '2024-03-01', allocations }, 'allocationSetId');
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
    for (const [i, id] of [P, P2, P3].entries()) {
      await pool.query(
        `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
        [id, REALM_A, `6512f0c2a1b2c3d4e5f6c14${i + 1}`],
      );
    }
    for (const [id, display, type, status] of [
      [A, 'Eigentümerin A', 'PERSON', 'ACTIVE'],
      [B, 'Miteigentümer B', 'PERSON', 'ACTIVE'],
      [C, 'Eigentümerin C', 'PERSON', 'ACTIVE'],
      [D, 'Ehepartner D', 'PERSON', 'ACTIVE'],
      [BANK, 'Bank Beispiel', 'ORGANIZATION', 'ACTIVE'],
      [GONE, 'Inaktiv E', 'PERSON', 'INACTIVE'],
    ] as const) {
      await pool.query(
        `INSERT INTO party (id, mre_realm_id, party_type, display_name, status, deactivated_at, deactivation_reason, created_by)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'ACTIVE' THEN NULL ELSE now() END, CASE WHEN $5 = 'ACTIVE' THEN NULL ELSE 'x' END, 'x')`,
        [id, REALM_A, type, display, status],
      );
    }
    for (const [pr, party, share] of [
      [P, A, '1/2'],
      [P, B, '1/2'],
      [P2, C, '1/1'],
      [P3, A, '1/1'],
    ] as const) {
      await created('/ownerships', { propertyReferenceId: pr, ownerPartyId: party, share, validFrom: '2024-01-01' }, 'ownershipId');
    }
    giro = await created('/financial-accounts', { accountType: 'BANK', displayName: 'Giro', currency: 'EUR' }, 'financialAccountId');
    ids['L'] = await loan([A, B], [{ propertyReferenceId: P, share: '1/1' }]);
    ids['june'] = await debit('2025-06-30', '900.00', ids['L']);
    ids['july'] = await debit('2025-07-31', '900.00', ids['L']);
  });

  it('without a change: one period from startDate with the list; the tax-year view byte for byte after a change and its void', async () => {
    const list = await json<{ items: View[] }>(await call(REALM_A, 'GET', `/loans/${ids['L']}/borrower-changes`), 200);
    expect(list.items).toEqual([
      expect.objectContaining({
        loanId: ids['L'],
        status: 'VALID',
        validFrom: '2024-03-01',
        validUntil: null,
        borrowerPartyIds: [A, B],
        reason: null,
        version: 1,
      }),
    ]);
    const before = await (await call(REALM_A, 'GET', `/property-references/${P}/tax-years/2025`)).text();
    expect(ownersOf(JSON.parse(before))).toEqual([
      [A, '900.00'],
      [B, '900.00'],
    ]);
    const version = (await json<View>(await call(REALM_A, 'GET', `/loans/${ids['L']}`), 200)).version as number;
    const res = await changeOf(ids['L'] as string, { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: REASON }, { 'if-match': `"${version}"` });
    const period = await json<View>(res, 201);
    expect(period.version).toBe(1);
    expect(res.headers.get('etag')).toBe('"1"');
    await json(await voidOf(ids['L'] as string, period.borrowerPeriodId, { 'if-match': '"1"' }), 200);
    expect(await (await call(REALM_A, 'GET', `/property-references/${P}/tax-years/2025`)).text()).toBe(before);
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${ids['L']}`), 200)).borrowerPartyIds).toEqual([A, B]);
  });

  it('rule 3: the refusals in order; the 201 with the period, the Loan version + 1; replay and a different payload; If-Match; Realm B 404', async () => {
    const l = ids['L'] as string;
    const body = { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: REASON };
    expect((await errorOf(await changeOf(l, { ...body, reason: undefined }), 400)).code).toBe('VALIDATION_ERROR');
    expect((await errorOf(await changeOf(l, { ...body, borrowerPartyIds: [A, BANK] }), 400)).details).toMatchObject({
      fields: [{ field: 'borrowerPartyIds.1', code: 'LENDER_IS_BORROWER' }],
    });
    expect(await errorOf(await changeOf('0000ffff-0000-4000-8000-000000000001', body), 404)).toMatchObject({ code: 'NOT_FOUND' });
    expect((await call(REALM_B, 'POST', `/loans/${l}/borrower-changes`, body)).status).toBe(404);
    expect(await errorOf(await changeOf(l, { ...body, validFrom: '2024-03-01' }), 422)).toMatchObject({
      code: 'BORROWER_CHANGE_NOT_APPENDED',
      details: { lastValidFrom: '2024-03-01' },
    });
    expect(await errorOf(await changeOf(l, { ...body, borrowerPartyIds: [B, A] }), 422)).toMatchObject({ code: 'BORROWERS_UNCHANGED' });
    const unknown = '0000ffff-0000-4000-8000-0000000000ff';
    expect(await errorOf(await changeOf(l, { ...body, borrowerPartyIds: [A, unknown] }), 404)).toMatchObject({
      code: 'NOT_FOUND',
      details: { partyId: unknown },
    });
    expect(await errorOf(await changeOf(l, { ...body, borrowerPartyIds: [A, GONE] }), 422)).toMatchObject({
      code: 'PARTY_INACTIVE',
      details: { partyId: GONE },
    });
    const version = (await json<View>(await call(REALM_A, 'GET', `/loans/${l}`), 200)).version as number;
    expect((await changeOf(l, body, { 'if-match': `"${version - 1}"` })).status).toBe(412);
    const key = { 'idempotency-key': 'vc-x-149-change-1' };
    const first = await changeOf(l, body, { ...key, 'if-match': `"${version}"` });
    const period = await json<View>(first, 201);
    ids['change'] = period.borrowerPeriodId as string;
    expect(period).toMatchObject({ loanId: l, status: 'VALID', validFrom: '2025-07-01', validUntil: null, borrowerPartyIds: [A], reason: REASON });
    const replay = await changeOf(l, body, key);
    expect([replay.status, replay.headers.get('idempotent-replayed'), await replay.json()]).toEqual([201, 'true', period]);
    expect((await errorOf(await changeOf(l, { ...body, validFrom: '2025-08-01' }, key), 409)).code).toBe('CONFLICT');
    expect(await json<View>(await call(REALM_A, 'GET', `/loans/${l}`), 200)).toMatchObject({ borrowerPartyIds: [A], version: version + 1 });
  });

  it('the reads: the list with validUntil; asOf before startDate, before, on and after the change; Realm B 404', async () => {
    const l = ids['L'] as string;
    const list = (await json<{ items: View[] }>(await call(REALM_A, 'GET', `/loans/${l}/borrower-changes`), 200)).items;
    expect(list.map((p) => [p.status, p.validFrom, p.validUntil, p.borrowerPartyIds])).toEqual([
      ['VALID', '2024-03-01', '2025-06-30', [A, B]],
      ['VOID', '2025-07-01', null, [A]],
      ['VALID', '2025-07-01', null, [A]],
    ]);
    const on = async (asOf: string) => json<View>(await call(REALM_A, 'GET', `/loans/${l}/borrower-changes?asOf=${asOf}`), 200);
    expect(await on('2024-02-29')).toEqual({ asOf: '2024-02-29', period: null });
    expect((await on('2025-06-30')).period.borrowerPartyIds).toEqual([A, B]);
    expect((await on('2025-07-01')).period.borrowerPeriodId).toBe(ids['change']);
    expect((await on('2031-01-01')).period.borrowerPeriodId).toBe(ids['change']);
    expect((await call(REALM_B, 'GET', `/loans/${l}/borrower-changes`)).status).toBe(404);
  });

  it('rule 6, the example: June A 450.00 / B 450.00, July A 900.00; P 1,800.00 as before; B’s view lists June only', async () => {
    const v = await view(P);
    expect([interestTotal(v), ownersOf(v), v.notOwned]).toEqual([
      '1800.00',
      [
        [A, '1350.00'],
        [B, '450.00'],
      ],
      null,
    ]);
    expect(interest(await view(P, B)).map((i) => [i.sourceId, i.share.share, i.share.amount.amount])).toEqual([[ids['june'], '1/2', '450.00']]);
    expect(interest(await view(P, A)).map((i) => [i.sourceId, i.share.amount.amount])).toEqual([
      [ids['june'], '450.00'],
      [ids['july'], '900.00'],
    ]);
  });

  it('rule 4: the void refusals in order (not the last, the first), If-Match on the period, the mirror back; a VOID one a no-op', async () => {
    const l = ids['L'] as string;
    const later = await json<View>(await changeOf(l, { validFrom: '2026-01-01', borrowerPartyIds: [A, B], reason: REASON }), 201);
    expect(await errorOf(await voidOf(l, ids['change'] as string), 409)).toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: later.borrowerPeriodId },
    });
    expect((await voidOf(l, later.borrowerPeriodId, { 'if-match': '"2"' })).status).toBe(412);
    expect(await json<View>(await voidOf(l, later.borrowerPeriodId, { 'if-match': '"1"' }), 200)).toMatchObject({ status: 'VOID', version: 2 });
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${l}`), 200)).borrowerPartyIds).toEqual([A]);
    expect(await json<View>(await voidOf(l, later.borrowerPeriodId), 200)).toMatchObject({ status: 'VOID', version: 2 });
    // The first period: refused as long as it is the only VALID one (rule 4's last step); on a VOID Loan LOAN_NOT_ACTIVE first.
    const l4 = await loan([A, B], [{ propertyReferenceId: P, share: '1/1' }]);
    const first = (await json<{ items: View[] }>(await call(REALM_A, 'GET', `/loans/${l4}/borrower-changes`), 200)).items[0]?.borrowerPeriodId as string;
    expect(await errorOf(await voidOf(l4, first), 409)).toMatchObject({ code: 'CONFLICT', details: { reason: 'FIRST_BORROWER_PERIOD' } });
    expect(await errorOf(await voidOf(l4, '0000ffff-0000-4000-8000-0000000000aa'), 404)).toMatchObject({ code: 'NOT_FOUND' });
    expect((await call(REALM_B, 'POST', `/loans/${l4}/borrower-changes/${first}/void`, { reason: 'x' })).status).toBe(404);
    await json(await call(REALM_A, 'POST', `/loans/${l4}/void`, { reason: 'doppelt erfasst (synthetisch)' }), 200);
    expect(await errorOf(await changeOf(l4, { validFrom: '2025-07-01', borrowerPartyIds: [A, BANK], reason: REASON }), 400)).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(await errorOf(await changeOf(l4, { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: REASON }), 409)).toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' },
    });
    expect(await errorOf(await voidOf(l4, first), 409)).toMatchObject({ details: { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' } });
  });

  it('rule 10: an acknowledged part change of 2025 shows as unacknowledged again when a dated change moves its receivers', async () => {
    // A set appended after 2025 from 2025-07-01 (P 1/2, P2 1/2) moves the July part of P 900.00 → 450.00: a part change.
    const l2 = await loan([A, B], [{ propertyReferenceId: P, share: '1/1' }]);
    const august = await debit('2025-08-31', '600.00', l2);
    const s2 = await created(
      `/loans/${l2}/allocations`,
      {
        validFrom: '2025-08-01',
        allocations: [
          { propertyReferenceId: P, share: '1/2' },
          { propertyReferenceId: P2, share: '1/2' },
        ],
      },
      'allocationSetId',
    );
    const entryOf = (v: View): View => ((flagsOf(v, 'PROPERTY_PART_CHANGED')[0] as View[]) ?? []).find((e) => e.entityId === s2);
    const entry = entryOf(await view(P));
    expect(entry.items.map((i: View) => [i.sourceId, i.partBefore.amount, i.partAfter.amount])).toEqual([[august, '600.00', '300.00']]);
    const ack = await json<View>(
      await call(REALM_A, 'POST', `/property-references/${P}/tax-years/2025/acknowledgements`, {
        auditRecordId: entry.auditRecordId,
        kind: entry.kind,
        expectedFingerprint: entry.changeFingerprint,
        reason: 'Erklärung noch nicht abgegeben (synthetisch)',
      }),
      201,
    );
    expect(entryOf(await view(P)).acknowledgement?.acknowledgementId).toBe(ack.acknowledgementId);
    // B released from 2025-08-01: August's receivers move (A and B by the shares → A alone).
    await json(await changeOf(l2, { validFrom: '2025-08-01', borrowerPartyIds: [A], reason: REASON }), 201);
    const reopened = entryOf(await view(P));
    expect([reopened.changeFingerprint === entry.changeFingerprint, reopened.acknowledgement ?? null]).toEqual([false, null]);
  });

  it('question 4: a change to a borrower who owns nothing ends the letting on its day, with the review; the days from E to the owner on E − 1', async () => {
    const l3 = await loan([A], [{ propertyReferenceId: P3, share: '1/1' }]);
    const july = await debit('2025-07-31', '31.00', l3);
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${l3}`), 200)).reviews).toEqual([]);
    await json(await changeOf(l3, { validFrom: '2025-07-01', borrowerPartyIds: [D], reason: 'Schuldübernahme durch D (synthetisch)' }), 201);
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${l3}`), 200)).reviews).toEqual([
      { code: 'LOAN_LETTING_ENDED_REVIEW', propertyReferenceId: P3, lettingEndedOn: '2025-07-01', open: true, resolvedBySetId: null, proposal: null },
    ]);
    const v = await view(P3);
    expect(flagsOf(v, 'LOAN_LETTING_ENDED_REVIEW')).toEqual([{ loanId: l3, lettingEndedOn: '2025-07-01', splitIds: [july] }]);
    expect([codes(v.review.open), v.review.final]).toEqual([expect.arrayContaining(['LOAN_LETTING_ENDED_REVIEW']), false]);
    expect(ownersOf(v)).toEqual([[A, '31.00']]);
    // §58V rule 3: a set wholly outside letting before E is refused naming E (the check reads the history); from E it is
    // accepted and resolves the review.
    const outside = (validFrom: string) =>
      call(REALM_A, 'POST', `/loans/${l3}/allocations`, {
        validFrom,
        allocations: [],
        outsideLetting: { share: '1/1' },
        useEvidence: ['Schuldübernahme D (synthetisch)'],
      });
    expect(await errorOf(await outside('2025-06-30'), 422)).toMatchObject({
      code: 'LETTING_NOT_ENDED',
      details: { propertyReferenceId: P3, lettingEndedOn: '2025-07-01' },
    });
    const resolving = (await json<View>(await outside('2025-07-01'), 201)).allocationSetId;
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${l3}`), 200)).reviews).toMatchObject([{ open: false, resolvedBySetId: resolving }]);
  });

  it('a void that would restore a borrower no longer ACTIVE: 422 PARTY_INACTIVE as rule 3’s change, nothing written; with the borrower ACTIVE, it voids', async () => {
    // Nach Vollmacht des Projektinhabers (AGENTS.md §33A, 2027-01-02): the spec left the case open. A Party deactivated
    // while a Loan named it (before VC-X-167's guard) is set up in SQL; the API refuses to deactivate a Party in use.
    const x = '0000b149-0000-4000-8000-0000000000cf';
    await pool.query(
      `INSERT INTO party (id, mre_realm_id, party_type, display_name, status, created_by) VALUES ($1, $2, 'PERSON', 'Mitschuldner X', 'ACTIVE', 'x')`,
      [x, REALM_A],
    );
    const l5 = await loan([A, x], [{ propertyReferenceId: P3, share: '1/1' }]);
    const later = await json<View>(await changeOf(l5, { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: REASON }), 201);
    await pool.query(`UPDATE party SET status = 'INACTIVE', deactivated_at = now(), deactivation_reason = 'x' WHERE id = $1`, [x]);
    const before = await json<View>(await call(REALM_A, 'GET', `/loans/${l5}`), 200);
    const refused = await errorOf(await voidOf(l5, later.borrowerPeriodId), 422);
    const byChange = await errorOf(await changeOf(l5, { validFrom: '2026-01-01', borrowerPartyIds: [A, x], reason: REASON }), 422);
    expect(refused).toEqual(byChange);
    expect(refused).toMatchObject({ code: 'PARTY_INACTIVE', details: { partyId: x } });
    expect(await json<View>(await call(REALM_A, 'GET', `/loans/${l5}`), 200)).toEqual(before);
    expect((await json<{ items: View[] }>(await call(REALM_A, 'GET', `/loans/${l5}/borrower-changes`), 200)).items.map((p) => [p.status, p.version])).toEqual([
      ['VALID', 1],
      ['VALID', 1],
    ]);
    // The counter-check: the same void on a twin Loan whose earlier borrower is ACTIVE (INACTIVE is final, §19.1).
    const l6 = await loan([A, D], [{ propertyReferenceId: P3, share: '1/1' }]);
    const twin = await json<View>(await changeOf(l6, { validFrom: '2025-07-01', borrowerPartyIds: [A], reason: REASON }), 201);
    expect(await json<View>(await voidOf(l6, twin.borrowerPeriodId), 200)).toMatchObject({ status: 'VOID', version: 2 });
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${l6}`), 200)).borrowerPartyIds).toEqual([A, D]);
  });

  it('GET /loans?partyId= finds B, a former borrower of L (the mirror names A alone)', async () => {
    const found = (await json<{ items: View[] }>(await call(REALM_A, 'GET', `/loans?partyId=${B}`), 200)).items.map((x) => x.loanId);
    expect(found).toContain(ids['L']);
    expect((await json<View>(await call(REALM_A, 'GET', `/loans/${ids['L']}`), 200)).borrowerPartyIds).toEqual([A]);
  });
});
