import {
  LeaseChangeRefusedError,
  MreLeaseChangedError,
  MreLeaseDriftNotFoundError,
  MreLeaseDriftSupersededError,
  MreLeaseRefusedError,
  editabilityOf,
} from '../../application/index.js';
import { toMreLeaseDriftDto } from '../mre-lease-drift-dto.js';
import { toMreTenantLeaseDto } from '../mre-tenant-lease-dto.js';
import { answer, on } from './answer.js';

/** The answers to the lease editor's errors (api-design.md §37.13; part of the central table, `../error-answers.ts`). */
export const MRE_TENANT_LEASE_ANSWERS = [
  // Rule 7 step 6: the state read, so the client can show the difference and apply again.
  on(MreLeaseChangedError, (error) =>
    answer(412, 'VERSION_CONFLICT', 'The MRE lease changed since the state given in If-Match; nothing was written.', {
      currentETag: error.currentETag,
      current: toMreTenantLeaseDto(error.current, editabilityOf(error.current)),
    }),
  ),
  // Rule 5 and step 7: DE's preconditions, by code; dates and terms only.
  on(LeaseChangeRefusedError, (error) => {
    const refusal = error.refusal;
    return answer(409, 'CONFLICT', 'The lease change is not possible; nothing was written.', {
      reason: refusal.code,
      ...('reason' in refusal ? { condition: refusal.reason } : {}),
      ...('terms' in refusal ? { terms: refusal.terms } : {}),
    });
  }),
  // Edge case 11: MRE's own refusal, by its class only, never MRE's text (it can name amounts).
  on(MreLeaseRefusedError, (error) =>
    answer(409, 'CONFLICT', 'MRE refused the lease change; nothing was written.', {
      reason: error.change === 'TERMINATE' && error.mreStatus === 409 ? 'TERMS_AFTER_END' : 'MRE_REFUSED',
      source: 'MRE',
      mreStatus: error.mreStatus,
    }),
  ),
  // The drift task: the record named is no drift of this Tenant in the Realm.
  on(MreLeaseDriftNotFoundError, (error) => answer(404, 'NOT_FOUND', 'No drift record of this Tenant has this id.', { auditRecordId: error.auditRecordId })),
  // A newer drift of the Tenant is open: the client shows it, and the user checks that one.
  on(MreLeaseDriftSupersededError, (error) =>
    answer(409, 'CONFLICT', 'A newer drift of this Tenant is open; nothing was written.', {
      reason: 'NEWER_DRIFT',
      current: toMreLeaseDriftDto(error.current),
    }),
  ),
];
