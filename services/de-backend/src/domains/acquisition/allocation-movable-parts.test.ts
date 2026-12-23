import { describe, expect, it } from 'vitest';
import { TAX_RULES } from '../tax-rules/index.js';
import { Money, type BusinessDate } from '../../shared/index.js';
import {
  allocatedSum,
  allocationFingerprint,
  checkAdvisorReasonOnly,
  checkMovableParts,
  type LandBuildingAllocation,
  type MovablePart,
  type MovablePartAsset,
  type NewAllocation,
} from './allocation.js';
import { comparisonDeviation, plausibilityFlags, type PlausibilitySubject } from './allocation-plausibility.js';

/**
 * §59J (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22): the movable parts in the allocation's domain rules,
 * the sum, the fingerprint, the refusals of edge case 1 in their order, the reason-only check of §58T rule 3, and §58T
 * with movable parts (rule 7). Synthetic figures.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const PR = 'pr-1';
const part = (id = 'k1', amount = '5000.00', months = 54): MovablePart => ({
  depreciationAssetId: id,
  amount: eur(amount),
  remainingUsefulLifeMonths: months,
  remainingUsefulLifeBasis: 'Alter laut Rechnung (synthetisch)',
});
const base: NewAllocation = {
  mreRealmId: 'r',
  acquisitionId: 'a',
  totalAllocableAmount: eur('100000.00'),
  landAmount: eur('20000.00'),
  buildingAmount: eur('75000.00'),
  method: 'OTHER',
  reviewState: 'UNREVIEWED',
  effectiveDate: null,
  advisorPartyId: null,
  sourceReferences: [],
  notes: null,
  supersedes: null,
};

describe('the movable parts of an allocation (§59J)', () => {
  it('allocatedSum: land + building + every part', () => {
    expect(allocatedSum({ ...base, movableParts: [part()] }).equals(eur('100000.00'))).toBe(true);
    expect(allocatedSum({ ...base, movableParts: [part('k1', '2000.00'), part('k2', '3000.00')] }).equals(eur('100000.00'))).toBe(true);
    expect(allocatedSum(base).equals(eur('95000.00'))).toBe(true);
    expect(allocatedSum({ ...base, movableParts: [] }).equals(eur('95000.00'))).toBe(true);
  });

  it('the fingerprint: absent and [] alike (as before §59J); every field of a part and the order count', () => {
    const fp = (parts?: MovablePart[]) => allocationFingerprint(parts === undefined ? base : { ...base, movableParts: parts });
    expect(fp([])).toBe(fp());
    const one = fp([part()]);
    expect(one).not.toBe(fp());
    expect(fp([part('k2')])).not.toBe(one);
    expect(fp([part('k1', '5000.01')])).not.toBe(one);
    expect(fp([part('k1', '5000.00', 55)])).not.toBe(one);
    expect(fp([{ ...part(), remainingUsefulLifeBasis: 'anders (synthetisch)' }])).not.toBe(one);
    expect(fp([part('k1', '2000.00'), part('k2', '3000.00')])).not.toBe(fp([part('k2', '3000.00'), part('k1', '2000.00')]));
    // Counter-check: the same part twice computed gives the same fingerprint.
    expect(fp([part()])).toBe(one);
  });

  it('checkMovableParts: the first part in order; unknown, then not separate, then another PropertyReference, then VOID', () => {
    const asset = (over: Partial<MovablePartAsset>): MovablePartAsset => ({
      id: 'k1',
      assetType: 'SEPARATE_ASSET',
      status: 'ACTIVE',
      propertyReferenceId: PR,
      ...over,
    });
    const assets = (...list: MovablePartAsset[]) => new Map(list.map((a) => [a.id, a]));
    const refusal = (reason: string, position: number, depreciationAssetId: string) => ({ kind: 'MOVABLE_PART_ASSET', reason, position, depreciationAssetId });
    expect(checkMovableParts([part('k1'), part('k2')], assets(asset({})), PR)).toEqual(refusal('NOT_FOUND', 1, 'k2'));
    expect(checkMovableParts([part()], assets(asset({ assetType: 'BUILDING', propertyReferenceId: 'other', status: 'VOID' })), PR)).toEqual(
      refusal('ASSET_NOT_SEPARATE', 0, 'k1'),
    );
    expect(checkMovableParts([part()], assets(asset({ propertyReferenceId: 'other', status: 'VOID' })), PR)).toEqual(refusal('ASSET_OTHER_PROPERTY', 0, 'k1'));
    expect(checkMovableParts([part()], assets(asset({ status: 'VOID' })), PR)).toEqual(refusal('ASSET_VOID', 0, 'k1'));
    // Counter-check: an ACTIVE separate asset of the PropertyReference.
    expect(checkMovableParts([part()], assets(asset({})), PR)).toBeUndefined();
    expect(checkMovableParts([], assets(), PR)).toBeUndefined();
  });

  it('§58T rule 3: a changed or removed part is a genuine re-confirmation, the same parts with only a reason are refused', () => {
    const superseded = {
      ...base,
      id: 'e1',
      reviewState: 'ADVISOR_CONFIRMED',
      effectiveDate: '2026-07-01' as BusinessDate,
      comparison: null,
      deviationReason: null,
      movableParts: [part()],
    } as unknown as LandBuildingAllocation;
    const next = {
      ...base,
      reviewState: 'ADVISOR_CONFIRMED',
      effectiveDate: '2026-07-01' as BusinessDate,
      deviationReason: 'Grund (synthetisch)',
      movableParts: [part()],
    } as const;
    expect(checkAdvisorReasonOnly(superseded, next)).toEqual({ kind: 'REVIEW_STATE_NOT_ALLOWED', supersededAllocationId: 'e1' });
    expect(checkAdvisorReasonOnly(superseded, { ...next, movableParts: [part('k1', '5000.00', 60)] })).toBeUndefined();
    expect(checkAdvisorReasonOnly(superseded, { ...next, movableParts: [] })).toBeUndefined();
    expect(checkAdvisorReasonOnly(superseded, { ...next, movableParts: [part('k2')] })).toBeUndefined();
  });
});

describe('§58T with movable parts (§59J rule 7)', () => {
  // Synthetic: land 20,000, building 30,000, movable 50,000; an appraisal of land 40 %.
  const subject = (over: Partial<PlausibilitySubject> = {}): PlausibilitySubject => ({
    id: 'E7',
    method: 'PURCHASE_CONTRACT',
    reviewState: 'CONFIRMED',
    effectiveDate: '2026-07-01' as BusinessDate,
    totalAllocableAmount: eur('100000.00'),
    landAmount: eur('20000.00'),
    buildingAmount: eur('30000.00'),
    comparison: { method: 'APPRAISAL', landValue: eur('40000.00'), buildingValue: eur('60000.00'), sourceReferences: ['Gutachten (synthetisch)'] },
    deviationReason: null,
    ...over,
  });

  it('no warning and deviation 0 against land + building; against the total it would have warned (the mutation)', () => {
    expect(plausibilityFlags(subject(), TAX_RULES)).toEqual([]);
    expect(comparisonDeviation(eur('50000.00'), eur('20000.00'), subject().comparison as never)).toEqual({
      deviation: '0.0000',
      relativeDeviation: '0.0000',
      direction: null,
    });
    // The same split against the total (land 20 % against 40 %) is what rule 7 forbids.
    expect(comparisonDeviation(eur('100000.00'), eur('20000.00'), subject().comparison as never).direction).toBe('LAND_SHARE_LOWER');
  });

  it('a deviation within land and building is still found, and its share is of land + building', () => {
    const [flag] = plausibilityFlags(subject({ landAmount: eur('10000.00'), buildingAmount: eur('40000.00') }), TAX_RULES);
    expect(flag).toMatchObject({
      code: 'ALLOCATION_DEVIATES_FROM_COMPARISON',
      level: 'OPEN',
      details: { allocationLandShare: '0.2000', comparisonLandShare: '0.4000', deviation: '0.2000', direction: 'LAND_SHARE_LOWER' },
    });
  });
});
