import type { CapitalizedItem, ItemLink } from './capitalized-item.js';
import type { ScheduleAcquisition, ScheduleInput } from './schedule-model.js';
import { A, B, C, W, X, acc8, acquisition, capitalized, day, eur, kitchen, ownership } from './schedule.test-support.js';

/**
 * §59J (VC-X-114): the S-F1 case of the tax research of 2026-12-22. ACC8's kitchen (A 3/5, B 2/5, 10 years from 2027-04,
 * its last month 2037-03); B sells 2/5 to C with economic transfer on 2031-07-01, and C's allocation assigns 600.00 of the
 * price to C's part of the kitchen with a remaining life of 54 months. All figures synthetic.
 */
export const KITCHEN_ITEM = '0000eeee-0000-4000-8000-000000000171';
export const ADD = '0000eeee-0000-4000-8000-000000000172';
export const KITCHEN_ID = kitchen().id;

export const own = capitalized(KITCHEN_ITEM, '2027-04-20', '6000.00', undefined, {
  taxCategory: 'OTHER_EXPENSE',
  performance: { from: day('2027-04-20'), until: day('2027-04-20') },
});
export const link = (item: CapitalizedItem, role: ItemLink['role'] = 'ACQUISITION_COST'): ItemLink => ({
  sourceType: item.sourceType,
  sourceId: item.sourceId,
  sourcePosition: item.sourcePosition,
  role,
});
export const part = (amount = '600.00', months = 54, assetId: string = KITCHEN_ID) => ({
  depreciationAssetId: assetId,
  amount: eur(amount),
  remainingUsefulLifeMonths: months,
  remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung des Verkäufers (synthetisch)',
});
/** C's purchase of 2/5 from B: price 100,000.00 without costs, total 100,000.00, the part on the kitchen. */
export const sale = (overrides: Partial<ScheduleAcquisition> = {}, parts = [part()], building = '79400.00'): ScheduleAcquisition =>
  acquisition({
    id: X,
    purchasePrice: eur('100000.00'),
    contractDate: day('2031-05-01'),
    economicTransferDate: day('2031-07-01'),
    sellerPartyIds: [B],
    acquiredShare: { numerator: 2, denominator: 5 },
    costs: [],
    allocation: {
      id: '0000bbbb-0000-4000-8000-000000000031',
      method: 'PURCHASE_CONTRACT',
      reviewState: 'CONFIRMED',
      totalAllocableAmount: eur('100000.00'),
      buildingAmount: eur(building),
      movableParts: parts,
    },
    ...overrides,
  });
export const ownersBC = [
  ownership(A, '3/5', '2026-07-01', null, W),
  ownership(B, '2/5', '2026-07-01', '2031-06-30', W),
  ownership(C, '2/5', '2031-07-01', null, X),
];
/** The kitchen with its own item, ACC8's purchase and C's purchase with the part, 2027–2040. */
export const kitchenInput = (extra: Partial<ScheduleInput> = {}): ScheduleInput =>
  acc8({
    asset: kitchen({ items: [link(own)] }),
    from: 2027,
    to: 2040,
    capitalizedItems: [own],
    acquisitions: [acquisition(), sale()],
    ownerships: ownersBC,
    ...extra,
  });
