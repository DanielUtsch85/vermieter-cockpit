// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loanPath, transactionPath } from '../routing';
import { PROPERTY, REALM_A } from '../transactions/fixtures.test-support';
import { BANK_NAME, BORROWER_NAME } from './fake-financing.test-support';
import { click, go, openApp, requests, settle, type, useDurchstich } from './walk.test-support';

/**
 * Finanzierung, step F2 (Issue #409; ui-guide.md §6.8) through the whole cockpit, against the stateful fake DE whose
 * figures are the financing domain's own (`reconciledPlan`, `remainingDebt`, `paymentsInYear`, `statementViews`) and whose
 * answers go through the routes' own mappings (fake-financing-figures.test-support.ts). The Loan, its period and its set
 * are made in the cockpit; the one booked payment is the test's (the cockpit books a Loan payment only from step F3).
 * Every amount asserted here is derived by the backend's code, none by the cockpit. Synthetic names only.
 */

const backend = useDurchstich();
const FINANZIERUNG = `/cockpit/r/${REALM_A}/finanzierung`;
const NBSP = ' ';
const euro = (amount: string) => `${amount}${NBSP}€`;
const label = (text: string | RegExp) => screen.getByLabelText(text);
const TX = '0a1b2c3d-4e5f-4061-8273-8495a6b7c8d9';

/** A Loan of 250 000,00 from 01.02.2026, one annuity period at 3,45 % with 1 135,42 monthly, all of it on one object. */
async function loanWithTermsAndSet(): Promise<string> {
  await openApp(backend(), FINANZIERUNG);
  fireEvent.click(await screen.findByRole('link', { name: 'Darlehen anlegen' }));
  await screen.findByRole('form', { name: 'Darlehen anlegen' });
  await waitFor(() => expect(screen.getByRole('option', { name: BANK_NAME })).toBeTruthy());
  type(label('Kreditgeber'), backend().financing.bankId);
  fireEvent.click(screen.getByRole('checkbox', { name: BORROWER_NAME }));
  type(label('Ursprungsbetrag in Euro'), '250.000,00');
  type(label('Vertragsdatum'), '2026-01-15');
  type(label('Auszahlung (optional)'), '2026-02-01');
  click('Angaben prüfen');
  click('Darlehen jetzt anlegen');
  fireEvent.click(await screen.findByRole('link', { name: 'Konditionen erfassen' }));
  await screen.findByRole('form', { name: 'Periode anhängen' });
  type(label('Gültig ab'), '2026-02-01');
  type(label('Zinssatz in % p. a.'), '3,45');
  type(label('Rate in Euro'), '1.135,42');
  type(label('Erste Zahlung'), '2026-02-28');
  type(label('Zinsbindung bis (optional)'), '2026-06-30');
  click('Angaben prüfen');
  click('Periode jetzt anhängen');
  await screen.findByRole('list', { name: 'Perioden' });
  fireEvent.click(screen.getByRole('link', { name: 'Zuordnung' }));
  await screen.findByRole('form', { name: 'Zuordnung anhängen' });
  type(label('Gültig ab'), '2026-02-01');
  type(label('Objekt 1'), PROPERTY);
  type(label('Anteil 1'), '1/1');
  click('Angaben prüfen');
  click('Zuordnung jetzt anhängen');
  await screen.findByRole('list', { name: 'Zuordnungen' });
  const [loanId] = [...backend().financing.loans.values()].filter((l) => l.mreRealmId === REALM_A).map((l) => l.id);
  return loanId ?? '';
}

/** The first rate as booked: 720,00 interest and 415,42 principal, where the plan says 718,75 and 416,67. */
function bookFirstRate(loanId: string) {
  backend().financing.figures.payments.push(
    { loanId, transactionId: TX, bookingDate: '2026-02-28', category: 'LOAN_INTEREST', amount: 72000n },
    { loanId, transactionId: TX, bookingDate: '2026-02-28', category: 'LOAN_PRINCIPAL', amount: 41542n },
  );
}

describe('plan, remaining debt and payments as the backend derives them (#409 acceptance, F2 part)', () => {
  it('the plan from the terms, rebased on the booked rate, with its flag; the remaining debt and the payments of the year', async () => {
    const loanId = await loanWithTermsAndSet();
    bookFirstRate(loanId);

    await go(`${loanPath(REALM_A, loanId, 'plan')}?jahr=2026`);
    const table = await screen.findByRole('table', { name: 'Planeinträge 2026, 11 Zahlungen' });
    const first = within(table).getAllByRole('row')[1];
    expect(first?.textContent).toBe(`Nr. 1 · 28.02.2026${euro('250.000,00')}${euro('718,75')}${euro('416,67')}${euro('1.135,42')}${euro('249.583,33')}`);
    const flag = screen.getByRole('list', { name: 'Hinweise zu Zahlung 1' });
    expect(flag.textContent).toContain(
      `gebucht Zinsen ${euro('720,00')}, Tilgung ${euro('415,42')}; geplant Zinsen ${euro('718,75')}, Tilgung ${euro('416,67')}`,
    );
    expect(within(flag).getByRole('link', { name: 'Buchung öffnen' }).getAttribute('href')).toBe(transactionPath(REALM_A, TX));
    const summary = screen.getByLabelText('Zusammenfassung des Plans');
    expect(summary.textContent).toContain(`von der tatsächlichen Restschuld ${euro('249.584,58')} aus.`);
    expect(summary.textContent).toContain('Planwert am 30.06.2026');
    expect(summary.textContent).toContain('Der Zins nach der Zinsbindung ist noch nicht bekannt');

    await go(`${loanPath(REALM_A, loanId)}?stichtag=2026-03-15`);
    const debt = await screen.findByLabelText('Restschuld am 15.03.2026');
    expect(debt.textContent).toContain(`Restschuld (Ist)${euro('249.584,58')}Aus bestätigten Buchungen`);
    expect(debt.textContent).toContain(`Restschuld (Plan)${euro('249.584,58')}`);
    expect(debt.textContent).toContain(`Abweichung${euro('0,00')}`);
    expect(debt.textContent).toContain(`Restschuld laut Vertragsplan${euro('249.583,33')}`);
    expect(debt.textContent).toContain(`Abweichung zum Vertragsplan${euro('1,25')}`);
    const perProperty = await screen.findByRole('table', { name: 'Restschuld je Objekt am 15.03.2026' });
    await waitFor(() => expect(perProperty.textContent).toContain(`Testhaus Wohnung 11/1${euro('249.584,58')}`));

    await go(`${loanPath(REALM_A, loanId, 'zahlungen')}?jahr=2026`);
    const year = await screen.findByLabelText('Zahlungen 2026 insgesamt');
    expect(year.textContent).toBe(`Gezahlte Zinsen${euro('720,00')}Gezahlte Tilgung${euro('415,42')}Buchungen1 bestätigte Buchung`);
    expect((await screen.findByRole('table', { name: 'Zahlungen 2026 je Objekt' })).textContent).toContain(`${euro('720,00')}${euro('415,42')}`);

    // Every request of F2 carried the Realm, and no figure was asked for with a parameter the route does not know.
    const reads = requests(backend(), 'GET', new RegExp(`/api/v1/loans/${loanId}/(schedule|remaining-debt|payments)`));
    expect(reads.length).toBeGreaterThanOrEqual(5);
    expect(reads.every((s) => s.headers.get('organizationid') === REALM_A)).toBe(true);
  });
});

describe('„Bankbestätigung erfassen“ against the route schema and the domain checks', () => {
  it('a statement with its comparison; one before the debt is refused in German; the latest shows on „Überblick“', async () => {
    const loanId = await loanWithTermsAndSet();
    bookFirstRate(loanId);
    await go(loanPath(REALM_A, loanId, 'bankbestaetigungen'));
    await screen.findByText('Noch keine Bankbestätigung erfasst.');
    type(label('Datum der Bestätigung'), '2026-01-20');
    type(label('Saldo laut Bank in Euro'), '250.000,00');
    type(label('Quelle'), 'Saldenmitteilung (synthetisch)');
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    expect(await screen.findByText('Die Bankbestätigung liegt vor dem Schuldbeginn des Darlehens (01.02.2026).', { exact: false })).toBeTruthy();
    expect(backend().financing.figures.statements).toHaveLength(0);

    type(label('Datum der Bestätigung'), '2026-03-31');
    type(label('Saldo laut Bank in Euro'), '249.500,00');
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    expect((await screen.findByRole('status')).textContent).toBe(`Bankbestätigung vom 31.03.2026 über ${euro('249.500,00')} erfasst.`);
    const item = within(await screen.findByRole('list', { name: 'Bankbestätigungen' })).getByRole('listitem');
    expect(item.textContent).toContain(`Ist-Restschuld an dem Tag${euro('249.584,58')}`);
    expect(item.textContent).toContain(`Abweichung${euro('-84,58')}`);
    const posts = requests(backend(), 'POST', `/api/v1/loans/${loanId}/balance-statements`);
    expect(posts.map((s) => JSON.parse(s.body ?? 'null') as unknown)).toEqual([
      { statementDate: '2026-01-20', balance: { amount: '250000.00', currency: 'EUR' }, source: 'Saldenmitteilung (synthetisch)' },
      { statementDate: '2026-03-31', balance: { amount: '249500.00', currency: 'EUR' }, source: 'Saldenmitteilung (synthetisch)' },
    ]);
    expect(posts[0]?.headers.get('idempotency-key')).not.toBe(posts[1]?.headers.get('idempotency-key'));

    fireEvent.click(screen.getByRole('link', { name: 'Überblick' }));
    const debt = await screen.findByLabelText('Restschuld am 11.11.2026');
    expect(debt.textContent).toContain(`31.03.2026: ${euro('249.500,00')} (Saldenmitteilung (synthetisch)); Abweichung zur Ist-Restschuld ${euro('-84,58')}`);
  });
});

describe('Realm isolation (ui-guide.md §7.3)', () => {
  it('the plan, the payments and the statements of the Loan of Realm B are never asked for in Realm A', async () => {
    const foreign = backend().financing.foreignLoanId;
    await openApp(backend(), FINANZIERUNG);
    await screen.findByText('In diesem Bestand gibt es noch kein Darlehen.');
    for (const tab of ['plan', 'zahlungen', 'bankbestaetigungen'] as const) {
      await go(loanPath(REALM_A, foreign, tab));
      expect(await screen.findByText('Nicht gefunden')).toBeTruthy();
      await settle();
    }
    expect(backend().sent.filter((s) => s.path.startsWith(`/api/v1/loans/${foreign}/`))).toEqual([]);
  });
});
