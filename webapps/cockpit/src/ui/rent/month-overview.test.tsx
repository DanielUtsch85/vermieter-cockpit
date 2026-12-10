// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { monthTerms, TENANT, TENANT_2, TENANT_3, TENANT_4, TERM } from '../../rent/fixtures.test-support';
import { currentMonth } from '../../rent/month-overview';
import { parseRoute } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { RentArea } from './RentArea';

/**
 * „Monatsübersicht“ of the Mietabgleich (Issue #440; api-design.md §37.8; Entscheidung des Projektinhabers, 2026-12-10)
 * in jsdom with the real client, routed by the URL as the app does: the rows in the route's order with Soll, bestätigt
 * zugeordnet and offen, the counter only under AVAILABLE, the month links, the link to the term, and never a command.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/mietabgleich`;
const MONTH = (month: string) => `GET /api/v1/rent-reconciliations/months/${month}`;
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;

function Routed({ client }: { readonly client: ReturnType<typeof createDeClient> }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area') return null;
  return (
    <RentArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      reconciliationId={route.reconciliationId}
      rentTerm={route.rentTerm}
      rentMonth={route.rentMonth}
      search={search}
    />
  );
}

function area(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} />
    </QueryClientProvider>,
  );
  return { calls };
}

afterEach(cleanup);

/** The text with the non-breaking spaces of the money format as plain spaces. */
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const rows = () => within(screen.getByRole('list', { name: 'Miettermine März 2026' })).getAllByRole('listitem');

describe('the month overview (Issue #440, §37.8)', () => {
  it('the rows in the route order with Soll, bestätigt zugeordnet and offen; partial, overpaid, unknown and ohne Zuordnung recognisable', async () => {
    const { calls } = area({ [MONTH('2026-03')]: [() => json(200, monthTerms())] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText('4 von 5 Terminen offen')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Miettermine März 2026' })).toBeTruthy();
    const texts = rows().map((row) => plain(row.textContent));
    // Never re-sorted: the server order, open terms first.
    expect(texts.map((t) => [TENANT, TENANT_2, TENANT_3, TENANT_4].find((id) => t.includes(id)))).toEqual([TENANT_2, TENANT, TENANT, TENANT_3, TENANT_4]);
    expect(texts[0]).toContain('Nicht zugeordnet');
    expect(texts[0]).toContain('Soll laut MRE: 650,00 €');
    expect(texts[0]).toContain('Bestätigt zugeordnet: 0,00 €');
    expect(texts[0]).toContain('Offen: 650,00 €');
    expect(texts[0]).toContain('ohne Zuordnung');
    expect(texts[1]).toContain('Teilweise zugeordnet');
    expect(texts[1]).toContain('Offen: 550,00 €');
    expect(texts[1]).not.toContain('ohne Zuordnung');
    expect(texts[2]).toContain('Deckung unbekannt');
    expect(texts[2]).toContain('Soll laut MRE: unbekannt');
    expect(texts[2]).toContain('Offen: unbekannt');
    expect(texts[2]).toContain('In MRE für diesen Monat nicht geliefert');
    expect(texts[3]).toContain('Überzahlt: 100,00 €');
    expect(texts[3]).not.toContain('Offen');
    expect(texts[4]).toContain('Vollständig zugeordnet');
    expect(texts[4]).toContain('Offen: 0,00 €');
    // No sum over the rows (decision 6).
    expect(document.body.textContent).not.toMatch(/Summe|Gesamt|1\.950|3\.000/);
    expect(
      within(rows()[1] as HTMLElement)
        .getByRole('link', { name: 'Termin öffnen' })
        .getAttribute('href'),
    ).toBe(`${BASE}/termin/${TENANT}/${TERM}`);
    await settle();
    expect(calls.map(routeOf)).toEqual([MONTH('2026-03')]);
  });

  it('the month links step across the year; following one reads that month and sends no command', async () => {
    const { calls } = area(
      {
        [MONTH('2026-12')]: [() => json(200, monthTerms({ month: '2026-12', items: [] }))],
        [MONTH('2027-01')]: [() => json(200, monthTerms({ month: '2027-01', items: [] }))],
      },
      `${BASE}/monat/2026-12`,
    );
    expect(await screen.findByText('MRE führt für diesen Monat keinen Miettermin, und DE hat keine Zuordnung dazu.')).toBeTruthy();
    expect(screen.queryByText(/Terminen? offen/)).toBeNull();
    const months = screen.getByRole('navigation', { name: 'Monat wählen' });
    expect(within(months).getByRole('link', { name: 'Vorheriger Monat' }).getAttribute('href')).toBe(`${BASE}/monat/2026-11`);
    fireEvent.click(within(months).getByRole('link', { name: 'Nächster Monat' }), { button: 0 });
    expect(await screen.findByRole('heading', { level: 2, name: 'Miettermine Januar 2027' })).toBeTruthy();
    await settle();
    expect(calls.map(routeOf)).toEqual([MONTH('2026-12'), MONTH('2027-01')]);
  });

  it('UNAVAILABLE: a notice, no counter, DE terms with Soll and open unknown, never paid', async () => {
    const [, partial] = monthTerms().items;
    if (partial === undefined) throw new Error('fixture');
    const item = { ...partial, inMre: null, amountDue: null, coverage: null, openAmount: null };
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms({ mreStatus: 'UNAVAILABLE', items: [item] }))] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText(/MRE war nicht erreichbar oder antwortete unerwartet/)).toBeTruthy();
    expect(screen.queryByText(/Terminen? offen/)).toBeNull();
    const text = plain(rows()[0]?.textContent);
    expect(text).toContain('Soll laut MRE: unbekannt');
    expect(text).toContain('Bestätigt zugeordnet: 300,00 €');
    expect(text).toContain('Offen: unbekannt');
    // `inMre` is null without MRE: the row never claims MRE left the term out (review of #447, M10).
    expect(text).not.toContain('In MRE für diesen Monat nicht geliefert');
    expect(document.body.textContent).not.toMatch(/bezahlt|Vollständig/);
  });

  it('a 503 of the access check is explained; a refused answer is not shown', async () => {
    area({ [MONTH('2026-03')]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR')] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText(/Die Anmeldeprüfung bei MRE ist nicht erreichbar/)).toBeTruthy();
    cleanup();
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms({ month: '2026-04' }))] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByRole('button', { name: 'Erneut laden' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Miettermine März 2026' })).toBeNull();
  });

  it('the start page of the Mietabgleich links the overview of the current month (Europe/Berlin)', async () => {
    area({}, BASE);
    expect(screen.getByRole('link', { name: 'Monatsübersicht' }).getAttribute('href')).toBe(`${BASE}/monat/${currentMonth(new Date())}`);
    await settle();
  });
});
