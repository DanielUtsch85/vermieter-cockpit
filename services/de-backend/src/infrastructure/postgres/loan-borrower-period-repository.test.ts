import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Loan, NewLoan } from '../../domains/financing/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { createDatabase } from './database.js';
import { PostgresLoanBorrowerPeriodRepository } from './loan-borrower-period-repository.js';
import { PostgresLoanRepository } from './loan-repository.js';
import { migrateToLatest } from './migrate.js';
import { PostgresPartyRepository } from './party-repository.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-149 persistence (`financing.md` "Amendment of 2027-01-01: a dated history of a Loan's borrowers", rules 2–5 and
 * 9; Entscheidung des Projektinhabers, 2027-01-02, question 1): a change with its mirror, AuditRecord, idempotency and
 * `If-Match`; a void returning the mirror to the period before; the amend correcting the latest period only; the lock on
 * the Loan row serialising a change with a change, the amend and a void (READ COMMITTED sees the first, REPEATABLE READ
 * fails with 40001); `GET /loans?partyId=` finding a former borrower. Synthetic data.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000000a';
const OTHER_REALM = '64b0c0ffee0000000000000b';
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const day = (value: string) => value as BusinessDate;
const change = (validFrom: string, borrowerPartyIds: readonly string[], reason = 'Entlassung aus der Mithaft (synthetisch)') => ({
  validFrom: day(validFrom),
  borrowerPartyIds,
  reason,
});

async function waitUntil(condition: () => Promise<boolean>, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('condition not reached');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe.skipIf(databaseUrl === undefined)('PostgresLoanBorrowerPeriodRepository (VC-X-149)', () => {
  const schema = testSchemaName('loan_borrower_period_test');
  let pool: pg.Pool;
  let parties: PostgresPartyRepository;
  let loans: PostgresLoanRepository;
  let periods: PostgresLoanBorrowerPeriodRepository;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 10 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    const db = createDatabase(pool);
    parties = new PostgresPartyRepository(db);
    loans = new PostgresLoanRepository(db);
    periods = new PostgresLoanBorrowerPeriodRepository(db);
  });
  afterAll(async () => {
    await pool.end();
  });

  async function party(name: string, realm = REALM): Promise<string> {
    const outcome = await parties.create(
      {
        mreRealmId: realm,
        partyType: 'PERSON',
        displayName: name,
        firstName: null,
        lastName: null,
        legalName: null,
        registrationNumber: null,
        email: null,
        phone: null,
      },
      actor,
    );
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.party.id;
  }
  async function loan(lender: string, borrowers: string[], realm = REALM): Promise<Loan> {
    const input: NewLoan = {
      mreRealmId: realm,
      lenderPartyId: lender,
      borrowerPartyIds: borrowers,
      principalOriginal: Money.of('100000.00', 'EUR'),
      startDate: day('2024-03-01'),
      disbursementDate: day('2024-04-01'),
      maturityDate: null,
      contractNumber: null,
      acquisitionId: null,
      sourceReferences: [],
      notes: null,
    };
    const outcome = await loans.create(input, actor);
    if (outcome.kind !== 'CREATED') throw new Error(outcome.kind);
    return outcome.loan;
  }
  const mirrorOf = async (loanId: string) => (await loans.findById(loanId, REALM))?.borrowerPartyIds;
  const versionOf = async (loanId: string) => (await loans.findById(loanId, REALM))?.version;
  const history = async (loanId: string) =>
    ((await periods.list(loanId, REALM)) ?? []).map((p) => [p.status, p.validFrom, p.validUntil, p.borrowerPartyIds, p.version]);

  it('a change: the period, the mirror (Loan version + 1), its AuditRecord; replay and conflict; If-Match on the Loan; Realm isolation', async () => {
    const [bank, a, b] = [await party('Bank'), await party('A'), await party('B')];
    const l = await loan(bank, [a, b]);
    expect(await periods.create(l.id, REALM, change('2025-07-01', [a]), actor, [2])).toMatchObject({ kind: 'VERSION_CONFLICT', currentVersion: 1 });
    const key = { key: 'bc-1', fingerprint: 'f1' };
    const created = await periods.create(l.id, REALM, change('2025-07-01', [a]), actor, [1], key);
    if (created.kind !== 'CREATED') throw new Error(created.kind);
    expect(created.period).toMatchObject({ loanId: l.id, status: 'VALID', validFrom: '2025-07-01', validUntil: null, borrowerPartyIds: [a], version: 1 });
    expect(await periods.create(l.id, REALM, change('2025-07-01', [a]), actor, [1], key)).toEqual({ kind: 'REPLAYED', period: created.period });
    expect((await periods.create(l.id, REALM, change('2025-08-01', [a]), actor, undefined, { key: 'bc-1', fingerprint: 'f2' })).kind).toBe(
      'IDEMPOTENCY_CONFLICT',
    );
    expect([await mirrorOf(l.id), await versionOf(l.id)]).toEqual([[a], 2]);
    expect(await history(l.id)).toEqual([
      ['VALID', '2024-03-01', '2025-06-30', [a, b], 1],
      ['VALID', '2025-07-01', null, [a], 1],
    ]);
    const audit = (
      await pool.query(`SELECT action, new_version, metadata FROM audit_record WHERE entity_type = 'LoanBorrowerPeriod' AND entity_id = $1`, [
        created.period.id,
      ])
    ).rows;
    expect(audit).toEqual([
      {
        action: 'CREATED',
        new_version: 1,
        metadata: { loanId: l.id, validFrom: '2025-07-01', borrowerPartyIds: [a], reason: 'Entlassung aus der Mithaft (synthetisch)' },
      },
    ]);
    expect(await periods.create(l.id, OTHER_REALM, change('2026-01-01', [b]), actor)).toEqual({ kind: 'LOAN_NOT_FOUND' });
    expect(await periods.list(l.id, OTHER_REALM)).toBeUndefined();
  });

  it('the order after the Loan: NOT_APPENDED, UNCHANGED, then a new Party unknown, of another Realm, inactive', async () => {
    const [bank, a, b] = [await party('Bank'), await party('A'), await party('B')];
    const l = await loan(bank, [a, b]);
    const foreign = await party('Fremd', OTHER_REALM);
    const gone = await party('Inaktiv');
    await parties.deactivate(gone, REALM, 'verstorben', new Date(), actor);
    expect(await periods.create(l.id, REALM, change('2024-03-01', [foreign]), actor)).toEqual({
      kind: 'BORROWER_CHANGE_NOT_APPENDED',
      lastValidFrom: '2024-03-01',
    });
    expect(await periods.create(l.id, REALM, change('2025-07-01', [b, a]), actor)).toEqual({ kind: 'BORROWERS_UNCHANGED' });
    expect(await periods.create(l.id, REALM, change('2025-07-01', [a, foreign, gone]), actor)).toEqual({ kind: 'PARTY_NOT_FOUND', partyId: foreign });
    expect(await periods.create(l.id, REALM, change('2025-07-01', [a, gone]), actor)).toEqual({ kind: 'PARTY_INACTIVE', partyId: gone });
    expect(await versionOf(l.id)).toBe(1);
  });

  it('a void returns the mirror to the period before (If-Match on the period); not the last, the first, a VOID one a no-op', async () => {
    const [bank, a, b, c] = [await party('Bank'), await party('A'), await party('B'), await party('C')];
    const l = await loan(bank, [a, b]);
    const second = await periods.create(l.id, REALM, change('2025-07-01', [a]), actor);
    const third = await periods.create(l.id, REALM, change('2026-01-01', [a, c]), actor);
    if (second.kind !== 'CREATED' || third.kind !== 'CREATED') throw new Error('not created');
    const first = ((await periods.list(l.id, REALM)) ?? [])[0]?.id as string;
    const voidOf = (id: string, versions?: number[]) => periods.void(l.id, id, REALM, 'falsch erfasst', new Date(), actor, versions);
    expect(await voidOf(second.period.id)).toEqual({ kind: 'BORROWER_CHANGE_NOT_LAST', laterBorrowerPeriodId: third.period.id });
    expect(await voidOf(third.period.id, [2])).toMatchObject({ kind: 'VERSION_CONFLICT', currentVersion: 1 });
    expect(await voidOf(third.period.id, [1])).toMatchObject({ kind: 'VOIDED', changed: true, period: { status: 'VOID', version: 2 } });
    expect([await mirrorOf(l.id), await versionOf(l.id)]).toEqual([[a], 4]);
    expect(await voidOf(third.period.id)).toMatchObject({ kind: 'VOIDED', changed: false });
    expect(await voidOf(second.period.id)).toMatchObject({ kind: 'VOIDED', changed: true });
    expect(await mirrorOf(l.id)).toEqual([a, b]);
    expect(await voidOf(first)).toEqual({ kind: 'FIRST_BORROWER_PERIOD' });
    expect(await history(l.id)).toEqual([
      ['VALID', '2024-03-01', null, [a, b], 1],
      ['VOID', '2025-07-01', null, [a], 2],
      ['VOID', '2026-01-01', null, [a, c], 2],
    ]);
  });

  it('a void that would restore a borrower no longer ACTIVE is refused as PARTY_INACTIVE before any write; with the borrower ACTIVE, it voids', async () => {
    // Nach Vollmacht des Projektinhabers (AGENTS.md §33A, 2027-01-02). The Party is deactivated in SQL, as before
    // VC-X-167's guard (a Party in use is not deactivated through the repository).
    const [bank, a, b] = [await party('Bank'), await party('A'), await party('B')];
    const l = await loan(bank, [a, b]);
    const second = await periods.create(l.id, REALM, change('2025-07-01', [a]), actor);
    if (second.kind !== 'CREATED') throw new Error(second.kind);
    await pool.query(`UPDATE party SET status = 'INACTIVE', deactivated_at = now(), deactivation_reason = 'vor VC-X-167 (synthetisch)' WHERE id = $1`, [b]);
    const voidIt = (versions?: number[]) => periods.void(l.id, second.period.id, REALM, 'falsch erfasst', new Date(), actor, versions);
    // The refusals of rule 4 come first: a stale If-Match is still 412.
    expect(await voidIt([7])).toMatchObject({ kind: 'VERSION_CONFLICT', currentVersion: 1 });
    expect(await voidIt([1])).toEqual({ kind: 'PARTY_INACTIVE', partyId: b });
    expect([await mirrorOf(l.id), await versionOf(l.id)]).toEqual([[a], 2]);
    expect(await history(l.id)).toEqual([
      ['VALID', '2024-03-01', '2025-06-30', [a, b], 1],
      ['VALID', '2025-07-01', null, [a], 1],
    ]);
    const audits = await pool.query(`SELECT action FROM audit_record WHERE entity_type = 'LoanBorrowerPeriod' AND entity_id = $1`, [second.period.id]);
    expect(audits.rows).toEqual([{ action: 'CREATED' }]);
    // The counter-check: the same void on a twin Loan whose earlier borrower is still ACTIVE (INACTIVE is final, §19.1).
    const c = await party('C');
    const twin = await loan(bank, [a, c]);
    const twinChange = await periods.create(twin.id, REALM, change('2025-07-01', [a]), actor);
    if (twinChange.kind !== 'CREATED') throw new Error(twinChange.kind);
    expect(await periods.void(twin.id, twinChange.period.id, REALM, 'falsch erfasst', new Date(), actor, [1])).toMatchObject({
      kind: 'VOIDED',
      changed: true,
      period: { status: 'VOID', version: 2 },
    });
    expect(await mirrorOf(twin.id)).toEqual([a, c]);
  });

  it('rule 5 (question 1): the amend of the borrowers corrects the latest VALID period only; the lender of an earlier period refused', async () => {
    const [bank, a, b, c] = [await party('Bank'), await party('A'), await party('B'), await party('C')];
    const l = await loan(bank, [a, b]);
    await periods.create(l.id, REALM, change('2025-07-01', [a]), actor);
    const amended = await loans.amend(l.id, REALM, { borrowerPartyIds: [c] }, actor);
    expect(amended).toMatchObject({ kind: 'AMENDED', changed: true, loan: { borrowerPartyIds: [c] } });
    expect(await history(l.id)).toEqual([
      ['VALID', '2024-03-01', '2025-06-30', [a, b], 1],
      ['VALID', '2025-07-01', null, [c], 2],
    ]);
    // B borrowed until 2025-06-30: B cannot become the lender (edge case 6).
    expect(await loans.amend(l.id, REALM, { lenderPartyId: b }, actor)).toEqual({
      kind: 'REFUSED',
      refusal: { reason: 'LOAN_FIELDS_INVALID', details: { fields: [{ field: 'lenderPartyId', code: 'LENDER_IS_BORROWER' }] } },
    });
  });

  it('GET /loans?partyId= finds a former borrower (any VALID period), not one of a VOID change only', async () => {
    const [bank, a, b, c] = [await party('Bank'), await party('A'), await party('B'), await party('C')];
    const l = await loan(bank, [a, b]);
    await periods.create(l.id, REALM, change('2025-07-01', [a]), actor);
    const voided = await periods.create(l.id, REALM, change('2026-01-01', [a, c]), actor);
    if (voided.kind !== 'CREATED') throw new Error(voided.kind);
    await periods.void(l.id, voided.period.id, REALM, 'falsch erfasst', new Date(), actor);
    const found = async (partyId: string) => (await loans.list(REALM, { partyId }, { page: 1, pageSize: 50 })).items.map((x) => x.id);
    expect(await found(b)).toEqual([l.id]);
    expect(await found(a)).toEqual([l.id]);
    expect(await found(c)).toEqual([]);
    expect(await found(bank)).toEqual([l.id]);
  });

  it('concurrency: a change waits on the Loan row of another; READ COMMITTED then sees the first (NOT_APPENDED); an amend and a void wait too', async () => {
    const [bank, a, b, c] = [await party('Bank'), await party('A'), await party('B'), await party('C')];
    const l = await loan(bank, [a, b]);
    const holder = await pool.connect();
    const waiting = () =>
      waitUntil(
        async () => (await pool.query(`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND application_name = $1`, [schema])).rows.length > 0,
      );
    try {
      // A change in progress (the period and the mirror written, not committed).
      await holder.query('BEGIN');
      await holder.query(`SELECT id FROM loan WHERE id = $1 FOR UPDATE`, [l.id]);
      await holder.query(
        `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by) VALUES ($1, $2, 'VALID', '2025-07-01', ARRAY[$3]::uuid[], 'x', 'x')`,
        [REALM, l.id, a],
      );
      await holder.query(`UPDATE loan SET borrower_party_ids = ARRAY[$2]::uuid[], version = version + 1 WHERE id = $1`, [l.id, a]);
      const second = periods.create(l.id, REALM, change('2025-07-01', [c]), actor);
      const amend = loans.amend(l.id, REALM, { notes: 'Notiz' }, actor, [1]);
      await waiting();
      await holder.query('COMMIT');
      expect(await second).toEqual({ kind: 'BORROWER_CHANGE_NOT_APPENDED', lastValidFrom: '2025-07-01' });
      expect(await amend).toMatchObject({ kind: 'REFUSED', refusal: { reason: 'VERSION_CONFLICT', details: { currentVersion: 2 } } });

      // A void waits on a change in progress and then sees it: not the last.
      const latest = ((await periods.list(l.id, REALM)) ?? [])[1]?.id as string;
      await holder.query('BEGIN');
      await holder.query(`SELECT id FROM loan WHERE id = $1 FOR UPDATE`, [l.id]);
      await holder.query(
        `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by) VALUES ($1, $2, 'VALID', '2026-01-01', ARRAY[$3]::uuid[], 'x', 'x')`,
        [REALM, l.id, b],
      );
      await holder.query(`UPDATE loan SET borrower_party_ids = ARRAY[$2]::uuid[], version = version + 1 WHERE id = $1`, [l.id, b]);
      const voiding = periods.void(l.id, latest, REALM, 'falsch erfasst', new Date(), actor);
      await waiting();
      await holder.query('COMMIT');
      expect(await voiding).toMatchObject({ kind: 'BORROWER_CHANGE_NOT_LAST' });
    } finally {
      holder.release();
    }
  });

  it('concurrency: a REPEATABLE READ change whose snapshot predates a committed change fails with 40001 at the Loan row', async () => {
    const [bank, a, b] = [await party('Bank'), await party('A'), await party('B')];
    const l = await loan(bank, [a, b]);
    const stale = await pool.connect();
    try {
      await stale.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await stale.query(`SELECT count(*) FROM loan_borrower_period WHERE loan_id = $1`, [l.id]);
      expect((await periods.create(l.id, REALM, change('2025-07-01', [a]), actor)).kind).toBe('CREATED');
      const error = await stale
        .query(
          `INSERT INTO loan_borrower_period (mre_realm_id, loan_id, status, valid_from, borrower_party_ids, reason, created_by) VALUES ($1, $2, 'VALID', '2026-01-01', ARRAY[$3]::uuid[], 'x', 'x')`,
          [REALM, l.id, b],
        )
        .catch((e: { code: string }) => e.code);
      expect(error).toBe('40001');
    } finally {
      await stale.query('ROLLBACK');
      stale.release();
    }
    expect(await history(l.id)).toHaveLength(2);
  });
});
