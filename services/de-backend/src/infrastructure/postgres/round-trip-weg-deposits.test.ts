import pg from 'pg';
import { afterAll, beforeAll, describe, it } from 'vitest';
import type { Party } from '../../domains/party/index.js';
import type { DepositView } from '../../domains/security-deposit/index.js';
import {
  parseMea,
  type AssessmentView,
  type Mea,
  type NewAnnualStatement,
  type NewStatementCostLine,
  type PlanView,
  type StatementCostLine,
  type StatementView,
  type Weg,
  type WegMembership,
} from '../../domains/weg/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import { createDatabase } from './database.js';
import { PostgresFinancialAccountRepository } from './financial-account-repository.js';
import { migrateToLatest } from './migrate.js';
import { PostgresPartyRepository } from './party-repository.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';
import { PostgresSecurityDepositRepository } from './security-deposit-repository.js';
import { testSchemaName } from './test-schema.test-support.js';
import { PostgresWegAnnualStatementRepository } from './weg-annual-statement-repository.js';
import { PostgresWegEconomicPlanRepository } from './weg-economic-plan-repository.js';
import { PostgresWegRepository } from './weg-repository.js';
import { PostgresWegSpecialAssessmentRepository } from './weg-special-assessment-repository.js';
import { toStoredReserve } from './weg-statement-rows.js';

/**
 * VC-X-145, pre-go-live alternative, slice 2: the WEG tables and the security deposit (Anweisung des Projektinhabers,
 * 2026-12-26, C6 zu #629: „je Tabelle ein Test, der einen Datensatz mit allen Feldern schreibt und liest“). Each test
 * writes records through the table's repository so that every column holds a value in at least one of them, reads them
 * back through the repository and compares every column (round-trip.test-support.ts). All values are synthetic.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000145b';
const actor = { actorType: 'USER', actorId: 'roundtrip@example.com' } as const;
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const AT = new Date('2026-11-03T09:15:42.123Z');
const AS_OF = day('2026-12-31');

/** Columns the tables of this slice keep for bookkeeping or the audit only. */
const UPDATED_AT = { notRead: 'bookkeeping timestamp of the last write; not part of the domain object' } as const;
const CREATED_BY = { notRead: 'the creating actor; kept for the audit, not part of the domain object' } as const;
const VOIDED_BY = { notRead: 'the voiding actor; kept for the audit, not part of the domain object' } as const;
/** jsonb columns are compared with the domain value in its JSON form (Money as `{ amount, currency }`). */
const stored = (amount: string) => ({ amount, currency: 'EUR' });
const json = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown;

function expectOk<T extends { readonly kind: string }, K extends T['kind']>(outcome: T, kind: K): Extract<T, { kind: K }> {
  if (outcome.kind !== kind) throw new Error(`${kind} expected, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<T, { kind: K }>;
}
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}
const mea = (text: string): Mea => {
  const parsed = parseMea(text);
  if (!('mea' in parsed)) throw new Error(text);
  return parsed.mea;
};

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 2: WEG and security deposit', () => {
  const schema = testSchemaName('round_trip_weg_test');
  let pool: pg.Pool;
  let wegs: PostgresWegRepository;
  let counter = 0;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 5 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    wegs = new PostgresWegRepository(createDatabase(pool));
  }, 30_000);

  afterAll(async () => {
    await pool.end();
  });

  async function administrator(): Promise<Party> {
    const created = await new PostgresPartyRepository(createDatabase(pool)).create(
      {
        mreRealmId: REALM,
        partyType: 'ORGANIZATION',
        displayName: `Rundlauf Verwaltung ${++counter}`,
        firstName: null,
        lastName: null,
        legalName: 'Rundlauf Verwaltung GmbH',
        registrationNumber: null,
        email: null,
        phone: null,
      },
      actor,
    );
    return expectOk(created, 'CREATED').party;
  }

  async function unit(): Promise<string> {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5f90000n + BigInt(++counter)).toString(16).padStart(24, '0');
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
      [REALM, mrePropertyId],
    );
    return rows[0]!.id;
  }

  async function weg(notes: string | null = null): Promise<Weg> {
    const admin = await administrator();
    const created = await wegs.createWeg(
      { mreRealmId: REALM, displayName: `WEG Rundlauf ${++counter}`, administratorPartyId: admin.id, financialYearStartMonth: 1, notes },
      actor,
    );
    return expectOk(created, 'CREATED').weg;
  }

  async function membership(wegId: string, validUntil: string | null = null): Promise<WegMembership> {
    const created = await wegs.createMembership(
      {
        mreRealmId: REALM,
        wegId,
        propertyReferenceId: await unit(),
        mea: mea('125.5/10000'),
        validFrom: day('2024-01-01'),
        validUntil: validUntil === null ? null : day(validUntil),
        sourceReferences: ['Teilungserklärung S. 4 (synthetisch)'],
        notes: 'Rundlauf',
      },
      actor,
    );
    return expectOk(created, 'CREATED').membership;
  }

  it('weg: a WEG with administrator and notes, and a voided one, together set every column', async () => {
    const kept = await weg('Rundlauf-Notiz');
    const voided = await weg();
    expectOk(await wegs.voidWeg(voided.id, REALM, 'Rundlauf-Test', AT, actor), 'VOIDED');
    const read = async (id: string) => byId(defined(await wegs.findWeg(id, REALM), 'weg'));
    const map: ColumnMap<Weg> = {
      id: (w) => w.id,
      mre_realm_id: (w) => w.mreRealmId,
      status: (w) => w.status,
      display_name: (w) => w.displayName,
      administrator_party_id: (w) => w.administratorPartyId,
      financial_year_start_month: (w) => w.financialYearStartMonth,
      notes: (w) => w.notes,
      voided_at: (w) => w.voidedAt,
      voided_by: VOIDED_BY,
      void_reason: (w) => w.voidReason,
      created_at: (w) => w.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (w) => w.version,
    };
    await expectRoundTrip(pool, 'weg', map, [await read(kept.id), await read(voided.id)]);
  });

  it('weg_membership: an ended membership and a voided one together set every column', async () => {
    const w = await weg();
    const ended = await membership(w.id);
    expectOk(await wegs.endMembership(ended.id, REALM, day('2026-06-30'), actor), 'ENDED');
    const voided = await membership(w.id, '2025-12-31');
    expectOk(await wegs.voidMembership(voided.id, REALM, 'Rundlauf-Test', AT, actor), 'VOIDED');
    const read = async (id: string) => byId(defined(await wegs.findMembership(id, REALM), 'membership'));
    const map: ColumnMap<WegMembership> = {
      id: (m) => m.id,
      mre_realm_id: (m) => m.mreRealmId,
      weg_id: (m) => m.wegId,
      property_reference_id: (m) => m.propertyReferenceId,
      mea_numerator: (m) => m.mea.numerator,
      mea_denominator: (m) => m.mea.denominator,
      valid_from: (m) => m.validFrom,
      valid_until: (m) => m.validUntil,
      status: (m) => m.status,
      voided_at: (m) => m.voidedAt,
      voided_by: VOIDED_BY,
      void_reason: (m) => m.voidReason,
      source_references: (m) => m.sourceReferences,
      notes: (m) => m.notes,
      created_at: (m) => m.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (m) => m.version,
    };
    await expectRoundTrip(pool, 'weg_membership', map, [await read(ended.id), await read(voided.id)]);
  });

  it('weg_economic_plan: a voided plan with every optional figure sets every column', async () => {
    const plans = new PostgresWegEconomicPlanRepository(createDatabase(pool));
    const m = await membership((await weg()).id);
    const created = await plans.createPlan(
      {
        mreRealmId: REALM,
        membershipId: m.id,
        financialYear: 2026,
        effectiveFrom: day('2026-01-01'),
        resolutionDate: day('2025-11-20'),
        advanceDueDay: 3,
        monthlyHausgeld: eur('310.00'),
        monthlyReserveContribution: eur('45.00'),
        recoverableCosts: eur('1800.00'),
        nonRecoverableCosts: eur('1380.00'),
        income: eur('60.00'),
        annualReserveContribution: eur('540.00'),
        costLines: [
          {
            position: 1,
            description: 'Hausmeister',
            allocationKey: 'Miteigentumsanteile',
            totalAmount: eur('14400.00'),
            unitShare: eur('1800.00'),
            group: 'RECOVERABLE',
          },
          {
            position: 2,
            description: 'Verwaltung',
            allocationKey: 'Einheit',
            totalAmount: eur('11040.00'),
            unitShare: eur('1380.00'),
            group: 'NON_RECOVERABLE',
          },
        ],
        sourceReferences: ['Wirtschaftsplan 2026 (synthetisch)'],
        notes: 'Rundlauf',
      },
      actor,
    );
    const plan = expectOk(created, 'CREATED').plan;
    expectOk(await plans.voidPlan(plan.id, REALM, 'Rundlauf-Test', AT, actor), 'VOIDED');
    const map: ColumnMap<PlanView> = {
      id: (p) => p.id,
      mre_realm_id: (p) => p.mreRealmId,
      membership_id: (p) => p.membershipId,
      financial_year: (p) => p.financialYear,
      effective_from: (p) => p.effectiveFrom,
      resolution_date: (p) => p.resolutionDate,
      advance_due_day: (p) => p.advanceDueDay,
      monthly_hausgeld: (p) => p.monthlyHausgeld.amount,
      monthly_reserve_contribution: (p) => p.monthlyReserveContribution.amount,
      recoverable_costs: (p) => p.recoverableCosts.amount,
      non_recoverable_costs: (p) => p.nonRecoverableCosts.amount,
      income: (p) => p.income?.amount ?? null,
      annual_reserve_contribution: (p) => p.annualReserveContribution?.amount ?? null,
      currency: (p) => p.monthlyHausgeld.currency,
      cost_lines: (p) => json(p.costLines),
      status: (p) => p.status,
      voided_at: (p) => p.voidedAt,
      voided_by: VOIDED_BY,
      void_reason: (p) => p.voidReason,
      source_references: (p) => p.sourceReferences,
      notes: (p) => p.notes,
      created_at: (p) => p.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (p) => p.version,
    };
    // The fourth guard: the stored form of the jsonb column, written out (not taken from the repository).
    const costLines = [
      {
        position: 1,
        description: 'Hausmeister',
        allocationKey: 'Miteigentumsanteile',
        totalAmount: stored('14400.00'),
        unitShare: stored('1800.00'),
        group: 'RECOVERABLE',
      },
      {
        position: 2,
        description: 'Verwaltung',
        allocationKey: 'Einheit',
        totalAmount: stored('11040.00'),
        unitShare: stored('1380.00'),
        group: 'NON_RECOVERABLE',
      },
    ];
    await expectRoundTrip(pool, 'weg_economic_plan', map, [
      { ...byId(defined(await plans.findPlan(plan.id, REALM), 'plan')), jsonb: { cost_lines: costLines } },
    ]);
  });

  describe('Jahresabrechnung', () => {
    let statements: PostgresWegAnnualStatementRepository;
    let records: StatementView[];

    const line = (overrides: Partial<NewStatementCostLine> = {}): NewStatementCostLine => ({
      position: 1,
      account: 'Hausmeister',
      group: 'RECOVERABLE',
      allocationKey: 'Miteigentumsanteile',
      allocationTotal: '10000',
      allocationShare: '125.5',
      totalAmount: eur('8000.00'),
      unitShare: eur('100.40'),
      classification: null,
      ...overrides,
    });
    const content = (membershipId: string, overrides: Partial<NewAnnualStatement> = {}): NewAnnualStatement => ({
      mreRealmId: REALM,
      membershipId,
      financialYear: 2025,
      periodFrom: day('2025-01-01'),
      periodUntil: day('2025-12-31'),
      documentDate: day('2026-04-15'),
      resolutionDate: day('2026-05-20'),
      dueDate: day('2026-06-30'),
      supersedes: null,
      costLines: [
        line(),
        line({
          position: 2,
          account: 'Verwaltung',
          group: 'NON_RECOVERABLE',
          allocationKey: 'Einheit',
          allocationTotal: null,
          allocationShare: null,
          totalAmount: eur('1200.00'),
          unitShare: eur('60.00'),
          classification: 'NON_RECOVERABLE',
        }),
      ],
      recoverableSubtotal: eur('100.40'),
      nonRecoverableSubtotal: eur('60.00'),
      totalCosts: eur('160.40'),
      hausgeldRequested: eur('240.00'),
      hausgeldPaid: eur('240.00'),
      reserveRequested: eur('120.00'),
      reservePaid: eur('120.00'),
      settlementPeak: eur('-79.60'),
      settlementResult: eur('40.40'),
      reserve: {
        source: 'ANNUAL_STATEMENT',
        lines: [
          {
            position: 1,
            description: 'Erhaltungsrücklage',
            kind: 'CONTRIBUTION',
            opening: eur('10000.00'),
            addition: eur('4800.00'),
            withdrawal: null,
            closing: eur('14800.00'),
          },
          {
            position: 2,
            description: 'Entnahme Dach',
            kind: 'WITHDRAWAL',
            opening: null,
            addition: null,
            withdrawal: eur('500.00'),
            closing: null,
            date: day('2025-09-15'),
          },
        ],
        unitShareOpening: eur('125.50'),
        unitShareClosing: eur('179.45'),
      },
      sourceReferences: ['Einzelabrechnung 2025 (synthetisch)'],
      notes: 'Rundlauf',
      ...overrides,
    });

    beforeAll(async () => {
      statements = new PostgresWegAnnualStatementRepository(createDatabase(pool));
      const m = await membership((await weg()).id);
      const draft = async (overrides: Partial<NewAnnualStatement> = {}) =>
        expectOk(await statements.createStatement(content(m.id, overrides), actor), 'CREATED').statement;
      // An old statement superseded by a confirmed correction, and a voided draft of another year.
      const old = await draft();
      expectOk(await statements.confirmStatement(old.id, REALM, AT, actor), 'CONFIRMED');
      const correction = await draft({ supersedes: old.id, settlementPeak: eur('-80.00'), notes: 'Korrektur' });
      expectOk(await statements.confirmStatement(correction.id, REALM, AT, actor), 'CONFIRMED');
      const voided = await draft({ financialYear: 2024, periodFrom: day('2024-01-01'), periodUntil: day('2024-12-31') });
      expectOk(await statements.voidStatement(voided.id, REALM, 'Rundlauf-Test', AT, actor), 'VOIDED');
      records = await Promise.all([old.id, correction.id, voided.id].map(async (id) => defined(await statements.findStatement(id, REALM), 'statement')));
    }, 30_000);

    it('weg_annual_statement: a superseded, a superseding and a voided statement together set every column', async () => {
      const map: ColumnMap<StatementView> = {
        id: (s) => s.id,
        mre_realm_id: (s) => s.mreRealmId,
        membership_id: (s) => s.membershipId,
        financial_year: (s) => s.financialYear,
        period_from: (s) => s.periodFrom,
        period_until: (s) => s.periodUntil,
        document_date: (s) => s.documentDate,
        resolution_date: (s) => s.resolutionDate,
        due_date: (s) => s.dueDate,
        supersedes_id: (s) => s.supersedes,
        superseded_by_id: (s) => s.supersededBy,
        recoverable_subtotal: (s) => s.recoverableSubtotal.amount,
        non_recoverable_subtotal: (s) => s.nonRecoverableSubtotal.amount,
        total_costs: (s) => s.totalCosts.amount,
        hausgeld_requested: (s) => s.hausgeldRequested.amount,
        hausgeld_paid: (s) => s.hausgeldPaid.amount,
        reserve_requested: (s) => s.reserveRequested?.amount ?? null,
        reserve_paid: (s) => s.reservePaid?.amount ?? null,
        settlement_peak: (s) => s.settlementPeak.amount,
        settlement_result: (s) => s.settlementResult?.amount ?? null,
        currency: (s) => s.totalCosts.currency,
        reserve: (s) => (s.reserve === null ? null : json(toStoredReserve(s.reserve))),
        status: (s) => s.status,
        confirmed_at: (s) => s.confirmedAt,
        confirmed_by: { notRead: 'the confirming actor; kept for the audit, not part of the domain object' },
        voided_at: (s) => s.voidedAt,
        voided_by: VOIDED_BY,
        void_reason: (s) => s.voidReason,
        source_references: (s) => s.sourceReferences,
        notes: (s) => s.notes,
        created_at: (s) => s.createdAt,
        created_by: CREATED_BY,
        updated_at: UPDATED_AT,
        version: (s) => s.version,
      };
      // The fourth guard: the stored form of the jsonb column, written out (not taken from the repository).
      const reserve = {
        source: 'ANNUAL_STATEMENT',
        lines: [
          {
            position: 1,
            description: 'Erhaltungsrücklage',
            kind: 'CONTRIBUTION',
            opening: stored('10000.00'),
            addition: stored('4800.00'),
            withdrawal: null,
            closing: stored('14800.00'),
          },
          {
            position: 2,
            description: 'Entnahme Dach',
            kind: 'WITHDRAWAL',
            opening: null,
            addition: null,
            withdrawal: stored('500.00'),
            closing: null,
            date: '2025-09-15',
          },
        ],
        unitShareOpening: stored('125.50'),
        unitShareClosing: stored('179.45'),
      };
      await expectRoundTrip(
        pool,
        'weg_annual_statement',
        map,
        records.map((s) => ({ ...byId(s), jsonb: { reserve } })),
      );
    });

    it('weg_statement_cost_line: the lines of the statements, with and without allocation figures, set every column', async () => {
      interface LineRecord {
        readonly statementId: string;
        readonly mreRealmId: string;
        readonly line: StatementCostLine;
      }
      const lines: StoredRecord<LineRecord>[] = records.flatMap((s) =>
        s.costLines.map((line) => ({
          record: { statementId: s.id, mreRealmId: s.mreRealmId, line },
          where: { statement_id: s.id, position: String(line.position) },
        })),
      );
      const map: ColumnMap<LineRecord> = {
        id: { notRead: 'the line is read as part of its statement, ordered by position; its own id is not part of the domain line' },
        mre_realm_id: (r) => r.mreRealmId,
        statement_id: (r) => r.statementId,
        position: (r) => r.line.position,
        account: (r) => r.line.account,
        cost_group: (r) => r.line.group,
        allocation_key: (r) => r.line.allocationKey,
        allocation_total: (r) => r.line.allocationTotal,
        allocation_share: (r) => r.line.allocationShare,
        total_amount: (r) => r.line.totalAmount.amount,
        unit_share: (r) => r.line.unitShare.amount,
        currency: (r) => r.line.totalAmount.currency,
        classification: (r) => r.line.classification,
        classification_source: (r) => r.line.classificationSource,
      };
      await expectRoundTrip(pool, 'weg_statement_cost_line', map, lines);
    });
  });

  it('weg_special_assessment: an assessment with uses and a voided one together set every column', async () => {
    const assessments = new PostgresWegSpecialAssessmentRepository(createDatabase(pool));
    const m = await membership((await weg()).id);
    const create = async (description: string) =>
      expectOk(
        await assessments.createAssessment(
          {
            mreRealmId: REALM,
            membershipId: m.id,
            description,
            resolutionDate: day('2026-02-10'),
            purpose: 'MAINTENANCE',
            totalAmount: eur('36000.00'),
            unitShare: eur('451.80'),
            instalments: [
              { position: 1, dueDate: day('2026-03-01'), amount: eur('225.90') },
              { position: 2, dueDate: day('2026-06-01'), amount: eur('225.90') },
            ],
            sourceReferences: ['Beschluss TOP 4 (synthetisch)'],
            notes: 'Rundlauf',
          },
          actor,
          AS_OF,
        ),
        'CREATED',
      ).assessment;
    const withUses = await create('Dachsanierung');
    expectOk(
      await assessments.replaceUses(
        withUses.id,
        REALM,
        [{ position: 1, date: day('2026-08-01'), description: 'Dachdecker', unitShare: eur('400.00') }],
        actor,
        AS_OF,
      ),
      'AMENDED',
    );
    const voided = await create('Fassade');
    expectOk(await assessments.voidAssessment(voided.id, REALM, 'Rundlauf-Test', AT, actor, AS_OF), 'VOIDED');
    const read = async (id: string) => byId(defined(await assessments.findAssessment(id, REALM, AS_OF), 'assessment'));
    const map: ColumnMap<AssessmentView> = {
      id: (a) => a.id,
      mre_realm_id: (a) => a.mreRealmId,
      membership_id: (a) => a.membershipId,
      description: (a) => a.description,
      resolution_date: (a) => a.resolutionDate,
      purpose: (a) => a.purpose,
      total_amount: (a) => a.totalAmount?.amount ?? null,
      unit_share: (a) => a.unitShare.amount,
      currency: (a) => a.unitShare.currency,
      instalments: (a) => json(a.instalments),
      uses: (a) => json(a.uses),
      status: (a) => a.storedStatus,
      voided_at: (a) => a.voidedAt,
      voided_by: VOIDED_BY,
      void_reason: (a) => a.voidReason,
      source_references: (a) => a.sourceReferences,
      notes: (a) => a.notes,
      created_at: (a) => a.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (a) => a.version,
    };
    // The fourth guard: the stored form of the jsonb columns, written out (not taken from the repository).
    const instalments = [
      { position: 1, dueDate: '2026-03-01', amount: stored('225.90') },
      { position: 2, dueDate: '2026-06-01', amount: stored('225.90') },
    ];
    const uses = [{ position: 1, date: '2026-08-01', description: 'Dachdecker', unitShare: stored('400.00') }];
    await expectRoundTrip(pool, 'weg_special_assessment', map, [
      { ...(await read(withUses.id)), jsonb: { instalments, uses } },
      { ...(await read(voided.id)), jsonb: { instalments, uses: [] } },
    ]);
  });

  it('security_deposit: a closed deposit on a deposit account and a voided one together set every column', async () => {
    const db = createDatabase(pool);
    const deposits = new PostgresSecurityDepositRepository(db);
    const account = expectOk(
      await new PostgresFinancialAccountRepository(db).create(
        { mreRealmId: REALM, accountType: 'SECURITY_DEPOSIT', displayName: 'Kautionskonto Rundlauf', currency: 'EUR', iban: null },
        actor,
      ),
      'CREATED',
    ).account;
    const create = async (tenant: string) =>
      expectOk(
        await deposits.create(
          {
            mreRealmId: REALM,
            mreTenantId: tenant,
            expectedAmount: eur('2400.00'),
            expectedAmountSource: 'REQUEST',
            holdingFinancialAccountId: account.id,
            interestBearing: true,
            notes: 'Rundlauf',
          },
          actor,
        ),
        'CREATED',
      ).deposit;
    const closed = await create('6512f0c2a1b2c3d4e5f71451');
    expectOk(
      await deposits.close(closed.id, REALM, { closingDate: day('2026-10-31'), reason: 'OTHER', closingNote: 'Nebenkosten (synthetisch)' }, actor),
      'CLOSED',
    );
    const voided = await create('6512f0c2a1b2c3d4e5f71452');
    expectOk(await deposits.void(voided.id, REALM, 'Rundlauf-Test', AT, actor), 'VOIDED');
    const read = async (id: string) => byId(defined(await deposits.findById(id, REALM), 'deposit'));
    const map: ColumnMap<DepositView> = {
      id: (d) => d.id,
      mre_realm_id: (d) => d.mreRealmId,
      status: (d) => d.status,
      mre_tenant_id: (d) => d.mreTenantId,
      expected_amount: (d) => d.expectedAmount.amount,
      currency: (d) => d.expectedAmount.currency,
      expected_amount_source: (d) => d.expectedAmountSource,
      holding_financial_account_id: (d) => d.holdingFinancialAccountId,
      interest_bearing: (d) => d.interestBearing,
      notes: (d) => d.notes,
      voided_at: (d) => d.voidedAt,
      voided_by: VOIDED_BY,
      void_reason: (d) => d.voidReason,
      closing_date: (d) => d.closing?.closingDate ?? null,
      closing_reason: (d) => d.closing?.reason ?? null,
      closing_note: (d) => d.closing?.closingNote ?? null,
      held_at_closing: (d) => d.closing?.heldAtClosing.amount ?? null,
      created_at: (d) => d.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (d) => d.version,
    };
    await expectRoundTrip(pool, 'security_deposit', map, [await read(closed.id), await read(voided.id)]);
  });
});
