import { describe, expect, it } from 'vitest';
import type { MreEditableProperty, MrePropertyAmendRecord, MrePropertyAmendResult, MrePropertyAmendStore } from '../domains/property-reference/index.js';
import type { Fingerprinter } from '../shared/index.js';
import { AccessError, type RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, MreUnavailableError } from './errors.js';
import { MrePropertyNotFoundError } from './link-property-reference.js';
import {
  MrePropertyChangedError,
  MreWriteFailedError,
  amendMreProperty,
  getMreProperty,
  type MreEditablePropertyReader,
  type MrePropertyWriter,
} from './mre-property-edit.js';

/** §37.11 rule 5's protocol (VC-X-98) against ports in memory: the order, the replay, the no-op, If-Match, verify, record. */
const ID = '6512f0c2a1b2c3d4e5f60b01';
const REALM = 'realm-a';
const principal: RealmPrincipal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
/** The text's length and a checksum, as hex: enough to make a tag change with any field. */
const fp: Fingerprinter = {
  sha256Hex: (text) => {
    let h = 0;
    for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    return (h.toString(16).padStart(8, '0') + text.length.toString(16).padStart(8, '0')).repeat(4);
  },
};
const ADDRESS = { street1: 'Musterweg 1', street2: '', zipCode: '10115', city: 'Berlin', state: '', country: 'DE' };
const initial: MreEditableProperty = {
  mrePropertyId: ID,
  type: 'apartment',
  name: 'Wohnung A',
  description: '',
  surface: '70',
  price: '650',
  address: ADDRESS,
};

/** An MRE in memory with its calls in order, and the record store; `log` holds every port call. */
function world(options: { write?: 'APPLY' | 'DROP' | 'REFUSE' | 'REFUSE_UNAPPLIED' | 'NO_ANSWER_UNAPPLIED'; readFails?: number[] } = {}) {
  let mre: MreEditableProperty | undefined = { ...initial, address: { ...ADDRESS } };
  const log: string[] = [];
  const rows = new Map<string, { fingerprint: string; result: MrePropertyAmendResult }>();
  const records: MrePropertyAmendRecord[] = [];
  let reads = 0;
  const readProperty: MreEditablePropertyReader = async (_auth, realm, id) => {
    reads++;
    log.push('read');
    if (options.readFails?.includes(reads)) throw new MreUnavailableError('down');
    return realm === REALM && id === mre?.mrePropertyId ? { ...mre, address: { ...mre.address } } : undefined;
  };
  const writeProperty: MrePropertyWriter = async (_auth, _realm, _id, write) => {
    log.push(`write ${JSON.stringify(write)}`);
    const mode = options.write ?? 'APPLY';
    if (mode === 'REFUSE_UNAPPLIED') return { kind: 'REFUSED', status: 500 };
    if (mode === 'NO_ANSWER_UNAPPLIED') return { kind: 'NO_ANSWER' };
    if (mre !== undefined) mre = { ...mre, ...write };
    if (mode === 'DROP') return { kind: 'NO_ANSWER' };
    if (mode === 'REFUSE') return { kind: 'REFUSED', status: 500 };
    return { kind: 'ANSWERED', property: { ...(mre as MreEditableProperty) } };
  };
  const store: MrePropertyAmendStore = {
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
  const deps = { store, readProperty, writeProperty, fingerprinter: fp, now: () => new Date('2027-01-01T00:00:00Z') };
  return {
    log,
    records,
    rows,
    deps,
    amend: amendMreProperty(deps),
    get: getMreProperty(deps),
    mre: () => mre,
    setMre: (next: MreEditableProperty | undefined) => {
      mre = next;
    },
  };
}

const input = (w: ReturnType<typeof world>, amendment: Parameters<ReturnType<typeof amendMreProperty>>[0]['amendment'], ifMatch?: string[], key = 'k-1') =>
  ({ principal, authorizationHeader: 'Bearer t', mrePropertyId: ID, idempotencyKey: key, ifMatch: ifMatch ?? [], amendment }) as const;

async function tagOf(w: ReturnType<typeof world>): Promise<string> {
  return (await w.get({ principal, authorizationHeader: 'Bearer t', mrePropertyId: ID })).etag;
}

describe('GET (rule 4)', () => {
  it('answers the state and its tag; a property not in the Realm is not found', async () => {
    const w = world();
    const got = await w.get({ principal, authorizationHeader: 'Bearer t', mrePropertyId: ID });
    expect(got.state).toEqual(initial);
    expect(got.etag).toMatch(/^mp-[0-9a-f]{32}$/);
    await expect(w.get({ principal: { ...principal, mreRealmId: 'realm-b' }, authorizationHeader: 'Bearer t', mrePropertyId: ID })).rejects.toBeInstanceOf(
      MrePropertyNotFoundError,
    );
  });
});

describe('amend (rule 5)', () => {
  it('runs peek → read → write → record, writes only the changed fields, and records the change and the cache step', async () => {
    const w = world();
    const tag = await tagOf(w);
    w.log.length = 0;
    const result = await w.amend(input(w, { type: 'house', name: 'Wohnung A' }, [tag]));
    expect(w.log).toEqual(['peek', 'read', 'write {"type":"house"}', 'record']);
    expect(result.state.type).toBe('house');
    expect(result.etag).not.toBe(tag);
    expect(result.replayed).toBe(false);
    const [record] = w.records;
    expect(record?.change).toEqual({ fields: ['type'], typeBefore: 'apartment', typeAfter: 'house' });
    expect(record?.observation).toMatchObject({ kind: 'FOUND', displayName: 'Wohnung A', observedAt: new Date('2027-01-01T00:00:00Z') });
    expect(record?.actor).toEqual({ actorType: 'USER', actorId: 'anna@example.com' });
  });

  it('a replay with the same key and body answers the recorded result without an MRE call', async () => {
    const w = world();
    const first = await w.amend(input(w, { type: 'house' }, [await tagOf(w)]));
    w.log.length = 0;
    w.setMre({ ...initial, type: 'office' });
    const again = await w.amend(input(w, { type: 'house' }, ['mp-00000000000000000000000000000000']));
    expect(w.log).toEqual(['peek']);
    expect(again).toEqual({ ...first, replayed: true });
  });

  it('the same key with another body or another property is 409', async () => {
    const w = world();
    await w.amend(input(w, { type: 'house' }, [await tagOf(w)]));
    await expect(w.amend(input(w, { type: 'store' }))).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
    await expect(w.amend({ ...input(w, { type: 'house' }), mrePropertyId: '6512f0c2a1b2c3d4e5f60b02' })).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
  });

  it('If-Match that names another state is 412 with the current tag and state, and nothing is written', async () => {
    const w = world();
    const tag = await tagOf(w);
    w.setMre({ ...initial, name: 'Im MRE-Formular geändert' });
    const error = await w.amend(input(w, { type: 'house' }, [tag])).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MrePropertyChangedError);
    expect((error as MrePropertyChangedError).current.name).toBe('Im MRE-Formular geändert');
    expect((error as MrePropertyChangedError).currentETag).toBe(await tagOf(w));
    expect(w.log.filter((l) => l.startsWith('write'))).toEqual([]);
    expect(w.records).toEqual([]);
  });

  it('a weak tag, a version tag or no tag never matches', async () => {
    const w = world();
    for (const tags of [[], ['1'], ['mp-xyz']])
      await expect(w.amend(input(w, { type: 'house' }, tags, `k-${tags.length}`))).rejects.toBeInstanceOf(MrePropertyChangedError);
  });

  it('a no-op answers 200 with the state read, without a PATCH, whatever If-Match says', async () => {
    const w = world();
    const result = await w.amend(input(w, { type: 'apartment', surface: '70.00' }, ['mp-00000000000000000000000000000000']));
    expect(w.log).toEqual(['peek', 'read', 'record']);
    expect(result.state).toEqual(initial);
    // Nothing changed, so no AuditRecord; the cache step still applies the observation.
    expect(w.records[0]?.change).toBeUndefined();
  });

  it('a lost answer: the second read finds the values, so it is a success', async () => {
    const w = world({ write: 'DROP' });
    const result = await w.amend(input(w, { name: 'Neu' }, [await tagOf(w)]));
    expect(result.state.name).toBe('Neu');
    expect(w.log.slice(-3)).toEqual(['write {"name":"Neu"}', 'read', 'record']);
  });

  it('an error answer although MRE saved: the second read finds the values, a success', async () => {
    const w = world({ write: 'REFUSE' });
    expect((await w.amend(input(w, { name: 'Neu' }, [await tagOf(w)]))).state.name).toBe('Neu');
  });

  it('an error answer with the values absent is 503 MRE_WRITE_REFUSED and nothing is recorded; a retry runs again', async () => {
    const w = world({ write: 'REFUSE_UNAPPLIED' });
    const tag = await tagOf(w);
    await expect(w.amend(input(w, { name: 'Neu' }, [tag]))).rejects.toMatchObject({ reason: 'MRE_WRITE_REFUSED' });
    expect(w.records).toEqual([]);
    w.log.length = 0;
    await expect(w.amend(input(w, { name: 'Neu' }, [tag]))).rejects.toBeInstanceOf(MreWriteFailedError);
    expect(w.log[0]).toBe('peek');
    expect(w.log).toContain('write {"name":"Neu"}');
  });

  it('no answer with the values absent is 503 MRE_UNAVAILABLE; so is a second read MRE cannot answer', async () => {
    const w = world({ write: 'NO_ANSWER_UNAPPLIED' });
    await expect(w.amend(input(w, { name: 'Neu' }, [await tagOf(w)]))).rejects.toMatchObject({ reason: 'MRE_UNAVAILABLE' });
    const down = world({ write: 'DROP', readFails: [3] });
    await expect(down.amend(input(down, { name: 'Neu' }, [await tagOf(down)]))).rejects.toMatchObject({ reason: 'MRE_UNAVAILABLE' });
    expect(down.records).toEqual([]);
  });

  it('a crash between the PATCH and the record: the retry with the same key records success with one PATCH', async () => {
    const w = world();
    const tag = await tagOf(w);
    const crashing = amendMreProperty({
      ...w.deps,
      store: { ...w.deps.store, record: async () => Promise.reject(new Error('the process died')) },
    });
    await expect(crashing(input(w, { type: 'house' }, [tag]))).rejects.toThrow('the process died');
    const retry = await w.amend(input(w, { type: 'house' }, [tag]));
    expect(retry.state.type).toBe('house');
    expect(w.log.filter((l) => l.startsWith('write'))).toHaveLength(1);
    expect(w.rows.size).toBe(1);
  });

  it('a concurrent request with the same key that recorded first: its answer is this one’s', async () => {
    const w = world();
    const tag = await tagOf(w);
    const racing = amendMreProperty({
      ...w.deps,
      store: {
        peek: async () => undefined,
        record: async () => ({ kind: 'REPLAY', result: { state: { ...initial, type: 'house' }, etag: 'mp-11111111111111111111111111111111' } }),
      },
    });
    expect(await racing(input(w, { type: 'house' }, [tag]))).toMatchObject({ etag: 'mp-11111111111111111111111111111111', replayed: true });
  });

  it('a property not in the Realm’s list is not found before any write; MRE refusing the caller propagates', async () => {
    const w = world();
    w.setMre(undefined);
    await expect(w.amend(input(w, { name: 'X' }, ['mp-00000000000000000000000000000000']))).rejects.toBeInstanceOf(MrePropertyNotFoundError);
    const refused = amendMreProperty({
      ...w.deps,
      readProperty: async () => Promise.reject(new AccessError('FORBIDDEN', 'no')),
    });
    await expect(refused(input(w, { name: 'X' }))).rejects.toBeInstanceOf(AccessError);
    expect(w.log.filter((l) => l.startsWith('write'))).toEqual([]);
  });
});
