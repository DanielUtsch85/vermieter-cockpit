import { describe, expect, it } from 'vitest';
import type { Fingerprinter } from '../../shared/index.js';
import {
  MRE_LEASE_ETAG,
  applyChange,
  driftedTerms,
  editabilityOf,
  effectiveMonthOf,
  holdsChange,
  leaseChangeFingerprint,
  leaseIsComplete,
  mreLeaseETag,
  refuseChange,
  type LeaseChange,
  type LeaseTermSnapshot,
  type MreTenantLease,
} from './mre-tenant-lease.js';

/** §37.13 rules 4 to 7 (VC-X-103): the ETag, the preconditions, the change as built, the no-op and the drift. Synthetic values only. */
/** A stand-in for SHA-256 (no Node module in a domain test): 64 hex digits that change with every character. */
const sha: Fingerprinter = {
  sha256Hex: (text) => {
    let h = 2166136261;
    let out = '';
    for (let round = 0; round < 8; round++) {
      for (const c of `${round}${text}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      out += h.toString(16).padStart(8, '0');
    }
    return out;
  },
};

const PROPERTY = '6512f0c2a1b2c3d4e5f60b01';
const OTHER = '6512f0c2a1b2c3d4e5f60b02';
const lease: MreTenantLease = {
  mreTenantId: '6512f0c2a1b2c3d4e5f60a01',
  beginDate: '2025-01-01',
  endDate: '2027-12-31',
  terminationDate: null,
  leaseTypeId: '6512f0c2a1b2c3d4e5f60c01',
  lines: [
    {
      mrePropertyId: PROPERTY,
      entryDate: '2025-01-01',
      exitDate: '2027-12-31',
      rent: '700.00',
      expenses: [{ title: 'Nebenkosten', amount: '150.00', beginDate: '2025-01-01', endDate: '2027-12-31' }],
    },
    { mrePropertyId: OTHER, entryDate: '2025-01-01', exitDate: '2027-12-31', rent: '50.00', expenses: [] },
  ],
};
const amounts = (over: Partial<Extract<LeaseChange, { change: 'AMOUNTS_FROM' }>> = {}): LeaseChange => ({
  change: 'AMOUNTS_FROM',
  mrePropertyId: PROPERTY,
  effectiveMonth: '2026-04',
  ...over,
});

describe('mreLeaseETag (rule 4)', () => {
  it('has the form ml-<32 hex> and changes with every lease field', () => {
    const tag = mreLeaseETag(lease, sha);
    expect(tag).toMatch(MRE_LEASE_ETAG);
    expect(mreLeaseETag({ ...lease, endDate: '2028-12-31' }, sha)).not.toBe(tag);
    expect(mreLeaseETag({ ...lease, terminationDate: '2026-06-30' }, sha)).not.toBe(tag);
    const lines = lease.lines.map((l, i) => (i === 0 ? { ...l, rent: '700.01' } : l));
    expect(mreLeaseETag({ ...lease, lines }, sha)).not.toBe(tag);
  });

  it('does not change with anything outside the lease fields', () => {
    const withMore = { ...lease, name: 'anything', payments: ['1'] } as MreTenantLease;
    expect(mreLeaseETag(withMore, sha)).toBe(mreLeaseETag(lease, sha));
  });
});

describe('refuseChange and editabilityOf (rule 5, edge cases 1 and 2)', () => {
  it('refuses every change of an incomplete lease and says so in editable', () => {
    const incomplete = { ...lease, endDate: null };
    expect(leaseIsComplete(incomplete)).toBe(false);
    expect(refuseChange(incomplete, { change: 'EXTEND', endDate: '2029-01-31' })).toEqual({ code: 'LEASE_INCOMPLETE' });
    expect(editabilityOf(incomplete).terminate).toEqual({ possible: false, reason: 'LEASE_INCOMPLETE' });
    const noRent = { ...lease, lines: [{ ...lease.lines[0]!, rent: null }] };
    expect(refuseChange(noRent, amounts({ rent: '800.00' }))).toEqual({ code: 'LEASE_INCOMPLETE' });
  });

  it('never offers withdrawing a termination (contract case 8)', () => {
    expect(editabilityOf(lease).withdrawTermination).toEqual({ possible: false, reason: 'NOT_POSSIBLE_IN_MRE' });
    expect(editabilityOf(lease).terminate).toEqual({ possible: true });
  });

  it('checks the dates of TERMINATE and EXTEND', () => {
    expect(refuseChange(lease, { change: 'TERMINATE', terminationDate: '2026-06-30' })).toBeUndefined();
    expect(refuseChange(lease, { change: 'TERMINATE', terminationDate: '2024-12-31' })).toMatchObject({ reason: 'TERMINATION_OUTSIDE_LEASE' });
    expect(refuseChange(lease, { change: 'TERMINATE', terminationDate: '2028-01-01' })).toMatchObject({ reason: 'TERMINATION_OUTSIDE_LEASE' });
    expect(refuseChange(lease, { change: 'EXTEND', endDate: '2027-12-31' })).toMatchObject({ reason: 'END_NOT_LATER' });
    expect(refuseChange(lease, { change: 'EXTEND', endDate: '2028-12-31' })).toBeUndefined();
  });

  it('checks the month of AMOUNTS_FROM against the line and the lease', () => {
    expect(refuseChange(lease, amounts({ rent: '800.00' }))).toBeUndefined();
    expect(refuseChange(lease, amounts({ rent: '800.00', effectiveMonth: '2025-01' }))).toMatchObject({ reason: 'MONTH_NOT_AFTER_ENTRY' });
    expect(refuseChange(lease, amounts({ rent: '800.00', effectiveMonth: '2028-01' }))).toMatchObject({ reason: 'MONTH_AFTER_LEASE_END' });
    expect(refuseChange({ ...lease, terminationDate: '2026-02-28' }, amounts({ rent: '800.00' }))).toMatchObject({ reason: 'MONTH_AFTER_LEASE_END' });
    expect(refuseChange(lease, amounts({ rent: '800.00', mrePropertyId: '6512f0c2a1b2c3d4e5f60b09' }))).toMatchObject({ reason: 'NO_LINE_FOR_MONTH' });
  });

  it('lets an expenses-only change start in the entry month: it splits no line, so no earlier term changes (As implemented 6)', () => {
    const entryMonth = { expenses: [{ title: 'Nebenkosten', amount: '160.00' }], effectiveMonth: '2025-01' };
    const fromEntry = amounts(entryMonth);
    expect(refuseChange(lease, fromEntry)).toBeUndefined();
    expect(applyChange(lease, fromEntry).lines[0]).toEqual({
      ...lease.lines[0],
      expenses: [{ title: 'Nebenkosten', amount: '160.00', beginDate: '2025-01-01', endDate: '2027-12-31' }],
    });
    // With a rent the same month is refused: the line would have no earlier part to keep.
    expect(refuseChange(lease, amounts({ ...entryMonth, rent: '800.00' }))).toMatchObject({ reason: 'MONTH_NOT_AFTER_ENTRY' });
  });

  it('refuses a month covered by two lines of the same property as ambiguous', () => {
    const twice = { ...lease, lines: [lease.lines[0]!, { ...lease.lines[0]!, rent: '1.00' }] };
    expect(refuseChange(twice, amounts({ rent: '800.00' }))).toEqual({ code: 'AMBIGUOUS_LINE' });
  });
});

describe('applyChange (rule 6)', () => {
  it('TERMINATE sets the termination date alone', () => {
    expect(applyChange(lease, { change: 'TERMINATE', terminationDate: '2026-06-30' })).toEqual({ ...lease, terminationDate: '2026-06-30' });
  });

  it('EXTEND moves the end date and the exit and expense end dates that ended with the lease', () => {
    const shorter = { ...lease, lines: [lease.lines[0]!, { ...lease.lines[1]!, exitDate: '2026-12-31' }] };
    const after = applyChange(shorter, { change: 'EXTEND', endDate: '2028-12-31' });
    expect(after.endDate).toBe('2028-12-31');
    expect(after.lines[0]).toMatchObject({ exitDate: '2028-12-31', expenses: [{ endDate: '2028-12-31' }] });
    expect(after.lines[1]?.exitDate).toBe('2026-12-31');
  });

  it('AMOUNTS_FROM with a rent splits the line on the first of the month and carries the expenses', () => {
    const after = applyChange(lease, amounts({ rent: '800.00' }));
    expect(after.lines).toEqual([
      { ...lease.lines[0], exitDate: '2026-03-31', expenses: [{ title: 'Nebenkosten', amount: '150.00', beginDate: '2025-01-01', endDate: '2026-03-31' }] },
      {
        mrePropertyId: PROPERTY,
        entryDate: '2026-04-01',
        exitDate: '2027-12-31',
        rent: '800.00',
        expenses: [{ title: 'Nebenkosten', amount: '150.00', beginDate: '2026-04-01', endDate: '2027-12-31' }],
      },
      lease.lines[1],
    ]);
  });

  it('AMOUNTS_FROM with expenses only closes the old ones in the same line and opens the new ones', () => {
    const after = applyChange(lease, amounts({ expenses: [{ title: 'Nebenkosten', amount: '175.00' }] }));
    expect(after.lines).toHaveLength(2);
    expect(after.lines[0]?.rent).toBe('700.00');
    expect(after.lines[0]?.expenses).toEqual([
      { title: 'Nebenkosten', amount: '150.00', beginDate: '2025-01-01', endDate: '2026-03-31' },
      { title: 'Nebenkosten', amount: '175.00', beginDate: '2026-04-01', endDate: '2027-12-31' },
    ]);
  });

  it('keeps an expense that begins after the month as it is', () => {
    const later = { title: 'Garten', amount: '10.00', beginDate: '2026-07-01', endDate: '2027-12-31' };
    const withLater = { ...lease, lines: [{ ...lease.lines[0]!, expenses: [...lease.lines[0]!.expenses, later] }, lease.lines[1]!] };
    const after = applyChange(withLater, amounts({ expenses: [{ title: 'Nebenkosten', amount: '175.00' }] }));
    expect(after.lines[0]?.expenses).toContainEqual(later);
  });
});

describe('holdsChange (rule 7 steps 5 and 9, edge case 5)', () => {
  it('sees each change as built, and the same amounts as before as a no-op', () => {
    for (const change of [
      { change: 'TERMINATE', terminationDate: '2026-06-30' } as const,
      { change: 'EXTEND', endDate: '2028-12-31' } as const,
      amounts({ rent: '800.00' }),
      amounts({ expenses: [{ title: 'Nebenkosten', amount: '175.00' }] }),
      amounts({ rent: '800.00', expenses: [] }),
    ]) {
      expect(holdsChange(lease, change)).toBe(false);
      expect(holdsChange(applyChange(lease, change), change)).toBe(true);
    }
    expect(holdsChange(lease, amounts({ rent: '700', expenses: [{ title: 'Nebenkosten', amount: '150' }] }))).toBe(true);
  });
});

describe('effectiveMonthOf, the fingerprint and the drift', () => {
  it('names the first month a change can touch', () => {
    expect(effectiveMonthOf(lease, { change: 'TERMINATE', terminationDate: '2026-12-15' })).toBe('2027-01');
    expect(effectiveMonthOf(lease, { change: 'EXTEND', endDate: '2028-12-31' })).toBe('2028-01');
    expect(effectiveMonthOf(lease, amounts({ rent: '1' }))).toBe('2026-04');
  });

  it('fingerprints the normalised change and the path id', () => {
    expect(leaseChangeFingerprint('a', amounts({ rent: '800' }))).toBe(leaseChangeFingerprint('a', amounts({ rent: '800.00' })));
    expect(leaseChangeFingerprint('a', amounts({ rent: '800' }))).not.toBe(leaseChangeFingerprint('b', amounts({ rent: '800' })));
  });

  const term = (t: string, grandTotal: string, payments: string[] = []): LeaseTermSnapshot => ({ term: t, grandTotal, payments });
  const before = [term('2026030100', '850', ['850']), term('2026040100', '850', ['850']), term('2026050100', '850')];

  it('names a term before the month that changed, and a payment lost from the month on', () => {
    const change = amounts({ rent: '800.00' });
    expect(
      driftedTerms(change, '2026-04', before, [term('2026030100', '850', ['850']), term('2026040100', '950', ['850']), term('2026050100', '950')]),
    ).toEqual([]);
    expect(
      driftedTerms(change, '2026-04', before, [term('2026030100', '900', ['850']), term('2026040100', '950', ['850']), term('2026050100', '950')]),
    ).toEqual(['2026030100']);
    expect(driftedTerms(change, '2026-04', before, [term('2026030100', '850', ['850']), term('2026040100', '950'), term('2026050100', '950')])).toEqual([
      '2026040100',
    ]);
  });

  it('guards every remaining term of an extension, and a paid term a termination drops', () => {
    const extend = { change: 'EXTEND', endDate: '2028-12-31' } as const;
    expect(driftedTerms(extend, '2028-01', before, [...before, term('2028010100', '850')])).toEqual([]);
    expect(driftedTerms(extend, '2028-01', before, [before[0]!, before[1]!, term('2026050100', '1')])).toEqual(['2026050100']);
    const terminate = { change: 'TERMINATE', terminationDate: '2026-03-31' } as const;
    expect(driftedTerms(terminate, '2026-04', before, [before[0]!])).toEqual(['2026040100']);
  });
});
