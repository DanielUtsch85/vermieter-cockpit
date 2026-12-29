import { RuleRegistry, type Money } from '../../shared/index.js';
import type { DepreciationAsset } from './asset.js';
import { DE_AFA_BUILDING_LINEAR_V1, DE_AFA_BUILDING_LINEAR_V2, type BuildingLinearParameters } from './rules/de-afa-building-linear.js';
import { DEPRECIATION_RULE_VERSIONS } from './rules/versions.js';
import {
  deriveSchedule,
  type ComponentYear,
  type DepreciationSchedule,
  type ScheduleAcquisition,
  type ScheduleComponent,
  type ScheduleInput,
} from './schedule.js';
import { A, acquisition, asset, day, eur, ownership } from './schedule.test-support.js';

/**
 * The helpers of the purchase schedule's tests (api-design.md §59A): `schedule.test.ts`, `schedule-tenure.test.ts` and
 * `schedule-rules.test.ts`. Moved out of `schedule.test.ts` unchanged (issue #191); no `expect` here.
 */
export const registry = new RuleRegistry(DEPRECIATION_RULE_VERSIONS);
export const derive = (input: ScheduleInput, reg: RuleRegistry = registry) => deriveSchedule(input, reg);
export const amount = (m: Money | null | undefined) => (m === null || m === undefined ? null : m.amount);
export const component = (s: DepreciationSchedule, i = 0) => s.components[i] as ScheduleComponent;
export const yearOf = (c: ScheduleComponent, year: number) => c.years.find((y) => y.year === year) as ComponentYear;
export const ownerIn = (y: ComponentYear, partyId: string) => y.owners.find((o) => o.ownerPartyId === partyId);
export const codes = (flags: readonly { code: string }[]) => flags.map((f) => f.code);
export const cents = (m: Money | null | undefined) => BigInt((m?.amount ?? '0').replace('.', ''));
/** A registry whose rule versions both carry other parameters. */
export const withParameters = (change: (p: BuildingLinearParameters) => BuildingLinearParameters) =>
  new RuleRegistry([
    { ...DE_AFA_BUILDING_LINEAR_V1, parameters: change(DE_AFA_BUILDING_LINEAR_V1.parameters) },
    { ...DE_AFA_BUILDING_LINEAR_V2, parameters: change(DE_AFA_BUILDING_LINEAR_V2.parameters) },
  ]);
/**
 * §59G: Part 1's guard as a test registry (`fromEvidenceYear` and `subsequentCostRate.shorterLife` at `NOT_COMPUTABLE`),
 * the other value of each parameter Part 2 changed; the rule itself carries Part 2's values.
 */
/**
 * §59G before §59I (VC-X-102): the switch at January of the Stichtag's year (`FROM_JANUARY`), no first open year, a
 * document's date never read; the figures of §59G's examples, kept testable as the other values of the parameters §59I set.
 */
export const before59I = (p: BuildingLinearParameters): BuildingLinearParameters => ({
  ...p,
  shorterUsefulLife: {
    ...p.shorterUsefulLife,
    evidenceYearCounts: 'FROM_JANUARY',
    switchNotBefore: 'NONE',
    lateDocument: 'NONE',
    lateEvidenceRelease: { ...p.shorterUsefulLife.lateEvidenceRelease, firstOpenYear: false, confirmedValues: 'NOT_REQUIRED' },
  },
});
export const registry59G = withParameters(before59I);
/** A registry of §59G before §59I with other parameters besides (`before59I` first). */
export const withParameters59G = (change: (p: BuildingLinearParameters) => BuildingLinearParameters) => withParameters((p) => change(before59I(p)));
export const derive59G = (input: ScheduleInput, reg: RuleRegistry = registry59G) => deriveSchedule(input, reg);
export const part1Registry = withParameters((q) => ({
  ...before59I(q),
  shorterUsefulLife: { ...before59I(q).shorterUsefulLife, fromEvidenceYear: 'NOT_COMPUTABLE' },
  subsequentCostRate: { ...q.subsequentCostRate, shorterLife: 'NOT_COMPUTABLE' },
}));
/** A sole owner A of `acq` (1/1) from its transfer date. */
export const sole = (acq: Partial<ScheduleAcquisition>, assetFacts: Partial<DepreciationAsset> = {}, extra: Partial<ScheduleInput> = {}): ScheduleInput => {
  const a = acquisition(acq);
  return {
    asset: asset(assetFacts),
    acquisitions: [a],
    ownerships: [ownership(A, '1/1', a.economicTransferDate ?? a.contractDate, null, a.id)],
    today: day('2026-10-30'),
    from: 2000,
    to: 2100,
    ownerPartyId: null,
    ...extra,
  };
};
/** An Acquisition whose basis is exactly `basis` (price = total = building, no costs). */
export const exactBasis = (basis: string, overrides: Partial<ScheduleAcquisition> = {}): Partial<ScheduleAcquisition> => ({
  purchasePrice: eur(basis),
  costs: [],
  allocation: {
    id: '0000bbbb-0000-4000-8000-000000000031',
    method: 'PURCHASE_CONTRACT',
    reviewState: 'CONFIRMED',
    totalAllocableAmount: eur(basis),
    buildingAmount: eur(basis),
  },
  ...overrides,
});
/** A deterministic generator (synthetic inputs, reproducible failures). */
export function random(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state % max;
  };
}
/**
 * §59I amendment (VC-X-111): the input with every `ADVISOR_CONFIRMED` late entry released with the values its block shows
 * (the client copies them from the schedule, rule 3); an entry whose block has no `S` or `R_i` stays without values.
 */
export const releasedInput = (input: ScheduleInput, reg: RuleRegistry = registry): ScheduleInput => {
  const blocks = deriveSchedule(input, reg).components.flatMap((c) => {
    const b = (c as ScheduleComponent).shorterUsefulLifeRelease ?? null;
    return b === null || b.switchMonth === null || b.residualValues === null
      ? []
      : [[b.acquisitionId, { switchMonth: b.switchMonth, lastMonth: b.lastMonth, residualValues: b.residualValues, switchYearForecast: true }] as const];
  });
  const values = new Map(blocks);
  const entries = input.asset.shorterUsefulLives.map((e) =>
    e.reviewState === 'ADVISOR_CONFIRMED' && values.has(e.acquisitionId) ? { ...e, releasedValues: values.get(e.acquisitionId) ?? null } : e,
  );
  return { ...input, asset: { ...input.asset, shorterUsefulLives: entries } };
};
/** Derives the input once its late entries are released with the shown values (`releasedInput`). */
export const deriveReleased = (input: ScheduleInput, reg: RuleRegistry = registry) => deriveSchedule(releasedInput(input, reg), reg);
