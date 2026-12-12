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
import { listMreTenantNames } from '../../api/tenant-names';
import type { FetchLike } from '../../api/transport';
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

const BASE = `/cockpit/r/${REALM_A}/mieten`;
const MONTH = (month: string) => `GET /api/v1/rent-reconciliations/months/${month}`;
const TENANTS = 'GET /api/v2/tenants';
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;

function Routed({ client, fetch, names }: { readonly client: ReturnType<typeof createDeClient>; readonly fetch: FetchLike; readonly names: boolean }) {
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
      rentList={route.rentList}
      search={search}
      realmName="Bestand Ä/B"
      readTenantNames={names ? (signal) => listMreTenantNames(countingTokens(), REALM_A, fetch, signal) : undefined}
    />
  );
}

/** The month page; with `names` the Tenant list of MRE is read through the same recorded fetch as DE's calls. */
function area(routes: Record<string, (() => Response)[]>, path: string, names = false) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} fetch={fetch} names={names} />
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
    // The month's sums are the backend's (§37.9 rule 4, revising §37.8 decision 6); the browser adds nothing up.
    expect(plain(screen.getByLabelText('Summen des Monats').textContent)).toBe(
      'Soll laut MRE: 3.000,00 €bestätigt zugeordnet auf Termine laut MRE: 1.900,00 €offen: 1.200,00 €überzahlt: 100,00 €',
    );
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
    const item = { ...partial, inMre: null, amountDue: null, coverage: null, openAmount: null, mre: null };
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms({ mreStatus: 'UNAVAILABLE', items: [item], totals: null }))] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText(/MRE war nicht erreichbar oder antwortete unerwartet/)).toBeTruthy();
    expect(screen.queryByText(/Terminen? offen/)).toBeNull();
    const text = plain(rows()[0]?.textContent);
    expect(text).toContain('Soll laut MRE: unbekannt');
    expect(text).toContain('Bestätigt zugeordnet: 300,00 €');
    expect(text).toContain('Offen: unbekannt');
    // `inMre` is null without MRE: the row never claims MRE left the term out (review of #447, M10).
    expect(text).not.toContain('In MRE für diesen Monat nicht geliefert');
    expect(document.body.textContent).not.toMatch(/Vollständig|gezahlt/);
    // §37.9: no sums and no MRE state under UNAVAILABLE.
    expect(screen.queryByLabelText('Summen des Monats')).toBeNull();
    expect(text).toContain('Stand laut MRE: –');
  });

  it('a 503 of the access check is explained; a refused answer is not shown', async () => {
    area({ [MONTH('2026-03')]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR')] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText(/Die Anmeldeprüfung bei MRE ist nicht erreichbar/)).toBeTruthy();
    cleanup();
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms({ month: '2026-04' }))] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByRole('button', { name: 'Erneut laden' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Miettermine März 2026' })).toBeNull();
  });

  it('„Abgleich“ links the overview of the current month (Europe/Berlin)', async () => {
    area({}, `${BASE}/abgleich`);
    expect(screen.getByRole('link', { name: 'Monatsübersicht' }).getAttribute('href')).toBe(`${BASE}/monat/${currentMonth(new Date())}`);
    await settle();
  });

  it('the area „Mieten“ opens on the overview of the current month and links „Abgleich“ (§37.10 rule 1)', async () => {
    const now = currentMonth(new Date());
    const { calls } = area({ [MONTH(now)]: [() => json(200, monthTerms({ month: now }))] }, BASE);
    await screen.findByRole('link', { name: 'Vorheriger Monat' });
    expect(calls.map(routeOf)).toEqual([MONTH(now)]);
    expect(screen.getByRole('link', { name: 'Abgleich' }).getAttribute('href')).toBe(`${BASE}/abgleich`);
    await settle();
  });
});

describe('the rents month view, step 1 of way C (§37.9, VC-X-94)', () => {
  // Synthetic names only. Two Tenants share a name; TENANT_4 is missing from MRE's list (edge case 5).
  const tenants = [
    { _id: TENANT_2, name: ' Erika Muster ', properties: [{ property: { _id: 'p1', name: 'Wohnung 1' } }, { property: { _id: 'p2', name: 'Stellplatz' } }] },
    { _id: TENANT, name: 'Max Beispiel', properties: [{ property: { _id: 'p3', name: 'Wohnung 2' } }], contacts: [{ email: 'max@example.com' }] },
    { _id: TENANT_3, name: 'Max Beispiel', properties: [] },
  ];
  const NAMES = ['Erika Muster', 'Max Beispiel', 'Wohnung 1', 'Wohnung 2', 'Stellplatz', 'max@example.com'];
  const month = (search = '') =>
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms())], [TENANTS]: [() => json(200, tenants)] }, `${BASE}/monat/2026-03${search}`, true);
  const rowOf = (id: string, term = TERM) => rows().find((row) => row.textContent?.includes(`${id} · Terminschlüssel ${term}`)) as HTMLElement;

  it('names from MRE’s tenant list, read in the browser with the Realm; the same name with the id, the first property with +n, a missing Tenant by id', async () => {
    const { calls } = month();
    expect(await screen.findByText('Erika Muster')).toBeTruthy();
    expect(plain(rowOf(TENANT_2).textContent)).toContain('Erika Muster · Wohnung 1 +1');
    // §37.10 rule 7 (decision 10): the name opens the Tenant's detail; the path carries the MRE id only.
    expect(within(rowOf(TENANT_2)).getByRole('link', { name: 'Erika Muster' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieter/${TENANT_2}`);
    expect(within(rowOf(TENANT_4)).queryByRole('link', { name: /Muster|Beispiel/ })).toBeNull();
    // Two Tenants named „Max Beispiel“: each with its id as IdText next to the name (edge case 6).
    for (const id of [TENANT, TENANT_3]) {
      const row = rowOf(id);
      expect(row.textContent).toContain('Max Beispiel');
      expect(within(row).getAllByText(id).length).toBe(2);
    }
    expect(rowOf(TENANT_2).textContent?.match(new RegExp(TENANT_2, 'g'))?.length).toBe(1);
    expect(rowOf(TENANT_4).textContent).not.toMatch(/Muster|Beispiel/);
    await settle();
    const tenantCall = calls.find((c) => routeOf(c) === TENANTS);
    expect(tenantCall?.headers.get('organizationid')).toBe(REALM_A);
    expect(calls.map(routeOf).sort()).toEqual([MONTH('2026-03'), TENANTS].sort());
  });

  it('no name ever reaches the DE backend, a URL or the browser storage (Entscheidung 2026-12-11, point 2: mandatory)', async () => {
    const { calls } = month('?deckung=offen');
    expect(await screen.findByText('Erika Muster')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Erika' } });
    expect(decodeURIComponent(window.location.href)).not.toContain('Erika');
    fireEvent.click(screen.getByRole('link', { name: 'Nächster Monat' }), { button: 0 });
    await settle();
    const toDe = calls.filter((c) => new URL(c.url, 'https://cockpit.internal').pathname.startsWith('/api/v1/'));
    expect(toDe.length).toBeGreaterThan(0);
    for (const call of toDe) {
      // Decoded, so an encoded name (`Erika%20Muster`) is found as well.
      const sent = decodeURIComponent([call.url, call.body ?? '', ...[...call.headers.entries()].map(([k, v]) => `${k}: ${v}`)].join('\n'));
      for (const name of NAMES) expect(sent, call.url).not.toContain(name);
    }
    for (const name of [...NAMES, 'Erika']) {
      expect(window.location.href).not.toContain(encodeURIComponent(name));
      expect(window.location.href).not.toContain(name);
    }
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it('a failed tenant read: the ids as before, a short notice, the money columns unchanged', async () => {
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms())], [TENANTS]: [() => json(500, {})] }, `${BASE}/monat/2026-03`, true);
    expect(await screen.findByText(/Die Mieternamen aus MRE sind gerade nicht lesbar/)).toBeTruthy();
    const text = plain(rowOf(TENANT).textContent);
    expect(text).toContain(`Mieter in MRE ${TENANT}`);
    expect(text).toContain('Soll laut MRE: 850,00 €');
    expect(text).toContain('Offen: 550,00 €');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('„Deckung (Bankabgleich)“ and „Stand laut MRE“ are two separate fields, never one verdict; the explanation once under the list', async () => {
    month();
    await screen.findByText('Erika Muster');
    const matched = rowOf(TENANT_4);
    const field = (row: HTMLElement, name: string) => plain(row.querySelector(`[data-field="${name}"]`)?.textContent);
    expect(field(matched, 'deckung')).toBe('Deckung (Bankabgleich): Vollständig zugeordnet');
    expect(field(matched, 'mre-stand')).toBe('Stand laut MRE: teilweise bezahlt, gezahlt 700,00 € von 1.400,00 €');
    expect(field(rowOf(TENANT_3), 'mre-stand')).toBe('Stand laut MRE: bezahlt, gezahlt 900,00 € von 800,00 €');
    expect(field(rowOf(TENANT, '2026031500'), 'mre-stand')).toBe('Stand laut MRE: –');
    expect(screen.getAllByText(/„Stand laut MRE“ rechnet den übertragenen Saldo/)).toHaveLength(1);
  });

  it('NOT_DUE reads „noch nicht fällig“', async () => {
    const [first] = monthTerms().items;
    if (first === undefined || first.mre === null) throw new Error('fixture');
    const notDue = { ...first, mre: { ...first.mre, state: 'NOT_DUE' as const } };
    area({ [MONTH('2026-03')]: [() => json(200, monthTerms({ items: [notDue] }))] }, `${BASE}/monat/2026-03`);
    expect(await screen.findByText(/Stand laut MRE: noch nicht fällig, gezahlt/)).toBeTruthy();
  });

  it('the filters come from the URL query and go into it; an unknown value is no filter; the month links keep them', async () => {
    month('?deckung=offen&mre=teilweise-bezahlt');
    await screen.findByText('Max Beispiel');
    // „offen“ is not MATCHED; partially paid laut MRE: only TENANT's partial term (TENANT_4 is matched).
    expect(rows().map((row) => row.textContent?.includes(TENANT))).toEqual([true]);
    expect(screen.getByText('1 von 5 Terminen angezeigt')).toBeTruthy();
    expect(screen.getByText('4 von 5 Terminen offen')).toBeTruthy();
    const filters = screen.getByRole('group', { name: 'Filter' });
    expect(within(filters).getByRole('link', { name: 'gedeckt' }).getAttribute('href')).toBe(`${BASE}/monat/2026-03?deckung=gedeckt&mre=teilweise-bezahlt`);
    expect(within(filters).getAllByRole('link', { name: 'alle' })[0]?.getAttribute('href')).toBe(`${BASE}/monat/2026-03?mre=teilweise-bezahlt`);
    expect(screen.getByRole('link', { name: 'Nächster Monat' }).getAttribute('href')).toBe(`${BASE}/monat/2026-04?deckung=offen&mre=teilweise-bezahlt`);
    fireEvent.click(within(filters).getByRole('link', { name: 'überzahlt' }), { button: 0 });
    await settle();
    expect(window.location.search).toBe('?deckung=ueberzahlt&mre=teilweise-bezahlt');
    expect(screen.getByText('Kein Termin passt zum Filter.')).toBeTruthy();
    cleanup();
    month('?deckung=irgendwas&mre=PAID');
    await screen.findByText('Erika Muster');
    expect(rows()).toHaveLength(5);
  });

  it('the search is over the shown name only, never in the URL; ids and other text do not match', async () => {
    month('?deckung=offen');
    await screen.findByText('Erika Muster');
    const before = window.location.href;
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  max ' } });
    expect(rows().map((row) => [TENANT, TENANT_3].some((id) => row.textContent?.includes(id)))).toEqual([true, true, true]);
    expect(window.location.href).toBe(before);
    for (const other of [TENANT_2.slice(0, 10), 'Wohnung', '650', 'offen']) {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: other } });
      expect(screen.getByText('Kein Termin passt zum Filter.'), other).toBeTruthy();
    }
  });

  it('„In MRE öffnen“ leads to MRE’s month page of the pinned interface, in a new tab', async () => {
    month();
    const link = await screen.findByRole('link', { name: 'In MRE öffnen' });
    expect(link.getAttribute('href')).toBe('/landlord/Bestand%20%C3%84%2FB/rents/2026.03');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});
