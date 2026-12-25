// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { PROPERTY_EXPORT_FALLBACK_FILENAME } from '../../api/exports';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { listMreRealmProperties } from '../../api/properties';
import { createQueryClient } from '../../query';
import { page, property, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { OBJECT_URL_LIFETIME_MS } from '../save-file';
import { PropertiesArea } from './PropertiesArea';
import { PROPERTY_EXPORT_CONFIRM, PROPERTY_EXPORT_LABEL, PROPERTY_EXPORT_TITLE } from './PropertyExport';

/**
 * „Daten exportieren (JSON)“ on the property detail (api-design.md §58S; Entscheidung des Projektinhabers, 2026-12-25,
 * point 3: „Ein Knopf im Bereich „Objekte“ an der Detailseite, mit Rückfrage, Download ohne Zwischenspeicher“): the
 * button only for a property linked in the cockpit, the Rückfrage with what the file holds, no request before „Ja“, one
 * request after it, the file handed to the browser through an object URL that is revoked, and every refusal's text.
 * Synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;

const LINKED = '64b7f0c2a1b2c3d4e5f60730';
const UNLINKED = '64b7f0c2a1b2c3d4e5f60731';
const PROPERTIES = 'GET /api/v2/properties';
const REFERENCES = 'GET /api/v1/property-references';
const EXPORT = `GET /api/v1/property-references/${PROPERTY}/export.json`;
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;

const mreList = () => [
  { _id: LINKED, type: 'apartment', name: 'Wohnung 1', status: 'vacant', occupantLabel: '' },
  { _id: UNLINKED, type: 'parking', name: 'Stellplatz 4', status: 'vacant', occupantLabel: '' },
];
/** Enough answers for every read the page may make (no route may run empty). */
const many = (answer: () => Response, n = 6) => Array.from({ length: n }, () => answer);
const FILE_NAME = `objekt-${PROPERTY}-2026-12-25.json`;
const fileAnswer =
  (headers: Record<string, string> = { 'content-disposition': `attachment; filename="${FILE_NAME}"` }) =>
  () =>
    new Response('{"exportFormat":"vermieter-cockpit.property-export","exportFormatVersion":1}', {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
    });

function detail(mrePropertyId: string, exportAnswers: (() => Response)[] = []) {
  const { fetch, calls } = routedFetch({
    [PROPERTIES]: many(() => json(200, mreList())),
    [REFERENCES]: many(() => json(200, page([property({ mrePropertyId: LINKED })]))),
    [EXPORT]: exportAnswers,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <PropertiesArea
        client={client}
        realmId={REALM_A}
        epoch={1}
        realmName="Bestand Nord"
        mrePropertyId={mrePropertyId}
        readProperties={(signal) => listMreRealmProperties(countingTokens(), REALM_A, fetch, signal)}
      />
    </QueryClientProvider>,
  );
  return { calls };
}

const exportCalls = (calls: readonly Call[]) => calls.filter((call) => routeOf(call) === EXPORT);

function stubDownloads() {
  const clicks: { href: string; download: string }[] = [];
  const create = vi.fn((_blob: Blob) => 'blob:objekt-export');
  const revoke = vi.fn((_url: string) => undefined);
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.href, download: this.download });
  });
  return { clicks, create, revoke };
}

async function openStep() {
  fireEvent.click(await screen.findByRole('button', { name: PROPERTY_EXPORT_LABEL }));
  return screen.getByRole('dialog', { name: PROPERTY_EXPORT_TITLE });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('„Daten exportieren (JSON)“ on the property detail (§58S, decision of 2026-12-25)', () => {
  it('shows the button for a linked property and sends no export request on render', async () => {
    const { calls } = detail(LINKED);
    expect(await screen.findByRole('button', { name: PROPERTY_EXPORT_LABEL })).toBeTruthy();
    expect(exportCalls(calls)).toHaveLength(0);
  });

  it('the Rückfrage says what the file holds and that it holds personal data; „Abbrechen“ sends nothing', async () => {
    const { calls } = detail(LINKED);
    const dialog = await openStep();
    expect(dialog.textContent).toContain('Erwerbe mit Kosten, Zahlungen und der Aufteilung Grund/Gebäude');
    expect(dialog.textContent).toContain('personenbezogene Daten (Namen, E-Mail-Adressen und Telefonnummern, Anschriften, Beträge)');
    expect(dialog.textContent).toContain('Das Cockpit speichert sie nicht');
    expect(exportCalls(calls)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: PROPERTY_EXPORT_LABEL }));
    expect(exportCalls(calls)).toHaveLength(0);
  });

  it('after „Ja, exportieren“: one request, the file handed to the browser under the server’s name, the URL revoked later', async () => {
    const { clicks, create, revoke } = stubDownloads();
    const { calls } = detail(LINKED, [fileAnswer()]);
    await openStep();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: PROPERTY_EXPORT_CONFIRM }));
    expect(await screen.findByText(`Heruntergeladen: ${FILE_NAME}.`)).toBeTruthy();
    expect(exportCalls(calls)).toHaveLength(1);
    expect(new URL(exportCalls(calls)[0]?.url ?? '', 'https://x.invalid').search).toBe('');
    expect(create).toHaveBeenCalledTimes(1);
    expect(await (create.mock.calls[0]?.[0] as Blob).text()).toContain('vermieter-cockpit.property-export');
    expect(clicks).toEqual([{ href: 'blob:objekt-export', download: FILE_NAME }]);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    await act(() => {
      vi.advanceTimersByTime(OBJECT_URL_LIFETIME_MS);
    });
    expect(revoke).toHaveBeenCalledWith('blob:objekt-export');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a file without a name in the answer is saved under a fixed name without personal data', async () => {
    const { clicks } = stubDownloads();
    detail(LINKED, [fileAnswer({})]);
    await openStep();
    fireEvent.click(screen.getByRole('button', { name: PROPERTY_EXPORT_CONFIRM }));
    await waitFor(() => expect(clicks).toEqual([{ href: 'blob:objekt-export', download: PROPERTY_EXPORT_FALLBACK_FILENAME }]));
  });

  it('nothing is written to the browser’s storage', async () => {
    stubDownloads();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    detail(LINKED, [fileAnswer()]);
    await openStep();
    fireEvent.click(screen.getByRole('button', { name: PROPERTY_EXPORT_CONFIRM }));
    expect(await screen.findByText(`Heruntergeladen: ${FILE_NAME}.`)).toBeTruthy();
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([
    ['404, the link is gone', () => envelope(404, 'NOT_FOUND'), 'Die Verknüpfung dieses Objekts gibt es im Cockpit nicht mehr'],
    [
      '409 EXPORT_TOO_LARGE',
      () => envelope(409, 'CONFLICT', { reason: 'EXPORT_TOO_LARGE', total: 5001, limit: 5000 }),
      'Die Daten dieses Objekts sind für eine Datei zu groß (5001 Einträge, höchstens 5000).',
    ],
    [
      'a broken transfer',
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"export'));
              controller.error(new TypeError('terminated'));
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      'Die Datei ist nicht vollständig angekommen; es wurde nichts gespeichert.',
    ],
  ])('a refusal (%s): its text, nothing saved, the button again', async (_name, answer, text) => {
    const { create } = stubDownloads();
    detail(LINKED, [answer]);
    await openStep();
    fireEvent.click(screen.getByRole('button', { name: PROPERTY_EXPORT_CONFIRM }));
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: PROPERTY_EXPORT_LABEL }));
    expect(screen.queryByText(text, { exact: false })).toBeNull();
  });

  it('an unlinked property: no button, no export request, the hint that its data cannot be exported', async () => {
    const { calls } = detail(UNLINKED);
    expect(await screen.findByText(/seine Daten lassen sich nicht exportieren/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: PROPERTY_EXPORT_LABEL })).toBeNull();
    expect(exportCalls(calls)).toHaveLength(0);
  });
});
