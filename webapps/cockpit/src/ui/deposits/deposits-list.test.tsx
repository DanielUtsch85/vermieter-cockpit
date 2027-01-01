// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { deposit, DEPOSIT, DEPOSIT_OTHER, HOLDING, OLD_HOLDING, TENANT_A, TENANT_B, TENANT_C } from '../../deposits/fixtures.test-support';
import { depositPath, newDepositPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { depositsArea } from './deposits.test-support';

/**
 * „Kautionen“: the list and „Kaution anlegen“ (VC-X-125 rules 2 and 4, edge cases 1 and 7; tests 1 and 3). Synthetic data.
 */

const LIST = 'GET /api/v1/security-deposits';
const CREATE = 'POST /api/v1/security-deposits';
const LIST_PATH = `/cockpit/r/${REALM_A}/kautionen`;

const queryOf = (call: Call | undefined) => Object.fromEntries(new URL(call?.url ?? '', 'https://cockpit.internal').searchParams);
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the list (rule 2, test 1)', () => {
  it('asks for ACTIVE,CLOSED by default; names the Tenant from MRE; every column; a page from the server', async () => {
    const { calls } = depositsArea(
      {
        [LIST]: [
          () =>
            json(
              200,
              page([
                deposit({ state: 'PARTIALLY_RECEIVED', received: { amount: '500.00', currency: 'EUR' }, held: { amount: '500.00', currency: 'EUR' } }),
                deposit({ securityDepositId: DEPOSIT_OTHER, mreTenantId: 'unbekannt-1', flags: [{ code: 'MRE_TENANT_NOT_FOUND', details: {} }] }),
              ]),
            ),
        ],
      },
      LIST_PATH,
    );
    const table = await screen.findByRole('table', { name: 'Kautionen, Seite 1 von 1' });
    await settle();
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({ status: 'ACTIVE,CLOSED', page: '1', pageSize: '50' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(plain(rows[0]?.textContent)).toBe('Anna Testmieterin1.500,00 €500,00 €500,00 €0,00 €Teilweise erhaltenLaufendkeine');
    // The fallback with the id (rule 2): a Tenant MRE does not name.
    expect(rows[1]?.textContent).toContain('Mieter unbekannt-1');
    expect(rows[1]?.textContent).toMatch(/1$/);
    expect(within(table).getByRole('link', { name: 'Kaution von Anna Testmieterin öffnen' }).getAttribute('href')).toBe(depositPath(REALM_A, DEPOSIT));
    expect(screen.getByRole('link', { name: 'Kaution anlegen' }).getAttribute('href')).toBe(newDepositPath(REALM_A));
    expect(screen.queryByRole('heading', { name: 'Kaution anlegen' })).toBeNull();
  });

  it('a VOID row shows „Ungültig“, never its state (mutation 2); the filters go into the request', async () => {
    const { calls } = depositsArea(
      { [LIST]: [() => json(200, page([deposit({ status: 'VOID', state: 'EXPECTED', voidReason: 'Doppelt' })]))] },
      `${LIST_PATH}?status=VOID&state=EXPECTED&mreTenantId=${TENANT_A}&holdingFinancialAccountId=${HOLDING}`,
    );
    const table = await screen.findByRole('table');
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({
      state: 'EXPECTED',
      status: 'VOID',
      mreTenantId: TENANT_A,
      holdingFinancialAccountId: HOLDING,
      page: '1',
      pageSize: '50',
    });
    const row = within(table).getAllByRole('row')[1];
    expect(row?.textContent).toContain('UngültigUngültig');
    expect(row?.textContent).not.toContain('Erwartet');
    expect(screen.getByRole('link', { name: 'Filter zurücksetzen' }).getAttribute('href')).toBe(LIST_PATH);
  });

  it('the filter form puts its choice into the URL; the account filter offers only Kautionskonten', async () => {
    depositsArea({ [LIST]: [() => json(200, page([])), () => json(200, page([]))] }, LIST_PATH);
    await screen.findByText('Noch keine Kaution.');
    await settle();
    const account = screen.getByLabelText('Kautionskonto');
    expect(
      within(account)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Alle', 'Kautionskonto Testbank']);
    expect(
      within(screen.getByLabelText('Status'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Laufend und abgeschlossen', 'Laufend', 'Abgeschlossen', 'Ungültig', 'Alle, auch ungültige']);
    fireEvent.change(screen.getByLabelText('Zustand'), { target: { value: 'RECEIVED' } });
    fireEvent.change(screen.getByLabelText('Mieter'), { target: { value: TENANT_B } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter anwenden' }));
    expect(window.location.search).toBe(`?state=RECEIVED&mreTenantId=${TENANT_B}`);
  });

  it('an empty list names what is missing and offers „Kaution anlegen“; an empty filter result does not (ui-guide.md §7.5, VC-X-168)', async () => {
    depositsArea({ [LIST]: [() => json(200, page([]))] }, LIST_PATH);
    const empty = (await screen.findByText('Noch keine Kaution.')).parentElement as HTMLElement;
    await settle();
    expect(within(empty).getByRole('link', { name: 'Kaution anlegen' }).getAttribute('href')).toBe(newDepositPath(REALM_A));
    cleanup();
    depositsArea({ [LIST]: [() => json(200, page([]))] }, `${LIST_PATH}?state=RECEIVED`);
    const filtered = (await screen.findByText('Keine Kaution passt zu diesen Filtern.')).parentElement as HTMLElement;
    await settle();
    expect(within(filtered).queryByRole('link', { name: 'Kaution anlegen' })).toBeNull();
    expect(screen.queryByText('Noch keine Kaution.')).toBeNull();
    cleanup();
    // Edge case 1: while MRE cannot be read there is no create, in the empty list neither.
    depositsArea({ [LIST]: [() => json(200, page([]))] }, LIST_PATH, { tenants: () => Promise.reject(new Error('MRE down')) });
    await screen.findByText('Noch keine Kaution.');
    await settle();
    expect(screen.queryByRole('link', { name: 'Kaution anlegen' })).toBeNull();
  });

  it('MRE cannot be read: the list shows DE’s values with „Mieter {id}“; no create is offered (edge case 1)', async () => {
    depositsArea({ [LIST]: [() => json(200, page([deposit()]))] }, LIST_PATH, { tenants: () => Promise.reject(new Error('MRE down')) });
    const table = await screen.findByRole('table');
    await settle();
    expect(within(table).getAllByRole('row')[1]?.textContent).toContain(`Mieter ${TENANT_A}`);
    expect(screen.queryByRole('link', { name: 'Kaution anlegen' })).toBeNull();
    expect(screen.getByText(/MRE ist gerade nicht erreichbar/).textContent).toContain('erst wieder anlegen');
  });

  it('a refused read is its own text; a page beyond the last links the last one', async () => {
    depositsArea({ [LIST]: [() => json(200, page([], { page: 3, total: 60 }))] }, `${LIST_PATH}?page=3`);
    expect((await screen.findByText(/Seite 3 gibt es nicht/)).textContent).toBe('Seite 3 gibt es nicht; die Liste hat 2 Seiten.');
    cleanup();
    depositsArea({ [LIST]: [() => envelope(403, 'FORBIDDEN')] }, LIST_PATH);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

const CREATE_PATH = `/cockpit/r/${REALM_A}/kautionen/neu`;
const taken = () => json(200, page([deposit({ mreTenantId: TENANT_B, securityDepositId: DEPOSIT_OTHER })]));

async function createPage(routes: Record<string, (() => Response)[]>, path = CREATE_PATH) {
  const area = depositsArea({ [LIST]: [taken], ...routes }, path);
  await screen.findByRole('form', { name: 'Kaution anlegen' });
  await settle();
  return area;
}

describe('„Kaution anlegen“ (rule 4, test 3)', () => {
  it('a Tenant with a deposit is shown, linked and not choosable; only open Kautionskonten; the hints', async () => {
    const { calls } = await createPage({});
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({ status: 'ACTIVE,CLOSED', page: '1', pageSize: '200' });
    const tenants = within(screen.getByLabelText('Mieter')).getAllByRole<HTMLOptionElement>('option');
    expect(tenants.map((o) => [o.textContent, o.disabled])).toEqual([
      ['Bitte wählen', false],
      ['Anna Testmieterin', false],
      ['Bernd Beispiel (hat bereits eine Kaution)', true],
      ['Carla Probe', false],
    ]);
    expect(screen.getByRole('link', { name: 'öffnen' }).getAttribute('href')).toBe(depositPath(REALM_A, DEPOSIT_OTHER));
    const accounts = within(screen.getByLabelText('Kautionskonto (optional)'))
      .getAllByRole('option')
      .map((o) => o.getAttribute('value'));
    expect(accounts).toEqual(['', HOLDING]);
    expect(accounts).not.toContain(OLD_HOLDING);
    expect(screen.getByText('§ 551 Abs. 3 BGB; bei Gewerbe kann es anders vereinbart sein.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Mieter'), { target: { value: TENANT_A } });
    expect(plain(screen.getByText(/^Leer: der Betrag laut MRE/).textContent)).toBe('Leer: der Betrag laut MRE (1.500,00 €) wird übernommen.');
  });

  it('?mieter= preselects the Tenant (edge case 5); an empty Erwartet sends no expectedAmount; nothing before „Ja“', async () => {
    const { calls } = await createPage({ [CREATE]: [() => json(201, deposit({ mreTenantId: TENANT_C, version: 1 }))] }, newDepositPath(REALM_A, TENANT_C));
    expect(screen.getByLabelText<HTMLSelectElement>('Mieter').value).toBe(TENANT_C);
    fireEvent.click(screen.getByRole('button', { name: 'Angaben prüfen' }));
    const question = screen.getByRole('dialog', { name: 'Kaution jetzt anlegen?' });
    expect(question.textContent).toContain('Erwartet: laut MRE');
    expect(callsOf(calls, CREATE)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Kaution jetzt anlegen' }));
    await settle();
    const [call] = callsOf(calls, CREATE);
    expect(JSON.parse(call?.body ?? 'null')).toEqual({ mreTenantId: TENANT_C, interestBearing: true });
    expect(call?.headers.get('idempotency-key')).toBe('key-1');
    expect(window.location.pathname).toBe(depositPath(REALM_A, DEPOSIT));
  });

  it('„Erneut senden“ after a network error keeps the same Idempotency-Key; a new intent takes a new one', async () => {
    const { calls } = await createPage({
      [CREATE]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, deposit())],
    });
    fireEvent.change(screen.getByLabelText('Mieter'), { target: { value: TENANT_A } });
    fireEvent.change(screen.getByLabelText('Erwartet (optional)'), { target: { value: '1.500,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Angaben prüfen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kaution jetzt anlegen' }));
    await settle();
    fireEvent.click(await screen.findByRole('button', { name: 'Erneut senden' }));
    await settle();
    fireEvent.change(screen.getByLabelText('Notizen (optional)'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Angaben prüfen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kaution jetzt anlegen' }));
    await settle();
    const sent = callsOf(calls, CREATE);
    expect(sent.map((c) => c.headers.get('idempotency-key'))).toEqual(['key-1', 'key-1', 'key-2']);
    expect(JSON.parse(sent[0]?.body ?? 'null')).toEqual({
      mreTenantId: TENANT_A,
      expectedAmount: { amount: '1500.00', currency: 'EUR' },
      interestBearing: true,
    });
  });

  it('409 DEPOSIT_EXISTS links the deposit; 422 EXPECTED_AMOUNT_REQUIRED at „Erwartet“; 503 of MRE: nothing created', async () => {
    await createPage({
      [CREATE]: [
        () => envelope(409, 'CONFLICT', { reason: 'DEPOSIT_EXISTS', securityDepositId: DEPOSIT_OTHER }),
        () => envelope(422, 'EXPECTED_AMOUNT_REQUIRED'),
        () => envelope(503, 'EXTERNAL_SYSTEM_ERROR'),
      ],
    });
    const send = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Angaben prüfen' }));
      fireEvent.click(screen.getByRole('button', { name: 'Kaution jetzt anlegen' }));
    };
    fireEvent.change(screen.getByLabelText('Mieter'), { target: { value: TENANT_C } });
    send();
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Dieser Mieter hat bereits eine Kaution in DE.');
    expect(screen.getByRole('link', { name: 'Bestehende Kaution öffnen' }).getAttribute('href')).toBe(depositPath(REALM_A, DEPOSIT_OTHER));
    send();
    await settle();
    const expected = screen.getByLabelText('Erwartet (optional)');
    expect(expected.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByText('MRE nennt für diesen Mieter keine Kaution. Bitte den Betrag angeben.')).toHaveLength(1);
    send();
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('MRE ist gerade nicht erreichbar. Es wurde nichts angelegt.');
  });

  it('MRE cannot be read: no form, its text (edge case 1)', async () => {
    depositsArea({ [LIST]: [taken] }, CREATE_PATH, { tenants: () => Promise.reject(new Error('MRE down')) });
    expect(await screen.findByText('MRE ist gerade nicht erreichbar. Ohne die Mieter aus MRE lässt sich keine Kaution anlegen.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Kaution anlegen' })).toBeNull();
  });
});
