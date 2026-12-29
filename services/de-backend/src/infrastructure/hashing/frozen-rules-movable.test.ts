import { describe, expect, it } from 'vitest';
import { DE_AFA_MOVABLE_LINEAR_V1, ruleVersionHash } from '../../domains/depreciation/index.js';
import type { BusinessDate } from '../../shared/index.js';
import { sha256Fingerprinter } from './sha256-fingerprinter.js';

/**
 * The counter-checks of the movable rule's in-place changes (§59H, §59J, VC-X-147), moved out of `frozen-rules.test.ts`
 * unchanged to keep that file within the size limit (coding-guidelines.md §3; VC-X-160). The pinned hash of
 * `DE_AFA_MOVABLE_LINEAR@1` stays in `frozen-rules.test.ts`'s `PINNED`.
 */
/** The change note of §59H (VC-X-101) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const ADDITION_NOTE =
  '; in place 2026-12-19: basis.laterItems.addition (api-design §59H, VC-X-101), Steuerrecherche 2026-12-18, S-C1 und S-C2, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-18; Entscheidung des Projektinhabers, 2026-12-18';
/** The change note of §59J (VC-X-114) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const PURCHASE_PART_NOTE =
  '; in place 2026-12-22: purchasePart (api-design §59J, VC-X-114), Steuerrecherche 2026-12-22, S-F1, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-22; Entscheidung des Projektinhabers, 2026-12-22';
/** The change note of §59J's amendment of 2026-12-27 (VC-X-147, G4) in `DE_AFA_MOVABLE_LINEAR@1`'s `source`. */
const G4_NOTE =
  '; in place 2026-12-27: purchasePart.costs and purchasePart.toVerify (api-design §59J Amendment of 2026-12-27, VC-X-147), Steuerrecherche 2026-12-27, S-G4, mündlich bestätigt durch den Steuerberater, laut Projektinhaber am 2026-12-27; Entscheidung des Projektinhabers, 2026-12-27';
/** `DE_AFA_MOVABLE_LINEAR@1` as it was before VC-X-147: without `purchasePart.costs`, `.toVerify` and their change note. */
const beforeG4 = (v: typeof DE_AFA_MOVABLE_LINEAR_V1) => {
  const { costs: _costs, toVerify: _toVerify, ...purchasePart } = v.parameters.purchasePart;
  return { ...v, parameters: { ...v.parameters, purchasePart }, source: v.source.replace(G4_NOTE, '') } as unknown as typeof DE_AFA_MOVABLE_LINEAR_V1;
};
/** `DE_AFA_MOVABLE_LINEAR@1` as it was before §59J: without `purchasePart` and its change note (and before VC-X-147). */
const beforePurchasePart = (v: typeof DE_AFA_MOVABLE_LINEAR_V1) => {
  const old = beforeG4(v);
  const { purchasePart: _added, ...parameters } = old.parameters;
  return { ...old, parameters, source: old.source.replace(PURCHASE_PART_NOTE, '') } as unknown as typeof DE_AFA_MOVABLE_LINEAR_V1;
};

describe('the frozen rule versions (§60): the movable rule', () => {
  it('counter-checks on a copy of the movable rule (§59H): without the addition and its change note the former pinned 85d92963…f06a; each addition value moves the hash', () => {
    const v = beforePurchasePart(DE_AFA_MOVABLE_LINEAR_V1);
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    const addition = v.parameters.basis.laterItems.addition;
    // Mutation 11 of §59H: the legalBasis of LATER_ADDITION_RESIDUAL_METHOD is the rule's, pinned here.
    expect(addition).toEqual({
      method: 'RESIDUAL_PLUS_ADDITION_OVER_REMAINING_LIFE',
      from: 'START_OF_ADDITION_YEAR',
      legalBasis: 'R 7.4 Abs. 9 S. 1, 3 EStR; Bestätigung 18.12.2026',
    });
    expect(v.parameters.basis.laterItems.verified).toBe(false);
    expect(v.source).toContain(ADDITION_NOTE);
    const { addition: _added, ...laterItems } = v.parameters.basis.laterItems;
    const before = { ...v, parameters: { ...v.parameters, basis: { ...v.parameters.basis, laterItems } }, source: v.source.replace(ADDITION_NOTE, '') };
    expect(hash(before as unknown as typeof v)).toBe('85d929633060b63636187e42a65e5856bdc58c65f86bd1ae22284a8278b1f06a');
    const changed = (a: Partial<typeof addition>) => ({
      ...v,
      parameters: { ...v.parameters, basis: { ...v.parameters.basis, laterItems: { ...v.parameters.basis.laterItems, addition: { ...addition, ...a } } } },
    });
    for (const a of [{ from: 'START_OF_ADDITION_MONTH' }, { legalBasis: 'R 7.4 Abs. 9 EStR' }, { method: 'OWN_SERIES' }]) {
      expect(hash(changed(a as Partial<typeof addition>))).not.toBe(hash(v));
    }
    expect(hash({ ...v, effectiveTo: '2099-12-31' as BusinessDate })).toBe(hash(v));
  });

  it('counter-checks on a copy of the movable rule (§59J): without purchasePart and its change note the former pinned c7f30cb8…1cc; each value moves the hash', () => {
    const v = DE_AFA_MOVABLE_LINEAR_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    // Decided questions 2 and 7: the statement in months, from the buyer's month of economic transfer.
    expect(v.parameters.purchasePart).toEqual({
      usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' },
      start: 'BUYER_ECONOMIC_TRANSFER_MONTH',
      costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED',
      toVerify: 'CONFIRMED_PER_ACQUISITION',
    });
    expect(v.source).toContain(PURCHASE_PART_NOTE);
    expect(hash(beforePurchasePart(v))).toBe('c7f30cb8463559389339891ef678c28a534803160a00d0e4c00b86b0ff43b1cc');
    const changed = (purchasePart: unknown) => ({ ...v, parameters: { ...v.parameters, purchasePart } }) as unknown as typeof v;
    const g4 = { costs: 'SHARED_BY_QUOTA_PROPERTY_ONLY_EXCLUDED', toVerify: 'CONFIRMED_PER_ACQUISITION' };
    for (const p of [
      { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'YEARS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH', ...g4 },
      { usefulLife: { from: 'ASSET', unit: 'MONTHS' }, start: 'BUYER_ECONOMIC_TRANSFER_MONTH', ...g4 },
      { usefulLife: { from: 'PURCHASE_PART_STATEMENT', unit: 'MONTHS' }, start: 'ACQUIRED_ON', ...g4 },
    ]) {
      expect(hash(changed(p))).not.toBe(hash(v));
    }
  });

  it('counter-checks on a copy of the movable rule (§59J amendment, VC-X-147): without costs, toVerify and their change note the former pinned 147f9dc5…2e7a; each value moves the hash', () => {
    const v = DE_AFA_MOVABLE_LINEAR_V1;
    const hash = (rule: typeof v) => ruleVersionHash(rule, sha256Fingerprinter);
    expect(v.source).toContain(G4_NOTE);
    expect(hash(beforeG4(v))).toBe('147f9dc5e35ede88bda82fdd61de3b602ad0c063402ae87bc85d290fb77b2e7a');
    const changed = (patch: Record<string, string>) =>
      ({ ...v, parameters: { ...v.parameters, purchasePart: { ...v.parameters.purchasePart, ...patch } } }) as unknown as typeof v;
    for (const p of [{ costs: 'ALL_BY_QUOTA' }, { toVerify: 'ADVISOR_ANSWER' }]) {
      expect(hash(changed(p))).not.toBe(hash(v));
    }
  });
});
