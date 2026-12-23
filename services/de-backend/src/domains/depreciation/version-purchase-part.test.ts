import { describe, expect, it } from 'vitest';
import { RuleRegistry } from '../../shared/index.js';
import { DEPRECIATION_RULE_VERSIONS } from './rules/versions.js';
import type { RecordingStage } from './rules/de-recording-stages.js';
import type { ScheduleInput } from './schedule-model.js';
import { A, C, D, W, X, Y, acquisition, capitalized, day, eur, kitchen, ownership } from './schedule.test-support.js';
import { ADD, kitchenInput, link, own, ownersBC, part, sale } from './schedule-purchase-part.test-support.js';
import { computeVersionEntries } from './version-compute.js';
import { compareYear, reproduce } from './version-compare.js';
import { inputFingerprint, truncateInputs } from './version-fingerprint.js';
import { planRecord } from './version-record.js';
import { identity, live, readOf, recordInMemory } from './version.test-support.js';

/**
 * §60B (VC-X-119; Entscheidung des Projektinhabers, 2026-12-23, questions 1–4 as proposed): a recorded version holds
 * a purchase part (§59J). Its inputs feed the fingerprint (the counted costs and the row on the allocation included),
 * the recomputation rebuilds it from the stored inputs alone (1/R a month, the continuation after a partial sale), and
 * the building rule of its start year is a rule of the version. Recording stays behind stage 3. Synthetic.
 */
const registry = new RuleRegistry(DEPRECIATION_RULE_VERSIONS);
const today = day('2032-03-01');
const fingerprintOf = (input: ScheduleInput, year: number) => inputFingerprint(live(input, registry, year, today).inputs, year, identity);
const plan = (input: ScheduleInput, releasedStage: RecordingStage, throughYear: number) =>
  planRecord(
    {
      schedule: {
        ...readOf(input),
        purchaseChecks: [W, X].map((acquisitionId) => ({
          acquisitionId,
          status: 'NOT_ABOVE_THRESHOLD' as const,
          wegHausgeldMaintenanceNotCounted: false,
          summedSources: [],
        })),
      },
      current: null,
    },
    { throughYear, reason: 'synthetisch', expectedInputFingerprint: fingerprintOf(input, throughYear), acceptChangedYears: [] },
    { registry, fingerprinter: identity, today, recordedBy: 'anna@example.com', releasedStage },
  );
const COST = '0000dddd-0000-4000-8000-000000000041';
const withCost = (amount: string) =>
  kitchenInput({
    acquisitions: [
      acquisition(),
      sale({ costs: [{ id: COST, category: 'REAL_ESTATE_TRANSFER_TAX', amount: eur(amount), paymentStatus: 'PAID', classification: null }] }),
    ],
  });
/** C sells half of its 2/5 to D with economic transfer on 2033-07-01: the part continues on the held fraction. */
const partialSale = () =>
  kitchenInput({
    acquisitions: [
      acquisition(),
      sale(),
      acquisition({ id: Y, contractDate: day('2033-05-01'), economicTransferDate: day('2033-07-01'), sellerPartyIds: [C], allocation: null }),
    ],
    // The same Ownership rows as `kitchenInput`'s, C's ended on the day before the sale, and the two that follow it.
    ownerships: [
      ...ownersBC.slice(0, 2),
      { ...(ownersBC[2] as (typeof ownersBC)[number]), validUntil: day('2033-06-30') },
      ownership(C, '1/5', '2033-07-01', null, X),
      ownership(D, '1/5', '2033-07-01', null, Y),
    ],
  });

describe('§60B: a purchase part in a recorded version', () => {
  it('the fingerprint sees the part: its months, amount, basis text and its counted costs move it; before its first year, nothing', () => {
    const base = kitchenInput();
    const fp = fingerprintOf(base, 2031);
    expect(fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [part('600.00', 55)])] }), 2031)).not.toBe(fp);
    expect(fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [part('600.01')], '79399.99')] }), 2031)).not.toBe(fp);
    expect(
      fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [{ ...part(), remainingUsefulLifeBasis: 'Gutachten (synthetisch)' }])] }), 2031),
    ).not.toBe(fp);
    // Decided question 2: a cost whose change keeps the rounded basis still moves the fingerprint (mutation 4).
    expect(live(withCost('1.00'), registry, 2035, today).inputs.components.find((c) => c.kind === 'PURCHASE_PART')?.basis).toBe(
      live(withCost('1.01'), registry, 2035, today).inputs.components.find((c) => c.kind === 'PURCHASE_PART')?.basis,
    );
    expect(fingerprintOf(withCost('1.00'), 2031)).not.toBe(fingerprintOf(withCost('1.01'), 2031));
    // Before the part's first year (2031) the inputs do not reach it.
    expect(fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [part('600.00', 55)])] }), 2030)).toBe(fingerprintOf(base, 2030));
    const component = live(base, registry, 2035, today).inputs.components.find((c) => c.kind === 'PURCHASE_PART');
    expect(component?.purchasePart).toEqual({
      acquisitionId: X,
      allocationId: '0000bbbb-0000-4000-8000-000000000031',
      allocationReviewState: 'CONFIRMED',
      purchasePrice: 10000000n,
      totalAllocableAmount: 10000000n,
      amount: 60000n,
      remainingUsefulLifeMonths: 54,
      remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung des Verkäufers (synthetisch)',
      positionOnAllocation: 1,
      countedCostIds: [],
      countedCostsTotal: 0n,
      excludedCostIds: [],
      excludedCostsTotal: 0n,
      costClassificationIds: [],
    });
    expect(component?.basis).toBe(60000n);
    expect(component?.rate).toEqual({ kind: 'REMAINING_USEFUL_LIFE', usefulLifeYears: null });
    expect(component?.parts.map((p) => p.rateKind)).toEqual(['REMAINING_USEFUL_LIFE']);
  });

  it('released 2: refused STAGE_NOT_RELEASED; released 3: recorded, PURCHASE_PART_NOT_RECORDABLE gone (mutation 6)', () => {
    const input = kitchenInput();
    expect(plan(input, 2, 2031)).toMatchObject({ kind: 'REFUSED', refusal: { kind: 'STAGE_NOT_RELEASED' } });
    const decision = plan(input, 3, 2031);
    expect(decision.kind).toBe('RECORD');
    expect(JSON.stringify(decision, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v))).not.toContain('PURCHASE_PART_NOT_RECORDABLE');
    if (decision.kind !== 'RECORD') return;
    expect(decision.version.inputs.components.map((c) => c.kind)).toContain('PURCHASE_PART');
    expect(decision.version.entries.some((e) => e.componentId === `PURCHASE_PART:${X}` && e.amount > 0n)).toBe(true);
  });

  it('rule 9: the building rule of the start year is a rule of the version; its changed hash is RULE_HASH_CHANGED (test 7, mutation 7)', () => {
    const version = recordInMemory(kitchenInput(), registry, 2035);
    const building = version.inputs.rules.filter((r) => r.ruleCode === 'DE_AFA_BUILDING_LINEAR');
    expect(building.map((r) => [r.firstYear, r.lastYear])).toEqual([[2031, 2031]]);
    expect(version.inputs.rules.some((r) => r.ruleCode === 'DE_AFA_MOVABLE_LINEAR')).toBe(true);
    expect(reproduce(version, registry, identity)).toEqual({ reproducible: true, causes: [], years: [] });
    const changed = new RuleRegistry(
      DEPRECIATION_RULE_VERSIONS.map((v) =>
        v.ruleCode === 'DE_AFA_BUILDING_LINEAR' && v.version === building[0]?.version ? { ...v, title: `${v.title} (geändert)` } : v,
      ),
    );
    expect(reproduce(version, changed, identity)).toMatchObject({ reproducible: false, causes: ['RULE_HASH_CHANGED'] });
    // Counter-check: the kitchen without its part (through 2030) names no building rule, so the change does not reach it.
    const before = recordInMemory(kitchenInput(), registry, 2030);
    expect(before.inputs.rules.some((r) => r.ruleCode === 'DE_AFA_BUILDING_LINEAR')).toBe(false);
    expect(reproduce(before, changed, identity)).toEqual({ reproducible: true, causes: [], years: [] });
    // And the live fingerprint sees it from the part's start year: a change of the building rule reads RULE_VERSION there.
    const fp = (reg: RuleRegistry, year: number) => inputFingerprint(live(kitchenInput(), reg, year, today).inputs, year, identity);
    expect(fp(changed, 2031)).not.toBe(fp(registry, 2031));
    expect(fp(changed, 2030)).toBe(fp(registry, 2030));
  });

  for (const [name, input] of [
    ['the kitchen with C’s part', kitchenInput],
    ['C sells half of its share in 2033 (the continuation)', partialSale],
  ] as const) {
    it(`${name}: the stored inputs recompute to the derivation’s entries, to the cent (rule 6; mutations 1 and 2)`, () => {
      const state = live(input(), registry, 2040);
      const ofPart = state.entries.filter((e) => e.componentId === `PURCHASE_PART:${X}`);
      expect(ofPart.length).toBeGreaterThan(3);
      for (const through of [2031, 2033, 2034, 2035, 2040]) {
        const recomputed = computeVersionEntries(truncateInputs(state.inputs, through), registry, state.schedule.range.from, through);
        expect(recomputed).toEqual(state.entries.filter((e) => e.year <= through));
      }
    });
  }

  it('the partial sale: C’s part continues on the held half from 2033-07; unsold, it ends in 2035-12 to the cent', () => {
    const of = (input: ScheduleInput, year: number) =>
      live(input, registry, 2040)
        .entries.filter((e) => e.componentId === `PURCHASE_PART:${X}` && e.year === year)
        .reduce((s, e) => s + e.amount, 0n);
    expect(of(partialSale(), 2032)).toBe(of(kitchenInput(), 2032));
    expect(of(partialSale(), 2034)).toBeLessThan(of(kitchenInput(), 2034));
    // 54 months from 2031-07: unsold, the part ends in 2035-12 to the cent.
    expect([2031, 2032, 2033, 2034, 2035, 2036].reduce((s, y) => s + of(kitchenInput(), y), 0n)).toBe(60000n);
    expect(of(kitchenInput(), 2036)).toBe(0n);
  });

  describe('edge cases (§60B 1–6) against a version through 2035', () => {
    const v1 = () => recordInMemory(kitchenInput(), registry, 2035);
    const compare = (input: ScheduleInput, year: number) => compareYear(v1(), live(input, registry, 2035), year, identity);
    const partChange = (input: ScheduleInput, year: number) => compare(input, year).components.find((c) => c.componentId === `PURCHASE_PART:${X}`)?.change;

    it('unchanged inputs: every year UNCHANGED (counter-check of the cases below)', () => {
      for (const year of [2030, 2031, 2035]) expect([year, compare(kitchenInput(), year).state]).toEqual([year, 'UNCHANGED']);
    });

    it('1: the allocation superseded, with the part (another id) INPUTS_CHANGED, without it REMOVED; the years before the part untouched', () => {
      const superseded = (parts: ReturnType<typeof part>[], building: string) => {
        const s = sale({}, parts, building);
        return kitchenInput({
          acquisitions: [
            acquisition(),
            { ...s, allocation: { ...(s.allocation as NonNullable<typeof s.allocation>), id: '0000bbbb-0000-4000-8000-000000000032' } },
          ],
        });
      };
      expect(compare(superseded([part()], '79400.00'), 2031).state).toBe('CHANGED_SINCE_RECORDED');
      expect(partChange(superseded([part()], '79400.00'), 2031)).toBe('INPUTS_CHANGED');
      expect(partChange(superseded([], '80000.00'), 2031)).toBe('REMOVED');
      expect(compare(superseded([part()], '79400.00'), 2030).state).toBe('UNCHANGED');
    });

    it('2: a cost of the purchase changed, the rounded basis kept: the years from the start read changed (decided question 2)', () => {
      const v = recordInMemory(withCost('1.00'), registry, 2035);
      const now = live(withCost('1.01'), registry, 2035);
      expect(compareYear(v, now, 2031, identity)).toMatchObject({ state: 'CHANGED_SINCE_RECORDED', amountChanged: false, causes: ['INPUTS'] });
      expect(compareYear(v, live(withCost('1.00'), registry, 2035), 2031, identity).state).toBe('UNCHANGED');
    });

    it('3: a share sold after recording: the years from the month of the sale changed, those before UNCHANGED', () => {
      expect(compare(partialSale(), 2032).state).toBe('UNCHANGED');
      expect(compare(partialSale(), 2033)).toMatchObject({ state: 'CHANGED_SINCE_RECORDED', amountChanged: true });
    });

    it('4: a later addition to the same asset: both components stored, the addition naming the part’s Acquisition', () => {
      const addition = capitalized(
        ADD,
        '2031-10-08',
        '1500.00',
        [
          [A, '3/5'],
          [C, '2/5'],
        ],
        {
          taxCategory: 'OTHER_EXPENSE',
          performance: { from: day('2031-10-08'), until: day('2031-10-08') },
        },
      );
      const input = kitchenInput({ asset: kitchen({ items: [link(own), link(addition, 'ADDITION')] }), capitalizedItems: [own, addition] });
      const version = recordInMemory(input, registry, 2035);
      expect(version.inputs.components.map((c) => c.kind).sort()).toEqual(['CAPITALIZED_ITEM', 'CAPITALIZED_ITEM', 'PURCHASE_PART']);
      expect(version.inputs.components.find((c) => c.kind === 'PURCHASE_PART')?.purchasePart?.amount).toBe(60000n);
      const flag = live(input, registry, 2035).schedule.review.info.find((o) => o.code === 'ADDITION_OWNER_START_TO_VERIFY');
      expect(flag).toBeDefined();
      expect(JSON.stringify(live(input, registry, 2035).schedule.components)).toContain(`"purchasePartAcquisitionId":"${X}"`);
    });

    it('5: two parts of two Acquisitions: two components, each with its own row and owner parts, reproducible', () => {
      const second = sale(
        { id: Y, economicTransferDate: day('2032-01-01'), sellerPartyIds: [A], acquiredShare: { numerator: 1, denominator: 5 } },
        [part('300.00', 48)],
        '79700.00',
      );
      const ownerships = [
        ownership(A, '3/5', '2026-07-01', '2031-12-31', W),
        ownership(A, '2/5', '2032-01-01', null, W),
        ...ownersBC.slice(1),
        ownership(D, '1/5', '2032-01-01', null, Y),
      ];
      const version = recordInMemory(kitchenInput({ ownerships, acquisitions: [acquisition(), sale(), second] }), registry, 2035);
      const parts = version.inputs.components.filter((c) => c.kind === 'PURCHASE_PART');
      expect(parts.map((c) => [c.componentId, c.purchasePart?.amount, c.parts.map((p) => p.ownerPartyId)])).toEqual([
        [`PURCHASE_PART:${X}`, 60000n, [C]],
        [`PURCHASE_PART:${Y}`, 30000n, [D]],
      ]);
      expect(reproduce(version, registry, identity)).toEqual({ reproducible: true, causes: [], years: [] });
    });

    it('6: the asset voided after recording: the live part not computable, the years read changed; the version keeps its rows', () => {
      const version = v1();
      const voided = live(kitchenInput({ asset: kitchen({ status: 'VOID', items: [link(own)] }) }), registry, 2035);
      expect(compareYear(version, voided, 2031, identity).state).toBe('CHANGED_SINCE_RECORDED');
      expect(version.inputs.components.some((c) => c.kind === 'PURCHASE_PART')).toBe(true);
    });
  });
});
