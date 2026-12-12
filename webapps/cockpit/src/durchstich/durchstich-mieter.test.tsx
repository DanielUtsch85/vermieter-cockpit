// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TENANT } from '../rent/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { TERM_OCT } from './fake-backend.test-support';
import { commands, go, openApp, requests, settle, useDurchstich } from './walk.test-support';

/**
 * „Mieter“ (api-design.md §37.10 rules 2 to 4 and 8, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12) against the
 * App and the stateful fake backend: the menu entry after „Mieten“, the list from MRE's own list, the detail from the
 * same read, the history from DE by the Tenant's id, and no name or contact in any DE request. Synthetic data only.
 */

const backend = useDurchstich();
const LIST = `/cockpit/r/${REALM_A}/mieter`;
const h1 = () => screen.getByRole('heading', { level: 1 });
const EMAIL = 'mieterin@example.com';
const HISTORY = `/api/v1/rent-reconciliations/tenants/${TENANT}/history`;

function seedTenants() {
  backend().mreTenants = [
    {
      _id: TENANT,
      name: 'Erika Muster',
      status: 'inprogress',
      total: 850,
      frequency: 'months',
      beginDate: '01/01/2026',
      contacts: [{ email: EMAIL }],
      street1: 'Musterweg 1',
    },
  ];
}

describe('the area „Mieter“ (§37.10, VC-X-97)', () => {
  it('the menu names „Mieter“ after „Mieten“; the list, then the detail with its history, no command and no name sent to DE', async () => {
    seedTenants();
    await openApp(backend(), `/cockpit/r/${REALM_A}/`);
    const nav = await screen.findByRole('navigation', { name: 'Hauptnavigation' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels.indexOf('Mieter')).toBe(labels.indexOf('Mieten') + 1);
    expect(within(nav).getByRole('link', { name: 'Mieter' }).getAttribute('href')).toBe(LIST);
    await go(LIST);
    await waitFor(() => expect(h1().textContent).toBe('Mieter'));
    fireEvent.click(await screen.findByRole('link', { name: 'Erika Muster' }));
    await waitFor(() => expect(h1().textContent).toBe('Mieter im Detail'));
    expect(document.title).not.toContain('Erika');
    expect(await screen.findByText(EMAIL)).toBeTruthy();
    const history = await screen.findByRole('region', { name: 'Mietgeschichte' });
    await waitFor(() =>
      expect(within(history).getByRole('link', { name: 'Termin öffnen' }).getAttribute('href')).toBe(
        `/cockpit/r/${REALM_A}/mieten/termin/${TENANT}/${TERM_OCT}`,
      ),
    );
    await settle();
    for (const sent of backend().sent.filter((s) => s.path.startsWith('/api/v1/'))) {
      const text = `${decodeURIComponent(`${sent.path}${sent.search}`)} ${JSON.stringify([...sent.headers])} ${sent.body ?? ''}`;
      for (const value of ['Erika', 'Muster', EMAIL, 'Musterweg']) expect(text).not.toContain(value);
    }
    expect(requests(backend(), 'GET', HISTORY)).toHaveLength(1);
    expect(requests(backend(), 'GET', `/api/v2/tenants/${TENANT}`)).toEqual([]);
    expect(commands(backend())).toEqual([]);
  });

  it('a term links to its Tenant', async () => {
    seedTenants();
    await openApp(backend(), `/cockpit/r/${REALM_A}/mieten/termin/${TENANT}/${TERM_OCT}`);
    const link = await screen.findByRole('link', { name: 'Mieter öffnen' });
    expect(link.getAttribute('href')).toBe(`${LIST}/${TENANT}`);
    await settle();
  });
});
