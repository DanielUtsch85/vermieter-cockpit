import pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { DepreciationAsset, ScheduleRead } from './application/index.js';
import { createRepositories, systemClock, type BackendRepositories } from './composition-repositories.js';
import { testCommands } from './composition.test-support.js';
import { createDatabase } from './infrastructure/postgres/index.js';
import { HttpMreClient } from './integrations/mre/index.js';
import type { BusinessDate } from './shared/index.js';

/**
 * VC-X-141 (api-design.md §96A rule 1, "As implemented (VC-X-141, first PR)" deviation (c); review K8 on #653): the clock
 * given to `createCommands` reaches `acquisitionCosts.unlinkPayment` (the moment it hands the repository, stored as
 * `unlinkedAt`) and `depreciationAssets.schedule` (`computedOn`). No database: the two repositories are replaced by
 * stubs through `overrides`, and the pool never connects. Synthetic values.
 */
const REALM = '64b0c0ffee000000000008a2';
const ASSET = '6f1c2a9e-0000-4000-8000-000000000010';
const principal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' };
// 23:30 UTC on 31 December is already 1 January in Berlin, so `computedOn` cannot be today by accident.
const FIXED = new Date('2026-12-31T23:30:00Z');

const asset: DepreciationAsset = {
  id: ASSET as DepreciationAsset['id'],
  mreRealmId: REALM,
  propertyReferenceId: '6f1c2a9e-0000-4000-8000-000000000001',
  assetType: 'BUILDING',
  status: 'ACTIVE',
  buildingCompletionYear: 1995,
  description: null,
  usefulLifeYears: null,
  usefulLifeBasis: null,
  acquiredOn: null,
  items: [],
  sourceReferences: [],
  depreciationMethod: 'LINEAR_7_4',
  reviewState: 'CONFIRMED',
  advisorPartyId: null,
  shorterUsefulLives: [],
  purchaseMethods: [],
  notes: null,
  voidedAt: null,
  voidReason: null,
  createdAt: new Date('2026-10-30T09:00:00.000Z'),
  version: 1,
};
const emptyRead: ScheduleRead = { asset, acquisitions: [], ownerships: [], capitalizedItems: [], links: [], ownerPartyFound: null, purchaseChecks: [] };

function commandsWithClock() {
  const unlinkedAt: Date[] = [];
  const overrides = {
    acquisitionCosts: {
      unlinkPayment: async (...args: unknown[]) => {
        unlinkedAt.push(args[4] as Date);
        return { kind: 'NOT_FOUND' };
      },
    },
    depreciationScheduleSource: { read: async () => emptyRead },
  } as unknown as Partial<BackendRepositories>;
  const pool = new pg.Pool({ connectionString: 'postgres://unused:unused@127.0.0.1:1/unused' });
  const commands = testCommands({
    db: createDatabase(pool),
    mre: new HttpMreClient({ apiBaseUrl: 'http://127.0.0.1:1/api', timeoutMs: 50 }),
    now: () => FIXED,
    overrides,
  });
  return { commands, unlinkedAt, pool };
}

describe('createCommands: the injected clock reaches every command that takes one (§96A, review K8)', () => {
  it('acquisitionCosts.unlinkPayment hands the repository the injected moment (stored as `unlinkedAt`)', async () => {
    const { commands, unlinkedAt, pool } = commandsWithClock();
    await expect(
      commands.acquisitionCosts.unlinkPayment({
        principal,
        acquisitionId: '6f1c2a9e-0000-4000-8000-000000000002',
        paymentId: '6f1c2a9e-0000-4000-8000-000000000003',
        reason: 'Synthetischer Grund',
      }),
    ).rejects.toThrow();
    expect(unlinkedAt).toEqual([FIXED]);
    await pool.end();
  });

  it('depreciationAssets.schedule computes `computedOn` from the injected clock (Berlin day)', async () => {
    const { commands, pool } = commandsWithClock();
    const schedule = await commands.depreciationAssets.schedule({ principal, assetId: ASSET, ownerPartyId: null });
    expect(schedule.computedOn).toBe('2027-01-01' as BusinessDate);
    expect(schedule.range).toEqual({ from: 2027, to: 2027, truncated: false });
    await pool.end();
  });
});

/** The repositories that read the clock themselves (§96A, "As implemented (VC-X-141, clock in the wiring)"). */
const CLOCKED = [
  'depreciationAssets',
  'depreciationScheduleSource',
  'scheduleVersions',
  'transactionExport',
  'propertyExportSnapshots',
  // Entscheidung des Projektinhabers, 2026-12-27, Uhr für den WEG-Geschäftstag.
  'taxClassifications',
] as const;
const clockOf = (repositories: BackendRepositories, name: (typeof CLOCKED)[number]) => (repositories[name] as unknown as { readonly now: () => Date }).now;

describe('createRepositories: the clock in the wiring (Entscheidung des Projektinhabers, 2026-12-27, condition 3)', () => {
  it('without the parameter every repository that reads the clock gets the system clock', async () => {
    const pool = new pg.Pool({ connectionString: 'postgres://unused:unused@127.0.0.1:1/unused' });
    const repositories = createRepositories(createDatabase(pool));
    for (const name of CLOCKED) {
      expect(clockOf(repositories, name), name).toBe(systemClock);
      const before = Date.now();
      const read = clockOf(repositories, name)().getTime();
      expect(read, name).toBeGreaterThanOrEqual(before);
      expect(read, name).toBeLessThanOrEqual(Date.now());
    }
    await pool.end();
  });

  it('a clock passed to the wiring reaches each of them', async () => {
    const pool = new pg.Pool({ connectionString: 'postgres://unused:unused@127.0.0.1:1/unused' });
    const repositories = createRepositories(createDatabase(pool), {}, () => FIXED);
    for (const name of CLOCKED) expect(clockOf(repositories, name)(), name).toEqual(FIXED);
    await pool.end();
  });
});
