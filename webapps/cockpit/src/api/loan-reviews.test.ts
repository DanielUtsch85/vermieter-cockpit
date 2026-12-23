import { describe, expect, it } from 'vitest';
import { allocationSet, LETTING_END, lettingEndedProposal, LOAN, LOAN_OTHER, loan, review } from '../financing/fixtures.test-support';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { getLettingEndedProposal } from './loan-reviews';
import { createLoanAllocation, getLoan, type AllocationBody } from './loans';

/**
 * Client contract of the Loan after the end of letting (VC-X-121; api-design.md financing amendment of 2026-12-23, rules
 * 1–3; §58V amendment of 2026-12-22, rules 3, 6 and 7): the single read's `reviews`, the proposal read with exactly its
 * three parameters, and the body of a set wholly outside letting. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

describe('GET /loans/{id} with reviews (rule 1)', () => {
  it('the reviews are read with the Loan; an answer without `reviews` is refused, never shown as „none“', async () => {
    const { client: de } = client(json(200, loan({ reviews: [review()] })), json(200, { ...loan(), reviews: undefined }));
    expect((await getLoan(de, LOAN)).loan.reviews).toEqual([review()]);
    await expect(getLoan(de, LOAN)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});

describe('GET /loans/{id}/reviews/letting-ended (rule 2)', () => {
  it('sends exactly propertyReferenceId, usableProceeds and asOf, and only those given', async () => {
    const { client: de, calls } = client(json(200, lettingEndedProposal()), json(200, lettingEndedProposal({ proposal: null })));
    await getLettingEndedProposal(de, LOAN, { propertyReferenceId: PROPERTY, usableProceeds: '150000.00', asOf: LETTING_END });
    await getLettingEndedProposal(de, LOAN, { propertyReferenceId: PROPERTY });
    const queries = calls.map((call) => [...new URL(call.url, 'https://cockpit.internal').searchParams.entries()]);
    expect(queries).toEqual([
      [
        ['propertyReferenceId', PROPERTY],
        ['usableProceeds', '150000.00'],
        ['asOf', LETTING_END],
      ],
      [['propertyReferenceId', PROPERTY]],
    ]);
    expect(new URL(calls[0]?.url ?? '', 'https://cockpit.internal').pathname).toBe(`/api/v1/loans/${LOAN}/reviews/letting-ended`);
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('an answer for another Loan or another object is refused', async () => {
    const { client: de } = client(
      json(200, lettingEndedProposal({ loanId: LOAN_OTHER })),
      json(200, lettingEndedProposal({ propertyReferenceId: LOAN_OTHER })),
    );
    await expect(getLettingEndedProposal(de, LOAN, { propertyReferenceId: PROPERTY })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(getLettingEndedProposal(de, LOAN, { propertyReferenceId: PROPERTY })).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
  });
});

describe('POST /loans/{id}/allocations wholly outside letting (rule 3)', () => {
  it('the body is sent as given, with the key', async () => {
    const body: AllocationBody = {
      validFrom: LETTING_END,
      basis: 'MANUAL',
      allocations: [],
      outsideLetting: { share: '1/1' },
      useEvidence: ['Notarvertrag (synthetisch)'],
      lettingEnd: 'SELF_USE',
    };
    const { client: de, calls } = client(
      json(
        201,
        allocationSet({
          validFrom: LETTING_END,
          allocations: [],
          outsideLetting: { share: '1/1' },
          useEvidence: ['Notarvertrag (synthetisch)'],
          lettingEnd: 'SELF_USE',
        }),
      ),
    );
    await createLoanAllocation(de, LOAN, body, 'k1');
    expect(JSON.parse(calls[0]?.body ?? 'null')).toEqual(body);
    expect(calls[0]?.headers.get('idempotency-key')).toBe('k1');
  });
});
