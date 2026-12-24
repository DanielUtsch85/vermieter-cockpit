import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { DepreciationAssetNotFoundError, MovablePartAssetRefusedError, type LandBuildingAllocation, type PrincipalVerifier } from '../application/index.js';
import { Money, type BusinessDate } from '../shared/index.js';
import { createApp } from './app.js';
import { toDto } from './land-building-allocations.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';

/**
 * §59J (VC-X-114; Entscheidung des Projektinhabers, 2026-12-22, questions 1 and 2) at the HTTP boundary: `movableParts`
 * on the allocation, the sum rule over land, building and parts, the remaining life in whole months 1–1188, each asset
 * once, the refusals of edge case 1, and §58T rule 7's base for the displayed deviation.
 */
const REALM = '64b0c0ffee0000000000086a';
const ACQ = '0b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const NEW = '2b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const KITCHEN = '3b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const OTHER = '4b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3b';
const eur = (amount: string) => Money.of(amount, 'EUR');

const admin: PrincipalVerifier = async (_auth, mreRealmId) => ({ email: 'anna@example.com', mreRealmId: mreRealmId ?? '', mreRole: 'administrator' });
let server: Server | undefined;

async function start(commands: CommandOverrides): Promise<string> {
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith(commands) }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const headers = { authorization: 'Bearer a.b.c', organizationid: REALM, 'content-type': 'application/json' };
const post = (base: string, body: unknown) =>
  fetch(`${base}/api/v1/acquisitions/${ACQ}/land-building-allocation`, { method: 'POST', headers, body: JSON.stringify(body) });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; details?: unknown } }).error;
const part = (overrides: Record<string, unknown> = {}) => ({
  depreciationAssetId: KITCHEN,
  amount: { amount: '5000.00', currency: 'EUR' },
  remainingUsefulLifeMonths: 54,
  remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung (synthetisch)',
  ...overrides,
});
const body = {
  totalAllocableAmount: { amount: '330500.00', currency: 'EUR' },
  landAmount: { amount: '66100.00', currency: 'EUR' },
  buildingAmount: { amount: '259400.00', currency: 'EUR' },
  method: 'BMF_TOOL',
  supersedes: null,
  movableParts: [part()],
};
const stored: LandBuildingAllocation = {
  id: NEW,
  mreRealmId: REALM,
  acquisitionId: ACQ,
  totalAllocableAmount: eur('330500.00'),
  landAmount: eur('66100.00'),
  buildingAmount: eur('259400.00'),
  method: 'BMF_TOOL',
  reviewState: 'UNREVIEWED',
  effectiveDate: '2026-08-01' as BusinessDate,
  advisorPartyId: null,
  sourceReferences: [],
  notes: null,
  supersedesId: null,
  supersededAt: null,
  supersededById: null,
  current: true,
  createdAt: new Date('2026-10-26T15:00:00Z'),
  // §58T amendment of 2026-12-23 (VC-X-123): the Acquisition's contract date, read with the allocation.
  contractDate: '2026-07-01' as BusinessDate,
  movableParts: [{ depreciationAssetId: KITCHEN, amount: eur('5000.00'), remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'x' }],
};

describe('POST …/land-building-allocation with movableParts (§59J)', () => {
  it('201: the parts passed on in their order (the id lower-cased) and answered; an absent list is passed on as []', async () => {
    const seen: { movableParts?: unknown }[] = [];
    const base = await start({
      landBuildingAllocations: {
        create: async (input) => {
          seen.push(input);
          return { allocation: stored, replayed: false };
        },
      },
    });
    const res = await post(base, {
      ...body,
      movableParts: [part({ depreciationAssetId: KITCHEN.toUpperCase() }), part({ depreciationAssetId: OTHER })],
      buildingAmount: { amount: '254400.00', currency: 'EUR' },
    });
    expect(res.status).toBe(201);
    expect(seen[0]?.movableParts).toEqual([
      {
        depreciationAssetId: KITCHEN,
        amount: eur('5000.00'),
        remainingUsefulLifeMonths: 54,
        remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung (synthetisch)',
      },
      {
        depreciationAssetId: OTHER,
        amount: eur('5000.00'),
        remainingUsefulLifeMonths: 54,
        remainingUsefulLifeBasis: 'Alter der Küche laut Rechnung (synthetisch)',
      },
    ]);
    expect(((await res.json()) as { movableParts: unknown }).movableParts).toEqual([
      { depreciationAssetId: KITCHEN, amount: { amount: '5000.00', currency: 'EUR' }, remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'x' },
    ]);
    const { movableParts: _omitted, ...without } = body;
    expect((await post(base, { ...without, buildingAmount: { amount: '264400.00', currency: 'EUR' } })).status).toBe(201);
    expect(seen[1]?.movableParts).toEqual([]);
  });

  it('400: the sum over land, building and parts exactly (one cent off), each asset once, at most 10, the months and the basis', async () => {
    const base = await start({ landBuildingAllocations: { create: async () => ({ allocation: stored, replayed: false }) } });
    const fields = async (b: unknown) => ((await errorOf(await post(base, b))).details as { fields: unknown[] }).fields;
    expect(await fields({ ...body, movableParts: [part({ amount: { amount: '4999.99', currency: 'EUR' } })] })).toEqual([
      { field: 'totalAllocableAmount', code: 'ALLOCATION_SUM_MISMATCH' },
    ]);
    // Without the part the old sum no longer holds either: the part is part of the split.
    expect(await fields({ ...body, movableParts: [] })).toEqual([{ field: 'totalAllocableAmount', code: 'ALLOCATION_SUM_MISMATCH' }]);
    expect(
      await fields({
        ...body,
        buildingAmount: { amount: '254400.00', currency: 'EUR' },
        movableParts: [part(), part({ depreciationAssetId: KITCHEN.toUpperCase() })],
      }),
    ).toEqual([{ field: 'movableParts.1.depreciationAssetId', code: 'DUPLICATE' }]);
    // At most 10 (distinct assets, so only the length is refused).
    const eleven = Array.from({ length: 11 }, (_, i) => part({ depreciationAssetId: `5b6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a${String(i).padStart(2, '0')}` }));
    expect(await fields({ ...body, movableParts: eleven })).toMatchObject([{ field: 'movableParts' }]);
    for (const months of [0, 1189, 54.5, '54'])
      expect(await fields({ ...body, movableParts: [part({ remainingUsefulLifeMonths: months })] })).toMatchObject([
        { field: 'movableParts.0.remainingUsefulLifeMonths' },
      ]);
    for (const basis of ['', ' ', 'x'.repeat(501)])
      expect(await fields({ ...body, movableParts: [part({ remainingUsefulLifeBasis: basis })] })).toMatchObject([
        { field: 'movableParts.0.remainingUsefulLifeBasis' },
      ]);
    expect(await fields({ ...body, movableParts: [part({ amount: { amount: '0.00', currency: 'EUR' } })] })).toEqual(
      expect.arrayContaining([{ field: 'movableParts.0.amount.amount', code: 'NOT_POSITIVE' }]),
    );
    expect(await fields({ ...body, movableParts: [part({ remainingUsefulLifeYears: 4 })] })).toMatchObject([
      { field: 'movableParts.0.remainingUsefulLifeYears' },
    ]);
    expect(await fields({ ...body, movableParts: [part({ depreciationAssetId: 'kitchen' })] })).toMatchObject([
      { field: 'movableParts.0.depreciationAssetId' },
    ]);
  });

  it('the boundaries 1 and 1188 months are accepted', async () => {
    const base = await start({ landBuildingAllocations: { create: async () => ({ allocation: stored, replayed: false }) } });
    for (const months of [1, 1188]) expect((await post(base, { ...body, movableParts: [part({ remainingUsefulLifeMonths: months })] })).status).toBe(201);
  });

  it('404 for an asset unknown in the Realm; 422 at the part for a building, another PropertyReference, a VOID asset', async () => {
    let error: Error = new DepreciationAssetNotFoundError(KITCHEN);
    const base = await start({
      landBuildingAllocations: {
        create: async () => {
          throw error;
        },
      },
    });
    const res = await post(base, body);
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toMatchObject({ code: 'NOT_FOUND', details: { assetId: KITCHEN } });
    for (const reason of ['ASSET_NOT_SEPARATE', 'ASSET_OTHER_PROPERTY', 'ASSET_VOID'] as const) {
      error = new MovablePartAssetRefusedError(reason, 0, KITCHEN);
      const refused = await post(base, body);
      expect(refused.status).toBe(422);
      expect(await errorOf(refused)).toMatchObject({ code: reason, details: { field: 'movableParts.0.depreciationAssetId', depreciationAssetId: KITCHEN } });
    }
  });
});

describe('toDto with movable parts: §58T rule 7', () => {
  it('the displayed deviation against land + building, the shares of the total unchanged', () => {
    // Synthetic: land 20,000, building 30,000, movable 50,000; an appraisal of land 40 %.
    const dto = toDto({
      ...stored,
      totalAllocableAmount: eur('100000.00'),
      landAmount: eur('20000.00'),
      buildingAmount: eur('30000.00'),
      movableParts: [{ depreciationAssetId: KITCHEN, amount: eur('50000.00'), remainingUsefulLifeMonths: 54, remainingUsefulLifeBasis: 'x' }],
      method: 'PURCHASE_CONTRACT',
      comparison: { method: 'APPRAISAL', landValue: eur('40000.00'), buildingValue: eur('60000.00'), sourceReferences: ['Gutachten (synthetisch)'] },
      deviationReason: null,
    });
    expect(dto.comparison).toMatchObject({ landShare: '0.4000', deviation: '0.0000', relativeDeviation: '0.0000', direction: null });
    expect(dto.flags).toEqual([]);
    expect([dto.landShare, dto.buildingShare]).toEqual(['0.2000', '0.3000']);
  });
});
