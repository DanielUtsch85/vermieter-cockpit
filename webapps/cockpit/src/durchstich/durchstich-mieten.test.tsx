// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TENANT } from '../rent/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { EMAIL, TERM_OCT } from './fake-backend.test-support';
import { go, openApp, requests, settle, useDurchstich } from './walk.test-support';

/**
 * „Mieten“ (api-design.md §37.10 rule 1; Entscheidung des Projektinhabers, 2026-12-12, decisions 1 and 11): the area
 * „Mietabgleich“ is renamed, its landing page is the month overview, the list is „Abgleich“, and every old path is
 * forwarded in the cockpit, the query unchanged, against the App and the stateful fake backend. Each row of the forward
 * table is one case here; the table itself is tested row by row in routing.test.ts.
 */

const backend = useDurchstich();
const OLD = `/cockpit/r/${REALM_A}/mietabgleich`;
const NEW = `/cockpit/r/${REALM_A}/mieten`;
const TASK_FILTER = '?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1';
const h1 = () => screen.getByRole('heading', { level: 1 });
const MONTHS = /^\/api\/v1\/rent-reconciliations\/months\//;
const where = () => `${window.location.pathname}${window.location.search}`;

describe('the area „Mieten“ and the forward of the old paths (§37.10 rule 1)', () => {
  it('the menu says „Mieten“ and opens the month overview of the current month; „Abgleich“ is linked from it', async () => {
    await openApp(backend(), `/cockpit/r/${REALM_A}/`);
    const nav = await screen.findByRole('navigation', { name: 'Hauptnavigation' });
    expect(within(nav).getByRole('link', { name: 'Mieten' }).getAttribute('href')).toBe(NEW);
    expect(within(nav).queryByRole('link', { name: 'Mietabgleich' })).toBeNull();
    await go(NEW);
    await waitFor(() => expect(h1().textContent).toBe('Monatsübersicht'));
    expect(screen.getByRole('link', { name: 'Abgleich' }).getAttribute('href')).toBe(`${NEW}/abgleich`);
    await waitFor(() => expect(requests(backend(), 'GET', MONTHS)).toHaveLength(1));
    await settle();
  });

  it('the bare old path with the task filter lands on „Abgleich“ with that filter sent, not on the month overview; no history entry is added', async () => {
    const length = window.history.length;
    await openApp(backend(), `${OLD}${TASK_FILTER}`);
    await waitFor(() => expect(h1().textContent).toBe('Abgleich'));
    expect(where()).toBe(`${NEW}/abgleich${TASK_FILTER}`);
    expect(window.history.length).toBe(length);
    await waitFor(() => expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations').length).toBeGreaterThan(0));
    const list = requests(backend(), 'GET', '/api/v1/rent-reconciliations').map((s) => new URLSearchParams(s.search));
    expect(list.some((q) => q.get('status') === 'CONFIRMED' && q.get('mreWriteBackState') === 'NOT_WRITTEN,FAILED')).toBe(true);
    expect(requests(backend(), 'GET', MONTHS)).toEqual([]);
    await settle();
  });

  it('an old reconciliation path opens the reconciliation under „Mieten“', async () => {
    const t = backend().seedRent('CONFIRMED');
    const r = backend().seedReconciliation(t, { mreRealmId: REALM_A, status: 'CONFIRMED', confirmedAt: new Date('2026-10-02T08:00:00Z'), confirmedBy: EMAIL });
    await openApp(backend(), `${OLD}/${r.id}`);
    await waitFor(() => expect(h1().textContent).toBe('Zuordnung'));
    expect(where()).toBe(`${NEW}/${r.id}`);
    await settle();
  });

  it('an old term path opens the term under „Mieten“, the query kept', async () => {
    await openApp(backend(), `${OLD}/termin/${TENANT}/${TERM_OCT}?von=liste`);
    await waitFor(() => expect(h1().textContent).toBe('Abdeckung eines Termins'));
    expect(where()).toBe(`${NEW}/termin/${TENANT}/${TERM_OCT}?von=liste`);
    await settle();
  });

  it('an old month path opens that month under „Mieten“, its filters kept and applied', async () => {
    await openApp(backend(), `${OLD}/monat/2026-10?deckung=offen`);
    await waitFor(() => expect(h1().textContent).toBe('Monatsübersicht'));
    expect(where()).toBe(`${NEW}/monat/2026-10?deckung=offen`);
    await waitFor(() => expect(requests(backend(), 'GET', '/api/v1/rent-reconciliations/months/2026-10')).toHaveLength(1));
    expect(screen.getByRole('link', { name: 'Nächster Monat' }).getAttribute('href')).toBe(`${NEW}/monat/2026-11?deckung=offen`);
    await settle();
  });

  it('an old path never shows „Seite nicht gefunden“, not even on the first render (#473)', async () => {
    // Every node the App ever puts into the page, recorded as it is added, so a page shown for one render only is seen.
    const shown: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) shown.push(node.textContent ?? '');
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      for (const path of [OLD, `${OLD}${TASK_FILTER}`, `${OLD}/termin/${TENANT}/${TERM_OCT}`, `${OLD}/monat/2026-10`]) {
        await openApp(backend(), path);
        await waitFor(() => expect(where().startsWith(NEW)).toBe(true));
        await waitFor(() => expect(h1().textContent).not.toBe(''));
        await settle();
        cleanup();
      }
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.filter((text) => text.includes('Seite nicht gefunden'))).toEqual([]);
      // Counter-check: the recorder sees that page when it is shown.
      await openApp(backend(), `${OLD}/abgleich`);
      await screen.findByRole('heading', { name: 'Seite nicht gefunden' });
      expect(shown.some((text) => text.includes('Seite nicht gefunden'))).toBe(true);
    } finally {
      observer.disconnect();
    }
  });

  it('any other old path stays „nicht gefunden“ and is not forwarded', async () => {
    await openApp(backend(), `${OLD}/abgleich?status=CONFIRMED`);
    expect(await screen.findByRole('heading', { name: 'Seite nicht gefunden' })).toBeTruthy();
    expect(where()).toBe(`${OLD}/abgleich?status=CONFIRMED`);
    expect(requests(backend(), 'GET', /^\/api\/v1\/rent-reconciliations/)).toEqual([]);
  });
});
