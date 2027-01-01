// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { listMreProperties } from '../../api/setup';
import { listMreTenants } from '../../api/tenants';
import { fetchRentDocument } from '../../api/rent-documents';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { deposit } from '../../deposits/fixtures.test-support';
import { createQueryClient } from '../../query';
import { TENANT, TERM, tenantHistory } from '../../rent/fixtures.test-support';
import { parseRoute } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { PageTitleContext } from '../PageTitle';
import { TenantsArea } from './TenantsArea';

/**
 * „Mieter“ (api-design.md §37.10 rules 2 to 4 and 8, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12) in jsdom
 * with the real clients, routed by the URL as the app does: the list from MRE's own list, the filter in the URL and the
 * search never, the detail from the same list read (no `/:id` call), „nicht gefunden“ without a history read, contacts
 * in the detail only, and no name or contact in any DE request. Synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/mieter`;
const TENANTS = 'GET /api/v2/tenants';
const PROPERTIES = 'GET /api/v2/properties';
const HISTORY = (id: string) => `GET /api/v1/rent-reconciliations/tenants/${id}/history`;
const DRIFTS = 'GET /api/v1/mre-lease-drifts';
const DEPOSITS = 'GET /api/v1/security-deposits';
const depositPage = (items: unknown[]) => () => json(200, { items, page: 1, pageSize: 20, total: items.length });
const noDrifts = () => json(200, { items: [], page: 1, pageSize: 50, total: 0 });
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const OTHER = '64b7f0c2a1b2c3d4e5f60799';
const STOPPED = '64b7f0c2a1b2c3d4e5f60798';
const TWIN = '64b7f0c2a1b2c3d4e5f60797';
const PROPERTY = '64b7f0c2a1b2c3d4e5f60730';
const EMAIL = 'erika@example.com';
const PHONE = '0000 111';
const STREET = 'Musterweg 1';

/** MRE 479d0ad's list entries, with fields the cockpit must not show. */
function mreList() {
  return [
    {
      _id: TENANT,
      name: 'Erika Muster',
      reference: 'M-01',
      contract: 'Wohnraum',
      beginDate: '01/03/2025',
      endDate: '28/02/2034',
      terminationDate: '30/06/2027',
      frequency: 'months',
      status: 'inprogress',
      guaranty: 1500,
      discount: 0,
      total: 850,
      legalForm: 'SARL',
      siret: '12345678900011',
      vatRatio: 0.2,
      street1: STREET,
      zipCode: '00000',
      city: 'Musterstadt',
      contacts: [{ contact: 'Erika Muster', email: EMAIL, phone1: PHONE }],
      properties: [
        {
          propertyId: PROPERTY,
          rent: 700,
          expenses: [{ title: 'Nebenkosten', amount: 150 }],
          entryDate: '01/03/2025',
          property: { name: 'Alte Kopie', digicode: '4711' },
        },
        { property: { name: 'Garage' } },
      ],
    },
    { _id: OTHER, name: 'Otto Probe', status: 'inprogress', total: 400.5, frequency: 'weeks', contacts: [{ email: 'otto@example.com' }] },
    { _id: TWIN, name: 'Otto Probe', status: 'inprogress', properties: [] },
    { _id: STOPPED, name: 'Bernd Beendet', status: 'stopped', discount: 25 },
  ];
}

function Routed({ client, fetch }: { readonly client: ReturnType<typeof createDeClient>; readonly fetch: Parameters<typeof listMreTenants>[2] }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area' || route.area.id !== 'mieter') return <p>Seite nicht gefunden</p>;
  return (
    <TenantsArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      realmName="Bestand Ä/B"
      mreTenantId={route.mreTenantId}
      search={search}
      readTenants={(signal) => listMreTenants(countingTokens(), REALM_A, fetch, signal)}
      readProperties={(signal) => listMreProperties(countingTokens(), REALM_A, fetch, signal)}
      readRentDocument={documents ? (request, signal) => fetchRentDocument(countingTokens(), REALM_A, request, fetch, signal) : undefined}
    />
  );
}

/** Whether the area gets a PDF reader (§37.12 rule 3); off by default, so the history's `<details>` are the years only. */
let documents = false;

/** The page titles the area gave the shell (the `h1`, breadcrumbs and browser tab). */
let titles: (string | undefined)[] = [];
const recordTitle = (title: string | undefined) => {
  titles.push(title);
};

function area(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  titles = [];
  // The detail reads the open task „Mietplan in MRE prüfen“ (§37.13); unscripted, the Tenant has none.
  const { fetch, calls } = routedFetch({ [DRIFTS]: [noDrifts, noDrifts, noDrifts], ...routes });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <PageTitleContext.Provider value={recordTitle}>
        <Routed client={client} fetch={fetch} />
      </PageTitleContext.Provider>
    </QueryClientProvider>,
  );
  return { calls };
}

/** No DE request carries a name, a contact or an address, in its URL, headers or body (rule 8, decision 5). */
function expectNoPersonalDataSentToDe(calls: readonly Call[]) {
  for (const call of calls.filter((c) => c.url.startsWith('/api/v1/'))) {
    // Decoded, so an encoded value (`erika%40example.com`) is found as well.
    const sent = `${decodeURIComponent(call.url)} ${JSON.stringify([...call.headers])} ${call.body ?? ''}`;
    for (const value of ['Erika', 'Muster', 'Otto', EMAIL, PHONE, STREET, 'Musterstadt']) expect(sent).not.toContain(value);
  }
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  documents = false;
});

describe('the Tenant list „Mieter“ (§37.10 rule 2)', () => {
  it('the running Tenants by name with object, dates, Stand and „Miete laut MRE“; no contact, no DE figure, one MRE read', async () => {
    const { calls } = area({ [TENANTS]: [() => json(200, mreList())] }, BASE);
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    const texts = rows.map((row) => plain(row.textContent));
    expect(texts).toHaveLength(3);
    expect(texts[0]).toBe('Erika MusterAlte Kopie +101.03.202530.06.2027läuft850,00 € je Monat');
    expect(texts[1]).toBe(`Otto Probe ${TWIN}–––läuft– je Monat`);
    expect(texts[2]).toBe(`Otto Probe ${OTHER}–––läuft400,50 € je Woche`);
    // Two Tenants of one name are told apart by their id (edge case 3).
    expect(texts.filter((t) => t.startsWith('Otto Probe'))).toHaveLength(2);
    expect(
      within(rows[0] as HTMLElement)
        .getByRole('link', { name: 'Erika Muster' })
        .getAttribute('href'),
    ).toBe(`${BASE}/${TENANT}`);
    const page = plain(document.body.textContent);
    for (const hidden of [EMAIL, PHONE, STREET, 'otto@example.com', 'SARL', '12345678900011', '4711', 'Bernd Beendet', 'Deckung', 'Offen'])
      expect(page).not.toContain(hidden);
    await settle();
    expect(calls.map(routeOf)).toEqual([TENANTS]);
  });

  it('the filter is a link kept in the URL; „Beendet“ and „Alle“ read no second time', async () => {
    const { calls } = area({ [TENANTS]: [() => json(200, mreList())] }, BASE);
    await screen.findByRole('table');
    const filter = screen.getByRole('navigation', { name: 'Stand des Mietvertrags' });
    expect(within(filter).getByText('Laufend').getAttribute('aria-current')).toBe('page');
    const ended = within(filter).getByRole('link', { name: 'Beendet' });
    expect(ended.getAttribute('href')).toBe(`${BASE}?stand=beendet`);
    fireEvent.click(ended);
    expect(window.location.search).toBe('?stand=beendet');
    expect(await screen.findByRole('link', { name: 'Bernd Beendet' })).toBeTruthy();
    expect(screen.queryByText('Erika Muster')).toBeNull();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Stand des Mietvertrags' })).getByRole('link', { name: 'Alle' }));
    expect(await screen.findByRole('link', { name: 'Erika Muster' })).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(5);
    await settle();
    expect(calls.map(routeOf)).toEqual([TENANTS]);
  });

  it('the search is by name only, never in the URL and never a request; a contact or address finds nothing', async () => {
    const { calls } = area({ [TENANTS]: [() => json(200, mreList())] }, BASE);
    await screen.findByRole('table');
    const search = screen.getByLabelText('Suche nach Name');
    fireEvent.change(search, { target: { value: 'otto' } });
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(window.location.href).not.toContain('otto');
    for (const value of [EMAIL, 'otto@example', STREET, 'Musterstadt', 'M-01']) {
      fireEvent.change(search, { target: { value } });
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByText('Kein Mieter mit diesem Namen für diesen Filter.')).toBeTruthy();
    }
    await settle();
    expect(calls.map(routeOf)).toEqual([TENANTS]);
    expect(window.location.href).not.toContain('example');
  });

  it('an empty list from MRE names MRE; a filter that hides every Tenant keeps its own text (ui-guide.md §7.5, VC-X-168)', async () => {
    area({ [TENANTS]: [() => json(200, [])] }, BASE);
    expect(await screen.findByText('Noch kein Mieter. Mieter pflegen Sie in MRE.')).toBeTruthy();
    expect(screen.queryByText('Keine Mieter für diesen Filter.')).toBeNull();
    cleanup();
    const endedOnly = mreList().filter((t) => t.name === 'Bernd Beendet');
    area({ [TENANTS]: [() => json(200, endedOnly)] }, BASE);
    expect(await screen.findByText('Keine Mieter für diesen Filter.')).toBeTruthy();
    expect(screen.queryByText('Noch kein Mieter. Mieter pflegen Sie in MRE.')).toBeNull();
  });

  it('MRE not readable: the problem and no partial list (edge case 8)', async () => {
    area({ [TENANTS]: [() => json(200, { tenants: mreList() })] }, BASE);
    expect(await screen.findByText('Die Mieterliste kommt aus MRE; MRE ist gerade nicht lesbar. Es wird keine Teilliste gezeigt.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('the Tenant detail (§37.10 rules 3, 4 and 8)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T12:00:00Z'));
  });

  function detail(history = tenantHistory(), deposits?: (() => Response)[]) {
    return area(
      {
        [TENANTS]: [() => json(200, mreList())],
        [PROPERTIES]: [() => json(200, [{ _id: PROPERTY, name: 'Wohnung 1' }])],
        [HISTORY(TENANT)]: [() => json(200, history)],
        ...(deposits === undefined ? {} : { [DEPOSITS]: deposits }),
      },
      `${BASE}/${TENANT}`,
    );
  }

  it('taken from the list read, no `/:id` call; lease, contact and history; the DE request carries no name', async () => {
    const { calls } = detail();
    expect(await screen.findByRole('heading', { level: 2, name: 'Erika Muster' })).toBeTruthy();
    // The title never carries the name: it would reach the browser's history (rule 8).
    expect(titles.filter((t) => t !== undefined)).toEqual(['Mieter im Detail']);
    const lease = plain(screen.getByRole('region', { name: 'Mietvertrag' }).textContent);
    expect(lease).toContain('Kaution laut MRE1.500,00 €');
    expect(lease).toContain('Gekündigt zum30.06.2027');
    expect(lease).toContain('Miete laut MRE850,00 € je Monat');
    expect(lease).not.toContain('Nachlass');
    expect(lease).toContain('Miete laut Vertrag: 700,00 €');
    expect(lease).toContain('Nebenkosten: 150,00 €');
    expect(await screen.findByText('Wohnung 1')).toBeTruthy();
    expect(lease).toContain('Garage');
    // A property ↔ its Tenants (decision 10): the property's detail by its MRE id; a property without an id is no link.
    expect(screen.getByRole('link', { name: 'Wohnung 1' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/objekte/${PROPERTY}`);
    expect(screen.queryByRole('link', { name: 'Garage' })).toBeNull();
    for (const hidden of ['SARL', '12345678900011', '0,2', '4711']) expect(plain(document.body.textContent)).not.toContain(hidden);
    const contact = screen.getByRole('region', { name: 'Kontakt' });
    expect(plain(contact.textContent)).toContain(EMAIL);
    expect(plain(contact.textContent)).toContain(PHONE);
    expect(plain(contact.textContent)).toContain(STREET);
    // Plain text: no mailto: or tel: puts a contact into a URL.
    expect(within(contact).queryAllByRole('link')).toEqual([]);
    const technical = plain(screen.getByText('Technische Angaben').closest('details')?.textContent);
    expect(technical).toContain(TENANT);
    for (const hidden of ['Erika', EMAIL, PHONE, STREET]) expect(technical).not.toContain(hidden);
    expect(screen.getByRole('link', { name: 'In MRE öffnen' }).getAttribute('href')).toBe(`/landlord/Bestand%20%C3%84%2FB/tenants/${TENANT}`);
    await screen.findByText('2026');
    await settle();
    expectNoPersonalDataSentToDe(calls);
    expect(calls.map(routeOf).sort()).toEqual([DEPOSITS, DRIFTS, HISTORY(TENANT), PROPERTIES, TENANTS].sort());
    expect(calls.map(routeOf)).not.toContain(`GET /api/v2/tenants/${TENANT}`);
  });

  it('the way to the deposit (VC-X-125 rule 3, edge case 5): „Kaution in DE“ where one exists, „Kaution in DE anlegen“ where only MRE names one', async () => {
    const held = detail(tenantHistory(), [depositPage([deposit({ mreTenantId: TENANT })])]);
    const lease = await screen.findByRole('region', { name: 'Mietvertrag' });
    const link = await within(lease).findByRole('link', { name: 'Kaution in DE' });
    expect(link.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/kautionen?mreTenantId=${TENANT}`);
    expect(within(lease).queryByRole('link', { name: 'Kaution in DE anlegen' })).toBeNull();
    // The read asks by the Tenant's id for deposits that are not VOID, never by a name.
    const read = new URL(held.calls.find((c) => routeOf(c) === DEPOSITS)?.url ?? '', 'https://cockpit.internal');
    expect(Object.fromEntries(read.searchParams)).toEqual({ mreTenantId: TENANT, status: 'ACTIVE,CLOSED', page: '1', pageSize: '20' });
    cleanup();
    detail(tenantHistory(), [depositPage([])]);
    const create = await within(await screen.findByRole('region', { name: 'Mietvertrag' })).findByRole('link', { name: 'Kaution in DE anlegen' });
    expect(create.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/kautionen/neu?mieter=${TENANT}`);
    expect(screen.queryByRole('link', { name: 'Kaution in DE' })).toBeNull();
    cleanup();
    // DE not readable: MRE's deposit stays, with the note and no link.
    detail(tenantHistory(), [() => json(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } })]);
    expect(await screen.findByText('Die Kaution in DE ist gerade nicht lesbar.')).toBeTruthy();
    expect(plain(screen.getByRole('region', { name: 'Mietvertrag' }).textContent)).toContain('Kaution laut MRE1.500,00 €');
    expect(screen.queryByRole('link', { name: /Kaution in DE/ })).toBeNull();
  });

  it('the history: by year, „Deckung“ and „Stand laut MRE“ apart; the future terms folded behind a button', async () => {
    detail();
    const history = await screen.findByRole('region', { name: 'Mietgeschichte' });
    await within(history).findByText('2026');
    const years = history.querySelectorAll('details');
    expect([...years].map((d) => [d.querySelector('summary')?.textContent, d.open])).toEqual([
      ['2026', true],
      ['2025', true],
    ]);
    const march = plain(years[0]?.textContent);
    expect(march).toContain('Deckung (Bankabgleich): Teilweise zugeordnet');
    expect(march).toContain('Stand laut MRE: bezahlt, gezahlt 850,00 € von 850,00 €');
    expect(march).toContain('Soll laut MRE: 850,00 €');
    expect(march).toContain('Zugeordnet (Bankabgleich): 300,00 € (1 Zuordnung)');
    expect(
      within(years[0] as HTMLElement)
        .getByRole('link', { name: 'Termin öffnen' })
        .getAttribute('href'),
    ).toBe(`/cockpit/r/${REALM_A}/mieten/termin/${TENANT}/${TERM}`);
    expect(plain(years[1]?.textContent)).toContain('In MRE nicht (mehr) im Vertrag; nur die Zuordnung in DE');
    // April 2026 is after the current month: folded.
    expect(plain(history.textContent)).not.toContain('01.04.2026');
    const more = within(history).getByRole('button', { name: 'Auch künftige Termine zeigen (1)' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(plain(history.textContent)).toContain('Termin 01.04.2026');
    expect(within(history).getByRole('button', { name: 'Künftige Termine ausblenden' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('the PDFs of a term in the history (§37.12 rule 3): from MRE in the browser, saved under the Tenant’s name; none for a term MRE no longer lists', async () => {
    documents = true;
    URL.createObjectURL = vi.fn(() => 'blob:cockpit/1');
    URL.revokeObjectURL = vi.fn();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    const { calls } = area(
      {
        [TENANTS]: [() => json(200, mreList())],
        [PROPERTIES]: [() => json(200, [{ _id: PROPERTY, name: 'Wohnung 1' }])],
        [HISTORY(TENANT)]: [() => json(200, tenantHistory())],
        [`GET /api/v2/documents/rentcall_reminder/${TENANT}/${TERM}`]: [
          () => new Response('%PDF-1.4 synthetic', { status: 200, headers: { 'content-type': 'application/pdf' } }),
        ],
      },
      `${BASE}/${TENANT}`,
    );
    const history = await screen.findByRole('region', { name: 'Mietgeschichte' });
    await within(history).findByText('2026');
    const lists = within(history).getAllByRole('list', { name: 'Dokumente des Termins (PDF aus MRE)' });
    // March 2026 (in MRE) has the PDFs; the 2025 term MRE no longer lists has none.
    expect(lists).toHaveLength(1);
    const reminder = within(lists[0] as HTMLElement)
      .getAllByRole('listitem')
      .find((li) => li.textContent?.startsWith('Mahnung')) as HTMLElement;
    fireEvent.click(within(reminder).getByRole('button', { name: 'Herunterladen' }));
    await settle();
    expect(saved).toEqual(['mahnung-2026-03-Erika Muster.pdf']);
    const pdfCalls = calls.filter((c) => routeOf(c).startsWith('GET /api/v2/documents/'));
    expect(pdfCalls.map(routeOf)).toEqual([`GET /api/v2/documents/rentcall_reminder/${TENANT}/${TERM}`]);
    expect(pdfCalls[0]?.headers.get('organizationid')).toBe(REALM_A);
    expectNoPersonalDataSentToDe(calls);
  });

  it('a year before the previous one is folded', async () => {
    const [, middle] = tenantHistory().items;
    if (middle === undefined) throw new Error('fixture');
    detail(tenantHistory({ items: [middle, { ...middle, mreRentTerm: '2024030100', month: '2024-03' }] }));
    const history = await screen.findByRole('region', { name: 'Mietgeschichte' });
    await within(history).findByText('2024');
    expect([...history.querySelectorAll('details')].map((d) => d.open)).toEqual([true, false]);
  });

  it('MRE unavailable for the history: DE only, with the notice and no MRE value', async () => {
    const deOnly = tenantHistory().items.map((i) => ({ ...i, inMre: null, amountDue: null, openAmount: null, coverage: null, mre: null }));
    detail(tenantHistory({ mreStatus: 'UNAVAILABLE', items: deOnly }));
    expect(await screen.findByText(/MRE ist gerade nicht erreichbar: Gezeigt werden nur die Zuordnungen von DE/)).toBeTruthy();
    const history = screen.getByRole('region', { name: 'Mietgeschichte' });
    expect(plain(history.textContent)).not.toContain('bezahlt');
    // The DE side the notice promises: each term's matched sum and count, without MRE (BR-MRE-004, edge case 8).
    const rows = within(history)
      .getAllByRole('listitem')
      .map((row) => plain(row.textContent));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Termin 01.03.2026');
    expect(rows[0]).toContain('Zugeordnet (Bankabgleich): 300,00 € (1 Zuordnung)');
    expect(rows[0]).toContain('Deckung (Bankabgleich): Deckung unbekannt');
    expect(rows[1]).toContain('Termin 01.12.2025');
    expect(rows[1]).toContain('Zugeordnet (Bankabgleich): 100,00 € (1 Zuordnung)');
  });

  it('NOT_RETURNED: the notice that MRE lists no term for the Tenant, and DE’s matches with their sum', async () => {
    const [, , deOnly] = tenantHistory().items;
    if (deOnly === undefined) throw new Error('fixture');
    detail(
      tenantHistory({
        mreStatus: 'NOT_RETURNED',
        items: [{ ...deOnly, inMre: null, reconciliationCount: 2, matchedTotal: { amount: '1700.00', currency: 'EUR' } }],
      }),
    );
    expect(await screen.findByText('MRE liefert für diesen Mieter keine Termine: Gezeigt werden nur die Zuordnungen von DE.')).toBeTruthy();
    const history = screen.getByRole('region', { name: 'Mietgeschichte' });
    const rows = within(history)
      .getAllByRole('listitem')
      .map((row) => plain(row.textContent));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('Termin 01.12.2025');
    expect(rows[0]).toContain('Zugeordnet (Bankabgleich): 1.700,00 € (2 Zuordnungen)');
  });

  it('NOT_RETURNED without any DE match: „Keine Termine.“', async () => {
    detail(tenantHistory({ mreStatus: 'NOT_RETURNED', items: [] }));
    expect(await screen.findByText('Keine Termine.')).toBeTruthy();
  });

  it('a discount other than zero is shown as „Nachlass laut MRE“ (decision 4)', async () => {
    area(
      {
        [TENANTS]: [() => json(200, mreList())],
        [PROPERTIES]: [() => json(200, [])],
        [HISTORY(STOPPED)]: [() => json(200, tenantHistory({ mreTenantId: STOPPED, items: [] }))],
      },
      `${BASE}/${STOPPED}`,
    );
    const lease = await screen.findByRole('region', { name: 'Mietvertrag' });
    expect(plain(lease.textContent)).toContain('Nachlass laut MRE25,00 €');
    expect(plain(screen.getByRole('region', { name: 'Kontakt' }).textContent)).toBe('KontaktKeine Kontaktdaten in MRE.');
  });

  it('an id not in the list: „nicht gefunden“ with the link to the list; no second attempt, no `/:id`, no history read (decision 9)', async () => {
    const missing = '64b7f0c2a1b2c3d4e5f607aa';
    const { calls } = area({ [TENANTS]: [() => json(200, mreList())] }, `${BASE}/${missing}`);
    expect(await screen.findByText('Dieser Mieter wurde in MRE nicht gefunden.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Zur Mieterliste' }).getAttribute('href')).toBe(BASE);
    await settle();
    await settle();
    expect(calls.map(routeOf)).toEqual([TENANTS]);
  });

  it('MRE not readable: no lease and no contact, the history of DE still shown', async () => {
    const { calls } = area({ [TENANTS]: [() => json(200, {})], [HISTORY(TENANT)]: [() => json(200, tenantHistory())] }, `${BASE}/${TENANT}`);
    expect(await screen.findByText('Vertrag und Kontakt kommen aus MRE; MRE ist gerade nicht lesbar.')).toBeTruthy();
    expect(await screen.findByRole('region', { name: 'Mietgeschichte' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Kontakt' })).toBeNull();
    await settle();
    expect(calls.map(routeOf)).not.toContain(PROPERTIES);
    expectNoPersonalDataSentToDe(calls);
  });
});
