// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { ApiError, CLIENT_CODES } from '../../api/errors';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { createQueryClient } from '../../query';
import { account, category, listItem, page, property, REALM_A } from '../../transactions/fixtures.test-support';
import { OBJECT_URL_LIFETIME_MS, saveFile } from '../save-file';
import { downloadScope, KassenbuchDownload } from './KassenbuchDownload';
import { TransactionsArea } from './TransactionsArea';

/**
 * „Kassenbuch herunterladen“ over the transaction list (Issue #441; Entscheidung des Projektinhabers, 2026-12-10): two
 * buttons, both dialects of §58S, the list's current filters, the scope from `total`, a refusal as `ErrorState`, and no
 * request before a click.
 */

// The typing of React's `act` cannot be resolved by the linter here; the other tests cast it the same way.
const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const EXPORT = 'GET /api/v1/exports/transactions.csv';
const PLAIN = 'Kassenbuch herunterladen';
const EXCEL = 'Kassenbuch herunterladen für Excel';

const csvAnswer = (dialect: 'rfc4180' | 'excel-de') => () =>
  new Response(dialect === 'rfc4180' ? 'transactionId,bookingDate\r\n' : '﻿transactionId;bookingDate\r\n', {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8; header=present',
      'content-disposition': `attachment; filename="kassenbuch-2026-12-10${dialect === 'excel-de' ? '-excel-de' : ''}.csv"`,
      'x-export-transaction-count': '58',
    },
  });

/** The Buchungen area for a URL search, the list answering `total`, the export route answering from `exportAnswers`. */
function area(search: string, total: number, exportAnswers: (() => Response)[] = []) {
  const { fetch, calls } = routedFetch({
    'GET /api/v1/financial-accounts': [() => json(200, page([account()]))],
    'GET /api/v1/property-references': [() => json(200, page([property()]))],
    'GET /api/v1/financial-categories': [() => json(200, { items: [category()] })],
    'GET /api/v1/transactions': [() => json(200, page(total === 0 ? [] : [listItem()], { total }))],
    [EXPORT]: exportAnswers,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={undefined} search={search} />
    </QueryClientProvider>,
  );
  return { calls };
}

const exportCalls = (calls: readonly Call[]) => calls.filter((call) => `${call.method} ${new URL(call.url, 'https://x.invalid').pathname}` === EXPORT);
const queryOf = (call: Call | undefined) => [...new URL(call?.url ?? '', 'https://x.invalid').searchParams.entries()];
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** `saveFile` without a browser download: the object URL is recorded, the anchor's click kept. */
function stubDownloads() {
  const clicks: { href: string; download: string }[] = [];
  const create = vi.fn((_blob: Blob) => 'blob:kassenbuch');
  const revoke = vi.fn((_url: string) => undefined);
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.href, download: this.download });
  });
  return { clicks, create, revoke };
}

describe('Kassenbuch herunterladen over the list (#441)', () => {
  it('shows both buttons once the list is loaded, and sends no export request on render', async () => {
    const { calls } = area('', 58);
    expect(await screen.findByRole('button', { name: PLAIN })).toBeTruthy();
    expect(button(EXCEL)).toBeTruthy();
    expect(exportCalls(calls)).toEqual([]);
  });

  it('without a filter the scope is the whole Realm, with the total of the list', async () => {
    area('', 58);
    expect(await screen.findByText('Alle Buchungen des Bestands, 58 Buchungen.')).toBeTruthy();
    expect(screen.queryByText(/Mit den aktuellen Filtern/)).toBeNull();
    expect(button(PLAIN).getAttribute('aria-describedby')).toContain('kassenbuch-umfang');
  });

  it('with filters the scope names them and the total; one booking is singular', async () => {
    area('?status=CONFIRMED', 58);
    expect(await screen.findByText('Mit den aktuellen Filtern, 58 Buchungen.')).toBeTruthy();
    expect(downloadScope(true, 1)).toBe('Mit den aktuellen Filtern, 1 Buchung.');
    expect(downloadScope(false, 1)).toBe('Alle Buchungen des Bestands, 1 Buchung.');
  });

  it('Kassenbuch herunterladen sends every filter of the list, no page, dialect rfc4180, and saves the file under its name', async () => {
    const { clicks, create } = stubDownloads();
    const search =
      '?financialAccountId=0b8f2c1e-3d4a-4b5c-8d6e-7f8091a2b3c4&status=CONFIRMED,IGNORED&provenance=BANK_CSV&current=true' +
      '&propertyReferenceId=1c9a3d2f-4e5b-4c6d-9e7f-8091a2b3c4d5&financialCategoryCode=RENT_BASE&bookingDateFrom=2026-01-01' +
      '&bookingDateTo=2026-12-31&rentAllocation=NONE,PARTIAL&page=2&pageSize=100&unknown=1';
    const { calls } = area(search, 58, [csvAnswer('rfc4180')]);
    fireEvent.click(await screen.findByRole('button', { name: PLAIN }));
    expect(await screen.findByText('Heruntergeladen: kassenbuch-2026-12-10.csv, 58 Buchungen.')).toBeTruthy();
    const [call] = exportCalls(calls);
    expect(exportCalls(calls)).toHaveLength(1);
    expect(queryOf(call)).toEqual([
      ['financialAccountId', '0b8f2c1e-3d4a-4b5c-8d6e-7f8091a2b3c4'],
      ['status', 'CONFIRMED,IGNORED'],
      ['provenance', 'BANK_CSV'],
      ['current', 'true'],
      ['propertyReferenceId', '1c9a3d2f-4e5b-4c6d-9e7f-8091a2b3c4d5'],
      ['financialCategoryCode', 'RENT_BASE'],
      ['bookingDateFrom', '2026-01-01'],
      ['bookingDateTo', '2026-12-31'],
      ['rentAllocation', 'NONE,PARTIAL'],
      ['dialect', 'rfc4180'],
    ]);
    expect(call?.headers.get('organizationid')).toBe(REALM_A);
    expect(call?.headers.get('authorization')).toBe('Bearer token-1');
    expect(clicks).toEqual([{ href: 'blob:kassenbuch', download: 'kassenbuch-2026-12-10.csv' }]);
    expect(await (create.mock.calls[0]?.[0] as Blob).text()).toBe('transactionId,bookingDate\r\n');
  });

  it('the Excel button asks for excel-de with the same filters (the shortcut reviewable included)', async () => {
    const { clicks } = stubDownloads();
    const { calls } = area('?reviewable=true&bookingDateFrom=2026-01-01', 3, [csvAnswer('excel-de')]);
    fireEvent.click(await screen.findByRole('button', { name: EXCEL }));
    expect(await screen.findByText(/Heruntergeladen: kassenbuch-2026-12-10-excel-de\.csv/)).toBeTruthy();
    expect(queryOf(exportCalls(calls)[0])).toEqual([
      ['reviewable', 'true'],
      ['bookingDateFrom', '2026-01-01'],
      ['dialect', 'excel-de'],
    ]);
    expect(clicks.map((click) => click.download)).toEqual(['kassenbuch-2026-12-10-excel-de.csv']);
  });

  it('without a filter only the dialect is sent', async () => {
    stubDownloads();
    const { calls } = area('?pageSize=200', 58, [csvAnswer('rfc4180')]);
    fireEvent.click(await screen.findByRole('button', { name: PLAIN }));
    await screen.findByText(/Heruntergeladen/);
    expect(queryOf(exportCalls(calls)[0])).toEqual([['dialect', 'rfc4180']]);
  });

  it('a refused download is an ErrorState with the hint of EXPORT_TOO_LARGE; nothing is saved; the next click asks again', async () => {
    const { clicks } = stubDownloads();
    const { calls } = area('?status=CONFIRMED', 58, [
      () => envelope(409, 'CONFLICT', { reason: 'EXPORT_TOO_LARGE', total: 100_001, limit: 100_000 }),
      csvAnswer('rfc4180'),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: PLAIN }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Konflikt');
    expect(alert.textContent).toContain('Das Kassenbuch ist für eine Datei zu groß (100001 Buchungen, höchstens 100000).');
    expect(clicks).toEqual([]);
    fireEvent.click(button(PLAIN));
    await screen.findByText(/Heruntergeladen/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(exportCalls(calls)).toHaveLength(2);
  });

  it('a 503 and a 403 are ErrorStates with their own titles, without the size hint', async () => {
    stubDownloads();
    area('', 58, [() => envelope(503, 'AUTH_UNAVAILABLE'), () => envelope(403, 'FORBIDDEN')]);
    fireEvent.click(await screen.findByRole('button', { name: EXCEL }));
    expect((await screen.findByRole('alert')).textContent).toContain('Dienst nicht erreichbar');
    fireEvent.click(button(EXCEL));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Kein Zugriff'));
    expect(screen.getByRole('alert').textContent).not.toContain('zu groß');
  });

  it('counter-check: an empty list or a refused list offers no download', async () => {
    const empty = area('?status=IGNORED', 0);
    expect(await screen.findByText(/Keine Buchung passt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: PLAIN })).toBeNull();
    expect(exportCalls(empty.calls)).toEqual([]);
    cleanup();
    const { fetch } = routedFetch({
      'GET /api/v1/financial-accounts': [() => json(200, page([]))],
      'GET /api/v1/property-references': [() => json(200, page([]))],
      'GET /api/v1/financial-categories': [() => json(200, { items: [] })],
      'GET /api/v1/transactions': [() => envelope(503, 'AUTH_UNAVAILABLE')],
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <TransactionsArea
          client={createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch })}
          realmId={REALM_A}
          epoch={1}
          transactionId={undefined}
          search=""
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: PLAIN })).toBeNull();
  });
});

describe('KassenbuchDownload alone', () => {
  it('a second click while the file is made sends nothing; the file is saved once', async () => {
    const gate: { release?: () => void } = {};
    const download = vi.fn(
      () =>
        new Promise<{ blob: Blob; filename: string; transactionCount: number | undefined }>((resolve) => {
          gate.release = () => resolve({ blob: new Blob(['x']), filename: 'kassenbuch-2026-12-10.csv', transactionCount: undefined });
        }),
    );
    const save = vi.fn();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <KassenbuchDownload realmId={REALM_A} epoch={1} filtered={false} total={4} download={download} save={save} />
      </QueryClientProvider>,
    );
    expect(download).not.toHaveBeenCalled();
    fireEvent.click(button(PLAIN));
    expect(await screen.findByText('Kassenbuch wird erstellt …')).toBeTruthy();
    expect(button(PLAIN).disabled).toBe(true);
    expect(button(EXCEL).disabled).toBe(true);
    fireEvent.click(button(EXCEL));
    expect(download.mock.calls).toEqual([['rfc4180']]);
    await act(async () => {
      gate.release?.();
      await Promise.resolve();
    });
    expect(await screen.findByText('Heruntergeladen: kassenbuch-2026-12-10.csv.')).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[1]).toBe('kassenbuch-2026-12-10.csv');
    expect(button(PLAIN).disabled).toBe(false);
  });

  it('a page left before the answer saves nothing', async () => {
    const gate: { release?: () => void } = {};
    const download = () =>
      new Promise<{ blob: Blob; filename: string; transactionCount: number | undefined }>((resolve) => {
        gate.release = () => resolve({ blob: new Blob(['x']), filename: 'k.csv', transactionCount: 1 });
      });
    const save = vi.fn();
    const view = render(
      <QueryClientProvider client={createQueryClient()}>
        <KassenbuchDownload realmId={REALM_A} epoch={1} filtered total={1} download={download} save={save} />
      </QueryClientProvider>,
    );
    fireEvent.click(button(PLAIN));
    view.unmount();
    await act(async () => {
      gate.release?.();
      await Promise.resolve();
    });
    expect(save).not.toHaveBeenCalled();
  });
});

describe('saveFile', () => {
  it('clicks a hidden download link on an object URL, removes it, and revokes the URL later', () => {
    vi.useFakeTimers();
    const { clicks, create, revoke } = stubDownloads();
    const blob = new Blob(['a,b\r\n']);
    saveFile(blob, 'kassenbuch-2026-12-10.csv');
    expect(create).toHaveBeenCalledWith(blob);
    expect(clicks).toEqual([{ href: 'blob:kassenbuch', download: 'kassenbuch-2026-12-10.csv' }]);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(OBJECT_URL_LIFETIME_MS);
    expect(revoke).toHaveBeenCalledWith('blob:kassenbuch');
  });
});

describe('Kassenbuch follow-ups from the review of #444', () => {
  it('K1: after a download, switching to other (already cached) filters shows no „Heruntergeladen“ of the old file', async () => {
    stubDownloads();
    const list = (total: number) => () => json(200, page([listItem()], { total }));
    const { fetch } = routedFetch({
      'GET /api/v1/financial-accounts': [() => json(200, page([account()])), () => json(200, page([account()]))],
      'GET /api/v1/property-references': [() => json(200, page([property()])), () => json(200, page([property()]))],
      'GET /api/v1/financial-categories': [() => json(200, { items: [category()] }), () => json(200, { items: [category()] })],
      'GET /api/v1/transactions': [list(58), list(3), list(58), list(3)],
      [EXPORT]: [csvAnswer('rfc4180')],
    });
    const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
    const queryClient = createQueryClient();
    const at = (search: string) => (
      <QueryClientProvider client={queryClient}>
        <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={undefined} search={search} />
      </QueryClientProvider>
    );
    const view = render(at(''));
    expect(await screen.findByText('Alle Buchungen des Bestands, 58 Buchungen.')).toBeTruthy();
    view.rerender(at('?status=CONFIRMED'));
    expect(await screen.findByText('Mit den aktuellen Filtern, 3 Buchungen.')).toBeTruthy();
    fireEvent.click(button(PLAIN));
    expect(await screen.findByText(/Heruntergeladen: kassenbuch-2026-12-10\.csv/)).toBeTruthy();
    view.rerender(at(''));
    expect(await screen.findByText('Alle Buchungen des Bestands, 58 Buchungen.')).toBeTruthy();
    expect(screen.queryByText(/Heruntergeladen/)).toBeNull();
  });

  it('K5: a file broken off before its end is an ErrorState with the hint that nothing was saved', async () => {
    const save = vi.fn();
    const download = vi.fn(() => Promise.reject(new ApiError(0, CLIENT_CODES.network, 'The file was broken off before its end.')));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <KassenbuchDownload realmId={REALM_A} epoch={1} filtered={false} total={4} download={download} save={save} />
      </QueryClientProvider>,
    );
    fireEvent.click(button(PLAIN));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Die Datei ist nicht vollständig angekommen; es wurde nichts gespeichert.');
    expect(alert.textContent).not.toContain('zu groß');
    expect(save).not.toHaveBeenCalled();
  });
});
