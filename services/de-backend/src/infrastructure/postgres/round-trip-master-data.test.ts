import pg from 'pg';
import { afterAll, beforeAll, describe, it } from 'vitest';
import type { FinancialAccount, FinancialCategory } from '../../domains/ledger/index.js';
import type { Loan, LoanAllocationSetView, LoanBalanceStatement, LoanTermsView } from '../../domains/financing/index.js';
import type { Party, PartyExternalReference } from '../../domains/party/index.js';
import type { PropertyReference } from '../../domains/property-reference/index.js';
import type { RentalContractReference } from '../../domains/rental-contract-reference/index.js';
import { ExactDecimal, Money, type BusinessDate } from '../../shared/index.js';
import { createDatabase } from './database.js';
import { PostgresFinancialAccountRepository } from './financial-account-repository.js';
import { PostgresFinancialCategoryRepository } from './financial-category-repository.js';
import { PostgresLoanAllocationRepository } from './loan-allocation-repository.js';
import { PostgresLoanDebtRepository } from './loan-debt-repository.js';
import { PostgresLoanRepository } from './loan-repository.js';
import { PostgresLoanTermsRepository } from './loan-terms-repository.js';
import { migrateToLatest } from './migrate.js';
import { PostgresPartyExternalReferenceRepository } from './party-external-reference-repository.js';
import { PostgresPartyRepository } from './party-repository.js';
import { PostgresPropertyReferenceRepository } from './property-reference-repository.js';
import { PostgresRentalContractReferenceRepository } from './rental-contract-reference-repository.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';
import { testSchemaName } from './test-schema.test-support.js';

/**
 * VC-X-145, pre-go-live alternative, slice 1: the master data and the financing tables (Anweisung des Projektinhabers,
 * 2026-12-26, C6 zu #629: „je Tabelle ein Test, der einen Datensatz mit allen Feldern schreibt und liest“). Each test
 * writes records through the table's repository so that every column holds a value in at least one of them, reads them
 * back through the repository and compares every column (round-trip.test-support.ts). All values are synthetic.
 */
const databaseUrl = process.env['DE_TEST_DATABASE_URL'];
const REALM = '64b0c0ffee0000000000145a';
const actor = { actorType: 'USER', actorId: 'roundtrip@example.com' } as const;
const day = (value: string) => value as BusinessDate;
const eur = (amount: string) => Money.of(amount, 'EUR');
const AT = new Date('2026-11-03T09:15:42.123Z');

/** Columns every Realm-scoped table of this slice keeps for bookkeeping only. */
const UPDATED_AT = { notRead: 'bookkeeping timestamp of the last write; not part of the domain object' } as const;
const CREATED_BY = { notRead: 'the creating actor; kept for the audit, not part of the domain object' } as const;

function expectOk<T extends { readonly kind: string }, K extends T['kind']>(outcome: T, kind: K): Extract<T, { kind: K }> {
  if (outcome.kind !== kind) throw new Error(`${kind} expected, got ${JSON.stringify(outcome, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))}`);
  return outcome as Extract<T, { kind: K }>;
}
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 1: master data and financing', () => {
  const schema = testSchemaName('round_trip_master_test');
  let pool: pg.Pool;
  let parties: PostgresPartyRepository;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.end();
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema} -c application_name=${schema}`, max: 5 });
    await migrateToLatest(pool, { migrationTableSchema: schema });
    parties = new PostgresPartyRepository(createDatabase(pool));
  }, 30_000);

  afterAll(async () => {
    await pool.end();
  });

  async function person(displayName: string): Promise<Party> {
    const created = await parties.create(
      {
        mreRealmId: REALM,
        partyType: 'PERSON',
        displayName,
        firstName: 'Rita',
        lastName: 'Rundlauf',
        legalName: null,
        registrationNumber: null,
        email: 'rita.rundlauf@example.com',
        phone: '+49 30 1234567',
      },
      actor,
    );
    return expectOk(created, 'CREATED').party;
  }

  it('party: a deactivated person and an organization together set every column', async () => {
    const rita = await person('Rita Rundlauf');
    expectOk(await parties.deactivate(rita.id, REALM, 'Rundlauf-Test', AT, actor), 'DEACTIVATED');
    const org = expectOk(
      await parties.create(
        {
          mreRealmId: REALM,
          partyType: 'ORGANIZATION',
          displayName: 'Rundlauf Bank AG',
          firstName: null,
          lastName: null,
          legalName: 'Rundlauf Bank Aktiengesellschaft',
          registrationNumber: 'HRB 145145',
          email: 'kontakt@rundlauf-bank.example',
          phone: '+49 69 7654321',
        },
        actor,
      ),
      'CREATED',
    ).party;
    const read = async (id: string) => byId(defined(await parties.findById(id, REALM), 'party'));
    const map: ColumnMap<Party> = {
      id: (p) => p.id,
      mre_realm_id: (p) => p.mreRealmId,
      party_type: (p) => p.partyType,
      display_name: (p) => p.displayName,
      first_name: (p) => p.firstName,
      last_name: (p) => p.lastName,
      legal_name: (p) => p.legalName,
      registration_number: (p) => p.registrationNumber,
      email: (p) => p.email,
      phone: (p) => p.phone,
      status: (p) => p.status,
      deactivated_at: (p) => p.deactivatedAt,
      deactivation_reason: (p) => p.deactivationReason,
      created_at: (p) => p.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (p) => p.version,
    };
    await expectRoundTrip(pool, 'party', map, [await read(rita.id), await read(org.id)]);
  });

  it('party_external_reference: an ended reference sets every column', async () => {
    const references = new PostgresPartyExternalReferenceRepository(createDatabase(pool));
    const holder = await person('Rita Referenz');
    const key = { system: 'MRE', mreRealmId: REALM, entityType: 'tenant', externalId: '6512f0c2a1b2c3d4e5f61451' } as const;
    const reference = expectOk(await references.claim(holder.id, key, actor), 'CREATED').reference;
    expectOk(await references.end(holder.id, reference.id, REALM, AT, actor), 'ENDED');
    const page = defined(await references.list(holder.id, REALM, {}, { page: 1, pageSize: 10 }), 'references');
    const map: ColumnMap<PartyExternalReference> = {
      id: (r) => r.id,
      party_id: (r) => r.partyId,
      mre_realm_id: (r) => r.mreRealmId,
      system: (r) => r.system,
      entity_type: (r) => r.entityType,
      external_id: (r) => r.externalId,
      status: (r) => r.status,
      ended_at: (r) => r.endedAt,
      created_at: (r) => r.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (r) => r.version,
    };
    await expectRoundTrip(pool, 'party_external_reference', map, page.items.map(byId));
  });

  it('property_reference: a linked reference with every cached value sets every column', async () => {
    const references = new PostgresPropertyReferenceRepository(createDatabase(pool));
    const { reference } = await references.linkOnce(
      {
        mreRealmId: REALM,
        mrePropertyId: '6512f0c2a1b2c3d4e5f61452',
        displayName: 'Rundlaufweg 1, WE 3',
        cachedAddress: { street1: 'Rundlaufweg 1', zipCode: '10115', city: 'Berlin' },
        cachedSurface: ExactDecimal.of('72.35'),
        refreshedAt: AT,
      },
      actor,
    );
    const map: ColumnMap<PropertyReference> = {
      id: (r) => r.id,
      mre_realm_id: (r) => r.mreRealmId,
      mre_property_id: (r) => r.mrePropertyId,
      external_reference_state: (r) => r.externalReferenceState,
      display_name: (r) => r.displayName,
      cached_address: (r) => r.cachedAddress,
      cached_surface: (r) => r.cachedSurface,
      last_refreshed_at: (r) => r.lastRefreshedAt,
      last_observed_at: (r) => r.lastObservedAt,
      created_at: (r) => r.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (r) => r.version,
    };
    // The fourth guard: the stored form of the jsonb column, written out (not taken from the repository).
    const cachedAddress = { street1: 'Rundlaufweg 1', zipCode: '10115', city: 'Berlin' };
    await expectRoundTrip(pool, 'property_reference', map, [
      { ...byId(defined(await references.findById(reference.id, REALM), 'property reference')), jsonb: { cached_address: cachedAddress } },
    ]);
  });

  it('rental_contract_reference: due days with evidence, notes and sources set every column', async () => {
    const references = new PostgresRentalContractReferenceRepository(createDatabase(pool));
    const created = expectOk(
      await references.createReference(
        {
          mreRealmId: REALM,
          mreTenantId: '6512f0c2a1b2c3d4e5f61453',
          rentDueDays: [
            { validFrom: day('2025-01-01'), day: 3, evidenceReference: 'Mietvertrag § 4 Abs. 1' },
            { validFrom: day('2026-07-01'), day: 5 },
          ],
          notes: 'Rundlauf-Notiz',
          sourceReferences: ['Mietvertrag vom 15.12.2024', 'Nachtrag vom 01.06.2026'],
        },
        actor,
      ),
      'CREATED',
    ).reference;
    const map: ColumnMap<RentalContractReference> = {
      id: (r) => r.id,
      mre_realm_id: (r) => r.mreRealmId,
      mre_tenant_id: (r) => r.mreTenantId,
      rent_due_days: (r) => r.rentDueDays,
      notes: (r) => r.notes,
      source_references: (r) => r.sourceReferences,
      created_at: (r) => r.createdAt,
      created_by: (r) => r.createdBy,
      updated_at: UPDATED_AT,
      version: (r) => r.version,
    };
    await expectRoundTrip(pool, 'rental_contract_reference', map, [
      {
        ...byId(defined(await references.findReference(created.id, REALM), 'rental contract reference')),
        // The fourth guard: the stored form of the jsonb column, written out (not taken from the repository).
        jsonb: {
          rent_due_days: [
            { validFrom: '2025-01-01', day: 3, evidenceReference: 'Mietvertrag § 4 Abs. 1' },
            { validFrom: '2026-07-01', day: 5 },
          ],
        },
      },
    ]);
  });

  it('financial_account: a closed account with an IBAN sets every column', async () => {
    const accounts = new PostgresFinancialAccountRepository(createDatabase(pool));
    const account = expectOk(
      await accounts.create(
        { mreRealmId: REALM, accountType: 'BANK', displayName: 'Rundlauf-Girokonto', currency: 'EUR', iban: 'DE89370400440532013000' },
        actor,
      ),
      'CREATED',
    ).account;
    defined(await accounts.close(account.id, REALM, AT, actor), 'closed account');
    const map: ColumnMap<FinancialAccount> = {
      id: (a) => a.id,
      mre_realm_id: (a) => a.mreRealmId,
      account_type: (a) => a.accountType,
      display_name: (a) => a.displayName,
      currency: (a) => a.currency,
      iban: (a) => a.iban,
      status: (a) => a.status,
      closed_at: (a) => a.closedAt,
      created_at: (a) => a.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (a) => a.version,
    };
    await expectRoundTrip(pool, 'financial_account', map, [byId(defined(await accounts.findById(account.id, REALM), 'account'))]);
  });

  it('financial_category: the seeded catalogue reads back with every column (written by its migration, no repository write)', async () => {
    const categories = new PostgresFinancialCategoryRepository(createDatabase(pool));
    const map: ColumnMap<FinancialCategory> = {
      id: { notRead: 'a surrogate key; the catalogue is read and referenced by `code`' },
      code: (c) => c.code,
      name: (c) => c.name,
      category_type: (c) => c.categoryType,
      active: (c) => c.active,
    };
    const all = await categories.list();
    const records: StoredRecord<FinancialCategory>[] = all.map((record) => ({ record, where: { code: record.code } }));
    await expectRoundTrip(pool, 'financial_category', map, records);
  });

  describe('financing', () => {
    let loans: PostgresLoanRepository;
    let lender: Party;
    let borrower: Party;
    let acquisitionId: string;
    let propertyId: string;

    beforeAll(async () => {
      const db = createDatabase(pool);
      loans = new PostgresLoanRepository(db);
      lender = await person('Rita Kreditgeberin');
      borrower = await person('Rita Kreditnehmerin');
      // The Acquisition a Loan may name, inserted past its repository: it is not the table under test here.
      const property = await pool.query<{ id: string }>(
        `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5f61454', 'ACTIVE', 'x') RETURNING id`,
        [REALM],
      );
      const acquisition = await pool.query<{ id: string }>(
        `INSERT INTO acquisition (mre_realm_id, property_reference_id, status, purchase_price, currency, acquired_share_numerator, acquired_share_denominator, contract_date, economic_transfer_date, created_by)
         VALUES ($1, $2, 'DRAFT', 300000, 'EUR', 1, 1, '2026-06-15', '2026-06-15', 'x') RETURNING id`,
        [REALM, property.rows[0]!.id],
      );
      propertyId = property.rows[0]!.id;
      acquisitionId = acquisition.rows[0]!.id;
    });

    const newLoan = (contractNumber: string) => ({
      mreRealmId: REALM,
      lenderPartyId: lender.id,
      borrowerPartyIds: [borrower.id],
      principalOriginal: eur('250000.00'),
      startDate: day('2026-08-15'),
      disbursementDate: day('2026-09-01'),
      maturityDate: day('2046-08-31'),
      contractNumber,
      acquisitionId,
      sourceReferences: ['Darlehensvertrag vom 01.08.2026'],
      notes: 'Rundlauf-Darlehen',
    });
    async function createdLoan(contractNumber: string): Promise<Loan> {
      return expectOk(await loans.create(newLoan(contractNumber), actor), 'CREATED').loan;
    }

    it('loan: a voided Loan and one closed as refinanced (with a note) together set every column', async () => {
      const voided = await createdLoan('RT-145-1');
      expectOk(await loans.void(voided.id, REALM, 'Rundlauf-Storno', AT, actor), 'VOIDED');
      const successor = await createdLoan('RT-145-2');
      const refinanced = await createdLoan('RT-145-3');
      expectOk(
        await loans.close(
          refinanced.id,
          REALM,
          { closingDate: day('2027-06-30'), reason: 'REFINANCED', refinancedByLoanId: successor.id, closingNote: 'Umschuldung Rundlauf' },
          actor,
        ),
        'CLOSED',
      );
      const read = async (id: string) => byId(defined(await loans.findById(id, REALM), 'loan'));
      const map: ColumnMap<Loan> = {
        id: (l) => l.id,
        mre_realm_id: (l) => l.mreRealmId,
        status: (l) => l.status,
        lender_party_id: (l) => l.lenderPartyId,
        borrower_party_ids: (l) => l.borrowerPartyIds,
        principal_original: (l) => l.principalOriginal.amount,
        currency: (l) => l.principalOriginal.currency,
        start_date: (l) => l.startDate,
        disbursement_date: (l) => l.disbursementDate,
        maturity_date: (l) => l.maturityDate,
        contract_number: (l) => l.contractNumber,
        acquisition_id: (l) => l.acquisitionId,
        source_references: (l) => l.sourceReferences,
        notes: (l) => l.notes,
        voided_at: (l) => l.voidedAt,
        void_reason: (l) => l.voidReason,
        closing_date: (l) => l.closingDate,
        closing_reason: (l) => l.closingReason,
        refinanced_by_loan_id: (l) => l.refinancedByLoanId,
        closing_note: (l) => l.closingNote,
        created_at: (l) => l.createdAt,
        created_by: CREATED_BY,
        updated_at: UPDATED_AT,
        version: (l) => l.version,
      };
      await expectRoundTrip(pool, 'loan', map, [await read(voided.id), await read(refinanced.id)]);
    });

    it('loan_terms: a first period and a voided follow-up with a restart principal together set every column', async () => {
      const terms = new PostgresLoanTermsRepository(createDatabase(pool));
      const loan = await createdLoan('RT-145-4');
      expectOk(
        await terms.create(
          loan.id,
          REALM,
          {
            validFrom: day('2026-09-01'),
            interestRate: 3125n,
            repaymentModel: 'ANNUITY',
            scheduledPayment: eur('3300.00'),
            firstPaymentDate: day('2026-10-01'),
            principalAtStart: null,
            fixedRateUntil: day('2036-08-31'),
            initialRepaymentRate: 2175n,
            specialRepaymentLimit: eur('12500.00'),
            notes: 'Rundlauf-Konditionen',
            paymentIntervalMonths: 3,
          },
          actor,
        ),
        'CREATED',
      );
      const followUp = expectOk(
        await terms.create(
          loan.id,
          REALM,
          {
            validFrom: day('2027-01-01'),
            interestRate: 2950n,
            repaymentModel: 'ANNUITY',
            scheduledPayment: eur('3240.00'),
            firstPaymentDate: day('2027-04-01'),
            principalAtStart: eur('245000.00'),
            fixedRateUntil: day('2037-12-31'),
            initialRepaymentRate: 2300n,
            specialRepaymentLimit: eur('10000.00'),
            notes: 'Rundlauf-Folgekonditionen',
            paymentIntervalMonths: 3,
          },
          actor,
        ),
        'CREATED',
      ).terms;
      expectOk(await terms.void(loan.id, followUp.id, REALM, 'Rundlauf-Storno', AT, actor), 'VOIDED');
      const periods = defined(await terms.list(loan.id, REALM), 'terms');
      const rate = (milli: bigint | null) => (milli === null ? null : Number(milli) / 1000);
      const map: ColumnMap<LoanTermsView> = {
        id: (t) => t.id,
        mre_realm_id: (t) => t.mreRealmId,
        loan_id: (t) => t.loanId,
        status: (t) => t.status,
        valid_from: (t) => t.validFrom,
        interest_rate: (t) => rate(t.interestRate),
        repayment_model: (t) => t.repaymentModel,
        scheduled_payment: (t) => t.scheduledPayment?.amount ?? null,
        first_payment_date: (t) => t.firstPaymentDate,
        principal_at_start: (t) => t.principalAtStart?.amount ?? null,
        fixed_rate_until: (t) => t.fixedRateUntil,
        initial_repayment_rate: (t) => rate(t.initialRepaymentRate),
        special_repayment_limit: (t) => t.specialRepaymentLimit?.amount ?? null,
        payment_interval_months: (t) => t.paymentIntervalMonths,
        currency: (t) => (t.scheduledPayment ?? t.specialRepaymentLimit)?.currency ?? null,
        notes: (t) => t.notes,
        voided_at: (t) => t.voidedAt,
        void_reason: (t) => t.voidReason,
        created_at: (t) => t.createdAt,
        created_by: CREATED_BY,
        updated_at: UPDATED_AT,
        version: (t) => t.version,
      };
      await expectRoundTrip(pool, 'loan_terms', map, periods.map(byId));
    });

    it('loan_balance_statement: a voided lender statement with notes sets every column', async () => {
      const debts = new PostgresLoanDebtRepository(createDatabase(pool));
      const loan = await createdLoan('RT-145-5');
      const statement = expectOk(
        await debts.createStatement(
          loan.id,
          REALM,
          { statementDate: day('2026-12-31'), balance: eur('248765.43'), source: 'Jahreskontoauszug 2026', notes: 'Rundlauf-Saldo' },
          actor,
        ),
        'CREATED',
      ).statement;
      expectOk(await debts.voidStatement(loan.id, statement.id, REALM, 'Rundlauf-Storno', AT, actor), 'VOIDED');
      const inputs = defined(await debts.debtInputs(loan.id, REALM), 'debt inputs');
      const map: ColumnMap<LoanBalanceStatement> = {
        id: (s) => s.id,
        mre_realm_id: (s) => s.mreRealmId,
        loan_id: (s) => s.loanId,
        status: (s) => s.status,
        statement_date: (s) => s.statementDate,
        balance: (s) => s.balance.amount,
        currency: (s) => s.balance.currency,
        source: (s) => s.source,
        notes: (s) => s.notes,
        voided_at: (s) => s.voidedAt,
        void_reason: (s) => s.voidReason,
        created_at: (s) => s.createdAt,
        created_by: CREATED_BY,
        updated_at: UPDATED_AT,
        version: (s) => s.version,
      };
      await expectRoundTrip(pool, 'loan_balance_statement', map, inputs.statements.map(byId));
    });

    describe('allocation sets', () => {
      let sets: readonly LoanAllocationSetView[];

      beforeAll(async () => {
        const allocations = new PostgresLoanAllocationRepository(createDatabase(pool));
        const loan = await createdLoan('RT-145-6');
        const half = { numerator: 1n, denominator: 2n };
        // A MANUAL set with a part outside letting and its evidence; a PURCHASE_PRICE set naming the Acquisition; a set
        // wholly outside letting by self-use, voided.
        expectOk(
          await allocations.create(
            loan.id,
            REALM,
            {
              validFrom: day('2026-09-01'),
              basis: 'MANUAL',
              allocations: [{ propertyReferenceId: propertyId, share: half, acquisitionId: null }],
              notes: 'Rundlauf-Aufteilung',
              outsideLetting: half,
              useEvidence: ['Kaufvertrag Fahrzeug vom 01.09.2026'],
            },
            actor,
          ),
          'CREATED',
        );
        expectOk(
          await allocations.create(
            loan.id,
            REALM,
            {
              validFrom: day('2027-01-01'),
              basis: 'PURCHASE_PRICE',
              allocations: [{ propertyReferenceId: propertyId, share: null, acquisitionId }],
              notes: null,
            },
            actor,
          ),
          'CREATED',
        );
        const selfUse = expectOk(
          await allocations.create(
            loan.id,
            REALM,
            {
              validFrom: day('2027-07-01'),
              basis: 'MANUAL',
              allocations: [],
              notes: 'Rundlauf-Eigennutzung',
              outsideLetting: { numerator: 1n, denominator: 1n },
              useEvidence: ['Erklärung Eigennutzung vom 01.07.2027'],
              lettingEnd: 'SELF_USE',
            },
            actor,
          ),
          'CREATED',
        ).set;
        expectOk(await allocations.void(loan.id, selfUse.id, REALM, 'Rundlauf-Storno', AT, actor), 'VOIDED');
        sets = defined(await allocations.list(loan.id, REALM), 'allocation sets');
      });

      it('loan_allocation_set: the three sets together set every column', async () => {
        const map: ColumnMap<LoanAllocationSetView> = {
          id: (s) => s.id,
          mre_realm_id: (s) => s.mreRealmId,
          loan_id: (s) => s.loanId,
          status: (s) => s.status,
          valid_from: (s) => s.validFrom,
          basis: (s) => s.basis,
          notes: (s) => s.notes,
          voided_at: (s) => s.voidedAt,
          void_reason: (s) => s.voidReason,
          created_at: (s) => s.createdAt,
          created_by: CREATED_BY,
          updated_at: UPDATED_AT,
          version: (s) => s.version,
          use_evidence: (s) => s.useEvidence ?? null,
          letting_end: (s) => s.lettingEnd ?? null,
        };
        await expectRoundTrip(pool, 'loan_allocation_set', map, sets.map(byId));
      });

      it('loan_allocation: the rows of the three sets (a PropertyReference, the part outside letting, an Acquisition) set every column', async () => {
        // A set's rows from position 0: its allocations in order, then the part outside letting (the row without a PropertyReference).
        interface Row {
          readonly set: LoanAllocationSetView;
          readonly position: number;
        }
        const entry = ({ set, position }: Row) => set.allocations[position];
        const outside = (row: Row) => (entry(row) === undefined ? defined(row.set.outsideLetting ?? undefined, 'outside letting') : undefined);
        const share = (row: Row) => entry(row)?.share ?? outside(row)!.share;
        const rows: StoredRecord<Row>[] = sets.flatMap((set) =>
          Array.from({ length: set.allocations.length + (set.outsideLetting ? 1 : 0) }, (_, position) => ({
            record: { set, position },
            where: { set_id: set.id, position: String(position) },
          })),
        );
        const map: ColumnMap<Row> = {
          set_id: ({ set }) => set.id,
          mre_realm_id: ({ set }) => set.mreRealmId,
          position: { notRead: 'the order of the rows; the read returns them in it' },
          property_reference_id: (row) => entry(row)?.propertyReferenceId ?? null,
          use: (row) => (entry(row) === undefined ? 'OUTSIDE_LETTING' : 'LETTING'),
          share_numerator: (row) => share(row).numerator,
          share_denominator: (row) => share(row).denominator,
          acquisition_id: (row) => entry(row)?.acquisitionId ?? null,
        };
        await expectRoundTrip(pool, 'loan_allocation', map, rows);
      });
    });
  });
});
