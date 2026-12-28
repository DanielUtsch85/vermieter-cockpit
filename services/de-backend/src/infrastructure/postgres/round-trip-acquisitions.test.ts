import { describe, it } from 'vitest';
import type {
  Acquisition,
  AcquisitionCost,
  AcquisitionCostClassification,
  ClassificationPart,
  LandBuildingAllocation,
} from '../../domains/acquisition/index.js';
import type { Ownership } from '../../domains/ownership/index.js';
import { Money } from '../../shared/index.js';
import { PostgresAcquisitionCostClassificationRepository } from './acquisition-cost-classification-repository.js';
import { PostgresAcquisitionCostRepository } from './acquisition-cost-repository.js';
import { AT, REALM, actor, databaseUrl, day, useAlignSchema } from './align-ownerships.test-support.js';
import { createDatabase } from './database.js';
import { PostgresLandBuildingAllocationRepository } from './land-building-allocation-repository.js';
import { PostgresOwnershipRepository } from './ownership-repository.js';
import { ownershipStartFixtures } from './ownership-start-on-confirm.test-support.js';
import { byId, expectRoundTrip, type ColumnMap, type StoredRecord } from './round-trip.test-support.js';

/**
 * VC-X-145, pre-go-live alternative, slice 3: the Acquisition, its parties, costs, cost classifications and their parts,
 * the land/building allocation and the Ownership (Anweisung des Projektinhabers, 2026-12-26, C6 zu #629: „je Tabelle ein
 * Test, der einen Datensatz mit allen Feldern schreibt und liest“). Each test writes records through the table's
 * repository so that every column holds a value in at least one of them, reads them back through the repository and
 * compares every column (round-trip.test-support.ts; these tables have no `jsonb` column). All values are synthetic.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const CANCELLED_AT = new Date('2026-11-04T08:30:11.456Z');

const UPDATED_AT = { notRead: 'bookkeeping timestamp of the last write; not part of the domain object' } as const;
const CREATED_BY = { notRead: 'the creating actor; kept for the audit, not part of the domain object' } as const;
const CREATED_TXID = { notRead: 'the writing transaction, kept for the frozen-row guard (0083); not part of the domain object' } as const;

function expectOk<T extends { readonly kind: string }, K extends T['kind']>(outcome: T, kind: K): Extract<T, { kind: K }> {
  if (outcome.kind !== kind) throw new Error(`${kind} expected, got ${JSON.stringify(outcome)}`);
  return outcome as Extract<T, { kind: K }>;
}
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} not found`);
  return value;
}

describe.skipIf(databaseUrl === undefined)('VC-X-145 round trip, slice 3: acquisitions and ownership', () => {
  const t = useAlignSchema('round_trip_acquisition_test');
  const { example, align, party, propertyReference } = t;
  const { scenario } = ownershipStartFixtures(t);
  const db = () => createDatabase(t.ctx.pool);

  /** A DRAFT with every optional field: two buyers, a seller, the dates, sources and notes. */
  async function fullDraft(pr: string): Promise<Acquisition> {
    const created = await t.ctx.acquisitions.create(
      {
        mreRealmId: REALM,
        propertyReferenceId: pr,
        purchasePrice: eur('312345.67'),
        acquiredShare: { numerator: 3, denominator: 4 },
        contractDate: day('2026-02-15'),
        economicTransferDate: day('2026-04-01'),
        landRegistryTransferDate: day('2026-07-20'),
        buyerPartyIds: [await party('Käufer 1 (synthetisch)'), await party('Käuferin 2 (synthetisch)')],
        sellerPartyIds: [await party('Verkäufer (synthetisch)')],
        sourceReferences: ['Kaufvertrag UR-Nr. 1/2026 (synthetisch)'],
        notes: 'Rundlauf',
      },
      actor,
    );
    return expectOk(created, 'CREATED').acquisition;
  }

  it('acquisition and acquisition_party: an aligned, a confirmed-from-transfer and a cancelled one set every column', async () => {
    // L: confirmed before VC-X-34, the transfer recorded (§58N) and the Ownerships aligned to it (§58Q).
    const x = await example();
    expectOk(await align(x.l), 'ALIGNED');
    // N: the transfer recorded before any row, the change on the transfer, confirmed: the day stored (§58R).
    const n = await scenario();
    const ownerships = new PostgresOwnershipRepository(db());
    expectOk(
      await ownerships.change(
        {
          mreRealmId: REALM,
          propertyReferenceId: n.pr,
          effectiveDate: day('2025-05-01'),
          reason: 'Übergang (synthetisch)',
          close: [n.oS],
          create: [{ ownerPartyId: n.a, share: { numerator: 1, denominator: 1 }, sourceReferences: [], notes: null }],
          acquisitionId: n.n,
        },
        actor,
      ),
      'CHANGED',
    );
    expectOk(await t.ctx.acquisitions.confirm(n.n, REALM, AT, actor), 'CONFIRMED');
    // D: a DRAFT with every optional field, cancelled.
    const d = await fullDraft(await propertyReference());
    expectOk(await t.ctx.acquisitions.cancel(d.id, REALM, 'Rücktritt (synthetisch)', CANCELLED_AT, actor), 'CANCELLED');

    const read = async (id: string) => defined(await t.ctx.acquisitions.findById(id, REALM), 'acquisition');
    const [l, confirmed, cancelled] = [await read(x.l), await read(n.n), await read(d.id)];
    const map: ColumnMap<Acquisition> = {
      id: (a) => a.id,
      mre_realm_id: (a) => a.mreRealmId,
      property_reference_id: (a) => a.propertyReferenceId,
      status: (a) => a.status,
      purchase_price: (a) => a.purchasePrice.amount,
      currency: (a) => a.purchasePrice.currency,
      acquired_share_numerator: (a) => a.acquiredShare.numerator,
      acquired_share_denominator: (a) => a.acquiredShare.denominator,
      contract_date: (a) => a.contractDate,
      economic_transfer_date: (a) => a.economicTransferDate,
      land_registry_transfer_date: (a) => a.landRegistryTransferDate,
      source_references: (a) => a.sourceReferences,
      notes: (a) => a.notes,
      cancelled_at: (a) => a.cancelledAt,
      cancellation_reason: (a) => a.cancellationReason,
      confirmed_at: (a) => a.confirmedAt,
      created_at: (a) => a.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (a) => a.version,
      economic_transfer_recorded_at: (a) => a.economicTransferRecordedAt,
      economic_transfer_source_references: (a) => a.economicTransferSourceReferences,
      ownership_aligned_at: (a) => a.ownershipAlignedAt,
      ownership_alignment_source_references: (a) => a.ownershipAlignmentSourceReferences,
      confirmed_ownership_start: (a) => a.confirmedOwnershipStart,
    };
    await expectRoundTrip(t.ctx.pool, 'acquisition', map, [byId(l), byId(confirmed), byId(cancelled)]);

    interface PartyRow {
      readonly acquisition: Acquisition;
      readonly partyId: string;
      readonly role: 'BUYER' | 'SELLER';
      readonly position: number;
    }
    const rows = (a: Acquisition): StoredRecord<PartyRow>[] =>
      (
        [
          ...a.buyerPartyIds.map((partyId, i) => ({ acquisition: a, partyId, role: 'BUYER' as const, position: i + 1 })),
          ...a.sellerPartyIds.map((partyId, i) => ({ acquisition: a, partyId, role: 'SELLER' as const, position: i + 1 })),
        ] satisfies PartyRow[]
      ).map((record) => ({ record, where: { acquisition_id: a.id, party_id: record.partyId, role: record.role } }));
    const partyMap: ColumnMap<PartyRow> = {
      acquisition_id: (p) => p.acquisition.id,
      mre_realm_id: (p) => p.acquisition.mreRealmId,
      party_id: (p) => p.partyId,
      role: (p) => p.role,
      position: (p) => p.position,
    };
    await expectRoundTrip(t.ctx.pool, 'acquisition_party', partyMap, rows(cancelled));
  });

  it('ownership: one carrying its DRAFT Acquisition with an end, notes and sources, and a voided one set every column', async () => {
    const pr = await propertyReference();
    const draft = await fullDraft(pr);
    const ownerships = new PostgresOwnershipRepository(db());
    const create = async (from: string, until: string | null, acquisitionId: string | null) =>
      expectOk(
        await ownerships.create(
          {
            mreRealmId: REALM,
            propertyReferenceId: pr,
            ownerPartyId: await party('Eigentümerin (synthetisch)'),
            share: { numerator: 2, denominator: 7 },
            validFrom: day(from),
            validUntil: until === null ? null : day(until),
            acquisitionId,
            sourceReferences: ['Grundbuchauszug Blatt 9 (synthetisch)'],
            notes: 'Rundlauf',
          },
          actor,
        ),
        'CREATED',
      ).ownership;
    const carried = await create('2026-04-01', '2027-03-31', draft.id);
    const voided = await create('2020-01-01', '2020-12-31', null);
    expectOk(await ownerships.void(voided.id, REALM, 'Fehlerfassung (synthetisch)', AT, actor), 'VOIDED');
    const read = async (id: string) => byId(defined(await ownerships.findById(id, REALM), 'ownership'));
    const map: ColumnMap<Ownership> = {
      id: (o) => o.id,
      mre_realm_id: (o) => o.mreRealmId,
      property_reference_id: (o) => o.propertyReferenceId,
      owner_party_id: (o) => o.ownerPartyId,
      share_numerator: (o) => o.share.numerator,
      share_denominator: (o) => o.share.denominator,
      valid_from: (o) => o.validFrom,
      valid_until: (o) => o.validUntil,
      status: (o) => o.status,
      voided_at: (o) => o.voidedAt,
      void_reason: (o) => o.voidReason,
      source_references: (o) => o.sourceReferences,
      notes: (o) => o.notes,
      created_at: (o) => o.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (o) => o.version,
      acquisition_id: (o) => o.acquisitionId,
    };
    await expectRoundTrip(t.ctx.pool, 'ownership', map, [await read(carried.id), await read(voided.id)]);
  });

  it('acquisition_cost, its classifications and their parts: a classified cost, a voided one and a superseded classification set every column', async () => {
    const draft = await fullDraft(await propertyReference());
    const costs = new PostgresAcquisitionCostRepository(db());
    const notary = await party('Notariat (synthetisch)');
    const createCost = async (amount: string) =>
      expectOk(
        await costs.createCost(
          {
            mreRealmId: REALM,
            acquisitionId: draft.id,
            category: 'NOTARY',
            amount: eur(amount),
            incurredDate: day('2026-02-20'),
            counterpartyPartyId: notary,
            sourceReferences: ['Notarrechnung 2026-17 (synthetisch)'],
            notes: 'Rundlauf',
          },
          actor,
        ),
        'CREATED',
      ).cost;
    const kept = await createCost('2345.67');
    const voided = await createCost('99.01');
    expectOk(await costs.voidCost(draft.id, voided.id, REALM, 'Doppelt erfasst (synthetisch)', AT, actor), 'VOIDED');
    const listed = defined(await costs.listCosts(draft.id, REALM, {}), 'costs');
    const costOf = (id: string) =>
      byId(
        defined(
          listed.find((c) => c.id === id),
          'cost',
        ),
      );
    const costMap: ColumnMap<AcquisitionCost> = {
      id: (c) => c.id,
      mre_realm_id: (c) => c.mreRealmId,
      acquisition_id: (c) => c.acquisitionId,
      category: (c) => c.category,
      amount: (c) => c.amount.amount,
      currency: (c) => c.amount.currency,
      incurred_date: (c) => c.incurredDate,
      counterparty_party_id: (c) => c.counterpartyPartyId,
      source_references: (c) => c.sourceReferences,
      notes: (c) => c.notes,
      status: (c) => c.status,
      voided_at: (c) => c.voidedAt,
      void_reason: (c) => c.voidReason,
      created_at: (c) => c.createdAt,
      created_by: CREATED_BY,
      updated_at: UPDATED_AT,
      version: (c) => c.version,
    };
    await expectRoundTrip(t.ctx.pool, 'acquisition_cost', costMap, [costOf(kept.id), costOf(voided.id)]);

    const classifications = new PostgresAcquisitionCostClassificationRepository(db());
    const advisor = await party('Steuerberatung (synthetisch)');
    const first = expectOk(
      await classifications.create(
        {
          mreRealmId: REALM,
          acquisitionId: draft.id,
          costId: kept.id,
          parts: [
            { purpose: 'OWNERSHIP_TRANSFER', amount: eur('2000.00') },
            { purpose: 'FINANCING', amount: eur('345.67') },
          ],
          description: 'Beurkundung und Grundschuld (synthetisch)',
          sourceReferences: ['Notarrechnung 2026-17, Positionen (synthetisch)'],
          reviewState: 'ADVISOR_CONFIRMED',
          advisorPartyId: advisor,
          notes: 'Rundlauf',
          movablePartShare: 'PROPERTY_ONLY',
          supersedes: null,
        },
        actor,
      ),
      'CREATED',
    ).classification;
    const second = expectOk(
      await classifications.create(
        {
          mreRealmId: REALM,
          acquisitionId: draft.id,
          costId: kept.id,
          parts: [{ purpose: 'NOT_ACQUISITION_COST', amount: eur('2345.67') }],
          description: 'Berichtigt (synthetisch)',
          sourceReferences: ['Korrektur (synthetisch)'],
          reviewState: 'CONFIRMED',
          advisorPartyId: null,
          notes: null,
          movablePartShare: 'SHARED',
          supersedes: first.id,
        },
        actor,
      ),
      'CREATED',
    ).classification;
    const found = expectOk(await classifications.list(draft.id, kept.id, REALM), 'FOUND');
    const classificationOf = (id: string) =>
      defined(
        found.items.find((c) => c.id === id),
        'classification',
      );
    const classificationMap: ColumnMap<AcquisitionCostClassification> = {
      id: (c) => c.id,
      mre_realm_id: (c) => c.mreRealmId,
      acquisition_id: (c) => c.acquisitionId,
      cost_id: (c) => c.costId,
      description: (c) => c.description,
      source_references: (c) => c.sourceReferences,
      review_state: (c) => c.reviewState,
      advisor_party_id: (c) => c.advisorPartyId,
      notes: (c) => c.notes,
      supersedes_id: (c) => c.supersedesId,
      superseded_at: (c) => c.supersededAt,
      created_at: (c) => c.createdAt,
      created_by: CREATED_BY,
      created_txid: CREATED_TXID,
      movable_part_share: (c) => c.movablePartShare,
    };
    const [readFirst, readSecond] = [classificationOf(first.id), classificationOf(second.id)];
    await expectRoundTrip(t.ctx.pool, 'acquisition_cost_classification', classificationMap, [byId(readFirst), byId(readSecond)]);

    interface PartRow {
      readonly classificationId: string;
      readonly position: number;
      readonly part: ClassificationPart;
    }
    const parts = (c: AcquisitionCostClassification): StoredRecord<PartRow>[] =>
      c.parts.map((part, i) => ({
        record: { classificationId: c.id, position: i + 1, part },
        where: { classification_id: c.id, position: String(i + 1) },
      }));
    const partMap: ColumnMap<PartRow> = {
      classification_id: (p) => p.classificationId,
      position: (p) => p.position,
      purpose: (p) => p.part.purpose,
      amount: (p) => p.part.amount.amount,
      currency: (p) => p.part.amount.currency,
      created_txid: CREATED_TXID,
    };
    await expectRoundTrip(t.ctx.pool, 'acquisition_cost_classification_part', partMap, [...parts(readFirst), ...parts(readSecond)]);
  });

  it('land_building_allocation: one with a comparison, deviation, advisor and notes, superseded by another, set every column', async () => {
    const draft = await fullDraft(await propertyReference());
    const allocations = new PostgresLandBuildingAllocationRepository(db());
    const advisor = await party('Gutachter (synthetisch)');
    const first = expectOk(
      await allocations.create(
        {
          mreRealmId: REALM,
          acquisitionId: draft.id,
          totalAllocableAmount: eur('312345.67'),
          landAmount: eur('62345.67'),
          buildingAmount: eur('250000.00'),
          method: 'APPRAISAL',
          reviewState: 'ADVISOR_CONFIRMED',
          effectiveDate: day('2026-04-01'),
          advisorPartyId: advisor,
          sourceReferences: ['Gutachten 2026-03 (synthetisch)'],
          notes: 'Rundlauf',
          supersedes: null,
          comparison: {
            method: 'BMF_TOOL',
            landValue: eur('93703.70'),
            buildingValue: eur('218641.97'),
            sourceReferences: ['BMF-Arbeitshilfe, Ausdruck (synthetisch)'],
          },
          deviationReason: 'Gutachten berücksichtigt den Zustand (synthetisch)',
        },
        actor,
      ),
      'CREATED',
    ).allocation;
    const second = expectOk(
      await allocations.create(
        {
          mreRealmId: REALM,
          acquisitionId: draft.id,
          totalAllocableAmount: eur('312345.67'),
          landAmount: eur('70000.00'),
          buildingAmount: eur('242345.67'),
          method: 'PURCHASE_CONTRACT',
          reviewState: 'CONFIRMED',
          effectiveDate: null,
          advisorPartyId: null,
          sourceReferences: ['Kaufvertrag § 3 (synthetisch)'],
          notes: null,
          supersedes: first.id,
        },
        actor,
      ),
      'CREATED',
    ).allocation;
    const listed = defined(await allocations.list(draft.id, REALM), 'allocations');
    const of = (id: string) =>
      byId(
        defined(
          listed.items.find((a) => a.id === id),
          'allocation',
        ),
      );
    const map: ColumnMap<LandBuildingAllocation> = {
      id: (a) => a.id,
      mre_realm_id: (a) => a.mreRealmId,
      acquisition_id: (a) => a.acquisitionId,
      total_allocable_amount: (a) => a.totalAllocableAmount.amount,
      land_amount: (a) => a.landAmount.amount,
      building_amount: (a) => a.buildingAmount.amount,
      currency: (a) => a.totalAllocableAmount.currency,
      method: (a) => a.method,
      review_state: (a) => a.reviewState,
      effective_date: (a) => a.effectiveDate,
      advisor_party_id: (a) => a.advisorPartyId,
      source_references: (a) => a.sourceReferences,
      notes: (a) => a.notes,
      supersedes_id: (a) => a.supersedesId,
      superseded_at: (a) => a.supersededAt,
      created_at: (a) => a.createdAt,
      created_by: CREATED_BY,
      comparison_method: (a) => a.comparison?.method ?? null,
      comparison_land_value: (a) => a.comparison?.landValue.amount ?? null,
      comparison_building_value: (a) => a.comparison?.buildingValue.amount ?? null,
      comparison_source_references: (a) => a.comparison?.sourceReferences ?? null,
      deviation_reason: (a) => a.deviationReason ?? null,
    };
    await expectRoundTrip(t.ctx.pool, 'land_building_allocation', map, [of(first.id), of(second.id)]);
  });
});
