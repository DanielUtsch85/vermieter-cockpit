// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import { listMreProperties } from '../../api/setup';
import { listMreTenants } from '../../api/tenants';
import { createQueryClient } from '../../query';
import { TENANT } from '../../rent/fixtures.test-support';
import { DRIFT_ID, DRIFT_ID_2, drift, historyItem, lease, LEASE_PROPERTY, LEASE_TAG, LEASE_TAG_2, leaseHistory } from '../../rent/lease-fixtures.test-support';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { leaseRefusalText } from './lease-refusal';
import { LeaseDifference } from './LeaseParts';
import { TenantsArea } from './TenantsArea';
import { ApiError } from '../../api/errors';

/**
 * „Vertrag ändern“ and „Mietplan in MRE prüfen“ on the tenant detail (api-design.md §37.13 rule 8 and the drift task,
 * VC-X-103) in jsdom with the real clients: each dialog with the values „laut MRE“, the preview counted from the history
 * already loaded, the terms one by one, the `ConfirmStep`, a `412` with „Neu laden“, the drift `Notice`, the termination
 * sentence, „Geprüft“ with its `409`, and no name in any request to `/api/v1`. Synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const TENANTS = 'GET /api/v2/tenants';
const PROPERTIES = 'GET /api/v2/properties';
const HISTORY = `GET /api/v1/rent-reconciliations/tenants/${TENANT}/history`;
const LEASE = `GET /api/v1/mre-tenants/${TENANT}/lease`;
const AMEND = `POST /api/v1/mre-tenants/${TENANT}/lease/amend`;
const DRIFTS = 'GET /api/v1/mre-lease-drifts';
const CHECKED = `POST /api/v1/mre-tenants/${TENANT}/lease/drift-checked`;
const NAME = 'Erika Muster';
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const times = (answer: () => Response, n = 6) => Array.from({ length: n }, () => answer);

function mreTenant(terminationDate?: string) {
  return {
    _id: TENANT,
    name: NAME,
    reference: 'M-01',
    beginDate: '01/03/2025',
    endDate: '28/02/2034',
    ...(terminationDate === undefined ? {} : { terminationDate }),
    frequency: 'months',
    status: 'inprogress',
    total: 850,
    contacts: [{ contact: NAME, email: 'erika@example.com' }],
    properties: [{ propertyId: LEASE_PROPERTY, rent: 700, expenses: [{ title: 'Nebenkosten', amount: 150 }], entryDate: '01/03/2025' }],
  };
}

const HISTORY_ITEMS = [
  historyItem('2026-02', { match: true, payment: true }),
  historyItem('2026-03', { payment: true }),
  historyItem('2026-04', { match: true }),
  historyItem('2026-05', { match: true, payment: true }),
  historyItem('2026-06'),
];
const noDrifts = () => json(200, { items: [], page: 1, pageSize: 50, total: 0 });
const driftPage =
  (d = drift()) =>
  () =>
    json(200, { items: [d], page: 1, pageSize: 50, total: 1 });
const amended =
  (extra: Record<string, unknown> = {}) =>
  () =>
    json(200, { ...lease(), affectedTerms: { dueChanged: 3, withDeMatch: 2, withMrePayment: 1 }, ...extra }, { etag: LEASE_TAG_2 });

let keys = 0;
function detail(routes: Record<string, (() => Response)[]>, terminationDate?: string) {
  window.history.pushState(null, '', `/cockpit/r/${REALM_A}/mieter/${TENANT}`);
  keys = 0;
  const { fetch, calls } = routedFetch({
    [TENANTS]: times(() => json(200, [mreTenant(terminationDate)])),
    [PROPERTIES]: times(() => json(200, [{ _id: LEASE_PROPERTY, name: 'Wohnung 1' }])),
    [HISTORY]: times(() => json(200, leaseHistory(HISTORY_ITEMS))),
    [LEASE]: times(() => json(200, lease(), { etag: LEASE_TAG })),
    [DRIFTS]: times(noDrifts),
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TenantsArea
        client={client}
        realmId={REALM_A}
        epoch={1}
        realmName="Bestand A"
        mreTenantId={TENANT}
        search=""
        readTenants={(signal) => listMreTenants(countingTokens(), REALM_A, fetch, signal)}
        readProperties={(signal) => listMreProperties(countingTokens(), REALM_A, fetch, signal)}
        newKey={() => `key-${++keys}`}
      />
    </QueryClientProvider>,
  );
  return { calls };
}

/** Rule 3: nothing of the name or contact in any request to the DE backend. */
function expectNoNameSentToDe(calls: readonly Call[]) {
  for (const call of calls.filter((c) => c.url.startsWith('/api/v1/'))) {
    const sent = `${decodeURIComponent(call.url)} ${JSON.stringify([...call.headers])} ${call.body ?? ''}`;
    for (const value of ['Erika', 'Muster', 'erika@example.com', 'Wohnung 1']) expect(sent).not.toContain(value);
  }
}

async function openChange(label: string) {
  await screen.findByRole('heading', { level: 2, name: NAME });
  fireEvent.click(screen.getByRole('button', { name: 'Vertrag ändern' }));
  fireEvent.click(await screen.findByRole('button', { name: label }));
  return screen.getByRole('region', { name: label });
}

const confirmText = () => plain(screen.getByRole('dialog').textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-15T12:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('„Vertrag ändern“ (§37.13 rule 8)', () => {
  it('„Kündigung eintragen“: the values laut MRE, the months that end, the terms one by one, then the command', async () => {
    const { calls } = detail({ [AMEND]: [amended()] });
    const dialog = await openChange('Kündigung eintragen');
    expect(plain(dialog.textContent)).toContain('Mietende laut MRE28.02.2034');
    fireEvent.change(within(dialog).getByLabelText('Gekündigt zum'), { target: { value: '2026-04-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    const text = confirmText();
    expect(text).toContain('Gekündigt zum 30.04.2026.');
    expect(text).toContain('2 Monate enden, davon 1 mit Zahlungen und 1 mit Zuordnungen aus dem Bankabgleich.');
    expect(text).toContain('Es enden: Mai 2026, Juni 2026.');
    expect(
      within(screen.getByRole('dialog'))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Mai 2026: bestätigte Zuordnung aus dem Bankabgleich und Zahlung laut MRE']);
    expect(text).toContain('Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.');
    expect(calls.filter((c) => routeOf(c) === AMEND)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText(/^Vertrag in MRE geändert\./)).toBeTruthy();
    const sent = calls.filter((c) => routeOf(c) === AMEND);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({ change: 'TERMINATE', terminationDate: '2026-04-30' });
    expect(sent[0]?.headers.get('if-match')).toBe(LEASE_TAG);
    expect(sent[0]?.headers.get('idempotency-key')).toBe('key-1');
    expectNoNameSentToDe(calls);
  });

  it('„Vertrag verlängern“: the months added are counted; an end not later is refused before any request', async () => {
    const { calls } = detail({});
    const dialog = await openChange('Vertrag verlängern');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    expect(within(dialog).getByText('Das neue Vertragsende muss nach dem bisherigen liegen.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Neues Mietende'), { target: { value: '2034-05-31' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    const text = confirmText();
    expect(text).toContain('Mietende laut MRE 28.02.2034 → 31.05.2034.');
    expect(text).toContain('3 Monate werden neu berechnet, davon 0 mit Zahlungen und 0 mit Zuordnungen aus dem Bankabgleich.');
    expect(text).toContain('Neu hinzu: März 2034 bis Mai 2034.');
    expect(calls.filter((c) => routeOf(c) === AMEND)).toEqual([]);
  });

  it('„Miete oder Nebenkosten ändern ab …“: alt → neu, the counts from the history, the terms one by one; a drift warning stays until dismissed and everything is read again', async () => {
    const warnings = { warnings: [{ code: 'MRE_LEASE_DRIFT', terms: ['2026020100'] }] };
    const { calls } = detail({
      [AMEND]: [amended({ details: warnings })],
      [DRIFTS]: [noDrifts, driftPage(drift({ terms: ['2026020100'] })), ...times(driftPage(drift({ terms: ['2026020100'] })))],
    });
    const dialog = await openChange('Miete oder Nebenkosten ändern ab …');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Miete (Kaltmiete) ab dem Monat').value).toBe('700,00');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Ab Monat').value).toBe('2026-04');
    fireEvent.change(within(dialog).getByLabelText('Miete (Kaltmiete) ab dem Monat'), { target: { value: '750' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    const text = confirmText();
    expect(text).toContain('Ab April 2026: Miete laut MRE 700,00 € → 750,00 €');
    expect(text).toContain('3 Monate werden neu berechnet, davon 1 mit Zahlungen und 2 mit Zuordnungen aus dem Bankabgleich.');
    expect(
      within(screen.getByRole('list', { name: 'Betroffene Termine' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['April 2026: bestätigte Zuordnung aus dem Bankabgleich', 'Mai 2026: bestätigte Zuordnung aus dem Bankabgleich und Zahlung laut MRE']);
    const before = { tenants: calls.filter((c) => routeOf(c) === TENANTS).length, history: calls.filter((c) => routeOf(c) === HISTORY).length };
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    const notice = await screen.findByText(/MRE hat einen früheren Termin oder Zahlungen anders gehalten/);
    expect(JSON.parse(calls.find((c) => routeOf(c) === AMEND)?.body ?? '')).toEqual({
      change: 'AMOUNTS_FROM',
      mrePropertyId: LEASE_PROPERTY,
      effectiveMonth: '2026-04',
      rent: '750.00',
    });
    await settle();
    await settle();
    // MRE's Tenant list, the history and the drifts are read again; the open task appears.
    expect(calls.filter((c) => routeOf(c) === TENANTS).length).toBeGreaterThan(before.tenants);
    expect(calls.filter((c) => routeOf(c) === HISTORY).length).toBeGreaterThan(before.history);
    expect(await screen.findByRole('region', { name: 'Mietplan in MRE prüfen' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Zur offenen Aufgabe' }).getAttribute('href')).toBe('#mietplan-pruefen');
    await settle();
    expect(notice.isConnected).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Hinweis ausblenden' }));
    expect(screen.queryByText(/MRE hat einen früheren Termin/)).toBeNull();
    expectNoNameSentToDe(calls);
  });

  it('a 412 shows the difference and „Neu laden“; the change is then sent against MRE’s state, with a new key', async () => {
    const current = lease({ endDate: '2035-02-28' });
    const { calls } = detail({
      [AMEND]: [() => envelope(412, 'VERSION_CONFLICT', { currentETag: LEASE_TAG_2.slice(1, -1), current }), amended()],
    });
    const dialog = await openChange('Kündigung eintragen');
    fireEvent.change(within(dialog).getByLabelText('Gekündigt zum'), { target: { value: '2026-04-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText('Der Vertrag wurde inzwischen in MRE geändert. Es wurde nichts gesendet.')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Unterschiede zu MRE' })).getByText('Mietende: angezeigt 28.02.2034, in MRE jetzt 28.02.2035')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(within(dialog).getByLabelText<HTMLInputElement>('Gekündigt zum').value).toBe('2026-04-30');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText(/^Vertrag in MRE geändert\./)).toBeTruthy();
    const sent = calls.filter((c) => routeOf(c) === AMEND);
    expect(sent.map((c) => c.headers.get('if-match'))).toEqual([LEASE_TAG, LEASE_TAG_2]);
    expect(sent.map((c) => c.headers.get('idempotency-key'))).toEqual(['key-1', 'key-2']);
  });

  it('a refusal in German with its terms; a 503 is sent again with the same key', async () => {
    const { calls } = detail({
      [AMEND]: [
        () => envelope(409, 'CONFLICT', { reason: 'TERMS_AFTER_END', terms: ['2026050100'] }),
        () => envelope(503, 'EXTERNAL_SYSTEM_ERROR', { reason: 'MRE_UNAVAILABLE' }),
        amended(),
      ],
    });
    const dialog = await openChange('Kündigung eintragen');
    fireEvent.change(within(dialog).getByLabelText('Gekündigt zum'), { target: { value: '2026-04-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText('Termine nach dem Kündigungsdatum')).toBeTruthy();
    expect(plain(screen.getByRole('list', { name: 'Termine der Ablehnung' }).textContent)).toBe('Termin 01.05.2026');
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText('MRE nicht erreichbar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'In MRE ändern' }));
    expect(await screen.findByText(/^Vertrag in MRE geändert\./)).toBeTruthy();
    // The same intent: one key; the 409 left no record, the 503's retry repeats it.
    expect(calls.filter((c) => routeOf(c) === AMEND).map((c) => c.headers.get('idempotency-key'))).toEqual(['key-1', 'key-1', 'key-1']);
  });

  it('the rent history not readable: „In MRE ändern“ disabled with the reason, „Erneut laden“, and nothing sent until the preview stands', async () => {
    let readable = false;
    const answer = () => (readable ? json(200, leaseHistory(HISTORY_ITEMS)) : envelope(500, 'INTERNAL_ERROR'));
    const { calls } = detail({ [HISTORY]: times(answer, 10), [AMEND]: [amended()] });
    const dialog = await openChange('Kündigung eintragen');
    fireEvent.change(within(dialog).getByLabelText('Gekündigt zum'), { target: { value: '2026-04-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    expect(await screen.findByText(/Ohne diese Vorschau wird nichts gesendet\./)).toBeTruthy();
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: 'In MRE ändern' });
    expect(confirm.disabled).toBe(true);
    expect(confirm.getAttribute('aria-describedby')).toBe('vertrag-ohne-vorschau');
    fireEvent.click(confirm);
    await settle();
    expect(calls.filter((c) => routeOf(c) === AMEND)).toEqual([]);
    readable = true;
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByText(/2 Monate enden/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'In MRE ändern' }).disabled).toBe(false);
  });

  it('the rent history still loading: „In MRE ändern“ disabled, nothing sent', async () => {
    const pending = (() => new Promise<Response>(() => undefined)) as unknown as () => Response;
    const { calls } = detail({ [HISTORY]: [pending], [AMEND]: [amended()] });
    const dialog = await openChange('Kündigung eintragen');
    fireEvent.change(within(dialog).getByLabelText('Gekündigt zum'), { target: { value: '2026-04-30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weiter' }));
    expect(confirmText()).toContain('gesendet werden kann erst mit der Vorschau');
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: 'In MRE ändern' });
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    await settle();
    expect(calls.filter((c) => routeOf(c) === AMEND)).toEqual([]);
  });

  it('a terminated lease says it cannot be withdrawn here, offers no withdrawal and no way to MRE for it', async () => {
    detail({}, '30/06/2027');
    const card = await screen.findByRole('region', { name: 'Mietvertrag' });
    expect(plain(card.textContent)).toContain('Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.');
    fireEvent.click(within(card).getByRole('button', { name: 'Vertrag ändern' }));
    await within(card).findByRole('button', { name: 'Kündigung eintragen' });
    expect(within(card).queryByRole('button', { name: /zurücknehmen/ })).toBeNull();
    expect(within(card).queryByRole('link', { name: 'In MRE öffnen' })).toBeNull();
  });

  it('an incomplete lease: every change greyed out with its reason', async () => {
    const no = { possible: false, reason: 'LEASE_INCOMPLETE' };
    detail({
      [LEASE]: [
        () =>
          json(
            200,
            lease({
              editable: { terminate: no, extend: no, amountsFrom: no, withdrawTermination: { possible: false, reason: 'NOT_POSSIBLE_IN_MRE' } } as never,
            }),
            { etag: LEASE_TAG },
          ),
      ],
    });
    await screen.findByRole('heading', { level: 2, name: NAME });
    fireEvent.click(screen.getByRole('button', { name: 'Vertrag ändern' }));
    for (const label of ['Kündigung eintragen', 'Vertrag verlängern', 'Miete oder Nebenkosten ändern ab …']) {
      expect((await screen.findByRole<HTMLButtonElement>('button', { name: label })).disabled).toBe(true);
    }
    expect(screen.getAllByText(/Vertrag ist in MRE unvollständig/)).toHaveLength(3);
  });
});

describe('the difference of a 412 (every field the lease ETag covers)', () => {
  const names = new Map([[LEASE_PROPERTY, 'Wohnung 1']]);
  const differences = () =>
    within(screen.getByRole('list', { name: 'Unterschiede zu MRE' }))
      .getAllByRole('listitem')
      .map((li) => plain(li.textContent));

  it('a changed lease type is its own row, by id', () => {
    render(<LeaseDifference shown={lease()} now={lease({ leaseTypeId: 'lease-2' })} propertyNames={names} />);
    expect(differences()).toEqual(['Vertragsart laut MRE: angezeigt lease-1, in MRE jetzt lease-2']);
    expect(screen.queryByText(/unterhalb eines Cents/)).toBeNull();
  });

  it('a swapped property on a line is shown with its id', () => {
    const line = lease().lines[0];
    if (line === undefined) throw new Error('fixture');
    const other = '64b7f0c2a1b2c3d4e5f60731';
    render(<LeaseDifference shown={lease()} now={lease({ lines: [{ ...line, mrePropertyId: other }] })} propertyNames={names} />);
    const [row] = differences();
    expect(row).toContain(`angezeigt Wohnung 1 (${LEASE_PROPERTY}),`);
    expect(row).toContain(`in MRE jetzt Objekt (${other}),`);
    expect(screen.queryByText(/unterhalb eines Cents/)).toBeNull();
  });

  it('all equal: only then the sentence of an amount below the cent', () => {
    render(<LeaseDifference shown={lease()} now={lease()} propertyNames={names} />);
    expect(screen.getByText(/unterhalb eines Cents/)).toBeTruthy();
  });
});

describe('the refusal texts (§37.13 rules 5 and 7)', () => {
  it('each code in German, MRE’s refusal named as MRE’s', () => {
    const text = (status: number, details: Record<string, unknown>) =>
      leaseRefusalText(new ApiError(status, status === 503 ? 'EXTERNAL_SYSTEM_ERROR' : 'CONFLICT', '', details))?.text ?? '';
    expect(text(409, { reason: 'LEASE_INCOMPLETE' })).toContain('kein Vertragsende');
    expect(text(409, { reason: 'AMBIGUOUS_LINE' })).toContain('zwei Zeilen desselben Objekts');
    expect(text(409, { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'TERMINATION_OUTSIDE_LEASE' })).toContain('außerhalb der Vertragslaufzeit');
    expect(text(409, { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'END_NOT_LATER' })).toContain('nicht nach dem bisherigen');
    expect(text(409, { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'NO_LINE_FOR_MONTH' })).toContain('keine Zeile');
    expect(text(409, { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'MONTH_NOT_AFTER_ENTRY' })).toContain('nach dem Einzug');
    expect(text(409, { reason: 'LEASE_CHANGE_NOT_POSSIBLE', condition: 'MONTH_AFTER_LEASE_END' })).toContain('nach dem Vertragsende');
    expect(text(409, { reason: 'WRITE_BACK_IN_PROGRESS' })).toContain('übertragen');
    expect(text(409, { reason: 'MRE_REFUSED', source: 'MRE', mreStatus: 422 })).toBe(
      'MRE hat die Änderung abgelehnt (MRE: HTTP 422). Es wurde nichts geändert.',
    );
    expect(text(409, { reason: 'TERMS_AFTER_END', source: 'MRE', mreStatus: 409 })).toContain('MRE lehnt die Kündigung ab');
    expect(text(503, { reason: 'MRE_WRITE_REFUSED' })).toContain('Beim Nachlesen fehlt sie');
    expect(text(503, {})).toContain('nicht erreichbar');
    expect(leaseRefusalText(new ApiError(409, 'IDEMPOTENCY_CONFLICT', '', { reason: 'X' }))).toBeUndefined();
  });
});

describe('the open task „Mietplan in MRE prüfen“ on the tenant detail', () => {
  it('names the terms and the time; „Geprüft“ sends the record named, then the list is read again', async () => {
    const { calls } = detail({
      [DRIFTS]: [driftPage(), noDrifts, noDrifts],
      [CHECKED]: [() => json(200, { mreTenantId: TENANT, checkedAuditRecordId: DRIFT_ID, recorded: true })],
    });
    const task = await screen.findByRole('region', { name: 'Mietplan in MRE prüfen' });
    expect(plain(task.textContent)).toContain('Nach der Vertragsänderung am 10.03.2026, 10:30 hat MRE 2 frühere Termine');
    expect(
      within(task)
        .getAllByRole('listitem')
        .map((li) => plain(li.textContent)),
    ).toEqual(['Termin 01.01.2026', 'Termin 01.02.2026']);
    expect(calls.find((c) => routeOf(c) === DRIFTS)?.url).toBe(`/api/v1/mre-lease-drifts?page=1&pageSize=50&mreTenantId=${TENANT}`);
    fireEvent.click(within(task).getByRole('button', { name: 'Geprüft' }));
    expect(await screen.findByText(/^Als geprüft vermerkt/)).toBeTruthy();
    const sent = calls.filter((c) => routeOf(c) === CHECKED);
    expect(sent.map((c) => [c.body, c.headers.get('idempotency-key')])).toEqual([[JSON.stringify({ auditRecordId: DRIFT_ID }), 'key-1']]);
    expect(screen.queryByRole('region', { name: 'Mietplan in MRE prüfen' })).toBeNull();
    expectNoNameSentToDe(calls);
  });

  it('a 409 NEWER_DRIFT shows the newer drift; after the read again „Geprüft“ names that one, with a new key', async () => {
    const newer = drift({ auditRecordId: DRIFT_ID_2, terms: ['2026030100'], driftAt: '2026-03-12T08:00:00.000Z' });
    const { calls } = detail({
      [DRIFTS]: [driftPage(), driftPage(newer), noDrifts, noDrifts],
      [CHECKED]: [
        () => envelope(409, 'CONFLICT', { reason: 'NEWER_DRIFT', current: newer }),
        () => json(200, { mreTenantId: TENANT, checkedAuditRecordId: DRIFT_ID_2, recorded: true }),
      ],
    });
    const task = await screen.findByRole('region', { name: 'Mietplan in MRE prüfen' });
    fireEvent.click(within(task).getByRole('button', { name: 'Geprüft' }));
    expect(await screen.findByText('Inzwischen gibt es eine neuere Abweichung; die ältere wurde nicht als geprüft vermerkt.')).toBeTruthy();
    await settle();
    expect(plain(screen.getByRole('region', { name: 'Mietplan in MRE prüfen' }).textContent)).toContain('Termin 01.03.2026');
    fireEvent.click(screen.getByRole('button', { name: 'Geprüft' }));
    expect(await screen.findByText(/^Als geprüft vermerkt/)).toBeTruthy();
    expect(calls.filter((c) => routeOf(c) === CHECKED).map((c) => [c.body, c.headers.get('idempotency-key')])).toEqual([
      [JSON.stringify({ auditRecordId: DRIFT_ID }), 'key-1'],
      [JSON.stringify({ auditRecordId: DRIFT_ID_2 }), 'key-2'],
    ]);
  });
});
