import type { ExternalReferenceRefusal } from '../../application/index.js';
import { answer, type ErrorAnswer } from './answer.js';

type DetailsOf<R extends ExternalReferenceRefusal['reason']> = Extract<ExternalReferenceRefusal, { reason: R }>['details'];

/**
 * The answers to the Party external reference commands' and read's refusals (VC-X-142, #624 step 2, external
 * references area): the only place of `api/party-external-references.ts` with an HTTP status. One row per
 * `ExternalReferenceRefusal['reason']`, so a reason without a row is a type error. Each row sends exactly today's answer
 * (pinned whole by `party-external-reference-refusals.e2e.test.ts`); a row names every field it sends, nothing else of
 * `details` goes on the wire. The Party not-found, MRE Tenant not-found and version texts are those of `party.ts` and
 * `common.ts`, whose classes other modules still throw.
 */
export const EXTERNAL_REFERENCE_REFUSAL_ANSWERS: {
  readonly [R in ExternalReferenceRefusal['reason']]: (details: DetailsOf<R>) => ErrorAnswer;
} = {
  PARTY_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Party not found.', { partyId: d.partyId }),
  REFERENCE_IN_USE: (d) => answer(409, 'CONFLICT', 'Another Party holds this external reference.', { reason: 'REFERENCE_IN_USE', partyId: d.partyId }),
  PARTY_INACTIVE: (d) => answer(409, 'CONFLICT', 'An inactive Party gets no new external reference.', { reason: 'PARTY_INACTIVE', partyId: d.partyId }),
  MRE_TENANT_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'MRE Tenant not found in this Realm.', { externalId: d.externalId }),
  EXTERNAL_REFERENCE_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'External reference not found.', { externalReferenceId: d.externalReferenceId }),
  VERSION_CONFLICT: (d) =>
    answer(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', {
      expectedVersions: d.expectedVersions,
      currentVersion: d.currentVersion,
    }),
};

/** The HTTP answer to an external reference refusal. */
export function externalReferenceRefusalAnswer(refusal: ExternalReferenceRefusal): ErrorAnswer {
  return (EXTERNAL_REFERENCE_REFUSAL_ANSWERS[refusal.reason] as (details: ExternalReferenceRefusal['details']) => ErrorAnswer)(refusal.details);
}
