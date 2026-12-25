// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import type { WegSpecialAssessmentDto } from '../../api/weg-statements';
import { transactionPath, wegEntryPath, wegPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { assessment, ASSESSMENT, membership, MEMBERSHIP, MEMBERSHIP_2, SETTLE_TX, SPLIT_TX, weg, WEG } from '../../weg/fixtures.test-support';
import { PROPERTY_2 } from '../../financing/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * The tab „Sonderumlagen“ and an assessment's page (VC-X-127 rule 9, edge case 7; tests 8 and 9; mutations 1, 9 and 10).
 * Every figure (`covered`, `overdue`, `paid`, `outstanding`, the status) as the backend sends it. Synthetic data only.
 */

const LIST = `GET /api/v1/weg-memberships/${MEMBERSHIP}/special-assessments`;
const CREATE = `POST /api/v1/weg-memberships/${MEMBERSHIP}/special-assessments`;
const ONE = `GET /api/v1/weg-special-assessments/${ASSESSMENT}`;
const cmd = (tail: string) => `POST /api/v1/weg-special-assessments/${ASSESSMENT}/${tail}`;
const USES = `PUT /api/v1/weg-special-assessments/${ASSESSMENT}/uses`;
const eur = (amount: string) => ({ amount, currency: 'EUR' as const });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string, scope: HTMLElement = document.body) =>
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const many = (body: unknown, n = 8, headers: Record<string, string> = {}) => Array.from({ length: n }, () => () => json(200, body, headers));
const base = (routes: Record<string, (() => Response)[]>) => ({
  [`GET /api/v1/wegs/${WEG}`]: many(weg()),
  [`GET /api/v1/wegs/${WEG}/memberships`]: many(page([membership()])),
  ...routes,
});
const PAGE = `${wegEntryPath(REALM_A, WEG, 'sonderumlagen', ASSESSMENT)}?mitgliedschaft=${MEMBERSHIP}`;

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function tab(items: readonly WegSpecialAssessmentDto[], routes: Record<string, (() => Response)[]> = {}) {
  const area = wegArea(base({ [LIST]: many(page(items)), ...routes }), wegPath(REALM_A, WEG, 'sonderumlagen'));
  await screen.findByRole('region', { name: 'Sonderumlagen' });
  await settle();
  await settle();
  return area;
}

async function detail(a: WegSpecialAssessmentDto, routes: Record<string, (() => Response)[]> = {}) {
  const area = wegArea(base({ [ONE]: many(a, 8, { etag: `"${a.version}"` }), ...routes }), PAGE);
  await screen.findByRole('region', { name: `Sonderumlage ${a.description}` });
  await settle();
  return area;
}

const region = () => screen.getByRole('region', { name: /^Sonderumlage / });

describe('the list (rule 9, test 8)', () => {
  it('Beschluss vom, Bezeichnung linked, Zweck as resolved with „Zweck laut Beschluss, keine steuerliche Einordnung.“, Anteil, bezahlt, offen signed (edge case 7), Status, Hinweise; no asOf', async () => {
    const { calls } = await tab([
      assessment(),
      assessment({
        assessmentId: SETTLE_TX,
        description: 'Fassade',
        purpose: 'MODERNISATION',
        paid: eur('1050.00'),
        outstanding: eur('-50.00'),
        status: 'SETTLED',
        flags: [{ code: 'OVERPAID', details: { amount: eur('50.00') } }],
      }),
    ]);
    expect(new URL(callsOf(calls, LIST)[0]?.url ?? '', 'https://x').search).toBe('?status=ACTIVE%2CSETTLED%2CVOID&page=1&pageSize=200');
    expect(screen.getByText('Zweck laut Beschluss, keine steuerliche Einordnung.')).toBeTruthy();
    const rows = within(screen.getByRole('table', { name: 'Sonderumlagen der Mitgliedschaft' })).getAllByRole('row');
    const cells = (n: number) =>
      within(rows[n] ?? document.body)
        .getAllByRole('cell')
        .map((cell) => plain(cell.textContent));
    expect(cells(1)).toEqual([
      'Beschluss vom10.03.2026',
      'BezeichnungDachsanierung',
      'ZweckErhaltung',
      'Anteil der Wohnung1.000,00 €',
      'bezahlt700,00 €',
      'offen300,00 €',
      'StatusLaufend',
      'Hinweise0',
    ]);
    expect(cells(2).slice(2)).toEqual([
      'ZweckModernisierung',
      'Anteil der Wohnung1.000,00 €',
      'bezahlt1.050,00 €',
      'offen-50,00 €',
      'StatusBeglichen',
      'Hinweise1',
    ]);
    expect(
      within(rows[1] ?? document.body)
        .getByRole('link', { name: 'Dachsanierung' })
        .getAttribute('href'),
    ).toBe(PAGE);
  });
});

describe('the chooser (rule 5, test 4)', () => {
  it('with two memberships the tabs „Sonderumlagen“ and „Jahresabrechnung“ read the chosen one only', async () => {
    const two = [membership(), membership({ membershipId: MEMBERSHIP_2, propertyReferenceId: PROPERTY_2, validFrom: '2025-01-01', validUntil: '2025-12-31' })];
    const other = `GET /api/v1/weg-memberships/${MEMBERSHIP_2}/special-assessments`;
    const statements = `GET /api/v1/weg-memberships/${MEMBERSHIP_2}/annual-statements`;
    const { calls } = wegArea(
      {
        [`GET /api/v1/wegs/${WEG}`]: many(weg()),
        [`GET /api/v1/wegs/${WEG}/memberships`]: many(page(two)),
        [other]: many(page([])),
        [statements]: many(page([])),
      },
      `${wegPath(REALM_A, WEG, 'sonderumlagen')}?mitgliedschaft=${MEMBERSHIP_2}`,
    );
    await screen.findByRole('region', { name: 'Sonderumlagen' });
    await settle();
    expect(callsOf(calls, other)).toHaveLength(1);
    expect(callsOf(calls, LIST)).toEqual([]);
    fireEvent.click(screen.getByRole('link', { name: 'Jahresabrechnung' }));
    await screen.findByRole('region', { name: 'Jahresabrechnung' });
    await settle();
    expect(callsOf(calls, statements)).toHaveLength(1);
    expect(calls.filter((call) => call.url.includes(MEMBERSHIP + '/'))).toEqual([]);
  });
});

describe('the page of an assessment (rule 9, test 8)', () => {
  it('the instalments with „gedeckt“ and „überfällig“ as sent, the payments with links, the uses, every flag (mutation 10)', async () => {
    await detail(
      assessment({
        uses: [{ position: 1, date: '2026-08-01', description: 'Dachdecker', unitShare: eur('600.00') }],
        flags: [
          { code: 'UNCOUNTED_PAYMENTS', details: { transactionIds: [SETTLE_TX] } },
          { code: 'USES_EXCEED_PAID', details: { uses: eur('800.00'), paid: eur('700.00') } },
          { code: 'SOMETHING_NEW', details: {} },
        ],
      }),
    );
    const text = plain(region().textContent);
    expect(text).toContain('ZweckErhaltungZweck laut Beschluss, keine steuerliche Einordnung.');
    expect(text).toContain('Gesamtbetrag der WEG80.000,00 €');
    expect(text).toContain('offen300,00 €');
    const instalments = within(region()).getByRole('table', { name: 'Raten' });
    expect(
      within(instalments)
        .getAllByRole('row')
        .map((row) => plain(row.textContent)),
    ).toEqual(['PositionFälligkeitBetraggedecktüberfällig', '101.04.2026500,00 €500,00 €nein', '201.05.2026500,00 €200,00 €überfällig']);
    const payments = within(region()).getByRole('list', { name: 'Zahlungen' });
    expect(plain(payments.textContent)).toBe(`Buchung ${SPLIT_TX.slice(0, 8)} vom 02.04.2026: 700,00 €`);
    expect(within(payments).getByRole('link').getAttribute('href')).toBe(transactionPath(REALM_A, SPLIT_TX));
    expect(plain(within(region()).getByRole('list', { name: 'Verwendungen' }).textContent)).toBe('1. 01.08.2026: Dachdecker, Anteil der Wohnung 600,00 €');
    expect(text).toContain('Verwendungen sind Angaben zur Verwendung durch die WEG und erzeugen keine Buchung.');
    const flags = [...within(region()).getByRole('list', { name: 'Hinweise zur Sonderumlage' }).children];
    expect(flags.map((li) => plain(li.firstChild?.textContent))).toEqual([
      'Eine Buchung auf diese Sonderumlage ist noch nicht bestätigt und zählt noch nicht als bezahlt.',
      'Die Verwendungen (800,00 €) sind höher als das Bezahlte (700,00 €).',
      'Hinweis SOMETHING_NEW',
    ]);
    expect(within(flags[0] as HTMLElement).getByRole('link', { name: `Buchung ${SETTLE_TX.slice(0, 8)}` })).toBeTruthy();
  });

  it('a VOID assessment shows its reason and offers no command', async () => {
    await detail(assessment({ status: 'VOID', voidReason: 'Doppelt erfasst' }));
    expect(region().textContent).toContain('Grund: „Doppelt erfasst“');
    expect(within(region()).queryByRole('button')).toBeNull();
  });
});

describe('„Sonderumlage erfassen“ (rule 9, tests 8 and 9)', () => {
  const fill = (form: HTMLElement) => {
    type('Beschluss vom', '2026-03-10', form);
    type('Bezeichnung', 'Dachsanierung', form);
    fireEvent.change(within(form).getByLabelText('Zweck'), { target: { value: 'MODERNISATION' } });
    type('Anteil der Wohnung', '1.000,00', form);
    const rate = within(form).getByRole('group', { name: 'Rate 1' });
    type('Fälligkeit', '2026-04-01', rate);
    type('Betrag', '600', rate);
  };

  it('nothing before „Ja“, one key per intent, the purpose with its note; INSTALMENTS_DO_NOT_SUM is shown at the Raten and the draft stays', async () => {
    const { calls } = await tab([], {
      [CREATE]: [
        () => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'instalments', code: 'INSTALMENTS_DO_NOT_SUM' }] }),
        () => json(201, assessment()),
      ],
      [ONE]: many(assessment(), 8, { etag: '"2"' }),
    });
    click('Sonderumlage erfassen');
    const form = screen.getByRole('form', { name: 'Sonderumlage erfassen' });
    expect(form.textContent).toContain('Zweck laut Beschluss, keine steuerliche Einordnung.');
    fill(form);
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Sonderumlage jetzt erfassen?' });
    expect(plain(question.textContent)).toContain('Zweck: Modernisierung (Zweck laut Beschluss, keine steuerliche Einordnung.)');
    expect(plain(question.textContent)).toContain('Rate 1: 600,00 €, fällig am 01.04.2026');
    expect(writes(calls)).toEqual([]);
    click('Ja, erfassen');
    await settle();
    await settle();
    const raten = within(form).getByRole('group', { name: 'Raten' });
    expect(within(raten).getByText('Die Raten ergeben nicht den Anteil der Wohnung.')).toBeTruthy();
    expect(screen.getByText('Keine Sonderumlage erfasst. Die Raten passen nicht; sie sind markiert.')).toBeTruthy();
    expect(within(form).getByLabelText<HTMLInputElement>('Bezeichnung').value).toBe('Dachsanierung');
    click('Rate hinzufügen');
    const rate2 = within(form).getByRole('group', { name: 'Rate 2' });
    type('Fälligkeit', '2026-05-01', rate2);
    type('Betrag', '400', rate2);
    click('Angaben prüfen');
    click('Ja, erfassen');
    await settle();
    await settle();
    const bodies = sent(calls, CREATE);
    expect(bodies.map((b) => b.key)).toEqual(['key-1', 'key-2']);
    expect(bodies[1]?.body).toEqual({
      description: 'Dachsanierung',
      purpose: 'MODERNISATION',
      unitShare: eur('1000.00'),
      instalments: [
        { position: 1, dueDate: '2026-04-01', amount: eur('600.00') },
        { position: 2, dueDate: '2026-05-01', amount: eur('400.00') },
      ],
      resolutionDate: '2026-03-10',
    });
    expect(window.location.pathname).toBe(wegEntryPath(REALM_A, WEG, 'sonderumlagen', ASSESSMENT));
  });
});

describe('„Korrigieren“, „Verwendungen erfassen“, „Ungültig setzen“ (rule 9, test 9, mutations 1 and 9)', () => {
  it('„Korrigieren“: Beschlussdatum and Wohnung read-only, the whole content with If-Match; 412 keeps the draft; the 200 no-op says „Bereits so erfasst.“', async () => {
    const { calls } = await detail(assessment(), { [cmd('amend')]: [() => envelope(412, 'PRECONDITION_FAILED'), () => json(200, assessment())] });
    fireEvent.click(within(region()).getByRole('button', { name: 'Korrigieren' }));
    const form = screen.getByRole('form', { name: 'Korrigieren' });
    expect(within(form).queryByLabelText('Beschluss vom')).toBeNull();
    expect(plain(within(form).getByRole('list', { name: 'Nicht änderbar' }).textContent)).toBe('Wohnung: Testhaus Wohnung 1Beschluss vom: 10.03.2026');
    type('Notizen (optional)', 'Testnotiz', form);
    click('Angaben prüfen');
    expect(writes(calls)).toEqual([]);
    click('Ja, korrigieren');
    await settle();
    await settle();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(within(form).getByLabelText<HTMLTextAreaElement>('Notizen (optional)').value).toBe('Testnotiz');
    click('Angaben prüfen');
    click('Ja, korrigieren');
    await settle();
    await settle();
    expect(screen.getByText('Bereits so erfasst.')).toBeTruthy();
    const bodies = sent(calls, cmd('amend'));
    expect(bodies.map((b) => b.ifMatch)).toEqual(['"2"', '"2"']);
    expect(bodies[0]?.body).toEqual({
      description: 'Dachsanierung',
      purpose: 'MAINTENANCE',
      totalAmount: eur('80000.00'),
      unitShare: eur('1000.00'),
      instalments: [
        { position: 1, dueDate: '2026-04-01', amount: eur('500.00') },
        { position: 2, dueDate: '2026-05-01', amount: eur('500.00') },
      ],
      notes: 'Testnotiz',
    });
  });

  it('„Verwendungen erfassen“ replaces the whole list with PUT and If-Match, with the note that no booking is created', async () => {
    const before = assessment({ uses: [{ position: 1, date: '2026-08-01', description: 'Dachdecker', unitShare: eur('600.00') }] });
    const { calls } = await detail(before, { [USES]: [() => json(200, assessment({ version: 3 }))] });
    click('Verwendungen erfassen');
    const form = screen.getByRole('form', { name: 'Verwendungen erfassen' });
    expect(form.textContent).toContain('Verwendungen sind Angaben zur Verwendung durch die WEG und erzeugen keine Buchung.');
    click('Verwendung hinzufügen');
    const second = within(form).getByRole('group', { name: 'Verwendung 2' });
    type('Datum', '2026-09-01', second);
    type('Bezeichnung', 'Gerüst', second);
    type('Anteil der Wohnung', '150', second);
    click('Angaben prüfen');
    expect(screen.getByRole('dialog', { name: 'Verwendungen jetzt speichern?' }).textContent).toContain('Die Liste wird als Ganzes ersetzt: 2 Verwendungen.');
    expect(writes(calls)).toEqual([]);
    click('Ja, speichern');
    await settle();
    expect(sent(calls, USES)).toEqual([
      {
        ifMatch: '"2"',
        key: null,
        body: {
          uses: [
            { position: 1, date: '2026-08-01', description: 'Dachdecker', unitShare: eur('600.00') },
            { position: 2, date: '2026-09-01', description: 'Gerüst', unitShare: eur('150.00') },
          ],
        },
      },
    ]);
  });

  it('„Ungültig setzen“ needs a reason (mutation 9); ASSESSMENT_HAS_SPLITS names the bookings with links', async () => {
    const { calls } = await detail(assessment(), {
      [cmd('void')]: [() => envelope(409, 'CONFLICT', { reason: 'ASSESSMENT_HAS_SPLITS', transactionIds: [SPLIT_TX, SETTLE_TX] })],
    });
    fireEvent.click(within(region()).getByRole('button', { name: 'Ungültig setzen' }));
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Beschluss aufgehoben' } });
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    await settle();
    expect(sent(calls, cmd('void'))).toEqual([{ ifMatch: '"2"', key: null, body: { reason: 'Beschluss aufgehoben' } }]);
    expect(screen.getByText(/Die Sonderumlage ist in 2 Buchungen zugeordnet\. Zuerst die Zuordnung in diesen Buchungen ändern\./)).toBeTruthy();
    const refusal = screen.getByRole('alert');
    for (const id of [SPLIT_TX, SETTLE_TX])
      expect(
        within(refusal)
          .getByRole('link', { name: new RegExp(id.slice(0, 8)) })
          .getAttribute('href'),
      ).toBe(transactionPath(REALM_A, id));
  });
});
