import { describe, expect, it } from 'vitest';
import { RuleRegistry } from '../../shared/index.js';
import { DEPRECIATION_RULE_VERSIONS } from './rules/versions.js';
import type { RecordingStage } from './rules/de-recording-stages.js';
import type { ScheduleInput } from './schedule-model.js';
import { acquisition, day, W, X } from './schedule.test-support.js';
import { kitchenInput, part, sale } from './schedule-purchase-part.test-support.js';
import { inputFingerprint } from './version-fingerprint.js';
import { planRecord } from './version-record.js';
import { identity, live, readOf } from './version.test-support.js';

/**
 * §59J (VC-X-114) and §60: a purchase part feeds the input fingerprint and the comparison of a live schedule, and is
 * never recorded. With stage 3 released, a run with one is refused `SCHEDULE_NOT_COMPLETE` naming the part with
 * `PURCHASE_PART_NOT_RECORDABLE` (the proposal of the PR, for the owner); below stage 3 the stage refuses first. Synthetic.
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

describe('§59J in recorded versions (§60)', () => {
  it('the fingerprint sees the part: its months, its amount and its basis text move it; through a year before it, nothing', () => {
    const base = kitchenInput();
    const fp = fingerprintOf(base, 2031);
    expect(fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [part('600.00', 55)])] }), 2031)).not.toBe(fp);
    expect(fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [part('600.01')], '79399.99')] }), 2031)).not.toBe(fp);
    expect(
      fingerprintOf(kitchenInput({ acquisitions: [acquisition(), sale({}, [{ ...part(), remainingUsefulLifeBasis: 'Gutachten (synthetisch)' }])] }), 2031),
    ).not.toBe(fp);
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
    });
    expect(component?.basis).toBe(60000n);
  });

  it('released 3: refused SCHEDULE_NOT_COMPLETE with PURCHASE_PART_NOT_RECORDABLE; released 2: the stage refuses first; before the part it records', () => {
    const input = kitchenInput();
    expect(plan(input, 3, 2031)).toEqual({
      kind: 'REFUSED',
      refusal: {
        kind: 'SCHEDULE_NOT_COMPLETE',
        details: { reasons: [], years: [], components: [{ componentId: `PURCHASE_PART:${X}`, reasons: ['PURCHASE_PART_NOT_RECORDABLE'] }] },
      },
    });
    expect(plan(input, 2, 2031)).toMatchObject({ kind: 'REFUSED', refusal: { kind: 'STAGE_NOT_RELEASED' } });
    // Counter-check: through 2030 the part has no year in the run, so the kitchen's own years record.
    expect(plan(input, 3, 2030).kind).toBe('RECORD');
  });
});
