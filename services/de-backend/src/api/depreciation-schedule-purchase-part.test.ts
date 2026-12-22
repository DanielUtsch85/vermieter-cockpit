import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { getDepreciationSchedule, type DepreciationScheduleSource, type PrincipalVerifier } from '../application/index.js';
import { kitchenInput } from '../domains/depreciation/schedule-purchase-part.test-support.js';
import { X } from '../domains/depreciation/schedule.test-support.js';
import { readOf } from '../domains/depreciation/version.test-support.js';
import { createApp } from './app.js';
import { commandsWith } from './app.test-support.js';

/**
 * §59J (VC-X-114) over HTTP: the schedule's `PURCHASE_PART` component as the DTO, every amount in the money form and
 * the remaining life in months with its display; the S-F1 case of the tax research (synthetic).
 */
const EUR600 = { amount: '600.00', currency: 'EUR' };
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
    const read = readOf(kitchenInput());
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
      allocationId: '0000bbbb-0000-4000-8000-000000000031',
      status: 'COMPUTABLE',
      basis: { amount: EUR600, allocatedAmount: EUR600, amountUsed: 'SHARE_OF_PRICE_AND_COSTS_IN_BASIS' },
      remainingUsefulLife: { months: 54, display: { years: 4, months: 6 }, assetRemainingMonths: 69 },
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
