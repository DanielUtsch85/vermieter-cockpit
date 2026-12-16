import { describe, expect, it } from 'vitest';
import type { MreLeaseDriftCheckOutcome, MreLeaseDriftStore } from '../domains/rental-contract-reference/index.js';
import { canonicalJson, type Fingerprinter } from '../shared/index.js';
import { IdempotencyKeyConflictError } from './errors.js';
import { MreLeaseDriftNotFoundError, MreLeaseDriftSupersededError, checkMreLeaseDrift, listMreLeaseDrifts } from './mre-lease-drift.js';

/** The application side of the task „Mietplan in MRE prüfen“ (§37.13, decided 2026-12-16): the Realm, the fingerprint, the outcomes. */
const REALM = '64b0c0ffee00000000000017';
const ID = '6512f0c2a1b2c3d4e5f60a01';
const RECORD = '0b5e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4';
const principal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
const fingerprinter: Fingerprinter = { sha256Hex: (text: string) => `sha(${text})` };
const drift = { mreRealmId: REALM, mreTenantId: ID, auditRecordId: RECORD, terms: ['2027010100'], driftAt: '2027-01-15T10:00:00.000Z' };
const result = { mreTenantId: ID, checkedAuditRecordId: RECORD, recorded: true };

function storeAnswering(outcome: MreLeaseDriftCheckOutcome) {
  const checks: Parameters<MreLeaseDriftStore['check']>[0][] = [];
  const lists: Parameters<MreLeaseDriftStore['list']>[] = [];
  const store: MreLeaseDriftStore = {
    list: async (...args) => {
      lists.push(args);
      return { items: [drift], total: 1 };
    },
    check: async (input) => {
      checks.push(input);
      return outcome;
    },
  };
  return { store, checks, lists };
}
const input = { principal, mreTenantId: ID, auditRecordId: RECORD, idempotencyKey: 'k-1' };

describe('the drift task (application)', () => {
  it('lists in the principal’s Realm only, with the Tenant when given', async () => {
    const { store, lists } = storeAnswering({ kind: 'NOT_FOUND' });
    await listMreLeaseDrifts(store)({ principal, page: 1, pageSize: 50 });
    await listMreLeaseDrifts(store)({ principal, mreTenantId: ID, page: 2, pageSize: 5 });
    expect(lists).toEqual([
      [REALM, { page: 1, pageSize: 50 }],
      [REALM, { mreTenantId: ID, page: 2, pageSize: 5 }],
    ]);
  });

  it('checks in the principal’s Realm, with the user as actor and the fingerprint of Tenant and record', async () => {
    const { store, checks } = storeAnswering({ kind: 'CHECKED', result });
    expect(await checkMreLeaseDrift(store, fingerprinter)(input)).toEqual({ result, replayed: false });
    expect(checks).toEqual([
      {
        mreRealmId: REALM,
        mreTenantId: ID,
        auditRecordId: RECORD,
        key: 'k-1',
        fingerprint: `sha(${canonicalJson({ mreTenantId: ID, auditRecordId: RECORD })})`,
        actor: { actorType: 'USER', actorId: 'anna@example.com' },
      },
    ]);
  });

  it('maps the replay, the key conflict, the unknown record and the newer drift', async () => {
    const run = (outcome: MreLeaseDriftCheckOutcome) => checkMreLeaseDrift(storeAnswering(outcome).store, fingerprinter)(input);
    expect(await run({ kind: 'REPLAY', result })).toEqual({ result, replayed: true });
    await expect(run({ kind: 'CONFLICT' })).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
    await expect(run({ kind: 'NOT_FOUND' })).rejects.toEqual(new MreLeaseDriftNotFoundError(RECORD));
    const superseded = await run({ kind: 'SUPERSEDED', current: drift }).catch((error: unknown) => error);
    expect(superseded).toBeInstanceOf(MreLeaseDriftSupersededError);
    expect((superseded as MreLeaseDriftSupersededError).current).toEqual(drift);
  });
});
