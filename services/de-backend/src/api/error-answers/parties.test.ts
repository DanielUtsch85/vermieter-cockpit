import { describe, expect, it } from 'vitest';
import type { PartyRefusal } from '../../application/index.js';
import { PARTY_REFUSAL_ANSWERS, partyRefusalAnswer } from './parties.js';

/**
 * VC-X-142 (#624 step 2, Party area): the table covers every reason (the mapped type does it at compile time; `SAMPLES`
 * is keyed by the reason too, so a new reason needs a sample here), and each reason keeps its status and code. The whole
 * answers over HTTP are pinned by `party-refusals.e2e.test.ts`.
 */
const P = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const SAMPLES: { readonly [R in PartyRefusal['reason']]: readonly [Extract<PartyRefusal, { reason: R }>['details'], number, string] } = {
  PARTY_NOT_FOUND: [{ partyId: P }, 404, 'NOT_FOUND'],
  NOT_ALLOWED_FOR_TYPE: [{ partyType: 'PERSON', fields: ['legalName'] }, 400, 'VALIDATION_ERROR'],
  IDEMPOTENCY_CONFLICT: [{}, 409, 'CONFLICT'],
  VERSION_CONFLICT: [{ expectedVersions: [1], currentVersion: 2 }, 412, 'VERSION_CONFLICT'],
  PARTY_IN_USE: [{ partyId: P }, 409, 'CONFLICT'],
};

describe('Party refusal table (api/error-answers/parties.ts)', () => {
  it('has exactly one row per reason, and the samples cover the same reasons', () => {
    expect(Object.keys(PARTY_REFUSAL_ANSWERS).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s → its status and code', (reason, [details, status, code]) => {
    const answer = partyRefusalAnswer({ reason, details } as PartyRefusal);
    expect([answer.status, answer.code]).toEqual([status, code]);
    expect(answer.headers).toBeUndefined();
  });

  it('details beyond the wire answer stay internal (owner condition 4)', () => {
    expect(partyRefusalAnswer({ reason: 'NOT_ALLOWED_FOR_TYPE', details: { partyType: 'ORGANIZATION', fields: ['firstName', 'lastName'] } }).details).toEqual({
      fields: [
        { field: 'firstName', code: 'NOT_ALLOWED_FOR_TYPE' },
        { field: 'lastName', code: 'NOT_ALLOWED_FOR_TYPE' },
      ],
    });
    expect(partyRefusalAnswer({ reason: 'PARTY_IN_USE', details: { partyId: P } }).details).toEqual({ reason: 'PARTY_IN_USE', partyId: P });
    expect(partyRefusalAnswer({ reason: 'IDEMPOTENCY_CONFLICT', details: {} })).not.toHaveProperty('details');
  });
});
