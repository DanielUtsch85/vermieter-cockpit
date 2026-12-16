// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { fetchRentDocument } from '../../api/rent-documents';
import { listMreTenantNames } from '../../api/tenant-names';
import { listMreTenants } from '../../api/tenants';
import type { FetchLike } from '../../api/transport';
import { useLocationPath, useLocationSearch } from '../../navigation';
import { createQueryClient } from '../../query';
import { monthTerms, TENANT, TENANT_2, TERM, termCoverage } from '../../rent/fixtures.test-support';
import { parseRoute } from '../../routing';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { RentArea } from './RentArea';
import { COPY_TO_MEMBERS, SENDING_OFF } from './SendNotice';

/**
 * api-design.md §37.12 rule 5 (VC-X-100, code PR (4)): „Senden …“ only with the DE backend's switch on, the preview
 * embedded before „Jetzt senden“, the recipients read in the browser, one sending per dialog, the outcome texts, and
 * the month view re-read after it. Synthetic Tenants only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  });

const BASE = `/cockpit/r/${REALM_A}/mieten`;
const MONTH = 'GET /api/v1/rent-reconciliations/months/2026-03';
const TENANTS = 'GET /api/v2/tenants';
const SWITCH = 'GET /api/v1/mre-rent-notices/sending';
const SEND = 'POST /api/v1/mre-rent-notices/send';
const DOC = (document: string, id: string, term = TERM) => `GET /api/v2/documents/${document}/${id}/${term}`;
const pathOf = (call: Call) => new URL(call.url, 'https://cockpit.internal').pathname;
const pdf = () => new Response('%PDF-1.4 synthetic', { status: 200, headers: { 'content-type': 'application/pdf' } });
const tenants = [
  { _id: TENANT_2, name: 'Erika Müller-Lüdenscheidt', properties: [] },
  { _id: TENANT, name: 'Max Beispiel', properties: [], contacts: [{ email: 'Max@Example.com' }, { email: 'max@example.com' }, { email: 'zweit@example.com' }] },
];
const NAMES = ['Erika', 'Müller', 'Max Beispiel', 'max@example.com', 'zweit@example.com'];
const sent = (outcome: string, document = 'rentcall', id = TENANT) =>
  json(200, { mreTenantId: id, term: TERM, document, sentAt: '2026-03-02T09:15:00.000Z', outcome });

function Routed(props: {
  readonly client: ReturnType<typeof createDeClient>;
  readonly fetch: FetchLike;
  readonly withTenants: boolean;
  readonly realmMembers: number | undefined;
}) {
  const route = parseRoute(useLocationPath());
  const search = useLocationSearch();
  if (route.kind !== 'area') return null;
  return (
    <RentArea
      client={props.client}
      realmId={REALM_A}
      epoch={1}
      reconciliationId={route.reconciliationId}
      rentTerm={route.rentTerm}
      rentMonth={route.rentMonth}
      rentList={route.rentList}
      search={search}
      realmName="Bestand"
      readTenantNames={(signal) => listMreTenantNames(countingTokens(), REALM_A, props.fetch, signal)}
      readRentDocument={(request, signal) => fetchRentDocument(countingTokens(), REALM_A, request, props.fetch, signal)}
      readTenants={props.withTenants ? (signal) => listMreTenants(countingTokens(), REALM_A, props.fetch, signal) : undefined}
      realmMembers={props.realmMembers}
    />
  );
}

function area(routes: Record<string, (() => Response)[]>, path = `${BASE}/monat/2026-03`, withTenants = true, realmMembers: number | null = 1) {
  window.history.pushState(null, '', path);
  const { fetch, calls } = routedFetch(routes);
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Routed client={client} fetch={fetch} withTenants={withTenants} realmMembers={realmMembers ?? undefined} />
    </QueryClientProvider>,
  );
  return { calls };
}

const month = (extra: Record<string, (() => Response)[]> = {}, on = true, realmMembers: number | null = 1) =>
  area(
    {
      [MONTH]: [() => json(200, monthTerms()), () => json(200, monthTerms())],
      [TENANTS]: [() => json(200, tenants), () => json(200, tenants), () => json(200, tenants)],
      [SWITCH]: [() => json(200, { enabled: on })],
      ...extra,
    },
    `${BASE}/monat/2026-03`,
    true,
    realmMembers,
  );
const rows = () => within(screen.getByRole('list', { name: 'Miettermine März 2026' })).getAllByRole('listitem');
const rowOf = (id: string, term = TERM) => rows().find((row) => row.textContent?.includes(`${id} · Terminschlüssel ${term}`)) as HTMLElement;
const dialog = () => screen.getByRole('dialog', { name: 'E-Mail senden' });
const sendButton = () => within(dialog()).getByRole<HTMLButtonElement>('button', { name: 'Jetzt senden' });
const sends = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && pathOf(c) === '/api/v1/mre-rent-notices/send');

async function openDialog(id = TENANT) {
  expect((await screen.findAllByText('Max Beispiel', { exact: false })).length).toBeGreaterThan(0);
  await settle();
  fireEvent.click(within(rowOf(id)).getByRole('button', { name: 'Senden …' }));
  await settle();
}
async function openPreview() {
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Vorschau anzeigen' }));
  await settle();
}

let objectUrls: string[];
let revoked: string[];
let keys: number;
beforeEach(() => {
  objectUrls = [];
  revoked = [];
  keys = 0;
  URL.createObjectURL = vi.fn(() => {
    objectUrls.push(`blob:cockpit/${objectUrls.length + 1}`);
    return objectUrls.at(-1) as string;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void revoked.push(url));
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-00000000000${++keys}` as `${string}-${string}-${string}-${string}-${string}`,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the switch (question 7)', () => {
  it('off: the place of the button shows the text, and no „Senden …“ anywhere', async () => {
    const { calls } = month({}, false);
    expect((await screen.findAllByText(SENDING_OFF)).length).toBeGreaterThan(0);
    expect(within(rowOf(TENANT)).getByText(SENDING_OFF)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Senden …' })).toBeNull();
    // Read once for the page, not per row.
    expect(calls.filter((c) => pathOf(c) === '/api/v1/mre-rent-notices/sending')).toHaveLength(1);
  });

  it('on: „Senden …“ only for terms MRE listed', async () => {
    month();
    await openDialog();
    cleanup();
    month();
    expect((await screen.findAllByText('Max Beispiel', { exact: false })).length).toBeGreaterThan(0);
    await settle();
    expect(within(rowOf(TENANT)).getByRole('button', { name: 'Senden …' })).toBeTruthy();
    expect(within(rowOf(TENANT, '2026031500')).queryByRole('button', { name: 'Senden …' })).toBeNull();
    expect(rowOf(TENANT, '2026031500').textContent).not.toContain(SENDING_OFF);
  });

  it('without the browser reads of MRE (no preview, no recipients) nothing is offered and the switch is not read', async () => {
    const { calls } = area({ [MONTH]: [() => json(200, monthTerms())], [TENANTS]: [() => json(200, tenants)] }, `${BASE}/monat/2026-03`, false);
    expect((await screen.findAllByText('Max Beispiel', { exact: false })).length).toBeGreaterThan(0);
    await settle();
    expect(screen.queryByRole('button', { name: 'Senden …' })).toBeNull();
    expect(screen.queryByText(SENDING_OFF)).toBeNull();
    expect(calls.filter((c) => pathOf(c) === '/api/v1/mre-rent-notices/sending')).toEqual([]);
  });
});

describe('the dialog (rule 5)', () => {
  it('shows type, month, name, every distinct recipient and the last sending of the type; „Jetzt senden“ waits for the preview', async () => {
    month({ [DOC('rentcall', TENANT)]: [pdf] });
    await openDialog();
    const text = dialog().textContent ?? '';
    expect(text).toContain('MonatMärz 2026');
    expect(text).toContain('Max Beispiel');
    expect(within(dialog()).getByText('max@example.com, zweit@example.com')).toBeTruthy();
    expect(text).toContain('Zuletzt gesendet (Zahlungsaufforderung)01.03.2026');
    expect(sendButton().disabled).toBe(true);
    expect(within(dialog()).getByText('„Jetzt senden“ ist erst möglich, wenn die Vorschau angezeigt wird.')).toBeTruthy();
    await openPreview();
    expect(within(dialog()).getByTitle<HTMLIFrameElement>('Vorschau: Zahlungsaufforderung').src).toBe('blob:cockpit/1');
    expect(sendButton().disabled).toBe(false);
    expect(within(dialog()).getByText('Die E-Mail geht sofort an max@example.com, zweit@example.com. Sie lässt sich nicht zurückholen.')).toBeTruthy();
  });

  it('another type: a new preview is needed, the old blob: URL is revoked, the last sending is that type’s', async () => {
    const { calls } = month({
      [DOC('rentcall', TENANT)]: [pdf],
      [DOC('rentcall_last_reminder', TENANT)]: [pdf],
      [SEND]: [() => sent('SENT', 'rentcall_last_reminder')],
    });
    await openDialog();
    await openPreview();
    fireEvent.change(within(dialog()).getByRole('combobox'), { target: { value: 'rentcall_last_reminder' } });
    await settle();
    expect(revoked).toEqual(['blob:cockpit/1']);
    expect(sendButton().disabled).toBe(true);
    expect(dialog().textContent).toContain('Zuletzt gesendet (Letzte Mahnung)noch nie');
    await openPreview();
    expect(sendButton().disabled).toBe(false);
    // The key belongs to one body: the other template is sent under its own key.
    fireEvent.click(sendButton());
    await settle();
    const [call] = sends(calls);
    expect(JSON.parse(call?.body ?? '')).toMatchObject({ document: 'rentcall_last_reminder' });
    expect(call?.headers.get('idempotency-key')).toBe('00000000-0000-4000-8000-000000000002');
  });

  it('back to a template is its first key again: one key per template and dialog, kept in a map (owner 2026-12-16)', async () => {
    const { calls } = month({
      [DOC('rentcall', TENANT)]: [pdf, pdf],
      [DOC('rentcall_reminder', TENANT)]: [pdf],
      [SEND]: [() => sent('SENT')],
    });
    await openDialog();
    const combobox = () => within(dialog()).getByRole('combobox');
    fireEvent.change(combobox(), { target: { value: 'rentcall_reminder' } });
    await settle();
    await openPreview();
    fireEvent.change(combobox(), { target: { value: 'rentcall' } });
    await settle();
    fireEvent.change(combobox(), { target: { value: 'rentcall_reminder' } });
    await settle();
    fireEvent.change(combobox(), { target: { value: 'rentcall' } });
    await settle();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    const [call] = sends(calls);
    expect(JSON.parse(call?.body ?? '')).toMatchObject({ document: 'rentcall' });
    expect(call?.headers.get('idempotency-key')).toBe('00000000-0000-4000-8000-000000000001');
    // Two templates seen, two keys made, however often the choice changed.
    expect(keys).toBe(2);
  });

  it('more than one registered member: the dialog says the copy goes to the other members; one or unknown: nothing', async () => {
    month({}, true, 2);
    await openDialog();
    expect(within(dialog()).getByText(COPY_TO_MEMBERS)).toBeTruthy();
    cleanup();
    month({}, true, 1);
    await openDialog();
    expect(within(dialog()).queryByText(COPY_TO_MEMBERS)).toBeNull();
    cleanup();
    // null: the Realm list not read (yet), so the count is unknown.
    month({}, true, null);
    await openDialog();
    expect(within(dialog()).queryByText(COPY_TO_MEMBERS)).toBeNull();
  });

  it('a Tenant without an e-mail address: „Keine E-Mail-Adresse in MRE“ and „Jetzt senden“ stays disabled', async () => {
    month({ [DOC('rentcall', TENANT_2)]: [pdf] });
    await openDialog(TENANT_2);
    expect(within(dialog()).getByText('Keine E-Mail-Adresse in MRE')).toBeTruthy();
    await openPreview();
    expect(sendButton().disabled).toBe(true);
  });

  it('SENT: one POST with the ids, term and template only, „Gesendet am …“, the month re-read, the preview revoked', async () => {
    const { calls } = month({ [DOC('rentcall', TENANT)]: [pdf], [SEND]: [() => sent('SENT')] });
    await openDialog();
    await openPreview();
    // A double click: the second click reaches the same button before React has disabled it.
    const button = sendButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await settle();
    expect(sends(calls)).toHaveLength(1);
    const [call] = sends(calls);
    expect(JSON.parse(call?.body ?? '')).toEqual({ mreTenantId: TENANT, term: TERM, document: 'rentcall' });
    expect(call?.headers.get('idempotency-key')).toBe('00000000-0000-4000-8000-000000000001');
    expect(within(rowOf(TENANT)).getByRole('status').textContent).toBe('Gesendet am 02.03.2026');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(revoked).toEqual(['blob:cockpit/1']);
    expect(calls.filter((c) => pathOf(c) === '/api/v1/rent-reconciliations/months/2026-03')).toHaveLength(2);
    // No name or address in any request to the DE backend, no name in the URL or in storage.
    for (const c of calls.filter((x) => pathOf(x).startsWith('/api/v1/'))) {
      const out = decodeURIComponent([c.url, c.body ?? '', ...[...c.headers.entries()].map(([k, v]) => `${k}: ${v}`)].join('\n'));
      for (const name of NAMES) expect(out).not.toContain(name);
    }
    for (const name of NAMES) expect(decodeURIComponent(window.location.href)).not.toContain(name);
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it.each([
    ['NOT_SENT', 'Nicht gesendet: der Versand ist in MRE ausgeschaltet.'],
    ['NOT_RECORDED', 'MRE hat den Versand nicht verbucht. Bitte in MRE prüfen.'],
    ['UNKNOWN', 'Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.'],
  ])('%s: its text', async (outcome, text) => {
    month({ [DOC('rentcall', TENANT)]: [pdf], [SEND]: [() => sent(outcome)] });
    await openDialog();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    expect(within(rowOf(TENANT)).getByRole('status').textContent).toBe(text);
  });

  it.each([
    ['SEND_IN_PROGRESS', 409, 'Diese E-Mail wird gerade gesendet.'],
    ['MRE_SEND_FAILED', 502, 'MRE konnte die E-Mail nicht senden. Ist in MRE ein E-Mail-Konto eingerichtet?'],
  ])('%s: its text, the dialog closed', async (code, status, text) => {
    month({ [DOC('rentcall', TENANT)]: [pdf], [SEND]: [() => envelope(status, code)] });
    await openDialog();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    expect(within(rowOf(TENANT)).getByRole('status').textContent).toBe(text);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('SENDING_DISABLED between preview and send: the switch is read again and the text for off shown', async () => {
    month({
      [DOC('rentcall', TENANT)]: [pdf],
      [SEND]: [() => envelope(409, 'SENDING_DISABLED')],
      [SWITCH]: [() => json(200, { enabled: true }), () => json(200, { enabled: false })],
    });
    await openDialog();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    expect(within(rowOf(TENANT)).getByText(SENDING_OFF)).toBeTruthy();
  });

  it('a failure without an answer keeps the dialog and its key: the retry sends the same key', async () => {
    const { calls } = month({ [DOC('rentcall', TENANT)]: [pdf], [SEND]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => sent('SENT')] });
    await openDialog();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    expect(within(dialog()).getByRole('alert')).toBeTruthy();
    fireEvent.click(sendButton());
    await settle();
    expect(sends(calls).map((c) => c.headers.get('idempotency-key'))).toEqual(['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001']);
  });

  it('a new dialog has a new key; „Abbrechen“ sends nothing and revokes the preview', async () => {
    const { calls } = month({ [DOC('rentcall', TENANT)]: [pdf, pdf], [SEND]: [() => sent('SENT')] });
    await openDialog();
    await openPreview();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Abbrechen' }));
    await settle();
    expect(sends(calls)).toEqual([]);
    expect(revoked).toEqual(['blob:cockpit/1']);
    fireEvent.click(within(rowOf(TENANT)).getByRole('button', { name: 'Senden …' }));
    await settle();
    await openPreview();
    fireEvent.click(sendButton());
    await settle();
    expect(sends(calls)[0]?.headers.get('idempotency-key')).toBe('00000000-0000-4000-8000-000000000002');
  });
});

describe('the term page (the rent history’s opened term)', () => {
  it('offers „Senden …“ under the PDFs, with the term’s notices', async () => {
    area(
      {
        [`GET /api/v1/rent-reconciliations/terms/${TENANT}/${TERM}`]: [() => json(200, termCoverage())],
        [TENANTS]: [() => json(200, tenants), () => json(200, tenants)],
        [SWITCH]: [() => json(200, { enabled: true })],
      },
      `${BASE}/termin/${TENANT}/${TERM}`,
    );
    const section = await screen.findByRole('region', { name: 'Dokumente aus MRE' });
    await settle();
    fireEvent.click(within(section).getByRole('button', { name: 'Senden …' }));
    await settle();
    expect(dialog().textContent).toContain('Zuletzt gesendet (Zahlungsaufforderung)01.03.2026');
  });
});
