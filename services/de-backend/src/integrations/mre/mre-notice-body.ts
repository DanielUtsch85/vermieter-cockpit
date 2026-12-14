import { MRE_NOTICE_DOCUMENTS, type MreNoticeSendResult, type MreSentNotice } from './mre-client.js';

/* MRE's rent notices of §37.12 (VC-X-100): the sendings of a term's `emailStatus` and the answer to `POST /emails`. Split from `http-mre-client.ts`. */

/**
 * The sendings of a rent's `emailStatus` (api-design.md §37.12 rule 2), newest first. MRE (`frontdata.js` `toRentData`)
 * spreads the emailer's rows of the term into it, one list per template (`rentcall: [{ sentTo, sentDate }, …]`), beside
 * its own `status`, `last` and `count`. Only the four templates' lists are read, and of each entry only `sentDate`:
 * `sentTo` is never read, so it cannot reach a DTO, a log or an error. An entry whose `sentDate` is not a time is
 * skipped; `emailStatus` missing or of another shape reads as no sending. The notices never make a rent unreadable.
 */
export function noticesOf(emailStatus: unknown): MreSentNotice[] {
  if (typeof emailStatus !== 'object' || emailStatus === null) return [];
  const notices: MreSentNotice[] = [];
  for (const document of MRE_NOTICE_DOCUMENTS) {
    const sendings: unknown = (emailStatus as Record<string, unknown>)[document];
    if (!Array.isArray(sendings)) continue;
    for (const sending of sendings as unknown[]) {
      const sentDate = typeof sending === 'object' && sending !== null ? (sending as Record<string, unknown>)['sentDate'] : undefined;
      const time = typeof sentDate === 'string' ? Date.parse(sentDate) : Number.NaN;
      if (Number.isFinite(time)) notices.push({ document, sentAt: new Date(time).toISOString() });
    }
  }
  return notices.sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0));
}

/**
 * MRE's answer to `POST /emails` for one Tenant (the shape of #489): `[{ name, tenantId, document, term, "0": { …, status:
 * { id } }, "1": … }]`, one numbered result per contact address. Only `tenantId`, the numbered keys' `status.id` and
 * whether `error` is there are looked at; `name`, `email`, `status.to` and `status.message` are never read.
 */
export function noticeSendResultOf(body: unknown, mreTenantId: string): MreNoticeSendResult {
  if (!Array.isArray(body) || body.length !== 1) return { kind: 'FAILED', status: 200 };
  const entry: unknown = body[0];
  if (typeof entry !== 'object' || entry === null) return { kind: 'FAILED', status: 200 };
  const record = entry as Record<string, unknown>;
  if (record['tenantId'] !== mreTenantId || 'error' in record) return { kind: 'FAILED', status: 200 };
  const ids = Object.keys(record)
    .filter((key) => /^\d+$/.test(key))
    .map((key) => {
      const result = record[key];
      const status = typeof result === 'object' && result !== null ? (result as Record<string, unknown>)['status'] : undefined;
      const id = typeof status === 'object' && status !== null ? (status as Record<string, unknown>)['id'] : undefined;
      return typeof id === 'string' && id !== '' ? id : undefined;
    });
  // Any real message id means a mail left, even if another address of the Tenant has none.
  if (ids.some((id) => id !== undefined && id !== '<devid>')) return { kind: 'SENT' };
  if (ids.length > 0 && ids.every((id) => id === '<devid>')) return { kind: 'NOT_SENT' };
  return { kind: 'FAILED', status: 200 };
}
