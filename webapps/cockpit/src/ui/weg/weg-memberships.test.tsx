// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { PROPERTY_2 } from '../../financing/fixtures.test-support';
import { propertyPath, transactionPath, wegEntryPath, wegPath } from '../../routing';
import { page, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import {
  ASSESSMENT,
  membership,
  MEMBERSHIP,
  MEMBERSHIP_2,
  MEMBERSHIP_OTHER,
  plan,
  PLAN,
  PLAN_2,
  SPLIT_TX,
  STATEMENT,
  STATEMENT_2,
  weg,
  WEG,
  WEG_OTHER,
} from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * The tab „Mitgliedschaften“ and the chooser „Wohnung“ (VC-X-127 rules 4, 5 and 10, decided question 5; tests 3, 4 and 9;
 * mutations 1, 3 and 9). Synthetic data only.
 */

const MEMBERSHIPS = `GET /api/v1/wegs/${WEG}/memberships`;
const ADD = `POST /api/v1/wegs/${WEG}/memberships`;
const cmd = (id: string, tail: string) => `POST /api/v1/weg-memberships/${id}/${tail}`;
const plans = (id: string) => `GET /api/v1/weg-memberships/${id}/economic-plans`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const many = (body: unknown, n = 12) => Array.from({ length: n }, () => () => json(200, body));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const TWO = [
  membership({ miteigentumsanteil: '125.5/10000', sourceReferences: ['Teilungserklärung S. 4'], version: 5 }),
  membership({ membershipId: MEMBERSHIP_2, propertyReferenceId: PROPERTY_2, miteigentumsanteil: '1/3', validFrom: '2025-01-01', validUntil: '2025-12-31' }),
];

async function tab(routes: Record<string, (() => Response)[]>, path = wegPath(REALM_A, WEG), items = TWO) {
  const area = wegArea({ [`GET /api/v1/wegs/${WEG}`]: many(weg()), [MEMBERSHIPS]: many(page(items)), ...routes }, path);
  await screen.findByRole('region', { name: 'Angaben zur WEG' });
  await settle();
  await settle();
  return area;
}

const table = () => screen.getByRole('table', { name: 'Mitgliedschaften der WEG' });
const row = (n: number) => within(table()).getAllByRole('row')[n] ?? document.body;

describe('the rows (rule 4, test 3)', () => {
  it('Wohnung linked to „Objekte“, „Kein WEG-Objekt“ beside a house (nothing hidden), the MEA in German notation, von, bis „offen“, Status', async () => {
    const { calls } = await tab({});
    expect(new URL(callsOf(calls, MEMBERSHIPS)[0]?.url ?? '', 'https://x').search).toBe('?status=ACTIVE%2CVOID&page=1&pageSize=200');
    const cells = (n: number) =>
      within(row(n))
        .getAllByRole('cell')
        .slice(0, 5)
        .map((cell) => cell.textContent);
    expect(cells(1)).toEqual(['Testhaus Wohnung 1', '125,5/10.000', '01.01.2026', 'offen', 'Aktiv']);
    expect(cells(2)).toEqual(['Testhaus EinfamilienhausKein WEG-Objekt', '1/3', '01.01.2025', '31.12.2025', 'Aktiv']);
    expect(within(row(1)).getByRole('link', { name: 'Testhaus Wohnung 1' }).getAttribute('href')).toBe(propertyPath(REALM_A, '64b7f0c2a1b2c3d4e5f60720'));
  });
});

describe('„Mitgliedschaft hinzufügen“ (rule 4, question 5, tests 3 and 9)', () => {
  it('Anteil and Gesamt in German notation, sent as "n/d" with a decimal point, never reduced (mutation 3); the Rückfrage shows „gesendet als“', async () => {
    const { calls } = await tab({ [ADD]: [() => json(201, membership({ membershipId: 'f0000000-0000-4000-8000-000000000001' }))] });
    click('Mitgliedschaft hinzufügen');
    const form = screen.getByRole('form', { name: 'Mitgliedschaft hinzufügen' });
    fireEvent.change(within(form).getByLabelText('Wohnung'), { target: { value: PROPERTY } });
    fireEvent.change(within(form).getByLabelText('Anteil'), { target: { value: '1.250,50' } });
    fireEvent.change(within(form).getByLabelText('Gesamt'), { target: { value: '100.000' } });
    fireEvent.change(within(form).getByLabelText('von'), { target: { value: '2026-07-01' } });
    fireEvent.change(within(form).getByLabelText('Quellen (optional)'), { target: { value: 'Teilungserklärung S. 4\n\n Grundbuch Blatt 12 ' } });
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Mitgliedschaft jetzt hinzufügen?' });
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Wohnung: Testhaus Wohnung 1',
      'Miteigentumsanteil: 1.250,5/100.000 (gesendet als 1250.5/100000)',
      'von: 01.07.2026',
      'bis: offen',
      'Quellen: Teilungserklärung S. 4; Grundbuch Blatt 12',
      'Notizen: keine',
    ]);
    expect(writes(calls)).toEqual([]);
    click('Ja, hinzufügen');
    await settle();
    expect(sent(calls, ADD)).toEqual([
      {
        ifMatch: null,
        key: 'key-1',
        body: {
          propertyReferenceId: PROPERTY,
          miteigentumsanteil: '1250.5/100000',
          validFrom: '2026-07-01',
          sourceReferences: ['Teilungserklärung S. 4', 'Grundbuch Blatt 12'],
        },
      },
    ]);
  });

  it('the example of question 5: „125,5“ and „10.000“ are sent as 125.5/10000; a reducible fraction stays as typed', async () => {
    const { calls } = await tab({ [ADD]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE')] });
    click('Mitgliedschaft hinzufügen');
    fireEvent.change(screen.getByLabelText('Wohnung'), { target: { value: PROPERTY } });
    fireEvent.change(screen.getByLabelText('Anteil'), { target: { value: '125,5' } });
    fireEvent.change(screen.getByLabelText('Gesamt'), { target: { value: '10.000' } });
    fireEvent.change(screen.getByLabelText('von'), { target: { value: '2026-07-01' } });
    click('Angaben prüfen');
    expect(screen.getByRole('dialog').textContent).toContain('Miteigentumsanteil: 125,5/10.000 (gesendet als 125.5/10000)');
    click('Ja, hinzufügen');
    await settle();
    click('Erneut senden');
    await settle();
    expect(sent(calls, ADD).map((s) => [s.key, (s.body as { miteigentumsanteil: string }).miteigentumsanteil])).toEqual([
      ['key-1', '125.5/10000'],
      ['key-1', '125.5/10000'],
    ]);
    fireEvent.change(screen.getByLabelText('Anteil'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Gesamt'), { target: { value: '1.000' } });
    click('Angaben prüfen');
    expect(screen.getByRole('dialog').textContent).toContain('(gesendet als 50/1000)');
  });

  it('a comma that is no German decimal is refused before sending; nothing is sent', async () => {
    const { calls } = await tab({});
    click('Mitgliedschaft hinzufügen');
    fireEvent.change(screen.getByLabelText('Wohnung'), { target: { value: PROPERTY } });
    fireEvent.change(screen.getByLabelText('Anteil'), { target: { value: '125.5' } });
    fireEvent.change(screen.getByLabelText('Gesamt'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('von'), { target: { value: '2026-07-01' } });
    click('Angaben prüfen');
    expect(screen.getByText(/^Kein Anteil: bitte wie 125,5 oder 10.000 schreiben/)).toBeTruthy();
    expect(screen.getByText('Das Gesamt muss größer als 0 sein.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes(calls)).toEqual([]);
  });

  it('OVERLAPPING_WEG_MEMBERSHIP names the other membership with its dates and its WEG, linked (ui-guide.md §6.10)', async () => {
    await tab({
      [ADD]: [() => envelope(409, 'CONFLICT', { reason: 'OVERLAPPING_WEG_MEMBERSHIP', membershipId: MEMBERSHIP_OTHER, wegId: WEG_OTHER })],
      [`GET /api/v1/weg-memberships/${MEMBERSHIP_OTHER}`]: [
        () => json(200, membership({ membershipId: MEMBERSHIP_OTHER, wegId: WEG_OTHER, validFrom: '2024-03-01', validUntil: null })),
      ],
      [`GET /api/v1/wegs/${WEG_OTHER}`]: [() => json(200, weg({ wegId: WEG_OTHER, displayName: 'WEG Probeweg 7' }))],
    });
    click('Mitgliedschaft hinzufügen');
    fireEvent.change(screen.getByLabelText('Wohnung'), { target: { value: PROPERTY } });
    fireEvent.change(screen.getByLabelText('Anteil'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Gesamt'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('von'), { target: { value: '2026-07-01' } });
    click('Angaben prüfen');
    click('Ja, hinzufügen');
    await settle();
    await settle();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Keine Mitgliedschaft hinzugefügt. Die Wohnung gehört in diesem Zeitraum schon zu einer WEG.');
    const link = within(alert).getByRole('link', { name: 'in „WEG Probeweg 7“ vom 01.03.2024 bis offen' });
    expect(link.getAttribute('href')).toBe(`${wegPath(REALM_A, WEG_OTHER, 'mitgliedschaften')}?mitgliedschaft=${MEMBERSHIP_OTHER}`);
  });
});

describe('per row: „Korrigieren“, „Mitgliedschaft beenden“, „Ungültig setzen“ (rule 4, tests 3 and 9)', () => {
  it('„Korrigieren“ offers Quellen and Notizen only, with the membership version as If-Match (mutation 1); the rest read-only', async () => {
    const { calls } = await tab({ [cmd(MEMBERSHIP, 'amend')]: [() => json(200, membership({ version: 6 }))] });
    click('Testhaus Wohnung 1: Korrigieren');
    expect(screen.getByText('Nicht änderbar: Mitgliedschaft ungültig setzen und neu anlegen.')).toBeTruthy();
    expect(
      within(screen.getByRole('list', { name: 'Nicht änderbar' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Wohnung: Testhaus Wohnung 1', 'Miteigentumsanteil: 125,5/10.000', 'von: 01.01.2026', 'bis: offen']);
    expect(screen.queryByLabelText('Anteil')).toBeNull();
    fireEvent.change(screen.getByLabelText('Quellen (optional)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Notizen (optional)'), { target: { value: 'Neu' } });
    click('Angaben prüfen');
    expect(writes(calls)).toEqual([]);
    click('Ja, korrigieren');
    await settle();
    expect(sent(calls, cmd(MEMBERSHIP, 'amend'))).toEqual([{ ifMatch: '"5"', key: null, body: { sourceReferences: [], notes: 'Neu' } }]);
  });

  it('„Mitgliedschaft beenden“: bis with If-Match; MEMBERSHIP_HAS_SPLITS, _HAS_PLANS, _HAS_STATEMENTS and _HAS_ASSESSMENTS link what holds it (code PR 2: deviation (b) of code PR 1 lifted); STARTS_AFTER_END and ALREADY_ENDED their texts', async () => {
    const { calls } = await tab({
      [cmd(MEMBERSHIP, 'end')]: [
        () => envelope(409, 'CONFLICT', { reason: 'MEMBERSHIP_HAS_SPLITS', membershipId: MEMBERSHIP, transactionIds: [SPLIT_TX] }),
        () => envelope(409, 'CONFLICT', { reason: 'MEMBERSHIP_HAS_PLANS', membershipId: MEMBERSHIP, economicPlanIds: [PLAN, PLAN_2] }),
        () => envelope(422, 'INVALID_MEMBERSHIP', { membershipId: MEMBERSHIP, reason: 'STARTS_AFTER_END' }),
        () => envelope(422, 'INVALID_MEMBERSHIP', { membershipId: MEMBERSHIP, reason: 'ALREADY_ENDED' }),
        () => envelope(409, 'CONFLICT', { reason: 'MEMBERSHIP_HAS_STATEMENTS', membershipId: MEMBERSHIP, statementIds: [STATEMENT, STATEMENT_2] }),
        () => envelope(409, 'CONFLICT', { reason: 'MEMBERSHIP_HAS_ASSESSMENTS', membershipId: MEMBERSHIP, assessmentIds: [ASSESSMENT] }),
      ],
    });
    click('Testhaus Wohnung 1: Mitgliedschaft beenden');
    click('Angaben prüfen');
    expect(screen.getByText('Bitte den letzten Tag angeben.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('bis'), { target: { value: '2026-03-31' } });
    const send = async () => {
      click('Angaben prüfen');
      click('Ja, beenden');
      await settle();
      return screen.getByRole('alert');
    };
    let alert = await send();
    expect(sent(calls, cmd(MEMBERSHIP, 'end'))).toEqual([{ ifMatch: '"5"', key: null, body: { validUntil: '2026-03-31' } }]);
    expect(alert.textContent).toContain('Die Mitgliedschaft ist in einer Buchung zugeordnet');
    expect(
      within(alert)
        .getByRole('link', { name: `Buchung ${SPLIT_TX.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, SPLIT_TX));
    alert = await send();
    expect(alert.textContent).toContain('Zur Mitgliedschaft gibt es 2 Wirtschaftspläne außerhalb des verbleibenden Zeitraums. Zuerst diese ungültig setzen.');
    const planLinks = screen.getByRole('list', { name: 'Wirtschaftspläne der Mitgliedschaft' });
    expect(
      within(planLinks)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      `${wegPath(REALM_A, WEG, 'wirtschaftsplan')}?mitgliedschaft=${MEMBERSHIP}`,
      `${wegPath(REALM_A, WEG, 'wirtschaftsplan')}?mitgliedschaft=${MEMBERSHIP}`,
    ]);
    expect((await send()).textContent).toContain('Der letzte Tag liegt vor dem Beginn der Mitgliedschaft.');
    expect((await send()).textContent).toContain('Die Mitgliedschaft endet schon früher; ein späteres Ende geht nicht.');
    expect((await send()).textContent).toContain('Zur Mitgliedschaft gibt es 2 Jahresabrechnungen außerhalb des verbleibenden Zeitraums.');
    const statementLinks = within(screen.getByRole('list', { name: 'Jahresabrechnungen der Mitgliedschaft' })).getAllByRole('link');
    expect(statementLinks.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(
      [STATEMENT, STATEMENT_2].map((id) => [
        `Jahresabrechnung ${id.slice(0, 8)}`,
        `${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', id)}?mitgliedschaft=${MEMBERSHIP}`,
      ]),
    );
    expect((await send()).textContent).toContain(
      'Zur Mitgliedschaft gibt es eine Sonderumlage außerhalb des verbleibenden Zeitraums. Zuerst diese ungültig setzen.',
    );
    const assessmentLinks = within(screen.getByRole('list', { name: 'Sonderumlagen der Mitgliedschaft' })).getAllByRole('link');
    expect(assessmentLinks.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      [`Sonderumlage ${ASSESSMENT.slice(0, 8)}`, `${wegEntryPath(REALM_A, WEG, 'sonderumlagen', ASSESSMENT)}?mitgliedschaft=${MEMBERSHIP}`],
    ]);
  });

  it('„Ungültig setzen“: the reason required (mutation 9), sent with If-Match; MEMBERSHIP_HAS_PLANS links the plans', async () => {
    const { calls } = await tab({
      [cmd(MEMBERSHIP, 'void')]: [() => envelope(409, 'CONFLICT', { reason: 'MEMBERSHIP_HAS_PLANS', membershipId: MEMBERSHIP, economicPlanIds: [PLAN] })],
    });
    click('Testhaus Wohnung 1: Ungültig setzen');
    fireEvent.click(within(screen.getByRole('region', { name: 'Mitgliedschaften' })).getByRole('button', { name: 'Ungültig setzen' }));
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Falsche Wohnung' } });
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(sent(calls, cmd(MEMBERSHIP, 'void'))).toEqual([{ ifMatch: '"5"', key: null, body: { reason: 'Falsche Wohnung' } }]);
    expect(screen.getByRole('alert').textContent).toContain('Zur Mitgliedschaft gibt es einen Wirtschaftsplan');
    expect(
      within(screen.getByRole('list', { name: 'Wirtschaftspläne der Mitgliedschaft' })).getByRole('link', { name: `Wirtschaftsplan ${PLAN.slice(0, 8)}` }),
    ).toBeTruthy();
  });

  it('a VOID membership offers no command', async () => {
    await tab({}, wegPath(REALM_A, WEG), [membership({ status: 'VOID', voidReason: 'Test' })]);
    expect(within(row(1)).queryByRole('button')).toBeNull();
    expect(within(row(1)).getByText('Ungültig')).toBeTruthy();
  });
});

describe('the chooser „Wohnung“ (rule 5, test 4)', () => {
  it('defaults to the membership valid today, keeps the choice in the URL, and the tab reads the chosen membership only', async () => {
    const { calls } = await tab(
      {
        [plans(MEMBERSHIP)]: [() => json(200, page([plan()]))],
        [plans(MEMBERSHIP_2)]: [
          () => json(200, page([plan({ economicPlanId: PLAN_2, membershipId: MEMBERSHIP_2, financialYear: 2025, effectiveFrom: '2025-01-01' })])),
        ],
      },
      wegPath(REALM_A, WEG, 'wirtschaftsplan'),
    );
    const chooser = screen.getByLabelText<HTMLSelectElement>('Wohnung');
    expect(chooser.value).toBe(MEMBERSHIP);
    expect(callsOf(calls, plans(MEMBERSHIP))).toHaveLength(1);
    expect(callsOf(calls, plans(MEMBERSHIP_2))).toHaveLength(0);
    expect(screen.getByRole('article', { name: 'Wirtschaftsjahr 2026 (01.01.2026–31.12.2026)' })).toBeTruthy();
    fireEvent.change(chooser, { target: { value: MEMBERSHIP_2 } });
    await settle();
    await settle();
    expect(window.location.search).toBe(`?mitgliedschaft=${MEMBERSHIP_2}`);
    expect(callsOf(calls, plans(MEMBERSHIP_2))).toHaveLength(1);
    expect(screen.getByRole('article', { name: 'Wirtschaftsjahr 2025 (01.01.2025–31.12.2025)' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: /2026/ })).toBeNull();
    // A house's membership shows „Kein WEG-Objekt“ above the tab; nothing is hidden.
    expect(screen.getByText('Kein WEG-Objekt')).toBeTruthy();
    const tabs = screen.getByRole('navigation', { name: 'Teile der WEG' });
    expect(within(tabs).getByRole('link', { name: 'Mitgliedschaften' }).getAttribute('href')).toBe(
      `${wegPath(REALM_A, WEG, 'mitgliedschaften')}?mitgliedschaft=${MEMBERSHIP_2}`,
    );
  });

  it('the URL parameter wins; without one valid today the latest; one membership has no chooser; none says „Zuerst eine Mitgliedschaft hinzufügen.“', async () => {
    const ended = [
      membership({ validFrom: '2024-01-01', validUntil: '2024-12-31' }),
      membership({ membershipId: MEMBERSHIP_2, validFrom: '2025-01-01', validUntil: '2025-12-31' }),
    ];
    const { calls } = await tab({ [plans(MEMBERSHIP_2)]: [() => json(200, page([]))] }, wegPath(REALM_A, WEG, 'wirtschaftsplan'), ended);
    expect(screen.getByLabelText<HTMLSelectElement>('Wohnung').value).toBe(MEMBERSHIP_2);
    expect(callsOf(calls, plans(MEMBERSHIP))).toHaveLength(0);
    cleanup();
    await tab({ [plans(MEMBERSHIP)]: [() => json(200, page([]))] }, `${wegPath(REALM_A, WEG, 'wirtschaftsplan')}?mitgliedschaft=${MEMBERSHIP}`, ended);
    expect(screen.getByLabelText<HTMLSelectElement>('Wohnung').value).toBe(MEMBERSHIP);
    cleanup();
    await tab({ [plans(MEMBERSHIP)]: [() => json(200, page([]))] }, wegPath(REALM_A, WEG, 'wirtschaftsplan'), [membership()]);
    expect(screen.queryByLabelText('Wohnung')).toBeNull();
    // ui-guide.md §7.5 (VC-X-168): the empty list names what is missing; its create follows in the same section.
    const emptyPlans = screen.getByText('Noch kein Wirtschaftsplan für diese Mitgliedschaft.').closest('section') as HTMLElement;
    expect(within(emptyPlans).getByRole('button', { name: 'Wirtschaftsplan erfassen' })).toBeTruthy();
    cleanup();
    await tab({}, wegPath(REALM_A, WEG, 'wirtschaftsplan'), []);
    expect(screen.getByText('Zuerst eine Mitgliedschaft hinzufügen.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Wirtschaftsplan erfassen' })).toBeNull();
  });
});
