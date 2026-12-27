import { describe, expect, it } from 'vitest';
import type { Money } from '../../shared/index.js';
import { confirmationStateOf, purchasePartConfirmationText, type PurchasePartConfirmationInputs } from '../acquisition/index.js';
import type { CapitalizedItem } from './capitalized-item.js';
import type { PurchasePartComponent, ScheduleAcquisition, ScheduleCost, ScheduleInput } from './schedule-model.js';
import { A, D, W, X, Y, acc8, acquisition, day, eur, kitchen, ownership } from './schedule.test-support.js';
import { codes, derive } from './schedule-items.test-support.js';
import { link, own, ownersBC, part, sale } from './schedule-purchase-part.test-support.js';

/**
 * §59J amendment of 2026-12-27 (VC-X-147, G4; Entscheidung des Projektinhabers, 2026-12-27, Abend, questions 1–5 as
 * proposed): incidental costs per kind through the schedule (edge cases 1 and 2) and the confirmation per Acquisition
 * (rule 4; edge cases 5–8). G4a's second case (synthetic): C buys for 200,000.00 with a kitchen part of 6,000.00 and a
 * remaining life of 54 months from 2031-07; land 38,800.00, building 155,200.00; Grunderwerbsteuer 12,000.00
 * property-only, notary 8,000.00 shared.
 */
// The domain compares fingerprints only; the SHA-256 over this text is the infrastructure's (domains/ imports no hash).
const FP = (inputs: PurchasePartConfirmationInputs) => purchasePartConfirmationText(inputs);
const RETT = '0000f147-0000-4000-8000-000000000051';
const NOTARY = '0000f147-0000-4000-8000-000000000052';
const cost = (
  id: string,
  category: string,
  amount: string,
  share: 'SHARED' | 'PROPERTY_ONLY',
  classificationId = `${id.slice(0, -2)}6${id.slice(-1)}`,
): ScheduleCost => ({
  id,
  category,
  amount: eur(amount),
  paymentStatus: 'PAID',
  classification: { id: classificationId, reviewState: 'CONFIRMED', parts: [{ purpose: 'OWNERSHIP_TRANSFER', amount: eur(amount) }], movablePartShare: share },
});
const g4aCosts = (rett: 'SHARED' | 'PROPERTY_ONLY' = 'PROPERTY_ONLY') => [
  cost(RETT, 'REAL_ESTATE_TRANSFER_TAX', '12000.00', rett),
  cost(NOTARY, 'NOTARY', '8000.00', 'SHARED'),
];
const g4aSale = (overrides: Partial<ScheduleAcquisition> = {}, costs = g4aCosts()): ScheduleAcquisition => {
  const base = sale({ purchasePrice: eur('200000.00'), costs }, [part('6000.00', 54)], '155200.00');
  return {
    ...base,
    allocation: { ...(base.allocation as NonNullable<ScheduleAcquisition['allocation']>), totalAllocableAmount: eur('200000.00'), landAmount: eur('38800.00') },
    ...overrides,
  };
};
const inputsOf = (a: ScheduleAcquisition): PurchasePartConfirmationInputs => ({
  allocationId: a.allocation?.id as string,
  movableParts: a.allocation?.movableParts ?? [],
  costs: a.costs.map((c) => ({
    id: c.id,
    classification: c.classification === null ? null : { id: c.classification.id, movablePartShare: c.classification.movablePartShare ?? 'SHARED' },
  })),
});
/** The source's work: the current fingerprint and the ACTIVE confirmations given. */
const withConfirmations = (a: ScheduleAcquisition, active: readonly { id: string; fingerprint: string }[]): ScheduleAcquisition => ({
  ...a,
  purchasePartConfirmation: { currentFingerprint: FP(inputsOf(a)), active },
});
function schedule(acquisitions: readonly ScheduleAcquisition[], extra: Partial<ScheduleInput> = {}, itemsOf: readonly CapitalizedItem[] = [own]) {
  const k = kitchen({ items: itemsOf.map((i) => link(i, 'ACQUISITION_COST')) });
  return derive(
    acc8({ asset: k, from: 2027, to: 2040, capitalizedItems: [...itemsOf], acquisitions: [acquisition(), ...acquisitions], ownerships: ownersBC, ...extra }),
  );
}
const parts = (s: ReturnType<typeof schedule>) => s.components.filter((c): c is PurchasePartComponent => c.kind === 'PURCHASE_PART');
const partOf = (s: ReturnType<typeof schedule>, id = X) => parts(s).find((c) => c.acquisitionId === id) as PurchasePartComponent;
const yearAmount = (c: { years: readonly { year: number; amount: Money | null }[] }, year: number) =>
  c.years.find((y) => y.year === year)?.amount?.amount ?? null;
const verify = (c: PurchasePartComponent) => c.flags.find((f) => f.code === 'PURCHASE_PART_TO_VERIFY');
const CONF = '0000f147-0000-4000-8000-0000000000c1';

describe('§59J amendment: incidental costs per kind through the schedule (VC-X-147)', () => {
  it('edge case 1: the part 6,240.00, its AfA July–December over 54 months 693.33; only the shared cost counted in', () => {
    const c = partOf(schedule([g4aSale()]));
    expect(c.basis.amount?.amount).toBe('6240.00');
    expect(yearAmount(c, 2031)).toBe('693.33');
    // The property-only cost stays in the classification ids, outside the part's counted costs (mutation 1's figure 6,600.00).
    expect(c.basis.amount?.amount).not.toBe('6600.00');
  });

  it('edge case 2: every cost shared: the part 6,600.00 and 733.33, as the rule computed before', () => {
    const c = partOf(schedule([g4aSale({}, g4aCosts('SHARED'))]));
    expect([c.basis.amount?.amount, yearAmount(c, 2031)]).toEqual(['6600.00', '733.33']);
  });
});

describe('§59J amendment: the fingerprint of rule 4 (VC-X-147)', () => {
  const a = g4aSale();
  const base = inputsOf(a);

  it('is stable over the order of the costs (its SHA-256 is checked in infrastructure/postgres/purchase-part-confirmation.test.ts)', () => {
    expect(FP({ ...base, costs: [...base.costs].reverse() })).toBe(FP(base));
  });

  it('moves for every input: the allocation, each field of a part, a part added, a cost’s classification id or kind, a cost added or left out', () => {
    const p = base.movableParts[0] as (typeof base.movableParts)[number];
    const moved: PurchasePartConfirmationInputs[] = [
      { ...base, allocationId: '0000bbbb-0000-4000-8000-000000000099' },
      { ...base, movableParts: [{ ...p, depreciationAssetId: '0000aaaa-0000-4000-8000-000000000099' }] },
      { ...base, movableParts: [{ ...p, amount: eur('6000.01') }] },
      { ...base, movableParts: [{ ...p, remainingUsefulLifeMonths: 55 }] },
      { ...base, movableParts: [{ ...p, remainingUsefulLifeBasis: 'Gutachten (synthetisch)' }] },
      { ...base, movableParts: [...base.movableParts, { ...p, depreciationAssetId: '0000aaaa-0000-4000-8000-000000000098' }] },
      // Edge case 6: the same kind, another classification id (mutation 5: without the classifications this one holds).
      {
        ...base,
        costs: base.costs.map((c, i) =>
          i === 0 ? { ...c, classification: { id: '0000f147-0000-4000-8000-000000000069', movablePartShare: 'PROPERTY_ONLY' as const } } : c,
        ),
      },
      {
        ...base,
        costs: base.costs.map((c, i) => (i === 0 ? { ...c, classification: { id: c.classification?.id as string, movablePartShare: 'SHARED' as const } } : c)),
      },
      { ...base, costs: base.costs.map((c, i) => (i === 0 ? { ...c, classification: null } : c)) },
      { ...base, costs: base.costs.slice(1) },
      { ...base, costs: [...base.costs, { id: '0000f147-0000-4000-8000-000000000059', classification: null }] },
    ];
    for (const m of moved) expect(FP(m), JSON.stringify(m)).not.toBe(FP(base));
  });

  it('confirmationStateOf: CONFIRMED by a matching ACTIVE one, CHANGED by ACTIVE ones that no longer match, NONE without', () => {
    expect(confirmationStateOf('a'.repeat(64), [{ id: CONF, fingerprint: 'a'.repeat(64) }])).toEqual({ kind: 'CONFIRMED', confirmationId: CONF });
    expect(confirmationStateOf('a'.repeat(64), [{ id: CONF, fingerprint: 'b'.repeat(64) }])).toEqual({ kind: 'CHANGED' });
    expect(confirmationStateOf('a'.repeat(64), [])).toEqual({ kind: 'NONE' });
  });
});

describe('§59J amendment: PURCHASE_PART_TO_VERIFY ends per Acquisition by the confirmation (VC-X-147, rule 4)', () => {
  it('informative on every year while an ACTIVE confirmation matches; the review lists it as info, not open', () => {
    const a = g4aSale();
    const s = schedule([withConfirmations(a, [{ id: CONF, fingerprint: FP(inputsOf(a)) }])]);
    const c = partOf(s);
    expect(verify(c)?.details).toEqual({ acquisitionId: X, remainingUsefulLifeMonths: 54, confirmation: 'CONFIRMED', confirmationId: CONF });
    expect(s.review.open.map((o) => o.code)).not.toContain('PURCHASE_PART_TO_VERIFY');
    expect(s.review.info.map((o) => o.code)).toContain('PURCHASE_PART_TO_VERIFY');
    // No other flag of the part is cleared by it (rule 7): ASSET_VOID stays open.
    expect(codes(c.flags)).toEqual(['PURCHASE_PART_TO_VERIFY']);
  });

  it('without a confirmation: open, without `confirmation` (as before VC-X-147)', () => {
    const s = schedule([withConfirmations(g4aSale(), [])]);
    expect(verify(partOf(s))?.details).toEqual({ acquisitionId: X, remainingUsefulLifeMonths: 54 });
    expect(s.review.open.map((o) => o.code)).toContain('PURCHASE_PART_TO_VERIFY');
  });

  it('edge case 5: confirmed, then a superseded allocation with another amount: open again, CHANGED', () => {
    const a = g4aSale();
    const confirmed = { id: CONF, fingerprint: FP(inputsOf(a)) };
    const superseded = g4aSale({}, g4aCosts());
    const next = {
      ...superseded,
      allocation: {
        ...(superseded.allocation as NonNullable<ScheduleAcquisition['allocation']>),
        id: '0000bbbb-0000-4000-8000-000000000032',
        movableParts: [part('6500.00', 54)],
      },
    };
    const s = schedule([withConfirmations(next, [confirmed])]);
    expect(verify(partOf(s))?.details).toEqual({ acquisitionId: X, remainingUsefulLifeMonths: 54, confirmation: 'CHANGED' });
    expect(s.review.open.map((o) => o.code)).toContain('PURCHASE_PART_TO_VERIFY');
  });

  it('edge case 6: confirmed, then a cost classification superseded with the same kind: open again, CHANGED', () => {
    const a = g4aSale();
    const confirmed = { id: CONF, fingerprint: FP(inputsOf(a)) };
    const reclassified = g4aSale({}, [
      cost(RETT, 'REAL_ESTATE_TRANSFER_TAX', '12000.00', 'PROPERTY_ONLY', '0000f147-0000-4000-8000-000000000071'),
      cost(NOTARY, 'NOTARY', '8000.00', 'SHARED'),
    ]);
    const s = schedule([withConfirmations(reclassified, [confirmed])]);
    expect(verify(partOf(s))?.details).toMatchObject({ confirmation: 'CHANGED' });
    // The figures do not move: only the confirmation lapses.
    expect(partOf(s).basis.amount?.amount).toBe('6240.00');
  });

  it('edge case 8: a withdrawn confirmation is not ACTIVE: the source passes none, the flag is open (mutation 7)', () => {
    const s = schedule([withConfirmations(g4aSale(), [])]);
    expect(s.review.open.map((o) => o.code)).toContain('PURCHASE_PART_TO_VERIFY');
    expect(verify(partOf(s))?.details).not.toHaveProperty('confirmation');
  });

  it('edge case 7: two Acquisitions with a part on one asset: the confirmation of one clears only its own (mutation 6)', () => {
    const first = g4aSale();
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
    // Y's source sees no ACTIVE confirmation of Y, even though X has one with X's own fingerprint.
    const s = schedule([withConfirmations(first, [{ id: CONF, fingerprint: FP(inputsOf(first)) }]), withConfirmations(second, [])], { ownerships });
    expect(verify(partOf(s, X))?.details).toMatchObject({ confirmation: 'CONFIRMED' });
    expect(verify(partOf(s, Y))?.details).not.toHaveProperty('confirmation');
    expect(s.review.open.filter((o) => o.code === 'PURCHASE_PART_TO_VERIFY').length).toBeGreaterThan(0);
    // Counter-check: X's fingerprint offered to Y is another fingerprint, so it never matches Y's inputs.
    const crossed = schedule([withConfirmations(first, []), withConfirmations(second, [{ id: CONF, fingerprint: FP(inputsOf(first)) }])], { ownerships });
    expect(verify(partOf(crossed, Y))?.details).toMatchObject({ confirmation: 'CHANGED' });
  });
});
