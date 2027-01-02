import { MrePropertyChangedError, MrePropertyNotFoundError, MreWriteFailedError, PropertyReferenceNotFoundError } from '../../application/index.js';
import { toMrePropertyDto } from '../mre-property-dto.js';
import { answer, on } from './answer.js';

/**
 * The answers to the property reference module's errors (part of the central table, `../error-answers.ts`). The refusals
 * of link, refresh and the read (`application/link-property-reference.ts`, `refresh-property-reference.ts`,
 * `property-reference-queries.ts`) are values answered by `property-references.ts` (VC-X-142);
 * `MrePropertyNotFoundError` stays for the MRE property edit, `PropertyReferenceNotFoundError` for the many other modules
 * that name a PropertyReference.
 */
export const PROPERTY_REFERENCE_ANSWERS = [
  on(MrePropertyNotFoundError, (error) =>
    answer(404, 'NOT_FOUND', 'MRE Property not found in this Realm.', {
      mreRealmId: error.mreRealmId,
      mrePropertyId: error.mrePropertyId,
    }),
  ),
  on(PropertyReferenceNotFoundError, (error) => answer(404, 'NOT_FOUND', 'PropertyReference not found.', { propertyReferenceId: error.propertyReferenceId })),
  // api-design.md §37.11 rule 5 step 6: the state read, so the client can show the difference and apply again.
  on(MrePropertyChangedError, (error) =>
    answer(412, 'VERSION_CONFLICT', 'The MRE property changed since the state given in If-Match; nothing was written.', {
      currentETag: error.currentETag,
      current: toMrePropertyDto(error.current),
    }),
  ),
  // Step 8: the PATCH did not take effect as far as DE can tell; nothing was recorded, a retry with the same key runs again.
  on(MreWriteFailedError, (error) => answer(503, 'EXTERNAL_SYSTEM_ERROR', 'The change did not reach MRE; nothing was recorded.', { reason: error.reason })),
];
