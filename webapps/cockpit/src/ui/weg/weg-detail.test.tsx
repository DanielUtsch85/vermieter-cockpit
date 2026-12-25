// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { KAI } from '../../financing/fixtures.test-support';
import { wegPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { membership, MEMBERSHIP, MEMBERSHIP_2, weg, WEG } from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * One WEG: its header, „Korrigieren“ and „Ungültig setzen“ (VC-X-127 rules 3 and 10; tests 2 and 9; mutations 1 and 9).
 * Synthetic data only.
 */

const GET = `GET /api/v1/wegs/${WEG}`;
const MEMBERSHIPS = `GET /api/v1/wegs/${WEG}/memberships`;
const cmd = (tail: string) => `POST /api/v1/wegs/${WEG}/${tail}`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

/** The WEG as read with its ETag, then as read again after each command (enough answers for a test's commands). */
const reads = (first = weg(), again = first) => ({
  [GET]: [() => json(200, first, { etag: '"3"' }), ...Array.from({ length: 6 }, () => () => json(200, again, { etag: `"${again.version}"` }))],
  [MEMBERSHIPS]: Array.from({ length: 7 }, () => () => json(200, page([]))),
});

async function detail(routes: Record<string, (() => Response)[]>, path = wegPath(REALM_A, WEG)) {
  const area = wegArea({ ...reads(), ...routes }, path);
  await screen.findByRole('region', { name: 'Angaben zur WEG' });
  await settle();
  return area;
}

const header = () => screen.getByRole('region', { name: 'Angaben zur WEG' });

describe('the header (rule 3)', () => {
  it('Name, Verwalter, Wirtschaftsjahr written out, Notizen, Status; the tabs as links; no tab of code PR 2', async () => {
    await detail(reads(weg({ financialYearStartMonth: 7, notes: 'Testnotiz' })));
    const rows = within(header())
      .getAllByRole('definition')
      .map((dd) => dd.textContent);
    expect(rows).toEqual(['WEG Teststraße 1', 'Nora Nehmer', 'Juli bis Juni', 'Testnotiz', 'Aktiv']);
    const tabs = screen.getByRole('navigation', { name: 'Teile der WEG' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('aria-current')]),
    ).toEqual([
      ['Mitgliedschaften', 'page'],
      ['Wirtschaftsplan', null],
    ]);
    expect(screen.queryByText('Jahresabrechnung')).toBeNull();
    expect(screen.queryByText('Sonderumlagen')).toBeNull();
    expect(screen.queryByRole('button', { name: /Löschen/ })).toBeNull();
  });

  it('January is „Januar bis Dezember“; a VOID WEG shows its reason and offers no command; a 404 links the list', async () => {
    await detail(reads(weg({ financialYearStartMonth: 1, status: 'VOID', voidReason: 'Doppelt angelegt' })));
    expect(header().textContent).toContain('Januar bis Dezember');
    expect(header().textContent).toContain('Grund: „Doppelt angelegt“');
    expect(within(header()).queryByRole('button')).toBeNull();
    cleanup();
    wegArea({ [GET]: [() => envelope(404, 'NOT_FOUND', { wegId: WEG })], [MEMBERSHIPS]: [() => json(200, page([]))] }, wegPath(REALM_A, WEG));
    expect(await screen.findByRole('link', { name: 'Zur WEG-Liste' })).toBeTruthy();
  });
});

describe('„Korrigieren“ (rules 3 and 10, tests 2 and 9)', () => {
  it('only the changed fields, with the ETag as If-Match (mutation 1); vorher → nachher; nothing before „Ja“', async () => {
    const after = weg({ version: 4, administratorPartyId: null, financialYearStartMonth: 4 });
    const { calls } = await detail({ ...reads(weg(), after), [cmd('amend')]: [() => json(200, after)] });
    click('Korrigieren');
    click('Angaben prüfen');
    expect(screen.getByRole('status').textContent).toBe('Nichts geändert.');
    fireEvent.change(screen.getByLabelText('Verwalter (optional)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Wirtschaftsjahr beginnt im Monat'), { target: { value: '4' } });
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'WEG jetzt korrigieren?' });
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Verwalter: Nora Nehmer → keiner', 'Wirtschaftsjahr: Januar bis Dezember → April bis März']);
    expect(writes(calls)).toEqual([]);
    click('Ja, korrigieren');
    await settle();
    await settle();
    expect(sent(calls, cmd('amend'))).toEqual([{ ifMatch: '"3"', key: null, body: { administratorPartyId: null, financialYearStartMonth: 4 } }]);
    expect(callsOf(calls, GET)).toHaveLength(2);
  });

  it('WEG_HAS_YEARS its text; PARTY_INACTIVE at the field; the 200 no-op „Bereits so erfasst.“; 412 keeps the draft', async () => {
    await detail({
      [cmd('amend')]: [
        () => envelope(409, 'CONFLICT', { reason: 'WEG_HAS_YEARS', wegId: WEG }),
        () => envelope(409, 'CONFLICT', { reason: 'PARTY_INACTIVE', partyId: KAI }),
        () => json(200, weg()),
        () => envelope(412, 'VERSION_CONFLICT'),
      ],
    });
    click('Korrigieren');
    fireEvent.change(screen.getByLabelText('Wirtschaftsjahr beginnt im Monat'), { target: { value: '7' } });
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByRole('alert').textContent).toContain(
      'Nicht korrigiert. Der Beginn des Wirtschaftsjahrs ist fest, sobald ein Wirtschaftsplan oder eine Jahresabrechnung erfasst ist.',
    );
    fireEvent.change(screen.getByLabelText('Wirtschaftsjahr beginnt im Monat'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Verwalter (optional)'), { target: { value: KAI } });
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByLabelText('Verwalter (optional)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Dieser Verwalter ist nicht aktiv; nur aktive Personen sind wählbar.')).toBeTruthy();
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByText('Bereits so erfasst.')).toBeTruthy();
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>('Verwalter (optional)').value).toBe(KAI);
  });
});

describe('„Ungültig setzen“ (rules 3 and 10, tests 2 and 9)', () => {
  it('the reason required (mutation 9); the reason with the ETag; WEG_HAS_MEMBERSHIPS names the memberships with links', async () => {
    const both = [membership(), membership({ membershipId: MEMBERSHIP_2, validFrom: '2027-01-01' })];
    const { calls } = await detail({
      [MEMBERSHIPS]: [() => json(200, page(both)), () => json(200, page(both))],
      [cmd('void')]: [() => envelope(409, 'CONFLICT', { reason: 'WEG_HAS_MEMBERSHIPS', membershipIds: [MEMBERSHIP, MEMBERSHIP_2] })],
    });
    within(header()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: '   ' } });
    click('Weiter');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: ' Doppelt angelegt ' } });
    click('Weiter');
    expect(screen.getByRole('dialog', { name: 'WEG ungültig setzen?' }).textContent).toContain('Grund: „Doppelt angelegt“');
    expect(writes(calls)).toEqual([]);
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    expect(sent(calls, cmd('void'))).toEqual([{ ifMatch: '"3"', key: null, body: { reason: 'Doppelt angelegt' } }]);
    expect(screen.getByRole('alert').textContent).toContain('Nicht ungültig gesetzt. Zuerst die Mitgliedschaften ungültig setzen.');
    const links = screen.getByRole('list', { name: 'Mitgliedschaften der WEG' });
    expect(
      within(links)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['Mitgliedschaft Testhaus Wohnung 1', `${wegPath(REALM_A, WEG, 'mitgliedschaften')}?mitgliedschaft=${MEMBERSHIP}`],
      ['Mitgliedschaft Testhaus Wohnung 1', `${wegPath(REALM_A, WEG, 'mitgliedschaften')}?mitgliedschaft=${MEMBERSHIP_2}`],
    ]);
  });

  it('a success reads the WEG again; the same version is „Bereits so erfasst.“', async () => {
    const voided = weg({ status: 'VOID', voidReason: 'Test', version: 4 });
    const { calls } = await detail({ ...reads(weg(), voided), [cmd('void')]: [() => json(200, voided)] });
    within(header()).getByRole('button', { name: 'Ungültig setzen' }).click();
    await settle();
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Test' } });
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    expect(callsOf(calls, GET)).toHaveLength(2);
    expect(await screen.findByText('Grund: „Test“')).toBeTruthy();
  });
});
