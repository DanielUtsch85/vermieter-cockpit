import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  contentFingerprintFieldsV1,
  type BusinessDate,
  type ConflictingTransaction,
  type ImportBatch,
  type NormalizedBankRow,
  type ParsedRow,
  type ParsedStatement,
  type ReviewItem,
  type SplitInput,
  type Transaction,
  type TransactionSplit,
} from '../../domains/ledger/index.js';
import { parseMea } from '../../domains/weg/index.js';
import { createDatabase } from './database.js';
import { PostgresImportRepository } from './import-repository.js';
import { PostgresLoanRepository } from './loan-repository.js';
import { PostgresPartyRepository } from './party-repository.js';
import { REALM, actor, databaseUrl, day, eur, useRentReconciliationDatabase } from './rent-reconciliation.test-support.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';
import { PostgresSecurityDepositRepository } from './security-deposit-repository.js';
import { PostgresTransactionQueries } from './transaction-query-repository.js';
import { PostgresWegAnnualStatementRepository } from './weg-annual-statement-repository.js';
import { PostgresWegRepository } from './weg-repository.js';
import { PostgresWegSpecialAssessmentRepository } from './weg-special-assessment-repository.js';

/**
 * VC-X-145, pre-go-live alternative, slice 4: the ledger and the bank import — `ledger_transaction`, `transaction_split`,
 * `import_batch` and `import_review_item` (Anweisung des Projektinhabers, 2026-12-26, C6 zu #629). Each test writes
 * records through the repositories (manual Transactions, splits, a correction, bank statements, a review resolution)
 * so that every column holds a value in at least one of them, reads them back through the repositories and compares
 * every column; the `jsonb` columns (`import_batch.rows`, `import_batch.continuity`, `import_review_item.normalized_row`)
 * are compared with the stored form the test expects (round-trip.test-support.ts, fourth guard). All values are
 * synthetic.
 */
const UPDATED_AT = { notRead: 'bookkeeping timestamp of the last write; not part of the domain object' } as const;
const CREATED_BY = { notRead: 'the creating actor; kept for the audit, not part of the domain object' } as const;
const IMPORT_IDENTITY = {
  notRead: 'import identity (data-model §70.2, §70.6); read only by the importer’s duplicate and balance lookups, not part of the Transaction',
} as const;
const STATEMENT_ID = 'RT-145-AUSZUG-7';
const EXTERNAL_ID = 'RT-145-E1';
const IBAN = 'DE02120300000000202051';

function expectOk<T extends { readonly kind: string }, K extends T['kind']>(outcome: T, kind: K): Extract<T, { kind: K }> {
  if (outcome.kind !== kind) throw new Error(`${kind} expected, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<T, { kind: K }>;
}
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}

type RowSpec = { amount: string; externalTransactionId?: string | null; balanceAfter?: string | null; description: string } | { error: string };

/** A statement with its own statement id (so a later file of the same statement keeps the row keys `pos:N`). */
function statement(specs: readonly RowSpec[], options: { adapterVersion: string; balanceColumn: boolean }): ParsedStatement {
  const rows: ParsedRow[] = specs.map((spec, index) => {
    if ('error' in spec) return { kind: 'ERROR', position: index + 1, errors: [{ field: 'amount', code: spec.error }] };
    const row: NormalizedBankRow = {
      bookingDate: '2031-03-02' as BusinessDate,
      valueDate: '2031-03-03' as BusinessDate,
      amount: eur(spec.amount),
      direction: 'INFLOW',
      counterpartyIbanRaw: IBAN,
      counterpartyNameRaw: 'Mia Mieterin (synthetisch)',
      description: spec.description,
      externalTransactionId: spec.externalTransactionId ?? null,
      balanceAfter: options.balanceColumn ? (spec.balanceAfter ?? null) : null,
    };
    const contentFingerprint = createHash('sha256').update(contentFingerprintFieldsV1(row)).digest('hex');
    return { kind: 'ROW', position: index + 1, sourceRowId: null, row, contentFingerprint };
  });
  const contentHash = createHash('sha256')
    .update(JSON.stringify([specs, options]))
    .digest('hex');
  return {
    adapterId: 'generic-csv',
    adapterVersion: options.adapterVersion,
    contentHash,
    sourceStatementId: STATEMENT_ID,
    rows,
    balanceColumn: options.balanceColumn,
  };
}

/**
 * The statement of every import test: the first row is created with its external id, the second has the same id with
 * other content (a review item), the third is an error, the fourth a 0,00 line, the fifth is created and breaks the
 * balance chain.
 */
const SPECS: readonly RowSpec[] = [
  { amount: '750.00', externalTransactionId: EXTERNAL_ID, balanceAfter: '1750.00', description: 'Miete März Whg 1' },
  { amount: '980.00', externalTransactionId: EXTERNAL_ID, balanceAfter: '2730.00', description: 'Miete März Whg 2' },
  { error: 'INVALID_AMOUNT' },
  { error: 'ZERO_AMOUNT' },
  { amount: '100.00', balanceAfter: '9999.00', description: 'Nebenkosten März' },
];

/** The stored form of a review item's normalized row (import-repository.ts: normalizedRowJson, position, row key). */
const normalizedRow = (position: number, amount: string, description: string, balanceAfter: string | null, statementKey: string) => ({
  bookingDate: '2031-03-02',
  valueDate: '2031-03-03',
  amount: { amount, currency: 'EUR' },
  direction: 'INFLOW',
  counterpartyIbanRaw: IBAN,
  counterpartyNameRaw: 'Mia Mieterin (synthetisch)',
  description,
  externalTransactionId: EXTERNAL_ID,
  balanceAfter,
  position,
  statementKey,
  rowKey: `pos:${position}`,
});

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 4: ledger and bank import', () => {
  const { ctx } = useRentReconciliationDatabase('round_trip_ledger_import_test');
  const db = () => createDatabase(ctx.pool);
  let counter = 0;

  async function account(): Promise<string> {
    const created = await ctx.accounts.create(
      { mreRealmId: REALM, accountType: 'BANK', displayName: `Giro Rundlauf ${++counter}`, currency: 'EUR', iban: null },
      actor,
    );
    return expectOk(created, 'CREATED').account.id;
  }

  /**
   * Imports the statement three times into a new account: with its balance column (adapter 1), resolves the review item
   * with CREATE, then without its balance column (adapter 1: three duplicates), then under adapter 2 and adapter 3 (a
   * review item for the reused external id and one for an adapter-version conflict each; adapter 3's names adapter 2's
   * pending item of the same source row as prior).
   */
  async function importScenario() {
    const accountId = await account();
    const imports = new PostgresImportRepository(db());
    const run = async (parsed: ParsedStatement, sourceFilename: string | null) =>
      expectOk(
        await imports.importStatement({ mreRealmId: REALM, financialAccountId: accountId, statement: parsed, provenance: 'BANK_CSV', sourceFilename }, actor),
        'IMPORTED',
      ).batch;
    const first = await run(statement(SPECS, { adapterVersion: '1', balanceColumn: true }), 'umsatz-maerz.csv');
    const firstItem = defined(first.rows.flatMap((r) => (r.outcome === 'needs_review' ? [r.reviewItemId] : []))[0], 'review item of the first file');
    const resolved = expectOk(await imports.resolveReviewItem(first.id, firstItem, REALM, 'CREATE', actor), 'RESOLVED').item;
    const second = await run(statement(SPECS, { adapterVersion: '1', balanceColumn: false }), null);
    const third = await run(statement(SPECS, { adapterVersion: '2', balanceColumn: false }), 'umsatz-maerz-v2.csv');
    const fourth = await run(statement(SPECS, { adapterVersion: '3', balanceColumn: false }), 'umsatz-maerz-v3.csv');
    return { accountId, imports, first, second, third, fourth, resolved };
  }

  it('import_batch: a file with a balance column, one without and one under another adapter version set every column', async () => {
    const { imports, first, second, third, resolved } = await importScenario();
    const created = first.rows.flatMap((r) => (r.outcome === 'created' ? [r.transactionId] : []));
    const [x, z] = [defined(created[0], 'first created'), defined(created[1], 'second created')];
    const thirdItems = third.rows.flatMap((r) => (r.outcome === 'needs_review' ? [r.reviewItemId] : []));
    const read = async (batch: ImportBatch, rows: unknown, continuity: unknown): Promise<StoredRecord<ImportBatch>> => ({
      ...byId(defined(await imports.findBatch(batch.id, REALM), 'batch')),
      jsonb: { rows, continuity },
    });
    const errorRow = { outcome: 'error', position: 3, errors: [{ field: 'amount', code: 'INVALID_AMOUNT' }] };
    const skippedRow = { outcome: 'skipped', position: 4, reason: 'ZERO_AMOUNT' };
    const map: ColumnMap<ImportBatch> = {
      id: (b) => b.id,
      mre_realm_id: (b) => b.mreRealmId,
      financial_account_id: (b) => b.financialAccountId,
      adapter_id: (b) => b.adapterId,
      adapter_version: (b) => b.adapterVersion,
      source_filename: (b) => b.sourceFilename,
      content_hash: (b) => b.contentHash,
      provenance: { notRead: 'the provenance the batch’s Transactions carry (ledger_transaction.provenance); not part of the batch’s domain object' },
      status: (b) => b.status,
      transaction_count: (b) => b.transactionCount,
      duplicate_count: (b) => b.duplicateCount,
      needs_review_count: (b) => b.needsReviewCount,
      error_count: (b) => b.errorCount,
      skipped_count: (b) => b.skippedCount,
      rows: (b) => b.rows,
      imported_at: (b) => b.importedAt,
      imported_by: (b) => b.importedBy,
      continuity: (b) => b.continuity,
      continuity_missing: (b) => b.continuityMissing,
    };
    await expectRoundTrip(ctx.pool, 'import_batch', map, [
      await read(
        first,
        [
          { outcome: 'created', position: 1, transactionId: x },
          {
            outcome: 'needs_review',
            position: 2,
            reviewItemId: resolved.id,
            importBatchId: first.id,
            reason: 'EXTERNAL_ID_CONTENT_CONFLICT',
            conflictingTransactionIds: [x],
          },
          errorRow,
          skippedRow,
          { outcome: 'created', position: 5, transactionId: z },
        ],
        // The chain 1,750 → 2,730 (+980) → 9,999 (expected 2,830 after +100) breaks at the fifth row.
        { order: 'OLDEST_FIRST', breaks: [{ position: 5, expectedBalanceAfter: '2830.00', balanceAfter: '9999.00' }], previousExport: 'NO_EARLIER_BALANCE' },
      ),
      // Without its balance column the file has no report: an expected NULL (the fourth guard's stored NULL).
      await read(
        second,
        [
          { outcome: 'duplicate', position: 1, duplicateOf: 'TRANSACTION', transactionId: x },
          {
            outcome: 'duplicate',
            position: 2,
            duplicateOf: 'RESOLVED_REVIEW_ITEM',
            reviewItemId: resolved.id,
            importBatchId: first.id,
            resolution: 'CREATE',
            createdTransactionId: resolved.createdTransactionId,
          },
          errorRow,
          skippedRow,
          { outcome: 'duplicate', position: 5, duplicateOf: 'TRANSACTION', transactionId: z },
        ],
        null,
      ),
      await read(
        third,
        [
          // The same id with the same content is a duplicate under any adapter version (§70.4); the same id with other
          // content is again a review item; the row without an id is an adapter-version conflict.
          { outcome: 'duplicate', position: 1, duplicateOf: 'TRANSACTION', transactionId: x },
          {
            outcome: 'needs_review',
            position: 2,
            reviewItemId: thirdItems[0],
            importBatchId: third.id,
            reason: 'EXTERNAL_ID_CONTENT_CONFLICT',
            conflictingTransactionIds: [x],
          },
          errorRow,
          skippedRow,
          {
            outcome: 'needs_review',
            position: 5,
            reviewItemId: thirdItems[1],
            importBatchId: third.id,
            reason: 'ADAPTER_VERSION_CONFLICT',
            conflictingTransactionIds: [z],
          },
        ],
        null,
      ),
    ]);
  });

  it('import_review_item: a resolved item (CREATE) and pending ones, one naming a prior item, set every column', async () => {
    const { imports, first, third, fourth, resolved } = await importScenario();
    const pendingOf = async (batch: ImportBatch) => defined(await imports.listReviewItems(batch.id, REALM), 'items').items;
    const [thirdPending, fourthPending] = [await pendingOf(third), await pendingOf(fourth)];
    const pending = [...thirdPending, ...fourthPending];
    const firstKey = `id:${STATEMENT_ID}`;
    const read = (item: ReviewItem, normalized: unknown): StoredRecord<ReviewItem> => ({ ...byId(item), jsonb: { normalized_row: normalized } });
    const resolvedRead = defined(defined(await imports.listReviewItems(first.id, REALM), 'items of the first file').items[0], 'resolved item');
    const map: ColumnMap<ReviewItem> = {
      id: (i) => i.id,
      import_batch_id: (i) => i.importBatchId,
      mre_realm_id: (i) => i.mreRealmId,
      financial_account_id: (i) => i.financialAccountId,
      adapter_id: (i) => i.adapterId,
      adapter_version: (i) => i.adapterVersion,
      source_statement_key: (i) => i.sourceStatementKey,
      source_row_key: (i) => i.sourceRowKey,
      content_fingerprint: { notRead: 'the row’s content hash for the duplicate lookups (data-model §70.4); not part of the review item’s domain object' },
      normalized_row: (i) => i.normalizedRow,
      ambiguity_reason: (i) => i.ambiguityReason,
      conflicting_transaction_ids: (i) => i.conflictingTransactionIds,
      prior_review_item_ids: (i) => i.priorReviewItemIds,
      status: (i) => i.status,
      resolution: (i) => i.resolution,
      resolved_by: (i) => i.resolvedBy,
      resolved_at: (i) => i.resolvedAt,
      created_transaction_id: (i) => i.createdTransactionId,
      created_at: (i) => i.createdAt,
    };
    await expectRoundTrip(ctx.pool, 'import_review_item', map, [
      read(resolvedRead, normalizedRow(2, '980.00', 'Miete März Whg 2', '2730.00', firstKey)),
      ...pending.map((item) => {
        const position = (item.normalizedRow as { position: number }).position;
        const spec = SPECS[position - 1] as { amount: string; description: string };
        return read(item, {
          ...normalizedRow(position, spec.amount, spec.description, null, firstKey),
          externalTransactionId: position === 5 ? null : EXTERNAL_ID,
        });
      }),
    ]);
    // The resolution is what the repository returned when it resolved the item; the two id arrays are not only empty
    // (an empty array would pass the second guard): the items name a conflicting Transaction, and adapter 3's item of
    // the fifth row names adapter 2's pending one as prior.
    expect(resolvedRead.createdTransactionId).toBe(resolved.createdTransactionId);
    const summary = (i: ReviewItem) => [(i.normalizedRow as { position: number }).position, i.conflictingTransactionIds.length, i.priorReviewItemIds];
    expect(pending.map(summary)).toEqual([
      [2, 1, []],
      [5, 1, []],
      [2, 1, []],
      [5, 1, [defined(thirdPending[1], 'adapter 2 item').id]],
    ]);
  });

  it('ledger_transaction and transaction_split: imported, review-created, manual, linked and corrected Transactions set every column', async () => {
    const { accountId, imports, first, third } = await importScenario();
    const queries = new PostgresTransactionQueries(db());
    // The review views of the first and third file name all three imported Transactions (conflicting or created).
    const views = [defined(await imports.listReviewItems(first.id, REALM), 'items'), defined(await imports.listReviewItems(third.id, REALM), 'items')];
    const conflicting = new Map(views.flatMap((v) => v.conflicting).map((t): [string, ConflictingTransaction] => [t.id, t]));
    const scenarioIds = (await ctx.pool.query<{ id: string }>(`SELECT id FROM ledger_transaction WHERE financial_account_id = $1`, [accountId])).rows.map(
      (r) => r.id,
    );

    // Links of the splits: a Loan, a security deposit, a confirmed WEG statement and a special assessment, each on its unit.
    const parties = new PostgresPartyRepository(db());
    const party = async (displayName: string) =>
      expectOk(
        await parties.create(
          {
            mreRealmId: REALM,
            partyType: 'PERSON',
            displayName,
            firstName: null,
            lastName: null,
            legalName: null,
            registrationNumber: null,
            email: null,
            phone: null,
          },
          actor,
        ),
        'CREATED',
      ).party.id;
    const loan = expectOk(
      await new PostgresLoanRepository(db()).create(
        {
          mreRealmId: REALM,
          lenderPartyId: await party('Bank (synthetisch)'),
          borrowerPartyIds: [await party('Darlehensnehmerin (synthetisch)')],
          principalOriginal: eur('100000.00'),
          startDate: day('2026-01-15'),
          disbursementDate: null,
          maturityDate: null,
          contractNumber: null,
          acquisitionId: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      ),
      'CREATED',
    ).loan;
    const depositAccount = expectOk(
      await ctx.accounts.create(
        { mreRealmId: REALM, accountType: 'SECURITY_DEPOSIT', displayName: 'Kautionskonto Rundlauf', currency: 'EUR', iban: null },
        actor,
      ),
      'CREATED',
    ).account;
    const deposit = expectOk(
      await new PostgresSecurityDepositRepository(db()).create(
        {
          mreRealmId: REALM,
          mreTenantId: '6512f0c2a1b2c3d4e5f71461',
          expectedAmount: eur('1500.00'),
          expectedAmountSource: 'REQUEST',
          holdingFinancialAccountId: depositAccount.id,
          interestBearing: false,
          notes: null,
        },
        actor,
      ),
      'CREATED',
    ).deposit;
    const wegs = new PostgresWegRepository(db());
    const weg = expectOk(
      await wegs.createWeg({ mreRealmId: REALM, displayName: 'WEG Rundlauf', administratorPartyId: null, financialYearStartMonth: 1, notes: null }, actor),
      'CREATED',
    ).weg;
    const unit = (
      await ctx.pool.query(
        `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, '6512f0c2a1b2c3d4e5f71462', 'ACTIVE', 'x') RETURNING id`,
        [REALM],
      )
    ).rows[0].id as string;
    const mea = parseMea('250/10000');
    if (!('mea' in mea)) throw new Error('mea');
    const membership = expectOk(
      await wegs.createMembership(
        {
          mreRealmId: REALM,
          wegId: weg.id,
          propertyReferenceId: unit,
          mea: mea.mea,
          validFrom: day('2025-01-01'),
          validUntil: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      ),
      'CREATED',
    ).membership;
    const statements = new PostgresWegAnnualStatementRepository(db());
    const draft = expectOk(
      await statements.createStatement(
        {
          mreRealmId: REALM,
          membershipId: membership.id,
          financialYear: 2025,
          periodFrom: day('2025-01-01'),
          periodUntil: day('2025-12-31'),
          documentDate: null,
          resolutionDate: null,
          dueDate: null,
          supersedes: null,
          costLines: [
            {
              position: 1,
              account: 'Hausmeister',
              group: 'RECOVERABLE',
              allocationKey: 'MEA',
              allocationTotal: null,
              allocationShare: null,
              totalAmount: eur('40000.00'),
              unitShare: eur('1000.00'),
              classification: null,
            },
          ],
          recoverableSubtotal: eur('1000.00'),
          nonRecoverableSubtotal: eur('0.00'),
          totalCosts: eur('1000.00'),
          hausgeldRequested: eur('1300.00'),
          hausgeldPaid: eur('1300.00'),
          reserveRequested: eur('0.00'),
          reservePaid: eur('0.00'),
          settlementPeak: eur('-300.00'),
          settlementResult: null,
          reserve: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      ),
      'CREATED',
    ).statement;
    const annualStatement = expectOk(await statements.confirmStatement(draft.id, REALM, new Date(), actor), 'CONFIRMED').statement;
    const assessment = expectOk(
      await new PostgresWegSpecialAssessmentRepository(db()).createAssessment(
        {
          mreRealmId: REALM,
          membershipId: membership.id,
          description: 'Dachsanierung (synthetisch)',
          resolutionDate: day('2026-02-10'),
          purpose: 'MAINTENANCE',
          totalAmount: eur('12000.00'),
          unitShare: eur('300.00'),
          instalments: [{ position: 1, dueDate: day('2026-03-01'), amount: eur('300.00') }],
          sourceReferences: [],
          notes: null,
        },
        actor,
        day('2026-02-10'),
      ),
      'CREATED',
    ).assessment;

    const bare = (amount: string, financialCategoryCode: string, links: Partial<SplitInput> = {}): SplitInput => ({
      amount: eur(amount),
      financialCategoryCode,
      propertyReferenceId: null,
      loanId: null,
      securityDepositId: null,
      wegAnnualStatementId: null,
      wegSpecialAssessmentId: null,
      description: null,
      ...links,
    });
    /** A manual Transaction on a new account with the given splits, confirmed. */
    async function booked(
      direction: 'INFLOW' | 'OUTFLOW',
      bookingDate: string,
      set: readonly SplitInput[],
      propertyReferenceId: string | null = null,
    ): Promise<string> {
      const total = set.reduce((sum, s) => sum.add(s.amount), eur('0'));
      const created = expectOk(
        await ctx.transactions.createManual(
          {
            mreRealmId: REALM,
            financialAccountId: await account(),
            amount: total,
            direction,
            bookingDate: day(bookingDate),
            valueDate: day(bookingDate),
            description: 'Buchung Rundlauf',
            propertyReferenceId,
          },
          actor,
        ),
        'CREATED',
      ).transaction.id;
      expectOk(await ctx.splits.replaceSplits(created, REALM, set, actor), 'REPLACED');
      expectOk(await ctx.transactions.confirm(created, REALM, actor), 'CONFIRMED');
      return created;
    }
    const rent = await booked(
      'INFLOW',
      '2026-04-01',
      [bare('800.00', 'RENT_BASE', { propertyReferenceId: unit, description: 'Kaltmiete (synthetisch)' })],
      unit,
    );
    const corrected = expectOk(
      await ctx.corrections.correct(rent, REALM, { reason: 'Verwendungszweck', replacement: { description: 'Miete April (berichtigt)' } }, actor),
      'CORRECTED',
    );
    const loanPayment = await booked('OUTFLOW', '2026-05-30', [
      bare('250.00', 'LOAN_INTEREST', { loanId: loan.id }),
      bare('500.00', 'LOAN_PRINCIPAL', { loanId: loan.id }),
    ]);
    const depositReceipt = await booked('INFLOW', '2026-05-02', [bare('1500.00', 'SECURITY_DEPOSIT', { securityDepositId: deposit.id })]);
    const settlement = await booked('INFLOW', '2026-05-02', [
      bare('300.00', 'WEG_NON_RECOVERABLE', { propertyReferenceId: unit, wegAnnualStatementId: annualStatement.id }),
    ]);
    const assessmentPayment = await booked('OUTFLOW', '2026-06-02', [
      bare('300.00', 'WEG_SPECIAL_ASSESSMENT', { propertyReferenceId: unit, wegSpecialAssessmentId: assessment.id }),
    ]);

    const ids = [
      ...scenarioIds,
      rent,
      corrected.result.reversal.id,
      defined(corrected.result.replacement ?? undefined, 'replacement').id,
      loanPayment,
      depositReceipt,
      settlement,
      assessmentPayment,
    ];
    const reads = await Promise.all(ids.map(async (id) => defined(await queries.get(id, REALM), `transaction ${id}`)));

    interface Read {
      readonly transaction: Transaction;
      /** The Transaction as the review view reads it (`listReviewItems`), for the import's own columns. */
      readonly conflict: ConflictingTransaction | undefined;
    }
    const fromConflict =
      <K extends keyof ConflictingTransaction>(key: K) =>
      (r: Read) =>
        r.conflict === undefined ? null : r.conflict[key];
    const transactionMap: ColumnMap<Read> = {
      id: (r) => r.transaction.id,
      mre_realm_id: (r) => r.transaction.mreRealmId,
      financial_account_id: (r) => r.transaction.financialAccountId,
      amount: (r) => r.transaction.amount.amount,
      currency: (r) => r.transaction.amount.currency,
      direction: (r) => r.transaction.direction,
      booking_date: (r) => r.transaction.bookingDate,
      value_date: (r) => r.transaction.valueDate,
      description: (r) => r.transaction.description,
      property_reference_id: (r) => r.transaction.propertyReferenceId,
      provenance: (r) => r.transaction.provenance,
      status: (r) => r.transaction.status,
      created_at: (r) => r.transaction.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (r) => r.transaction.version,
      import_batch_id: fromConflict('importBatchId'),
      external_transaction_id: fromConflict('externalTransactionId'),
      counterparty_name_raw: (r) => r.transaction.counterpartyNameRaw,
      counterparty_iban_raw: (r) => r.transaction.counterpartyIbanRaw,
      adapter_id: IMPORT_IDENTITY,
      adapter_version: IMPORT_IDENTITY,
      source_statement_key: IMPORT_IDENTITY,
      source_row_key: IMPORT_IDENTITY,
      content_fingerprint: IMPORT_IDENTITY,
      import_review_item_id: {
        notRead: 'the review item whose CREATE made the Transaction (§20A); read from the item’s side (import_review_item.created_transaction_id)',
      },
      source_balance_after: IMPORT_IDENTITY,
      confirmed_at: (r) => r.transaction.confirmedAt,
      confirmed_by: (r) => r.transaction.confirmedBy,
      correction_of_transaction_id: (r) => r.transaction.correctionOfTransactionId,
      correction_role: (r) => r.transaction.correctionRole,
    };
    // A Transaction outside the review views (the manual ones) must store no import batch and no external id.
    await expectRoundTrip(
      ctx.pool,
      'ledger_transaction',
      transactionMap,
      reads.map(({ transaction }) => ({ record: { transaction, conflict: conflicting.get(transaction.id) }, where: { id: transaction.id } })),
    );

    const categories = new Map(
      (await ctx.pool.query<{ id: string; code: string }>(`SELECT id, code FROM financial_category`)).rows.map((r): [string, string] => [r.code, r.id]),
    );
    interface SplitRead {
      readonly transactionId: string;
      readonly split: TransactionSplit;
    }
    const splitMap: ColumnMap<SplitRead> = {
      id: (s) => s.split.id,
      transaction_id: (s) => s.transactionId,
      mre_realm_id: () => REALM,
      position: (s) => s.split.position,
      amount: (s) => s.split.amount.amount,
      currency: (s) => s.split.amount.currency,
      financial_category_id: (s) => categories.get(s.split.financialCategoryCode),
      property_reference_id: (s) => s.split.propertyReferenceId,
      loan_id: (s) => s.split.loanId,
      security_deposit_id: (s) => s.split.securityDepositId,
      weg_annual_statement_id: (s) => s.split.wegAnnualStatementId,
      weg_special_assessment_id: (s) => s.split.wegSpecialAssessmentId,
      description: (s) => s.split.description,
      created_at: { notRead: 'bookkeeping timestamp of the split set’s write; not part of the domain object' },
      created_by: CREATED_BY,
    };
    await expectRoundTrip(
      ctx.pool,
      'transaction_split',
      splitMap,
      reads.flatMap(({ transaction, splits }) => splits.map((split) => ({ record: { transactionId: transaction.id, split }, where: { id: split.id } }))),
    );
  });
});
