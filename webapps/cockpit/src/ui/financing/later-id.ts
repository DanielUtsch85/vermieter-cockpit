import { ApiError } from '../../api/errors';

/**
 * The later entry a `409 TERMS_NOT_LAST` or `ALLOCATION_NOT_LAST` names (`laterTermsId`, `laterAllocationSetId`; rule 4:
 * „names the later one“); undefined for any other answer.
 */
export function laterIdOf(error: unknown, reason: 'TERMS_NOT_LAST' | 'ALLOCATION_NOT_LAST'): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 409 || error.details?.['reason'] !== reason) return undefined;
  const id = error.details[reason === 'TERMS_NOT_LAST' ? 'laterTermsId' : 'laterAllocationSetId'];
  return typeof id === 'string' ? id : undefined;
}
