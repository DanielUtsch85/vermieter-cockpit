// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { taxYearPath } from '../../routing';
import { loadTaxFixtures, PROPERTY, STATEMENT, STATEMENT_OLD, usePeriod, useStatement, view, YEAR, type TaxFixtures } from '../../taxes/fixtures.test-support';
import { REALM_A } from '../../transactions/fixtures.test-support';
import { settle } from '../financing/financing.test-support';
import { steuernArea } from './taxes.test-support';

/**
 * „Nutzung angeben“, „Ungültig setzen“ and „Angaben anzeigen“ (taxation.md §58ZA, VC-X-134 code PR 2, tests 8–11 and
 * 13; mutations 3, 4, 5 and 9) in jsdom over the real client: the body byte for byte, the key per intent, `If-Match` on
 * the void, the answers and the reads after them. Synthetic data only.
 */

const VIEW = `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`;
const LIST = `/api/v1/property-references/${PROPERTY}/use-statements`;
const VOID = `/api/v1/use-statements/${STATEMENT}/void`;
let f: TaxFixtures;

beforeAll(async () => {
  f = await loadTaxFixtures();
});
beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const repeat = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);
const RUNS = [
  { from: `${YEAR}-01-01`, until: `${YEAR}-06-30`, days: 181 },
  { from: `${YEAR}-07-01`, until: `${YEAR}-12-31`, days: 184 },
];
const NO_STATEMENT = { statementId: null, periods: [], uncovered: RUNS, ruleVersion: 'DE_REDUCED_RENT@1' };
const WITH_STATEMENT = { statementId: STATEMENT, periods: [usePeriod()], uncovered: [], ruleVersion: 'DE_REDUCED_RENT@1' };
const viewOf = (use: Record<string, unknown>) => view(f, { overrides: { use } });

async function show(routes: Record<string, (() => Response)[]>, use: Record<string, unknown> = NO_STATEMENT, views?: (() => Response)[]) {
  const area = steuernArea({ [`GET ${VIEW}`]: views ?? repeat(6, () => json(200, viewOf(use))), ...routes }, taxYearPath(REALM_A, PROPERTY, YEAR));
  await screen.findByRole('heading', { name: 'Nutzung im Jahr', level: 2 });
  await settle();
  return area;
}

const block = () => screen.getByRole('region', { name: 'Nutzung im Jahr' });
const form = () => screen.getByRole('region', { name: 'Nutzung angeben' });
const click = (name: string | RegExp, scope: HTMLElement = document.body) => fireEvent.click(within(scope).getByRole('button', { name }));
const period = (n: number) => within(form()).getByRole('group', { name: `Zeitraum ${n}` });
const type = (scope: HTMLElement, label: string, value: string) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const choose = (scope: HTMLElement, label: string) => fireEvent.click(within(scope).getByRole('radio', { name: label }));
const viewReads = (calls: readonly Call[]) => calls.filter((c) => c.method === 'GET' && new URL(c.url, 'https://x').pathname === VIEW).length;
const listReads = (calls: readonly Call[]) => calls.filter((c) => c.method === 'GET' && new URL(c.url, 'https://x').pathname === LIST);
const creates = (calls: readonly Call[]) => calls.filter((c) => c.method === 'POST' && new URL(c.url, 'https://x').pathname === LIST);
const voids = (calls: readonly Call[]) => calls.filter((c) => c.method === 'POST' && new URL(c.url, 'https://x').pathname === VOID);

const AGREED = 'Vereinbarte Warmmiete je Monat (Kaltmiete und Betriebskosten, die der Mieter zahlt)';
const AGREED_EVIDENCE = 'Beleg zur vereinbarten Miete (eine Angabe je Zeile, z. B. der Mietvertrag)';
const LOCAL = 'Ortsübliche Warmmiete je Monat (Kaltmiete und umlagefähige Betriebskosten)';
const LOCAL_EVIDENCE = 'Beleg zur ortsüblichen Miete (eine Angabe je Zeile: Quelle, Stand, Vergleichswohnungen)';
const FORECAST_EVIDENCE = 'Beleg zur Prognose (eine Angabe je Zeile, z. B. die Berechnung und wer sie erstellt hat)';

/** Period `n` as REDUCED_RENT with every input, an 18-digit agreed rent among them. */
function fillReduced(n: number) {
  const p = period(n);
  choose(p, 'verbilligt vermietet');
  type(p, AGREED, '123.456.789.012.345.678,90');
  type(p, AGREED_EVIDENCE, '  Mietvertrag vom 01.07.2025 (synthetisch)  \n\n Nachtrag 1 ');
  type(p, LOCAL, '1.000,00');
  choose(p, 'Mietspiegel');
  type(p, LOCAL_EVIDENCE, 'Mietspiegel Musterstadt 2025, Tabelle 3');
  choose(p, 'positiv');
  type(p, FORECAST_EVIDENCE, 'Prognoserechnung (synthetisch)');
}

const REDUCED_BODY = {
  from: `${YEAR}-01-01`,
  until: `${YEAR}-06-30`,
  use: 'REDUCED_RENT',
  agreedRent: { amount: '123456789012345678.90', currency: 'EUR' },
  agreedRentEvidence: ['Mietvertrag vom 01.07.2025 (synthetisch)', 'Nachtrag 1'],
  localRent: { amount: '1000.00', currency: 'EUR' },
  localRentBasis: 'MIETSPIEGEL',
  localRentEvidence: ['Mietspiegel Musterstadt 2025, Tabelle 3'],
  forecast: 'POSITIVE',
  forecastEvidence: ['Prognoserechnung (synthetisch)'],
};

describe('the form „Nutzung angeben“ (test 8; mutations 3 and 9)', () => {
  it('prefilled from `uncovered`, nothing chosen; the REDUCED_RENT inputs only on that use, never sent on another; the body byte for byte', async () => {
    const { calls } = await show({ [`POST ${LIST}`]: [() => json(201, useStatement(f))] });
    expect(within(block()).getByText(`Für ${YEAR} gibt es noch keine Angabe zur Nutzung.`)).toBeTruthy();
    click('Nutzung angeben', block());
    expect(within(period(1)).getByLabelText<HTMLInputElement>('von').value).toBe(`${YEAR}-01-01`);
    expect(within(period(1)).getByLabelText<HTMLInputElement>('bis').value).toBe(`${YEAR}-06-30`);
    expect(within(period(2)).getByLabelText<HTMLInputElement>('von').value).toBe(`${YEAR}-07-01`);
    for (const radio of within(form()).getAllByRole<HTMLInputElement>('radio')) expect(radio.checked).toBe(false);
    expect(within(form()).queryByLabelText(AGREED)).toBeNull();
    fillReduced(1);
    expect(within(period(1)).getByText(/^DE rechnet aus den beiden Warmmieten das Verhältnis und die Stufe;/)).toBeTruthy();
    // Period 2: REDUCED_RENT with a rent typed, then back to FULL_RENT; nothing of it is sent.
    choose(period(2), 'verbilligt vermietet');
    type(period(2), AGREED, '999,00');
    choose(period(2), 'voll vermietet');
    expect(within(period(2)).queryByLabelText(AGREED)).toBeNull();
    expect(within(form()).getByText(/^Die Angabe gilt für das ganze Objekt\. Nutzt nur ein Eigentümer/)).toBeTruthy();
    click('Weiter', form());
    const ask = within(form()).getByRole('dialog', { name: `Nutzung für ${YEAR} angeben?` });
    expect(ask.textContent?.replace(/\u00a0/g, ' ')).toContain(
      `Zeitraum 1: 01.01.${YEAR} bis 30.06.${YEAR}, verbilligt vermietet, vereinbarte Warmmiete 123.456.789.012.345.678,90 €, ortsübliche Warmmiete 1.000,00 €, Grundlage der ortsüblichen Miete: Mietspiegel, Totalüberschussprognose (Ihre Angabe): positiv`,
    );
    expect(ask.textContent).toContain(`Zeitraum 2: 01.07.${YEAR} bis 31.12.${YEAR}, voll vermietet`);
    expect(ask.textContent).toContain(
      'Die Angabe ist danach fest. Stimmt sie nicht, setzen Sie sie ungültig und geben die Nutzung neu an; die ungültige Angabe bleibt sichtbar.',
    );
    expect(ask.textContent).not.toMatch(/Verhältnis|Stufe laut/);
    click('Ja, Nutzung angeben', form());
    await waitFor(() => expect(creates(calls)).toHaveLength(1));
    expect(creates(calls)[0]?.body).toBe(
      JSON.stringify({ year: YEAR, periods: [REDUCED_BODY, { from: `${YEAR}-07-01`, until: `${YEAR}-12-31`, use: 'FULL_RENT' }] }),
    );
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Nutzung angeben' })).toBeNull());
  });

  it('switching back and forth keeps the hidden inputs out of the body; a forecast „keine Angabe“ is left out; a note is sent trimmed', async () => {
    const { calls } = await show({ [`POST ${LIST}`]: [() => json(201, useStatement(f))] }, { ...NO_STATEMENT, uncovered: [RUNS[0]] });
    click('Nutzung angeben', block());
    fillReduced(1);
    choose(period(1), 'keine Angabe');
    choose(period(1), 'leer stehend');
    choose(period(1), 'verbilligt vermietet');
    choose(period(1), 'voll vermietet');
    type(form(), 'Notiz (optional)', '  Synthetische Notiz  ');
    click('Weiter', form());
    click('Ja, Nutzung angeben', form());
    await waitFor(() => expect(creates(calls)).toHaveLength(1));
    expect(creates(calls)[0]?.body).toBe(
      JSON.stringify({ year: YEAR, periods: [{ from: `${YEAR}-01-01`, until: `${YEAR}-06-30`, use: 'FULL_RENT' }], notes: 'Synthetische Notiz' }),
    );
  });

  it('each problem of the form before „Weiter“ (T54), nothing sent; 1 to 12 periods', async () => {
    const { calls } = await show({}, { ...NO_STATEMENT, uncovered: [] });
    click('Nutzung angeben', block());
    expect(within(form()).getAllByRole('group', { name: /^Zeitraum \d+$/ })).toHaveLength(1);
    expect(within(form()).queryByRole('button', { name: 'Zeitraum entfernen' })).toBeNull();
    click('Weiter', form());
    const problems = () => [...within(form()).getByRole('alert').querySelectorAll('li')].map((li) => li.textContent);
    expect(problems()).toEqual(['Zeitraum 1: bitte die Nutzung wählen.', 'Zeitraum 1: bitte „von“ und „bis“ angeben.']);
    expect(within(period(1)).getByLabelText('von').getAttribute('aria-invalid')).toBe('true');
    type(period(1), 'von', `${YEAR}-01-01`);
    type(period(1), 'bis', `${YEAR}-12-31`);
    choose(period(1), 'verbilligt vermietet');
    type(period(1), AGREED, '1234.56');
    choose(period(1), 'positiv');
    expect(problems()).toEqual([
      'Zeitraum 1: Betrag im Format 1.234,56 angeben.',
      'Zeitraum 1: bitte die Grundlage der ortsüblichen Miete wählen.',
      'Zeitraum 1: mindestens ein Beleg je Miete.',
      'Zeitraum 1: zur Prognose gehört ein Beleg.',
    ]);
    type(period(1), AGREED, '500,00');
    type(period(1), LOCAL, '700,00');
    choose(period(1), 'Gutachten');
    type(period(1), AGREED_EVIDENCE, Array.from({ length: 11 }, (_, i) => `Beleg ${i + 1}`).join('\n'));
    type(period(1), LOCAL_EVIDENCE, 'x'.repeat(501));
    type(period(1), FORECAST_EVIDENCE, 'Rechnung');
    expect(problems()).toEqual(['Beleg: höchstens 10 Angaben mit je höchstens 500 Zeichen.']);
    for (let i = 1; i < 12; i += 1) click('Zeitraum hinzufügen', form());
    expect(within(form()).getAllByRole('group', { name: /^Zeitraum \d+$/ })).toHaveLength(12);
    expect(within(form()).queryByRole('button', { name: 'Zeitraum hinzufügen' })).toBeNull();
    click('Zeitraum entfernen', period(12));
    expect(within(form()).getAllByRole('group', { name: /^Zeitraum \d+$/ })).toHaveLength(11);
    click('Weiter', form());
    expect(within(form()).queryByRole('dialog')).toBeNull();
    expect(creates(calls)).toHaveLength(0);
  });

  it('more than 12 runs prefilled: „Höchstens 12 Zeiträume.“', async () => {
    const runs = Array.from({ length: 13 }, (_, i) => ({
      from: `${YEAR}-${String(i < 9 ? i + 1 : 12).padStart(2, '0')}-0${i < 9 ? 1 : i - 7}`,
      until: `${YEAR}-12-31`,
      days: 1,
    }));
    await show({}, { ...NO_STATEMENT, uncovered: runs });
    click('Nutzung angeben', block());
    for (let n = 1; n <= 13; n += 1) choose(period(n), 'leer stehend');
    click('Weiter', form());
    expect(within(form()).getByRole('alert').textContent).toContain('Höchstens 12 Zeiträume.');
  });
});

describe('sending (test 9; mutation 4)', () => {
  it('one request per double click, an Idempotency-Key and no If-Match; „Erneut senden“ with the same key and body; a changed body a new key', async () => {
    const { calls } = await show({
      [`POST ${LIST}`]: [
        () => envelope(503, 'SERVICE_UNAVAILABLE'),
        () => envelope(503, 'SERVICE_UNAVAILABLE'),
        () => json(201, useStatement(f), { 'Idempotent-Replayed': 'true' }),
      ],
      [`GET ${LIST}`]: repeat(4, () => json(200, { items: [] })),
    });
    click('Angaben anzeigen', block());
    await waitFor(() => expect(listReads(calls)).toHaveLength(1));
    click('Nutzung angeben', block());
    choose(period(1), 'voll vermietet');
    choose(period(2), 'leer stehend');
    click('Weiter', form());
    const yes = within(form()).getByRole('button', { name: 'Ja, Nutzung angeben' });
    fireEvent.click(yes);
    fireEvent.click(yes);
    click('Erneut senden', await within(form()).findByRole('alert'));
    await waitFor(() => expect(creates(calls)).toHaveLength(2));
    await within(form()).findByRole('button', { name: 'Erneut senden' });
    choose(period(2), 'voll vermietet');
    expect(within(form()).queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    click('Weiter', form());
    click('Ja, Nutzung angeben', form());
    await waitFor(() => expect(creates(calls)).toHaveLength(3));
    const sent = creates(calls);
    const keys = sent.map((c) => c.headers.get('idempotency-key'));
    expect(keys[0]).toMatch(/\S/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(sent[1]?.body).toBe(sent[0]?.body);
    expect(sent[2]?.body).not.toBe(sent[0]?.body);
    for (const call of sent) expect(call.headers.get('if-match')).toBeNull();
    // After every answer (two refusals, the replayed 201) the view and the open list are read again; the form closes.
    await waitFor(() => expect(viewReads(calls)).toBe(4));
    await waitFor(() => expect(listReads(calls)).toHaveLength(4));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Nutzung angeben' })).toBeNull());
  });
});

describe('the answers (test 10)', () => {
  async function refused(answer: () => Response, use: Record<string, unknown> = NO_STATEMENT) {
    const area = await show({ [`POST ${LIST}`]: [answer] }, use);
    click('Nutzung angeben', block());
    choose(period(1), 'voll vermietet');
    choose(period(2), 'leer stehend');
    click('Weiter', form());
    click('Ja, Nutzung angeben', form());
    await within(form()).findByRole('alert');
    await settle();
    return area;
  }
  const alertText = () => (within(form()).getByRole('alert').textContent ?? '').replace(/\u00a0/g, ' ');

  it('409 USE_STATEMENT_EXISTS: T70, the view read again, the draft kept; 409 without a reason the existing text', async () => {
    const { calls } = await refused(() => envelope(409, 'CONFLICT', { reason: 'USE_STATEMENT_EXISTS', statementId: STATEMENT }));
    expect(alertText()).toContain(
      'Nutzung nicht angegeben. Für dieses Jahr gibt es inzwischen eine Angabe zur Nutzung. Die Sicht wurde neu geladen; Ihre Angaben sind erhalten. Wollen Sie die Angabe ersetzen, setzen Sie sie zuerst ungültig.',
    );
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    expect(within(period(2)).getByRole<HTMLInputElement>('radio', { name: 'leer stehend' }).checked).toBe(true);
    cleanup();
    await refused(() => envelope(409, 'CONFLICT'));
    expect(alertText()).toContain('Nutzung nicht angegeben: Derselbe Vorgang wurde schon mit anderen Angaben gesendet. Bitte die Sicht prüfen.');
  });

  it('each 422 with its period number (index + 1) and fields, bound to that period’s controls; an unknown code T78', async () => {
    const cases: [string, Record<string, unknown>, string, string][] = [
      ['PERIOD_OUTSIDE_YEAR', { index: 1, year: YEAR }, `Zeitraum 2 liegt nicht ganz im Jahr ${YEAR}.`, 'von'],
      [
        'PERIOD_ORDER',
        { index: 1 },
        'Zeitraum 2: „bis“ liegt vor „von“, oder der Zeitraum beginnt vor dem vorigen. Bitte die Zeiträume nach Datum ordnen.',
        'bis',
      ],
      ['PERIODS_OVERLAP', { index: 1 }, 'Zeitraum 2 überschneidet sich mit dem vorigen.', 'von'],
      [
        'REDUCED_RENT_INPUT_NOT_ALLOWED',
        { index: 1, fields: ['agreedRent'] },
        'Zeitraum 2: Mieten, Grundlage, Belege und Prognose gibt es nur bei „verbilligt vermietet“.',
        '',
      ],
    ];
    for (const [code, details, text, control] of cases) {
      await refused(() => envelope(422, code, details));
      expect(alertText()).toContain(`Nutzung nicht angegeben. ${text}`);
      expect(within(period(2)).getByText(text)).toBeTruthy();
      expect(within(period(1)).queryByText(text)).toBeNull();
      if (control !== '') expect(within(period(2)).getByLabelText(control).getAttribute('aria-invalid')).toBe('true');
      expect(within(period(1)).getByLabelText('von').getAttribute('aria-invalid')).toBe('false');
      cleanup();
    }
    await refused(() => envelope(422, 'NEUER_CODE', { index: 0 }));
    expect(alertText()).toContain('Nutzung nicht angegeben. Der Server hat die Angaben abgelehnt (NEUER_CODE).');
  });

  it('REDUCED_RENT_INPUT_MISSING and RENT_NOT_POSITIVE name their fields by the form’s words, bound to those controls', async () => {
    const sendReduced = async (answer: () => Response) => {
      await show({ [`POST ${LIST}`]: [answer] }, { ...NO_STATEMENT, uncovered: [RUNS[0]] });
      click('Nutzung angeben', block());
      fillReduced(1);
      click('Weiter', form());
      click('Ja, Nutzung angeben', form());
      await within(form()).findByRole('alert');
    };
    await sendReduced(() => envelope(422, 'RENT_NOT_POSITIVE', { index: 0, fields: ['agreedRent', 'localRent'] }));
    expect(alertText()).toContain('Nutzung nicht angegeben. Zeitraum 1: vereinbarte Warmmiete, ortsübliche Warmmiete muss über 0,00 € liegen.');
    expect(within(period(1)).getByLabelText(AGREED).getAttribute('aria-invalid')).toBe('true');
    expect(within(period(1)).getByLabelText(LOCAL).getAttribute('aria-invalid')).toBe('true');
    expect(within(period(1)).getByLabelText(AGREED_EVIDENCE).getAttribute('aria-invalid')).toBe('false');
    cleanup();
    await sendReduced(() => envelope(422, 'REDUCED_RENT_INPUT_MISSING', { index: 0, fields: ['localRentEvidence', 'localRentBasis'] }));
    expect(alertText()).toContain(
      'Nutzung nicht angegeben. Zeitraum 1 (verbilligt vermietet): es fehlen Beleg zur ortsüblichen Miete, Grundlage der ortsüblichen Miete.',
    );
    expect(within(period(1)).getByLabelText(LOCAL_EVIDENCE).getAttribute('aria-invalid')).toBe('true');
  });

  it('400 field errors bound to their controls by periods.{i}.…; 404 the existing text', async () => {
    await refused(() =>
      envelope(400, 'VALIDATION_FAILED', {
        fields: [
          { field: 'periods.1.from', code: 'INVALID_FORMAT' },
          { field: 'notes', code: 'TOO_LONG' },
        ],
      }),
    );
    expect(alertText()).toContain('Nutzung nicht angegeben: Der Server hat die Angaben abgelehnt. Die betroffenen Angaben sind genannt.');
    expect(within(period(2)).getByLabelText('von').getAttribute('aria-invalid')).toBe('true');
    expect(within(period(1)).getByLabelText('von').getAttribute('aria-invalid')).toBe('false');
    expect(within(period(2)).getByText(/^Vom Server abgelehnt:/)).toBeTruthy();
    expect(within(form()).getByLabelText('Notiz (optional)').getAttribute('aria-invalid')).toBe('true');
    cleanup();
    await refused(() => envelope(404, 'NOT_FOUND'));
    expect(alertText()).toContain('Nutzung nicht angegeben. Ein genannter Eintrag ist in diesem Bestand nicht vorhanden.');
  });
});

describe('„Ungültig setzen“ (test 11; mutation 5)', () => {
  const voided = () =>
    useStatement(f, { status: 'VOID', voidedAt: new Date('2026-03-10T09:00:00.000Z'), voidReason: 'Falsch erfasst (synthetisch)', version: 4 });

  it('reads the list for the version; a reason is required; If-Match with the version and no key; 200 reads again; „Neu angeben“ prefills', async () => {
    const reduced = useStatement(f, {
      version: 3,
      periods: [
        {
          from: `${YEAR}-01-01`,
          until: `${YEAR}-12-31`,
          use: 'REDUCED_RENT',
          agreedRent: f.money('600.00'),
          agreedRentEvidence: ['Mietvertrag (synthetisch)'],
          localRent: f.money('1000.00'),
          localRentBasis: 'GUTACHTEN',
          localRentEvidence: ['Gutachten (synthetisch)'],
          forecast: null,
          forecastEvidence: null,
        },
      ],
    });
    const { calls } = await show(
      {
        [`GET ${LIST}`]: repeat(3, () => json(200, { items: [reduced] })),
        [`POST ${VOID}`]: [() => json(200, { ...reduced, status: 'VOID', voidReason: 'Falsch erfasst', version: 4 })],
      },
      WITH_STATEMENT,
      [() => json(200, viewOf(WITH_STATEMENT)), ...repeat(4, () => json(200, viewOf(NO_STATEMENT)))],
    );
    expect(within(block()).getByText('Nicht änderbar: Angabe ungültig setzen und neu angeben.')).toBeTruthy();
    expect(within(block()).queryByRole('button', { name: 'Nutzung angeben' })).toBeNull();
    click('Ungültig setzen', block());
    await waitFor(() => expect(listReads(calls)).toHaveLength(1));
    expect(new URL(listReads(calls)[0]?.url ?? '', 'https://x').search).toBe(`?year=${YEAR}`);
    await settle();
    click('Weiter', block());
    expect(within(block()).getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    fireEvent.change(within(block()).getByLabelText('Grund (Pflicht)'), { target: { value: 'Falsch erfasst' } });
    click('Weiter', block());
    const ask = within(block()).getByRole('dialog', { name: 'Angabe zur Nutzung ungültig setzen?' });
    expect(ask.textContent).toContain(
      'Das Jahr hat danach keine Angabe zur Nutzung und bleibt vorläufig, bis Sie eine neue angeben. Die ungültige Angabe bleibt mit Ihrem Grund sichtbar.',
    );
    click('Ja, ungültig setzen', block());
    await waitFor(() => expect(voids(calls)).toHaveLength(1));
    const sent = voids(calls)[0];
    expect(sent?.headers.get('if-match')).toBe('"3"');
    expect(sent?.headers.get('idempotency-key')).toBeNull();
    expect(sent?.body).toBe(JSON.stringify({ reason: 'Falsch erfasst' }));
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    await within(block()).findByText(`Ohne Angabe: 01.01.${YEAR} bis 30.06.${YEAR} (181 Tage) – zu prüfen`);
    expect(within(block()).queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
    click('Neu angeben', block());
    expect(within(period(1)).getByRole<HTMLInputElement>('radio', { name: 'verbilligt vermietet' }).checked).toBe(true);
    expect(within(period(1)).getByLabelText<HTMLInputElement>(AGREED).value).toBe('600,00');
    expect(within(period(1)).getByLabelText<HTMLTextAreaElement>(LOCAL_EVIDENCE).value).toBe('Gutachten (synthetisch)');
    expect(within(period(1)).getByRole<HTMLInputElement>('radio', { name: 'Gutachten' }).checked).toBe(true);
    expect(creates(calls)).toHaveLength(0);
  });

  it('a statement already VOID: „Bereits so erfasst.“; 412: T84, the reason kept, the list and the view read again; 404', async () => {
    const valid = useStatement(f, { version: 3 });
    const { calls } = await show(
      {
        [`GET ${LIST}`]: repeat(4, () => json(200, { items: [valid] })),
        [`POST ${VOID}`]: [
          () => envelope(412, 'VERSION_CONFLICT', { expectedVersions: [3], currentVersion: 5 }),
          () => envelope(404, 'NOT_FOUND', { statementId: STATEMENT }),
        ],
      },
      WITH_STATEMENT,
    );
    click('Ungültig setzen', block());
    await waitFor(() => expect(listReads(calls)).toHaveLength(1));
    await settle();
    fireEvent.change(within(block()).getByLabelText('Grund (Pflicht)'), { target: { value: 'Doppelt' } });
    click('Weiter', block());
    click('Ja, ungültig setzen', block());
    await within(block()).findByText(
      'Die Angabe zur Nutzung wurde inzwischen geändert. Es wurde nichts gesendet; die Sicht wurde neu geladen, Ihre Angaben sind erhalten. Bitte prüfen und erneut senden.',
    );
    await waitFor(() => expect(viewReads(calls)).toBe(2));
    await waitFor(() => expect(listReads(calls)).toHaveLength(2));
    expect(within(block()).getByLabelText<HTMLTextAreaElement>('Grund (Pflicht)').value).toBe('Doppelt');
    // Never retried by itself: one request until the user sends again.
    expect(voids(calls)).toHaveLength(1);
    click('Weiter', block());
    click('Ja, ungültig setzen', block());
    await within(block()).findByText('Nicht ungültig gesetzt. Ein genannter Eintrag ist in diesem Bestand nicht vorhanden.');
    cleanup();
    const other = await show(
      { [`GET ${LIST}`]: repeat(3, () => json(200, { items: [valid] })), [`POST ${VOID}`]: [() => json(200, { ...voided(), statementId: STATEMENT })] },
      WITH_STATEMENT,
      [() => json(200, viewOf(WITH_STATEMENT)), ...repeat(4, () => json(200, viewOf(NO_STATEMENT)))],
    );
    click('Ungültig setzen', block());
    await waitFor(() => expect(listReads(other.calls)).toHaveLength(1));
    await settle();
    fireEvent.change(within(block()).getByLabelText('Grund (Pflicht)'), { target: { value: 'Auch falsch' } });
    click('Weiter', block());
    click('Ja, ungültig setzen', block());
    await within(block()).findByText('Bereits so erfasst.');
    expect(within(block()).queryByRole('button', { name: 'Neu angeben' })).toBeNull();
  });
});

describe('„Angaben anzeigen“ (test 13)', () => {
  it('the VALID statement’s evidence and note, „Frühere Angaben“ with „Ungültig seit …“ and the reason, as sent', async () => {
    const valid = useStatement(f, {
      notes: 'Notiz zur Angabe (synthetisch)',
      periods: [
        {
          from: `${YEAR}-01-01`,
          until: `${YEAR}-12-31`,
          use: 'REDUCED_RENT',
          agreedRent: f.money('600.00'),
          agreedRentEvidence: ['Mietvertrag (synthetisch)', 'Nachtrag (synthetisch)'],
          localRent: f.money('1000.00'),
          localRentBasis: 'VERGLEICHSWOHNUNGEN',
          localRentEvidence: ['Drei Vergleichswohnungen (synthetisch)'],
          forecast: 'NEGATIVE',
          forecastEvidence: ['Prognose (synthetisch)'],
        },
      ],
    });
    const old = useStatement(f, {
      id: STATEMENT_OLD,
      status: 'VOID',
      voidedAt: new Date('2026-01-20T23:30:00.000Z'),
      voidReason: 'Zeitraum falsch (synthetisch)',
      createdAt: new Date('2026-01-15T09:00:00.000Z'),
    });
    const { calls } = await show({ [`GET ${LIST}`]: [() => json(200, { items: [old, valid] })] }, WITH_STATEMENT);
    expect(listReads(calls)).toHaveLength(0);
    click('Angaben anzeigen', block());
    const inputs = await within(block()).findByRole('group', { name: 'Angaben' });
    const text = (inputs.textContent ?? '').replace(/\u00a0/g, ' ');
    expect(text).toContain(`Zeitraum 1: 01.01.${YEAR} bis 31.12.${YEAR} · verbilligt vermietet`);
    expect(text).toContain(`${AGREED_EVIDENCE}Mietvertrag (synthetisch)Nachtrag (synthetisch)`);
    expect(text).toContain(`${LOCAL_EVIDENCE}Drei Vergleichswohnungen (synthetisch)`);
    expect(text).toContain('Grundlage der ortsüblichen MieteVergleichswohnungen');
    expect(text).toContain('Totalüberschussprognose (Ihre Angabe): negativ');
    expect(text).toContain(`${FORECAST_EVIDENCE}Prognose (synthetisch)`);
    expect(text).toContain('Notiz (optional)Notiz zur Angabe (synthetisch)');
    const earlier = within(block()).getByRole('list', { name: 'Frühere Angaben' });
    // 2026-01-20T23:30Z is the 21st in Berlin.
    expect(earlier.textContent).toContain('Ungültig seit 21.01.2026: Zeitraum falsch (synthetisch)');
    expect(earlier.textContent).toContain(`Zeitraum 1: 01.01.${YEAR} bis 31.12.${YEAR} · voll vermietet`);
    expect(within(block()).getByRole('heading', { name: 'Frühere Angaben', level: 3 })).toBeTruthy();
  });
});
