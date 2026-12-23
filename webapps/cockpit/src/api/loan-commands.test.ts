import { describe, expect, it } from 'vitest';
import { allocationSet, LOAN, LOAN_OTHER, loan, SET, statement, STATEMENT, terms, TERMS } from '../financing/fixtures.test-support';
import { REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { amendLoan, closeLoan, voidBalanceStatement, voidLoan, voidLoanAllocation, voidLoanTerms } from './loan-commands';

/**
 * The client contract of step F4, code PR 1 (Issue #409; api-design.md §41 amendment of 2026-12-23, rules 1 and 7, test 1):
 * the path, the body and `If-Match` as they leave the browser (the Loan's ETag, otherwise the row's `version`), no
 * `Idempotency-Key`, and the answers the client accepts. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: { url: string; method: string; headers: Headers; body: string | undefined } | undefined) => ({
  method: call?.method,
  path: new URL(call?.url ?? '', 'https://cockpit.internal').pathname,
  ifMatch: call?.headers.get('if-match'),
  key: call?.headers.get('idempotency-key'),
  body: JSON.parse(call?.body ?? 'null') as unknown,
});

describe('the Loan’s commands (§41.1, §41.7)', () => {
  it('amend, close and void send their body with the ETag as If-Match; the answer brings the new ETag', async () => {
    const { client: de, calls } = client(
      json(200, loan({ version: 2, notes: 'Korrigiert' }), { etag: '"2"' }),
      json(200, loan({ version: 3, status: 'CLOSED' })),
      json(200, loan({ version: 4, status: 'VOID' }), { etag: '"4"' }),
    );
    expect((await amendLoan(de, LOAN, { notes: 'Korrigiert' }, '"1"')).etag).toBe('"2"');
    // Without an ETag in the answer the version stands for it.
    expect((await closeLoan(de, LOAN, { closingDate: '2030-01-31', reason: 'REPAID' }, '"2"')).etag).toBe('"3"');
    expect((await voidLoan(de, LOAN, { reason: 'Falsch erfasst' }, '"3"')).loan.status).toBe('VOID');
    expect(calls.map(request)).toEqual([
      { method: 'POST', path: `/api/v1/loans/${LOAN}/amend`, ifMatch: '"1"', key: null, body: { notes: 'Korrigiert' } },
      { method: 'POST', path: `/api/v1/loans/${LOAN}/close`, ifMatch: '"2"', key: null, body: { closingDate: '2030-01-31', reason: 'REPAID' } },
      { method: 'POST', path: `/api/v1/loans/${LOAN}/void`, ifMatch: '"3"', key: null, body: { reason: 'Falsch erfasst' } },
    ]);
  });

  it('an answer for another Loan or Realm is refused, never shown', async () => {
    const { client: de } = client(json(200, loan({ loanId: LOAN_OTHER })), json(200, loan({ mreRealmId: REALM_B })));
    await expect(voidLoan(de, LOAN, { reason: 'x' }, '"1"')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(voidLoan(de, LOAN, { reason: 'x' }, '"1"')).rejects.toMatchObject({ code: CLIENT_CODES.realmMismatch });
  });
});

describe('voiding a period, a set and a bank confirmation (§41.2, §41.3, §41.6)', () => {
  it('each sends the reason with the row’s version as If-Match', async () => {
    const { client: de, calls } = client(
      json(200, terms({ version: 4, status: 'VOID' })),
      json(200, allocationSet({ version: 3, status: 'VOID' })),
      json(200, statement({ version: 2, status: 'VOID' })),
    );
    await voidLoanTerms(de, LOAN, terms({ version: 3 }), { reason: 'Zins falsch' });
    await voidLoanAllocation(de, LOAN, allocationSet({ version: 2 }), { reason: 'Anteile falsch' });
    await voidBalanceStatement(de, LOAN, statement({ version: 1 }), { reason: 'Falsches Jahr' });
    expect(calls.map(request)).toEqual([
      { method: 'POST', path: `/api/v1/loans/${LOAN}/terms/${TERMS}/void`, ifMatch: '"3"', key: null, body: { reason: 'Zins falsch' } },
      { method: 'POST', path: `/api/v1/loans/${LOAN}/allocations/${SET}/void`, ifMatch: '"2"', key: null, body: { reason: 'Anteile falsch' } },
      { method: 'POST', path: `/api/v1/loans/${LOAN}/balance-statements/${STATEMENT}/void`, ifMatch: '"1"', key: null, body: { reason: 'Falsches Jahr' } },
    ]);
  });

  it('an answer naming another Loan or another row is refused', async () => {
    const { client: de } = client(
      json(200, terms({ loanId: LOAN_OTHER })),
      json(200, allocationSet({ allocationSetId: TERMS })),
      json(200, statement({ statementId: SET })),
    );
    await expect(voidLoanTerms(de, LOAN, terms(), { reason: 'x' })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(voidLoanAllocation(de, LOAN, allocationSet(), { reason: 'x' })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(voidBalanceStatement(de, LOAN, statement(), { reason: 'x' })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});
