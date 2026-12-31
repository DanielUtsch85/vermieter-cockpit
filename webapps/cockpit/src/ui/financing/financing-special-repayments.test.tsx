// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { json } from '../../api/fetch.test-support';
import { allocationSet, LOAN, loan, payments, remainingDebt, schedule, scheduleEntry } from '../../financing/fixtures.test-support';
import { loanPath, transactionPath } from '../../routing';
import { page, property, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { financingArea } from './financing.test-support';

/**
 * Special repayments in the Loans area (VC-X-164; `api/financing.md` §41, Amendment of 2026-12-31; ui-guide.md §6.8):
 * the plan's rows of kind `SPECIAL_REPAYMENT` between the entries with their flags, the payments of a year by kind,
 * and „davon Sondertilgungen bis <Datum>“ in the remaining debt, each exactly as the server answered (nothing summed or
 * classified in the browser). Synthetic data only.
 */

const NBSP = '\u00a0';
const euro = (amount: string) => `${amount}${NBSP}€`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const SCHEDULE = `GET /api/v1/loans/${LOAN}/schedule`;
const DEBT = `GET /api/v1/loans/${LOAN}/remaining-debt`;
const PAYMENTS = `GET /api/v1/loans/${LOAN}/payments`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const PROPERTIES = 'GET /api/v1/property-references';
const SPECIAL_TX = '0f8a6c1e-2b3d-4c5e-8f9a-1b2c3d4e5f60';
const SPECIAL_TX_2 = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const HINT = 'Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.';

const special = (overrides: Record<string, unknown> = {}) => ({
  kind: 'SPECIAL_REPAYMENT' as const,
  bookingDate: '2027-02-15',
  valueDate: '2027-02-16',
  amount: eur('50.00'),
  transactionId: SPECIAL_TX,
  balanceAfter: eur('655.00'),
  flags: [{ code: 'SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE' }],
  ...overrides,
});

/** The schedule as the wire sends it (VC-X-164 rule 2): the special repayments interleaved between the entries in `items`. */
const wire = (items: readonly unknown[], overrides: Record<string, unknown> = {}) => ({ ...schedule(), specialRepayments: undefined, items, ...overrides });

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the tab „Plan“: a row per special repayment (rule 2)', () => {
  it('between the entries, not numbered, „Sondertilgung“ with its date, value date, amount, balance after, booking and every flag', async () => {
    const [first, second] = schedule().items;
    const items = [
      first,
      special(),
      second,
      special({
        bookingDate: '2027-02-28',
        valueDate: null,
        transactionId: SPECIAL_TX_2,
        amount: eur('300.00'),
        balanceAfter: eur('108.53'),
        flags: [{ code: 'SPECIAL_REPAYMENT_INTEREST_BY_VALUE_DATE' }, { code: 'VALUE_DATE_MISSING' }, { code: 'PRINCIPAL_ONLY_ON_DUE_DATE' }],
      }),
    ];
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, wire(items))] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2027`);
    const table = await screen.findByRole('table', { name: 'Planeinträge 2027, 2 Zahlungen, 2 Sondertilgungen' });
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual([
      `Nr. 1 · 31.01.2027${euro('1.000,00')}${euro('5,00')}${euro('295,00')}${euro('300,00')}${euro('705,00')}`,
      // Restschuld vorher, Zinsen and Rate are none for a special repayment (–); its amount is principal.
      `Sondertilgung · 15.02.2027Wertstellung 16.02.2027––${euro('50,00')}–${euro('655,00')}`,
      `Buchung öffnenHinweis: ${HINT}`,
      `Nr. 2 · 28.02.2027${euro('705,00')}${euro('3,53')}${euro('296,47')}${euro('300,00')}${euro('408,53')}`,
      // On an entry's date after the entry; without a value date no „Wertstellung“ line.
      `Sondertilgung · 28.02.2027––${euro('300,00')}–${euro('108,53')}`,
      `Buchung öffnenHinweis: ${HINT}Hinweis: Die Buchung hat keine Wertstellung; die Zinswirkung rechnet ab dem Buchungsdatum.Hinweis: Ohne Zinsanteil gebucht und so hoch wie die Rate laut Plan am nächsten Termin; DE zählt die Zahlung als Sondertilgung. Ist es die reguläre Rate, bitte die Aufteilung der Buchung prüfen.`,
    ]);
    const links = within(table).getAllByRole('link', { name: 'Buchung öffnen' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([transactionPath(REALM_A, SPECIAL_TX), transactionPath(REALM_A, SPECIAL_TX_2)]);
    expect(within(table).getByRole('list', { name: 'Hinweise zur Sondertilgung vom 15.02.2027' }).textContent).toBe(`Hinweis: ${HINT}`);
  });

  it('a special repayment is in the year of its booking date; an unknown flag keeps its code; the last re-anchoring names it', async () => {
    const items = [
      scheduleEntry({ number: 1, paymentDate: '2027-12-31' }),
      special({ bookingDate: '2028-01-10', valueDate: '2028-01-10', flags: [{ code: 'SPECIAL_FROM_THE_FUTURE' }] }),
      scheduleEntry({ number: 2, paymentDate: '2028-01-31' }),
    ];
    const rebasedOn = {
      kind: 'SPECIAL_REPAYMENT',
      bookingDate: '2028-01-10',
      entryNumber: 1,
      actualBalance: eur('655.00'),
      transactionId: SPECIAL_TX,
      flags: [],
    };
    financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, wire(items, { rebasedOn }))] },
      `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2028`,
    );
    const table = await screen.findByRole('table', { name: 'Planeinträge 2028, 1 Zahlung, 1 Sondertilgung' });
    expect(table.textContent).toContain('Sondertilgung · 10.01.2028');
    expect(table.textContent).not.toContain('Wertstellung');
    expect(table.textContent).toContain('Hinweis (unbekannt): Hinweis des Servers ohne deutsche Beschreibung (SPECIAL_FROM_THE_FUTURE).');
    expect(screen.getByLabelText('Zusammenfassung des Plans').textContent).toContain(
      `Seit der Sondertilgung vom 10.01.2028 rechnet der Plan nach Eintrag 1 von der tatsächlichen Restschuld ${euro('655,00')} aus.`,
    );
  });

  it('a year with a special repayment and no entry shows the row, not „keine Zahlung geplant“', async () => {
    const items = [scheduleEntry({ number: 1, paymentDate: '2027-12-31' }), special({ bookingDate: '2028-03-01', valueDate: '2028-03-01' })];
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [SCHEDULE]: [() => json(200, wire(items))] }, `${loanPath(REALM_A, LOAN, 'plan')}?jahr=2028`);
    const table = await screen.findByRole('table', { name: 'Planeinträge 2028, 0 Zahlungen, 1 Sondertilgung' });
    expect(table.textContent).toContain('Sondertilgung · 01.03.2028');
    expect(screen.queryByText(/ist keine Zahlung geplant/)).toBeNull();
  });
});

describe('the tab „Zahlungen“: by kind (rule 4)', () => {
  const year = payments({
    interest: eur('8.53'),
    principal: eur('641.47'),
    payments: 3,
    transactions: [
      { transactionId: 'tx-1', bookingDate: '2027-01-31', kind: 'INSTALMENT', interest: eur('5.00'), principal: eur('295.00') },
      { transactionId: SPECIAL_TX, bookingDate: '2027-02-15', kind: 'SPECIAL_REPAYMENT', interest: eur('0.00'), principal: eur('50.00') },
      { transactionId: 'tx-2', bookingDate: '2027-02-28', kind: 'INSTALMENT', interest: eur('3.53'), principal: eur('296.47') },
    ],
    byKind: { instalment: { interest: eur('8.53'), principal: eur('591.47'), count: 2 }, specialRepayment: { principal: eur('50.00'), count: 1 } },
  });

  it('the sums per kind and each counted booking with its kind and a link, as sent; the totals block is unchanged', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [allocationSet()] })],
        [PROPERTIES]: [() => json(200, page([property()]))],
        [PAYMENTS]: [
          () => json(200, year),
          () =>
            json(
              200,
              payments({
                ...year,
                items: [{ propertyReferenceId: PROPERTY, interest: eur('8.53'), principal: eur('641.47'), specialRepayment: eur('50.00') }],
                outsideLetting: null,
              }),
            ),
        ],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect((await screen.findByLabelText('Zahlungen 2027 insgesamt')).textContent).toBe(
      `Gezahlte Zinsen${euro('8,53')}Gezahlte Tilgung${euro('641,47')}Buchungen3 bestätigte Buchungen`,
    );
    expect(screen.getByLabelText('Zahlungen 2027 nach Art').textContent).toBe(
      `RatenZinsen ${euro('8,53')}, Tilgung ${euro('591,47')}2 BuchungenSondertilgungen${euro('50,00')}1 Buchung`,
    );
    const booked = screen.getByRole('table', { name: 'Gezählte Buchungen 2027' });
    expect(
      within(booked)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      `31.01.2027Rate${euro('5,00')}${euro('295,00')}`,
      `15.02.2027Sondertilgung${euro('0,00')}${euro('50,00')}`,
      `28.02.2027Rate${euro('3,53')}${euro('296,47')}`,
    ]);
    expect(within(booked).getByRole('link', { name: '15.02.2027' }).getAttribute('href')).toBe(transactionPath(REALM_A, SPECIAL_TX));
    const perProperty = await screen.findByRole('table', { name: 'Zahlungen 2027 je Objekt' });
    await waitFor(() => expect(perProperty.textContent).toContain('Testhaus Wohnung 1'));
    expect(
      within(perProperty)
        .getAllByRole('columnheader')
        .map((head) => head.textContent),
    ).toEqual(['Objekt', 'Zinsen', 'Tilgung', 'davon Sondertilgungen']);
    expect(within(perProperty).getAllByRole('row')[1]?.textContent).toBe(`Testhaus Wohnung 1${euro('8,53')}${euro('641,47')}${euro('50,00')}`);
  });

  it('a year without bookings shows the kinds at 0 and no table of bookings; an unknown kind keeps its code', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PAYMENTS]: [
          () =>
            json(
              200,
              payments({
                // A kind this cockpit does not know yet (§7.4): typed as the wire may send it one day.
                transactions: [
                  { transactionId: 'tx-9', bookingDate: '2027-05-01', kind: 'BALLOON' as 'INSTALMENT', interest: eur('0.00'), principal: eur('1.00') },
                ],
              }),
            ),
        ],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect((await screen.findByRole('table', { name: 'Gezählte Buchungen 2027' })).textContent).toContain('Unbekannte Art (BALLOON)');
    cleanup();
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [PAYMENTS]: [
          () =>
            json(
              200,
              payments({
                payments: 0,
                transactions: [],
                byKind: { instalment: { interest: eur('0.00'), principal: eur('0.00'), count: 0 }, specialRepayment: { principal: eur('0.00'), count: 0 } },
              }),
            ),
        ],
      },
      `${loanPath(REALM_A, LOAN, 'zahlungen')}?jahr=2027`,
    );
    expect((await screen.findByLabelText('Zahlungen 2027 nach Art')).textContent).toContain(`Sondertilgungen${euro('0,00')}0 Buchungen`);
    expect(screen.queryByRole('table', { name: 'Gezählte Buchungen 2027' })).toBeNull();
  });
});

describe('„Restschuld“: davon Sondertilgungen bis <Datum> (rule 5)', () => {
  it('beside the principal paid, with the day of the read; the last re-anchoring on a special repayment says so', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [DEBT]: [
          () =>
            json(
              200,
              remainingDebt({
                specialRepaymentsToDate: eur('50.00'),
                rebasedOn: {
                  kind: 'SPECIAL_REPAYMENT',
                  bookingDate: '2027-02-15',
                  entryNumber: 1,
                  actualBalance: eur('655.00'),
                  transactionId: SPECIAL_TX,
                  flags: [],
                },
              }),
            ),
        ],
      },
      loanPath(REALM_A, LOAN),
    );
    const text = (await screen.findByLabelText('Restschuld am 15.03.2027')).textContent ?? '';
    expect(text).toContain(`getilgt bis zum Stichtag ${euro('591,47')}davon Sondertilgungen bis 15.03.2027: ${euro('50,00')}`);
    expect(text).toContain(`Zuletzt an Buchungen ausgerichtetSondertilgung vom 15.02.2027, danach Ist-Restschuld ${euro('655,00')}`);
  });
});
