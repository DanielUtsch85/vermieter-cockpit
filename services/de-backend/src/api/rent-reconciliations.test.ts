import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NotRemovableError,
  RemovalTooEarlyError,
  NotWritableError,
  WriteBackFailedError,
  WriteBackInProgressError,
  AboveSuggestionError,
  AccessError,
  AlreadyMatchedError,
  NotConfirmableError,
  NotRejectableError,
  SuggestionStaleError,
  IdempotencyKeyConflictError,
  MreRentTermNotFoundError,
  MreUnavailableError,
  NoRentCashError,
  NotReleasableError,
  ReconciliationNotFoundError,
  RentCashExceededError,
  RentNotProposableError,
  type RentSplitProposalView,
  TransactionNotCountedError,
  TransactionNotFoundError,
  TransactionNotInflowError,
  VersionConflictError,
  type CreateReconciliationInput,
  type PrincipalVerifier,
  type RentPaymentReconciliation,
  type TermCoverage,
  type TransactionCoverage,
} from '../application/index.js';
import { Money } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';
import { conditionalReadAnswers } from './conditional-read.test-support.js';

/** VC-4-01 HTTP contract (api-design.md §37.1). */
const REALM = '64b0c0ffee00000000000017';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const TX = '1b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const eur = (amount: string) => Money.of(amount, 'EUR');
const reconciliation = {
  id: ID,
  mreRealmId: REALM,
  status: 'CONFIRMED',
  transactionId: TX,
  mreTenantId: TENANT,
  mreRentTerm: '2027010100',
  matchedAmount: eur('800.00'),
  confidence: null,
  suggestionReason: null,
  confirmedAt: new Date('2027-01-05T10:00:00Z'),
  confirmedBy: 'anna@example.com',
  releasedAt: null,
  releasedBy: null,
  releaseReason: null,
  rejectedAt: null,
  rejectedBy: null,
  rejectReason: null,
  notes: 'Januar',
  mreWriteBackState: 'NOT_WRITTEN',
  mreWriteBackAttemptId: null,
  mreWriteBackLeaseUntil: null,
  mreWrittenBackAt: null,
  mreWrittenBackBy: null,
  mrePayment: null,
  mreWriteBackError: null,
  mreWriteBackFailedAt: null,
  mreLastLeaseUntil: null,
  mreRemovedAt: null,
  mreRemovedBy: null,
  createdAt: new Date('2027-01-05T10:00:00Z'),
  version: 1,
} as unknown as RentPaymentReconciliation;

const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(commands: CommandOverrides): Promise<string> {
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith(commands) }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const headers = { authorization: 'Bearer a.b.c', organizationid: REALM, 'content-type': 'application/json' };
const call = (base: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}/api/v1${path}`, { method, headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: unknown } }).error;
const body = {
  transactionId: TX.toUpperCase(),
  mreTenantId: TENANT,
  mreRentTerm: '2027010100',
  matchedAmount: { amount: '800.00', currency: 'EUR' },
  notes: ' Januar ',
};

describe('POST /api/v1/rent-reconciliations', () => {
  it("201 with the reconciliation and ETag; the caller's Authorization header and key are passed on; a replay is marked", async () => {
    const seen: CreateReconciliationInput[] = [];
    let replayed = false;
    const base = await start({
      rentReconciliations: {
        create: async (input) => {
          seen.push(input);
          const answer = { reconciliation, replayed };
          replayed = true;
          return answer;
        },
      },
    });
    const res = await call(base, 'POST', '/rent-reconciliations', body, { 'idempotency-key': 'm1' });
    expect(res.status).toBe(201);
    expect(res.headers.get('etag')).toBe('"1"');
    expect(await res.json()).toEqual({
      reconciliationId: ID,
      mreRealmId: REALM,
      status: 'CONFIRMED',
      transactionId: TX,
      mreTenantId: TENANT,
      mreRentTerm: '2027010100',
      matchedAmount: { amount: '800.00', currency: 'EUR' },
      confidence: null,
      suggestionReason: null,
      confirmedAt: '2027-01-05T10:00:00.000Z',
      confirmedBy: 'anna@example.com',
      releasedAt: null,
      releasedBy: null,
      releaseReason: null,
      rejectedAt: null,
      rejectedBy: null,
      rejectReason: null,
      notes: 'Januar',
      mreWriteBackState: 'NOT_WRITTEN',
      mreWriteBackLeaseUntil: null,
      mreWrittenBackAt: null,
      mreWrittenBackBy: null,
      mrePayment: null,
      mreWriteBackError: null,
      mreWriteBackFailedAt: null,
      mreLastLeaseUntil: null,
      mreRemovedAt: null,
      mreRemovedBy: null,
      createdAt: '2027-01-05T10:00:00.000Z',
      version: 1,
    });
    expect(seen[0]).toMatchObject({
      authorizationHeader: 'Bearer a.b.c',
      transactionId: TX,
      mreTenantId: TENANT,
      mreRentTerm: '2027010100',
      notes: 'Januar',
      idempotencyKey: 'm1',
    });
    expect(seen[0]?.matchedAmount.equals(eur('800.00'))).toBe(true);
    expect((await call(base, 'POST', '/rent-reconciliations', body, { 'idempotency-key': 'm1' })).headers.get('idempotent-replayed')).toBe('true');
  });

  it('400 with the field codes', async () => {
    const base = await start({});
    const fieldsOf = async (payload: unknown) => {
      const res = await call(base, 'POST', '/rent-reconciliations', payload);
      expect(res.status, JSON.stringify(payload)).toBe(400);
      return ((await errorOf(res)).details as { fields: unknown[] }).fields;
    };
    expect(await fieldsOf({ ...body, matchedAmount: { amount: '0.00', currency: 'EUR' } })).toEqual([{ field: 'matchedAmount.amount', code: 'NOT_POSITIVE' }]);
    expect(await fieldsOf({ ...body, mreRentTerm: '2027023100' })).toEqual([{ field: 'mreRentTerm', code: 'INVALID_TERM' }]);
    expect(await fieldsOf({ ...body, mreRentTerm: '202701' })).toEqual([{ field: 'mreRentTerm', code: 'INVALID_TERM' }]);
    for (const bad of [
      { ...body, mreTenantId: 'Tina' },
      { ...body, transactionId: 'x' },
      { ...body, matchedAmount: 800 },
      { ...body, status: 'CONFIRMED' },
      { ...body, notes: 'x'.repeat(2001) },
    ]) {
      await fieldsOf(bad);
    }
    const { transactionId: _t, ...withoutTransaction } = body;
    await fieldsOf(withoutTransaction);
  });

  it.each([
    [new TransactionNotFoundError(TX), 404, 'NOT_FOUND', { transactionId: TX }],
    [
      new TransactionNotCountedError('CONFIRMED', 'REVERSAL'),
      409,
      'CONFLICT',
      { reason: 'TRANSACTION_NOT_COUNTED', status: 'CONFIRMED', correctionRole: 'REVERSAL' },
    ],
    [new TransactionNotInflowError('x'), 422, 'TRANSACTION_NOT_INFLOW', undefined],
    [new NoRentCashError('x'), 422, 'NO_RENT_CASH', undefined],
    [new AlreadyMatchedError(ID), 409, 'CONFLICT', { reason: 'ALREADY_MATCHED', reconciliationId: ID }],
    [
      new RentCashExceededError(eur('800.00'), eur('300.00')),
      409,
      'CONFLICT',
      { reason: 'RENT_CASH_EXCEEDED', rentCash: { amount: '800.00', currency: 'EUR' }, available: { amount: '300.00', currency: 'EUR' } },
    ],
    [new MreRentTermNotFoundError(TENANT, '2027010100'), 422, 'MRE_RENT_TERM_NOT_FOUND', { mreTenantId: TENANT, mreRentTerm: '2027010100' }],
    [new MreUnavailableError('down'), 503, 'EXTERNAL_SYSTEM_ERROR', undefined],
    [new AccessError('FORBIDDEN', 'MRE refused'), 403, 'FORBIDDEN', undefined],
    [new IdempotencyKeyConflictError('x'), 409, 'CONFLICT', undefined],
  ])('%s → %i %s', async (error, status, code, details) => {
    const base = await start({ rentReconciliations: { create: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', '/rent-reconciliations', body);
    expect(res.status).toBe(status);
    expect(await errorOf(res)).toMatchObject({ code, ...(details === undefined ? {} : { details }) });
  });

  it('the 422 for a term MRE did not return is worded neutrally (MRE also answers 404 when its database fails)', async () => {
    const base = await start({ rentReconciliations: { create: async () => Promise.reject(new MreRentTermNotFoundError(TENANT, '2027010100')) } });
    expect(((await errorOf(await call(base, 'POST', '/rent-reconciliations', body))) as unknown as { message: string }).message).toBe(
      'MRE did not return this rent term.',
    );
  });
});

describe('POST /api/v1/rent-reconciliations/{id}/release', () => {
  it('passes the reason and If-Match; 200 with ETag', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        release: async (input) => {
          seen.push(input);
          return { reconciliation: { ...reconciliation, status: 'RELEASED', version: 2 }, changed: true };
        },
      },
    });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/release`, { reason: ' falscher Monat ' }, { 'if-match': '"1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"2"');
    expect(seen[0]).toMatchObject({ reconciliationId: ID, reason: 'falscher Monat', expectedVersions: [1] });
  });

  it('400 for a missing or long reason or another key; refusals mapped', async () => {
    const base = await start({ rentReconciliations: { release: async () => Promise.reject(new NotReleasableError('SUGGESTED')) } });
    for (const bad of [{}, { reason: '' }, { reason: 'x'.repeat(501) }, { reason: 'x', status: 'RELEASED' }]) {
      expect((await call(base, 'POST', `/rent-reconciliations/${ID}/release`, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call(base, 'POST', '/rent-reconciliations/nope/release', { reason: 'x' })).status).toBe(400);
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/release`, { reason: 'x' });
    expect(res.status).toBe(409);
    expect(await errorOf(res)).toMatchObject({ code: 'CONFLICT', details: { reason: 'NOT_RELEASABLE', status: 'SUGGESTED' } });
  });

  it.each([
    [new ReconciliationNotFoundError(ID), 404, 'NOT_FOUND'],
    [new VersionConflictError([1], 2), 412, 'VERSION_CONFLICT'],
  ])('%s → %i %s', async (error, status, code) => {
    const base = await start({ rentReconciliations: { release: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/release`, { reason: 'x' });
    expect(res.status).toBe(status);
    expect((await errorOf(res)).code).toBe(code);
  });
});

describe('GET /api/v1/rent-reconciliations', () => {
  it('one with ETag; unknown is 404; a malformed id is 400', async () => {
    const base = await start({
      rentReconciliations: {
        get: async ({ reconciliationId }) => {
          if (reconciliationId !== ID) throw new ReconciliationNotFoundError(reconciliationId);
          return reconciliation;
        },
      },
    });
    const res = await call(base, 'GET', `/rent-reconciliations/${ID.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"1"');
    expect((await call(base, 'GET', `/rent-reconciliations/${TX}`)).status).toBe(404);
    expect((await call(base, 'GET', '/rent-reconciliations/x')).status).toBe(400);
  });

  it('VC-X-126 (§16.2 test 2): GET /rent-reconciliations/{id} (R9) answers If-None-Match (its tag, *) with 200, the body and the same ETag, also HEAD; no-store', async () => {
    const base = await start({ rentReconciliations: { get: async () => reconciliation } });
    const { first, answers, expected } = await conditionalReadAnswers((method, extra) => call(base, method, `/rent-reconciliations/${ID}`, undefined, extra));
    expect(first.slice(1, 4)).toEqual([200, '"1"', 'no-store']);
    expect(answers).toEqual(expected);
  });

  it('the list passes its filters (status as a list) and paging; unknown parameters are 400', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        list: async (input) => {
          seen.push(input);
          return { items: [reconciliation], page: 2, pageSize: 10, total: 11 };
        },
      },
    });
    const res = await call(
      base,
      'GET',
      `/rent-reconciliations?status=CONFIRMED,RELEASED&transactionId=${TX}&mreTenantId=${TENANT}&mreRentTerm=2027010100&page=2&pageSize=10`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ page: 2, pageSize: 10, total: 11, items: [{ reconciliationId: ID }] });
    expect(seen[0]).toMatchObject({
      filter: { status: ['CONFIRMED', 'RELEASED'], transactionId: TX, mreTenantId: TENANT, mreRentTerm: '2027010100' },
      page: { page: 2, pageSize: 10 },
    });
    for (const bad of ['status=OPEN', 'status=', 'mreRentTerm=2027', 'mreTenantId=x', 'pageSize=201', 'checkMre=true']) {
      expect((await call(base, 'GET', `/rent-reconciliations?${bad}`)).status, bad).toBe(400);
    }
  });

  it('mreWriteBackState: a comma list of the write-back states, any of them; unknown, empty, lower case or repeated is 400 INVALID_FORMAT (VC-X-87, §58W)', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        list: async (input) => {
          seen.push(input);
          return { items: [], page: 1, pageSize: 1, total: 0 };
        },
      },
    });
    const ok = await call(base, 'GET', '/rent-reconciliations?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN,FAILED&pageSize=1');
    expect(ok.status).toBe(200);
    expect(seen[0]).toMatchObject({ filter: { status: ['CONFIRMED'], mreWriteBackState: ['NOT_WRITTEN', 'FAILED'] }, page: { page: 1, pageSize: 1 } });
    // Every state of §37.4 and §37.5 is accepted; a value given twice in the list is the same filter, as `status` on this route.
    const all = 'NOT_WRITTEN,PENDING,WRITTEN,FAILED,REMOVAL_REQUIRED,REMOVING,REMOVED,REMOVAL_FAILED';
    expect((await call(base, 'GET', `/rent-reconciliations?mreWriteBackState=${all}`)).status).toBe(200);
    expect((await call(base, 'GET', '/rent-reconciliations?mreWriteBackState=FAILED,FAILED')).status).toBe(200);
    expect(seen[2]).toMatchObject({ filter: { mreWriteBackState: ['FAILED', 'FAILED'] } });
    // Without the parameter the filter is absent, not an empty list.
    await call(base, 'GET', '/rent-reconciliations');
    expect((seen[3] as { filter: object }).filter).toEqual({});
    const calls = seen.length;
    for (const bad of ['NOPE', '', 'failed', 'NOT_WRITTEN,', ',FAILED', 'NOT_WRITTEN,NOPE', 'NOT_WRITTEN FAILED']) {
      const res = await call(base, 'GET', `/rent-reconciliations?mreWriteBackState=${encodeURIComponent(bad)}`);
      expect(res.status, bad).toBe(400);
      expect(await errorOf(res), bad).toEqual(
        expect.objectContaining({ code: 'VALIDATION_ERROR', details: { fields: [{ field: 'mreWriteBackState', code: 'INVALID_FORMAT' }] } }),
      );
    }
    const repeated = await call(base, 'GET', '/rent-reconciliations?mreWriteBackState=FAILED&mreWriteBackState=NOT_WRITTEN');
    expect(repeated.status).toBe(400);
    expect((await errorOf(repeated)).details).toEqual({ fields: [{ field: 'mreWriteBackState', code: 'INVALID_FORMAT' }] });
    expect(seen).toHaveLength(calls);
  });
});

describe('GET /api/v1/rent-reconciliations/terms/{mreTenantId}/{mreRentTerm} (§37.2)', () => {
  const coverage: TermCoverage = {
    mreTenantId: TENANT,
    mreRentTerm: '2027010100',
    reconciliations: [reconciliation],
    matchedTotal: eur('800.00'),
    mreStatus: 'AVAILABLE',
    mre: {
      amountDue: eur('800.00'),
      payments: [{ date: '2027-01-05' as never, amount: eur('800.00'), type: 'transfer', reference: 'DE-RPR-x' }],
      notices: [{ document: 'invoice', sentAt: '2027-01-06T07:15:00.000Z' }],
    },
    coverage: 'MATCHED',
    openAmount: eur('0.00'),
  };

  it("200 with both sides; the caller's Authorization header is passed on", async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        termCoverage: async (input) => {
          seen.push(input);
          return coverage;
        },
      },
    });
    const res = await call(base, 'GET', `/rent-reconciliations/terms/${TENANT}/2027010100`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      mreTenantId: TENANT,
      mreRentTerm: '2027010100',
      reconciliations: [expect.objectContaining({ reconciliationId: ID })],
      matchedTotal: { amount: '800.00', currency: 'EUR' },
      mreStatus: 'AVAILABLE',
      mre: {
        amountDue: { amount: '800.00', currency: 'EUR' },
        payments: [{ date: '2027-01-05', amount: { amount: '800.00', currency: 'EUR' }, type: 'transfer', reference: 'DE-RPR-x' }],
        notices: [{ document: 'invoice', sentAt: '2027-01-06T07:15:00.000Z' }],
      },
      coverage: 'MATCHED',
      openAmount: { amount: '0.00', currency: 'EUR' },
    });
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', mreTenantId: TENANT, mreRentTerm: '2027010100' });
  });

  it('UNAVAILABLE answers nulls for the MRE side; a refused caller is 403', async () => {
    const base = await start({
      rentReconciliations: { termCoverage: async () => ({ ...coverage, mreStatus: 'UNAVAILABLE', mre: null, coverage: null, openAmount: null }) },
    });
    expect(await (await call(base, 'GET', `/rent-reconciliations/terms/${TENANT}/2027010100`)).json()).toMatchObject({
      mreStatus: 'UNAVAILABLE',
      mre: null,
      coverage: null,
      openAmount: null,
    });
    await stopAndStart({ rentReconciliations: { termCoverage: async () => Promise.reject(new AccessError('FORBIDDEN', 'x')) } }).then(async (b) =>
      expect((await call(b, 'GET', `/rent-reconciliations/terms/${TENANT}/2027010100`)).status).toBe(403),
    );
  });

  it('400 for a malformed Tenant, a malformed term or a query parameter', async () => {
    const base = await start({});
    for (const path of [
      `/rent-reconciliations/terms/Tina/2027010100`,
      `/rent-reconciliations/terms/${TENANT}/2027013200`,
      `/rent-reconciliations/terms/${TENANT}/2027010100?checkMre=true`,
    ]) {
      expect((await call(base, 'GET', path)).status, path).toBe(400);
    }
  });
});

describe('GET /api/v1/transactions/{id}/rent-reconciliations (§37.2)', () => {
  const coverage: TransactionCoverage = {
    transactionId: TX,
    status: 'CONFIRMED',
    direction: 'INFLOW',
    correctionRole: null,
    counted: true,
    rentCash: eur('800.00'),
    matchedTotal: eur('300.00'),
    available: eur('500.00'),
    reconciliations: [reconciliation],
  };

  it('200 with the cash view; null amounts stay null; unknown is 404; malformed id or query is 400', async () => {
    const base = await start({
      rentReconciliations: {
        transactionCoverage: async ({ transactionId }) => {
          if (transactionId !== TX) throw new TransactionNotFoundError(transactionId);
          return coverage;
        },
      },
    });
    const res = await call(base, 'GET', `/transactions/${TX.toUpperCase()}/rent-reconciliations`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      transactionId: TX,
      status: 'CONFIRMED',
      direction: 'INFLOW',
      correctionRole: null,
      counted: true,
      rentCash: { amount: '800.00', currency: 'EUR' },
      matchedTotal: { amount: '300.00', currency: 'EUR' },
      available: { amount: '500.00', currency: 'EUR' },
      reconciliations: [expect.objectContaining({ reconciliationId: ID })],
    });
    expect((await call(base, 'GET', `/transactions/${ID}/rent-reconciliations`)).status).toBe(404);
    expect((await call(base, 'GET', '/transactions/x/rent-reconciliations')).status).toBe(400);
    expect((await call(base, 'GET', `/transactions/${TX}/rent-reconciliations?x=1`)).status).toBe(400);
    await stopAndStart({ rentReconciliations: { transactionCoverage: async () => ({ ...coverage, rentCash: null, available: null, counted: false }) } }).then(
      async (b) =>
        expect(await (await call(b, 'GET', `/transactions/${TX}/rent-reconciliations`)).json()).toMatchObject({
          rentCash: null,
          available: null,
          counted: false,
        }),
    );
  });
});

describe('suggestions (§37.3)', () => {
  const suggestion = {
    ...reconciliation,
    status: 'SUGGESTED',
    confidence: 'MEDIUM',
    suggestionReason: 'EXACT_AMOUNT',
    confirmedAt: null,
    confirmedBy: null,
  } as unknown as RentPaymentReconciliation;

  it("suggest: 200 with the window and the written items; the caller's Authorization header is passed on", async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        suggest: async (input) => {
          seen.push(input);
          return { from: input.from, to: input.to, items: [suggestion], skipped: { unconfirmed: 2, noRentCash: 1, decidedBefore: 3 } };
        },
      },
    });
    const res = await call(base, 'POST', '/rent-reconciliations/suggest', { from: '2027-01', to: '2027-12' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      from: '2027-01',
      to: '2027-12',
      items: [expect.objectContaining({ reconciliationId: ID, status: 'SUGGESTED', confidence: 'MEDIUM', suggestionReason: 'EXACT_AMOUNT' })],
      // §37.6: why other inflows were not seen, and the pairs left out as decided before (VC-X-78).
      skipped: { unconfirmed: 2, noRentCash: 1, decidedBefore: 3 },
    });
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', from: '2027-01', to: '2027-12' });
  });

  it('suggest: 400 for a malformed month, to before from, more than 12 months or another key; MRE down is 503', async () => {
    const base = await start({ rentReconciliations: { suggest: async () => Promise.reject(new MreUnavailableError('down')) } });
    const fieldsOf = async (payload: unknown) => {
      const res = await call(base, 'POST', '/rent-reconciliations/suggest', payload);
      expect(res.status, JSON.stringify(payload)).toBe(400);
      return ((await errorOf(res)).details as { fields: unknown[] }).fields;
    };
    expect(await fieldsOf({ from: '2027-02', to: '2027-01' })).toEqual([{ field: 'to', code: 'INVALID_RANGE' }]);
    expect(await fieldsOf({ from: '2027-01', to: '2028-01' })).toEqual([{ field: 'to', code: 'RANGE_TOO_LONG' }]);
    for (const bad of [
      { from: '2027-13', to: '2027-12' },
      { from: '2027-1', to: '2027-02' },
      { from: '2027-01' },
      { from: '2027-01', to: '2027-01', realm: 'x' },
    ])
      await fieldsOf(bad);
    const res = await call(base, 'POST', '/rent-reconciliations/suggest', { from: '2027-01', to: '2027-01' });
    expect(res.status).toBe(503);
  });

  it('confirm: passes the amount, If-Match and the header; 200 with ETag; no body is fine; 400 for a non-positive amount', async () => {
    const seen: { matchedAmount?: Money }[] = [];
    const base = await start({
      rentReconciliations: {
        confirm: async (input) => {
          seen.push(input);
          return { reconciliation: { ...reconciliation, version: 2 }, changed: true };
        },
      },
    });
    const res = await call(
      base,
      'POST',
      `/rent-reconciliations/${ID}/confirm`,
      { matchedAmount: { amount: '700.00', currency: 'EUR' } },
      { 'if-match': '"1"' },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"2"');
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', reconciliationId: ID, expectedVersions: [1] });
    expect(seen[0]?.matchedAmount?.equals(eur('700.00'))).toBe(true);
    expect(
      (await fetch(`${base}/api/v1/rent-reconciliations/${ID}/confirm`, { method: 'POST', headers: { authorization: 'Bearer a.b.c', organizationid: REALM } }))
        .status,
    ).toBe(200);
    expect(seen[1]).not.toHaveProperty('matchedAmount');
    const bad = await call(base, 'POST', `/rent-reconciliations/${ID}/confirm`, { matchedAmount: { amount: '0.00', currency: 'EUR' } });
    expect(bad.status).toBe(400);
    expect(((await errorOf(bad)).details as { fields: unknown[] }).fields).toEqual([{ field: 'matchedAmount.amount', code: 'NOT_POSITIVE' }]);
    expect((await call(base, 'POST', `/rent-reconciliations/${ID}/confirm`, { status: 'CONFIRMED' })).status).toBe(400);
  });

  it.each([
    [new AboveSuggestionError(eur('800.00')), 422, 'ABOVE_SUGGESTION', { suggested: { amount: '800.00', currency: 'EUR' } }],
    [new NotConfirmableError('REJECTED'), 409, 'CONFLICT', { reason: 'NOT_CONFIRMABLE', status: 'REJECTED' }],
    [new SuggestionStaleError(eur('300.00')), 409, 'CONFLICT', { reason: 'SUGGESTION_STALE', openAmount: { amount: '300.00', currency: 'EUR' } }],
    [new RentCashExceededError(eur('800.00'), eur('0.00')), 409, 'CONFLICT', { reason: 'RENT_CASH_EXCEEDED' }],
    [new MreRentTermNotFoundError(TENANT, '2027010100'), 422, 'MRE_RENT_TERM_NOT_FOUND', undefined],
    [new MreUnavailableError('down'), 503, 'EXTERNAL_SYSTEM_ERROR', undefined],
    [new ReconciliationNotFoundError(ID), 404, 'NOT_FOUND', undefined],
    [new VersionConflictError([1], 2), 412, 'VERSION_CONFLICT', undefined],
  ])('confirm: %s → %i %s', async (error, status, code, details) => {
    const base = await start({ rentReconciliations: { confirm: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/confirm`, {});
    expect(res.status).toBe(status);
    expect(await errorOf(res)).toMatchObject({ code, ...(details === undefined ? {} : { details }) });
  });

  it('reject: passes the trimmed reason and If-Match; 400 for a missing or long reason; refusals mapped', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        reject: async (input) => {
          seen.push(input);
          if ((input as { reason: string }).reason === 'nein') throw new NotRejectableError('CONFIRMED');
          return { reconciliation: { ...suggestion, status: 'REJECTED', version: 2 }, changed: true };
        },
      },
    });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/reject`, { reason: ' anderer Mieter ' }, { 'if-match': '"1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"2"');
    expect(seen[0]).toMatchObject({ reconciliationId: ID, reason: 'anderer Mieter', expectedVersions: [1] });
    for (const bad of [{}, { reason: '' }, { reason: 'x'.repeat(501) }, { reason: 'x', status: 'REJECTED' }]) {
      expect((await call(base, 'POST', `/rent-reconciliations/${ID}/reject`, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const refused = await call(base, 'POST', `/rent-reconciliations/${ID}/reject`, { reason: 'nein' });
    expect(refused.status).toBe(409);
    expect(await errorOf(refused)).toMatchObject({ code: 'CONFLICT', details: { reason: 'NOT_REJECTABLE', status: 'CONFIRMED' } });
  });
});

describe('write-back to MRE (§37.4)', () => {
  const writtenAt = new Date('2027-01-06T08:00:00Z');
  const written = {
    ...reconciliation,
    mreWriteBackState: 'WRITTEN',
    mreWrittenBackAt: writtenAt,
    mreWrittenBackBy: 'anna@example.com',
    mrePayment: { date: '03/01/2027', amount: eur('800.00'), type: 'transfer', reference: `DE-RPR-${ID}` },
    mreWriteBackAttemptId: 'internal',
    version: 3,
  } as unknown as RentPaymentReconciliation;

  it('200 with the written state, the payment snapshot and ETag; the caller’s header and If-Match passed on; no body or {} only', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        writeBack: async (input) => {
          seen.push(input);
          return { reconciliation: written, changed: true };
        },
      },
    });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/write-back-to-mre`, {}, { 'if-match': '"1"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"3"');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      mreWriteBackState: 'WRITTEN',
      mreWrittenBackAt: '2027-01-06T08:00:00.000Z',
      mreWrittenBackBy: 'anna@example.com',
      mrePayment: { date: '03/01/2027', amount: { amount: '800.00', currency: 'EUR' }, type: 'transfer', reference: `DE-RPR-${ID}` },
      mreWriteBackError: null,
      mreWriteBackFailedAt: null,
      mreWriteBackLeaseUntil: null,
    });
    // The attempt id stays internal.
    expect(JSON.stringify(body)).not.toContain('internal');
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', reconciliationId: ID, expectedVersions: [1] });
    expect(
      (
        await fetch(`${base}/api/v1/rent-reconciliations/${ID}/write-back-to-mre`, {
          method: 'POST',
          headers: { authorization: 'Bearer a.b.c', organizationid: REALM },
        })
      ).status,
    ).toBe(200);
    expect((await call(base, 'POST', `/rent-reconciliations/${ID}/write-back-to-mre`, { force: true })).status).toBe(400);
    expect((await call(base, 'POST', '/rent-reconciliations/x/write-back-to-mre', {})).status).toBe(400);
  });

  const failed = (code: ConstructorParameters<typeof WriteBackFailedError>[0], state = 'FAILED') =>
    new WriteBackFailedError(code, { ...reconciliation, mreWriteBackState: state } as unknown as RentPaymentReconciliation);
  it.each([
    [new NotWritableError('RELEASED'), 409, 'CONFLICT', { reason: 'NOT_WRITABLE', status: 'RELEASED' }],
    [new WriteBackInProgressError(TX), 409, 'CONFLICT', { reason: 'WRITE_BACK_IN_PROGRESS', reconciliationId: TX }],
    [failed('MRE_TERM_NOT_ROUND_TRIPPABLE', 'NOT_WRITTEN'), 409, 'CONFLICT', { reason: 'MRE_TERM_NOT_ROUND_TRIPPABLE', mreWriteBackState: 'NOT_WRITTEN' }],
    [failed('MRE_PAYMENT_CHANGED'), 409, 'CONFLICT', { reason: 'MRE_PAYMENT_CHANGED', mreWriteBackState: 'FAILED' }],
    [failed('MRE_TERM_CHANGED'), 409, 'CONFLICT', { reason: 'MRE_TERM_CHANGED', mreWriteBackState: 'FAILED' }],
    [
      failed('MRE_RENT_TERM_NOT_FOUND'),
      422,
      'MRE_RENT_TERM_NOT_FOUND',
      { reason: 'MRE_RENT_TERM_NOT_FOUND', mreWriteBackState: 'FAILED', mreTenantId: TENANT, mreRentTerm: '2027010100' },
    ],
    [failed('MRE_UNAVAILABLE'), 503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_UNAVAILABLE', mreWriteBackState: 'FAILED' }],
    [failed('MRE_WRITE_REFUSED'), 503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_WRITE_REFUSED', mreWriteBackState: 'FAILED' }],
    [new AccessError('FORBIDDEN', 'no'), 403, 'FORBIDDEN', undefined],
    [new ReconciliationNotFoundError(ID), 404, 'NOT_FOUND', undefined],
    [new VersionConflictError([1], 2), 412, 'VERSION_CONFLICT', undefined],
  ])('%s → %i %s', async (error, status, code, details) => {
    const base = await start({ rentReconciliations: { writeBack: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/write-back-to-mre`, {});
    expect(res.status).toBe(status);
    expect(await errorOf(res)).toMatchObject({ code, ...(details === undefined ? {} : { details }) });
  });

  it('release under a live lease is 409 WRITE_BACK_IN_PROGRESS', async () => {
    const base = await start({ rentReconciliations: { release: async () => Promise.reject(new WriteBackInProgressError(ID)) } });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/release`, { reason: 'x' });
    expect(res.status).toBe(409);
    expect(await errorOf(res)).toMatchObject({ details: { reason: 'WRITE_BACK_IN_PROGRESS', reconciliationId: ID } });
  });

  it('GET ?checkMre=true answers mrePresence with the caller’s header; without it null and no MRE read; other values or keys are 400', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        get: async () => written,
        getWithPresence: async (input) => {
          seen.push(input);
          return { reconciliation: written, mrePresence: 'MISSING' };
        },
      },
    });
    const checked = await call(base, 'GET', `/rent-reconciliations/${ID}?checkMre=true`);
    expect(checked.status).toBe(200);
    expect(checked.headers.get('etag')).toBe('"3"');
    expect(await checked.json()).toMatchObject({ mreWriteBackState: 'WRITTEN', mrePresence: 'MISSING' });
    expect(seen).toEqual([{ principal: expect.anything(), authorizationHeader: 'Bearer a.b.c', reconciliationId: ID }]);
    for (const path of [`/rent-reconciliations/${ID}`, `/rent-reconciliations/${ID}?checkMre=false`]) {
      expect(await (await call(base, 'GET', path)).json()).toMatchObject({ mrePresence: null });
    }
    expect(seen).toHaveLength(1);
    for (const bad of ['checkMre=yes', 'checkMre=true&x=1', 'x=1'])
      expect((await call(base, 'GET', `/rent-reconciliations/${ID}?${bad}`)).status, bad).toBe(400);
  });
});

describe('removal from MRE (§37.5)', () => {
  const removed = {
    ...reconciliation,
    status: 'RELEASED',
    mreWriteBackState: 'REMOVED',
    mreRemovedAt: new Date('2027-02-01T08:00:00Z'),
    mreRemovedBy: 'anna@example.com',
    mreLastLeaseUntil: new Date('2027-01-06T08:00:10Z'),
    version: 6,
  } as unknown as RentPaymentReconciliation;

  it('200 with REMOVED, its time and actor, the last lease end and ETag; the header and If-Match passed on; no body or {} only', async () => {
    const seen: unknown[] = [];
    const base = await start({
      rentReconciliations: {
        removeFromMre: async (input) => {
          seen.push(input);
          return { reconciliation: removed, changed: true };
        },
      },
    });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/remove-from-mre`, {}, { 'if-match': '"5"' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"6"');
    expect(await res.json()).toMatchObject({
      mreWriteBackState: 'REMOVED',
      mreRemovedAt: '2027-02-01T08:00:00.000Z',
      mreRemovedBy: 'anna@example.com',
      mreLastLeaseUntil: '2027-01-06T08:00:10.000Z',
    });
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', reconciliationId: ID, expectedVersions: [5] });
    expect((await call(base, 'POST', `/rent-reconciliations/${ID}/remove-from-mre`, { force: true })).status).toBe(400);
  });

  it.each([
    [new NotRemovableError('RELEASED', 'NOT_WRITTEN'), 409, 'CONFLICT', { reason: 'NOT_REMOVABLE', status: 'RELEASED', mreWriteBackState: 'NOT_WRITTEN' }],
    [new RemovalTooEarlyError(new Date('2027-01-06T08:01:10Z')), 409, 'CONFLICT', { reason: 'REMOVAL_TOO_EARLY', notBefore: '2027-01-06T08:01:10.000Z' }],
    [new WriteBackInProgressError(TX), 409, 'CONFLICT', { reason: 'WRITE_BACK_IN_PROGRESS', reconciliationId: TX }],
    [
      new WriteBackFailedError('MRE_PAYMENT_CHANGED', { ...reconciliation, mreWriteBackState: 'REMOVAL_FAILED' } as unknown as RentPaymentReconciliation),
      409,
      'CONFLICT',
      { reason: 'MRE_PAYMENT_CHANGED', mreWriteBackState: 'REMOVAL_FAILED' },
    ],
    [
      new WriteBackFailedError('MRE_UNAVAILABLE', { ...reconciliation, mreWriteBackState: 'REMOVAL_FAILED' } as unknown as RentPaymentReconciliation),
      503,
      'EXTERNAL_SYSTEM_ERROR',
      { reason: 'MRE_UNAVAILABLE' },
    ],
  ])('%s → %i %s', async (error, status, code, details) => {
    const base = await start({ rentReconciliations: { removeFromMre: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', `/rent-reconciliations/${ID}/remove-from-mre`, {});
    expect(res.status).toBe(status);
    expect(await errorOf(res)).toMatchObject({ code, details });
  });
});

async function stopAndStart(commands: CommandOverrides): Promise<string> {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  return start(commands);
}

describe('GET /api/v1/rent-reconciliations/split-proposal (§37.6, #126)', () => {
  const TX_ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
  const TENANT_ID = '6512f0c2a1b2c3d4e5f60a01';
  const FLAT = '6a0000000000000000000001';
  const GARAGE = '6a0000000000000000000002';
  const query = (q: Record<string, string>) => `/rent-reconciliations/split-proposal?${new URLSearchParams(q).toString()}`;
  const proposal = {
    transactionId: TX_ID,
    mreTenantId: TENANT_ID,
    mreRentTerm: '2027020100',
    amount: Money.of('790.00', 'EUR'),
    term: { rent: Money.of('650.00', 'EUR'), charges: Money.of('150.00', 'EUR'), adjustments: Money.of('0.00', 'EUR'), due: Money.of('800.00', 'EUR') },
    property: { mrePropertyIds: [FLAT, GARAGE], propertyReferenceId: null, unlinkedMrePropertyIds: [FLAT, GARAGE] },
    splits: [
      { financialCategoryCode: 'RENT_BASE', amount: Money.of('650.00', 'EUR'), propertyReferenceId: null },
      { financialCategoryCode: 'RENT_OPERATING_COST_ADVANCE', amount: Money.of('140.00', 'EUR'), propertyReferenceId: null },
    ],
    unallocated: Money.of('0.00', 'EUR'),
    flags: [
      { code: 'AMOUNT_DIFFERS_FROM_TERM', details: { difference: Money.of('-10.00', 'EUR') } },
      { code: 'ALREADY_SPLIT' },
      { code: 'NO_PROPERTY_REFERENCE', details: { reason: 'PROPERTY_NOT_LINKED', mrePropertyIds: [FLAT, GARAGE], unlinkedMrePropertyIds: [FLAT, GARAGE] } },
    ],
  } as unknown as RentSplitProposalView;

  it('200 with the proposal as Money JSON; the query reaches the use case with the caller header; the id lower-cased', async () => {
    const seen: unknown[] = [];
    const base = await start({ rentReconciliations: { splitProposal: async (input) => (seen.push(input), proposal) } });
    const res = await call(base, 'GET', query({ transactionId: TX_ID.toUpperCase(), mreTenantId: TENANT_ID, mreRentTerm: '2027020100' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      transactionId: TX_ID,
      mreTenantId: TENANT_ID,
      mreRentTerm: '2027020100',
      amount: { amount: '790.00', currency: 'EUR' },
      term: {
        rent: { amount: '650.00', currency: 'EUR' },
        charges: { amount: '150.00', currency: 'EUR' },
        adjustments: { amount: '0.00', currency: 'EUR' },
        due: { amount: '800.00', currency: 'EUR' },
      },
      property: { mrePropertyIds: [FLAT, GARAGE], propertyReferenceId: null, unlinkedMrePropertyIds: [FLAT, GARAGE] },
      splits: [
        { financialCategoryCode: 'RENT_BASE', amount: { amount: '650.00', currency: 'EUR' }, propertyReferenceId: null },
        { financialCategoryCode: 'RENT_OPERATING_COST_ADVANCE', amount: { amount: '140.00', currency: 'EUR' }, propertyReferenceId: null },
      ],
      unallocated: { amount: '0.00', currency: 'EUR' },
      flags: [
        { code: 'AMOUNT_DIFFERS_FROM_TERM', details: { difference: { amount: '-10.00', currency: 'EUR' } } },
        { code: 'ALREADY_SPLIT' },
        { code: 'NO_PROPERTY_REFERENCE', details: { reason: 'PROPERTY_NOT_LINKED', mrePropertyIds: [FLAT, GARAGE], unlinkedMrePropertyIds: [FLAT, GARAGE] } },
      ],
    });
    expect(seen[0]).toMatchObject({ authorizationHeader: 'Bearer a.b.c', transactionId: TX_ID, mreTenantId: TENANT_ID, mreRentTerm: '2027020100' });
  });

  it('#368: a linked property is on the proposal and every split, the unlinked garage named, in the order of the amended answer', async () => {
    const P = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
    const linked = {
      ...proposal,
      property: { mrePropertyIds: [FLAT, GARAGE], propertyReferenceId: P, unlinkedMrePropertyIds: [GARAGE] },
      splits: proposal.splits.map((s) => ({ ...s, propertyReferenceId: P })),
      flags: [],
    } as unknown as RentSplitProposalView;
    const base = await start({ rentReconciliations: { splitProposal: async () => linked } });
    const body = (await (await call(base, 'GET', query({ transactionId: TX_ID, mreTenantId: TENANT_ID, mreRentTerm: '2027020100' }))).json()) as Record<
      string,
      unknown
    >;
    expect(Object.keys(body)).toEqual(['transactionId', 'mreTenantId', 'mreRentTerm', 'amount', 'term', 'property', 'splits', 'unallocated', 'flags']);
    expect(Object.keys(body.property as object)).toEqual(['mrePropertyIds', 'propertyReferenceId', 'unlinkedMrePropertyIds']);
    expect(body).toMatchObject({
      property: { mrePropertyIds: [FLAT, GARAGE], propertyReferenceId: P, unlinkedMrePropertyIds: [GARAGE] },
      splits: [{ propertyReferenceId: P }, { propertyReferenceId: P }],
      flags: [],
    });
  });

  it('400 for a missing or malformed parameter or an unknown one; the route is not taken for a reconciliation id', async () => {
    const base = await start({ rentReconciliations: { splitProposal: async () => proposal } });
    for (const q of [
      { mreTenantId: TENANT_ID, mreRentTerm: '2027020100' },
      { transactionId: 'x', mreTenantId: TENANT_ID, mreRentTerm: '2027020100' },
      { transactionId: TX_ID, mreTenantId: 'x', mreRentTerm: '2027020100' },
      { transactionId: TX_ID, mreTenantId: TENANT_ID, mreRentTerm: '202702' },
      { transactionId: TX_ID, mreTenantId: TENANT_ID, mreRentTerm: '2027020100', extra: '1' },
    ]) {
      expect((await call(base, 'GET', query(q))).status, JSON.stringify(q)).toBe(400);
    }
  });

  it.each([
    [new TransactionNotFoundError('t'), 404, 'NOT_FOUND', undefined],
    [new RentNotProposableError('t', 'OUTFLOW', 'CONFIRMED'), 409, 'CONFLICT', { reason: 'NOT_PROPOSABLE', direction: 'OUTFLOW', status: 'CONFIRMED' }],
    [new MreRentTermNotFoundError(TENANT_ID, '2027020100'), 422, 'MRE_RENT_TERM_NOT_FOUND', undefined],
    [new MreUnavailableError('down'), 503, 'EXTERNAL_SYSTEM_ERROR', undefined],
    [new AccessError('FORBIDDEN', 'x'), 403, 'FORBIDDEN', undefined],
  ])('%s → %i %s', async (error, status, code, details) => {
    const base = await start({ rentReconciliations: { splitProposal: async () => Promise.reject(error) } });
    const res = await call(base, 'GET', query({ transactionId: TX_ID, mreTenantId: TENANT_ID, mreRentTerm: '2027020100' }));
    expect(res.status).toBe(status);
    expect(await errorOf(res)).toMatchObject(details === undefined ? { code } : { code, details });
  });
});
