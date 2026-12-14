import type { RentNoticeSendDto, RentNoticeSendingDto, SendRentNoticeInputDto } from '@vermieter-cockpit/de-backend/client-contract';
import type { DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import type { MreTenant } from './tenants';

/**
 * Sending one rent notice (api-design.md §37.12 rules 4 and 5, question 7, VC-X-100 code PR (4)). Both calls go to the
 * DE backend: the browser never sends a changing request to MRE itself. The request holds the MRE ids, the term and the
 * template only; the Tenant's name and address stay in the browser.
 */

export type { RentNoticeSendDto, SendRentNoticeInputDto };

export const RENT_NOTICE_OUTCOMES = ['SENT', 'NOT_SENT', 'NOT_RECORDED', 'UNKNOWN'] as const;
export type RentNoticeOutcome = (typeof RENT_NOTICE_OUTCOMES)[number];

/** The DE backend's codes the dialog answers with its own text (rule 5, edge cases 2 and 4). */
export const SEND_ERRORS = { inProgress: 'SEND_IN_PROGRESS', disabled: 'SENDING_DISABLED', mreFailed: 'MRE_SEND_FAILED' } as const;

const unexpected = (message: string) => new ApiError(200, CLIENT_CODES.unexpected, message);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `GET /mre-rent-notices/sending` (question 7): whether this installation sends at all. */
export async function readRentNoticeSending(client: DeClient, signal?: AbortSignal): Promise<boolean> {
  const { data } = await client.get<RentNoticeSendingDto>('/mre-rent-notices/sending', signal === undefined ? {} : { signal });
  if (!isRecord(data) || typeof data['enabled'] !== 'boolean') throw unexpected('The answer is not the sending switch.');
  return data['enabled'];
}

/**
 * `POST /mre-rent-notices/send` with the dialog's `Idempotency-Key` (one per open dialog, the same for a retry of it;
 * rule 5). The answer must be this notice's, with one of the four outcomes; anything else is an unexpected answer.
 */
export async function sendRentNotice(client: DeClient, idempotencyKey: string, request: SendRentNoticeInputDto): Promise<RentNoticeSendDto> {
  const { data } = await client.post<unknown>('/mre-rent-notices/send', { idempotencyKey, body: request });
  const ok =
    isRecord(data) &&
    data['mreTenantId'] === request.mreTenantId &&
    data['term'] === request.term &&
    data['document'] === request.document &&
    typeof data['sentAt'] === 'string' &&
    (RENT_NOTICE_OUTCOMES as readonly unknown[]).includes(data['outcome']);
  if (!ok) throw unexpected('The answer is not this sending.');
  return data as unknown as RentNoticeSendDto;
}

/**
 * The recipients as MRE has them (rule 5): every distinct e-mail address among the Tenant's contacts in MRE's list,
 * read in the browser, lower-cased and in the order of the contacts, as MRE's emailer builds its list (one mail per
 * address; `emailparts/recipients/invoice`). Empty when MRE has none (edge case 3) or the Tenant is not in the list.
 */
export function recipientsOf(tenants: readonly MreTenant[], mreTenantId: string): readonly string[] {
  const tenant = tenants.find((t) => t.id === mreTenantId);
  const emails = (tenant?.contacts ?? []).map((c) => c.email.trim().toLowerCase()).filter((email) => email !== '');
  return [...new Set(emails)];
}
