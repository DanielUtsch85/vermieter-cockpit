import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AUDIT_MARKER } from '../../domains/audit/index.js';
import { auditErasure, runAuditErasureCli } from './audit-erasure.js';
import { OTHER_REALM, REALM, databaseUrl, useAuditDatabase } from './audit-retention.test-support.js';

/**
 * VC-X-24 (api/audit.md §58U rule 8, as amended by Part 2 rule 6; betrieb.md §12): the erasure procedure. `--dry-run`,
 * the default, writes nothing (row count and checksum of `audit_record` equal) and lists both classes of every record
 * with their own due date and the Party's holds (edge case 6: a hold of a year without records too); `--apply` erases
 * the contact values of every record at once (edge case 3: a request in 2028 keeps the name), and the names only past
 * retention and not held, with `basis: "ERASURE_REQUEST"`; the Party of another Realm is not found; the command line and
 * `scripts/ops/audit-erasure.sh` default to the dry run (the script with a stub compose command, no container).
 * Synthetic data only.
 */
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'scripts', 'ops', 'audit-erasure.sh');
const M = AUDIT_MARKER;
/** The request in 2028 (edge case 3). */
const NOW_2028 = new Date('2028-06-01T10:00:00Z');

describe.skipIf(databaseUrl === undefined)('the erasure procedure (VC-X-24)', () => {
  const { ctx, person, amend, record, documenting, backdate, checksum, hold } = useAuditDatabase('audit_erasure_test');

  /**
   * A Party with a record past retention (2016: e-mail and name), a held one (2017: first name), and a recent one (2028:
   * phone and last name); holds on 2017 and on 2020 (no records), as of NOW_2028.
   */
  const requester = async (realm = REALM) => {
    const party = await person('Erika Antrag', realm);
    const old = await amend(party, { email: 'erika.neu@example.org', displayName: 'Erika Antrag Neu' }, realm);
    const held = await amend(party, { firstName: 'Erna' }, realm);
    const recent = await amend(party, { phone: '+49 30 0000005', lastName: 'Neumann' }, realm);
    await backdate([old], '2016-03-05T09:00:00Z');
    await backdate([held], '2017-03-05T09:00:00Z');
    await backdate([recent], '2028-01-10T10:00:00Z');
    const hold2017 = await hold(party, 2017, realm);
    const hold2020 = await hold(party, 2020, realm);
    return { party, old, held, recent, hold2017, hold2020 };
  };

  it('the dry run lists both classes of every AMENDED record with their own due date, and the holds; it writes nothing', async () => {
    const { party, old, held, recent, hold2017, hold2020 } = await requester();
    const before = await checksum();
    const outcome = await auditErasure(ctx.db, { mreRealmId: REALM, partyId: party, apply: false, now: NOW_2028 });
    if (outcome.kind !== 'LISTED') throw new Error(outcome.kind);
    expect([outcome.applied, outcome.erased]).toEqual([false, 0]);
    expect(outcome.records).toEqual([
      {
        auditRecordId: old,
        occurredAt: '2016-03-05T09:00:00.000Z',
        creationYear: 2016,
        contact: { paths: ['changes.email.from', 'changes.email.to'], dueFrom: '2018-03-05T09:00:00.000Z', erasedAt: null, state: 'DUE' },
        identity: { paths: ['changes.displayName.from', 'changes.displayName.to'], dueFrom: '2026-12-31', erasedAt: null, state: 'DUE' },
      },
      {
        auditRecordId: held,
        occurredAt: '2017-03-05T09:00:00.000Z',
        creationYear: 2017,
        contact: { paths: [], dueFrom: '2019-03-05T09:00:00.000Z', erasedAt: null, state: 'NO_PERSONAL_VALUE' },
        identity: { paths: ['changes.firstName.from', 'changes.firstName.to'], dueFrom: '2027-12-31', erasedAt: null, state: 'HELD' },
      },
      {
        auditRecordId: recent,
        occurredAt: '2028-01-10T10:00:00.000Z',
        creationYear: 2028,
        contact: { paths: ['changes.phone.from', 'changes.phone.to'], dueFrom: '2030-01-10T10:00:00.000Z', erasedAt: null, state: 'DUE' },
        identity: { paths: ['changes.lastName.from', 'changes.lastName.to'], dueFrom: '2038-12-31', erasedAt: null, state: 'WITHIN_RETENTION' },
      },
    ]);
    expect(outcome.holds.map((h) => [h.holdId, h.year, h.releasedAt, h.records])).toEqual([
      [hold2017, 2017, null, 1],
      [hold2020, 2020, null, 0],
    ]);
    expect(await checksum()).toEqual(before);
  });

  it('edge case 3: apply in 2028 erases every contact at once and keeps the recent and the held names; the old name goes', async () => {
    const { party, old, held, recent } = await requester();
    const keepHeld = await record(held);
    const outcome = await auditErasure(ctx.db, { mreRealmId: REALM, partyId: party, apply: true, now: NOW_2028 });
    if (outcome.kind !== 'LISTED') throw new Error(outcome.kind);
    expect([outcome.erased, outcome.records.map((r) => [r.contact.state, r.identity.state])]).toEqual([
      3,
      [
        ['ERASED_NOW', 'ERASED_NOW'],
        ['NO_PERSONAL_VALUE', 'HELD'],
        ['ERASED_NOW', 'WITHIN_RETENTION'],
      ],
    ]);
    expect((await record(old)).metadata).toEqual({ changes: { email: { from: M, to: M }, displayName: { from: M, to: M } } });
    expect(await record(held)).toEqual(keepHeld);
    const after = await record(recent);
    expect([after.metadata, after.contact_erased_at, after.identity_erased_at]).toEqual([
      { changes: { phone: { from: M, to: M }, lastName: { from: 'Beispiel', to: 'Neumann' } } },
      NOW_2028,
      null,
    ]);
    // dueSince: the instant the class became due, or the request's time when it erases earlier.
    const docs = (await documenting(party)).map((d) => [d.metadata.auditRecordId, d.metadata.class, d.metadata.basis, d.metadata.dueSince]);
    expect(docs).toHaveLength(3);
    expect(docs).toEqual(
      expect.arrayContaining([
        [old, 'CONTACT', 'ERASURE_REQUEST', '2018-03-05T09:00:00.000Z'],
        [recent, 'CONTACT', 'ERASURE_REQUEST', NOW_2028.toISOString()],
        [old, 'IDENTITY', 'ERASURE_REQUEST', '2026-12-31T23:00:00.000Z'],
      ]),
    );
    // A second apply finds it done and writes nothing.
    const before = await checksum();
    const again = await auditErasure(ctx.db, { mreRealmId: REALM, partyId: party, apply: true, now: NOW_2028 });
    expect(again.kind === 'LISTED' && [again.erased, again.records.map((r) => [r.contact.state, r.identity.state])]).toEqual([
      0,
      [
        ['ALREADY_ERASED', 'ALREADY_ERASED'],
        ['NO_PERSONAL_VALUE', 'HELD'],
        ['ALREADY_ERASED', 'WITHIN_RETENTION'],
      ],
    ]);
    expect(await checksum()).toEqual(before);
  });

  it('Realm isolation: the Party asked for under another Realm is not found and nothing is written', async () => {
    const { party } = await requester(OTHER_REALM);
    const before = await checksum();
    expect(await auditErasure(ctx.db, { mreRealmId: REALM, partyId: party, apply: true, now: NOW_2028 })).toEqual({ kind: 'PARTY_NOT_FOUND' });
    expect(await checksum()).toEqual(before);
    // Counter-check: under its own Realm it is found.
    expect((await auditErasure(ctx.db, { mreRealmId: OTHER_REALM, partyId: party, apply: false, now: NOW_2028 })).kind).toBe('LISTED');
    expect(await auditErasure(ctx.db, { mreRealmId: REALM, partyId: 'keine-uuid', apply: false, now: NOW_2028 })).toEqual({ kind: 'PARTY_NOT_FOUND' });
  });

  it('the command line: dry run by default, apply on request, ids and dates only; a wrong call is status 2', async () => {
    const { party, old, held, recent, hold2017, hold2020 } = await requester();
    const lines: string[] = [];
    const deps = { db: ctx.db, now: NOW_2028, out: (l: string) => lines.push(l), err: (l: string) => lines.push(`ERR ${l}`) };
    const before = await checksum();
    expect(await runAuditErasureCli([REALM, party], deps)).toBe(0);
    expect(await checksum()).toEqual(before);
    expect(lines.slice(0, 3)).toEqual([
      `${old} | 2016-03-05T09:00:00.000Z | Jahr 2016 | Kontakt: würde gelöscht (fällig ab 2018-03-05T09:00:00.000Z, gelöscht -, changes.email.from,changes.email.to) | Namen: würde gelöscht (fällig nach 2026-12-31, gelöscht -, changes.displayName.from,changes.displayName.to)`,
      `${held} | 2017-03-05T09:00:00.000Z | Jahr 2017 | Kontakt: ohne personenbezogenen Wert (fällig ab 2019-03-05T09:00:00.000Z, gelöscht -, -) | Namen: gesperrt, bleibt (fällig nach 2027-12-31, gelöscht -, changes.firstName.from,changes.firstName.to)`,
      `${recent} | 2028-01-10T10:00:00.000Z | Jahr 2028 | Kontakt: würde gelöscht (fällig ab 2030-01-10T10:00:00.000Z, gelöscht -, changes.phone.from,changes.phone.to) | Namen: innerhalb der Aufbewahrung, bleibt (fällig nach 2038-12-31, gelöscht -, changes.lastName.from,changes.lastName.to)`,
    ]);
    expect(lines.slice(3, 5).map((l) => l.replace(/gesetzt [^ ]+/, 'gesetzt T'))).toEqual([
      `Sperre ${hold2017} | Jahr 2017 | gesetzt T | aufgehoben - | 1 Datensatz/Datensätze`,
      `Sperre ${hold2020} | Jahr 2020 | gesetzt T | aufgehoben - | 0 Datensatz/Datensätze`,
    ]);
    expect(lines[5]).toBe(
      'Probelauf (nichts geschrieben): 3 Datensatz/Datensätze, 0 Wertegruppe(n) jetzt gelöscht, 2 mit Namen innerhalb der Aufbewahrung oder gesperrt (Aufbewahrung längstens bis 2038-12-31), 2 Sperre(n) aktiv',
    );
    expect(lines).toHaveLength(6);
    expect(lines.join('\n')).not.toMatch(/example\.org|\+49|Erika|Erna|Neumann|synthetisch/);
    lines.length = 0;
    expect(await runAuditErasureCli([REALM, party, '--apply'], deps)).toBe(0);
    expect(lines.at(-1)).toBe(
      'angewendet: 3 Datensatz/Datensätze, 3 Wertegruppe(n) jetzt gelöscht, 2 mit Namen innerhalb der Aufbewahrung oder gesperrt (Aufbewahrung längstens bis 2038-12-31), 2 Sperre(n) aktiv',
    );
    lines.length = 0;
    expect(await runAuditErasureCli([REALM], deps)).toBe(2);
    expect(await runAuditErasureCli([REALM, party, '--force'], deps)).toBe(2);
    expect(await runAuditErasureCli([OTHER_REALM, party], deps)).toBe(1);
    expect(lines).toEqual([
      'ERR Aufruf: audit-erasure <mreRealmId> <partyId> [--dry-run|--apply]',
      'ERR Aufruf: audit-erasure <mreRealmId> <partyId> [--dry-run|--apply]',
      `ERR Partei ${party} im Realm ${OTHER_REALM} nicht gefunden`,
    ]);
  });
});

describe('scripts/ops/audit-erasure.sh', () => {
  const PARTY = '0c000000-0000-4000-8000-000000000001';
  /** The script with `echo` as compose command: what it would run in the container. */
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

  it('defaults to the dry run and passes apply only when asked', () => {
    expect(call(REALM, PARTY)).toEqual({ status: 0, out: `exec -T de-backend node dist/audit-erasure.js ${REALM} ${PARTY} --dry-run` });
    expect(call(REALM, PARTY, '--apply')).toEqual({ status: 0, out: `exec -T de-backend node dist/audit-erasure.js ${REALM} ${PARTY} --apply` });
  });

  it('refuses a wrong call before it reaches the container', () => {
    expect(call(REALM).status).toBe(2);
    expect(call(REALM, PARTY, '--force').status).toBe(2);
    expect(call('kein-realm', PARTY)).toEqual({ status: 2, out: 'mreRealmId ist keine MRE-Objekt-Id (24 Hex-Zeichen): kein-realm' });
    expect(call(REALM, 'keine-uuid')).toEqual({ status: 2, out: 'partyId ist keine UUID: keine-uuid' });
  });
});
