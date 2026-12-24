import { describe, expect, it } from 'vitest';
import { CONFIRMATION, LOAN, LOAN_OTHER, SET, taxConfirmation } from '../financing/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { confirmAllocationSet, listTaxConfirmations, withdrawTaxConfirmation } from './tax-confirmations';

/**
 * The client contract of step F4, code PR 2 (Issue #409; api-design.md §41 amendment of 2026-12-23, rules 1, 6 and 7,
 * tests 1 and 7): recording sends an `Idempotency-Key` and no `If-Match`, withdrawing the confirmation's `version` as
 * `If-Match`; an answer naming another Loan, set or confirmation is refused. Synthetic data only.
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

const PATH = `/api/v1/loans/${LOAN}/allocations/${SET}/tax-confirmations`;

describe('the tax confirmation of a set (taxation.md §58E Part 3)', () => {
  it('reads the list; records with the key and without If-Match (201 created, 200 already so); withdraws with the version', async () => {
    const { client: de, calls } = client(
      json(200, { items: [taxConfirmation()] }),
      json(201, taxConfirmation()),
      json(200, taxConfirmation()),
      json(200, taxConfirmation({ status: 'WITHDRAWN', version: 2, withdrawReason: 'Neu geprüft' })),
    );
    expect(await listTaxConfirmations(de, LOAN, SET)).toHaveLength(1);
    expect((await confirmAllocationSet(de, LOAN, SET, { reason: 'Geprüft' }, 'k1')).created).toBe(true);
    expect((await confirmAllocationSet(de, LOAN, SET, { reason: 'Geprüft' }, 'k2')).created).toBe(false);
    expect((await withdrawTaxConfirmation(de, taxConfirmation({ version: 3 }), { reason: 'Neu geprüft' })).status).toBe('WITHDRAWN');
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: PATH, ifMatch: null, key: null, body: null },
      { method: 'POST', path: PATH, ifMatch: null, key: 'k1', body: { reason: 'Geprüft' } },
      { method: 'POST', path: PATH, ifMatch: null, key: 'k2', body: { reason: 'Geprüft' } },
      { method: 'POST', path: `${PATH}/${CONFIRMATION}/withdraw`, ifMatch: '"3"', key: null, body: { reason: 'Neu geprüft' } },
    ]);
  });

  it('an answer for another Loan, set or confirmation is refused, never shown', async () => {
    const { client: de } = client(
      json(200, { items: [taxConfirmation({ loanId: LOAN_OTHER })] }),
      json(201, taxConfirmation({ allocationSetId: LOAN_OTHER })),
      json(200, taxConfirmation({ confirmationId: LOAN_OTHER })),
    );
    await expect(listTaxConfirmations(de, LOAN, SET)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(confirmAllocationSet(de, LOAN, SET, { reason: 'x' }, 'k')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(withdrawTaxConfirmation(de, taxConfirmation(), { reason: 'x' })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});
