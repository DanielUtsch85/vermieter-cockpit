import type pg from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, REALM_A, usePhase2App } from './phase-2-acceptance.test-support.js';

/**
 * VC-X-115 through the HTTP API and the database (api-design.md §58V "Amendment of 2026-12-22", rules 3 and 5, "Tests
 * the implementation needs": a set wholly outside letting and self-use; Entscheidung des Projektinhabers, 2026-12-22,
 * questions 3, 4 and 7). The borrowers' tenure is ended by §26.2's ownership change (the seller's Ownership closed on
 * `effectiveDate − 1`), so the end of letting `E` is the change's `effectiveDate`. Synthetic Parties, ids and texts only.
 */
const P1 = '0000a115-0000-4000-8000-000000000001';
const P2 = '0000a115-0000-4000-8000-000000000002';
const P3 = '0000a115-0000-4000-8000-000000000003';
const P4 = '0000a115-0000-4000-8000-000000000004';
const P5 = '0000a115-0000-4000-8000-000000000005';
const A = '0000b115-0000-4000-8000-00000000000a';
const B = '0000b115-0000-4000-8000-00000000000b';
const C = '0000b115-0000-4000-8000-00000000000c';
const BANK = '0000b115-0000-4000-8000-000000000009';
const E = '2028-04-01';
const SALE = ['Notarvertrag Verkauf vom 2028-02-01, Übergang 2028-04-01 (synthetisch)', 'Kontoauszug Darlehen zum 2028-03-31 (synthetisch)'];

type Answer = { status: number; body: Record<string, unknown> };

describe.skipIf(databaseUrl === undefined)('a set wholly outside letting from the end of letting (VC-X-115, §58V amendment)', () => {
  const { ctx, call, json, eur } = usePhase2App('loan_letting_end_e2e');
  let pool: pg.Pool;
  const own = new Map<string, string>();
  const post = async (path: string, body: unknown): Promise<Answer> => {
    const res = await call(REALM_A, 'POST', path, body);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const loan = async (borrowers: readonly string[] = [A]) =>
    (
      await json<{ loanId: string }>(
        await call(REALM_A, 'POST', '/loans', {
          lenderPartyId: BANK,
          borrowerPartyIds: borrowers,
          principalOriginal: eur('180000.00'),
          startDate: '2027-01-01',
        }),
        201,
      )
    ).loanId;
  const allocate = async (loanId: string, shares: Readonly<Record<string, string>>, validFrom = '2027-01-01') =>
    (
      await json<{ allocationSetId: string }>(
        await call(REALM_A, 'POST', `/loans/${loanId}/allocations`, {
          validFrom,
          allocations: Object.entries(shares).map(([propertyReferenceId, share]) => ({ propertyReferenceId, share })),
        }),
        201,
      )
    ).allocationSetId;
  const outside = (loanId: string, validFrom: string, extra: Record<string, unknown> = {}) =>
    post(`/loans/${loanId}/allocations`, { validFrom, allocations: [], outsideLetting: { share: '1/1' }, useEvidence: SALE, ...extra });
  const error = (a: Answer) => a.body['error'] as { code: string; details: Record<string, unknown> };
  const change = async (pr: string, close: readonly string[], create: readonly (readonly [string, string])[]) =>
    json(
      await call(REALM_A, 'POST', `/property-references/${pr}/ownership-changes`, {
        effectiveDate: E,
        reason: 'Verkauf (synthetisch)',
        close: close.map((key) => own.get(key)),
        create: create.map(([ownerPartyId, share]) => ({ ownerPartyId, share })),
      }),
      201,
    );

  beforeAll(async () => {
    ({ pool } = ctx);
    for (const [i, id] of [P1, P2, P3, P4, P5].entries()) {
      await pool.query(
        `INSERT INTO property_reference (id, mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, $3, 'ACTIVE', 'x')`,
        [id, REALM_A, `6512f0c2a1b2c3d4e5f6b11${i + 1}`],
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
    // P1, P3: A alone; P2: A alone, kept; P4, P5: A and B by halves.
    for (const [pr, owner, share] of [
      [P1, A, '1/1'],
      [P2, A, '1/1'],
      [P3, A, '1/1'],
      [P4, A, '1/2'],
      [P4, B, '1/2'],
      [P5, A, '1/2'],
      [P5, B, '1/2'],
    ] as const) {
      const res = await call(REALM_A, 'POST', '/ownerships', { propertyReferenceId: pr, ownerPartyId: owner, share, validFrom: '2026-01-01' });
      own.set(`${pr}:${owner}`, (await json<{ ownershipId: string }>(res, 201)).ownershipId);
    }
    // From 2028-04-01: A sells all of P1 to C; A sells half of P3 (a partial sale); B (no borrower) sells their half of
    // P4; A sells their half of P5, B keeps theirs (rule 10's example of a co-owner).
    await change(P1, [`${P1}:${A}`], [[C, '1/1']]);
    await change(
      P3,
      [`${P3}:${A}`],
      [
        [A, '1/2'],
        [C, '1/2'],
      ],
    );
    await change(P4, [`${P4}:${B}`], [[C, '1/2']]);
    await change(P5, [`${P5}:${A}`], [[C, '1/2']]);
  });

  it('accepted from E and after; refused on E − 1 with LETTING_NOT_ENDED and the date; stored without a marking', async () => {
    const l = await loan();
    await allocate(l, { [P1]: '1/1' });
    const early = await outside(l, '2028-03-31');
    expect(early.status).toBe(422);
    expect(error(early)).toMatchObject({ code: 'LETTING_NOT_ENDED', details: { propertyReferenceId: P1, lettingEndedOn: E } });
    const onE = await outside(l, E);
    expect(onE.status).toBe(201);
    expect(onE.body).toMatchObject({ allocations: [], outsideLetting: { share: '1/1' }, useEvidence: SALE, lettingEnd: null, validFrom: E });
    const later = await loan();
    await allocate(later, { [P1]: '1/1' });
    expect((await outside(later, '2028-07-01')).status).toBe(201);
    // A set wholly outside letting after one: nothing is named, nothing is still let.
    expect((await outside(later, '2028-08-01')).status).toBe(201);
  });

  it('refused as the first set (both details null), also with SELF_USE; without useEvidence 400 REQUIRED; on PURCHASE_PRICE 400 NOT_ALLOWED_FOR_BASIS', async () => {
    const l = await loan();
    for (const extra of [{}, { lettingEnd: 'SELF_USE' }]) {
      const first = await outside(l, E, extra);
      expect(first.status).toBe(422);
      expect(error(first)).toEqual(expect.objectContaining({ code: 'LETTING_NOT_ENDED', details: { propertyReferenceId: null, lettingEndedOn: null } }));
    }
    await allocate(l, { [P1]: '1/1' });
    const noEvidence = await post(`/loans/${l}/allocations`, { validFrom: E, allocations: [], outsideLetting: { share: '1/1' } });
    expect(noEvidence.status).toBe(400);
    expect(error(noEvidence).details['fields']).toEqual([{ field: 'useEvidence', code: 'REQUIRED' }]);
    const price = await outside(l, E, { basis: 'PURCHASE_PRICE' });
    expect(price.status).toBe(400);
    expect(error(price).details['fields']).toEqual([{ field: 'outsideLetting', code: 'NOT_ALLOWED_FOR_BASIS' }]);
    // Counter-check: the same body MANUAL is accepted.
    expect((await outside(l, E)).status).toBe(201);
  });

  it('refused when one of two named PropertyReferences is still let (the first by id); a partial sale and a non-borrower selling give no end', async () => {
    const two = await loan();
    await allocate(two, { [P1]: '1/2', [P2]: '1/2' });
    const stillLet = await outside(two, '2028-06-01');
    expect(stillLet.status).toBe(422);
    expect(error(stillLet).details).toEqual({ propertyReferenceId: P2, lettingEndedOn: null });
    for (const pr of [P3, P4]) {
      const l = await loan();
      await allocate(l, { [pr]: '1/1' });
      const answer = await outside(l, '2028-06-01');
      expect(answer.status, pr).toBe(422);
      expect(error(answer).details, pr).toEqual({ propertyReferenceId: pr, lettingEndedOn: null });
    }
    // Counter-check: A's half of P5 sold while the co-owner B (no Loan) keeps theirs: no borrower holds P5 from E.
    const coOwned = await loan();
    await allocate(coOwned, { [P5]: '1/2', [P1]: '1/2' });
    expect((await outside(coOwned, '2028-03-31')).status).toBe(422);
    expect((await outside(coOwned, E)).status).toBe(201);
  });

  it('SELF_USE: accepted without a derived end, stored, returned by each read of §41.3 (null on every other set) and in the AuditRecord', async () => {
    const l = await loan();
    const before = await allocate(l, { [P2]: '1/1' });
    const selfUse = await outside(l, '2028-06-01', { lettingEnd: 'SELF_USE' });
    expect(selfUse.status).toBe(201);
    expect(selfUse.body).toMatchObject({ allocations: [], lettingEnd: 'SELF_USE' });
    const id = selfUse.body['allocationSetId'] as string;
    expect(Object.keys(selfUse.body).indexOf('lettingEnd')).toBe(Object.keys(selfUse.body).indexOf('useEvidence') + 1);
    const list = await json<{ items: { allocationSetId: string; lettingEnd: unknown }[] }>(await call(REALM_A, 'GET', `/loans/${l}/allocations`), 200);
    expect(list.items.map((s) => [s.allocationSetId, s.lettingEnd])).toEqual([
      [before, null],
      [id, 'SELF_USE'],
    ]);
    expect(await json(await call(REALM_A, 'GET', `/loans/${l}/allocations?asOf=2028-06-01`), 200)).toMatchObject({
      set: { allocationSetId: id, lettingEnd: 'SELF_USE' },
    });
    expect(await json(await call(REALM_A, 'GET', `/loans/${l}/allocations?asOf=2028-05-31`), 200)).toMatchObject({
      set: { allocationSetId: before, lettingEnd: null },
    });
    const ofP2 = await json<{ items: { loanId: string; lettingEnd: unknown }[] }>(await call(REALM_A, 'GET', `/property-references/${P2}/loans`), 200);
    expect(ofP2.items.filter((i) => i.loanId === l)).toEqual([expect.objectContaining({ allocationSetId: before, lettingEnd: null })]);
    const stored = await pool.query(`SELECT letting_end FROM loan_allocation_set WHERE id = $1`, [id]);
    expect(stored.rows).toEqual([{ letting_end: 'SELF_USE' }]);
    const audits = await pool.query(
      `SELECT entity_id, metadata FROM audit_record WHERE entity_type = 'LoanAllocationSet' AND entity_id IN ($1, $2) AND action = 'CREATED'`,
      [before, id],
    );
    const metadata = new Map(audits.rows.map((r: { entity_id: string; metadata: Record<string, unknown> }) => [r.entity_id, r.metadata]));
    expect(metadata.get(id)).toMatchObject({ lettingEnd: 'SELF_USE' });
    expect(metadata.get(before)).not.toHaveProperty('lettingEnd');
  });

  it('lettingEnd on a set with a LETTING row 400 NOT_ALLOWED_FOR_SET; another value 400 INVALID_ENUM; an empty set without the whole part as before', async () => {
    const l = await loan();
    await allocate(l, { [P2]: '1/1' });
    const named = await post(`/loans/${l}/allocations`, {
      validFrom: '2028-06-01',
      allocations: [{ propertyReferenceId: P2, share: '1/1' }],
      lettingEnd: 'SELF_USE',
    });
    expect(named.status).toBe(400);
    expect(error(named).details['fields']).toEqual([{ field: 'lettingEnd', code: 'NOT_ALLOWED_FOR_SET' }]);
    const other = await outside(l, '2028-06-01', { lettingEnd: 'SALE' });
    expect(other.status).toBe(400);
    expect(error(other).details['fields']).toEqual([{ field: 'lettingEnd', code: 'INVALID_ENUM' }]);
    // VC-X-117 (§90A test 4): unchanged, another type is INVALID_FORMAT, the empty text INVALID_ENUM.
    expect(error(await outside(l, '2028-06-01', { lettingEnd: 5 })).details['fields']).toEqual([{ field: 'lettingEnd', code: 'INVALID_FORMAT' }]);
    expect(error(await outside(l, '2028-06-01', { lettingEnd: '' })).details['fields']).toEqual([{ field: 'lettingEnd', code: 'INVALID_ENUM' }]);
    const empty = await post(`/loans/${l}/allocations`, { validFrom: '2028-06-01', allocations: [] });
    expect(error(empty).details['fields']).toEqual([{ field: 'allocations', code: 'INVALID_FORMAT' }]);
    const whole = await post(`/loans/${l}/allocations`, {
      validFrom: '2028-06-01',
      allocations: [{ propertyReferenceId: P2, share: '1/1' }],
      outsideLetting: { share: '1/1' },
      useEvidence: SALE,
    });
    expect(error(whole).details['fields']).toEqual([{ field: 'outsideLetting.share', code: 'OUT_OF_RANGE' }]);
  });
});
