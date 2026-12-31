import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { LOAN, LOAN_OTHER, payments, remainingDebt, remainingDebtPerProperty, schedule, statement } from '../financing/fixtures.test-support';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  createBalanceStatement,
  getLoanPayments,
  getLoanSchedule,
  getRemainingDebt,
  listBalanceStatements,
  type CreateLoanBalanceStatementInputDto,
} from './loan-figures';

/**
 * Client contract of the financing figures, step F2 (Issue #409; api-design.md §41.4, §41.6): the requests as they leave
 * the browser and the answers the client accepts. No answer carries a Realm; each must name the Loan asked for, and the
 * day or year asked for, else it is refused, never shown. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const STATEMENT_BODY: CreateLoanBalanceStatementInputDto = {
  statementDate: '2027-02-28',
  balance: { amount: '410.00', currency: 'EUR' },
  source: 'Jahreskontoauszug 2027 (synthetisch)',
};

describe('GET /loans/{id}/schedule (api-design.md §41.4)', () => {
  it('reads the whole plan without a window, with the Realm header; an answer for another Loan is refused', async () => {
    const { client: de, calls } = client(json(200, schedule()), json(200, schedule({ loanId: LOAN_OTHER })), envelope(404, 'NOT_FOUND', { loanId: LOAN }));
    expect(await getLoanSchedule(de, LOAN)).toEqual(schedule());
    expect(calls[0]?.url).toBe(`/api/v1/loans/${LOAN}/schedule`);
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    await expect(getLoanSchedule(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getLoanSchedule(de, LOAN)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('VC-X-164 rule 2: the special repayments between the entries go to specialRepayments, the entries stay in items, each in order', async () => {
    const special = (transactionId: string, bookingDate: string) => ({
      kind: 'SPECIAL_REPAYMENT' as const,
      bookingDate,
      valueDate: bookingDate,
      amount: { amount: '50.00', currency: 'EUR' },
      transactionId,
      balanceAfter: { amount: '358.53', currency: 'EUR' },
      flags: [{ code: 'SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE' as const }],
    });
    const plan = schedule();
    const [first, ...rest] = plan.items;
    const wire = { ...plan, specialRepayments: undefined, items: [special('s-1', '2027-01-15'), first, special('s-2', '2027-02-10'), ...rest] };
    const { client: de } = client(json(200, wire));
    const read = await getLoanSchedule(de, LOAN);
    expect(read.items).toEqual(plan.items);
    expect(read.specialRepayments.map((s) => s.transactionId)).toEqual(['s-1', 's-2']);
  });
});

describe('GET /loans/{id}/remaining-debt (api-design.md §41.6)', () => {
  it('without a day the server takes its today; a chosen day and perProperty are sent as given', async () => {
    const { client: de, calls } = client(json(200, remainingDebt()), json(200, remainingDebtPerProperty({ asOf: '2027-01-31' })));
    expect(await getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: false })).toEqual(remainingDebt());
    expect(await getRemainingDebt(de, LOAN, { asOf: '2027-01-31', perProperty: true })).toMatchObject({
      asOf: '2027-01-31',
      allocationSetId: expect.any(String),
    });
    expect(calls.map((call) => call.url)).toEqual([
      `/api/v1/loans/${LOAN}/remaining-debt`,
      `/api/v1/loans/${LOAN}/remaining-debt?asOf=2027-01-31&perProperty=true`,
    ]);
  });

  it('another Loan, another day, a missing per-property part or a statement of another Loan is refused', async () => {
    const { client: de } = client(
      json(200, remainingDebt({ loanId: LOAN_OTHER })),
      json(200, remainingDebt({ asOf: '2027-03-16' })),
      json(200, remainingDebt()),
      json(200, remainingDebt({ latestStatement: statement({ loanId: LOAN_OTHER }) })),
    );
    await expect(getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: false })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getRemainingDebt(de, LOAN, { asOf: '2027-03-15', perProperty: false })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: true })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: false })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('409 LOAN_NOT_ALLOCATED and LOAN_NOT_ACTIVE keep their reason and details', async () => {
    const { client: de } = client(
      envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ALLOCATED', asOf: '2026-12-31' }),
      envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' }),
    );
    await expect(getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: true })).rejects.toMatchObject({
      status: 409,
      details: { reason: 'LOAN_NOT_ALLOCATED', asOf: '2026-12-31' },
    });
    await expect(getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: false })).rejects.toMatchObject({ details: { reason: 'LOAN_NOT_ACTIVE' } });
  });
});

describe('GET /loans/{id}/payments?year= (api-design.md §41.6)', () => {
  it('the year and perProperty go into the query; another Loan, another year or no per-property part is refused', async () => {
    const { client: de, calls } = client(
      json(200, payments()),
      json(
        200,
        payments({
          items: [
            {
              propertyReferenceId: PROPERTY,
              interest: payments().interest,
              principal: payments().principal,
              specialRepayment: { amount: '0.00', currency: 'EUR' },
            },
          ],
          outsideLetting: null,
        }),
      ),
      json(200, payments({ loanId: LOAN_OTHER })),
      json(200, payments({ year: 2026 })),
      json(200, payments()),
    );
    expect(await getLoanPayments(de, LOAN, { year: '2027', perProperty: false })).toEqual(payments());
    expect((await getLoanPayments(de, LOAN, { year: '2027', perProperty: true })).items).toHaveLength(1);
    expect(calls.map((call) => call.url)).toEqual([`/api/v1/loans/${LOAN}/payments?year=2027`, `/api/v1/loans/${LOAN}/payments?year=2027&perProperty=true`]);
    await expect(getLoanPayments(de, LOAN, { year: '2027', perProperty: false })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getLoanPayments(de, LOAN, { year: '2027', perProperty: false })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getLoanPayments(de, LOAN, { year: '2027', perProperty: true })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});

describe('balance statements (api-design.md §41.6)', () => {
  it('the list of one Loan; a statement of another Loan refuses the whole list', async () => {
    const { client: de, calls } = client(json(200, { items: [statement()] }), json(200, { items: [statement(), statement({ loanId: LOAN_OTHER })] }));
    expect(await listBalanceStatements(de, LOAN)).toEqual([statement()]);
    expect(calls[0]?.url).toBe(`/api/v1/loans/${LOAN}/balance-statements`);
    await expect(listBalanceStatements(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('a create sends the body with the Idempotency-Key and no If-Match; a replay is accepted; another Loan or day is refused', async () => {
    const { client: de, calls } = client(
      json(201, statement()),
      json(201, statement(), { 'idempotent-replayed': 'true' }),
      json(201, statement({ loanId: LOAN_OTHER })),
      json(201, statement({ statementDate: '2027-02-27' })),
    );
    expect(await createBalanceStatement(de, LOAN, STATEMENT_BODY, 'key-1')).toEqual(statement());
    expect(await createBalanceStatement(de, LOAN, STATEMENT_BODY, 'key-1')).toEqual(statement());
    const call = calls[0];
    expect([call?.method, call?.url, call?.body]).toEqual(['POST', `/api/v1/loans/${LOAN}/balance-statements`, JSON.stringify(STATEMENT_BODY)]);
    expect(call?.headers.get('idempotency-key')).toBe('key-1');
    expect(call?.headers.has('if-match')).toBe(false);
    await expect(createBalanceStatement(de, LOAN, STATEMENT_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(createBalanceStatement(de, LOAN, STATEMENT_BODY, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('refusals keep status, code, details and field errors', async () => {
    const { client: de } = client(
      envelope(422, 'STATEMENT_BEFORE_DEBT', { debtFrom: '2027-01-01' }),
      envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'balance.amount', code: 'NEGATIVE_AMOUNT' }] }),
    );
    await expect(createBalanceStatement(de, LOAN, STATEMENT_BODY, 'k')).rejects.toMatchObject({
      status: 422,
      code: 'STATEMENT_BEFORE_DEBT',
      details: { debtFrom: '2027-01-01' },
    });
    await expect(createBalanceStatement(de, LOAN, STATEMENT_BODY, 'k')).rejects.toMatchObject({
      fields: [{ field: 'balance.amount', code: 'NEGATIVE_AMOUNT' }],
    });
  });
});

/** The inventory route a call reached: its path matched against the `:parameter` templates of `USED_ROUTES`. */
function routeOf(call: Pick<Call, 'method' | 'url'>): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

describe('integration gate: F2 calls only routes of the pinned inventory (gate/backend-pin.ts)', () => {
  it('every F2 request is one of the five F2 routes of USED_ROUTES', async () => {
    const { client: de, calls } = client(
      json(200, schedule()),
      json(200, remainingDebt()),
      json(200, payments()),
      json(200, { items: [] }),
      json(201, statement()),
    );
    await getLoanSchedule(de, LOAN);
    await getRemainingDebt(de, LOAN, { asOf: undefined, perProperty: false });
    await getLoanPayments(de, LOAN, { year: '2027', perProperty: false });
    await listBalanceStatements(de, LOAN);
    await createBalanceStatement(de, LOAN, STATEMENT_BODY, 'k');
    expect(calls.map(routeOf)).toEqual([
      'GET /api/v1/loans/:loanId/schedule',
      'GET /api/v1/loans/:loanId/remaining-debt',
      'GET /api/v1/loans/:loanId/payments',
      'GET /api/v1/loans/:loanId/balance-statements',
      'POST /api/v1/loans/:loanId/balance-statements',
    ]);
  });
});
