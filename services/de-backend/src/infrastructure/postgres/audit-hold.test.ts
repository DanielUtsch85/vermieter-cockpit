import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auditHold, runAuditHoldCli } from './audit-hold.js';
import { OTHER_REALM, REALM, databaseUrl, useAuditDatabase } from './audit-retention.test-support.js';

/**
 * VC-X-24 Part 2 (api/audit.md §58U Amendment of 2026-12-27 rule 5, edge cases 6 and 7; betrieb.md §12): the project
 * owner's hold. Set writes the row and `AUDIT_HOLD_SET` (hold id, year, reason) on the Party; release sets `released_at`
 * once and writes `AUDIT_HOLD_RELEASED`; a second set of the same (Party, year) and a release without a hold write
 * nothing; a year without records may be held; a Party of another Realm is not found and nothing is written; the command
 * line and `scripts/ops/audit-hold.sh` refuse a wrong call before the database (the script with a stub compose command, no
 * container). Synthetic data only.
 */
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'scripts', 'ops', 'audit-hold.sh');
const T1 = new Date('2037-02-01T10:00:00Z');
const T2 = new Date('2037-03-01T10:00:00Z');

describe.skipIf(databaseUrl === undefined)('the hold procedure (VC-X-24 Part 2)', () => {
  const { ctx, person, checksum } = useAuditDatabase('audit_hold_test');
  const holdsOf = async (party: string) =>
    (
      await ctx.pool.query(`SELECT id, mre_realm_id, year, reason, created_at, released_at FROM audit_retention_hold WHERE party_id = $1 ORDER BY created_at`, [
        party,
      ])
    ).rows;
  const recordsOf = async (party: string) =>
    (
      await ctx.pool.query(
        `SELECT action, occurred_at, actor_type, actor_id, previous_version, new_version, metadata FROM audit_record WHERE entity_id = $1 AND action LIKE 'AUDIT_HOLD_%' ORDER BY occurred_at`,
        [party],
      )
    ).rows;

  it('set, then release: the row and one AuditRecord each on the Party; a set again after release is a new hold', async () => {
    const party = await person('Erika Sperre');
    const set = await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2027, set: 'Festsetzungsfrist 2027 offen', now: T1 });
    if (set.kind !== 'SET') throw new Error(set.kind);
    expect(await holdsOf(party)).toEqual([
      { id: set.holdId, mre_realm_id: REALM, year: 2027, reason: 'Festsetzungsfrist 2027 offen', created_at: T1, released_at: null },
    ]);
    const released = await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2027, release: true, now: T2 });
    expect(released).toEqual({ kind: 'RELEASED', holdId: set.holdId });
    expect((await holdsOf(party))[0].released_at).toEqual(T2);
    const system = { actor_type: 'SYSTEM', actor_id: 'audit-hold', previous_version: null, new_version: null };
    expect(await recordsOf(party)).toEqual([
      { action: 'AUDIT_HOLD_SET', occurred_at: T1, ...system, metadata: { holdId: set.holdId, year: 2027, reason: 'Festsetzungsfrist 2027 offen' } },
      { action: 'AUDIT_HOLD_RELEASED', occurred_at: T2, ...system, metadata: { holdId: set.holdId, year: 2027 } },
    ]);
    const again = await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2027, set: 'erneut offen', now: new Date('2037-04-01T00:00:00Z') });
    expect(again.kind === 'SET' && again.holdId !== set.holdId).toBe(true);
    expect((await holdsOf(party)).map((h) => h.released_at === null)).toEqual([false, true]);
  });

  it('a second set of the same year and a release without a hold write nothing', async () => {
    const party = await person('Erika Doppelt');
    const set = await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2028, set: 'Frist offen', now: T1 });
    const before = await checksum();
    expect(await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2028, set: 'nochmal', now: T2 })).toEqual({
      kind: 'ALREADY_HELD',
      holdId: set.kind === 'SET' ? set.holdId : '',
    });
    expect(await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2029, release: true, now: T2 })).toEqual({ kind: 'NOT_HELD' });
    expect(await checksum()).toEqual(before);
    expect(await holdsOf(party)).toHaveLength(1);
  });

  it('edge case 6: a hold for a year without records is allowed', async () => {
    const party = await person('Erika Ohne');
    expect((await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2031, set: 'Frist offen', now: T1 })).kind).toBe('SET');
  });

  it('edge case 7: a hold on another Realm s Party is refused and nothing is written; counter-check in its own Realm', async () => {
    const party = await person('Erika Fremd', OTHER_REALM);
    const before = await checksum();
    expect(await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2027, set: 'Frist offen', now: T1 })).toEqual({ kind: 'PARTY_NOT_FOUND' });
    expect(await auditHold(ctx.db, { mreRealmId: REALM, partyId: party, year: 2027, release: true, now: T1 })).toEqual({ kind: 'PARTY_NOT_FOUND' });
    expect(await auditHold(ctx.db, { mreRealmId: REALM, partyId: 'keine-uuid', year: 2027, set: 'x', now: T1 })).toEqual({ kind: 'PARTY_NOT_FOUND' });
    expect(await checksum()).toEqual(before);
    expect(await holdsOf(party)).toEqual([]);
    expect((await auditHold(ctx.db, { mreRealmId: OTHER_REALM, partyId: party, year: 2027, set: 'Frist offen', now: T1 })).kind).toBe('SET');
  });

  it('the command line: set and release with ids and the year only; wrong calls are status 2, not found or not held status 1', async () => {
    const party = await person('Erika Zeile');
    const lines: string[] = [];
    const deps = { db: ctx.db, now: T1, out: (l: string) => lines.push(l), err: (l: string) => lines.push(`ERR ${l}`) };
    expect(await runAuditHoldCli([REALM, party, '2027', '--set', 'Frist 2027 offen'], deps)).toBe(0);
    const holdId = (await holdsOf(party))[0].id as string;
    expect(await runAuditHoldCli([REALM, party, '2027', '--set', 'Frist 2027 offen'], deps)).toBe(1);
    expect(await runAuditHoldCli([REALM, party, '2027', '--release'], { ...deps, now: T2 })).toBe(0);
    expect(await runAuditHoldCli([REALM, party, '2027', '--release'], { ...deps, now: T2 })).toBe(1);
    expect(await runAuditHoldCli([OTHER_REALM, party, '2027', '--release'], deps)).toBe(1);
    expect(lines).toEqual([
      `Sperre ${holdId} gesetzt: Partei ${party}, Jahr 2027`,
      `ERR Jahr 2027 der Partei ${party} ist schon gesperrt (Sperre ${holdId})`,
      `Sperre ${holdId} aufgehoben: Partei ${party}, Jahr 2027; der nächste Lauf löscht, was fällig ist`,
      `ERR Jahr 2027 der Partei ${party} ist nicht gesperrt`,
      `ERR Partei ${party} im Realm ${OTHER_REALM} nicht gefunden`,
    ]);
    lines.length = 0;
    const before = await checksum();
    for (const argv of [
      [REALM, party, '1999', '--set', 'x'],
      [REALM, party, '2101', '--set', 'x'],
      [REALM, party, '27', '--set', 'x'],
      [REALM, party, '2027', '--set'],
      [REALM, party, '2027', '--set', '   '],
      [REALM, party, '2027', '--set', 'x'.repeat(501)],
      [REALM, party, '2027', '--release', 'x'],
      [REALM, party, '2027', '--drop'],
      [REALM, party, '2027'],
    ]) {
      expect([argv.slice(2).join(' ').slice(0, 20), await runAuditHoldCli(argv, deps)]).toEqual([argv.slice(2).join(' ').slice(0, 20), 2]);
    }
    expect(await checksum()).toEqual(before);
    expect(new Set(lines)).toEqual(new Set(['ERR Aufruf: audit-hold <mreRealmId> <partyId> <Jahr> --set "<Grund>" | --release']));
    // The bounds themselves are accepted.
    expect(await runAuditHoldCli([REALM, party, '2100', '--set', 'x'.repeat(500)], deps)).toBe(0);
    expect(await runAuditHoldCli([REALM, party, '2000', '--set', 'y'], deps)).toBe(0);
  });
});

describe('scripts/ops/audit-hold.sh', () => {
  const PARTY = '0c000000-0000-4000-8000-000000000001';
  const call = (...args: string[]) => {
    try {
      return {
        status: 0,
        out: execFileSync('bash', [SCRIPT, ...args], { env: { ...process.env, COMPOSE_CMD: 'echo' }, encoding: 'utf8', stdio: 'pipe' }).trim(),
      };
    } catch (error) {
      const e = error as { status: number; stderr: string };
      return { status: e.status, out: e.stderr.trim() };
    }
  };

  it('passes set and release to the container', () => {
    expect(call(REALM, PARTY, '2027', '--set', 'Frist offen')).toEqual({
      status: 0,
      out: `exec -T de-backend node dist/audit-hold.js ${REALM} ${PARTY} 2027 --set Frist offen`,
    });
    expect(call(REALM, PARTY, '2027', '--release')).toEqual({ status: 0, out: `exec -T de-backend node dist/audit-hold.js ${REALM} ${PARTY} 2027 --release` });
  });

  it('refuses a wrong call before it reaches the container', () => {
    expect(call(REALM, PARTY, '2027').status).toBe(2);
    expect(call(REALM, PARTY, '2027', '--set').status).toBe(2);
    expect(call(REALM, PARTY, '2027', '--set', ' ').status).toBe(2);
    expect(call(REALM, PARTY, '2027', '--release', 'x').status).toBe(2);
    expect(call(REALM, PARTY, '2027', '--drop').status).toBe(2);
    expect(call(REALM, PARTY, '1999', '--release')).toEqual({ status: 2, out: 'Jahr liegt nicht zwischen 2000 und 2100: 1999' });
    expect(call('kein-realm', PARTY, '2027', '--release')).toEqual({ status: 2, out: 'mreRealmId ist keine MRE-Objekt-Id (24 Hex-Zeichen): kein-realm' });
    expect(call(REALM, 'keine-uuid', '2027', '--release')).toEqual({ status: 2, out: 'partyId ist keine UUID: keine-uuid' });
  });
});
