import { describe, expect, it } from 'vitest';
import {
  applyChange,
  type LeaseChange,
  type LeaseTermSnapshot,
  type MreLeaseAmendRecord,
  type MreLeaseAmendResult,
  type MreLeaseAmendStore,
  type MreTenantLease,
} from '../domains/rental-contract-reference/index.js';
import { ExactDecimal, type Fingerprinter } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, MreUnavailableError } from './errors.js';
import { MreWriteFailedError } from './mre-property-edit.js';
import {
  LeaseChangeRefusedError,
  MreLeaseChangedError,
  MreLeaseRefusedError,
  amendMreTenantLease,
  getMreTenantLease,
  type MreLeaseReader,
  type MreLeaseTermsReader,
  type MreLeaseWriter,
  type TenantTermRecord,
} from './mre-tenant-lease-edit.js';
import { MreTenantNotFoundError } from './party-external-references.js';

/** §37.13 rule 7's protocol (VC-X-103) against ports in memory: the order, the replay, the no-op, If-Match, the checks, verify, record. */
const ID = '6512f0c2a1b2c3d4e5f60a01';
const P1 = '6512f0c2a1b2c3d4e5f60b01';
const REALM = 'realm-a';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const fp: Fingerprinter = {
  sha256Hex: (text) => {
    let h = 0;
    for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    return (h.toString(16).padStart(8, '0') + text.length.toString(16).padStart(8, '0')).repeat(4);
  },
};
const initial: MreTenantLease = {
  mreTenantId: ID,
  beginDate: '2026-01-01',
  endDate: '2026-12-31',
  terminationDate: null,
  leaseTypeId: null,
  lines: [
    {
      mrePropertyId: P1,
      entryDate: '2026-01-01',
      exitDate: '2026-12-31',
      rent: '700.00',
      expenses: [{ title: 'Nebenkosten', amount: '100.00', beginDate: '2026-01-01', endDate: '2026-12-31' }],
    },
  ],
};
/** The record MRE's list answers with the lease: opaque to the use case, so a marker is enough here. */
const RECORD = Symbol('record');

/** MRE's term rebuild in miniature: one term per month to the last day, due = the rent and expenses covering its first day. */
function termsOf(lease: MreTenantLease, payments: ReadonlyMap<string, readonly string[]>): LeaseTermSnapshot[] {
  const last = lease.terminationDate ?? lease.endDate;
  const out: LeaseTermSnapshot[] = [];
  if (lease.beginDate === null || last === null) return out;
  for (let month = lease.beginDate.slice(0, 7); month <= last.slice(0, 7);) {
    const day = `${month}-01`;
    let due = ExactDecimal.of('0');
    for (const line of lease.lines) {
      if (line.entryDate === null || line.exitDate === null || line.entryDate > day || line.exitDate < day) continue;
      due = due.plus(ExactDecimal.of(line.rent ?? '0'));
      for (const e of line.expenses) if ((e.beginDate ?? '') <= day && day <= (e.endDate ?? '9999')) due = due.plus(ExactDecimal.of(e.amount));
    }
    const term = `${month.replace('-', '')}0100`;
    out.push({ term, grandTotal: due.toString(), payments: payments.get(term) ?? [] });
    const [y, m] = month.split('-').map(Number) as [number, number];
    month = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  }
  return out;
}

type WriteMode = 'APPLY' | 'DROP' | 'REFUSE_409' | 'REFUSE_500_UNAPPLIED' | 'NO_ANSWER_UNAPPLIED' | 'APPLY_AND_LOSE_PAYMENT';

function world(options: { write?: WriteMode; records?: TenantTermRecord[]; payments?: Record<string, string[]>; failReadAfterWrite?: boolean } = {}) {
  let mre: MreTenantLease = structuredClone<MreTenantLease>(initial);
  const payments = new Map(Object.entries(options.payments ?? { '2026010100': ['800.00'] }));
  const log: string[] = [];
  const rows = new Map<string, { fingerprint: string; result: MreLeaseAmendResult }>();
  const records: MreLeaseAmendRecord[] = [];
  let written = false;
  const readLease: MreLeaseReader = async (_auth, realm, id) => {
    log.push('read');
    if (written && options.failReadAfterWrite === true) throw new MreUnavailableError('down');
    return realm === REALM && id === ID ? { lease: structuredClone<MreTenantLease>(mre), record: RECORD } : undefined;
  };
  const readTerms: MreLeaseTermsReader = async (_auth, realm, id) => {
    log.push('terms');
    return realm === REALM && id === ID ? termsOf(mre, payments) : undefined;
  };
  const writeLease: MreLeaseWriter = async (_auth, _realm, record, lease) => {
    log.push('write');
    expect(record).toBe(RECORD);
    const mode = options.write ?? 'APPLY';
    if (mode === 'REFUSE_409') return { kind: 'REFUSED', status: 409 };
    if (mode === 'REFUSE_500_UNAPPLIED') return { kind: 'REFUSED', status: 500 };
    if (mode === 'NO_ANSWER_UNAPPLIED') return { kind: 'NO_ANSWER' };
    mre = structuredClone<MreTenantLease>(lease);
    written = true;
    if (mode === 'APPLY_AND_LOSE_PAYMENT') payments.delete('2026010100');
    return mode === 'DROP' ? { kind: 'NO_ANSWER' } : { kind: 'ANSWERED', lease: mre };
  };
  const store: MreLeaseAmendStore = {
    peek: async (realm, key, fingerprint) => {
      log.push('peek');
      const row = rows.get(`${realm}/${key}`);
      if (row === undefined) return undefined;
      return row.fingerprint === fingerprint ? { kind: 'REPLAY', result: row.result } : { kind: 'CONFLICT' };
    },
    record: async (record) => {
      log.push('record');
      const row = rows.get(`${record.mreRealmId}/${record.key}`);
      if (row !== undefined) return row.fingerprint === record.fingerprint ? { kind: 'REPLAY', result: row.result } : { kind: 'CONFLICT' };
      rows.set(`${record.mreRealmId}/${record.key}`, { fingerprint: record.fingerprint, result: record.result });
      records.push(record);
      return { kind: 'RECORDED' };
    },
  };
  const termRecords = async () => {
    log.push('records');
    return options.records ?? [];
  };
  const deps = { store, readLease, readTerms, writeLease, termRecords, fingerprinter: fp };
  return { log, records, amend: amendMreTenantLease(deps), get: getMreTenantLease(deps), mre: () => mre };
}

const EXTEND: LeaseChange = { change: 'EXTEND', endDate: '2027-06-30' };
const RAISE: LeaseChange = { change: 'AMOUNTS_FROM', mrePropertyId: P1, effectiveMonth: '2026-04', rent: '750.00' };

async function tagOf(w: ReturnType<typeof world>): Promise<string> {
  return (await w.get({ principal, authorizationHeader: 'Bearer t', mreTenantId: ID })).etag;
}
const run = (w: ReturnType<typeof world>, change: LeaseChange, ifMatch: readonly string[], key = 'k1') =>
  w.amend({ principal, authorizationHeader: 'Bearer t', mreTenantId: ID, idempotencyKey: key, ifMatch, change });

describe('getMreTenantLease (rule 4)', () => {
  it('answers the lease, its tag and editable, and 404 for a Tenant the Realm does not list', async () => {
    const w = world();
    const state = await w.get({ principal, authorizationHeader: 'Bearer t', mreTenantId: ID });
    expect(state.lease).toEqual(initial);
    expect(state.etag).toMatch(/^ml-[0-9a-f]{32}$/);
    expect(state.editable.withdrawTermination.possible).toBe(false);
    await expect(w.get({ principal: { ...principal, mreRealmId: 'realm-b' }, authorizationHeader: 'Bearer t', mreTenantId: ID })).rejects.toBeInstanceOf(
      MreTenantNotFoundError,
    );
  });
});

describe('amendMreTenantLease (rule 7)', () => {
  it('reads, checks, writes once, verifies and records: in this order, with the counts and an AuditRecord without amounts', async () => {
    const w = world({ records: [{ mreRentTerm: '2026050100', status: 'CONFIRMED', mreWriteBackState: 'NOT_WRITTEN', writeBackRunning: false }] });
    const tag = await tagOf(w);
    w.log.length = 0;
    const result = await run(w, RAISE, [tag]);
    expect(w.log).toEqual(['peek', 'read', 'terms', 'records', 'write', 'read', 'terms', 'record']);
    expect(result.replayed).toBe(false);
    expect(result.lease.lines).toHaveLength(2);
    expect(result.affectedTerms).toEqual({ dueChanged: 9, withDeMatch: 1, withMrePayment: 0 });
    expect(result.driftedTerms).toBeUndefined();
    expect(w.records[0]?.change).toEqual({ kind: 'AMOUNTS_FROM', effectiveMonth: '2026-04', dates: { effectiveMonth: '2026-04' }, dueChanged: 9 });
    expect(JSON.stringify(w.records[0]?.change)).not.toMatch(/750|700/);
  });

  it('replays the recorded result without an MRE call, and refuses the key with another change', async () => {
    const w = world();
    const tag = await tagOf(w);
    const first = await run(w, EXTEND, [tag]);
    w.log.length = 0;
    const again = await run(w, EXTEND, ['ml-00000000000000000000000000000000']);
    expect(w.log).toEqual(['peek']);
    expect(again).toMatchObject({ replayed: true, etag: first.etag });
    await expect(run(w, RAISE, [tag])).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
  });

  it('answers a change that is there already as a no-op, whatever If-Match says, without a PATCH', async () => {
    const w = world();
    const tag = await tagOf(w);
    await run(w, EXTEND, [tag], 'k1');
    w.log.length = 0;
    const noop = await run(w, EXTEND, ['ml-00000000000000000000000000000000'], 'k2');
    expect(w.log).not.toContain('write');
    expect(noop.lease.endDate).toBe('2027-06-30');
    expect(w.records[1]?.change).toBeUndefined();
  });

  it('refuses a stale If-Match with the current state, and a tag of another form never matches', async () => {
    const w = world();
    await expect(run(w, EXTEND, ['ml-00000000000000000000000000000000'])).rejects.toBeInstanceOf(MreLeaseChangedError);
    await expect(run(w, EXTEND, ['*'])).rejects.toMatchObject({ currentETag: await tagOf(w), current: initial });
    expect(w.log).not.toContain('write');
  });

  it('refuses a termination before a matched or written-back term, naming the terms', async () => {
    const w = world({
      records: [
        { mreRentTerm: '2026080100', status: 'CONFIRMED', mreWriteBackState: 'NOT_WRITTEN', writeBackRunning: false },
        { mreRentTerm: '2026090100', status: 'RELEASED', mreWriteBackState: 'WRITTEN', writeBackRunning: false },
        { mreRentTerm: '2026100100', status: 'RELEASED', mreWriteBackState: 'REMOVED', writeBackRunning: false },
        { mreRentTerm: '2026060100', status: 'CONFIRMED', mreWriteBackState: 'NOT_WRITTEN', writeBackRunning: false },
      ],
    });
    const error = await run(w, { change: 'TERMINATE', terminationDate: '2026-06-30' }, [await tagOf(w)]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LeaseChangeRefusedError);
    expect((error as LeaseChangeRefusedError).refusal).toEqual({ code: 'TERMS_AFTER_END', terms: ['2026080100', '2026090100'] });
    expect(w.log).not.toContain('write');
  });

  it('refuses while a write-back of the Tenant holds its lease, and a change rule 5 refuses', async () => {
    const running = world({ records: [{ mreRentTerm: '2026020100', status: 'CONFIRMED', mreWriteBackState: 'PENDING', writeBackRunning: true }] });
    await expect(run(running, EXTEND, [await tagOf(running)])).rejects.toMatchObject({ refusal: { code: 'WRITE_BACK_IN_PROGRESS' } });
    const w = world();
    await expect(run(w, { change: 'EXTEND', endDate: '2026-06-30' }, [await tagOf(w)])).rejects.toMatchObject({
      refusal: { code: 'LEASE_CHANGE_NOT_POSSIBLE', reason: 'END_NOT_LATER' },
    });
  });

  it('maps MRE’s 409 to a refusal without recording, and an unapplied write to 503 by its reason', async () => {
    const refused = world({ write: 'REFUSE_409' });
    await expect(run(refused, EXTEND, [await tagOf(refused)])).rejects.toBeInstanceOf(MreLeaseRefusedError);
    expect(refused.records).toEqual([]);
    for (const [mode, reason] of [
      ['REFUSE_500_UNAPPLIED', 'MRE_WRITE_REFUSED'],
      ['NO_ANSWER_UNAPPLIED', 'MRE_UNAVAILABLE'],
    ] as const) {
      const w = world({ write: mode });
      const error = await run(w, EXTEND, [await tagOf(w)]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MreWriteFailedError);
      expect(error).toMatchObject({ reason });
      expect(w.records).toEqual([]);
    }
  });

  it('takes a lost answer as success when the second read shows the change', async () => {
    const w = world({ write: 'DROP' });
    const result = await run(w, EXTEND, [await tagOf(w)]);
    expect(result.lease.endDate).toBe('2027-06-30');
    expect(w.records).toHaveLength(1);
  });

  it('records nothing when MRE is down for the verification, so a retry runs again and finds the no-op', async () => {
    const w = world({ failReadAfterWrite: true });
    await expect(run(w, EXTEND, [await tagOf(w)])).rejects.toBeInstanceOf(MreWriteFailedError);
    expect(w.records).toEqual([]);
  });

  it('answers a lost payment as drift: 200 with the terms, and the drift in the record', async () => {
    const w = world({ write: 'APPLY_AND_LOSE_PAYMENT' });
    const result = await run(w, RAISE, [await tagOf(w)]);
    expect(result.driftedTerms).toEqual(['2026010100']);
    expect(w.records[0]?.drift).toEqual({ terms: ['2026010100'] });
  });

  it('builds the write from the lease read, so the PATCH holds exactly the change', async () => {
    const w = world();
    await run(w, RAISE, [await tagOf(w)]);
    expect(w.mre()).toEqual(applyChange(initial, RAISE));
  });
});
