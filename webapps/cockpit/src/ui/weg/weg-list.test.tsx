// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { INACTIVE, KAI, NORA } from '../../financing/fixtures.test-support';
import { AREAS, areaPath, newWegPath, wegPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { weg, WEG, WEG_OTHER } from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/** The list of WEGs and „WEG anlegen“ (VC-X-127 rules 2 and 10; tests 1, 2 and 9; mutation 2). Synthetic data only. */

const LIST = 'GET /api/v1/wegs';
const CREATE = 'POST /api/v1/wegs';
const area = AREAS.find((a) => a.id === 'weg');
if (area === undefined) throw new Error('weg missing');
const listPath = (search = '') => areaPath(REALM_A, area, search);
const queryOf = (call: Call | undefined) => Object.fromEntries(new URL(call?.url ?? '', 'https://cockpit.internal').searchParams);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the list (rule 2, test 1)', () => {
  it('asks for ACTIVE by default, 50 per page (mutation 2); Name, Verwalter, Wirtschaftsjahr ab, Status; „–“ without a Verwalter', async () => {
    const { calls } = wegArea(
      {
        [LIST]: [
          () => json(200, page([weg(), weg({ wegId: WEG_OTHER, displayName: 'WEG Probeweg 7', administratorPartyId: null, financialYearStartMonth: 7 })])),
        ],
      },
      listPath(),
    );
    const table = await screen.findByRole('table', { name: 'WEGs, Seite 1 von 1' });
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({ status: 'ACTIVE', page: '1', pageSize: '50' });
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      );
    expect(rows).toEqual([
      ['WEG Teststraße 1', 'Nora Nehmer', 'Januar', 'Aktiv'],
      ['WEG Probeweg 7', '–', 'Juli', 'Aktiv'],
    ]);
    expect(screen.getByRole('link', { name: 'WEG WEG Teststraße 1 öffnen' }).getAttribute('href')).toBe(wegPath(REALM_A, WEG));
    expect(screen.getByRole('link', { name: 'WEG anlegen' }).getAttribute('href')).toBe(newWegPath(REALM_A));
  });

  it('the filters come from the URL and go to the request; VOID only on request; a changed filter starts on page 1', async () => {
    const { calls } = wegArea(
      {
        [LIST]: [() => json(200, page([weg({ status: 'VOID', voidReason: 'Doppelt' })], { page: 2, total: 51 })), () => json(200, page([], { total: 0 }))],
      },
      listPath(`?status=VOID&administratorPartyId=${NORA}&propertyReferenceId=${PROPERTY}&page=2&unknown=x`),
    );
    await screen.findByRole('table', { name: 'WEGs, Seite 2 von 2' });
    expect(queryOf(callsOf(calls, LIST)[0])).toEqual({
      status: 'VOID',
      administratorPartyId: NORA,
      propertyReferenceId: PROPERTY,
      page: '2',
      pageSize: '50',
    });
    expect(within(screen.getByRole('table')).getByText('Ungültig')).toBeTruthy();
    const filters = screen.getByRole('search', { name: 'WEGs filtern' });
    expect(within(filters).getByLabelText<HTMLSelectElement>('Status').value).toBe('VOID');
    expect(within(filters).getByLabelText<HTMLSelectElement>('Verwalter').value).toBe(NORA);
    expect(within(filters).getByLabelText<HTMLSelectElement>('Objekt').value).toBe(PROPERTY);
    fireEvent.change(within(filters).getByLabelText('Status'), { target: { value: '' } });
    fireEvent.change(within(filters).getByLabelText('Verwalter'), { target: { value: KAI } });
    fireEvent.change(within(filters).getByLabelText('Objekt'), { target: { value: '' } });
    click('Filter anwenden');
    await settle();
    expect(window.location.search).toBe(`?administratorPartyId=${KAI}`);
    expect(queryOf(callsOf(calls, LIST)[1])).toEqual({ status: 'ACTIVE', administratorPartyId: KAI, page: '1', pageSize: '50' });
    const filtered = (await screen.findByText('Keine WEG passt zu diesen Filtern.')).parentElement as HTMLElement;
    // An empty filter result is no create prompt (ui-guide.md §7.4, §7.5).
    expect(within(filtered).queryByRole('link', { name: 'WEG anlegen' })).toBeNull();
    expect(screen.queryByText('Noch keine WEG.')).toBeNull();
  });

  it('an empty Realm says so and offers „WEG anlegen“ (ui-guide.md §7.5, VC-X-168); a failed read offers a retry', async () => {
    wegArea({ [LIST]: [() => json(200, page([], { total: 0 }))] }, listPath());
    const empty = (await screen.findByText('Noch keine WEG.')).parentElement as HTMLElement;
    expect(within(empty).getByRole('link', { name: 'WEG anlegen' }).getAttribute('href')).toBe(newWegPath(REALM_A));
    cleanup();
    wegArea({ [LIST]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(200, page([weg()]))] }, listPath());
    await screen.findByRole('button', { name: 'Erneut laden' });
    click('Erneut laden');
    expect(await screen.findByRole('table')).toBeTruthy();
  });
});

describe('„WEG anlegen“ (rule 2, tests 2 and 9)', () => {
  const answer = weg({ notes: 'Testnotiz', financialYearStartMonth: 7, administratorPartyId: KAI });

  it('only ACTIVE Parties are choosable; nothing before „Ja“; the body as sent; the key reused on „Erneut senden“, a new one for a changed body', async () => {
    const { calls } = wegArea(
      {
        [CREATE]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, answer)],
        [`GET /api/v1/wegs/${WEG}`]: [() => json(200, answer, { etag: '"3"' })],
        [`GET /api/v1/wegs/${WEG}/memberships`]: [() => json(200, page([]))],
      },
      newWegPath(REALM_A),
    );
    await screen.findByRole('option', { name: 'Kai Kreditnehmer' });
    const party = screen.getByLabelText<HTMLSelectElement>('Verwalter (optional)');
    const option = (id: string) =>
      within(party)
        .getAllByRole<HTMLOptionElement>('option')
        .find((o) => o.value === id);
    expect(option(INACTIVE)).toBeUndefined();
    expect(option(KAI)?.disabled).toBe(false);
    expect(screen.getByLabelText<HTMLSelectElement>('Wirtschaftsjahr beginnt im Monat').value).toBe('1');
    click('Angaben prüfen');
    expect(screen.getByText('Bitte einen Namen angeben.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  WEG Teststraße 1 ' } });
    fireEvent.change(party, { target: { value: KAI } });
    fireEvent.change(screen.getByLabelText('Wirtschaftsjahr beginnt im Monat'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Notizen (optional)'), { target: { value: 'Testnotiz' } });
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'WEG jetzt anlegen?' });
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Name: WEG Teststraße 1', 'Verwalter: Kai Kreditnehmer', 'Wirtschaftsjahr: Juli bis Juni', 'Notizen: Testnotiz']);
    expect(writes(calls)).toEqual([]);
    click('WEG jetzt anlegen');
    await settle();
    const body = { displayName: 'WEG Teststraße 1', financialYearStartMonth: 7, administratorPartyId: KAI, notes: 'Testnotiz' };
    click('Erneut senden');
    await settle();
    fireEvent.change(screen.getByLabelText('Notizen (optional)'), { target: { value: 'Testnotiz 2' } });
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    click('Angaben prüfen');
    click('WEG jetzt anlegen');
    await settle();
    await settle();
    const creates = callsOf(calls, CREATE).map((call) => ({
      key: call.headers.get('idempotency-key'),
      ifMatch: call.headers.get('if-match'),
      body: JSON.parse(call.body ?? '') as unknown,
    }));
    expect(creates).toEqual([
      { key: 'key-1', ifMatch: null, body },
      { key: 'key-1', ifMatch: null, body },
      { key: 'key-2', ifMatch: null, body: { ...body, notes: 'Testnotiz 2' } },
    ]);
    expect(window.location.pathname).toBe(wegPath(REALM_A, WEG));
  });

  it('PARTY_INACTIVE is shown at „Verwalter“ (rule 3); a 404 of the Party its text', async () => {
    wegArea(
      {
        [CREATE]: [() => envelope(409, 'CONFLICT', { reason: 'PARTY_INACTIVE', partyId: KAI }), () => envelope(404, 'NOT_FOUND', { partyId: KAI })],
      },
      newWegPath(REALM_A),
    );
    await screen.findByRole('option', { name: 'Kai Kreditnehmer' });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'WEG Teststraße 1' } });
    fireEvent.change(screen.getByLabelText('Verwalter (optional)'), { target: { value: KAI } });
    click('Angaben prüfen');
    click('WEG jetzt anlegen');
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Keine WEG angelegt. Der gewählte Verwalter ist nicht aktiv.');
    const field = screen.getByLabelText('Verwalter (optional)');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field.getAttribute('aria-describedby')?.split(' ').at(-1) ?? '')?.textContent).toBe(
      'Dieser Verwalter ist nicht aktiv; nur aktive Personen sind wählbar.',
    );
    click('Angaben prüfen');
    click('WEG jetzt anlegen');
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Der gewählte Verwalter ist in diesem Bestand nicht (mehr) vorhanden.');
  });
});
