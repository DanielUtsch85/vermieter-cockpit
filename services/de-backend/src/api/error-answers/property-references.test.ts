import { describe, expect, it } from 'vitest';
import type { PropertyReferenceRefusal } from '../../application/index.js';
import { MRE_UNAVAILABLE_ANSWERS, PROPERTY_REFERENCE_REFUSAL_ANSWERS, propertyReferenceRefusalAnswer } from './property-references.js';

/**
 * VC-X-142 (#624 step 2, PropertyReference area): the table covers every reason (the mapped type does it at compile time;
 * `SAMPLES` is keyed by the reason too, so a new reason needs a sample here), and each reason keeps its status and code.
 * The whole answers over HTTP are pinned by `property-reference-refusals.e2e.test.ts`.
 */
const R = '64b0c0ffee0000000000000a';
const P = '6512f0c2a1b2c3d4e5f60718';
const ID = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const SAMPLES: {
  readonly [K in PropertyReferenceRefusal['reason']]: readonly [Extract<PropertyReferenceRefusal, { reason: K }>['details'], number, string];
} = {
  MRE_PROPERTY_NOT_FOUND: [{ mreRealmId: R, mrePropertyId: P }, 404, 'NOT_FOUND'],
  PROPERTY_REFERENCE_NOT_FOUND: [{ propertyReferenceId: ID }, 404, 'NOT_FOUND'],
};

describe('PropertyReference refusal table (api/error-answers/property-references.ts)', () => {
  it('has exactly one row per reason, and the samples cover the same reasons', () => {
    expect(Object.keys(PROPERTY_REFERENCE_REFUSAL_ANSWERS).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s → its status and code, no headers', (reason, [details, status, code]) => {
    const answer = propertyReferenceRefusalAnswer({ reason, details } as PropertyReferenceRefusal);
    expect([answer.status, answer.code]).toEqual([status, code]);
    expect(answer.headers).toBeUndefined();
  });

  it('details beyond the wire answer stay internal (owner condition 4)', () => {
    // A field a row does not name is not sent, whatever a producer puts into `details`.
    const withExtra = (refusal: PropertyReferenceRefusal) =>
      propertyReferenceRefusalAnswer({ ...refusal, details: { ...refusal.details, internal: 'x' } } as unknown as PropertyReferenceRefusal).details;
    expect(withExtra({ reason: 'MRE_PROPERTY_NOT_FOUND', details: { mreRealmId: R, mrePropertyId: P } })).toEqual({ mreRealmId: R, mrePropertyId: P });
    expect(withExtra({ reason: 'PROPERTY_REFERENCE_NOT_FOUND', details: { propertyReferenceId: ID } })).toEqual({ propertyReferenceId: ID });
  });

  it("MRE unavailable: the link's and the refresh's own 503 text, no details, no headers", () => {
    expect(MRE_UNAVAILABLE_ANSWERS).toEqual({
      link: { status: 503, code: 'EXTERNAL_SYSTEM_ERROR', message: 'MRE is unavailable; nothing was linked.' },
      refresh: { status: 503, code: 'EXTERNAL_SYSTEM_ERROR', message: 'MRE is unavailable; nothing was changed.' },
    });
  });
});
