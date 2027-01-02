import type { PartyRefusal } from '../../application/index.js';
import { answer, type ErrorAnswer } from './answer.js';

type DetailsOf<R extends PartyRefusal['reason']> = Extract<PartyRefusal, { reason: R }>['details'];

/**
 * The answers to the Party commands' and read's refusals (VC-X-142, #624 step 2, Party area): the only place in the
 * Party area with an HTTP status. One row per `PartyRefusal['reason']`, so a reason without a row is a type error. Each
 * row sends exactly today's answer (pinned whole by `party-refusals.e2e.test.ts`); fields of `details` a row does not
 * name (`partyType` on `NOT_ALLOWED_FOR_TYPE`) stay internal. The not-found, idempotency and version texts are those of
 * `party.ts` and `common.ts`, whose classes the other modules still throw.
 */
export const PARTY_REFUSAL_ANSWERS: { readonly [R in PartyRefusal['reason']]: (details: DetailsOf<R>) => ErrorAnswer } = {
  PARTY_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'Party not found.', { partyId: d.partyId }),
  NOT_ALLOWED_FOR_TYPE: (d) =>
    answer(400, 'VALIDATION_ERROR', 'Validation failed.', { fields: d.fields.map((field) => ({ field, code: 'NOT_ALLOWED_FOR_TYPE' })) }),
  IDEMPOTENCY_CONFLICT: () => answer(409, 'CONFLICT', 'Idempotency-Key was already used with a different payload.'),
  VERSION_CONFLICT: (d) =>
    answer(412, 'VERSION_CONFLICT', 'The resource changed since the version given in If-Match.', {
      expectedVersions: d.expectedVersions,
      currentVersion: d.currentVersion,
    }),
  PARTY_IN_USE: (d) => answer(409, 'CONFLICT', 'The Party is in use and is not deactivated.', { reason: 'PARTY_IN_USE', partyId: d.partyId }),
};

/** The HTTP answer to a Party refusal. */
export function partyRefusalAnswer(refusal: PartyRefusal): ErrorAnswer {
  return (PARTY_REFUSAL_ANSWERS[refusal.reason] as (details: PartyRefusal['details']) => ErrorAnswer)(refusal.details);
}
