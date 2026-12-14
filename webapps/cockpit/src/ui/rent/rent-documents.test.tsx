// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { fetchRentDocument } from '../../api/rent-documents';
import { listMreTenantNames } from '../../api/tenant-names';
import type { FetchLike } from '../../api/transport';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { monthTerms, TENANT, TENANT_2, TENANT_3, TENANT_4, TERM, termCoverage } from '../../rent/fixtures.test-support';
import { parseRoute } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { OBJECT_URL_LIFETIME_MS } from '../save-file';
import { RentArea } from './RentArea';
import { sentDay } from './RentDocuments';

/**
 * api-design.md §37.12 rules 2 and 3 (VC-X-100, code PR (3)): the notices MRE recorded as sent, read through the DE
 * backend as template and time only, and the four PDFs of a term, fetched in the browser directly from MRE, shown in a
 * new tab from a `blob:` URL or saved as `<typ>-<YYYY-MM>-<name>.pdf`. Synthetic Tenants only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/mieten`;
const MONTH = 'GET /api/v1/rent-reconciliations/months/2026-03';
const TENANTS = 'GET /api/v2/tenants';
const DOC = (document: string, id: string, term = TERM) => `GET /api/v2/documents/${document}/${id}/${term}`;
const pathOf = (call: Call) => new URL(call.url, 'https://cockpit.internal').pathname;
const pdf = () => new Response('%PDF-1.4 synthetic', { status: 200, headers: { 'content-type': 'application/pdf' } });
const tenants = [
  { _id: TENANT_2, name: 'Erika Müller-Lüdenscheidt', properties: [] },
  { _id: TENANT, name: 'Max Beispiel', properties: [], contacts: [{ email: 'max@example.com' }] },
  { _id: TENANT_3, name: 'Otto Nebenmieter', properties: [] },
];
const NAMES = ['Erika', 'Müller', 'Max Beispiel', 'Otto', 'max@example.com'];

function Routed({ client, fetch }: { readonly client: ReturnType<typeof createDeClient>; readonly fetch: FetchLike }) {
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
      realmName="Bestand"
      readTenantNames={(signal) => listMreTenantNames(countingTokens(), REALM_A, fetch, signal)}
      readRentDocument={(request, signal) => fetchRentDocument(countingTokens(), REALM_A, request, fetch, signal)}
    />
  );
}

function area(routes: Record<string, (() => Response)[]>, path: string) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} fetch={fetch} />
    </QueryClientProvider>,
  );
  return { calls };
}

const rows = () => within(screen.getByRole('list', { name: 'Miettermine März 2026' })).getAllByRole('listitem');
const rowOf = (id: string, term = TERM) => rows().find((row) => row.textContent?.includes(`${id} · Terminschlüssel ${term}`)) as HTMLElement;
const documentOf = (row: HTMLElement, label: string) =>
  within(within(row).getByRole('list', { name: 'Dokumente des Termins (PDF aus MRE)' }))
    .getAllByRole('listitem')
    .find((li) => li.textContent?.startsWith(label)) as HTMLElement;

let objectUrls: string[];
let revoked: string[];
let saved: { href: string; download: string }[];
beforeEach(() => {
  objectUrls = [];
  revoked = [];
  saved = [];
  URL.createObjectURL = vi.fn(() => {
    objectUrls.push(`blob:cockpit/${objectUrls.length + 1}`);
    return objectUrls.at(-1) as string;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void revoked.push(url));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ href: this.getAttribute('href') ?? '', download: this.download });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('sent notices (§37.12 rule 2)', () => {
  it('per row: each template with the day of its last sending (Europe/Berlin) and the count; „nichts“ without a sending; nothing for a term MRE did not list', async () => {
    area({ [MONTH]: [() => json(200, monthTerms())], [TENANTS]: [() => json(200, tenants)] }, `${BASE}/monat/2026-03`);
    expect((await screen.findAllByText('Max Beispiel', { exact: false })).length).toBeGreaterThan(0);
    expect(within(rowOf(TENANT)).getByText(/^Gesendet laut MRE:/).textContent).toBe(
      'Gesendet laut MRE: Zahlungsaufforderung am 01.03.2026 · Mahnung am 12.03.2026 (2-mal)',
    );
    expect(within(rowOf(TENANT_2)).getByText(/^Gesendet laut MRE:/).textContent).toBe('Gesendet laut MRE: nichts');
    // A DE-only term (inMre false): MRE gave no state, so neither notices nor PDFs are offered.
    expect(rowOf(TENANT, '2026031500').textContent).not.toContain('Gesendet');
    expect(within(rowOf(TENANT, '2026031500')).queryByText('Dokumente (PDF)')).toBeNull();
  });

  it('the day is the one in Berlin: 23:30 UTC on the last of February is the first of March', () => {
    expect(sentDay('2026-02-28T23:30:00.000Z')).toBe('01.03.2026');
    expect(sentDay('2026-07-31T22:30:00.000Z')).toBe('01.08.2026');
    expect(sentDay('gestern')).toBeUndefined();
  });

  it('the term page shows the notices of the term read and what „gesendet“ means, and offers the PDFs', async () => {
    area(
      { [`GET /api/v1/rent-reconciliations/terms/${TENANT}/${TERM}`]: [() => json(200, termCoverage())], [TENANTS]: [() => json(200, tenants)] },
      `${BASE}/termin/${TENANT}/${TERM}`,
    );
    expect((await screen.findByText(/^Gesendet laut MRE:/)).textContent).toBe('Gesendet laut MRE: Zahlungsaufforderung am 01.03.2026');
    expect(screen.getByText(/MRE hat den Versand verbucht\. Ob die E-Mail angekommen ist/)).toBeTruthy();
    const section = screen.getByRole('region', { name: 'Dokumente aus MRE' });
    expect(within(section).getAllByRole('button', { name: 'Herunterladen' })).toHaveLength(4);
  });
});

describe('the PDFs of a term, in the browser from MRE (§37.12 rule 3)', () => {
  const month = (documents: Record<string, (() => Response)[]> = {}) =>
    area({ [MONTH]: [() => json(200, monthTerms())], [TENANTS]: [() => json(200, tenants)], ...documents }, `${BASE}/monat/2026-03`);

  it('„Herunterladen“ fetches the PDF from MRE with the Realm and saves it as <typ>-<YYYY-MM>-<name>.pdf, umlauts as _, no id', async () => {
    const { calls } = month({ [DOC('rentcall_reminder', TENANT_2)]: [pdf] });
    expect(await screen.findByText('Erika Müller-Lüdenscheidt', { exact: false })).toBeTruthy();
    fireEvent.click(within(documentOf(rowOf(TENANT_2), 'Mahnung')).getByRole('button', { name: 'Herunterladen' }));
    await settle();
    const call = calls.find((c) => pathOf(c).startsWith('/api/v2/documents/'));
    expect(pathOf(call as Call)).toBe(`/api/v2/documents/rentcall_reminder/${TENANT_2}/${TERM}`);
    expect(call?.headers.get('organizationid')).toBe(REALM_A);
    expect(saved).toEqual([{ href: 'blob:cockpit/1', download: 'mahnung-2026-03-Erika M_ller-L_denscheidt.pdf' }]);
    expect(saved[0]?.download).not.toContain(TENANT_2);
  });

  it('„Anzeigen“ opens a tab inside the click, without opener, and shows the PDF from a blob: URL that is revoked after use', async () => {
    month({ [DOC('invoice', TENANT)]: [pdf] });
    expect((await screen.findAllByText('Max Beispiel', { exact: false })).length).toBeGreaterThan(0);
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    fireEvent.click(within(documentOf(rowOf(TENANT), 'Rechnung')).getByRole('button', { name: 'Anzeigen' }));
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    });
    expect(tab.location.href).toBe('blob:cockpit/1');
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(OBJECT_URL_LIFETIME_MS);
    expect(revoked).toEqual(['blob:cockpit/1']);
    expect(tab.close).not.toHaveBeenCalled();
  });

  it("MRE's 404: rule 3's text at that document, the tab closed, nothing retried", async () => {
    const { calls } = month({ [DOC('rentcall_last_reminder', TENANT_3)]: [() => new Response('', { status: 404 })] });
    expect(await screen.findByText('Otto Nebenmieter', { exact: false })).toBeTruthy();
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const item = documentOf(rowOf(TENANT_3), 'Letzte Mahnung');
    fireEvent.click(within(item).getByRole('button', { name: 'Anzeigen' }));
    await settle();
    expect(within(item).getByRole('alert').textContent).toBe('Dieses Dokument kann MRE gerade nicht erzeugen.');
    expect(tab.close).toHaveBeenCalledOnce();
    expect(tab.location.href).toBe('');
    expect(calls.filter((c) => pathOf(c).startsWith('/api/v2/documents/'))).toHaveLength(1);
  });

  it('no name in any request, URL or browser storage; the DE backend is never asked for a PDF', async () => {
    const { calls } = month({ [DOC('rentcall', TENANT_2)]: [pdf], [DOC('rentcall', TENANT_4)]: [pdf] });
    expect(await screen.findByText('Erika Müller-Lüdenscheidt', { exact: false })).toBeTruthy();
    fireEvent.click(within(documentOf(rowOf(TENANT_2), 'Zahlungsaufforderung')).getByRole('button', { name: 'Herunterladen' }));
    await settle();
    // A Tenant missing from MRE's list: the file name without a name part.
    fireEvent.click(within(documentOf(rowOf(TENANT_4), 'Zahlungsaufforderung')).getByRole('button', { name: 'Herunterladen' }));
    await settle();
    expect(saved.map((s) => s.download)).toEqual(['zahlungsaufforderung-2026-03-Erika M_ller-L_denscheidt.pdf', 'zahlungsaufforderung-2026-03.pdf']);
    for (const call of calls) {
      const sent = decodeURIComponent([call.url, call.body ?? '', ...[...call.headers.entries()].map(([k, v]) => `${k}: ${v}`)].join('\n'));
      for (const name of NAMES) expect(sent, call.url).not.toContain(name);
    }
    expect(calls.filter((c) => pathOf(c).startsWith('/api/v1/') && pathOf(c).includes('documents'))).toEqual([]);
    for (const name of NAMES) expect(decodeURIComponent(window.location.href)).not.toContain(name);
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });
});
