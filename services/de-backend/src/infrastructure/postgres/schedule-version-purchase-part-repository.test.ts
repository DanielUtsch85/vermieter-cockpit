import { describe, expect, it } from 'vitest';
import { computeVersionEntries, liveSchedule, reproduce, truncateInputs, type ScheduleVersion } from '../../domains/depreciation/index.js';
import { TAX_RULES } from '../../domains/tax-rules/index.js';
import { Money, RuleRegistry, type BusinessDate } from '../../shared/index.js';
import { sha256Fingerprinter } from '../hashing/index.js';
import { createDatabase } from './database.js';
import { checkStoredRuleReferences } from './tax-rule-check.js';
import { REALM, TODAY, databaseUrl, useScheduleVersionDatabase } from './depreciation-schedule-version.test-support.js';

/**
 * §60B (VC-X-119, migration 0087) through the repository, the record path with stage 3 released as test-only
 * construction (recording stays off, stage 3 locked): ACC8's purchase W with a kitchen of 5,000.00 on its allocation
 * (60 months), the kitchen recorded through 2027, read back row by row, recomputed to its own entries and reproducible;
 * every stored fact of the part equal to the live inputs; the building rule of the start year among the version's rules
 * and checked at start. Synthetic data only.
 */
const actor = { actorType: 'USER', actorId: 'anna@example.com' } as const;
const eur = (amount: string) => Money.of(amount, 'EUR');
const day = (value: string) => value as BusinessDate;

describe.skipIf(databaseUrl === undefined)('a recorded version with a purchase part (§60B, migration 0087)', () => {
  const { ctx, acc8, record } = useScheduleVersionDatabase('schedule_version_purchase_part_test');
  const recorded = (outcome: Awaited<ReturnType<typeof record>>): ScheduleVersion => {
    if (outcome.kind !== 'RECORDED' && outcome.kind !== 'UNCHANGED')
      throw new Error(`${outcome.kind} ${JSON.stringify(outcome, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v))}`);
    return outcome.version;
  };
  /** ACC8 with a kitchen of 5,000.00 on W's allocation (superseding ACC8's): the kitchen's id and W's new allocation. */
  async function kitchenOnAcc8() {
    const s = await acc8();
    const kitchen = await ctx.assets.create(
      {
        mreRealmId: REALM,
        propertyReferenceId: s.pr,
        assetType: 'SEPARATE_ASSET',
        depreciationMethod: 'LINEAR_7_1',
        buildingCompletionYear: null,
        description: 'Einbauküche (synthetisch)',
        usefulLifeYears: 10,
        usefulLifeBasis: 'AfA-Tabelle (synthetisch)',
        acquiredOn: day('2026-07-01'),
        items: [],
        sourceReferences: [],
        reviewState: 'CONFIRMED',
        advisorPartyId: null,
        shorterUsefulLives: [],
        purchaseMethods: [],
        notes: null,
      },
      actor,
    );
    if (kitchen.kind !== 'CREATED') throw new Error(kitchen.kind);
    const allocation = await ctx.allocations.create(
      {
        mreRealmId: REALM,
        acquisitionId: s.w,
        totalAllocableAmount: eur('318000.00'),
        landAmount: eur('63600.00'),
        buildingAmount: eur('249400.00'),
        method: 'PURCHASE_CONTRACT',
        reviewState: 'CONFIRMED',
        effectiveDate: null,
        advisorPartyId: null,
        sourceReferences: [],
        notes: null,
        supersedes: s.allocation,
        movableParts: [
          {
            depreciationAssetId: kitchen.asset.id,
            amount: eur('5000.00'),
            remainingUsefulLifeMonths: 60,
            remainingUsefulLifeBasis: 'Alter laut Rechnung (synthetisch)',
          },
        ],
      },
      actor,
    );
    if (allocation.kind !== 'CREATED') throw new Error(allocation.kind);
    return { ...s, kitchenId: kitchen.asset.id, partAllocation: allocation.allocation.id };
  }

  it('round trip (test 1): recorded through 2027, read back it recomputes to its own entries and to the live ones, reproducible', async () => {
    const s = await kitchenOnAcc8();
    const version = recorded(await record(s.kitchenId, { throughYear: 2027 }));
    const component = version.inputs.components.find((c) => c.kind === 'PURCHASE_PART');
    expect(component?.componentId).toBe(`PURCHASE_PART:${s.w}`);
    // 5,000.00 over 60 months from July 2026: 500.00 in 2026 and 1,000.00 in 2027, A 3/5 and B 2/5.
    expect(version.years.map((y) => [y.year, y.amount])).toEqual([
      [2026, 50000n],
      [2027, 100000n],
    ]);
    expect(reproduce(version, TAX_RULES, sha256Fingerprinter)).toEqual({ reproducible: true, causes: [], years: [] });
    expect(computeVersionEntries(version.inputs, TAX_RULES, 2026, 2027)).toEqual(version.entries);
    const reread = await ctx.versions.find(s.kitchenId, REALM, version.versionId);
    expect(reread?.version.inputs).toEqual(version.inputs);
    expect(reread?.version.entries).toEqual(version.entries);
    const read = await ctx.source.read(s.kitchenId, REALM, null);
    if (read === undefined) throw new Error('no read');
    const live = liveSchedule(read, TAX_RULES, sha256Fingerprinter, TODAY, 2027);
    expect(version.entries).toEqual(live.entries.filter((e) => e.year <= 2027));
    expect(version.inputs).toEqual(truncateInputs(live.inputs, 2027));
  });

  it('every stored fact (test 2): the part’s columns hold the live inputs; the building rule of 2026 is a rule row, checked at start (test 7)', async () => {
    const s = await kitchenOnAcc8();
    const version = recorded(await record(s.kitchenId, { throughYear: 2027 }));
    const { rows } = await ctx.pool.query(
      `SELECT kind, rate_kind, useful_life_years, acquisition_id, purchase_price::text AS price, allocation_id, allocation_review_state,
              total_allocable_amount::text AS total, building_amount, movable_part_position, movable_part_amount::text AS amount,
              remaining_useful_life_months, remaining_useful_life_basis, cardinality(counted_cost_ids) AS counted, counted_costs_total::text AS counted_total,
              cardinality(excluded_cost_ids) AS excluded, excluded_costs_total::text AS excluded_total, cardinality(cost_classification_ids) AS classified,
              source_type, item_tax_year
         FROM depreciation_schedule_version_component WHERE version_id = $1`,
      [version.versionId],
    );
    expect(rows).toEqual([
      {
        kind: 'PURCHASE_PART',
        rate_kind: 'REMAINING_USEFUL_LIFE',
        useful_life_years: null,
        acquisition_id: s.w,
        price: '300000.00',
        allocation_id: s.partAllocation,
        allocation_review_state: 'CONFIRMED',
        total: '318000.00',
        building_amount: null,
        movable_part_position: 1,
        amount: '5000.00',
        remaining_useful_life_months: 60,
        remaining_useful_life_basis: 'Alter laut Rechnung (synthetisch)',
        // ACC8's costs: transfer tax and notary counted (18,000.00), financing excluded (1,200.00); the notary classified.
        counted: 2,
        counted_total: '18000.00',
        excluded: 1,
        excluded_total: '1200.00',
        classified: 1,
        source_type: null,
        item_tax_year: null,
      },
    ]);
    const parts = await ctx.pool.query(`SELECT DISTINCT rate_kind FROM depreciation_schedule_version_part WHERE version_id = $1`, [version.versionId]);
    expect(parts.rows).toEqual([{ rate_kind: 'REMAINING_USEFUL_LIFE' }]);
    expect(version.inputs.rules.map((r) => [r.ruleCode, r.firstYear, r.lastYear])).toEqual(
      expect.arrayContaining([
        ['DE_AFA_BUILDING_LINEAR', 2026, 2026],
        ['DE_AFA_MOVABLE_LINEAR', 2026, 2027],
      ]),
    );
    // The start check reads the building rule's stored hash (only this asset's versions name it in this schema): a
    // registry with it changed in place is refused.
    const db = createDatabase(ctx.pool);
    expect(await checkStoredRuleReferences(db)).toContainEqual({
      ruleCode: 'DE_AFA_BUILDING_LINEAR',
      version: version.inputs.rules.find((r) => r.ruleCode === 'DE_AFA_BUILDING_LINEAR')?.version,
    });
    const building = version.inputs.rules.find((r) => r.ruleCode === 'DE_AFA_BUILDING_LINEAR');
    const changed = new RuleRegistry(
      TAX_RULES.codes()
        .flatMap((code) => TAX_RULES.versions(code))
        .map((v) => (v.ruleCode === 'DE_AFA_BUILDING_LINEAR' && v.version === building?.version ? { ...v, title: `${v.title} (geändert)` } : v)),
    );
    await expect(checkStoredRuleReferences(db, changed)).rejects.toThrow(/DE_AFA_BUILDING_LINEAR/);
    expect(reproduce(version, changed, sha256Fingerprinter)).toMatchObject({ reproducible: false, causes: ['RULE_HASH_CHANGED'] });
  });
});
