import { describe, expect, it } from 'vitest';
import type { MonthTermReconciliation, RentTenantTermQueries, ReturnHint } from '../domains/rent-reconciliation/index.js';
import { Money } from '../shared/index.js';
import { AccessError } from './access.js';
import { MreUnavailableError } from './errors.js';
import { compareMonthTerms, getMonthTerms, totalsOf, type MonthTermItem } from './rent-month-terms.js';
import type { MreMonthRentView, MreTermStateView } from './rent-reconciliations.js';

/** §37.8 (#440, VC-X-86) with stub ports: the merge of MRE's month and DE's matches, the order and when MRE degrades. */
const REALM = '64b0c0ffee00000000000017';
const A = '6512f0c2a1b2c3d4e5f60a01';
const B = '6512f0c2a1b2c3d4e5f60a02';
const C = '6512f0c2a1b2c3d4e5f60a03';
const principal = { email: 'anna@example.com', mreRealmId: REALM, mreRole: 'administrator' } as const;
const eur = (amount: string) => Money.of(amount, 'EUR');
let recs = 0;
const rec = (mreTenantId: string, mreRentTerm: string, status: MonthTermReconciliation['status'], amount: string): MonthTermReconciliation => ({
  reconciliationId: `r${String((recs += 1)).padStart(3, '0')}`,
  mreTenantId,
  mreRentTerm,
  status,
  matchedAmount: eur(amount),
});
/** MRE's own state of a term; by default not paid, with nothing carried in. */
const notPaid = (amount: string): MreTermStateView => ({ state: 'NOT_PAID', totalAmount: eur(amount), balance: eur('0.00'), payment: eur('0.00') });
const rent = (mreTenantId: string, term: string, amount: string, mre: MreTermStateView = notPaid(amount)): MreMonthRentView => ({
  mreTenantId,
  term,
  amountDue: eur(amount),
  mre,
  notices: [],
});

function harness(options: {
  readonly mre?: readonly MreMonthRentView[] | Error;
  readonly de?: readonly MonthTermReconciliation[];
  readonly hints?: ReadonlyMap<string, ReturnHint>;
}) {
  const monthsRead: unknown[][] = [];
  const hintReads: unknown[][] = [];
  const deReads: unknown[][] = [];
  const queries: RentTenantTermQueries = {
    tenants: async () => Promise.reject(new Error('not used')),
    tenantTerms: async () => Promise.reject(new Error('not used')),
    tenantHistory: async () => Promise.reject(new Error('not used')),
    monthTerms: async (...args) => (deReads.push(args), options.de ?? []),
  };
  const use = getMonthTerms({
    queries,
    readMreMonth: async (...args) => {
      monthsRead.push(args);
      if (options.mre instanceof Error) throw options.mre;
      return options.mre ?? [];
    },
    returnHints: { hintsFor: async (...args) => (hintReads.push(args), options.hints ?? new Map()) },
  });
  const run = (month = '2026-12') => use({ principal, authorizationHeader: 'Bearer t', month });
  return { run, monthsRead, deReads, hintReads };
}

/** An item; `mre` defaults to `notPaid(amountDue)` when MRE listed the term, else `null`. */
const item = (over: Partial<MonthTermItem> & Pick<MonthTermItem, 'mreTenantId' | 'mreRentTerm'>): MonthTermItem => {
  const base = {
    inMre: true,
    amountDue: eur('800.00'),
    matchedTotal: eur('0.00'),
    reconciliationCount: 0,
    coverage: 'UNMATCHED',
    openAmount: eur('800.00'),
    returnHints: [],
    ...over,
  } as const;
  const listed = base.inMre === true && base.amountDue !== null;
  return { mre: listed && base.amountDue !== null ? notPaid(base.amountDue.amount) : null, notices: listed ? [] : null, ...base };
};

describe('getMonthTerms (§37.8)', () => {
  it('AVAILABLE: a term on both sides, on the MRE side only (no reconciliation) and on the DE side only (inMre false); one MRE call', async () => {
    const { run, monthsRead, deReads } = harness({
      mre: [rent(A, '2026120100', '850.00'), rent(B, '2026120100', '650.00')],
      de: [rec(A, '2026120100', 'CONFIRMED', '400.00'), rec(C, '2026121500', 'CONFIRMED', '100.00')],
    });
    const result = await run();
    expect(monthsRead).toEqual([['Bearer t', REALM, 2026, 12]]);
    // December: the upper bound is the first key of January of the next year, exclusive.
    expect(deReads).toEqual([[REALM, '2026120000', '2027010000']]);
    expect(result).toEqual({
      month: '2026-12',
      mreStatus: 'AVAILABLE',
      items: [
        item({ mreTenantId: B, mreRentTerm: '2026120100', amountDue: eur('650.00'), openAmount: eur('650.00') }),
        item({
          mreTenantId: A,
          mreRentTerm: '2026120100',
          amountDue: eur('850.00'),
          matchedTotal: eur('400.00'),
          reconciliationCount: 1,
          coverage: 'PARTIALLY_MATCHED',
          openAmount: eur('450.00'),
        }),
        item({
          mreTenantId: C,
          mreRentTerm: '2026121500',
          inMre: false,
          amountDue: null,
          matchedTotal: eur('100.00'),
          reconciliationCount: 1,
          coverage: null,
          openAmount: null,
        }),
      ],
      // C's 100.00 on a DE-only term is not in totals.matchedTotal (§37.9 rule 4).
      totals: { amountDue: eur('1500.00'), matchedTotal: eur('400.00'), openAmount: eur('1100.00'), overpaidAmount: eur('0.00') },
    });
  });

  it('matchedTotal sums CONFIRMED only; RELEASED, REJECTED and SUGGESTED are counted, not summed; two transfers are one item', async () => {
    const { run } = harness({
      mre: [rent(A, '2026120100', '800.00')],
      de: [
        rec(A, '2026120100', 'CONFIRMED', '500.00'),
        rec(A, '2026120100', 'CONFIRMED', '300.00'),
        rec(A, '2026120100', 'RELEASED', '800.00'),
        rec(A, '2026120100', 'REJECTED', '800.00'),
        rec(A, '2026120100', 'SUGGESTED', '800.00'),
      ],
    });
    expect((await run()).items).toEqual([
      item({ mreTenantId: A, mreRentTerm: '2026120100', matchedTotal: eur('800.00'), reconciliationCount: 5, coverage: 'MATCHED', openAmount: eur('0.00') }),
    ]);
  });

  it('coverage at its boundaries: 0 of 0, 0 of due, a cent short, exact, a cent over (signed openAmount)', async () => {
    const { run } = harness({
      mre: [
        rent(A, '2026120100', '0.00'),
        rent(A, '2026120200', '800.00'),
        rent(A, '2026120300', '800.00'),
        rent(A, '2026120400', '800.00'),
        rent(A, '2026120500', '800.00'),
      ],
      de: [rec(A, '2026120300', 'CONFIRMED', '799.99'), rec(A, '2026120400', 'CONFIRMED', '800.00'), rec(A, '2026120500', 'CONFIRMED', '800.01')],
    });
    const byTerm = Object.fromEntries((await run()).items.map((i) => [i.mreRentTerm, [i.coverage, i.openAmount?.amount]]));
    expect(byTerm).toEqual({
      '2026120100': ['MATCHED', '0.00'],
      '2026120200': ['UNMATCHED', '800.00'],
      '2026120300': ['PARTIALLY_MATCHED', '0.01'],
      '2026120400': ['MATCHED', '0.00'],
      '2026120500': ['OVERPAID', '-0.01'],
    });
  });

  it('a rent of another month in MRE answer is left out; a key listed twice for one Tenant keeps the last amount', async () => {
    const { run } = harness({
      mre: [rent(A, '2026110100', '800.00'), rent(A, '2027010100', '800.00'), rent(B, '2026120100', '600.00'), rent(B, '2026120100', '650.00')],
    });
    expect((await run()).items).toEqual([item({ mreTenantId: B, mreRentTerm: '2026120100', amountDue: eur('650.00'), openAmount: eur('650.00') })]);
  });

  it('UNAVAILABLE: no MRE term and no figure, not even of rents that parsed; DE matched terms stay with null coverage', async () => {
    const { run, deReads } = harness({
      mre: new MreUnavailableError('down'),
      de: [rec(A, '2026120100', 'CONFIRMED', '400.00'), rec(B, '2026120100', 'RELEASED', '400.00')],
    });
    expect(await run()).toEqual({
      month: '2026-12',
      mreStatus: 'UNAVAILABLE',
      items: [
        item({
          mreTenantId: A,
          mreRentTerm: '2026120100',
          inMre: null,
          amountDue: null,
          matchedTotal: eur('400.00'),
          reconciliationCount: 1,
          coverage: null,
          openAmount: null,
        }),
        item({ mreTenantId: B, mreRentTerm: '2026120100', inMre: null, amountDue: null, reconciliationCount: 1, coverage: null, openAmount: null }),
      ],
      totals: null,
    });
    expect(deReads).toHaveLength(1);
  });

  it('a month without anything is AVAILABLE with no items; a refused token or caller is passed through, DE never read', async () => {
    expect(await harness({}).run('2027-02')).toEqual({
      month: '2027-02',
      mreStatus: 'AVAILABLE',
      items: [],
      totals: { amountDue: eur('0.00'), matchedTotal: eur('0.00'), openAmount: eur('0.00'), overpaidAmount: eur('0.00') },
    });
    for (const error of [new AccessError('UNAUTHENTICATED', 'x'), new AccessError('FORBIDDEN', 'x')]) {
      const { run, deReads } = harness({ mre: error });
      await expect(run()).rejects.toBe(error);
      expect(deReads).toEqual([]);
    }
  });

  it('order (decision 5): no reconciliation first, then other open ones, then MATCHED; each by Tenant id, then term; input order does not matter', async () => {
    const mre = [
      rent(B, '2026120100', '800.00'), // group 3: matched
      rent(A, '2026120100', '800.00'), // group 3: matched
      rent(C, '2026120200', '800.00'), // group 1: no reconciliation
      rent(B, '2026120200', '800.00'), // group 1: no reconciliation
      rent(B, '2026120300', '800.00'), // group 2: partial
      rent(A, '2026120300', '800.00'), // group 2: only a RELEASED one, UNMATCHED
      rent(C, '2026120400', '800.00'), // group 2: overpaid
    ];
    const de = [
      rec(B, '2026120100', 'CONFIRMED', '800.00'),
      rec(A, '2026120100', 'CONFIRMED', '800.00'),
      rec(B, '2026120300', 'CONFIRMED', '100.00'),
      rec(A, '2026120300', 'RELEASED', '800.00'),
      rec(C, '2026120400', 'CONFIRMED', '900.00'),
      rec(A, '2026121500', 'CONFIRMED', '100.00'), // group 2: DE only, coverage null
    ];
    const expected = [
      [B, '2026120200', 'UNMATCHED'],
      [C, '2026120200', 'UNMATCHED'],
      [A, '2026120300', 'UNMATCHED'],
      [A, '2026121500', null],
      [B, '2026120300', 'PARTIALLY_MATCHED'],
      [C, '2026120400', 'OVERPAID'],
      [A, '2026120100', 'MATCHED'],
      [B, '2026120100', 'MATCHED'],
    ];
    const order = async (m: readonly MreMonthRentView[], d: readonly MonthTermReconciliation[]) =>
      (await harness({ mre: m, de: d }).run()).items.map((i) => [i.mreTenantId, i.mreRentTerm, i.coverage]);
    expect(await order(mre, de)).toEqual(expected);
    expect(await order([...mre].reverse(), [...de].reverse())).toEqual(expected);
  });

  it('a null coverage without any reconciliation would be group 1, never group 3', () => {
    const unknown = item({ mreTenantId: B, mreRentTerm: '2026120100', amountDue: null, coverage: null, openAmount: null });
    const partial = item({ mreTenantId: A, mreRentTerm: '2026120100', reconciliationCount: 1, coverage: 'PARTIALLY_MATCHED' });
    const matched = item({ mreTenantId: A, mreRentTerm: '2026120200', reconciliationCount: 1, coverage: 'MATCHED' });
    expect([matched, partial, unknown].sort(compareMonthTerms)).toEqual([unknown, partial, matched]);
  });
});

describe('getMonthTerms: MRE state and totals (§37.9)', () => {
  const state = (s: MreTermStateView['state'], total: string, balance: string, payment: string): MreTermStateView => ({
    state: s,
    totalAmount: eur(total),
    balance: eur(balance),
    payment: eur(payment),
  });

  it('mre is MRE’s own state beside the coverage: MRE paid through a credit while DE matched nothing stays UNMATCHED', async () => {
    const { run } = harness({
      mre: [
        rent(A, '2026120100', '800.00', state('PAID', '0.00', '-800.00', '0.00')),
        rent(B, '2026120100', '800.00', state('NOT_PAID', '1600.00', '800.00', '0.00')),
      ],
      de: [rec(B, '2026120100', 'CONFIRMED', '800.00')],
    });
    const byTenant = Object.fromEntries((await run()).items.map((i) => [i.mreTenantId, [i.coverage, i.mre?.state]]));
    expect(byTenant).toEqual({ [A]: ['UNMATCHED', 'PAID'], [B]: ['MATCHED', 'NOT_PAID'] });
  });

  it('every MRE state passes through with its amounts; NOT_DUE for a future month', async () => {
    const states = (['PAID', 'PARTIALLY_PAID', 'NOT_PAID', 'NOT_DUE'] as const).map((s, n) => state(s, `${n + 1}00.00`, `${n * 10}.00`, `${n}.01`));
    const { run } = harness({ mre: states.map((s, n) => rent(A, `202612010${n}`, '800.00', s)) });
    expect((await run()).items.map((i) => i.mre)).toEqual(states);
  });

  it('a DE-only term and UNAVAILABLE have mre null; UNAVAILABLE has no totals', async () => {
    const available = await harness({ mre: [rent(A, '2026120100', '800.00')], de: [rec(C, '2026121500', 'CONFIRMED', '100.00')] }).run();
    expect(available.items.map((i) => [i.mreTenantId, i.mre === null])).toEqual([
      [A, false],
      [C, true],
    ]);
    const down = await harness({ mre: new MreUnavailableError('down'), de: [rec(A, '2026120100', 'CONFIRMED', '800.00')] }).run();
    expect(down.items.map((i) => i.mre)).toEqual([null]);
    expect(down.totals).toBeNull();
  });

  it('an overpayment never offsets an open term: A 500.00 open, B 500.00 overpaid → openAmount 500.00, overpaidAmount 500.00', async () => {
    const { run } = harness({
      mre: [rent(A, '2026120100', '500.00'), rent(B, '2026120100', '500.00')],
      de: [rec(B, '2026120100', 'CONFIRMED', '1000.00'), rec(C, '2026121500', 'CONFIRMED', '70.00')],
    });
    expect((await run()).totals).toEqual({ amountDue: eur('1000.00'), matchedTotal: eur('1000.00'), openAmount: eur('500.00'), overpaidAmount: eur('500.00') });
  });

  it('amountDue − matchedTotal = openAmount − overpaidAmount on every fixture', async () => {
    const fixtures: { mre: MreMonthRentView[]; de: MonthTermReconciliation[] }[] = [
      { mre: [], de: [] },
      { mre: [rent(A, '2026120100', '800.00')], de: [] },
      { mre: [rent(A, '2026120100', '800.00'), rent(B, '2026120100', '0.00')], de: [rec(A, '2026120100', 'CONFIRMED', '800.01')] },
      {
        mre: [rent(A, '2026120100', '850.00'), rent(B, '2026120100', '650.00'), rent(C, '2026120100', '300.00')],
        de: [rec(A, '2026120100', 'CONFIRMED', '400.00'), rec(B, '2026120100', 'CONFIRMED', '900.00'), rec(C, '2026121500', 'CONFIRMED', '10.00')],
      },
    ];
    for (const fixture of fixtures) {
      const totals = (await harness(fixture).run()).totals;
      expect(totals).not.toBeNull();
      if (totals === null) continue;
      expect(totals.amountDue.subtract(totals.matchedTotal).equals(totals.openAmount.subtract(totals.overpaidAmount))).toBe(true);
    }
  });

  it('totalsOf sums only items with an amountDue: an item without one is not counted as 0.00', () => {
    const items = [
      item({
        mreTenantId: A,
        mreRentTerm: '2026120100',
        amountDue: eur('800.00'),
        matchedTotal: eur('300.00'),
        openAmount: eur('500.00'),
        coverage: 'PARTIALLY_MATCHED',
      }),
      item({ mreTenantId: B, mreRentTerm: '2026120100', inMre: false, amountDue: null, matchedTotal: eur('90.00'), coverage: null, openAmount: null }),
    ];
    expect(totalsOf(items)).toEqual({ amountDue: eur('800.00'), matchedTotal: eur('300.00'), openAmount: eur('500.00'), overpaidAmount: eur('0.00') });
  });
});
