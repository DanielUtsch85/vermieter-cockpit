import { describe, expect, it } from 'vitest';
import type { MreTenant } from '../api/tenants';
import {
  frequencyText,
  groupHistory,
  leaseEnd,
  mreTenantPagePath,
  readTenantStand,
  sharedNames,
  standText,
  tenantStandSearch,
  visibleTenants,
} from './tenants';

/** §37.10 rules 2 to 4 (VC-X-97): the list's filter, search and order, and the history's grouping. Synthetic data. */
function tenant(id: string, name: string, overrides: Partial<MreTenant> = {}): MreTenant {
  return {
    id,
    name,
    reference: '',
    leaseName: '',
    beginDate: null,
    endDate: null,
    terminationDate: null,
    frequency: 'months',
    status: 'inprogress',
    guaranty: null,
    discount: null,
    total: null,
    properties: [],
    contacts: [],
    address: [],
    ...overrides,
  };
}

const ID = (n: number) => `64b7f0c2a1b2c3d4e5f607${String(n).padStart(2, '0')}`;

describe('the filter „Stand“ in the URL', () => {
  it('„laufend“ is the default and has no search part; only beendet and alle are read', () => {
    expect(readTenantStand('')).toBe('laufend');
    expect(readTenantStand('?stand=beendet')).toBe('beendet');
    expect(readTenantStand('?stand=alle')).toBe('alle');
    expect(readTenantStand('?stand=x')).toBe('laufend');
    expect(tenantStandSearch('laufend')).toBe('');
    expect(tenantStandSearch('beendet')).toBe('?stand=beendet');
  });
});

describe('visibleTenants', () => {
  const tenants = [
    tenant(ID(3), 'Zora Beispiel'),
    tenant(ID(2), 'Älbert Muster', { status: 'stopped' }),
    tenant(ID(1), 'albert muster'),
    tenant(ID(4), 'Otto Probe', {
      status: null,
      contacts: [{ name: 'Zora', email: 'zora@example.com', phones: ['0000'] }],
      address: ['Zoraweg 1'],
      reference: 'zora',
    }),
    tenant(ID(0), 'Albert Muster'),
  ];

  it('filters by MRE’s status; a Tenant without a known status only under „alle“', () => {
    expect(visibleTenants(tenants, 'laufend', '').map((t) => t.id)).toEqual([ID(0), ID(1), ID(3)]);
    expect(visibleTenants(tenants, 'beendet', '').map((t) => t.id)).toEqual([ID(2)]);
    expect(visibleTenants(tenants, 'alle', '')).toHaveLength(5);
  });

  it('sorts by name in German order, case and umlaut alike, then by id', () => {
    expect(visibleTenants(tenants, 'alle', '').map((t) => t.id)).toEqual([ID(0), ID(1), ID(2), ID(4), ID(3)]);
  });

  it('searches the name only: never a contact, an address or a reference (decision 5)', () => {
    expect(visibleTenants(tenants, 'alle', ' zora ').map((t) => t.id)).toEqual([ID(3)]);
    expect(visibleTenants(tenants, 'alle', 'example.com')).toEqual([]);
    expect(visibleTenants(tenants, 'alle', 'zoraweg')).toEqual([]);
    expect(visibleTenants(tenants, 'alle', 'MUSTER').map((t) => t.id)).toEqual([ID(0), ID(1), ID(2)]);
  });

  it('shared names are found exactly; an empty name is never shared', () => {
    expect([...sharedNames(tenants)]).toEqual([]);
    expect([...sharedNames([tenant(ID(1), 'A'), tenant(ID(2), 'A'), tenant(ID(3), 'B'), tenant(ID(5), ''), tenant(ID(6), '')])]).toEqual(['A']);
  });
});

describe('labels', () => {
  it('„Mietende“ is the termination date when set, else the end', () => {
    expect(leaseEnd({ terminationDate: '2026-06-30', endDate: '2034-02-28' })).toBe('2026-06-30');
    expect(leaseEnd({ terminationDate: null, endDate: '2034-02-28' })).toBe('2034-02-28');
  });

  it('status and frequency in German; an unknown frequency as MRE writes it', () => {
    expect([standText('inprogress'), standText('stopped'), standText(null)]).toEqual(['läuft', 'beendet', '–']);
    expect(['', 'months', 'weeks', 'days', 'hours', 'years', 'quarters'].map(frequencyText)).toEqual([
      'je Monat',
      'je Monat',
      'je Woche',
      'je Tag',
      'je Stunde',
      'je Jahr',
      'je quarters',
    ]);
  });

  it('MRE’s own tenant page under /landlord; without the Realm’s name MRE’s start page', () => {
    expect(mreTenantPagePath('Haus Muster', ID(1))).toBe(`/landlord/Haus%20Muster/tenants/${ID(1)}`);
    expect(mreTenantPagePath(undefined, ID(1))).toBe('/landlord');
    expect(mreTenantPagePath('', ID(1))).toBe('/landlord');
  });
});

describe('groupHistory', () => {
  const items = ['2027-02', '2027-01', '2026-12', '2026-03', '2025-12', '2025-01', '2024-06'].map((month) => ({ month }));

  it('future terms apart; the rest by year, newest first, the current and the previous year open', () => {
    const { years, future } = groupHistory(items, '2026-12');
    expect(future.map((i) => i.month)).toEqual(['2027-02', '2027-01']);
    expect(years.map((y) => [y.year, y.items.map((i) => i.month), y.open])).toEqual([
      ['2026', ['2026-12', '2026-03'], true],
      ['2025', ['2025-12', '2025-01'], true],
      ['2024', ['2024-06'], false],
    ]);
  });

  it('nothing due yet: no year, all future', () => {
    expect(groupHistory([{ month: '2099-01' }], '2026-12')).toEqual({ years: [], future: [{ month: '2099-01' }] });
  });
});
