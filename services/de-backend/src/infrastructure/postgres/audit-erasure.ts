import type { Kysely } from 'kysely';
import {
  AUDIT_PSEUDONYMISABLE_ACTION,
  auditContactDueFrom,
  auditRetentionEndsOn,
  berlinYear,
  eraseAuditMetadata,
  isAuditRecordDue,
  type AuditValueClass,
} from '../../domains/audit/index.js';
import { eraseAuditRecordClass } from './audit-retention.js';
import type { Database } from './schema.js';

/**
 * VC-X-24 (api/audit.md §58U rule 8, as amended by Part 2, rule 6; docs/development/betrieb.md §12 „Löschung auf
 * Antrag“): the operator's procedure for a deletion request (Art. 17 DSGVO) against the history of one Party, run by
 * `scripts/ops/audit-erasure.sh` through `dist/audit-erasure.js` inside the de-backend container. Read-only by default
 * (`--dry-run`): it lists every `AMENDED` record of the Party with its creation year and, per class, the paths, the due
 * date and the state, and the Party's holds. `--apply` erases, by the job's own write (`basis: "ERASURE_REQUEST"`):
 * - the contact values (e-mail, phone) of every record at once, whatever their age;
 * - the names and the registration number only where the ten years have ended and no unreleased hold covers the
 *   record's creation year; otherwise they are listed and kept (§ 147 AO, Art. 17 Abs. 3 lit. b, Art. 18 DSGVO).
 * The Realm is derived from the Party's row (`party.mre_realm_id`; `audit_record` has none): a Party of another Realm is
 * not found. The request itself is filed outside the repository and the database.
 */
export type ErasureState = 'WITHIN_RETENTION' | 'HELD' | 'DUE' | 'ERASED_NOW' | 'ALREADY_ERASED' | 'NO_PERSONAL_VALUE';

export interface ErasureClass {
  readonly paths: readonly string[];
  /** CONTACT: the instant two years after the change; IDENTITY: the last day of retention, `31.12.(Y + 10)`. */
  readonly dueFrom: string;
  readonly erasedAt: string | null;
  readonly state: ErasureState;
}

export interface ErasureRecord {
  readonly auditRecordId: string;
  readonly occurredAt: string;
  readonly creationYear: number;
  readonly contact: ErasureClass;
  readonly identity: ErasureClass;
}

export interface ErasureHold {
  readonly holdId: string;
  readonly year: number;
  readonly createdAt: string;
  readonly releasedAt: string | null;
  /** The Party's `AMENDED` records of that creation year. */
  readonly records: number;
}

export type ErasureOutcome =
  | { readonly kind: 'PARTY_NOT_FOUND' }
  | {
      readonly kind: 'LISTED';
      readonly applied: boolean;
      readonly records: readonly ErasureRecord[];
      readonly holds: readonly ErasureHold[];
      /** The value sets erased now: one per record and class. */
      readonly erased: number;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REALM = /^[0-9a-f]{24}$/;

export async function auditErasure(
  db: Kysely<Database>,
  request: { readonly mreRealmId: string; readonly partyId: string; readonly apply: boolean; readonly now: Date },
): Promise<ErasureOutcome> {
  if (!UUID.test(request.partyId) || !REALM.test(request.mreRealmId)) return { kind: 'PARTY_NOT_FOUND' };
  return db.transaction().execute(async (trx): Promise<ErasureOutcome> => {
    const party = await trx
      .selectFrom('party')
      .select('id')
      .where('id', '=', request.partyId)
      .where('mre_realm_id', '=', request.mreRealmId)
      .executeTakeFirst();
    if (party === undefined) return { kind: 'PARTY_NOT_FOUND' };
    const holdRows = await trx
      .selectFrom('audit_retention_hold')
      .select(['id', 'year', 'created_at', 'released_at'])
      .where('party_id', '=', party.id)
      .where('mre_realm_id', '=', request.mreRealmId)
      .orderBy('year')
      .orderBy('created_at')
      .execute();
    const heldYears = new Set(holdRows.filter((h) => h.released_at === null).map((h) => h.year));
    const query = trx
      .selectFrom('audit_record')
      .select(['id', 'entity_type', 'entity_id', 'occurred_at', 'metadata', 'contact_erased_at', 'identity_erased_at'])
      .where('entity_type', '=', 'Party')
      .where('entity_id', '=', party.id)
      .where('action', '=', AUDIT_PSEUDONYMISABLE_ACTION)
      .orderBy('occurred_at')
      .orderBy('id');
    const rows = await (request.apply ? query.forUpdate() : query).execute();
    const records: ErasureRecord[] = [];
    let erased = 0;
    for (const stored of rows) {
      // The metadata as written so far in this transaction: the identity write follows the contact write of the same row.
      let row = stored;
      const year = berlinYear(row.occurred_at);
      const classOf = async (valueClass: AuditValueClass): Promise<ErasureClass> => {
        const erasedAt = valueClass === 'CONTACT' ? row.contact_erased_at : row.identity_erased_at;
        const dueFrom = valueClass === 'CONTACT' ? auditContactDueFrom(row.occurred_at).toISOString() : auditRetentionEndsOn(row.occurred_at);
        const paths = eraseAuditMetadata(row.entity_type, valueClass, row.metadata)?.paths ?? [];
        const base = { dueFrom, erasedAt: erasedAt === null ? null : erasedAt.toISOString() };
        if (erasedAt !== null) return { ...base, paths, state: 'ALREADY_ERASED' };
        if (paths.length === 0) return { ...base, paths, state: 'NO_PERSONAL_VALUE' };
        if (valueClass === 'IDENTITY' && !isAuditRecordDue(row.occurred_at, request.now)) return { ...base, paths, state: 'WITHIN_RETENTION' };
        if (valueClass === 'IDENTITY' && heldYears.has(year)) return { ...base, paths, state: 'HELD' };
        if (!request.apply) return { ...base, paths, state: 'DUE' };
        const replaced = await eraseAuditRecordClass(trx, row, valueClass, request.now, 'ERASURE_REQUEST');
        if (replaced === undefined) return { ...base, paths, state: 'ALREADY_ERASED' };
        row = { ...row, metadata: replaced.metadata };
        erased += 1;
        return { paths: replaced.paths, dueFrom, erasedAt: request.now.toISOString(), state: 'ERASED_NOW' };
      };
      // Contact first: an identity write never precedes the contact write of the same record (as the job).
      const contact = await classOf('CONTACT');
      const identity = await classOf('IDENTITY');
      records.push({ auditRecordId: row.id, occurredAt: row.occurred_at.toISOString(), creationYear: year, contact, identity });
    }
    const holds = holdRows.map((h) => ({
      holdId: h.id,
      year: h.year,
      createdAt: h.created_at.toISOString(),
      releasedAt: h.released_at === null ? null : h.released_at.toISOString(),
      records: records.filter((r) => r.creationYear === h.year).length,
    }));
    return { kind: 'LISTED', applied: request.apply, records, holds, erased };
  });
}

const STATE_TEXT: Record<ErasureState, string> = {
  WITHIN_RETENTION: 'innerhalb der Aufbewahrung, bleibt',
  HELD: 'gesperrt, bleibt',
  DUE: 'würde gelöscht',
  ERASED_NOW: 'jetzt gelöscht',
  ALREADY_ERASED: 'schon gelöscht',
  NO_PERSONAL_VALUE: 'ohne personenbezogenen Wert',
};

const classLine = (label: string, due: string, c: ErasureClass) =>
  `${label} ${STATE_TEXT[c.state]} (fällig ${due} ${c.dueFrom}, gelöscht ${c.erasedAt ?? '-'}, ${c.paths.length === 0 ? '-' : c.paths.join(',')})`;

/**
 * The command line: `<mreRealmId> <partyId> [--dry-run|--apply]`, `--dry-run` by default. Writes one line per record, one
 * per hold and a summary; answers the exit status (0 listed, 1 Party not found, 2 wrong call). Ids and dates only, no
 * value and no reason of a hold.
 */
export async function runAuditErasureCli(
  argv: readonly string[],
  deps: { readonly db: Kysely<Database>; readonly now: Date; readonly out: (line: string) => void; readonly err: (line: string) => void },
): Promise<number> {
  const [mreRealmId, partyId, mode = '--dry-run', ...rest] = argv;
  if (mreRealmId === undefined || partyId === undefined || rest.length > 0 || (mode !== '--dry-run' && mode !== '--apply')) {
    deps.err('Aufruf: audit-erasure <mreRealmId> <partyId> [--dry-run|--apply]');
    return 2;
  }
  const outcome = await auditErasure(deps.db, { mreRealmId, partyId, apply: mode === '--apply', now: deps.now });
  if (outcome.kind === 'PARTY_NOT_FOUND') {
    deps.err(`Partei ${partyId} im Realm ${mreRealmId} nicht gefunden`);
    return 1;
  }
  for (const r of outcome.records) {
    deps.out(
      [r.auditRecordId, r.occurredAt, `Jahr ${r.creationYear}`, classLine('Kontakt:', 'ab', r.contact), classLine('Namen:', 'nach', r.identity)].join(' | '),
    );
  }
  for (const h of outcome.holds) {
    deps.out(`Sperre ${h.holdId} | Jahr ${h.year} | gesetzt ${h.createdAt} | aufgehoben ${h.releasedAt ?? '-'} | ${h.records} Datensatz/Datensätze`);
  }
  const kept = outcome.records.filter((r) => r.identity.state === 'WITHIN_RETENTION' || r.identity.state === 'HELD');
  const latest = kept
    .filter((r) => r.identity.state === 'WITHIN_RETENTION')
    .map((r) => r.identity.dueFrom)
    .sort()
    .at(-1);
  deps.out(
    `${outcome.applied ? 'angewendet' : 'Probelauf (nichts geschrieben)'}: ${outcome.records.length} Datensatz/Datensätze, ` +
      `${outcome.erased} Wertegruppe(n) jetzt gelöscht, ${kept.length} mit Namen innerhalb der Aufbewahrung oder gesperrt` +
      (latest === undefined ? '' : ` (Aufbewahrung längstens bis ${latest})`) +
      `, ${outcome.holds.filter((h) => h.releasedAt === null).length} Sperre(n) aktiv`,
  );
  return 0;
}
