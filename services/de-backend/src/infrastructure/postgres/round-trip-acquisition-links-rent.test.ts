import { describe, it } from 'vitest';
import type { AcquisitionPayment, MovablePart, PurchasePartConfirmation } from '../../domains/acquisition/index.js';
import type { RentPaymentReconciliation } from '../../domains/rent-reconciliation/index.js';
import { PostgresAcquisitionCostRepository } from './acquisition-cost-repository.js';
import { PostgresAcquisitionRepository } from './acquisition-repository.js';
import { createDatabase } from './database.js';
import { PostgresLandBuildingAllocationRepository } from './land-building-allocation-repository.js';
import { PostgresPartyRepository } from './party-repository.js';
import { PostgresPurchasePartConfirmationRepository } from './purchase-part-confirmation-repository.js';
import { REALM, actor, databaseUrl, day, eur, split, useRentReconciliationDatabase } from './rent-reconciliation.test-support.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';

/**
 * VC-X-145, pre-go-live alternative, slice 3 (second file): the Acquisition's payment links, the movable parts of its
 * land/building allocation, the purchase-part confirmation and the rent payment reconciliation (Anweisung des
 * Projektinhabers, 2026-12-26, C6 zu #629). Each test writes records through the table's repository so that every column
 * holds a value in at least one of them, reads them back through the repository and compares every column; the one
 * `jsonb` column, `rent_payment_reconciliation.mre_payment`, is compared with the stored form the test expects
 * (round-trip.test-support.ts, fourth guard). All values are synthetic.
 */
const AT = new Date('2026-11-05T09:15:42.123Z');
const UPDATED_AT = { notRead: 'bookkeeping timestamp of the last write; not part of the domain object' } as const;
const CREATED_BY = { notRead: 'the creating actor; kept for the audit, not part of the domain object' } as const;

function expectOk<T extends { readonly kind: string }, K extends T['kind']>(outcome: T, kind: K): Extract<T, { kind: K }> {
  if (outcome.kind !== kind) throw new Error(`${kind} expected, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<T, { kind: K }>;
}
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 3: acquisition links and rent reconciliation', () => {
  const { ctx, transaction, match } = useRentReconciliationDatabase('round_trip_links_rent_test');
  const db = () => createDatabase(ctx.pool);
  let counter = 0;

  async function propertyReference(): Promise<string> {
    const mrePropertyId = (0x6512f0c2a1b2c3d4e5fe0000n + BigInt(++counter)).toString(16).padStart(24, '0');
    const { rows } = await ctx.pool.query(
      `INSERT INTO property_reference (mre_realm_id, mre_property_id, external_reference_state, created_by) VALUES ($1, $2, 'ACTIVE', 'x') RETURNING id`,
      [REALM, mrePropertyId],
    );
    return rows[0].id as string;
  }
  async function party(): Promise<string> {
    const outcome = await new PostgresPartyRepository(db()).create(
      {
        mreRealmId: REALM,
        partyType: 'PERSON',
        displayName: 'Käuferin (synthetisch)',
        firstName: null,
        lastName: null,
        legalName: null,
        registrationNumber: null,
        email: null,
        phone: null,
      },
      actor,
    );
    return expectOk(outcome, 'CREATED').party.id;
  }
  /** A DRAFT at 200,000.00 on a new PropertyReference. */
  async function acquisition(): Promise<{ id: string; pr: string }> {
    const pr = await propertyReference();
    const created = await new PostgresAcquisitionRepository(db()).create(
      {
        mreRealmId: REALM,
        propertyReferenceId: pr,
        purchasePrice: eur('200000.00'),
        acquiredShare: { numerator: 1, denominator: 1 },
        contractDate: day('2031-05-01'),
        economicTransferDate: day('2031-07-01'),
        landRegistryTransferDate: null,
        buyerPartyIds: [await party()],
        sellerPartyIds: [],
        sourceReferences: [],
        notes: null,
      },
      actor,
    );
    return { id: expectOk(created, 'CREATED').acquisition.id, pr };
  }
  const separateAsset = async (pr: string, description: string) =>
    (
      await ctx.pool.query(
        `INSERT INTO depreciation_asset (mre_realm_id, property_reference_id, asset_type, status, depreciation_method, review_state, description,
           useful_life_years, useful_life_basis, acquired_on, created_by)
         VALUES ($1, $2, 'SEPARATE_ASSET', 'ACTIVE', 'LINEAR_7_1', 'UNREVIEWED', $3, 10, 'AfA-Tabelle (synthetisch)', '2027-04-01', 'x') RETURNING id`,
        [REALM, pr, description],
      )
    ).rows[0].id as string;

  it('acquisition_payment: a price payment and an unlinked cost payment set every column', async () => {
    const a = await acquisition();
    const costs = new PostgresAcquisitionCostRepository(db());
    const cost = expectOk(
      await costs.createCost(
        {
          mreRealmId: REALM,
          acquisitionId: a.id,
          category: 'NOTARY',
          amount: eur('1234.56'),
          incurredDate: null,
          counterpartyPartyId: null,
          sourceReferences: [],
          notes: null,
        },
        actor,
      ),
      'CREATED',
    ).cost;
    const outflow = (amount: string) => transaction([split(amount, 'ACQUISITION')], { direction: 'OUTFLOW', bookingDate: '2031-06-01' });
    const link = async (amount: string, acquisitionCostId: string | null) =>
      expectOk(
        await costs.linkPayment(
          { mreRealmId: REALM, acquisitionId: a.id, transactionId: await outflow(amount), acquisitionCostId, amount: eur(amount) },
          actor,
        ),
        'LINKED',
      ).payment;
    const price = await link('50000.00', null);
    const unlinked = await link('1234.56', cost.id);
    expectOk(await costs.unlinkPayment(a.id, unlinked.id, REALM, 'Falsche Buchung (synthetisch)', AT, actor), 'UNLINKED');
    const listed = defined(await costs.listPayments(a.id, REALM, {}), 'payments');
    const of = (id: string) =>
      byId(
        defined(
          listed.items.find((p) => p.id === id),
          'payment',
        ),
      );
    const map: ColumnMap<AcquisitionPayment> = {
      id: (p) => p.id,
      mre_realm_id: (p) => p.mreRealmId,
      acquisition_id: (p) => p.acquisitionId,
      acquisition_cost_id: (p) => p.acquisitionCostId,
      transaction_id: (p) => p.transactionId,
      amount: (p) => p.amount.amount,
      currency: (p) => p.amount.currency,
      unlinked_at: (p) => p.unlinkedAt,
      unlink_reason: (p) => p.unlinkReason,
      created_at: (p) => p.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (p) => p.version,
    };
    await expectRoundTrip(ctx.pool, 'acquisition_payment', map, [of(price.id), of(unlinked.id)]);
  });

  it('land_building_allocation_movable_part and acquisition_purchase_part_confirmation: two parts, a withdrawn confirmation', async () => {
    const a = await acquisition();
    const parts: MovablePart[] = [
      {
        depreciationAssetId: await separateAsset(a.pr, 'Einbauküche (synthetisch)'),
        amount: eur('6000.00'),
        remainingUsefulLifeMonths: 54,
        remainingUsefulLifeBasis: 'Alter laut Rechnung (synthetisch)',
      },
      {
        depreciationAssetId: await separateAsset(a.pr, 'Markise (synthetisch)'),
        amount: eur('1500.25'),
        remainingUsefulLifeMonths: 37,
        remainingUsefulLifeBasis: 'Herstellerangabe (synthetisch)',
      },
    ];
    const allocations = new PostgresLandBuildingAllocationRepository(db());
    const allocation = expectOk(
      await allocations.create(
        {
          mreRealmId: REALM,
          acquisitionId: a.id,
          totalAllocableAmount: eur('200000.00'),
          landAmount: eur('38800.00'),
          buildingAmount: eur('153699.75'),
          method: 'PURCHASE_CONTRACT',
          reviewState: 'CONFIRMED',
          effectiveDate: null,
          advisorPartyId: null,
          sourceReferences: [],
          notes: null,
          supersedes: null,
          movableParts: parts,
        },
        actor,
      ),
      'CREATED',
    ).allocation;
    const read = defined(defined(await allocations.list(a.id, REALM), 'allocations').current ?? undefined, 'current allocation');

    interface PartRow {
      readonly allocationId: string;
      readonly mreRealmId: string;
      readonly position: number;
      readonly part: MovablePart;
    }
    const rows: StoredRecord<PartRow>[] = (read.movableParts ?? []).map((part, i) => ({
      record: { allocationId: read.id, mreRealmId: read.mreRealmId, position: i + 1, part },
      where: { allocation_id: read.id, position: String(i + 1) },
    }));
    const partMap: ColumnMap<PartRow> = {
      allocation_id: (p) => p.allocationId,
      mre_realm_id: (p) => p.mreRealmId,
      position: (p) => p.position,
      property_reference_id: { notRead: "the asset's PropertyReference, repeated for the foreign key (0086); not part of MovablePart" },
      depreciation_asset_id: (p) => p.part.depreciationAssetId,
      amount: (p) => p.part.amount.amount,
      currency: (p) => p.part.amount.currency,
      remaining_useful_life_months: (p) => p.part.remainingUsefulLifeMonths,
      remaining_useful_life_basis: (p) => p.part.remainingUsefulLifeBasis,
    };
    await expectRoundTrip(ctx.pool, 'land_building_allocation_movable_part', partMap, rows);

    const confirmations = new PostgresPurchasePartConfirmationRepository(db());
    const confirmed = expectOk(
      await confirmations.confirm({ acquisitionId: a.id, allocationId: allocation.id, mreRealmId: REALM, actor, reason: 'Geprüft (synthetisch)' }),
      'CREATED',
    ).confirmation;
    const withdrawn = expectOk(
      await confirmations.withdraw({ acquisitionId: a.id, confirmationId: confirmed.id, mreRealmId: REALM, actor, reason: 'Teile geändert (synthetisch)' }),
      'WITHDRAWN',
    ).confirmation;
    const listed = defined(await confirmations.list(a.id, REALM), 'confirmations');
    const map: ColumnMap<PurchasePartConfirmation> = {
      id: (c) => c.id,
      mre_realm_id: (c) => c.mreRealmId,
      acquisition_id: (c) => c.acquisitionId,
      allocation_id: (c) => c.allocationId,
      fingerprint: (c) => c.fingerprint,
      reason: (c) => c.reason,
      confirmed_at: (c) => c.confirmedAt,
      confirmed_by: (c) => c.confirmedBy,
      status: (c) => c.status,
      withdrawn_at: (c) => c.withdrawnAt,
      withdrawn_by: (c) => c.withdrawnBy,
      withdraw_reason: (c) => c.withdrawReason,
      version: (c) => c.version,
    };
    await expectRoundTrip(ctx.pool, 'acquisition_purchase_part_confirmation', map, [
      byId(
        defined(
          listed.find((c) => c.id === withdrawn.id),
          'confirmation',
        ),
      ),
    ]);
  });

  it('rent_payment_reconciliation: written back and removed, failed, pending, and a rejected suggestion set every column', async () => {
    const repository = ctx.repository;
    let tenantNo = 0;
    const tenant = () => `6512f0c2a1b2c3d4e5f6${(0xd100 + tenantNo++).toString(16)}`;
    const confirmed = async (notes: string | null = null) =>
      expectOk(await repository.create({ ...match(await transaction(), '800.00', '2027010100', tenant()), notes }, actor), 'CREATED').reconciliation;
    const claim = async (id: string, leaseMs = 60_000) => expectOk(await repository.claimWriteBack(id, REALM, leaseMs, actor), 'CLAIMED').attemptId;
    const payment = { date: '03/01/2027', amount: eur('800.00'), type: 'transfer', reference: 'DE-RPR-roundtrip' };

    // Written back under a short lease (its end is the last lease, which the removal waits for), released
    // (REMOVAL_REQUIRED, the payment kept) and removed from MRE.
    const removed = await confirmed('Rundlauf');
    expectOk(await repository.recordWriteBack(removed.id, REALM, await claim(removed.id, 1), { kind: 'WRITTEN', payment, patched: true }, actor), 'RECORDED');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expectOk(await repository.release(removed.id, REALM, 'Falscher Monat (synthetisch)', AT, actor), 'RELEASED');
    const removal = expectOk(await repository.claimRemoval(removed.id, REALM, 60_000, 0, actor), 'CLAIMED').attemptId;
    expectOk(await repository.recordRemoval(removed.id, REALM, removal, { kind: 'REMOVED', patched: true }, actor), 'RECORDED');
    // A failed write-back, and one still pending under its lease.
    const failed = await confirmed();
    expectOk(await repository.recordWriteBack(failed.id, REALM, await claim(failed.id), { kind: 'FAILED', error: 'MRE_UNAVAILABLE' }, actor), 'RECORDED');
    const pending = await confirmed();
    await claim(pending.id);
    // A suggestion with the older-term hint, rejected.
    const [suggested] = await repository.writeSuggestions(
      REALM,
      [
        {
          transactionId: await transaction(),
          mreTenantId: tenant(),
          mreRentTerm: '2027010100',
          matchedAmount: eur('800.00'),
          confidence: 'MEDIUM',
          suggestionReason: 'EXACT_AMOUNT',
          suggestionHint: 'OLDER_TERM_OPEN',
          olderOpenTerm: '2026120100',
        },
      ],
      actor,
    );
    const rejected = defined(suggested, 'suggestion');
    expectOk(await repository.reject(rejected.id, REALM, 'Andere Mieterin (synthetisch)', AT, actor), 'REJECTED');

    const read = async (id: string) => defined(await repository.findById(id, REALM), 'reconciliation');
    const paymentColumn = { date: '03/01/2027', amount: { amount: '800.00', currency: 'EUR' }, type: 'transfer', reference: 'DE-RPR-roundtrip' };
    const records: StoredRecord<RentPaymentReconciliation>[] = [
      { ...byId(await read(removed.id)), jsonb: { mre_payment: paymentColumn } },
      byId(await read(failed.id)),
      byId(await read(pending.id)),
      byId(await read(rejected.id)),
    ];
    const map: ColumnMap<RentPaymentReconciliation> = {
      id: (r) => r.id,
      mre_realm_id: (r) => r.mreRealmId,
      status: (r) => r.status,
      transaction_id: (r) => r.transactionId,
      mre_tenant_id: (r) => r.mreTenantId,
      mre_rent_term: (r) => r.mreRentTerm,
      matched_amount: (r) => r.matchedAmount.amount,
      currency: (r) => r.matchedAmount.currency,
      confidence: (r) => r.confidence,
      suggestion_reason: (r) => r.suggestionReason,
      suggestion_hint: (r) => r.suggestionHint,
      older_open_term: (r) => r.olderOpenTerm,
      confirmed_at: (r) => r.confirmedAt,
      confirmed_by: (r) => r.confirmedBy,
      released_at: (r) => r.releasedAt,
      released_by: (r) => r.releasedBy,
      release_reason: (r) => r.releaseReason,
      rejected_at: (r) => r.rejectedAt,
      rejected_by: (r) => r.rejectedBy,
      reject_reason: (r) => r.rejectReason,
      notes: (r) => r.notes,
      mre_write_back_state: (r) => r.mreWriteBackState,
      mre_write_back_attempt_id: (r) => r.mreWriteBackAttemptId,
      mre_write_back_lease_until: (r) => r.mreWriteBackLeaseUntil,
      mre_written_back_at: (r) => r.mreWrittenBackAt,
      mre_written_back_by: (r) => r.mreWrittenBackBy,
      mre_payment: (r) =>
        r.mrePayment === null
          ? null
          : { date: r.mrePayment.date, amount: r.mrePayment.amount.toJSON(), type: r.mrePayment.type, reference: r.mrePayment.reference },
      mre_write_back_error: (r) => r.mreWriteBackError,
      mre_write_back_failed_at: (r) => r.mreWriteBackFailedAt,
      mre_last_lease_until: (r) => r.mreLastLeaseUntil,
      mre_removed_at: (r) => r.mreRemovedAt,
      mre_removed_by: (r) => r.mreRemovedBy,
      created_at: (r) => r.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (r) => r.version,
    };
    await expectRoundTrip(ctx.pool, 'rent_payment_reconciliation', map, records);
  });
});
