import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { LOAN, LOAN_OTHER, loan, paymentProposal } from '../financing/fixtures.test-support';
import { page, REALM_A, REALM_B, TX } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, envelope, json, scriptedFetch, type Call } from './fetch.test-support';
import { getPaymentProposal } from './loan-figures';
import { listLoanChoices } from './loans';

/**
 * Client contract of Finanzierung F3 (Issue #409; api-design.md §41.5): the Loan list of the split editor and the payment
 * proposal, as the requests leave the browser and the answers the client accepts. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const OTHER_TX = '00000000-0000-4000-8000-000000000000';

describe('GET /loans/{id}/payment-proposal?transactionId= (§41.5)', () => {
  it('reads the proposal of this Transaction with the Realm header; an answer naming it in another case is the same', async () => {
    const { client: de, calls } = client(json(200, paymentProposal()), json(200, paymentProposal({ transactionId: TX.toUpperCase() })));
    expect(await getPaymentProposal(de, LOAN, TX)).toEqual(paymentProposal());
    expect(calls[0]?.url).toBe(`/api/v1/loans/${LOAN}/payment-proposal?transactionId=${TX}`);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls[0]?.headers.get('idempotency-key')).toBeNull();
    await expect(getPaymentProposal(de, LOAN, TX)).resolves.toMatchObject({ loanId: LOAN });
  });

  it('another Loan, another Transaction, a split of another Loan or a category no Loan split has is refused', async () => {
    const other = { amount: { amount: '1000.00', currency: 'EUR' } };
    const { client: de } = client(
      json(200, paymentProposal({ loanId: LOAN_OTHER })),
      json(200, paymentProposal({ transactionId: OTHER_TX })),
      json(200, paymentProposal({ splits: [{ financialCategoryCode: 'LOAN_PRINCIPAL', loanId: LOAN_OTHER, ...other }] })),
      json(200, paymentProposal({ splits: [{ financialCategoryCode: 'RENT_BASE', loanId: LOAN, ...other }] })),
    );
    for (let i = 0; i < 4; i += 1) await expect(getPaymentProposal(de, LOAN, TX)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });

  it('a refusal keeps its status, code and details', async () => {
    const { client: de } = client(envelope(409, 'CONFLICT', { reason: 'NO_SCHEDULE', endReason: 'NO_TERMS' }));
    await expect(getPaymentProposal(de, LOAN, TX)).rejects.toMatchObject({ status: 409, details: { reason: 'NO_SCHEDULE', endReason: 'NO_TERMS' } });
  });
});

describe('GET /loans as the Loan choice of the split editor (first page of 200)', () => {
  it('asks for page 1 with 200; a Loan of another Realm is refused', async () => {
    const { client: de, calls } = client(json(200, page([loan()])), json(200, page([loan(), loan({ loanId: LOAN_OTHER, mreRealmId: REALM_B })])));
    expect((await listLoanChoices(de)).items).toHaveLength(1);
    expect(calls[0]?.url).toBe('/api/v1/loans?page=1&pageSize=200');
    await expect(listLoanChoices(de)).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
  });
});

describe('integration gate: F3 calls only routes of the pinned inventory (gate/backend-pin.ts)', () => {
  const routeOf = (call: Pick<Call, 'method' | 'url'>) => {
    const path = new URL(call.url, 'https://cockpit.internal').pathname;
    const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
    return used === undefined ? undefined : `${used[0]} ${used[1]}`;
  };

  it('both F3 requests are routes of USED_ROUTES', async () => {
    const { client: de, calls } = client(json(200, page([loan()])), json(200, paymentProposal()));
    await listLoanChoices(de);
    await getPaymentProposal(de, LOAN, TX);
    expect(calls.map(routeOf)).toEqual(['GET /api/v1/loans', 'GET /api/v1/loans/:loanId/payment-proposal']);
  });
});
