// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TENANT } from '../rent/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { MRE_LINKED, MRE_UNLINKED, MRE_UNLINKED_NAME } from './fake-setup.test-support';
import { commands, go, openApp, requests, settle, useDurchstich } from './walk.test-support';

/**
 * „Objekte“ (api-design.md §37.10 rules 5, 6 and 8, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12, decisions 8
 * to 10) against the App and the stateful fake backend: the menu entry after „Mieter“, the list from MRE's own list
 * with „im Cockpit verknüpft“ from DE's references, the detail from the same read, a property ↔ its Tenants, no
 * `digicode`, and no name or address in any DE request. Synthetic data only.
 */

const backend = useDurchstich();
const LIST = `/cockpit/r/${REALM_A}/objekte`;
const h1 = () => screen.getByRole('heading', { level: 1 });
const DOOR_CODE = '4711';

function seed() {
  backend().setup.mreProperties.set(REALM_A, [
    {
      _id: MRE_LINKED,
      name: 'Testhaus Wohnung 1',
      surface: 60,
      address: { street1: 'Testweg 2', zipCode: '00000', city: 'Teststadt' },
      status: 'occupied',
      occupantLabel: 'Erika Muster',
      digicode: DOOR_CODE,
      occupancyHistory: [{ id: TENANT, name: 'Erika Muster', beginDate: '01/01/2026', endDate: '31/12/2034' }],
    },
    { _id: MRE_UNLINKED, name: MRE_UNLINKED_NAME, type: 'office', status: 'vacant', digicode: DOOR_CODE },
  ]);
  backend().mreTenants = [
    {
      _id: TENANT,
      name: 'Erika Muster',
      status: 'inprogress',
      total: 850,
      frequency: 'months',
      beginDate: '01/01/2026',
      properties: [{ propertyId: MRE_LINKED, rent: 700, property: { name: 'Alte Kopie', digicode: DOOR_CODE } }],
    },
  ];
}

describe('the area „Objekte“ (§37.10, VC-X-97)', () => {
  it('the menu names „Objekte“ after „Mieter“; list, detail, its Tenant and back; no digicode, no command, no name sent to DE', async () => {
    seed();
    await openApp(backend(), `/cockpit/r/${REALM_A}/`);
    const nav = await screen.findByRole('navigation', { name: 'Hauptnavigation' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels.indexOf('Objekte')).toBe(labels.indexOf('Mieter') + 1);
    expect(within(nav).getByRole('link', { name: 'Objekte' }).getAttribute('href')).toBe(LIST);
    await go(LIST);
    await waitFor(() => expect(h1().textContent).toBe('Objekte'));
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    const texts = rows.map((row) => (row.textContent ?? '').replace(/\u00a0/g, ' '));
    expect(texts[0]).toContain('vermietet an Erika Muster');
    expect(texts[0]).toMatch(/ja$/);
    expect(texts[1]).toContain('Büro');
    expect(texts[1]).toMatch(/freinein$/);
    fireEvent.click(within(table).getByRole('link', { name: 'Testhaus Wohnung 1' }));
    await waitFor(() => expect(h1().textContent).toBe('Objekt im Detail'));
    expect(document.title).not.toContain('Testhaus');
    const occupancy = await screen.findByRole('region', { name: 'Belegung' });
    fireEvent.click(within(occupancy).getByRole('link', { name: 'Erika Muster' }));
    await waitFor(() => expect(h1().textContent).toBe('Mieter im Detail'));
    // Back from the lease's property, by its MRE id; the current name wins over the lease's copy (edge case 7).
    fireEvent.click(await screen.findByRole('link', { name: 'Testhaus Wohnung 1' }));
    await waitFor(() => expect(h1().textContent).toBe('Objekt im Detail'));
    expect(document.body.textContent).not.toContain(DOOR_CODE);
    await settle();
    for (const sent of backend().sent.filter((s) => s.path.startsWith('/api/v1/'))) {
      const text = `${decodeURIComponent(`${sent.path}${sent.search}`)} ${JSON.stringify([...sent.headers])} ${sent.body ?? ''}`;
      for (const value of ['Erika', 'Testhaus', 'Testweg', 'Teststadt', DOOR_CODE]) expect(text).not.toContain(value);
    }
    expect(requests(backend(), 'GET', `/api/v2/properties/${MRE_LINKED}`)).toEqual([]);
    expect(commands(backend())).toEqual([]);
  });

  it('an unlinked property links to Einrichtung → Objekte', async () => {
    seed();
    await openApp(backend(), `${LIST}/${MRE_UNLINKED}`);
    const link = await screen.findByRole('link', { name: 'Einrichtung → Objekte verknüpfen' });
    expect(link.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/einrichtung/objekte`);
    await settle();
  });
});
