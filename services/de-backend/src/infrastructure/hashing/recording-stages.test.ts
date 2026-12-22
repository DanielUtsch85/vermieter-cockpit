import { describe, expect, it } from 'vitest';
import { DE_RECORDING_STAGES_V1, DE_RECORDING_STAGES_V2, RECORDING_STAGE_RULES, ruleVersionHash } from '../../domains/depreciation/index.js';
import { TAX_RULES } from '../../domains/tax-rules/index.js';
import { sha256Fingerprinter } from './sha256-fingerprinter.js';

/**
 * `DE_RECORDING_STAGES@1` (VC-X-45, api-design.md §60A, A3): data in a registry of its own, pinned here by its hash so
 * that a change of the mapping is a new version (`@2`), never an edit in place. It is not in `TAX_RULES`, so it is not
 * one of the frozen calculation rules (`frozen-rules.test.ts`), no component's year names it, and no input fingerprint
 * or recorded version covers it.
 */
const PINNED = '24fafc1ed3fcd06f42d7bc3bf87306e20eb282597947425b44ac4347b07be247';
/**
 * `DE_RECORDING_STAGES@2` (§59J, VC-X-114; Entscheidung des Projektinhabers, 2026-12-22, question 6): `@1`'s mapping plus
 * `MOVABLE_ASSET_PURCHASE_PART` in stage 3. `@1` keeps its pin: its `effectiveTo` (the day before `@2`) is not hashed.
 */
const PINNED_V2 = '8b4f8f10de8335ea60032b48c147b9c0e11e7c888e907538c107a0b7eb24ee0a';

describe('DE_RECORDING_STAGES@1 (§60A)', () => {
  it('keeps its pinned hash', () => {
    expect(ruleVersionHash(DE_RECORDING_STAGES_V1, sha256Fingerprinter)).toBe(PINNED);
  });

  it('lives in its own registry, never in TAX_RULES (not frozen, not fingerprinted)', () => {
    expect(RECORDING_STAGE_RULES.find({ ruleCode: 'DE_RECORDING_STAGES', version: 1 })).toBe(DE_RECORDING_STAGES_V1);
    expect(TAX_RULES.codes()).not.toContain('DE_RECORDING_STAGES');
  });

  it('counter-check: a changed stage of one criterion changes the hash', () => {
    const criteria = DE_RECORDING_STAGES_V1.parameters.criteria.map((c) => (c.code === 'CAPITALIZED_ITEM' ? { ...c, stage: 3 as const } : c));
    expect(ruleVersionHash({ ...DE_RECORDING_STAGES_V1, parameters: { criteria } }, sha256Fingerprinter)).not.toBe(PINNED);
  });
});

describe('DE_RECORDING_STAGES@2 (§59J)', () => {
  it('keeps its pinned hash; @1 ends the day before @2 starts, both in the registry', () => {
    expect(ruleVersionHash(DE_RECORDING_STAGES_V2, sha256Fingerprinter)).toBe(PINNED_V2);
    // `effectiveTo` is exclusive (`RuleRegistry.select`): @1 applies through 2026-12-22.
    expect(DE_RECORDING_STAGES_V1.effectiveTo).toBe('2026-12-23');
    expect(DE_RECORDING_STAGES_V2.effectiveFrom).toBe('2026-12-23');
    expect(RECORDING_STAGE_RULES.select('DE_RECORDING_STAGES', '2026-12-22' as never)).toBe(DE_RECORDING_STAGES_V1);
    expect(RECORDING_STAGE_RULES.select('DE_RECORDING_STAGES', '2026-12-23' as never)).toBe(DE_RECORDING_STAGES_V2);
  });

  it("@1's mapping unchanged, MOVABLE_ASSET_PURCHASE_PART added in stage 3 (mutation 11 of §59J)", () => {
    expect(DE_RECORDING_STAGES_V2.parameters.criteria.slice(0, -1)).toEqual(DE_RECORDING_STAGES_V1.parameters.criteria);
    expect(DE_RECORDING_STAGES_V2.parameters.criteria.at(-1)).toEqual({ code: 'MOVABLE_ASSET_PURCHASE_PART', stage: 3 });
    expect(DE_RECORDING_STAGES_V1.parameters.criteria.map((c) => c.code)).not.toContain('MOVABLE_ASSET_PURCHASE_PART');
  });

  it('counter-check: the purchase part in stage 2 changes the hash', () => {
    const criteria = DE_RECORDING_STAGES_V2.parameters.criteria.map((c) => (c.code === 'MOVABLE_ASSET_PURCHASE_PART' ? { ...c, stage: 2 as const } : c));
    expect(ruleVersionHash({ ...DE_RECORDING_STAGES_V2, parameters: { criteria } }, sha256Fingerprinter)).not.toBe(PINNED_V2);
  });
});
