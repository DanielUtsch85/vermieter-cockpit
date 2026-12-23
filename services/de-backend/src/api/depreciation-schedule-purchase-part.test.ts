import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getDepreciationSchedule,
  type DepreciationAsset,
  type DepreciationScheduleSource,
  type PrincipalVerifier,
  type ScheduleRead,
} from '../application/index.js';
import { Money, type BusinessDate } from '../shared/index.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * §59J (VC-X-114) over HTTP: the schedule's `PURCHASE_PART` component as the DTO, every amount in the money form and
 * the remaining life in months with its display; edge case 5 (a sole buyer of a whole flat with its kitchen, no items; synthetic).
 */
const EUR600 = { amount: '600.00', currency: 'EUR' };
const X = '6f1c2a9e-0000-4000-8000-000000000102';
const C = '6f1c2a9e-0000-4000-8000-000000000023';
const D = '6f1c2a9e-0000-4000-8000-000000000029';
const PR = '6f1c2a9e-0000-4000-8000-000000000001';
const eur = (amount: string) => Money.of(amount, 'EUR');
const day = (value: string) => value as BusinessDate;
const kitchen: DepreciationAsset = {
  id: '6f1c2a9e-0000-4000-8000-000000000011' as DepreciationAsset['id'],
  mreRealmId: '64b0c0ffee000000000008a3',
  propertyReferenceId: PR,
  assetType: 'SEPARATE_ASSET',
  status: 'ACTIVE',
  buildingCompletionYear: null,
  description: 'Einbauküche (synthetisch)',
  usefulLifeYears: 10,
  usefulLifeBasis: 'AfA-Tabelle (synthetisch)',
  acquiredOn: day('2031-07-01'),
  items: [],
  sourceReferences: [],
  depreciationMethod: 'LINEAR_7_1',
  reviewState: 'CONFIRMED',
  advisorPartyId: null,
  shorterUsefulLives: [],
  purchaseMethods: [],
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2031-07-02T09:00:00Z'),
  version: 1,
};
/** C buys the whole flat from D with its kitchen: 600.00 of the price for the kitchen, a remaining life of 54 months. */
const read: ScheduleRead = {
  asset: kitchen,
  acquisitions: [
    {
      id: X,
      status: 'CONFIRMED',
      purchasePrice: eur('100000.00'),
      acquiredShare: { numerator: 1, denominator: 1 },
      contractDate: day('2031-05-01'),
      economicTransferDate: day('2031-07-01'),
      sellerPartyIds: [D],
      costs: [],
      allocation: {
        id: '6f1c2a9e-0000-4000-8000-000000000031',
        method: 'PURCHASE_CONTRACT',
        reviewState: 'CONFIRMED',
        totalAllocableAmount: eur('100000.00'),
        buildingAmount: eur('79400.00'),
        movableParts: [{ depreciationAssetId: kitchen.id, amount: eur('600.00'), remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'synthetisch' }],
      },
    },
  ],
  ownerships: [
    {
      id: '6f1c2a9e-0000-4000-8000-000000000041',
      partyId: C,
      share: { numerator: 1, denominator: 1 },
      validFrom: day('2031-07-01'),
      validUntil: null,
      acquisitionId: X,
    },
  ],
  capitalizedItems: [],
  links: [],
  ownerPartyFound: null,
  purchaseChecks: [],
};
const REALM = '64b0c0ffee000000000008a3';
const FAKE_FINGERPRINTER = { sha256Hex: (text: string) => text.length.toString(16).padStart(64, '0') };
const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

describe('GET …/schedule with a purchase part (§59J)', () => {
  it('the PURCHASE_PART component: basis, remaining life, start, rate, owners and years as in the response example', async () => {
    const source: DepreciationScheduleSource = { read: async () => read };
    const schedule = getDepreciationSchedule({
      source,
      now: () => new Date('2032-03-01T10:00:00Z'),
      recordingEnabled: false,
      releasedStage: 1,
      fingerprinter: FAKE_FINGERPRINTER,
    });
    server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith({ depreciationAssets: { schedule } }) }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await fetch(`${base}/api/v1/depreciation-assets/${read.asset.id}/schedule?from=2031&to=2032`, {
      headers: { authorization: 'Bearer a.b.c', organizationid: REALM },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { components: { kind: string }[] };
    const part = body.components.find((c) => c.kind === 'PURCHASE_PART') as Record<string, unknown>;
    // Every amount in the money form of §20, `{ amount, currency }`.
    expect(part).toMatchObject({
      componentId: `PURCHASE_PART:${X}`,
      acquisitionId: X,
      allocationId: '6f1c2a9e-0000-4000-8000-000000000031',
      status: 'COMPUTABLE',
      basis: { amount: EUR600, allocatedAmount: EUR600, amountUsed: 'SHARE_OF_PRICE_AND_COSTS_IN_BASIS' },
      remainingUsefulLife: { months: 54, display: { years: 4, months: 6 }, assetRemainingMonths: 120 },
      start: { date: '2031-07-01', dateSource: 'ECONOMIC_TRANSFER_DATE', month: '2031-07' },
      rate: { kind: 'REMAINING_USEFUL_LIFE', rate: '12/54' },
      notOwned: null,
    });
    expect((part['owners'] as { basis: unknown }[])[0]?.basis).toEqual(EUR600);
    expect((part['years'] as { year: number; amount: unknown }[]).map((y) => [y.year, (y.amount as { amount: string }).amount])).toEqual([
      [2031, '66.67'],
      [2032, '133.33'],
    ]);
    expect((part['flags'] as { code: string }[]).map((f) => f.code)).toEqual(['PURCHASE_PART_TO_VERIFY']);
  });
});
