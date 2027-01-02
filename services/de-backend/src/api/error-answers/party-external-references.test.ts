import { describe, expect, it } from 'vitest';
import type { ExternalReferenceRefusal } from '../../application/index.js';
import { EXTERNAL_REFERENCE_REFUSAL_ANSWERS, externalReferenceRefusalAnswer } from './party-external-references.js';

/**
 * VC-X-142 (#624 step 2, external references area): the table covers every reason (the mapped type does it at compile
 * time; `SAMPLES` is keyed by the reason too, so a new reason needs a sample here), and each reason keeps its status and
 * code. The whole answers over HTTP are pinned by `party-external-reference-refusals.e2e.test.ts`.
 */
const P = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const R = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const SAMPLES: {
  readonly [K in ExternalReferenceRefusal['reason']]: readonly [Extract<ExternalReferenceRefusal, { reason: K }>['details'], number, string];
} = {
  PARTY_NOT_FOUND: [{ partyId: P }, 404, 'NOT_FOUND'],
  REFERENCE_IN_USE: [{ partyId: P }, 409, 'CONFLICT'],
  PARTY_INACTIVE: [{ partyId: P }, 409, 'CONFLICT'],
  MRE_TENANT_NOT_FOUND: [{ externalId: TENANT }, 404, 'NOT_FOUND'],
  EXTERNAL_REFERENCE_NOT_FOUND: [{ externalReferenceId: R }, 404, 'NOT_FOUND'],
  VERSION_CONFLICT: [{ expectedVersions: [1], currentVersion: 2 }, 412, 'VERSION_CONFLICT'],
};

describe('external reference refusal table (api/error-answers/party-external-references.ts)', () => {
  it('has exactly one row per reason, and the samples cover the same reasons', () => {
    expect(Object.keys(EXTERNAL_REFERENCE_REFUSAL_ANSWERS).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s → its status and code, no headers', (reason, [details, status, code]) => {
    const answer = externalReferenceRefusalAnswer({ reason, details } as ExternalReferenceRefusal);
    expect([answer.status, answer.code]).toEqual([status, code]);
    expect(answer.headers).toBeUndefined();
  });

  it('details beyond the wire answer stay internal (owner condition 4)', () => {
    // A field a row does not name is not sent, whatever a producer puts into `details`.
    const withExtra = (refusal: ExternalReferenceRefusal) =>
      externalReferenceRefusalAnswer({ ...refusal, details: { ...refusal.details, internal: 'x' } } as unknown as ExternalReferenceRefusal).details;
    expect(withExtra({ reason: 'PARTY_NOT_FOUND', details: { partyId: P } })).toEqual({ partyId: P });
    expect(withExtra({ reason: 'REFERENCE_IN_USE', details: { partyId: P } })).toEqual({ reason: 'REFERENCE_IN_USE', partyId: P });
    expect(withExtra({ reason: 'PARTY_INACTIVE', details: { partyId: P } })).toEqual({ reason: 'PARTY_INACTIVE', partyId: P });
    expect(withExtra({ reason: 'MRE_TENANT_NOT_FOUND', details: { externalId: TENANT } })).toEqual({ externalId: TENANT });
    expect(withExtra({ reason: 'EXTERNAL_REFERENCE_NOT_FOUND', details: { externalReferenceId: R } })).toEqual({ externalReferenceId: R });
    expect(withExtra({ reason: 'VERSION_CONFLICT', details: { expectedVersions: [1], currentVersion: 2 } })).toEqual({
      expectedVersions: [1],
      currentVersion: 2,
    });
  });
});
