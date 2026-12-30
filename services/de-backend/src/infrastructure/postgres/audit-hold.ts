import type { Kysely } from 'kysely';
import { AUDIT_HOLD_RELEASED_ACTION, AUDIT_HOLD_SET_ACTION, AUDIT_HOLD_YEARS } from '../../domains/audit/index.js';
import { type AuditRecordLeftToTheDatabase } from './audit.js';
import { type EveryColumn } from './every-column.js';
import type { AuditRecordTable, AuditRetentionHoldTable, Database } from './schema.js';

/**
 * Columns the INSERT of a retention hold leaves to the database: the generated ones (`id`, `created_at`, which the hold
 * still sets to its `now`); and the one a later step writes: `released_at` (the release). Every other column must be
 * written, or the typecheck fails (`EveryColumn`, #629, VC-X-145).
 */
type HoldLeftToTheDatabase = 'id' | 'created_at' | 'released_at';

/**
 * VC-X-24 Part 2 (api/audit.md §58U Amendment of 2026-12-27 rule 5; Entscheidung des Projektinhabers, 2026-12-27,
 * Abend: „Sperre nur für Namen und Registernummer … Sperre nach Entstehungsjahr“): the project owner's hold on a Party's
 * creation year, set and released only by `scripts/ops/audit-hold.sh` through `dist/audit-hold.js` inside the
 * de-backend container. There is no route and no cockpit.
 *
 * While an unreleased hold exists for (Party, `Y`), the names and the registration number in that Party's `AMENDED`
 * records created in `Y` (Europe/Berlin) are not erased, by the job or by the procedure; the contact values are erased as
 * due regardless. Each hold writes an AuditRecord on the Party, `AUDIT_HOLD_SET` (hold id, year, reason) or
 * `AUDIT_HOLD_RELEASED` (hold id, year); the hold's own row stays (0091's guard: append and release only). The reason
 * carries no personal value, by instruction to the owner; the script prints ids and dates only. The Realm is the Party's:
 * a Party of another Realm is not found.
 */
export const AUDIT_HOLD_ACTOR = 'audit-hold';

export type HoldOutcome =
  | { readonly kind: 'PARTY_NOT_FOUND' }
  | { readonly kind: 'ALREADY_HELD'; readonly holdId: string }
  | { readonly kind: 'NOT_HELD' }
  | { readonly kind: 'SET'; readonly holdId: string }
  | { readonly kind: 'RELEASED'; readonly holdId: string };

export type HoldRequest =
  | { readonly mreRealmId: string; readonly partyId: string; readonly year: number; readonly set: string; readonly now: Date }
  | { readonly mreRealmId: string; readonly partyId: string; readonly year: number; readonly release: true; readonly now: Date };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REALM = /^[0-9a-f]{24}$/;

export async function auditHold(db: Kysely<Database>, request: HoldRequest): Promise<HoldOutcome> {
  if (!UUID.test(request.partyId) || !REALM.test(request.mreRealmId)) return { kind: 'PARTY_NOT_FOUND' };
  return db.transaction().execute(async (trx): Promise<HoldOutcome> => {
    const party = await trx
      .selectFrom('party')
      .select('id')
      .where('id', '=', request.partyId)
      .where('mre_realm_id', '=', request.mreRealmId)
      .forUpdate()
      .executeTakeFirst();
    if (party === undefined) return { kind: 'PARTY_NOT_FOUND' };
    const open = await trx
      .selectFrom('audit_retention_hold')
      .select('id')
      .where('party_id', '=', party.id)
      .where('year', '=', request.year)
      .where('released_at', 'is', null)
      .executeTakeFirst();
    if ('set' in request) {
      if (open !== undefined) return { kind: 'ALREADY_HELD', holdId: open.id };
      const created = await trx
        .insertInto('audit_retention_hold')
        .values({
          mre_realm_id: request.mreRealmId,
          party_id: party.id,
          year: request.year,
          reason: request.set,
          created_at: request.now,
        } satisfies EveryColumn<AuditRetentionHoldTable, HoldLeftToTheDatabase>)
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('audit_record')
        .values({
          entity_type: 'Party',
          entity_id: party.id,
          action: AUDIT_HOLD_SET_ACTION,
          occurred_at: request.now,
          actor_type: 'SYSTEM',
          actor_id: AUDIT_HOLD_ACTOR,
          previous_version: null,
          new_version: null,
          metadata: JSON.stringify({ holdId: created.id, year: request.year, reason: request.set }),
        } satisfies EveryColumn<AuditRecordTable, AuditRecordLeftToTheDatabase>)
        .execute();
      return { kind: 'SET', holdId: created.id };
    }
    if (open === undefined) return { kind: 'NOT_HELD' };
    await trx.updateTable('audit_retention_hold').set({ released_at: request.now }).where('id', '=', open.id).execute();
    await trx
      .insertInto('audit_record')
      .values({
        entity_type: 'Party',
        entity_id: party.id,
        action: AUDIT_HOLD_RELEASED_ACTION,
        occurred_at: request.now,
        actor_type: 'SYSTEM',
        actor_id: AUDIT_HOLD_ACTOR,
        previous_version: null,
        new_version: null,
        metadata: JSON.stringify({ holdId: open.id, year: request.year }),
      } satisfies EveryColumn<AuditRecordTable, AuditRecordLeftToTheDatabase>)
      .execute();
    return { kind: 'RELEASED', holdId: open.id };
  });
}

const USAGE = 'Aufruf: audit-hold <mreRealmId> <partyId> <Jahr> --set "<Grund>" | --release';

/**
 * The command line: `<mreRealmId> <partyId> <year> --set "<reason>" | --release`. Answers the exit status: 0 set or
 * released, 1 Party not found, already held or not held, 2 wrong call (a year outside 2000–2100, a reason empty or over
 * 500 characters). Prints ids and the year only.
 */
export async function runAuditHoldCli(
  argv: readonly string[],
  deps: { readonly db: Kysely<Database>; readonly now: Date; readonly out: (line: string) => void; readonly err: (line: string) => void },
): Promise<number> {
  const [mreRealmId, partyId, yearText, mode, reason, ...rest] = argv;
  const year = Number(yearText);
  const wrongYear = !/^[0-9]{4}$/.test(yearText ?? '') || year < AUDIT_HOLD_YEARS.min || year > AUDIT_HOLD_YEARS.max;
  const set = mode === '--set' && reason !== undefined && reason.trim() !== '' && [...reason].length <= 500 && rest.length === 0;
  const release = mode === '--release' && reason === undefined;
  if (mreRealmId === undefined || partyId === undefined || wrongYear || (!set && !release)) {
    deps.err(USAGE);
    return 2;
  }
  const outcome = await auditHold(
    deps.db,
    set ? { mreRealmId, partyId, year, set: reason, now: deps.now } : { mreRealmId, partyId, year, release: true, now: deps.now },
  );
  switch (outcome.kind) {
    case 'PARTY_NOT_FOUND':
      deps.err(`Partei ${partyId} im Realm ${mreRealmId} nicht gefunden`);
      return 1;
    case 'ALREADY_HELD':
      deps.err(`Jahr ${year} der Partei ${partyId} ist schon gesperrt (Sperre ${outcome.holdId})`);
      return 1;
    case 'NOT_HELD':
      deps.err(`Jahr ${year} der Partei ${partyId} ist nicht gesperrt`);
      return 1;
    case 'SET':
      deps.out(`Sperre ${outcome.holdId} gesetzt: Partei ${partyId}, Jahr ${year}`);
      return 0;
    case 'RELEASED':
      deps.out(`Sperre ${outcome.holdId} aufgehoben: Partei ${partyId}, Jahr ${year}; der nächste Lauf löscht, was fällig ist`);
      return 0;
  }
}
