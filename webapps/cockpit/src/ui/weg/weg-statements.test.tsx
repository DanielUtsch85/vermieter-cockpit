// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import type { WegAnnualStatementDto } from '../../api/weg-statements';
import { wegEntryPath, wegPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { membership, MEMBERSHIP, SPLIT_TX, statement, STATEMENT, STATEMENT_2, STATEMENT_PREV, weg, WEG } from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * The tab „Jahresabrechnung“ and a statement's page (VC-X-127 rule 7, decided question 6, edge cases 4, 5 and 9; tests 6
 * and 9; mutations 1, 4, 5, 9 and 10). Synthetic data only.
 */

const LIST = `GET /api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`;
const CREATE = `POST /api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`;
const one = (id: string) => `GET /api/v1/weg-annual-statements/${id}`;
const put = (id: string) => `PUT /api/v1/weg-annual-statements/${id}`;
const cmd = (id: string, tail: string) => `POST /api/v1/weg-annual-statements/${id}/${tail}`;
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

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function tab(items: readonly WegAnnualStatementDto[], routes: Record<string, (() => Response)[]> = {}) {
  const area = wegArea(base({ [LIST]: many(page(items)), ...routes }), wegPath(REALM_A, WEG, 'jahresabrechnung'));
  await screen.findByRole('region', { name: 'Jahresabrechnung' });
  await settle();
  await settle();
  return area;
}

async function detail(s: WegAnnualStatementDto, routes: Record<string, (() => Response)[]> = {}, list: readonly WegAnnualStatementDto[] = [s]) {
  const area = wegArea(
    base({ [one(s.statementId)]: many(s, 8, { etag: `"${s.version}"` }), [LIST]: many(page(list)), ...routes }),
    `${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', s.statementId)}?mitgliedschaft=${MEMBERSHIP}`,
  );
  await screen.findByRole('region', { name: /^Jahresabrechnung 2026/ });
  await settle();
  await settle();
  return area;
}

const LINES = [
  {
    position: 1,
    account: 'Hausmeister',
    group: 'RECOVERABLE' as const,
    allocationKey: 'MEA',
    allocationTotal: '10000',
    allocationShare: '125.5',
    totalAmount: eur('12000.00'),
    unitShare: eur('150.60'),
    classification: 'RECOVERABLE' as const,
    classificationSource: 'PRINTED_GROUP' as const,
  },
  {
    position: 2,
    account: 'Gutschrift Versicherung',
    group: 'NON_RECOVERABLE' as const,
    allocationKey: 'MEA',
    allocationTotal: null,
    allocationShare: null,
    totalAmount: eur('-800.00'),
    unitShare: eur('-10.04'),
    classification: 'RECOVERABLE' as const,
    classificationSource: 'USER' as const,
  },
  {
    position: 3,
    account: 'Verwaltung',
    group: 'NON_RECOVERABLE' as const,
    allocationKey: 'Einheiten',
    allocationTotal: '8',
    allocationShare: '1',
    totalAmount: eur('2400.00'),
    unitShare: eur('300.00'),
    classification: 'NON_RECOVERABLE' as const,
    classificationSource: 'PREVIOUS_STATEMENT' as const,
  },
];

describe('the list (rule 7, test 6)', () => {
  it('Wirtschaftsjahr linked with its period, Zeitraum, Status, the Abrechnungsspitze signed with „Guthaben“ (edge case 4, mutation 4), the number of flags', async () => {
    const { calls } = await tab([
      statement({ status: 'CONFIRMED', settlementPeak: eur('-120.50'), flags: [{ code: 'SETTLEMENT_DIFFERS', details: {} }] }),
      statement({ statementId: STATEMENT_2, financialYear: 2025, periodFrom: '2025-01-01', periodUntil: '2025-12-31', status: 'SUPERSEDED' }),
    ]);
    expect(new URL(callsOf(calls, LIST)[0]?.url ?? '', 'https://x').search).toBe('?status=DRAFT%2CCONFIRMED%2CSUPERSEDED%2CVOID&page=1&pageSize=200');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    const cells = (n: number) =>
      within(rows[n] ?? document.body)
        .getAllByRole('cell')
        .map((cell) => plain(cell.textContent));
    expect(cells(1)).toEqual([
      'Wirtschaftsjahr2026 (01.01.2026–31.12.2026)',
      'Zeitraum01.01.2026–31.12.2026',
      'StatusBestätigt',
      'Abrechnungsspitze-120,50 €Guthaben',
      'Hinweise1',
    ]);
    expect(cells(2)[2]).toBe('StatusErsetzt');
    expect(cells(2)[3]).toBe('Abrechnungsspitze30,60 €Nachzahlung');
    expect(
      within(rows[1] ?? document.body)
        .getByRole('link', { name: '2026 (01.01.2026–31.12.2026)' })
        .getAttribute('href'),
    ).toBe(`${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', STATEMENT)}?mitgliedschaft=${MEMBERSHIP}`);
  });

  it('a membership without statements says so; „Jahresabrechnung erfassen“ is offered', async () => {
    await tab([]);
    expect(screen.getByText('Für diese Mitgliedschaft ist noch keine Jahresabrechnung erfasst.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Jahresabrechnung erfassen' })).toBeTruthy();
  });
});

describe('the page of a statement (rule 7, test 6)', () => {
  it('the lines grouped as printed with each classification and its source; the totals as printed beside every flag; no comparison for a DRAFT (mutation 5)', async () => {
    const { calls } = await detail(
      statement({
        costLines: LINES,
        settlementPeak: eur('-30.60'),
        flags: [
          { code: 'LINES_DIFFER_FROM_SUBTOTAL', details: { group: 'RECOVERABLE', lines: eur('150.60'), printed: eur('160.00') } },
          { code: 'CLASSIFIED_AGAINST_GROUP', details: { positions: [2] } },
          { code: 'SOMETHING_NEW', details: {} },
        ],
      }),
    );
    const recoverable = screen.getByRole('table', { name: 'Kostenzeilen: umlagefähig (gedruckt)' });
    expect(plain(within(recoverable).getAllByRole('row')[1]?.textContent)).toBe('1HausmeisterMEA125,5/1000012.000,00 €150,60 €umlagefähigwie gedruckt');
    const other = within(screen.getByRole('table', { name: 'Kostenzeilen: nicht umlagefähig (gedruckt)' })).getAllByRole('row');
    expect(plain(other[1]?.textContent)).toBe('2Gutschrift VersicherungMEA–-800,00 €-10,04 €umlagefähigvon Ihnen');
    expect(plain(other[2]?.textContent)).toBe('3VerwaltungEinheiten1/82.400,00 €300,00 €nicht umlagefähigwie im Vorjahr');
    const totals = plain(screen.getByLabelText('Summen wie gedruckt').textContent);
    expect(totals).toContain('Abrechnungsspitze-30,60 €Guthaben');
    expect(totals).toContain('Gesamtkosten der Wohnung150,60 €');
    expect(totals).toContain('Rücklage angefordertKeine Angabe');
    const flags = within(screen.getByRole('list', { name: 'Hinweise zur Abrechnung' })).getAllByRole('listitem');
    expect(flags.map((li) => plain(li.textContent))).toEqual([
      'Die Zeilen der Gruppe „umlagefähig“ ergeben 150,60 €, gedruckt ist die Zwischensumme 160,00 €. Der gedruckte Wert gilt.',
      'Anders eingeordnet als gedruckt: Zeile 2.',
      'Hinweis SOMETHING_NEW',
    ]);
    expect(screen.queryByRole('region', { name: 'Abgleich' })).toBeNull();
    expect(calls.filter((call) => call.url.includes('/comparison'))).toEqual([]);
    expect(screen.getByRole('button', { name: 'Entwurf bearbeiten' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Korrektur erfassen' })).toBeNull();
  });

  it('a CONFIRMED statement offers „Korrektur erfassen“, never „Ungültig setzen“ or „Entwurf bearbeiten“; a SUPERSEDED one links its successor and offers nothing', async () => {
    const comparisonRoute = { [`GET /api/v1/weg-annual-statements/${STATEMENT}/comparison`]: many({}) };
    await detail(statement({ status: 'CONFIRMED', confirmedAt: '2027-03-01T10:00:00.000Z' }), comparisonRoute);
    expect(screen.getByRole('button', { name: 'Korrektur erfassen' })).toBeTruthy();
    const page = screen.getByRole('region', { name: /^Jahresabrechnung 2026/ });
    expect(within(page).queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Entwurf bearbeiten' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).toBeNull();
    cleanup();
    await detail(statement({ status: 'SUPERSEDED', supersededBy: STATEMENT_2 }), comparisonRoute);
    expect(screen.getByRole('link', { name: `Jahresabrechnung ${STATEMENT_2.slice(0, 8)}` }).getAttribute('href')).toBe(
      `${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', STATEMENT_2)}?mitgliedschaft=${MEMBERSHIP}`,
    );
    expect(within(screen.getByRole('region', { name: /^Jahresabrechnung 2026/ })).queryByRole('button')).toBeNull();
  });
});

const fillCreate = (form: HTMLElement) => {
  type('Wirtschaftsjahr', '2026', form);
  type('Zeitraum von', '2026-01-01', form);
  type('Zeitraum bis', '2026-12-31', form);
  const line = within(form).getByRole('group', { name: 'Kostenzeile 1' });
  type('Konto / Bezeichnung', 'Hausmeister', line);
  type('Verteilerschlüssel', 'MEA', line);
  type('Gesamtbetrag', '12.000,00', line);
  type('Anteil der Wohnung', '150,60', line);
  for (const [label, value] of [
    ['Zwischensumme umlagefähig', '150,60'],
    ['Zwischensumme nicht umlagefähig', '0'],
    ['Gesamtkosten der Wohnung', '150,60'],
    ['Hausgeld angefordert', '120'],
    ['Hausgeld bezahlt', '120'],
    ['Abrechnungsspitze', '-30,60'],
  ] as const)
    type(label, value, form);
};

const CREATED_BODY = {
  financialYear: 2026,
  periodFrom: '2026-01-01',
  periodUntil: '2026-12-31',
  costLines: [{ position: 1, account: 'Hausmeister', group: 'RECOVERABLE', allocationKey: 'MEA', totalAmount: eur('12000.00'), unitShare: eur('150.60') }],
  recoverableSubtotal: eur('150.60'),
  nonRecoverableSubtotal: eur('0.00'),
  totalCosts: eur('150.60'),
  hausgeldRequested: eur('120.00'),
  hausgeldPaid: eur('120.00'),
  settlementPeak: eur('-30.60'),
};

describe('„Jahresabrechnung erfassen“ (rule 7, tests 6 and 9)', () => {
  it('the whole content, nothing before „Ja“, one key per intent; a negative Abrechnungsspitze sent signed; the page of the draft opens', async () => {
    const created = statement({ settlementPeak: eur('-30.60') });
    const { calls } = await tab([], { [CREATE]: [() => json(201, created)], [one(STATEMENT)]: many(created, 8, { etag: '"4"' }) });
    click('Jahresabrechnung erfassen');
    const form = screen.getByRole('form', { name: 'Jahresabrechnung erfassen' });
    fillCreate(form);
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Jahresabrechnung jetzt als Entwurf erfassen?' });
    expect(plain(question.textContent)).toContain('Abrechnungsspitze: -30,60 € (Guthaben)');
    expect(plain(question.textContent)).toContain('Einordnung wie im Vorjahr, sonst wie gedruckt');
    expect(writes(calls)).toEqual([]);
    click('Ja, erfassen');
    await settle();
    await settle();
    expect(sent(calls, CREATE)).toEqual([{ ifMatch: null, key: 'key-1', body: CREATED_BODY }]);
    expect(window.location.pathname).toBe(wegEntryPath(REALM_A, WEG, 'jahresabrechnung', STATEMENT));
    await screen.findByRole('region', { name: /^Jahresabrechnung 2026/ });
  });

  it('„Erneut senden“ after an unclear answer reuses the key; a field error is named at its field', async () => {
    const { calls } = await tab([], {
      [CREATE]: [
        () => json(503, { error: { code: 'UNAVAILABLE', message: 'x' } }),
        () => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'periodFrom', code: 'OUT_OF_RANGE' }] }),
      ],
    });
    click('Jahresabrechnung erfassen');
    fillCreate(screen.getByRole('form', { name: 'Jahresabrechnung erfassen' }));
    click('Angaben prüfen');
    click('Ja, erfassen');
    await settle();
    await settle();
    click('Erneut senden');
    await settle();
    await settle();
    expect(sent(calls, CREATE).map((s) => s.key)).toEqual(['key-1', 'key-1']);
    expect(screen.getByText('Keine Jahresabrechnung erfasst. Der Zeitraum liegt nicht im Wirtschaftsjahr.')).toBeTruthy();
    expect(screen.getAllByText('Vom Server abgelehnt: bitte die Angaben prüfen.')).toHaveLength(1);
  });
});

describe('„Zeilen aus dem Vorjahr übernehmen“ (decided question 6, test 6)', () => {
  const previous = statement({
    statementId: STATEMENT_PREV,
    financialYear: 2025,
    periodFrom: '2025-01-01',
    periodUntil: '2025-12-31',
    status: 'CONFIRMED',
    costLines: LINES,
  });

  it('copies accounts, keys, groups and classifications of the Vorjahr’s CONFIRMED statement, no amounts; each line names „wie im Vorjahr“ and is sent without a classification', async () => {
    const { calls } = await tab([previous, statement({ statementId: STATEMENT_2, financialYear: 2025, status: 'VOID' })], {
      [one(STATEMENT_PREV)]: many(previous),
      [CREATE]: [() => json(201, statement())],
      [one(STATEMENT)]: many(statement(), 8, { etag: '"4"' }),
    });
    click('Jahresabrechnung erfassen');
    const form = screen.getByRole('form', { name: 'Jahresabrechnung erfassen' });
    click('Zeilen aus dem Vorjahr übernehmen');
    expect(within(form).getByRole('status').textContent).toBe('Zuerst das Wirtschaftsjahr angeben.');
    type('Wirtschaftsjahr', '2027', form);
    click('Zeilen aus dem Vorjahr übernehmen');
    expect(within(form).getByRole('status').textContent).toBe('Für 2026 gibt es keine bestätigte Jahresabrechnung dieser Mitgliedschaft.');
    type('Wirtschaftsjahr', '2026', form);
    click('Zeilen aus dem Vorjahr übernehmen');
    await settle();
    expect(callsOf(calls, one(STATEMENT_PREV))).toHaveLength(1);
    expect(within(form).getByRole('status').textContent).toBe('3 Zeilen aus 2025 übernommen, ohne Beträge. Bitte die Beträge eintragen.');
    const lines = [1, 2, 3].map((n) => within(form).getByRole('group', { name: `Kostenzeile ${n}` }));
    const value = (label: string, scope: HTMLElement) => within(scope).getByLabelText<HTMLInputElement>(label).value;
    expect(lines.map((line) => [value('Konto / Bezeichnung', line), value('Verteilerschlüssel', line), value('Gruppe (gedruckt)', line)])).toEqual([
      ['Hausmeister', 'MEA', 'RECOVERABLE'],
      ['Gutschrift Versicherung', 'MEA', 'NON_RECOVERABLE'],
      ['Verwaltung', 'Einheiten', 'NON_RECOVERABLE'],
    ]);
    for (const line of lines) {
      expect(value('Gesamtbetrag', line)).toBe('');
      expect(value('Anteil der Wohnung', line)).toBe('');
      expect(value('Gesamt (Menge, optional)', line)).toBe('');
      expect(within(line).getByText('Quelle: wie im Vorjahr')).toBeTruthy();
    }
    // A changed account is no longer the Vorjahr's line; an explicit choice is the user's.
    type('Konto / Bezeichnung', 'Hausmeister neu', lines[0] ?? form);
    expect(within(lines[0] ?? form).queryByText('Quelle: wie im Vorjahr')).toBeNull();
    type('Konto / Bezeichnung', 'Hausmeister', lines[0] ?? form);
    fireEvent.change(within(lines[2] ?? form).getByLabelText('Einordnung'), { target: { value: 'RESERVE' } });
    expect(within(lines[2] ?? form).getByText('Quelle: von Ihnen')).toBeTruthy();
    type('Zeitraum von', '2026-01-01', form);
    type('Zeitraum bis', '2026-12-31', form);
    lines.forEach((line, i) => {
      type('Gesamtbetrag', ['12.000,00', '-800', '2.400,00'][i] ?? '', line);
      type('Anteil der Wohnung', ['150,60', '-10,04', '300'][i] ?? '', line);
    });
    for (const label of [
      'Zwischensumme umlagefähig',
      'Zwischensumme nicht umlagefähig',
      'Gesamtkosten der Wohnung',
      'Hausgeld angefordert',
      'Hausgeld bezahlt',
      'Abrechnungsspitze',
    ])
      type(label, '1', form);
    click('Angaben prüfen');
    click('Ja, erfassen');
    await settle();
    const body = sent(calls, CREATE)[0]?.body as { costLines: Record<string, unknown>[] };
    expect(body.costLines.map((line) => [line['account'], line['classification']])).toEqual([
      ['Hausmeister', undefined],
      ['Gutschrift Versicherung', undefined],
      ['Verwaltung', 'RESERVE'],
    ]);
    expect(body.costLines[1]).toEqual({
      position: 2,
      account: 'Gutschrift Versicherung',
      group: 'NON_RECOVERABLE',
      allocationKey: 'MEA',
      totalAmount: eur('-800.00'),
      unitShare: eur('-10.04'),
    });
  });
});

describe('„Entwurf bearbeiten“, „Bestätigen“, „Ungültig setzen“ (rule 7, test 9, mutations 1 and 9)', () => {
  const draft = statement({ costLines: LINES, flags: [{ code: 'SETTLEMENT_DIFFERS', details: { derived: eur('30.56'), printed: eur('30.60') } }] });

  it('the edit sends the whole content with PUT and If-Match; a USER line keeps its classification, a resolved one is sent without; 412 keeps the draft', async () => {
    const { calls } = await detail(draft, { [put(STATEMENT)]: [() => envelope(412, 'PRECONDITION_FAILED'), () => json(200, statement({ version: 5 }))] });
    click('Entwurf bearbeiten');
    const form = screen.getByRole('form', { name: 'Entwurf bearbeiten' });
    type('Notizen (optional)', 'Testnotiz', form);
    click('Angaben prüfen');
    expect(writes(calls)).toEqual([]);
    click('Ja, speichern');
    await settle();
    await settle();
    expect(screen.getByRole('button', { name: 'Aktuellen Stand laden' })).toBeTruthy();
    expect(within(screen.getByRole('form', { name: 'Entwurf bearbeiten' })).getByLabelText<HTMLTextAreaElement>('Notizen (optional)').value).toBe('Testnotiz');
    const [first] = sent(calls, put(STATEMENT));
    expect(first?.ifMatch).toBe('"4"');
    const body = first?.body as { costLines: Record<string, unknown>[]; notes: string; supersedes?: unknown };
    expect(body.notes).toBe('Testnotiz');
    expect(body.supersedes).toBeUndefined();
    expect(body.costLines.map((line) => line['classification'])).toEqual([undefined, 'RECOVERABLE', undefined]);
    expect(body.costLines[0]).toEqual({
      position: 1,
      account: 'Hausmeister',
      group: 'RECOVERABLE',
      allocationKey: 'MEA',
      allocationTotal: '10000',
      allocationShare: '125.5',
      totalAmount: eur('12000.00'),
      unitShare: eur('150.60'),
    });
  });

  it('„Bestätigen“ names the flags („Die Hinweise verhindern das Bestätigen nicht.“), sends an empty body with If-Match; the 200 no-op says „Bereits so erfasst.“', async () => {
    const { calls } = await detail(draft, { [cmd(STATEMENT, 'confirm')]: [() => json(200, draft)] });
    click('Bestätigen');
    const question = screen.getByRole('dialog', { name: 'Jahresabrechnung 2026 bestätigen?' });
    expect(
      within(question)
        .getAllByRole('listitem')
        .map((li) => plain(li.textContent)),
    ).toEqual(['Gesamtkosten minus angefordertes Hausgeld ergeben 30,56 €, gedruckt ist die Abrechnungsspitze 30,60 €. Der gedruckte Wert gilt.']);
    expect(question.textContent).toContain('Die Hinweise verhindern das Bestätigen nicht.');
    expect(within(question).queryByRole('checkbox')).toBeNull();
    expect(writes(calls)).toEqual([]);
    click('Ja, bestätigen');
    await settle();
    await settle();
    expect(sent(calls, cmd(STATEMENT, 'confirm'))).toEqual([{ ifMatch: '"4"', key: null, body: {} }]);
    expect(screen.getByText('Bereits so erfasst.')).toBeTruthy();
  });

  it('with a CONFIRMED statement of the same year: „ersetzt die bestätigte Abrechnung vom {Datum}“ writes supersedes (PUT, If-Match), then confirms with the new version', async () => {
    const other = statement({ statementId: STATEMENT_2, status: 'CONFIRMED', confirmedAt: '2027-03-01T10:00:00.000Z' });
    const { calls } = await detail(
      draft,
      {
        [put(STATEMENT)]: [() => json(200, statement({ costLines: LINES, supersedes: STATEMENT_2, version: 5 }))],
        [cmd(STATEMENT, 'confirm')]: [() => json(200, statement({ status: 'CONFIRMED', version: 6 }))],
        [`GET /api/v1/weg-annual-statements/${STATEMENT}/comparison`]: many({}),
      },
      [draft, other],
    );
    click('Bestätigen');
    const question = screen.getByRole('dialog', { name: 'Jahresabrechnung 2026 bestätigen?' });
    fireEvent.click(within(question).getByRole('checkbox', { name: 'ersetzt die bestätigte Abrechnung vom 01.03.2027' }));
    click('Ja, bestätigen');
    await settle();
    await settle();
    const [replace] = sent(calls, put(STATEMENT));
    expect(replace?.ifMatch).toBe('"4"');
    expect((replace?.body as { supersedes: string }).supersedes).toBe(STATEMENT_2);
    expect(sent(calls, cmd(STATEMENT, 'confirm'))).toEqual([{ ifMatch: '"5"', key: null, body: {} }]);
    expect(writes(calls).map((call) => call.method)).toEqual(['PUT', 'POST']);
  });

  it('without the choice the confirm goes alone; STATEMENT_EXISTS links the other statement and offers the choice', async () => {
    const { calls } = await detail(draft, {
      [cmd(STATEMENT, 'confirm')]: [() => envelope(409, 'CONFLICT', { reason: 'STATEMENT_EXISTS', statementId: STATEMENT_2 })],
    });
    click('Bestätigen');
    click('Ja, bestätigen');
    await settle();
    await settle();
    expect(screen.getByText(/Für dieses Wirtschaftsjahr gibt es schon eine bestätigte Jahresabrechnung./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Bestätigte Jahresabrechnung 2026 ansehen' }).getAttribute('href')).toBe(
      `${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', STATEMENT_2)}?mitgliedschaft=${MEMBERSHIP}`,
    );
    click('Bestätigen');
    expect(screen.getByRole('checkbox', { name: `ersetzt die bestätigte Abrechnung ${STATEMENT_2.slice(0, 8)}` })).toBeTruthy();
    expect(callsOf(calls, put(STATEMENT))).toEqual([]);
  });

  it('„Ungültig setzen“ only on a DRAFT, the reason required (mutation 9), with If-Match', async () => {
    const { calls } = await detail(draft, { [cmd(STATEMENT, 'void')]: [() => json(200, statement({ status: 'VOID', version: 5 }))] });
    fireEvent.click(within(screen.getByRole('region', { name: /^Jahresabrechnung 2026/ })).getByRole('button', { name: 'Ungültig setzen' }));
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(screen.getByLabelText('Grund'), { target: { value: 'Doppelt erfasst' } });
    click('Weiter');
    click('Ja, ungültig setzen');
    await settle();
    expect(sent(calls, cmd(STATEMENT, 'void'))).toEqual([{ ifMatch: '"4"', key: null, body: { reason: 'Doppelt erfasst' } }]);
  });

  it('„Korrektur erfassen“ creates a new draft with the confirmed content and supersedes naming it', async () => {
    const confirmed = statement({ status: 'CONFIRMED', costLines: LINES, confirmedAt: '2027-03-01T10:00:00.000Z' });
    const { calls } = await detail(confirmed, {
      [`GET /api/v1/weg-annual-statements/${STATEMENT}/comparison`]: many({}),
      [CREATE]: [() => json(201, statement({ statementId: STATEMENT_2, supersedes: STATEMENT }))],
      [one(STATEMENT_2)]: many(statement({ statementId: STATEMENT_2, supersedes: STATEMENT })),
    });
    click('Korrektur erfassen');
    const form = screen.getByRole('form', { name: 'Korrektur erfassen' });
    expect(form.textContent).toContain(`ersetzt beim Bestätigen die bestätigte Abrechnung ${STATEMENT.slice(0, 8)}`);
    click('Angaben prüfen');
    click('Ja, erfassen');
    await settle();
    await settle();
    const [created] = sent(calls, CREATE);
    expect(created?.key).toBe('key-1');
    expect((created?.body as { supersedes: string; costLines: unknown[] }).supersedes).toBe(STATEMENT);
    expect((created?.body as { costLines: unknown[] }).costLines).toHaveLength(3);
    expect(window.location.pathname).toBe(wegEntryPath(REALM_A, WEG, 'jahresabrechnung', STATEMENT_2));
  });

  it('a flag naming bookings links them (mutation 10)', async () => {
    await detail(statement({ flags: [{ code: 'UNKNOWN_WITH_BOOKINGS', details: { transactionIds: [SPLIT_TX] } }] }));
    expect(screen.getByRole('link', { name: `Buchung ${SPLIT_TX.slice(0, 8)}` })).toBeTruthy();
  });
});
