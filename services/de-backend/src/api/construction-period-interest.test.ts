import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ConstructionPeriodInterestDeductibleError,
  ConstructionPeriodInterestMismatchError,
  ConstructionPeriodInterestNotAllowedError,
  ConstructionPeriodInterestNotFoundError,
  ConstructionPeriodInterestVoidError,
  TreatmentNotAllowedError,
  VersionConflictError,
  constructionPeriodInterestCommands,
  type ConstructionPeriodInterest,
  type PrincipalVerifier,
} from '../application/index.js';
import type { BusinessDate } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';
import { conditionalReadAnswers } from './conditional-read.test-support.js';

/**
 * VC-X-36 HTTP contract (api-design.md §59E "Routes", "Order of checks on create"): the record's six routes, their
 * bodies and field errors, `If-Match`, the DTO; the classification's `constructionPeriodInterestId` and the answers of
 * its refusals. Synthetic data.
 */
const REALM = '64b0c0ffee0000000000000a';
const R = '0c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const L = '1c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const [P1, P2] = ['2c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c', '3c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c'];
const PARTY = '4c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const SPLIT = '5c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3c';
const record: ConstructionPeriodInterest = {
  id: R,
  mreRealmId: REALM,
  loanId: L,
  propertyReferenceIds: [P1, P2],
  measure: 'Dachgeschossausbau (synthetisch)',
  herstellungFrom: '2028-01-15' as BusinessDate,
  herstellungUntil: '2028-10-31' as BusinessDate,
  useIntent: 'Vermietung',
  advanceExpenseDeductible: false,
  buildingFundsShare: { numerator: 4n, denominator: 5n },
  earlierYearsTreatment: 'keine Vorjahre',
  sourceReferences: ['Darlehensvertrag'],
  notes: null,
  reviewState: 'UNREVIEWED',
  advisorPartyId: null,
  status: 'VALID',
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2028-01-20T08:00:00Z'),
  createdBy: 'anna@example.com',
  updatedAt: new Date('2028-01-20T08:00:00Z'),
  version: 1,
};
const body = {
  loanId: L,
  propertyReferenceIds: [P1, P2],
  measure: ' Dachgeschossausbau (synthetisch) ',
  herstellungFrom: '2028-01-15',
  herstellungUntil: '2028-10-31',
  useIntent: 'Vermietung',
  advanceExpenseDeductible: false,
  buildingFundsShare: '8/10',
  earlierYearsTreatment: 'keine Vorjahre',
  sourceReferences: ['Darlehensvertrag'],
};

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
const call = (base: string, method: string, path: string, b?: unknown, extra: Record<string, string> = {}) =>
  fetch(`${base}/api/v1${path}`, { method, headers: { ...headers, ...extra }, ...(b === undefined ? {} : { body: JSON.stringify(b) }) });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: Record<string, unknown> } }).error;
const fieldsOf = async (res: Response) => ((await errorOf(res)).details as { fields: unknown[] }).fields;

describe('the construction-period record’s routes (§59E)', () => {
  it('POST 201 with the DTO, ETag and Location; the share kept reduced; the key passed; GET one with the classifications naming it', async () => {
    const seen: unknown[] = [];
    const base = await start({
      constructionPeriodInterest: {
        create: async (input) => {
          seen.push(input);
          return { record, replayed: false };
        },
        get: async () => ({
          record,
          classifications: [{ classificationId: PARTY, splitId: SPLIT, treatment: 'CAPITALIZED', reviewState: 'USER_CONFIRMED', current: true }],
        }),
      },
    });
    const res = await call(base, 'POST', '/construction-period-interest', body, { 'idempotency-key': 'k1' });
    expect([res.status, res.headers.get('etag'), res.headers.get('location')]).toEqual([201, '"1"', `/api/v1/construction-period-interest/${R}`]);
    expect(await res.json()).toMatchObject({
      constructionPeriodInterestId: R,
      buildingFundsShare: '4/5',
      status: 'VALID',
      reviewState: 'UNREVIEWED',
      version: 1,
    });
    expect(seen[0]).toMatchObject({
      loanId: L,
      measure: 'Dachgeschossausbau (synthetisch)',
      buildingFundsShare: { numerator: 4n, denominator: 5n },
      notes: null,
      idempotencyKey: 'k1',
    });
    const one = await call(base, 'GET', `/construction-period-interest/${R}`);
    expect(one.headers.get('etag')).toBe('"1"');
    expect(((await one.json()) as { classifications: unknown }).classifications).toEqual([
      { classificationId: PARTY, sourceType: 'TRANSACTION_SPLIT', sourceId: SPLIT, treatment: 'CAPITALIZED', reviewState: 'USER_CONFIRMED', current: true },
    ]);
  });

  it('VC-X-126 (§16.2 test 2): GET /construction-period-interest/{id} (R7) answers If-None-Match (its tag, *) with 200, the body and the same ETag, also HEAD; no-store', async () => {
    const base = await start({ constructionPeriodInterest: { get: async () => ({ record, classifications: [] }) } });
    const { first, answers, expected } = await conditionalReadAnswers((method, extra) =>
      call(base, method, `/construction-period-interest/${R}`, undefined, extra),
    );
    expect(first.slice(1, 4)).toEqual([200, '"1"', 'no-store']);
    expect(answers).toEqual(expected);
  });

  it('400, field errors: the share, duplicates, the period, the counts, unknown fields; the Loan never in an amend; the advisor only with ADVISOR_CONFIRMED', async () => {
    const base = await start({});
    expect(
      await fieldsOf(
        await call(base, 'POST', '/construction-period-interest', {
          ...body,
          buildingFundsShare: '6/5',
          propertyReferenceIds: [P1, P1],
          herstellungUntil: '2028-01-14',
          sourceReferences: [],
        }),
      ),
    ).toEqual(
      expect.arrayContaining([
        { field: 'buildingFundsShare', code: 'OUT_OF_RANGE' },
        { field: 'propertyReferenceIds.1', code: 'DUPLICATE' },
        { field: 'herstellungUntil', code: 'OUT_OF_RANGE' },
      ]),
    );
    expect((await call(base, 'POST', '/construction-period-interest', { ...body, buildingFundsShare: '0/5' })).status).toBe(400);
    expect((await call(base, 'POST', '/construction-period-interest', { ...body, propertyReferenceIds: [] })).status).toBe(400);
    expect((await call(base, 'POST', `/construction-period-interest/${R}/amend`, { loanId: L })).status).toBe(400);
    expect(await fieldsOf(await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'ADVISOR_CONFIRMED' }))).toEqual([
      { field: 'advisorPartyId', code: 'REQUIRED' },
    ]);
    expect(await fieldsOf(await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'CONFIRMED', advisorPartyId: PARTY }))).toEqual(
      [{ field: 'advisorPartyId', code: 'NOT_ALLOWED' }],
    );
    // VC-X-117 (§90A decided question 5): the known but refused states keep INVALID_FORMAT (VC-X-169); another text INVALID_ENUM.
    for (const [reviewState, code] of [
      ['UNREVIEWED', 'INVALID_FORMAT'],
      ['NEEDS_REVIEW', 'INVALID_FORMAT'],
      ['MAYBE', 'INVALID_ENUM'],
      ['confirmed', 'INVALID_ENUM'],
    ]) {
      expect(await fieldsOf(await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState })), reviewState).toEqual([
        { field: 'reviewState', code },
      ]);
    }
    expect((await call(base, 'POST', `/construction-period-interest/${R}/void`, {})).status).toBe(400);
    expect((await call(base, 'GET', '/construction-period-interest?year=2028')).status).toBe(400);
  });

  it('amend, confirm, void with If-Match; the list by Loan and PropertyReference; 404, 412 on a version conflict, 409 CONSTRUCTION_PERIOD_INTEREST_VOID', async () => {
    const seen: unknown[] = [];
    const base = await start({
      constructionPeriodInterest: {
        amend: async (input) => {
          seen.push(input);
          return { record: { ...record, version: 2 }, changed: true };
        },
        confirm: async (input) => {
          seen.push(input);
          throw new VersionConflictError([1], 2);
        },
        void: async () => {
          throw new ConstructionPeriodInterestVoidError(R);
        },
        list: async (input) => {
          seen.push(input);
          return [record];
        },
        get: async () => {
          throw new ConstructionPeriodInterestNotFoundError(R);
        },
      },
    });
    const amended = await call(base, 'POST', `/construction-period-interest/${R}/amend`, { buildingFundsShare: '1/1', notes: 'x' }, { 'if-match': '"1"' });
    expect([amended.status, amended.headers.get('etag')]).toEqual([200, '"2"']);
    expect(seen[0]).toMatchObject({ id: R, expectedVersions: [1], changes: { buildingFundsShare: { numerator: 1n, denominator: 1n }, notes: 'x' } });
    const confirmed = await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: PARTY });
    expect(confirmed.status).toBe(412);
    expect(seen[1]).toMatchObject({ step: { reviewState: 'ADVISOR_CONFIRMED', advisorPartyId: PARTY } });
    const voided = await call(base, 'POST', `/construction-period-interest/${R}/void`, { reason: 'doppelt' });
    expect([voided.status, (await errorOf(voided)).details?.['reason']]).toEqual([409, 'CONSTRUCTION_PERIOD_INTEREST_VOID']);
    expect((await call(base, 'GET', `/construction-period-interest/${R}`)).status).toBe(404);
    const listed = await call(base, 'GET', `/construction-period-interest?loanId=${L}&propertyReferenceId=${P1}`);
    expect([listed.status, ((await listed.json()) as { items: unknown[] }).items.length]).toEqual([200, 1]);
    expect(seen[2]).toMatchObject({ loanId: L, propertyReferenceId: P1 });
  });
});

describe('a classification naming a record (§59E "Order of checks on create")', () => {
  const classify = {
    sourceType: 'TRANSACTION_SPLIT',
    sourceId: SPLIT,
    taxCategory: 'LOAN_INTEREST',
    treatment: 'CAPITALIZED',
    supersedes: null,
    constructionPeriodInterestId: R,
  };

  it('400 NOT_ALLOWED at once: another treatment, a WEG source, with an anschaffungsnahe link; the id passed through otherwise', async () => {
    const seen: unknown[] = [];
    const base = await start({ taxation: { create: async (input) => (seen.push(input), Promise.reject(new ConstructionPeriodInterestNotFoundError(R))) } });
    for (const b of [
      { ...classify, taxCategory: 'NOT_RELEVANT', treatment: 'NOT_RELEVANT' },
      { ...classify, sourceType: 'WEG_RESERVE_WITHDRAWAL', sourcePosition: 1, taxCategory: 'WEG_SPENDING' },
      { ...classify, taxCategory: 'MAINTENANCE', anschaffungsnaheAcquisitionId: PARTY },
    ]) {
      expect(await fieldsOf(await call(base, 'POST', '/tax-classifications', b)), JSON.stringify(b)).toContainEqual({
        field: 'constructionPeriodInterestId',
        code: 'NOT_ALLOWED',
      });
    }
    expect(seen).toEqual([]);
    const passed = await call(base, 'POST', '/tax-classifications', classify);
    expect([passed.status, (await errorOf(passed)).details]).toEqual([404, { constructionPeriodInterestId: R }]);
    expect(seen[0]).toMatchObject({ constructionPeriodInterestId: R });
  });

  it.each([
    [
      new TreatmentNotAllowedError('FINANCING', ['DEDUCTIBLE', 'NOT_RELEVANT'], undefined, undefined, 'CONSTRUCTION_PERIOD_INTEREST_REQUIRED'),
      422,
      'TREATMENT_NOT_ALLOWED',
      'CONSTRUCTION_PERIOD_INTEREST_REQUIRED',
    ],
    [new ConstructionPeriodInterestVoidError(R), 409, 'CONFLICT', 'CONSTRUCTION_PERIOD_INTEREST_VOID'],
    [
      new ConstructionPeriodInterestMismatchError({ loanId: L, propertyReferenceId: null, recordLoanId: null, recordPropertyReferenceIds: [P1] }),
      409,
      'CONFLICT',
      'CONSTRUCTION_PERIOD_INTEREST_MISMATCH',
    ],
    [new ConstructionPeriodInterestDeductibleError(R), 409, 'CONFLICT', 'CONSTRUCTION_PERIOD_INTEREST_DEDUCTIBLE'],
  ] as const)('%s answers %i %s', async (error, status, code, reason) => {
    const base = await start({ taxation: { create: async () => Promise.reject(error) } });
    const res = await call(base, 'POST', '/tax-classifications', classify);
    const answered = await errorOf(res);
    expect([res.status, answered.code, answered.details?.['reason']]).toEqual([status, code, reason]);
  });

  it('NOT_INTEREST from the checks answers 400 NOT_ALLOWED at the field', async () => {
    const base = await start({ taxation: { create: async () => Promise.reject(new ConstructionPeriodInterestNotAllowedError('NOT_INTEREST')) } });
    expect(await fieldsOf(await call(base, 'POST', '/tax-classifications', classify))).toEqual([
      { field: 'constructionPeriodInterestId', code: 'NOT_ALLOWED' },
    ]);
  });

  it('§59E amendment (VC-X-36 follow-up): the lock answers 422 TREATMENT_NOT_ALLOWED; a record create and /confirm with the reason alone, the repository never called', async () => {
    const MESSAGE = 'Darlehenszinsen werden in diesem Bestand nicht aktiviert (Entscheidung des Projektinhabers, 2026-12-18, zu Frage 23).';
    const touched: string[] = [];
    // Only the key's read-only lookup may be reached ("As implemented (VC-X-36 follow-up)" 3): an unknown key, so the lock.
    const repository = new Proxy({} as Parameters<typeof constructionPeriodInterestCommands>[0], {
      get: (_, name) => () => (
        touched.push(String(name)),
        name === 'peekCreate' ? Promise.resolve(undefined) : Promise.reject(new Error('the repository must not be called'))
      ),
    });
    const real = constructionPeriodInterestCommands(repository);
    const base = await start({
      constructionPeriodInterest: { create: real.create, confirm: real.confirm },
      taxation: {
        create: async () =>
          Promise.reject(
            new TreatmentNotAllowedError('FINANCING', ['DEDUCTIBLE', 'NOT_RELEVANT'], undefined, undefined, 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED'),
          ),
      },
    });
    const classified = await call(base, 'POST', '/tax-classifications', classify);
    expect([classified.status, await errorOf(classified)]).toEqual([
      422,
      {
        code: 'TREATMENT_NOT_ALLOWED',
        message: MESSAGE,
        details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED', categoryType: 'FINANCING', allowed: ['DEDUCTIBLE', 'NOT_RELEVANT'] },
      },
    ]);
    const created = await call(base, 'POST', '/construction-period-interest', body, { 'idempotency-key': 'k1' });
    const confirmed = await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'CONFIRMED' }, { 'if-match': '"1"' });
    for (const res of [created, confirmed]) {
      expect([res.status, await errorOf(res)]).toEqual([
        422,
        { code: 'TREATMENT_NOT_ALLOWED', message: MESSAGE, details: { reason: 'LOAN_INTEREST_CAPITALIZATION_EXCLUDED' } },
      ]);
    }
    // A body error still comes first (400), and nothing reached the repository.
    expect((await call(base, 'POST', `/construction-period-interest/${R}/confirm`, { reviewState: 'UNREVIEWED' })).status).toBe(400);
    expect(touched).toEqual(['peekCreate']);
  });

  it('§59E amendment, "As implemented (VC-X-36 follow-up)" 3: the key before the lock: a replay answers the stored record, another payload 409', async () => {
    const stored = new Proxy({} as Parameters<typeof constructionPeriodInterestCommands>[0], {
      get: (_, name) => (name === 'peekCreate' ? async () => ({ kind: 'REPLAYED', record }) : () => Promise.reject(new Error(String(name)))),
    });
    const conflicting = new Proxy({} as Parameters<typeof constructionPeriodInterestCommands>[0], {
      get: (_, name) => (name === 'peekCreate' ? async () => ({ kind: 'IDEMPOTENCY_CONFLICT' }) : () => Promise.reject(new Error(String(name)))),
    });
    const replay = await start({ constructionPeriodInterest: { create: constructionPeriodInterestCommands(stored).create } });
    const res = await call(replay, 'POST', '/construction-period-interest', body, { 'idempotency-key': 'k1' });
    expect([
      res.status,
      res.headers.get('idempotent-replayed'),
      ((await res.json()) as { constructionPeriodInterestId: string }).constructionPeriodInterestId,
    ]).toEqual([201, 'true', R]);
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    const conflict = await start({ constructionPeriodInterest: { create: constructionPeriodInterestCommands(conflicting).create } });
    const refused = await call(conflict, 'POST', '/construction-period-interest', body, { 'idempotency-key': 'k1' });
    expect([refused.status, (await errorOf(refused)).code]).toEqual([409, 'CONFLICT']);
  });
});
