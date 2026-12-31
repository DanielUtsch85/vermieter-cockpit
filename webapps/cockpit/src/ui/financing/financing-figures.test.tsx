// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import {
  allocationSet,
  BOOKED_TX,
  LOAN,
  LOAN_OTHER,
  loan,
  payments,
  PROPERTY_2,
  remainingDebt,
  remainingDebtPerProperty,
  schedule,
  scheduleEntry,
  statement,
} from '../../financing/fixtures.test-support';
import { loanPath, transactionPath } from '../../routing';
import { page, property, PROPERTY, REALM_A, REALM_B } from '../../transactions/fixtures.test-support';
import { ChooseForm } from './figure-parts';
import { callsOf, financingArea } from './financing.test-support';

/**
 * The figures of step F2 (Issue #409; ui-guide.md §6.8; api-design.md §41.4, §41.6): the tab „Plan“, the remaining debt
 * on „Überblick“ and the tab „Zahlungen“, each exactly as the server answered (no local plan, no sum), with its source
 * named, every flag in full, `null` never as 0, the day and the year in the URL, and only the Loan asked for (§7.3).
 * „Bankbestätigungen“ is in financing-statements.test.tsx. Synthetic data only.
 */

const NBSP = '\u00a0';
const euro = (amount: string) => `${amount}${NBSP}€`;
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const SCHEDULE = `GET /api/v1/loans/${LOAN}/schedule`;
const DEBT = `GET /api/v1/loans/${LOAN}/remaining-debt`;
const PAYMENTS = `GET /api/v1/loans/${LOAN}/payments`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const PROPERTIES = 'GET /api/v1/property-references';
const urlOf = (calls: ReturnType<typeof financingArea>['calls'], route: string) => callsOf(calls, route).map((call) => call.url);
const PLAN_2027 = `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`;
const objects = () => json(200, page([property(), property({ propertyReferenceId: PROPERTY_2, displayName: 'Testhaus Wohnung 2' })]));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the tab „Plan“ (api-design.md §41.4)', () => {
  it('the plan as the server sent it: its source, the summary, the fixed-rate end as a planned value and every entry', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, schedule())] }, PLAN_2027);
    const plan = await screen.findByRole('region', { name: 'Tilgungsplan' });
    await within(plan).findByRole('table', { name: 'Planeinträge 2027, 2 Zahlungen' });
    expect(urlOf(calls, SCHEDULE)).toEqual([`/api/v1/loans/${LOAN}/schedule`]);
    expect(plan.textContent).toContain('Plan aus Konditionen');
    expect(plan.textContent).toContain('kein Bankauszug');
    const summary = within(plan).getByLabelText('Zusammenfassung des Plans').textContent ?? '';
    expect(summary).toContain('Getilgt: der Plan endet mit einer Restschuld von 0.');
    expect(summary).toContain(euro('11,12'));
    expect(summary).toContain(euro('1.000,00'));
    expect(summary).toContain('30.04.2027');
    expect(summary).toContain(`Planwert am 28.02.2027: ${euro('408,53')}`);
    expect(summary).toContain('Der Zins nach der Zinsbindung ist noch nicht bekannt');
    expect(summary).toContain('Noch keine gebuchte Zahlung: der Plan ist der Vertragsplan.');
    const rows = within(plan).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      `Nr. 1 · 31.01.2027${euro('1.000,00')}${euro('5,00')}${euro('295,00')}${euro('300,00')}${euro('705,00')}`,
      `Nr. 2 · 28.02.2027${euro('705,00')}${euro('3,53')}${euro('296,47')}${euro('300,00')}${euro('408,53')}`,
    ]);
  });

  it('every flag in full: the booked split of an entry and of the last rebasing with a link to the booking; an unknown code keeps its code', async () => {
    const flag = {
      code: 'BOOKED_SPLIT_DIFFERS_FROM_PLAN' as const,
      details: {
        transactionId: BOOKED_TX,
        booked: { interest: { amount: '6.00', currency: 'EUR' }, principal: { amount: '294.00', currency: 'EUR' } },
        planned: { interest: { amount: '5.00', currency: 'EUR' }, principal: { amount: '295.00', currency: 'EUR' } },
      },
    };
    const unknown = { code: 'PLAN_FROM_THE_FUTURE', details: {} } as unknown as typeof flag;
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SCHEDULE]: [
          () =>
            json(
              200,
              schedule({
                items: [scheduleEntry({ flags: [flag, unknown] }), scheduleEntry({ number: 2, paymentDate: '2027-02-28' })],
                rebasedOn: {
                  kind: 'INSTALMENT',
                  bookingDate: '2027-01-31',
                  entryNumber: 1,
                  actualBalance: { amount: '706.00', currency: 'EUR' },
                  transactionId: BOOKED_TX,
                  flags: [flag],
                },
              }),
            ),
        ],
      },
      PLAN_2027,
    );
    const flags = await screen.findByRole('list', { name: 'Hinweise zu Zahlung 1' });
    const items = within(flags).getAllByRole('listitem');
    expect(items[0]?.textContent).toContain(
      `Die gebuchte Aufteilung weicht vom Plan ab: gebucht Zinsen ${euro('6,00')}, Tilgung ${euro('294,00')}; geplant Zinsen ${euro('5,00')}, Tilgung ${euro('295,00')}.`,
    );
    expect(
      within(items[0] as HTMLElement)
        .getByRole('link', { name: 'Buchung öffnen' })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, BOOKED_TX));
    expect(items[1]?.textContent).toBe('Hinweis (unbekannt): Hinweis des Servers ohne deutsche Beschreibung (PLAN_FROM_THE_FUTURE).');
    expect(screen.queryByRole('list', { name: 'Hinweise zu Zahlung 2' })).toBeNull();
    const summary = screen.getByLabelText('Zusammenfassung des Plans');
    expect(summary.textContent).toContain(
      `Seit der Zahlung vom 31.01.2027 rechnet der Plan nach Eintrag 1 von der tatsächlichen Restschuld ${euro('706,00')} aus.`,
    );
    // Once only (Entscheidung des Projektinhabers, 2026-12-06): above a sentence with a link to the entry, the flag at the entry.
    expect(summary.textContent).toContain('Die gebuchte Aufteilung dieser Zahlung weicht vom Plan ab; der Hinweis steht bei Eintrag 1.');
    expect(summary.textContent).not.toContain('gebucht Zinsen');
    expect(within(summary).queryByRole('list', { name: 'Hinweise zur letzten Ausrichtung' })).toBeNull();
    expect(within(summary).getByRole('link', { name: 'Eintrag 1' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027#eintrag-1`);
    expect(screen.getAllByText(/gebucht Zinsen/)).toHaveLength(1);
  });

  it('NO_TERMS has no entries and leads to „Konditionen“; no fixed-rate end is said, not invented', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SCHEDULE]: [
          () =>
            json(
              200,
              schedule({
                items: [],
                summary: {
                  ...schedule().summary,
                  payments: 0,
                  firstPaymentDate: null,
                  lastPaymentDate: null,
                  endReason: 'NO_TERMS',
                  fixedRateEnd: null,
                  balanceDue: { amount: '250000.00', currency: 'EUR' },
                },
              }),
            ),
        ],
      },
      PLAN_2027,
    );
    expect(await screen.findByRole('link', { name: 'Konditionen erfassen' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Konditionen erfassen' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN, 'konditionen'));
    const summary = screen.getByLabelText('Zusammenfassung des Plans').textContent ?? '';
    expect(summary).toContain('Keine gültigen Konditionen: das Darlehen hat keinen Plan.');
    expect(summary).toContain('Restschuld nach ZinsbindungNicht verfügbar (kein Plan: keine gültigen Konditionen)');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Realm isolation: a plan of another Loan is refused; a Loan of another Realm shows no plan at all', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, schedule({ loanId: LOAN_OTHER }))] }, PLAN_2027);
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(callsOf(calls, SCHEDULE)).toHaveLength(1);
    cleanup();
    const other = financingArea({ [LOAN_GET]: [() => json(200, loan({ mreRealmId: REALM_B }))] }, loanPath(REALM_A, LOAN, 'plan'));
    expect(await screen.findByText('Antwort eines anderen Bestands')).toBeTruthy();
    expect(callsOf(other.calls, SCHEDULE)).toHaveLength(0);
  });
});

describe('the year of the tab „Plan“ (Entscheidung des Projektinhabers, 2026-12-06, zu #414 Frage 2)', () => {
  const threeYears = () =>
    json(
      200,
      schedule({
        items: [
          scheduleEntry(),
          scheduleEntry({ number: 2, paymentDate: '2027-12-31' }),
          scheduleEntry({ number: 3, paymentDate: '2028-01-31' }),
          scheduleEntry({ number: 4, paymentDate: '2030-01-31' }),
        ],
        summary: { ...schedule().summary, payments: 4, lastPaymentDate: '2030-01-31' },
      }),
    );
  const rowsOf = (year: string, count: string) =>
    within(screen.getByRole('table', { name: `Planeinträge ${year}, ${count}` }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent?.slice(0, 18));

  it('without a year the current year in Berlin (not UTC); Vorjahr and Folgejahr keep the year in the URL; the plan is read once, whole', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [threeYears] }, loanPath(REALM_A, LOAN, 'plan'));
    // financing.test-support.tsx: 31.12.2027 23:30 UTC is already 2028 in Berlin.
    await screen.findByRole('table', { name: 'Planeinträge 2028, 1 Zahlung' });
    expect(rowsOf('2028', '1 Zahlung')).toEqual(['Nr. 3 · 31.01.2028']);
    expect(screen.getByRole('heading', { level: 3, name: 'Zahlungen im Jahr 2028' })).toBeTruthy();
    const years = screen.getByRole('navigation', { name: 'Jahre des Plans' });
    expect(within(years).getByRole('link', { name: 'Vorjahr' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
    expect(within(years).getByRole('link', { name: 'Folgejahr' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'plan')}?jahr=2029`);
    fireEvent.click(within(years).getByRole('link', { name: 'Vorjahr' }));
    await screen.findByRole('table', { name: 'Planeinträge 2027, 2 Zahlungen' });
    expect(window.location.search).toBe('?jahr=2027');
    expect(rowsOf('2027', '2 Zahlungen')).toEqual(['Nr. 1 · 31.01.2027', 'Nr. 2 · 31.12.2027']);
    // The summary covers the whole plan whatever the year; the filter is the page's only.
    expect(screen.getByLabelText('Zusammenfassung des Plans').textContent).toContain('Zahlungen im Plan4');
    expect(urlOf(calls, SCHEDULE)).toEqual([`/api/v1/loans/${LOAN}/schedule`]);
  });

  it('a year without an entry says so and where the plan runs, with a way to its first year', async () => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [threeYears] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2029`);
    expect(await screen.findByText('Im Jahr 2029 ist keine Zahlung geplant; der Plan läuft vom 31.01.2027 bis zum 31.01.2030.', { exact: false })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('link', { name: 'Zum ersten Planjahr' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
  });

  it('a jahr that is no year is named, and the current year is shown', async () => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [threeYears] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=20x8`);
    expect(await screen.findByText('„20x8“ ist kein Jahr; gezeigt wird das laufende Jahr 2028.')).toBeTruthy();
    expect(rowsOf('2028', '1 Zahlung')).toEqual(['Nr. 3 · 31.01.2028']);
  });
});

describe('„Restschuld“ on „Überblick“ (api-design.md §41.6)', () => {
  it('actual, planned and difference as sent, each with its source; per property only because the Loan has a valid set', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [objects],
        [DEBT]: [
          () =>
            json(200, remainingDebt({ latestStatement: statement(), fixedRateEnd: { date: '2027-02-28', balance: { amount: '408.53', currency: 'EUR' } } })),
          () => json(200, remainingDebtPerProperty()),
        ],
      },
      loanPath(REALM_A, LOAN),
    );
    const figures = await screen.findByLabelText('Restschuld am 15.03.2027');
    const text = figures.textContent ?? '';
    expect(text).toContain(`Restschuld (Ist)${euro('408,53')}Aus bestätigten Buchungen`);
    expect(text).toContain(`Restschuld (Plan)${euro('408,53')}Plan aus Konditionen, ab der letzten gebuchten Zahlung`);
    expect(text).toContain(`Abweichung${euro('0,00')}`);
    expect(text).toContain(`${euro('1.000,00')}, getilgt bis zum Stichtag ${euro('591,47')}`);
    expect(text).toContain('Geschuldet ab 01.01.2027');
    expect(text).toContain(`28.02.2027: ${euro('410,00')} (Jahreskontoauszug 2027 (synthetisch)); Abweichung zur Ist-Restschuld ${euro('1,47')}`);
    expect(text).toContain(`Planwert am 28.02.2027: ${euro('408,53')}`);
    const table = await screen.findByRole('table', { name: 'Restschuld je Objekt am 15.03.2027' });
    await waitFor(() => expect(table.textContent).toContain('Testhaus Wohnung 2'));
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      `Testhaus Wohnung 12/3${euro('272,35')}${euro('272,35')}${euro('0,00')}`,
      `Testhaus Wohnung 21/3${euro('136,18')}${euro('136,18')}${euro('0,00')}`,
    ]);
    expect(urlOf(calls, DEBT)).toEqual([`/api/v1/loans/${LOAN}/remaining-debt`, `/api/v1/loans/${LOAN}/remaining-debt?perProperty=true`]);
  });

  it('planned null is „Nicht verfügbar“, never 0; a negative actual and difference keep their sign', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [DEBT]: [
          () =>
            json(
              200,
              remainingDebt({
                actual: { amount: '-12.50', currency: 'EUR' },
                planned: null,
                difference: null,
                plannedAsContracted: null,
                differenceAsContracted: null,
                planEndReason: 'NO_TERMS',
              }),
            ),
        ],
      },
      loanPath(REALM_A, LOAN),
    );
    const text = (await screen.findByLabelText('Restschuld am 15.03.2027')).textContent ?? '';
    expect(text).toContain(`Restschuld (Ist)${euro('-12,50')}`);
    expect(text).toContain('Restschuld (Plan)Nicht verfügbar (kein Plan: keine gültigen Konditionen)');
    expect(text).toContain('AbweichungNicht verfügbar (kein Plan: keine gültigen Konditionen)');
    expect(text).toContain('Restschuld laut VertragsplanNicht verfügbar');
    expect(text).not.toContain(`Restschuld (Plan)${euro('0,00')}`);
  });

  it('the day goes into the URL and the request; „Heute zeigen“ drops it; without a valid set no per-property request', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet({ status: 'VOID' })] })],
        [PROPERTIES]: [objects],
        [DEBT]: [() => json(200, remainingDebt()), () => json(200, remainingDebt({ asOf: '2027-01-31' }))],
      },
      loanPath(REALM_A, LOAN),
    );
    await screen.findByLabelText('Restschuld am 15.03.2027');
    expect(screen.getByLabelText<HTMLInputElement>('Stichtag').value).toBe('2027-03-15');
    expect(screen.getByText('Das Darlehen ist keinem Objekt zugeordnet; Beträge je Objekt gibt es erst mit einer Zuordnung.', { exact: false })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Stichtag'), { target: { value: '2027-01-31' } });
    expect(urlOf(calls, DEBT)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    await screen.findByLabelText('Restschuld am 31.01.2027');
    expect(window.location.search).toBe('?stichtag=2027-01-31');
    expect(urlOf(calls, DEBT)).toEqual([`/api/v1/loans/${LOAN}/remaining-debt`, `/api/v1/loans/${LOAN}/remaining-debt?asOf=2027-01-31`]);
    expect(screen.getByRole('link', { name: 'Heute zeigen' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN));
  });

  it('a day typed before the figures arrive is kept: the day the server sends later does not overwrite it (browser-e2e F2)', () => {
    const chosen: string[] = [];
    const form = (value: string) => <ChooseForm id="stichtag" label="Stichtag" type="date" value={value} onChoose={(v) => chosen.push(v)} />;
    const { rerender } = render(form(''));
    fireEvent.change(screen.getByLabelText('Stichtag'), { target: { value: '2027-01-31' } });
    rerender(form('2027-03-15'));
    expect(screen.getByLabelText<HTMLInputElement>('Stichtag').value).toBe('2027-01-31');
    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    expect(chosen).toEqual(['2027-01-31']);
    rerender(form('2027-02-28'));
    expect(screen.getByLabelText<HTMLInputElement>('Stichtag').value).toBe('2027-02-28');
  });

  it('an answer for another day is refused; a refused day is bound to „Stichtag“', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [DEBT]: [() => json(200, remainingDebt({ asOf: '2027-03-16' }))],
      },
      `${loanPath(REALM_A, LOAN)}?stichtag=2027-03-15`,
    );
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByLabelText(/Restschuld am/)).toBeNull();
    cleanup();
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [DEBT]: [() => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'asOf', code: 'INVALID_FORMAT' }] })],
      },
      `${loanPath(REALM_A, LOAN)}?stichtag=31.01.2027`,
    );
    expect(await screen.findByText('Vom Server abgelehnt: kein gültiges Datum.')).toBeTruthy();
    expect(screen.getByLabelText('Stichtag').getAttribute('aria-invalid')).toBe('true');
  });

  it('LOAN_NOT_ALLOCATED is explained with its day and leads to „Zuordnung“; the Loan-level figures stay', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet({ validFrom: '2027-06-01' })] })],
        [PROPERTIES]: [objects],
        [DEBT]: [() => json(200, remainingDebt()), () => envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ALLOCATED', asOf: '2027-03-15' })],
      },
      loanPath(REALM_A, LOAN),
    );
    expect(await screen.findByText(/Keine Beträge je Objekt: am 15.03.2027 gilt keine Zuordnung des Darlehens zu Objekten./)).toBeTruthy();
    const section = screen.getByRole('region', { name: 'Restschuld je Objekt' });
    expect(within(section).getByRole('link', { name: 'Zur Zuordnung' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN, 'zuordnung'));
    expect(screen.getByLabelText('Restschuld am 15.03.2027')).toBeTruthy();
  });

  it('a void Loan reads no figures: it counts nowhere', async () => {
    const { calls } = financingArea(
      { [LOAN_GET]: [() => json(200, loan({ status: 'VOID', voidedAt: '2027-01-02T09:00:00.000Z', voidReason: 'Doppelt erfasst' }))] },
      loanPath(REALM_A, LOAN),
    );
    expect(await screen.findByText('Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Restschuld.')).toBeTruthy();
    expect(callsOf(calls, DEBT)).toHaveLength(0);
    expect(callsOf(calls, SETS_GET)).toHaveLength(0);
  });
});

describe('the tab „Zahlungen“ (api-design.md §41.6)', () => {
  it('a void Loan reads no payments: no GET …/payments, it counts nowhere (review of #414, F6)', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan({ status: 'VOID' }))] }, `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`);
    expect(await screen.findByText('Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Zahlungen.')).toBeTruthy();
    expect(callsOf(calls, PAYMENTS)).toHaveLength(0);
    expect(callsOf(calls, SETS_GET)).toHaveLength(0);
  });

  it('the year of the URL in the request; interest, principal and count as sent; per property with the part outside letting', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [
          () => json(200, payments()),
          () =>
            json(
              200,
              payments({
                items: [
                  {
                    propertyReferenceId: PROPERTY,
                    interest: { amount: '4.27', currency: 'EUR' },
                    principal: { amount: '295.74', currency: 'EUR' },
                    specialRepayment: { amount: '0.00', currency: 'EUR' },
                  },
                ],
                outsideLetting: {
                  interest: { amount: '4.26', currency: 'EUR' },
                  principal: { amount: '295.73', currency: 'EUR' },
                  specialRepayment: { amount: '0.00', currency: 'EUR' },
                },
              }),
            ),
        ],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    const totals = await screen.findByLabelText('Zahlungen 2027 insgesamt');
    expect(totals.textContent).toBe(`Gezahlte Zinsen${euro('8,53')}Gezahlte Tilgung${euro('591,47')}Buchungen2 bestätigte Buchungen`);
    expect(screen.getByRole('heading', { level: 2, name: 'Zahlungen 2027' }).parentElement?.textContent).toContain('Aus bestätigten Buchungen');
    const table = await screen.findByRole('table', { name: 'Zahlungen 2027 je Objekt' });
    await waitFor(() => expect(table.textContent).toContain('Testhaus Wohnung 1'));
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([`Testhaus Wohnung 1${euro('4,27')}${euro('295,74')}${euro('0,00')}`, `Außerhalb der Vermietung${euro('4,26')}${euro('295,73')}${euro('0,00')}`]);
    expect(urlOf(calls, PAYMENTS)).toEqual([`/api/v1/loans/${LOAN}/payments?year=2027`, `/api/v1/loans/${LOAN}/payments?year=2027&perProperty=true`]);
    // The same year choice as „Plan“ (Entscheidung des Projektinhabers, 2026-12-06): a field and „Vorjahr“, „Folgejahr“.
    const years = screen.getByRole('navigation', { name: 'Jahre der Zahlungen' });
    expect(within(years).getByRole('link', { name: 'Vorjahr' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2026`);
    expect(within(years).getByRole('link', { name: 'Folgejahr' }).getAttribute('href')).toBe(`${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2028`);
    expect(screen.getByLabelText<HTMLInputElement>('Jahr').value).toBe('2027');
  });

  it('without a year the current year in Berlin (not UTC); a chosen year goes into the URL; one payment is singular', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [() => json(200, payments({ year: 2028, payments: 1 })), () => json(200, payments({ year: 2030, payments: 0 }))],
      },
      loanPath(REALM_A, LOAN, 'zahlungen'),
    );
    // financing.test-support.tsx: the clock is 31.12.2027 23:30 UTC, in Berlin already 2028.
    expect((await screen.findByLabelText('Zahlungen 2028 insgesamt')).textContent).toContain('1 bestätigte Buchung');
    expect(urlOf(calls, PAYMENTS)).toEqual([`/api/v1/loans/${LOAN}/payments?year=2028`]);
    fireEvent.change(screen.getByLabelText('Jahr'), { target: { value: '2030' } });
    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    expect((await screen.findByLabelText('Zahlungen 2030 insgesamt')).textContent).toContain('Keine bestätigte Zahlung in diesem Jahr');
    expect(window.location.search).toBe('?jahr=2030');
  });

  it('a year without amounts per property says so; the block stays (§4.4)', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [() => json(200, payments({ payments: 0 })), () => json(200, payments({ payments: 0, items: [], outsideLetting: null }))],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect(await screen.findByText('Keine Beträge je Objekt in diesem Jahr.')).toBeTruthy();
    const perProperty = screen.getByRole('region', { name: 'Zahlungen je Objekt' });
    expect(within(perProperty).queryByRole('table')).toBeNull();
  });

  it('§58Y Part C: one neutral line when the interest instalments differ from the plan, none when as planned', async () => {
    const fewer = {
      status: 'FEWER_THAN_PLANNED' as const,
      paymentIntervalMonths: 3,
      expected: 4,
      booked: 3,
      missing: ['2027-10-31'],
      extra: [],
      ambiguous: [],
      asOf: '2028-01-15',
    };
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [() => json(200, payments({ instalments: fewer }))],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    const line = await screen.findByText('Zinsraten: 3 von 4 laut Plan gebucht (fehlt: 31.10.2027). Bitte prüfen.');
    // Neutral (question 8): no colour of an error, no alert role.
    expect(line.className).not.toMatch(/danger|warning|error/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a refused year is bound to „Jahr“; LOAN_NOT_ALLOCATED names the booking day; another year in the answer is refused', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [() => envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'year', code: 'OUT_OF_RANGE' }] })],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=1999`,
    );
    expect(await screen.findByText('Vom Server abgelehnt: kein Jahr von 2000 bis 2100.')).toBeTruthy();
    expect(screen.getByLabelText('Jahr').getAttribute('aria-invalid')).toBe('true');
    cleanup();
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [objects],
        [PAYMENTS]: [() => json(200, payments()), () => envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ALLOCATED', bookingDate: '2027-01-31' })],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect(await screen.findByText(/am 31.01.2027 \(Buchungstag einer Zahlung\) gilt keine Zuordnung/)).toBeTruthy();
    cleanup();
    financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [SETS_GET]: [() => json(200, { items: [] })], [PAYMENTS]: [() => json(200, payments({ year: 2026 }))] },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByLabelText(/insgesamt/)).toBeNull();
  });
});
