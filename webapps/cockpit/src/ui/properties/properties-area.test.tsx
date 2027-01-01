// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { listMreRealmProperties } from '../../api/properties';
import { useLocationPath } from '../../navigation';
import { createQueryClient } from '../../query';
import { parseRoute } from '../../routing';
import { page, property, REALM_A } from '../../transactions/fixtures.test-support';
import { PageTitleContext } from '../PageTitle';
import { PropertiesArea } from './PropertiesArea';

/**
 * „Objekte“ (api-design.md §37.10 rules 5, 6 and 8, VC-X-97; Entscheidung des Projektinhabers, 2026-12-12, decisions 8
 * and 9) in jsdom with the real clients, routed by the URL as the app does: the list from MRE's own list with „im Cockpit
 * verknüpft“ from DE's references, the search never in the URL, the detail from the same list read (no `/:id` call),
 * „nicht gefunden“ without a further request, no `phone` or `digicode`, and no name or address in any DE request.
 * Synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/objekte`;
const PROPERTIES = 'GET /api/v2/properties';
const REFERENCES = 'GET /api/v1/property-references';
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const LINKED = '64b7f0c2a1b2c3d4e5f60730';
const VACANT = '64b7f0c2a1b2c3d4e5f60731';
const HOUSE = '64b7f0c2a1b2c3d4e5f60732';
const TENANT = '64b7f0c2a1b2c3d4e5f60720';
const FORMER = '64b7f0c2a1b2c3d4e5f60721';
const DOOR_CODE = '4711';
const PHONE = '0000 333';

/** MRE 479d0ad's list entries (`toProperty`), with the fields the cockpit must not show. */
function mreList() {
  return [
    {
      _id: VACANT,
      type: 'parking',
      name: 'Stellplatz 4',
      surface: 12,
      price: 60,
      address: { street1: 'Hafenstraße 3', zipCode: '00000', city: 'Teststadt' },
      status: 'vacant',
      occupantLabel: '',
      phone: PHONE,
      digicode: DOOR_CODE,
      occupancyHistory: [{ id: FORMER, name: 'Bernd Beendet', beginDate: '01/01/2024', endDate: '31/12/2025' }],
    },
    {
      _id: LINKED,
      type: 'apartment',
      name: 'Wohnung 1',
      description: 'Zweites Obergeschoss',
      surface: 60.5,
      price: 700,
      address: { street1: 'Testweg 2', zipCode: '00000', city: 'Teststadt' },
      status: 'occupied',
      occupantLabel: 'Erika Muster',
      phone: PHONE,
      digicode: DOOR_CODE,
      occupancyHistory: [{ id: TENANT, name: 'Erika Muster', beginDate: '01/03/2025', endDate: '28/02/2034' }],
    },
    { _id: HOUSE, type: 'house', name: 'Haus am See', status: 'occupied', occupantLabel: '', digicode: DOOR_CODE },
  ];
}

const references = () => json(200, page([property({ mrePropertyId: LINKED })]));

function Routed({ client, fetch }: { readonly client: ReturnType<typeof createDeClient>; readonly fetch: Parameters<typeof listMreRealmProperties>[2] }) {
  const route = parseRoute(useLocationPath());
  if (route.kind !== 'area' || route.area.id !== 'objekte') return <p>Seite nicht gefunden</p>;
  return (
    <PropertiesArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      realmName="Bestand Nord"
      mrePropertyId={route.mrePropertyId}
      readProperties={(signal) => listMreRealmProperties(countingTokens(), REALM_A, fetch, signal)}
    />
  );
}

let titles: (string | undefined)[] = [];
const recordTitle = (title: string | undefined) => {
  titles.push(title);
};

function area(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  titles = [];
  const { fetch, calls } = routedFetch(routes);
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

/** No DE request carries a name or an address, in its URL, headers or body (rule 8). */
function expectNoNamesSentToDe(calls: readonly Call[]) {
  for (const call of calls.filter((c) => c.url.startsWith('/api/v1/'))) {
    const sent = `${decodeURIComponent(call.url)} ${JSON.stringify([...call.headers])} ${call.body ?? ''}`;
    for (const value of ['Erika', 'Bernd', 'Wohnung 1', 'Stellplatz', 'Testweg', 'Hafenstraße', 'Teststadt']) expect(sent).not.toContain(value);
  }
}

afterEach(() => {
  cleanup();
});

describe('the property list „Objekte“ (§37.10 rule 5)', () => {
  it('by name, with Art, Fläche, Miete laut MRE, address, „vermietet an“ or „frei“ and „im Cockpit verknüpft“; one read each', async () => {
    const { calls } = area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [references] }, BASE);
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => plain(row.textContent))).toEqual([
      // An unknown type as MRE writes it (decision 8); „vermietet“ without MRE's occupant label.
      'Haus am SeeHaus–––vermietetnein',
      'Stellplatz 4Stellplatz12 m²60,00 €Hafenstraße 3, 00000 Teststadtfreinein',
      'Wohnung 1Wohnung60,5 m²700,00 €Testweg 2, 00000 Teststadtvermietet an Erika Musterja',
    ]);
    expect(
      within(rows[2] as HTMLElement)
        .getByRole('link', { name: 'Wohnung 1' })
        .getAttribute('href'),
    ).toBe(`${BASE}/${LINKED}`);
    const shown = plain(document.body.textContent);
    for (const hidden of [DOOR_CODE, PHONE, 'Zweites Obergeschoss', 'Bernd']) expect(shown).not.toContain(hidden);
    await settle();
    // Privacy first, so an extra DE request with a name fails here and not only on the count.
    expectNoNamesSentToDe(calls);
    expect(calls.map(routeOf).sort()).toEqual([PROPERTIES, REFERENCES].sort());
  });

  it('the search is over the name and the address, never in the URL and never a request; the Tenant finds nothing', async () => {
    const { calls } = area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [references] }, BASE);
    await screen.findByRole('table');
    const search = screen.getByLabelText('Suche nach Name oder Adresse');
    fireEvent.change(search, { target: { value: 'hafenstr' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(window.location.pathname + window.location.search).toBe(BASE);
    fireEvent.change(search, { target: { value: 'Erika' } });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('Kein Objekt mit diesem Namen oder dieser Adresse.')).toBeTruthy();
    expect(window.location.search).toBe('');
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('an empty list from MRE names MRE; an empty search result keeps its own text (ui-guide.md §7.5, VC-X-168)', async () => {
    area({ [PROPERTIES]: [() => json(200, [])], [REFERENCES]: [references] }, BASE);
    expect(await screen.findByText('Noch kein Objekt. Objekte pflegen Sie in MRE.')).toBeTruthy();
    cleanup();
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [references] }, BASE);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Suche nach Name oder Adresse'), { target: { value: 'Erika' } });
    expect(screen.getByText('Kein Objekt mit diesem Namen oder dieser Adresse.')).toBeTruthy();
    expect(screen.queryByText('Noch kein Objekt. Objekte pflegen Sie in MRE.')).toBeNull();
  });

  it('MRE not readable: the problem and no partial list (edge case 8)', async () => {
    area({ [PROPERTIES]: [() => json(200, { properties: mreList() })], [REFERENCES]: [references] }, BASE);
    expect(await screen.findByText(/Es wird keine Teilliste gezeigt/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('DE’s references not readable: the list from MRE with „unbekannt“ and the problem', async () => {
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [() => json(500, {})] }, BASE);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('unbekannt')).toHaveLength(3);
    expect(screen.getByText(/Ob ein Objekt im Cockpit verknüpft ist/)).toBeTruthy();
  });
});

describe('„Im Cockpit verknüpft“ beyond one page and while DE answers (review of #475)', () => {
  /** One page of DE's references holding only the linked one, while DE has more than the page (`total > items.length`). */
  const partial = () => json(200, page([property({ mrePropertyId: LINKED })], { total: 201 }));
  /** An answer whose body never ends: DE has not answered yet. */
  const waiting = () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { 'content-type': 'application/json' } });

  it('a partial page: „ja“ for a listed id, „unbekannt“ (never „nein“) for the others, and the hint', async () => {
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [partial] }, BASE);
    const table = await screen.findByRole('table');
    expect(await within(table).findByText('ja')).toBeTruthy();
    expect(within(table).getAllByText('unbekannt')).toHaveLength(2);
    expect(within(table).queryByText('nein')).toBeNull();
    expect(screen.getByText(/mehr Objekte verknüpft, als eine Abfrage liefert/)).toBeTruthy();
  });

  it('a partial page on the detail: „unbekannt“ and no link to Einrichtung → Objekte', async () => {
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [partial] }, `${BASE}/${VACANT}`);
    const data = await screen.findByRole('region', { name: 'Objekt laut MRE' });
    await waitFor(() => expect(plain(data.textContent)).toContain('Im Cockpit verknüpftunbekannt'));
    expect(screen.queryByRole('link', { name: /Einrichtung/ })).toBeNull();
    expect(screen.getByText(/mehr Objekte verknüpft, als eine Abfrage liefert/)).toBeTruthy();
  });

  it('the rows come from MRE and wait for DE: „…“ in the column until DE answers', async () => {
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [waiting] }, BASE);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getAllByText('…')).toHaveLength(3);
    expect(screen.queryByText('Objekte werden aus MRE geladen …')).toBeNull();
  });
});

describe('the property detail (§37.10 rule 6)', () => {
  it('taken from the list read, no `/:id` call: fields, description, occupancy with links; no phone, no digicode (mutation 8)', async () => {
    const { calls } = area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [references] }, `${BASE}/${LINKED}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Wohnung 1' })).toBeTruthy();
    // The title never carries the name (rule 8).
    expect(titles.filter((t) => t !== undefined)).toEqual(['Objekt im Detail']);
    const data = plain(screen.getByRole('region', { name: 'Objekt laut MRE' }).textContent);
    for (const part of [
      'ArtWohnung',
      'Fläche60,5 m²',
      'Miete laut MRE700,00 €',
      'Testweg 2',
      'BeschreibungZweites Obergeschoss',
      'Belegungvermietet an Erika Muster',
    ])
      expect(data).toContain(part);
    expect(await screen.findByText('ja')).toBeTruthy();
    // Linked: no link to Einrichtung → Objekte.
    expect(screen.queryByRole('link', { name: /Einrichtung/ })).toBeNull();
    const occupancy = screen.getByRole('region', { name: 'Belegung' });
    expect(within(occupancy).getByRole('link', { name: 'Erika Muster' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieter/${TENANT}`);
    expect(plain(occupancy.textContent)).toContain('Von 01.03.2025 bis 28.02.2034');
    expect(screen.getByRole('link', { name: 'In MRE öffnen' }).getAttribute('href')).toBe(`/landlord/Bestand%20Nord/properties/${LINKED}`);
    const shown = plain(document.body.textContent);
    for (const hidden of [DOOR_CODE, PHONE]) expect(shown).not.toContain(hidden);
    await settle();
    // Privacy first, so an extra DE request with a name fails here and not only on the count.
    expectNoNamesSentToDe(calls);
    expect(calls.map(routeOf).sort()).toEqual([PROPERTIES, REFERENCES].sort());
  });

  it('a property without a current Tenant: „frei“, the former Tenants still listed, the link to Einrichtung → Objekte (edge case 2)', async () => {
    area({ [PROPERTIES]: [() => json(200, mreList())], [REFERENCES]: [references] }, `${BASE}/${VACANT}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Stellplatz 4' })).toBeTruthy();
    expect(plain(screen.getByRole('region', { name: 'Objekt laut MRE' }).textContent)).toContain('Belegungfrei');
    const occupancy = screen.getByRole('region', { name: 'Belegung' });
    expect(within(occupancy).getByRole('link', { name: 'Bernd Beendet' }).getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/mieter/${FORMER}`);
    const setup = await screen.findByRole('link', { name: 'Einrichtung → Objekte verknüpfen' });
    expect(setup.getAttribute('href')).toBe(`/cockpit/r/${REALM_A}/einrichtung/objekte`);
    expect(plain(document.body.textContent)).not.toContain(DOOR_CODE);
  });

  it('an id not in the list: „nicht gefunden“ with the link to the list; no second attempt, no `/:id`, no DE read (decision 9)', async () => {
    const missing = '64b7f0c2a1b2c3d4e5f607ff';
    const { calls } = area({ [PROPERTIES]: [() => json(200, mreList())] }, `${BASE}/${missing}`);
    expect(await screen.findByText('Dieses Objekt wurde in MRE nicht gefunden.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Zur Objektliste' }).getAttribute('href')).toBe(BASE);
    await settle();
    expect(calls.map(routeOf)).toEqual([PROPERTIES]);
  });

  it('MRE not readable: the problem, no field and no DE read', async () => {
    const { calls } = area({ [PROPERTIES]: [() => json(200, {})] }, `${BASE}/${LINKED}`);
    expect(await screen.findByText(/Das Objekt kommt aus MRE/)).toBeTruthy();
    await settle();
    expect(calls.map(routeOf)).toEqual([PROPERTIES]);
  });
});
