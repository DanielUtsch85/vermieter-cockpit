import { describe, expect, it } from 'vitest';
import { Money, type Fingerprinter } from '../shared/index.js';
import { AccessError, type RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, MreUnavailableError } from './errors.js';
import {
  MreSendFailedError,
  RentNoticeTermNotFoundError,
  SendInProgressError,
  SendingDisabledError,
  readRentNoticeSending,
  rentNoticeFingerprint,
  sendRentNotice,
  type MreNoticeSender,
  type RentNoticeClaim,
  type RentNoticeOutcome,
  type RentNoticeSendRequest,
  type RentNoticeSendResult,
  type RentNoticeSendStore,
} from './mre-rent-notice-send.js';
import type { MreRentTermView, MreSentNoticeView } from './rent-reconciliations.js';

/** The text's length and a checksum, as hex: enough to tell the requests of these tests apart. */
const fingerprinter: Fingerprinter = {
  sha256Hex: (text) => {
    let h = 0;
    for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    return (h.toString(16).padStart(8, '0') + text.length.toString(16).padStart(8, '0')).repeat(4);
  },
};

/** §37.12 rule 4 (VC-X-100) against ports in memory: the switch, the claim, read before, send, verify, record. */
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const TERM = '2027020100';
const REALM = 'realm-a';
const AT = new Date('2027-02-03T10:00:00.000Z');
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const request: RentNoticeSendRequest = { mreTenantId: TENANT, term: TERM, document: 'rentcall' };

interface Row {
  fingerprint: string;
  result: RentNoticeSendResult | null;
  live: boolean;
}

/** The store's protocol in memory: one row per key; `live` stands for a claim within its lease. */
function memoryStore() {
  const rows = new Map<string, Row>();
  const audits: { outcome: string; lateResult: boolean }[] = [];
  const calls: string[] = [];
  const outcomeOf = (result: RentNoticeSendResult) => (result.kind === 'ANSWER' ? result.answer.outcome : 'MRE_SEND_FAILED');
  const store: RentNoticeSendStore = {
    claim: async ({ key, fingerprint, unknown }): Promise<RentNoticeClaim> => {
      calls.push('claim');
      const own = rows.get(key);
      if (own !== undefined) {
        if (own.fingerprint !== fingerprint) return { kind: 'CONFLICT' };
        if (own.result !== null) return { kind: 'REPLAY', result: own.result };
        if (own.live) return { kind: 'IN_PROGRESS' };
        own.result = unknown;
        audits.push({ outcome: outcomeOf(unknown), lateResult: false });
        return { kind: 'EXPIRED', result: unknown };
      }
      if ([...rows.values()].some((row) => row.fingerprint === fingerprint && row.result === null && row.live)) return { kind: 'IN_PROGRESS' };
      rows.set(key, { fingerprint, result: null, live: true });
      return { kind: 'CLAIMED' };
    },
    record: async ({ key, result }) => {
      calls.push('record');
      const row = rows.get(key);
      const late = row === undefined || row.result !== null;
      if (row !== undefined && row.result === null) row.result = result;
      audits.push({ outcome: outcomeOf(result), lateResult: late });
      return late ? 'LATE' : 'RECORDED';
    },
    release: async ({ key }) => {
      calls.push('release');
      if (rows.get(key)?.result === null) rows.delete(key);
    },
  };
  return { store, rows, audits, calls };
}

const notice = (document: MreSentNoticeView['document'], sentAt: string): MreSentNoticeView => ({ document, sentAt });
const termWith = (notices: MreSentNoticeView[]): MreRentTermView => ({ amountDue: Money.zero('EUR'), payments: [], notices });

/**
 * An MRE in memory: `reads` are answered in order (a function throws), `sends` likewise; a SENT records the sending
 * unless `record` is false.
 */
function world(
  options: {
    enabled?: boolean;
    reads?: (MreRentTermView | Error | 'CURRENT' | 'NONE')[];
    sends?: (Awaited<ReturnType<MreNoticeSender>> | Error)[];
    record?: boolean;
  } = {},
) {
  const memory = memoryStore();
  const mre: string[] = [];
  let notices: MreSentNoticeView[] = [notice('rentcall_reminder', '2027-01-20T08:00:00.000Z')];
  const reads = [...(options.reads ?? [])];
  const sends = [...(options.sends ?? [{ kind: 'SENT' as const }])];
  const send = sendRentNotice({
    enabled: options.enabled ?? true,
    store: memory.store,
    fingerprinter: fingerprinter,
    mreTimeoutMs: 1000,
    now: () => AT,
    readTerm: async () => {
      mre.push('read');
      const next = reads.shift() ?? 'CURRENT';
      if (next instanceof Error) throw next;
      return next === 'CURRENT' ? termWith(notices) : next === 'NONE' ? undefined : next;
    },
    send: async (_auth, _realm, _tenant, _term, document) => {
      mre.push(`send:${document}`);
      const next = sends.shift() ?? { kind: 'SENT' };
      if (next instanceof Error) throw next;
      if ((next.kind === 'SENT' || next.kind === 'NO_ANSWER') && options.record !== false) notices = [notice(document, AT.toISOString()), ...notices];
      return next;
    },
  });
  const run = (key = 'key-1', body: RentNoticeSendRequest = request) =>
    send({ principal, authorizationHeader: 'Bearer t', idempotencyKey: key, request: body });
  return { ...memory, mre, run };
}

const answer = (outcome: RentNoticeOutcome, replayed = false) => ({
  mreTenantId: TENANT,
  term: TERM,
  document: 'rentcall' as const,
  sentAt: AT.toISOString(),
  outcome,
  replayed,
});

describe('readRentNoticeSending (question 7)', () => {
  it('answers the switch', async () => {
    await expect(readRentNoticeSending({ enabled: true })()).resolves.toEqual({ enabled: true });
    await expect(readRentNoticeSending({ enabled: false })()).resolves.toEqual({ enabled: false });
  });
});

describe('sendRentNotice (§37.12 rule 4)', () => {
  it('switch off: 409 SENDING_DISABLED with no claim and no MRE call', async () => {
    const w = world({ enabled: false });
    await expect(w.run()).rejects.toBeInstanceOf(SendingDisabledError);
    expect(w.calls).toEqual([]);
    expect(w.mre).toEqual([]);
  });

  it('SENT: read before, one POST /emails, verify read, recorded with its AuditRecord', async () => {
    const w = world();
    await expect(w.run()).resolves.toEqual(answer('SENT'));
    expect(w.mre).toEqual(['read', 'send:rentcall', 'read']);
    expect(w.calls).toEqual(['claim', 'record']);
    expect(w.audits).toEqual([{ outcome: 'SENT', lateResult: false }]);
  });

  it('replays the recorded answer under the same key without sending again', async () => {
    const w = world();
    await w.run();
    await expect(w.run()).resolves.toEqual(answer('SENT', true));
    expect(w.mre.filter((call) => call.startsWith('send'))).toHaveLength(1);
  });

  it('the same key with another body: 409 IDEMPOTENCY_KEY_CONFLICT, nothing sent', async () => {
    const w = world();
    await w.run();
    await expect(w.run('key-1', { ...request, document: 'invoice' })).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
    expect(w.mre.filter((call) => call.startsWith('send'))).toHaveLength(1);
  });

  it('a live claim of the same key or the same notice: 409 SEND_IN_PROGRESS, nothing sent', async () => {
    const w = world();
    w.rows.set('key-1', { fingerprint: rentNoticeFingerprint(request, fingerprinter), result: null, live: true });
    await expect(w.run('key-1')).rejects.toBeInstanceOf(SendInProgressError);
    await expect(w.run('key-2')).rejects.toBeInstanceOf(SendInProgressError);
    expect(w.mre).toEqual([]);
  });

  it('a claim that expired without a result: UNKNOWN recorded and answered, nothing sent', async () => {
    const w = world();
    w.rows.set('key-1', { fingerprint: rentNoticeFingerprint(request, fingerprinter), result: null, live: false });
    await expect(w.run('key-1')).resolves.toEqual(answer('UNKNOWN'));
    expect(w.mre).toEqual([]);
    expect(w.audits).toEqual([{ outcome: 'UNKNOWN', lateResult: false }]);
    // The late first request still answers its real result; its AuditRecord says so.
    expect(
      await w.store.record({
        mreRealmId: REALM,
        key: 'key-1',
        request,
        result: { kind: 'ANSWER', answer: answer('SENT') },
        actor: { actorType: 'USER', actorId: 'x' },
      }),
    ).toBe('LATE');
  });

  it('a late first request answers its real result and audits lateResult', async () => {
    const w = world();
    // The claim expires while the request is inside MRE: a retry writes UNKNOWN under the key in between.
    const fingerprint = rentNoticeFingerprint(request, fingerprinter);
    const original = w.store.record;
    w.store.record = async (input) => {
      const row = w.rows.get('key-1');
      if (row !== undefined) row.result = { kind: 'ANSWER', answer: { ...answer('UNKNOWN') } };
      return original(input);
    };
    await expect(w.run('key-1')).resolves.toEqual(answer('SENT'));
    expect(w.audits).toEqual([{ outcome: 'SENT', lateResult: true }]);
    expect(w.rows.get('key-1')).toMatchObject({ fingerprint });
  });

  it('a failed record after MRE’s answer: the retry answers UNKNOWN after the lease, never a second MRE call', async () => {
    const w = world();
    const original = w.store.record;
    w.store.record = async () => {
      throw new Error('database gone');
    };
    await expect(w.run()).rejects.toThrow('database gone');
    w.store.record = original;
    // Within the lease the retry is refused; after it, UNKNOWN.
    await expect(w.run()).rejects.toBeInstanceOf(SendInProgressError);
    (w.rows.get('key-1') as Row).live = false;
    await expect(w.run()).resolves.toEqual(answer('UNKNOWN'));
    expect(w.mre.filter((call) => call.startsWith('send'))).toHaveLength(1);
  });

  it('NOT_SENT: MRE’s own switch is off; recorded, no verify read', async () => {
    const w = world({ sends: [{ kind: 'NOT_SENT' }] });
    await expect(w.run()).resolves.toEqual(answer('NOT_SENT'));
    expect(w.mre).toEqual(['read', 'send:rentcall']);
    expect(w.audits).toEqual([{ outcome: 'NOT_SENT', lateResult: false }]);
  });

  it('FAILED with the count unchanged on the verify read: 502 MRE_SEND_FAILED, recorded so a replay never sends again', async () => {
    const w = world({ sends: [{ kind: 'FAILED' }] });
    await expect(w.run()).rejects.toBeInstanceOf(MreSendFailedError);
    await expect(w.run()).rejects.toBeInstanceOf(MreSendFailedError);
    expect(w.mre).toEqual(['read', 'send:rentcall', 'read']);
    expect(w.audits).toEqual([{ outcome: 'MRE_SEND_FAILED', lateResult: false }]);
  });

  it('FAILED although MRE recorded a new sending (one of two contacts refused): UNKNOWN, never „not sent“; a replay never sends', async () => {
    const after = termWith([notice('rentcall', AT.toISOString()), notice('rentcall_reminder', '2027-01-20T08:00:00.000Z')]);
    const w = world({ sends: [{ kind: 'FAILED' }], reads: ['CURRENT', after] });
    await expect(w.run()).resolves.toEqual(answer('UNKNOWN'));
    await expect(w.run()).resolves.toEqual(answer('UNKNOWN', true));
    expect(w.mre.filter((call) => call.startsWith('send'))).toHaveLength(1);
    expect(w.audits).toEqual([{ outcome: 'UNKNOWN', lateResult: false }]);
  });

  it('FAILED and the verify read fails or finds no term: UNKNOWN', async () => {
    await expect(world({ sends: [{ kind: 'FAILED' }], reads: ['CURRENT', new Error('MRE gone')] }).run()).resolves.toEqual(answer('UNKNOWN'));
    await expect(world({ sends: [{ kind: 'FAILED' }], reads: ['CURRENT', 'NONE'] }).run()).resolves.toEqual(answer('UNKNOWN'));
  });

  it('SENT without a new record in MRE: NOT_RECORDED', async () => {
    const w = world({ record: false });
    await expect(w.run()).resolves.toEqual(answer('NOT_RECORDED'));
  });

  it('counts only sendings of the same template', async () => {
    const w = world({
      record: false,
      reads: ['CURRENT', termWith([notice('invoice', AT.toISOString()), notice('rentcall_reminder', '2027-01-20T08:00:00.000Z')])],
    });
    await expect(w.run()).resolves.toEqual(answer('NOT_RECORDED'));
  });

  it('no answer from POST /emails: SENT when MRE recorded a new sending, else UNKNOWN', async () => {
    await expect(world({ sends: [{ kind: 'NO_ANSWER' }] }).run()).resolves.toEqual(answer('SENT'));
    await expect(world({ sends: [{ kind: 'NO_ANSWER' }], record: false }).run()).resolves.toEqual(answer('UNKNOWN'));
  });

  it('a failing verify read: UNKNOWN or NOT_RECORDED, never an error once a mail may have left', async () => {
    await expect(world({ reads: ['CURRENT', new MreUnavailableError('down')] }).run()).resolves.toEqual(answer('NOT_RECORDED'));
    await expect(world({ reads: ['CURRENT', new MreUnavailableError('down')], sends: [{ kind: 'NO_ANSWER' }] }).run()).resolves.toEqual(answer('UNKNOWN'));
  });

  it.each([
    ['an unknown term (404)', { reads: ['NONE'] }, RentNoticeTermNotFoundError],
    ['a failing read before', { reads: [new MreUnavailableError('down')] }, MreUnavailableError],
    ['MRE refusing POST /emails', { sends: [new AccessError('FORBIDDEN', 'no')] }, AccessError],
  ] as const)('%s releases the claim: nothing sent, the key free again', async (_name, options, error) => {
    const w = world(options as unknown as Parameters<typeof world>[0]);
    await expect(w.run()).rejects.toBeInstanceOf(error);
    expect(w.calls).toEqual(['claim', 'release']);
    expect(w.rows.size).toBe(0);
    expect(w.audits).toEqual([]);
    // The same key runs again and sends.
    await expect(w.run()).resolves.toMatchObject({ outcome: 'SENT' });
  });

  it('the fingerprint covers Tenant, term and template only', () => {
    const fp = (r: RentNoticeSendRequest) => rentNoticeFingerprint(r, fingerprinter);
    expect(fp(request)).toBe(fp({ ...request }));
    expect(
      new Set([fp(request), fp({ ...request, document: 'invoice' }), fp({ ...request, term: '2027030100' }), fp({ ...request, mreTenantId: 'x' })]).size,
    ).toBe(4);
  });
});
