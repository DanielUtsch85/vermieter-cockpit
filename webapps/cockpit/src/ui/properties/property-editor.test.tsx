// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { MrePropertyDto } from '../../api/mre-property-edit';
import { listMreRealmProperties } from '../../api/properties';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient, realmKey } from '../../query';
import { parseRoute } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { transactionKeys } from '../transactions/TransactionsArea';
import { PropertiesArea } from './PropertiesArea';
import { HOUSE_IN_MRE_SENTENCE } from './PropertyEditor';

/**
 * „Bearbeiten“ on the property detail (api-design.md §37.11 rule 6, VC-X-98), „Haus“ and „Kein WEG-Objekt“ (VC-X-91,
 * rule 7) and the list of the properties without a known type (`?art=offen`, rule 8) in jsdom with the real clients:
 * only changed fields are sent, the same key for a retry, a `412` keeps the input, the lists are read again after a
 * save, and the browser never sends a changing request to MRE (mutation 13). Synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/objekte`;
const FLAT = '64b7f0c2a1b2c3d4e5f60740';
const HOUSE = '64b7f0c2a1b2c3d4e5f60741';
const BLANK = '64b7f0c2a1b2c3d4e5f60742';
const ODD = '64b7f0c2a1b2c3d4e5f60743';
const LIST = 'GET /api/v2/properties';
const REFERENCES = 'GET /api/v1/property-references';
const READ = `GET /api/v1/mre-properties/${FLAT}`;
const AMEND = `POST /api/v1/mre-properties/${FLAT}/amend`;
const TAG = `"mp-${'a'.repeat(32)}"`;
const TAG_2 = `"mp-${'b'.repeat(32)}"`;
const TAG_3 = `"mp-${'c'.repeat(32)}"`;

function mreList() {
  return [
    { _id: FLAT, type: 'apartment', name: 'Wohnung 3', surface: 54.5, price: 650, address: { street1: 'Probeweg 5', zipCode: '00000', city: 'Teststadt' } },
    { _id: HOUSE, type: 'house', name: 'Haus Probe', address: {} },
    { _id: BLANK, type: '', name: 'Ohne Art', address: {} },
    { _id: ODD, type: 'villa', name: 'Unbekannte Art', address: {} },
  ];
}

function dto(overrides: Partial<MrePropertyDto> = {}): MrePropertyDto {
  return {
    mrePropertyId: FLAT,
    type: 'apartment',
    name: 'Wohnung 3',
    description: '',
    surface: '54.5',
    price: '650',
    address: { street1: 'Probeweg 5', street2: '', zipCode: '00000', city: 'Teststadt', state: '', country: '' },
    ...overrides,
  };
}

function Routed({ client, fetch }: { readonly client: ReturnType<typeof createDeClient>; readonly fetch: Parameters<typeof listMreRealmProperties>[2] }) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area' || route.area.id !== 'objekte') return <p>Seite nicht gefunden</p>;
  return (
    <PropertiesArea
      client={client}
      realmId={REALM_A}
      epoch={1}
      realmName="Bestand Nord"
      mrePropertyId={route.mrePropertyId}
      search={search}
      readProperties={(signal) => listMreRealmProperties(countingTokens(), REALM_A, fetch, signal)}
    />
  );
}

function area(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch({ [REFERENCES]: [() => json(200, page([])), () => json(200, page([]))], ...routes });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  const queryClient = createQueryClient();
  const invalidated = vi.spyOn(queryClient, 'invalidateQueries');
  render(
    <QueryClientProvider client={queryClient}>
      <Routed client={client} fetch={fetch} />
    </QueryClientProvider>,
  );
  return { calls, invalidated };
}

const sent = (calls: readonly Call[], key: string) => calls.filter((c) => `${c.method} ${new URL(c.url, 'https://cockpit.internal').pathname}` === key);
/** Mutation 13: the browser sends no changing request to MRE; reads of `/api/v2` only. */
const expectNoWriteToMre = (calls: readonly Call[]) => expect(calls.filter((c) => c.url.startsWith('/api/v2') && c.method !== 'GET')).toEqual([]);

async function openEditor() {
  fireEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
  return screen.findByRole('form', { name: 'Objekt bearbeiten' });
}

afterEach(() => {
  cleanup();
});

describe('„Haus“ and „Kein WEG-Objekt“ (VC-X-91, §37.11 rule 7)', () => {
  it('the list says „Haus“, never the raw value', async () => {
    area({ [LIST]: [() => json(200, mreList())] }, BASE);
    const row = (await screen.findByText('Haus Probe')).closest('tr');
    expect(within(row as HTMLElement).getByText('Haus')).toBeTruthy();
    expect(screen.queryByText('house')).toBeNull();
  });

  it('the detail of a house: „Haus“ and „Kein WEG-Objekt“, nothing hidden', async () => {
    area({ [LIST]: [() => json(200, mreList())] }, `${BASE}/${HOUSE}`);
    expect(await screen.findByText('Kein WEG-Objekt')).toBeTruthy();
    expect(screen.getByText('Haus')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bearbeiten' })).toBeTruthy();
  });

  it('no „Kein WEG-Objekt“ on an apartment, an empty or an unknown type (mutation 15)', async () => {
    for (const id of [FLAT, BLANK, ODD]) {
      area({ [LIST]: [() => json(200, mreList())] }, `${BASE}/${id}`);
      expect(await screen.findByRole('button', { name: 'Bearbeiten' })).toBeTruthy();
      expect(screen.queryByText('Kein WEG-Objekt')).toBeNull();
      cleanup();
    }
  });
});

describe('the list „?art=offen“ (§37.11 rule 8)', () => {
  it('only the properties with an empty or unknown type, with the link to all; „Haus“ is known', async () => {
    area({ [LIST]: [() => json(200, mreList())] }, `${BASE}?art=offen`);
    expect(await screen.findByText('Ohne Art')).toBeTruthy();
    expect(screen.getByText('Unbekannte Art')).toBeTruthy();
    expect(screen.queryByText('Haus Probe')).toBeNull();
    expect(screen.queryByText('Wohnung 3')).toBeNull();
    expect(screen.getByRole('link', { name: 'Alle Objekte' }).getAttribute('href')).toBe(BASE);
  });

  it('none open: „Jedes Objekt hat eine Art.“', async () => {
    area({ [LIST]: [() => json(200, mreList().slice(0, 2))] }, `${BASE}?art=offen`);
    expect(await screen.findByText('Jedes Objekt hat eine Art.')).toBeTruthy();
  });
});

describe('„Bearbeiten“ (§37.11 rule 6)', () => {
  it('loads the fields with their ETag; no price field; sends only the changed field with If-Match and a key; reads the lists again', async () => {
    const { calls, invalidated } = area(
      {
        [LIST]: [
          () => json(200, mreList()),
          () =>
            json(
              200,
              mreList().map((p) => (p._id === FLAT ? { ...p, type: 'house' } : p)),
            ),
        ],
        [READ]: [() => json(200, dto(), { etag: TAG })],
        [AMEND]: [() => json(200, dto({ type: 'house' }), { etag: TAG_2 })],
      },
      `${BASE}/${FLAT}`,
    );
    const form = await openEditor();
    expect(within(form).queryByLabelText(/Miete/)).toBeNull();
    expect(within(form).getByLabelText<HTMLInputElement>('Name').value).toBe('Wohnung 3');
    expect(within(form).getByLabelText<HTMLInputElement>('Fläche (m²)').value).toBe('54,5');
    fireEvent.change(within(form).getByLabelText('Art'), { target: { value: 'house' } });
    expect(within(form).getByText(new RegExp(HOUSE_IN_MRE_SENTENCE.slice(0, 30)))).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Gespeichert in MRE.')).toBeTruthy();
    const amend = sent(calls, AMEND);
    expect(amend).toHaveLength(1);
    expect(JSON.parse(amend[0]?.body ?? '')).toEqual({ type: 'house' });
    expect(amend[0]?.headers.get('if-match')).toBe(TAG);
    expect(amend[0]?.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(sent(calls, LIST)).toHaveLength(2));
    // Rule 6 „After success“: MRE's list of the area, Einrichtung → Objekte's list and DE's property references.
    const keys = invalidated.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
    for (const key of [realmKey(REALM_A, 1, 'mre-property-list'), realmKey(REALM_A, 1, 'mre-properties'), transactionKeys.properties(REALM_A, 1)]) {
      expect(keys).toContain(JSON.stringify(key));
    }
    expect(await screen.findByText('Kein WEG-Objekt')).toBeTruthy();
    expectNoWriteToMre(calls);
  });

  it('nothing changed: nothing is sent', async () => {
    const { calls } = area({ [LIST]: [() => json(200, mreList())], [READ]: [() => json(200, dto(), { etag: TAG })] }, `${BASE}/${FLAT}`);
    const form = await openEditor();
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    expect(await within(form).findByText('Keine Änderung: Es wurde nichts gesendet.')).toBeTruthy();
    expect(sent(calls, AMEND)).toHaveLength(0);
  });

  it('a refused value is said at its field and not sent', async () => {
    const { calls } = area({ [LIST]: [() => json(200, mreList())], [READ]: [() => json(200, dto(), { etag: TAG })] }, `${BASE}/${FLAT}`);
    const form = await openEditor();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: '  ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    expect(await within(form).findByText('Bitte einen Namen angeben.')).toBeTruthy();
    expect(within(form).getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
    expect(sent(calls, AMEND)).toHaveLength(0);
  });

  it('no answer: „Erneut senden“ sends the same body with the same key', async () => {
    const { calls } = area(
      {
        [LIST]: [() => json(200, mreList()), () => json(200, mreList())],
        [READ]: [() => json(200, dto(), { etag: TAG })],
        [AMEND]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_UNAVAILABLE' }), () => json(200, dto({ name: 'Wohnung 3a' }), { etag: TAG_2 })],
      },
      `${BASE}/${FLAT}`,
    );
    const form = await openEditor();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3a' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    fireEvent.click(await within(form).findByRole('button', { name: 'Erneut senden' }));
    expect(await screen.findByText('Gespeichert in MRE.')).toBeTruthy();
    const amend = sent(calls, AMEND);
    expect(amend).toHaveLength(2);
    expect(amend[1]?.body).toBe(amend[0]?.body);
    expect(amend[1]?.headers.get('idempotency-key')).toBe(amend[0]?.headers.get('idempotency-key'));
  });

  it('a changed input after a failure is a new submission: a new key', async () => {
    const { calls } = area(
      {
        [LIST]: [() => json(200, mreList()), () => json(200, mreList())],
        [READ]: [() => json(200, dto(), { etag: TAG })],
        [AMEND]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => json(200, dto({ name: 'Wohnung 3b' }), { etag: TAG_2 })],
      },
      `${BASE}/${FLAT}`,
    );
    const form = await openEditor();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3a' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    await within(form).findByRole('button', { name: 'Erneut senden' });
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3b' } });
    expect(within(form).queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Gespeichert in MRE.')).toBeTruthy();
    const amend = sent(calls, AMEND);
    expect(amend[1]?.headers.get('idempotency-key')).not.toBe(amend[0]?.headers.get('idempotency-key'));
  });

  it('412 and „Übernehmen“ (decision of 2026-12-13): nothing sent; untouched fields from MRE, the user’s kept; saved again with the new ETag', async () => {
    const theirs = dto({ description: 'Von anderer Stelle' });
    const { calls } = area(
      {
        [LIST]: [() => json(200, mreList()), () => json(200, mreList())],
        [READ]: [() => json(200, dto(), { etag: TAG })],
        [AMEND]: [
          () => envelope(412, 'VERSION_CONFLICT', { currentETag: TAG_2.slice(1, -1), current: theirs }),
          () => json(200, { ...theirs, name: 'Wohnung 3a' }, { etag: TAG_3 }),
        ],
      },
      `${BASE}/${FLAT}`,
    );
    const form = await openEditor();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3a' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    const alert = await within(form).findByRole('alert');
    expect(within(alert).getByText('Das Objekt wurde inzwischen in MRE geändert.')).toBeTruthy();
    // Only the user changed the name, only MRE the description: no field is marked.
    expect(alert.textContent).toContain('Keine Ihrer Änderungen betrifft eine Angabe, die in MRE geändert wurde.');
    expect(within(form).queryByText(/^In MRE inzwischen:/)).toBeNull();
    expect(within(form).getByLabelText<HTMLInputElement>('Name').value).toBe('Wohnung 3a');

    fireEvent.click(within(form).getByRole('button', { name: 'Übernehmen' }));
    await settle();
    expect(sent(calls, AMEND)).toHaveLength(1);
    expect(within(form).getByText(/^Stand aus MRE übernommen, nichts gesendet\./)).toBeTruthy();
    expect(within(form).getByLabelText<HTMLTextAreaElement>('Beschreibung').value).toBe('Von anderer Stelle');
    expect(within(form).getByLabelText<HTMLInputElement>('Name').value).toBe('Wohnung 3a');

    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Gespeichert in MRE.')).toBeTruthy();
    const amend = sent(calls, AMEND);
    expect(amend).toHaveLength(2);
    expect(amend[1]?.headers.get('if-match')).toBe(TAG_2);
    // Against MRE's state: the description of the other change stays; only the name is the user's.
    expect(JSON.parse(amend[1]?.body ?? '')).toEqual({ name: 'Wohnung 3a' });
    expect(amend[1]?.headers.get('idempotency-key')).not.toBe(amend[0]?.headers.get('idempotency-key'));
    expectNoWriteToMre(calls);
  });

  it('412: a field both the user and MRE changed, differently, is marked with MRE’s value, before and after „Übernehmen“; only it', async () => {
    const theirs = dto({ name: 'Wohnung 3 (neu)', surface: '60', description: 'Von anderer Stelle' });
    const { calls } = area(
      {
        [LIST]: [() => json(200, mreList())],
        [READ]: [() => json(200, dto(), { etag: TAG })],
        [AMEND]: [() => envelope(412, 'VERSION_CONFLICT', { currentETag: TAG_2.slice(1, -1), current: theirs })],
      },
      `${BASE}/${FLAT}`,
    );
    const form = await openEditor();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3a' } });
    // The same value MRE has now: changed by both, but no conflict.
    fireEvent.change(within(form).getByLabelText('Fläche (m²)'), { target: { value: '60' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    const alert = await within(form).findByRole('alert');
    expect(alert.textContent).toContain('Eine Angabe haben Sie und MRE unterschiedlich geändert');
    const mark = 'In MRE inzwischen: „Wohnung 3 (neu)“. Bitte prüfen, welcher Wert gelten soll.';
    expect(within(form).getByText(mark)).toBeTruthy();
    expect(within(form).getAllByText(/^In MRE inzwischen:/)).toHaveLength(1);
    expect(within(form).getByLabelText('Name').getAttribute('aria-describedby')).toContain('objekt-name-feld-mre');

    fireEvent.click(within(form).getByRole('button', { name: 'Übernehmen' }));
    await settle();
    expect(within(form).getByText(mark)).toBeTruthy();
    expect(within(form).getByLabelText<HTMLInputElement>('Name').value).toBe('Wohnung 3a');
    expect(within(form).getByLabelText<HTMLTextAreaElement>('Beschreibung').value).toBe('Von anderer Stelle');
    // The user takes MRE's value: the mark goes.
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Wohnung 3 (neu)' } });
    expect(within(form).queryByText(/^In MRE inzwischen:/)).toBeNull();
    expect(sent(calls, AMEND)).toHaveLength(1);
  });

  it('„Abbrechen“ closes without a request; the read failing shows the problem', async () => {
    const { calls } = area({ [LIST]: [() => json(200, mreList())], [READ]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR')] }, `${BASE}/${FLAT}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await settle();
    expect(screen.queryByRole('form', { name: 'Objekt bearbeiten' })).toBeNull();
    expect(sent(calls, AMEND)).toHaveLength(0);
  });
});
