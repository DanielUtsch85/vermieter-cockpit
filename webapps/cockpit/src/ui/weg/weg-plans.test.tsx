// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import type { WegEconomicPlanDto } from '../../api/wegs';
import { wegPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import { membership, MEMBERSHIP, plan, PLAN, PLAN_2, weg, WEG } from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * The tab „Wirtschaftsplan“ (VC-X-127 rules 6 and 10, edge cases 1 and 3; tests 5 and 9; mutations 1, 9 and 10). Synthetic
 * data only.
 */

const PLANS = `GET /api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`;
const CREATE = `POST /api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`;
const voidOf = (id: string) => `POST /api/v1/weg-economic-plans/${id}/void`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const many = (body: unknown, n = 6) => Array.from({ length: n }, () => () => json(200, body));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function tab(items: readonly WegEconomicPlanDto[], routes: Record<string, (() => Response)[]> = {}, startMonth = 7) {
  const area = wegArea(
    {
      [`GET /api/v1/wegs/${WEG}`]: many(weg({ financialYearStartMonth: startMonth })),
      [`GET /api/v1/wegs/${WEG}/memberships`]: many(page([membership({ validFrom: '2026-07-01' })])),
      [PLANS]: many(page(items)),
      ...routes,
    },
    wegPath(REALM_A, WEG, 'wirtschaftsplan'),
  );
  await screen.findByRole('region', { name: 'Wirtschaftsplan' });
  await settle();
  await settle();
  return area;
}

const FLAGGED = plan({
  financialYear: 2026,
  effectiveFrom: '2026-07-01',
  monthlyHausgeld: eur('301.00'),
  components: { recoverable: eur('201.23'), nonRecoverable: eur('99.77'), reserve: eur('50.00') },
  costLines: [{ position: 1, description: 'Hausmeister', allocationKey: 'MEA', totalAmount: eur('12000.00'), unitShare: eur('150.60'), group: 'RECOVERABLE' }],
  flags: [
    { code: 'NO_COST_GROUPS', details: {} },
    { code: 'LINES_DIFFER_FROM_GROUPS', details: { group: 'RECOVERABLE', lines: eur('150.60'), printed: eur('2400.00') } },
    { code: 'HAUSGELD_DIFFERS_FROM_PLAN', details: { annual: eur('3612.00'), planned: eur('3600.00') } },
    { code: 'RESERVE_DIFFERS_FROM_PLAN', details: { annual: eur('600.00'), planned: eur('650.00') } },
    { code: 'SOMETHING_NEW', details: {} },
  ],
});

describe('the plans (rule 6, test 5)', () => {
  it('the period written out (edge case 3); the derived components as the backend sends them with their source; every flag (mutation 10); no correction', async () => {
    await tab([FLAGGED]);
    const article = screen.getByRole('article', { name: 'Wirtschaftsjahr 2026 (01.07.2026–30.06.2027)' });
    const text = plain(article.textContent);
    expect(text).toContain('Wirtschaftsjahr2026: 01.07.2026–30.06.2027');
    expect(text).toContain('gilt ab01.07.2026');
    expect(text).toContain('Beschluss vom20.11.2025');
    expect(text).toContain('Hausgeld monatlich301,00 €');
    expect(text).toContain('davon umlagefähig201,23 €aus dem Wirtschaftsplan abgeleitet');
    expect(text).toContain('davon nicht umlagefähig99,77 €aus dem Wirtschaftsplan abgeleitet');
    expect(text).toContain('Rücklage monatlich50,00 €');
    expect(text).toContain('Einnahmen (Jahr)Keine Angabe');
    const lines = within(article).getByRole('table', { name: 'Kostenzeilen' });
    expect(plain(within(lines).getAllByRole('row')[1]?.textContent)).toBe('1HausmeisterMEA12.000,00 €150,60 €umlagefähig');
    expect(
      within(within(article).getByRole('list', { name: 'Hinweise zum Plan' }))
        .getAllByRole('listitem')
        .map((li) => plain(li.textContent)),
    ).toEqual([
      'Der Plan nennt keine Kostengruppen: das Hausgeld lässt sich nicht in umlagefähig und nicht umlagefähig teilen.',
      'Die Zeilen der Gruppe „umlagefähig“ ergeben 150,60 €, gedruckt sind 2.400,00 €. Der gedruckte Wert gilt.',
      'Das Hausgeld aufs Jahr (3.612,00 €) weicht vom Plan (3.600,00 €) ab. Der gedruckte Wert gilt; bitte prüfen.',
      'Die Rücklage aufs Jahr (600,00 €) weicht von der Zuführung laut Plan (650,00 €) ab. Der gedruckte Wert gilt; bitte prüfen.',
      'Hinweis SOMETHING_NEW',
    ]);
    expect(within(article).queryByRole('button', { name: 'Korrigieren' })).toBeNull();
    expect(within(article).getByRole('button', { name: 'Ungültig setzen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Löschen/ })).toBeNull();
  });

  it('by effectiveFrom; a VOID plan shows its reason and no command; the void sends the reason with the version as If-Match (mutations 1, 9)', async () => {
    const later = plan({ economicPlanId: PLAN_2, financialYear: 2026, effectiveFrom: '2027-01-01', version: 4 });
    const voided = plan({ financialYear: 2025, effectiveFrom: '2025-07-01', status: 'VOID', voidReason: 'Falsch erfasst' });
    const { calls } = await tab([later, voided], { [voidOf(PLAN_2)]: [() => json(200, { ...later, status: 'VOID', version: 5 })] });
    const articles = screen.getAllByRole('article');
    expect(articles.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Wirtschaftsjahr 2025 (01.07.2025–30.06.2026)',
      'Wirtschaftsjahr 2026 (01.07.2026–30.06.2027)',
    ]);
    const [first, second] = articles;
    if (first === undefined || second === undefined) throw new Error('two plans expected');
    expect(first.textContent).toContain('Grund: „Falsch erfasst“');
    expect(within(first).queryByRole('button')).toBeNull();
    fireEvent.click(within(second).getByRole('button', { name: 'Ungültig setzen' }));
    fireEvent.click(within(second).getByRole('button', { name: 'Weiter' }));
    expect(within(second).getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    fireEvent.change(within(second).getByLabelText('Grund'), { target: { value: 'Neuer Beschluss' } });
    fireEvent.click(within(second).getByRole('button', { name: 'Weiter' }));
    fireEvent.click(within(second).getByRole('button', { name: 'Ja, ungültig setzen' }));
    await settle();
    expect(sent(calls, voidOf(PLAN_2))).toEqual([{ ifMatch: '"4"', key: null, body: { reason: 'Neuer Beschluss' } }]);
  });
});

describe('„Wirtschaftsplan erfassen“ (rule 6, tests 5 and 9)', () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText('Wirtschaftsjahr'), { target: { value: '2026' } });
    fireEvent.change(screen.getByLabelText('gilt ab'), { target: { value: '2026-07-01' } });
    fireEvent.change(screen.getByLabelText('Beschluss vom (optional)'), { target: { value: '2026-05-20' } });
    fireEvent.change(screen.getByLabelText('Hausgeld monatlich'), { target: { value: '300,00' } });
    fireEvent.change(screen.getByLabelText('Rücklage monatlich'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Umlagefähige Kosten (Jahr, gedruckt)'), { target: { value: '2.400,00' } });
    fireEvent.change(screen.getByLabelText('Nicht umlagefähige Kosten (Jahr, gedruckt)'), { target: { value: '1.200,00' } });
  };

  it('the form says a plan is not changed; the body as sent with one key per intent; nothing creates a booking', async () => {
    const { calls } = await tab([], { [CREATE]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, plan())] });
    click('Wirtschaftsplan erfassen');
    expect(
      screen.getByText(
        'Ein Wirtschaftsplan wird nicht geändert: ungültig setzen und neu erfassen. Ein späterer Beschluss ist ein neuer Plan mit späterem Beginn.',
      ),
    ).toBeTruthy();
    click('Angaben prüfen');
    expect(screen.getByText('Bitte das monatliche Hausgeld angeben (0 ist erlaubt).')).toBeTruthy();
    fill();
    expect(screen.getByText('01.07.2026–30.06.2027')).toBeTruthy();
    click('Zeile hinzufügen');
    const line = screen.getByRole('group', { name: 'Kostenzeile 1' });
    fireEvent.change(within(line).getByLabelText('Bezeichnung'), { target: { value: 'Hausmeister' } });
    fireEvent.change(within(line).getByLabelText('Verteilerschlüssel'), { target: { value: 'MEA' } });
    fireEvent.change(within(line).getByLabelText('Gesamtbetrag'), { target: { value: '12.000,00' } });
    fireEvent.change(within(line).getByLabelText('Anteil der Wohnung'), { target: { value: '150,60' } });
    fireEvent.change(within(line).getByLabelText('Gruppe'), { target: { value: 'NON_RECOVERABLE' } });
    click('Angaben prüfen');
    const question = screen.getByRole('dialog', { name: 'Wirtschaftsplan jetzt erfassen?' });
    expect(plain(question.textContent)).toContain('Wirtschaftsjahr: 2026 (01.07.2026–30.06.2027)');
    expect(plain(question.textContent)).toContain('1. Hausmeister (MEA): 12.000,00 €, Anteil 150,60 €, nicht umlagefähig');
    expect(question.textContent).toContain('Es wird keine Buchung erzeugt.');
    expect(writes(calls)).toEqual([]);
    click('Ja, erfassen');
    await settle();
    click('Erneut senden');
    await settle();
    await settle();
    const body = {
      financialYear: 2026,
      effectiveFrom: '2026-07-01',
      resolutionDate: '2026-05-20',
      monthlyHausgeld: eur('300.00'),
      monthlyReserveContribution: eur('50.00'),
      recoverableCosts: eur('2400.00'),
      nonRecoverableCosts: eur('1200.00'),
      costLines: [
        { position: 1, description: 'Hausmeister', allocationKey: 'MEA', totalAmount: eur('12000.00'), unitShare: eur('150.60'), group: 'NON_RECOVERABLE' },
      ],
    };
    expect(sent(calls, CREATE)).toEqual([
      { ifMatch: null, key: 'key-1', body },
      { ifMatch: null, key: 'key-1', body },
    ]);
    expect(calls.filter((call) => call.url.includes('/transactions'))).toEqual([]);
  });

  it('PLAN_OUTSIDE_MEMBERSHIP with the dates; PLAN_EXISTS with a link; effectiveFrom OUT_OF_RANGE at „gilt ab“; neither Hausgeld nor Rücklage before sending', async () => {
    await tab([], {
      [CREATE]: [
        () => envelope(422, 'PLAN_OUTSIDE_MEMBERSHIP', { validFrom: '2026-07-01', validUntil: null }),
        () => envelope(409, 'CONFLICT', { reason: 'PLAN_EXISTS', economicPlanId: PLAN }),
        () => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'effectiveFrom', code: 'OUT_OF_RANGE' }] }),
      ],
    });
    click('Wirtschaftsplan erfassen');
    fill();
    fireEvent.change(screen.getByLabelText('Hausgeld monatlich'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Rücklage monatlich'), { target: { value: '0,00' } });
    click('Angaben prüfen');
    expect(screen.getByText('Hausgeld oder Rücklage muss größer als 0 sein.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.change(screen.getByLabelText('Hausgeld monatlich'), { target: { value: '300' } });
    const send = async () => {
      click('Angaben prüfen');
      click('Ja, erfassen');
      await settle();
      return screen.getByRole('alert');
    };
    expect((await send()).textContent).toContain('Kein Wirtschaftsplan erfasst. Der Plan liegt außerhalb der Mitgliedschaft (01.07.2026 bis offen).');
    const exists = await send();
    expect(exists.textContent).toContain('Für diese Mitgliedschaft gibt es schon einen gültigen Wirtschaftsplan mit demselben Beginn.');
    expect(
      within(exists)
        .getByRole('link', { name: `Bestehenden Wirtschaftsplan ${PLAN.slice(0, 8)} ansehen` })
        .getAttribute('href'),
    ).toBe(`${wegPath(REALM_A, WEG, 'wirtschaftsplan')}?mitgliedschaft=${MEMBERSHIP}`);
    expect((await send()).textContent).toContain('„Gilt ab“ liegt nicht im Wirtschaftsjahr.');
    expect(screen.getByLabelText('gilt ab').getAttribute('aria-invalid')).toBe('true');
  });

  it('a duplicate position is refused before sending; a VOID membership offers no create', async () => {
    const { calls } = await tab([]);
    click('Wirtschaftsplan erfassen');
    fill();
    click('Zeile hinzufügen');
    click('Zeile hinzufügen');
    for (const name of ['Kostenzeile 1', 'Kostenzeile 2']) {
      const line = screen.getByRole('group', { name });
      fireEvent.change(within(line).getByLabelText('Position'), { target: { value: '1' } });
      fireEvent.change(within(line).getByLabelText('Bezeichnung'), { target: { value: 'Zeile' } });
      fireEvent.change(within(line).getByLabelText('Verteilerschlüssel'), { target: { value: 'MEA' } });
      fireEvent.change(within(line).getByLabelText('Gesamtbetrag'), { target: { value: '10' } });
      fireEvent.change(within(line).getByLabelText('Anteil der Wohnung'), { target: { value: '1' } });
    }
    click('Angaben prüfen');
    expect(within(screen.getByRole('group', { name: 'Kostenzeile 2' })).getByText('Diese Position gibt es schon.')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    cleanup();
    wegArea(
      {
        [`GET /api/v1/wegs/${WEG}`]: many(weg()),
        [`GET /api/v1/wegs/${WEG}/memberships`]: many(page([membership({ status: 'VOID' })])),
        [PLANS]: many(page([])),
      },
      wegPath(REALM_A, WEG, 'wirtschaftsplan'),
    );
    await screen.findByRole('region', { name: 'Wirtschaftsplan' });
    await settle();
    expect(screen.queryByRole('button', { name: 'Wirtschaftsplan erfassen' })).toBeNull();
  });
});
