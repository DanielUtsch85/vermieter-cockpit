import { describe, expect, it } from 'vitest';
import type { RentTenantTermQueries, TenantTermReconciliation } from '../domains/rent-reconciliation/index.js';
import { Money } from '../shared/index.js';
import { AccessError } from './access.js';
import { MreUnavailableError } from './errors.js';
import type { MreTermStateView } from './rent-reconciliations.js';
import { getTenantHistory, type MreTenantRentView, type TenantHistoryItem } from './rent-tenant-history.js';

/** §37.10 rule 4 (VC-X-97) with stub ports: the merge of MRE's lease terms and DE's matches, and when MRE degrades. */
const REALM = '64b0c0ffee00000000000017';
const TENANT = '6512f0c2a1b2c3d4e5f60a01';
const principal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' } as const;
const eur = (amount: string) => Money.of(amount, 'EUR');
const rec = (mreRentTerm: string, status: TenantTermReconciliation['status'], amount: string): TenantTermReconciliation => ({
  mreRentTerm,
  status,
  matchedAmount: eur(amount),
});
const notPaid = (amount: string): MreTermStateView => ({ state: 'NOT_PAID', totalAmount: eur(amount), balance: eur('0.00'), payment: eur('0.00') });
const rent = (term: string, amount: string, mre: MreTermStateView = notPaid(amount)): MreTenantRentView => ({ term, amountDue: eur(amount), mre });

function harness(options: { readonly mre?: readonly MreTenantRentView[] | undefined | Error; readonly de?: readonly TenantTermReconciliation[] }) {
  const mreReads: unknown[][] = [];
  const deReads: unknown[][] = [];
  const queries: RentTenantTermQueries = {
    tenants: async () => Promise.reject(new Error('not used')),
    tenantTerms: async () => Promise.reject(new Error('not used')),
    monthTerms: async () => Promise.reject(new Error('not used')),
    tenantHistory: async (...args) => (deReads.push(args), options.de ?? []),
  };
  const use = getTenantHistory({
    queries,
    readMreTenantRents: async (...args) => {
      mreReads.push(args);
      if (options.mre instanceof Error) throw options.mre;
      return 'mre' in options ? options.mre : [];
    },
  });
  const run = () => use({ principal, authorizationHeader: 'Bearer t', mreTenantId: TENANT });
  return { run, mreReads, deReads };
}

/** An item MRE listed; `mre` defaults to `notPaid(amountDue)`. */
const listed = (over: Partial<TenantHistoryItem> & Pick<TenantHistoryItem, 'mreRentTerm'>): TenantHistoryItem => {
  const base = {
    month: `${over.mreRentTerm.slice(0, 4)}-${over.mreRentTerm.slice(4, 6)}`,
    inMre: true,
    amountDue: eur('800.00'),
    matchedTotal: eur('0.00'),
    reconciliationCount: 0,
    coverage: 'UNMATCHED',
    openAmount: eur('800.00'),
    ...over,
  } as const;
  return { mre: notPaid(base.amountDue?.amount ?? '0.00'), ...base };
};
/** An item MRE did not answer: only DE's side. */
const deOnly = (mreRentTerm: string, matchedTotal: string, reconciliationCount: number, inMre: boolean | null): TenantHistoryItem => ({
  mreRentTerm,
  month: `${mreRentTerm.slice(0, 4)}-${mreRentTerm.slice(4, 6)}`,
  inMre,
  amountDue: null,
  matchedTotal: eur(matchedTotal),
  reconciliationCount,
  coverage: null,
  openAmount: null,
  mre: null,
});

describe('getTenantHistory (§37.10 rule 4)', () => {
  it('AVAILABLE: terms on both sides, on the MRE side only and on the DE side only (inMre false), newest first; one MRE call, one DE read', async () => {
    const { run, mreReads, deReads } = harness({
      mre: [rent('2026100100', '800.00'), rent('2026110100', '800.00'), rent('2027010100', '800.00', { ...notPaid('800.00'), state: 'NOT_DUE' })],
      de: [rec('2026090100', 'CONFIRMED', '800.00'), rec('2026110100', 'CONFIRMED', '300.00'), rec('2026110100', 'SUGGESTED', '500.00')],
    });
    const result = await run();
    expect(mreReads).toEqual([['Bearer t', REALM, TENANT]]);
    expect(deReads).toEqual([[REALM, TENANT]]);
    expect(result).toEqual({
      mreTenantId: TENANT,
      mreStatus: 'AVAILABLE',
      items: [
        listed({ mreRentTerm: '2027010100', mre: { ...notPaid('800.00'), state: 'NOT_DUE' } }),
        // matchedTotal counts the CONFIRMED match only; the SUGGESTED one is counted as a reconciliation.
        listed({ mreRentTerm: '2026110100', matchedTotal: eur('300.00'), reconciliationCount: 2, coverage: 'PARTIALLY_MATCHED', openAmount: eur('500.00') }),
        listed({ mreRentTerm: '2026100100' }),
        deOnly('2026090100', '800.00', 1, false),
      ],
    });
  });

  it("MRE's state never feeds the coverage: a term MRE calls paid is UNMATCHED without a DE match", async () => {
    const paid: MreTermStateView = { state: 'PAID', totalAmount: eur('800.00'), balance: eur('0.00'), payment: eur('800.00') };
    const { run } = harness({ mre: [rent('2026110100', '800.00', paid)] });
    expect((await run()).items).toEqual([listed({ mreRentTerm: '2026110100', mre: paid })]);
  });

  it('NOT_RETURNED (MRE 404): no MRE figure, DE side still answered with inMre null', async () => {
    const { run, deReads } = harness({ mre: undefined, de: [rec('2026110100', 'CONFIRMED', '800.00')] });
    expect(await run()).toEqual({ mreTenantId: TENANT, mreStatus: 'NOT_RETURNED', items: [deOnly('2026110100', '800.00', 1, null)] });
    expect(deReads).toHaveLength(1);
  });

  it('NOT_RETURNED is never an empty AVAILABLE list', async () => {
    expect((await harness({ mre: undefined }).run()).mreStatus).toBe('NOT_RETURNED');
    expect(await harness({ mre: [] }).run()).toEqual({ mreTenantId: TENANT, mreStatus: 'AVAILABLE', items: [] });
  });

  it('UNAVAILABLE: no MRE figure at all, DE side still answered', async () => {
    const { run } = harness({ mre: new MreUnavailableError('down'), de: [rec('2026110100', 'CONFIRMED', '800.00'), rec('2026100100', 'REJECTED', '800.00')] });
    expect(await run()).toEqual({
      mreTenantId: TENANT,
      mreStatus: 'UNAVAILABLE',
      items: [deOnly('2026110100', '800.00', 1, null), deOnly('2026100100', '0.00', 1, null)],
    });
  });

  it('a refused token or caller stays an error, and DE is not read', async () => {
    for (const error of [new AccessError('UNAUTHENTICATED', 'x'), new AccessError('FORBIDDEN', 'x')]) {
      const { run, deReads } = harness({ mre: error });
      await expect(run()).rejects.toBe(error);
      expect(deReads).toEqual([]);
    }
  });
});
