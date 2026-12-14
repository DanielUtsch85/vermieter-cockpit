import { MreSendFailedError, RentNoticeTermNotFoundError, SendInProgressError, SendingDisabledError } from '../../application/index.js';
import { answer, on } from './answer.js';

/** The answers to the rent notice module's errors (§37.12 rule 4; part of the central table, `../error-answers.ts`). */
export const RENT_NOTICE_ANSWERS = [
  on(SendingDisabledError, () => answer(409, 'SENDING_DISABLED', 'Sending e-mails is switched off in this installation; nothing was sent.')),
  on(SendInProgressError, () => answer(409, 'SEND_IN_PROGRESS', 'This notice is being sent right now; nothing was sent again.')),
  // Recorded under the key: a replay answers the same and never sends again.
  on(MreSendFailedError, () => answer(502, 'MRE_SEND_FAILED', 'MRE could not send the e-mail.')),
  on(RentNoticeTermNotFoundError, (error) =>
    answer(404, 'NOT_FOUND', 'MRE does not know this rent term; nothing was sent.', { mreTenantId: error.mreTenantId, term: error.term }),
  ),
];
