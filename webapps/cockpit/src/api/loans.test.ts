import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import {
  acquisition,
  allocationSet,
  BANK,
  BORROWER_CHANGE,
  borrowerPeriod,
  INACTIVE,
  KAI,
  lettingEndedProposal,
  LOAN,
  LOAN_OTHER,
  loan,
  NORA,
  PARTIES,
  statement,
  SET,
  taxConfirmation,
  terms,
} from '../financing/fixtures.test-support';
import { page, PROPERTY, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  createLoan,
  createLoanAllocation,
  createLoanTerms,
  getLoan,
  listAcquisitions,
  listBorrowerPeriods,
  listLoanAllocations,
  listLoans,
  listLoanTerms,
  listParties,
  type CreateLoanAllocationInputDto,
  type CreateLoanInputDto,
  type CreateLoanTermsInputDto,
} from './loans';
import {
  amendLoan,
  closeLoan,
  createBorrowerChange,
  voidBalanceStatement,
  voidBorrowerChange,
  voidLoan,
  voidLoanAllocation,
  voidLoanTerms,
} from './loan-commands';
import { getLettingEndedProposal } from './loan-reviews';
import { confirmAllocationSet, listTaxConfirmations, withdrawTaxConfirmation } from './tax-confirmations';
import { createParty } from './parties';

/**
 * Client contract of the financing area, step F1 (Issue #409; api-design.md §41.1–§41.3, §19.1, §27.1): the requests
 * as they leave the browser, and the answers the client accepts. A Loan must name the Realm asked for; a period of the
 * terms and an allocation set carry no Realm and must name the Loan asked for. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const LOAN_BODY: CreateLoanInputDto = {
  lenderPartyId: BANK,
  borrowerPartyIds: [NORA, KAI],
  principalOriginal: { amount: '250000.00', currency: 'EUR' },
  startDate: '2026-01-15',
  disbursementDate: '2026-02-01',
};
const TERMS_BODY: CreateLoanTermsInputDto = {
  validFrom: '2026-02-01',
  interestRate: '3.45',
  repaymentModel: 'ANNUITY',
  scheduledPayment: { amount: '1135.42', currency: 'EUR' },
  firstPaymentDate: '2026-02-28',
  paymentIntervalMonths: 1,
};
const SET_BODY: CreateLoanAllocationInputDto = { validFrom: '2026-02-01', basis: 'MANUAL', allocations: [{ propertyReferenceId: PROPERTY, share: '1/1' }] };
const created = loan({ borrowerPartyIds: [NORA, KAI] });

describe('GET /loans and GET /loans/{id} (api-design.md §41.1)', () => {
  it('the list sends the query as given, with the Realm and the token; a Loan of another Realm refuses the page', async () => {
    const { client: de, calls } = client(json(200, page([loan()])), json(200, page([loan(), loan({ loanId: LOAN_OTHER, mreRealmId: REALM_B })])));
    expect((await listLoans(de, { status: 'ACTIVE', partyId: BANK, page: '2', pageSize: '50' })).items).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/api/v1/loans?status=ACTIVE&partyId=${BANK}&page=2&pageSize=50`);
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-1');
    await expect(listLoans(de, {})).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
  });

  it('one Loan with its ETag; another Realm or another Loan is refused, never shown', async () => {
    const { client: de, calls } = client(
      json(200, loan(), { etag: '"1"' }),
      json(200, loan({ mreRealmId: REALM_B })),
      json(200, loan({ loanId: LOAN_OTHER })),
      envelope(404, 'NOT_FOUND', { loanId: LOAN }),
    );
    expect(await getLoan(de, LOAN)).toEqual({ loan: loan(), etag: '"1"' });
    expect(calls[0]?.url).toBe(`/api/v1/loans/${LOAN}`);
    await expect(getLoan(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
    await expect(getLoan(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getLoan(de, LOAN)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('the id is one encoded path segment', async () => {
    const { client: de, calls } = client(envelope(400, 'VALIDATION_ERROR'));
    await expect(getLoan(de, '../x?y')).rejects.toMatchObject({ status: 400 });
    expect(calls[0]?.url).toBe('/api/v1/loans/..%2Fx%3Fy');
  });
});

describe('POST /loans (api-design.md §41.1)', () => {
  it('one JSON request with the Idempotency-Key of the intent and no If-Match; a replay is accepted as the Loan', async () => {
    const { client: de, calls } = client(json(201, created), json(201, created, { 'idempotent-replayed': 'true' }));
    expect(await createLoan(de, LOAN_BODY, 'key-1')).toEqual(created);
    expect(await createLoan(de, LOAN_BODY, 'key-1')).toEqual(created);
    const call = calls[0];
    expect([call?.method, call?.url, call?.body]).toEqual(['POST', '/api/v1/loans', JSON.stringify(LOAN_BODY)]);
    expect(call?.headers.get('idempotency-key')).toBe('key-1');
    expect(call?.headers.get('content-type')).toBe('application/json');
    expect(call?.headers.has('if-match')).toBe(false);
    expect(calls[1]?.headers.get('idempotency-key')).toBe('key-1');
  });

  it('an answer of another Realm, lender, borrower list or currency is refused, never shown', async () => {
    const { client: de } = client(
      json(201, { ...created, mreRealmId: REALM_B }),
      json(201, { ...created, lenderPartyId: KAI }),
      json(201, { ...created, borrowerPartyIds: [KAI, NORA] }),
      json(201, { ...created, borrowerPartyIds: [NORA] }),
      json(201, { ...created, borrowerPartyIds: [NORA, BANK] }),
      json(201, { ...created, borrowerPartyIds: null }),
      json(201, { ...created, principalOriginal: { amount: '250000.00', currency: 'USD' } }),
    );
    await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
    for (let i = 0; i < 6; i += 1) await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('an answer with one borrower more than sent is refused (aus dem Review von #411)', async () => {
    // Request [NORA, BANK] (lender KAI), answer [NORA, BANK, X]: every sent borrower is in place, one is added at the end.
    const body: CreateLoanInputDto = { ...LOAN_BODY, lenderPartyId: KAI, borrowerPartyIds: [NORA, BANK] };
    const { client: de } = client(
      json(201, { ...created, lenderPartyId: KAI, borrowerPartyIds: [NORA, BANK, INACTIVE] }),
      json(201, { ...created, lenderPartyId: KAI, borrowerPartyIds: [NORA, BANK] }),
    );
    await expect(createLoan(de, body, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    expect((await createLoan(de, body, 'k')).borrowerPartyIds).toEqual([NORA, BANK]);
  });

  it('ids in another letter case are the same ids (the backend answers them in lower case)', async () => {
    const { client: de } = client(json(201, created));
    expect(await createLoan(de, { ...LOAN_BODY, lenderPartyId: BANK.toUpperCase() }, 'k')).toEqual(created);
  });

  it('refusals keep their status, code, details and field errors', async () => {
    const { client: de } = client(
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'borrowerPartyIds.0', code: 'LENDER_IS_BORROWER' }] }),
      envelope(422, 'PARTY_INACTIVE', { partyId: KAI }),
      envelope(404, 'NOT_FOUND', { acquisitionId: LOAN_OTHER }),
      new TypeError('network down'),
    );
    await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ status: 400, fields: [{ field: 'borrowerPartyIds.0', code: 'LENDER_IS_BORROWER' }] });
    await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ status: 422, code: 'PARTY_INACTIVE', details: { partyId: KAI } });
    await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ status: 404, details: { acquisitionId: LOAN_OTHER } });
    await expect(createLoan(de, LOAN_BODY, 'k')).rejects.toMatchObject({ status: 0, code: CLIENT_CODES.network });
  });
});

describe('terms and allocation sets name their Loan (api-design.md §41.2, §41.3: no mreRealmId)', () => {
  it('the lists of one Loan; an item of another Loan refuses the whole list', async () => {
    const { client: de, calls } = client(
      json(200, { items: [terms(), terms({ termsId: LOAN_OTHER, status: 'VOID' })] }),
      json(200, { items: [allocationSet()] }),
      json(200, { items: [terms(), terms({ loanId: LOAN_OTHER })] }),
      json(200, { items: [allocationSet({ loanId: LOAN_OTHER })] }),
    );
    expect(await listLoanTerms(de, LOAN)).toHaveLength(2);
    expect(await listLoanAllocations(de, LOAN)).toHaveLength(1);
    expect(calls.map((c) => c.url)).toEqual([`/api/v1/loans/${LOAN}/terms`, `/api/v1/loans/${LOAN}/allocations`]);
    await expect(listLoanTerms(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(listLoanAllocations(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('the creates send the body with the Idempotency-Key and no If-Match; an answer for another Loan is refused', async () => {
    const { client: de, calls } = client(
      json(201, terms()),
      json(201, allocationSet()),
      json(201, terms({ loanId: LOAN_OTHER })),
      json(201, allocationSet({ loanId: LOAN_OTHER })),
    );
    expect(await createLoanTerms(de, LOAN, TERMS_BODY, 'key-t')).toEqual(terms());
    expect(await createLoanAllocation(de, LOAN, SET_BODY, 'key-a')).toEqual(allocationSet());
    expect(calls.map((c) => [c.method, c.url, c.body, c.headers.get('idempotency-key'), c.headers.has('if-match')])).toEqual([
      ['POST', `/api/v1/loans/${LOAN}/terms`, JSON.stringify(TERMS_BODY), 'key-t', false],
      ['POST', `/api/v1/loans/${LOAN}/allocations`, JSON.stringify(SET_BODY), 'key-a', false],
    ]);
    await expect(createLoanTerms(de, LOAN, TERMS_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(createLoanAllocation(de, LOAN, SET_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('the 422 kinds and 409 LOAN_NOT_ACTIVE keep their details', async () => {
    const { client: de } = client(
      envelope(422, 'TERMS_NOT_APPENDED', { lastValidFrom: '2026-02-01' }),
      envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' }),
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'allocations', code: 'SHARE_SUM_NOT_ONE' }] }),
    );
    await expect(createLoanTerms(de, LOAN, TERMS_BODY, 'k')).rejects.toMatchObject({
      status: 422,
      code: 'TERMS_NOT_APPENDED',
      details: { lastValidFrom: '2026-02-01' },
    });
    await expect(createLoanAllocation(de, LOAN, SET_BODY, 'k')).rejects.toMatchObject({ status: 409, details: { reason: 'LOAN_NOT_ACTIVE' } });
    await expect(createLoanAllocation(de, LOAN, SET_BODY, 'k')).rejects.toMatchObject({ fields: [{ field: 'allocations', code: 'SHARE_SUM_NOT_ONE' }] });
  });
});

describe('the pickers: GET /parties and GET /acquisitions (first page of 200)', () => {
  it('both are read with page 1 and page size 200, and checked against the Realm', async () => {
    const { client: de, calls } = client(
      json(200, page(PARTIES)),
      json(200, page([acquisition()])),
      json(200, page([{ ...PARTIES[0], mreRealmId: REALM_B }])),
      json(200, page([acquisition({ mreRealmId: REALM_B })])),
    );
    expect((await listParties(de)).items).toHaveLength(4);
    expect((await listAcquisitions(de)).items).toHaveLength(1);
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/parties?page=1&pageSize=200', '/api/v1/acquisitions?page=1&pageSize=200']);
    await expect(listParties(de)).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
    await expect(listAcquisitions(de)).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
  });
});

function routeOf(call: Pick<Call, 'url' | 'method'>): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

describe('integration gate: F1 calls only routes of the pinned inventory (gate/backend-pin.ts)', () => {
  it('every financing request is a route of USED_ROUTES, and every financing route there is used', async () => {
    const { client: de, calls } = client(
      json(200, page([loan()])),
      json(200, loan()),
      json(201, created),
      json(200, { items: [] }),
      json(201, terms()),
      json(200, { items: [] }),
      json(201, allocationSet()),
      json(200, page(PARTIES)),
      json(200, page([])),
      json(201, PARTIES[0]),
      json(200, lettingEndedProposal()),
      json(200, loan({ version: 2 })),
      json(200, loan({ version: 3 })),
      json(200, loan({ version: 4 })),
      json(200, terms({ version: 2 })),
      json(200, allocationSet({ version: 2 })),
      json(200, statement({ version: 2 })),
      json(200, { items: [] }),
      json(201, taxConfirmation()),
      json(200, taxConfirmation({ status: 'WITHDRAWN', version: 2 })),
      json(200, { items: [borrowerPeriod()] }),
      json(201, borrowerPeriod({ borrowerPeriodId: BORROWER_CHANGE, validFrom: '2026-07-01', borrowerPartyIds: [KAI], reason: 'Übertragung' })),
      json(200, borrowerPeriod({ borrowerPeriodId: BORROWER_CHANGE, status: 'VOID', version: 2 })),
    );
    await listLoans(de, {});
    await getLoan(de, LOAN);
    await createLoan(de, LOAN_BODY, 'k1');
    await listLoanTerms(de, LOAN);
    await createLoanTerms(de, LOAN, TERMS_BODY, 'k2');
    await listLoanAllocations(de, LOAN);
    await createLoanAllocation(de, LOAN, SET_BODY, 'k3');
    await listParties(de);
    await listAcquisitions(de);
    // „Person anlegen“ in „Darlehen anlegen“ (Entscheidung des Projektinhabers, 2026-12-06).
    await createParty(de, { partyType: 'ORGANIZATION', displayName: 'Testbank Nord eG', legalName: 'Testbank Nord eG' }, 'k4');
    // VC-X-121: the proposal of a ratio after the end of letting.
    await getLettingEndedProposal(de, LOAN, { propertyReferenceId: PROPERTY });
    // Step F4, code PR 1 (VC-X-124): the corrections and the closing, each with If-Match.
    await amendLoan(de, LOAN, { notes: 'Korrigiert' }, '"1"');
    await closeLoan(de, LOAN, { closingDate: '2030-01-31', reason: 'REPAID' }, '"2"');
    await voidLoan(de, LOAN, { reason: 'Falsch erfasst' }, '"3"');
    await voidLoanTerms(de, LOAN, terms(), { reason: 'Falsch erfasst' });
    await voidLoanAllocation(de, LOAN, allocationSet(), { reason: 'Falsch erfasst' });
    await voidBalanceStatement(de, LOAN, statement(), { reason: 'Falsch erfasst' });
    // Step F4, code PR 2 (VC-X-124, rule 6): the tax confirmation of a set, read, recorded and withdrawn.
    await listTaxConfirmations(de, LOAN, SET);
    await confirmAllocationSet(de, LOAN, SET, { reason: 'Geprüft' }, 'k5');
    await withdrawTaxConfirmation(de, taxConfirmation(), { reason: 'Neu geprüft' });
    // VC-X-149: the borrower periods, a change (Loan ETag, Idempotency-Key) and its void (the period's version).
    await listBorrowerPeriods(de, LOAN);
    await createBorrowerChange(de, LOAN, { validFrom: '2026-07-01', borrowerPartyIds: [KAI], reason: 'Übertragung' }, '"4"', 'k6');
    await voidBorrowerChange(de, LOAN, borrowerPeriod({ borrowerPeriodId: BORROWER_CHANGE }), { reason: 'Falsch erfasst' });
    const reached = calls.map(routeOf);
    expect(reached).not.toContain(undefined);
    // The F2 and F3 routes are the figures' (loan-figures.test.ts checks them the same way).
    const F2 = ['schedule', 'remaining-debt', 'payments', 'balance-statements', 'payment-proposal'];
    // `POST /acquisitions` is the area „Erwerbe“'s (acquisitions.test.ts); the picker only reads.
    const financing = USED_ROUTES.filter(
      ([method, path]) =>
        (path.startsWith('/api/v1/loans') && !F2.some((tail) => path.endsWith(`/${tail}`))) ||
        path === '/api/v1/parties' ||
        (method === 'GET' && path === '/api/v1/acquisitions'),
    );
    expect(new Set(reached)).toEqual(new Set(financing.map(([method, path]) => `${method} ${path}`)));
  });

  it('the F4 commands and the tax confirmations are used; the property read is not yet', () => {
    // Step F4 (§41 amendment of 2026-12-23, rule 7): the positive list replaces the earlier counter-check.
    for (const [method, path] of [
      ['POST', `/api/v1/loans/${LOAN}/amend`],
      ['POST', `/api/v1/loans/${LOAN}/close`],
      ['POST', `/api/v1/loans/${LOAN}/void`],
      ['POST', `/api/v1/loans/${LOAN}/terms/x/void`],
      ['POST', `/api/v1/loans/${LOAN}/allocations/x/void`],
      ['POST', `/api/v1/loans/${LOAN}/balance-statements/x/void`],
      ['GET', `/api/v1/loans/${LOAN}/allocations/x/tax-confirmations`],
      ['POST', `/api/v1/loans/${LOAN}/allocations/x/tax-confirmations`],
      ['POST', `/api/v1/loans/${LOAN}/allocations/x/tax-confirmations/y/withdraw`],
    ] as const) {
      expect(routeOf({ method, url: path }), `${method} ${path}`).toBeDefined();
    }
    for (const [method, path] of [['GET', `/api/v1/property-references/${PROPERTY}/loans`]] as const) {
      expect(routeOf({ method, url: path }), `${method} ${path}`).toBeUndefined();
    }
  });
});
