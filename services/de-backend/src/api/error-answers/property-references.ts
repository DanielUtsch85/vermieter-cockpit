import type { PropertyReferenceRefusal } from '../../application/index.js';
import { answer, type ErrorAnswer } from './answer.js';

type DetailsOf<R extends PropertyReferenceRefusal['reason']> = Extract<PropertyReferenceRefusal, { reason: R }>['details'];

/**
 * The answers to the PropertyReference commands' and read's refusals (VC-X-142, #624 step 2, PropertyReference area):
 * the only place of `api/property-references.ts` with an HTTP status. One row per `PropertyReferenceRefusal['reason']`,
 * so a reason without a row is a type error. Each row sends exactly today's answer (pinned whole by
 * `property-reference-refusals.e2e.test.ts`); a row names every field it sends, nothing else of `details` goes on the
 * wire. The texts are those of `property-reference.ts`, whose classes other modules still throw.
 */
export const PROPERTY_REFERENCE_REFUSAL_ANSWERS: {
  readonly [R in PropertyReferenceRefusal['reason']]: (details: DetailsOf<R>) => ErrorAnswer;
} = {
  MRE_PROPERTY_NOT_FOUND: (d) =>
    answer(404, 'NOT_FOUND', 'MRE Property not found in this Realm.', {
      mreRealmId: d.mreRealmId,
      mrePropertyId: d.mrePropertyId,
    }),
  PROPERTY_REFERENCE_NOT_FOUND: (d) => answer(404, 'NOT_FOUND', 'PropertyReference not found.', { propertyReferenceId: d.propertyReferenceId }),
};

/** The HTTP answer to a PropertyReference refusal. */
export function propertyReferenceRefusalAnswer(refusal: PropertyReferenceRefusal): ErrorAnswer {
  return (PROPERTY_REFERENCE_REFUSAL_ANSWERS[refusal.reason] as (details: PropertyReferenceRefusal['details']) => ErrorAnswer)(refusal.details);
}

/**
 * MRE could not be asked (`MreUnavailableError` from the lookup, thrown as before: the MRE call path is untouched): the
 * link's and the refresh's own text, not the central "nothing was written" of `common.ts`. Here so that this file stays
 * the only place of `api/property-references.ts` with an HTTP status.
 */
export const MRE_UNAVAILABLE_ANSWERS: { readonly [C in 'link' | 'refresh']: ErrorAnswer } = {
  link: answer(503, 'EXTERNAL_SYSTEM_ERROR', 'MRE is unavailable; nothing was linked.'),
  refresh: answer(503, 'EXTERNAL_SYSTEM_ERROR', 'MRE is unavailable; nothing was changed.'),
};
