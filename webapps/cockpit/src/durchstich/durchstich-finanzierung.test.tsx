// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loanPath } from '../routing';
import { PROPERTY, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import { BANK_NAME, BORROWER_NAME, FOREIGN_BANK_NAME, INACTIVE_NAME } from './fake-financing.test-support';
import { click, discardDraft, go, openApp, requests, settle, type, useDurchstich } from './walk.test-support';

/**
 * Finanzierung, step F1 (Issue #409; ui-guide.md §6.8) through the whole cockpit: from the navigation to a Loan with
 * terms and an allocation set, without any API call outside the UI, against the stateful fake DE whose bodies are read
 * with the routes' own schemas and `readBody` and whose answers go through the backend's own `toDto` (ui-guide.md §12).
 * Realm A starts without a Loan, as the production start does (an empty database); Realm B's Party and Loan are never
 * shown in A. Synthetic names only.
 */

const backend = useDurchstich();
const FINANZIERUNG = `/cockpit/r/${REALM_A}/finanzierung`;
const NBSP = ' ';
const label = (text: string | RegExp) => screen.getByLabelText(text);
const posts = (path: string | RegExp) => requests(backend(), 'POST', path);
const bodies = (path: string | RegExp) => posts(path).map((s) => JSON.parse(s.body ?? 'null') as unknown);

async function createLoan(disbursement = '2026-02-01') {
  fireEvent.click(await screen.findByRole('link', { name: 'Darlehen anlegen' }));
  await screen.findByRole('form', { name: 'Darlehen anlegen' });
  await waitFor(() => expect(screen.getByRole('option', { name: BANK_NAME })).toBeTruthy());
  type(label('Kreditgeber'), backend().financing.bankId);
  fireEvent.click(screen.getByRole('checkbox', { name: BORROWER_NAME }));
  type(label('Ursprungsbetrag in Euro'), '250.000,00');
  type(label('Vertragsdatum'), '2026-01-15');
  type(label('Auszahlung (optional)'), disbursement);
  type(label('Nachweise (optional)'), 'Darlehensvertrag vom 15.01.2026 (synthetisch)');
  click('Angaben prüfen');
  click('Darlehen jetzt anlegen');
}

describe('a new Realm comes to a Loan with terms and an allocation in the cockpit alone (#409 acceptance, F1 part)', () => {
  it('navigation, create with confirmation, overview, a period and a set; every command once, with its key, in Realm A', async () => {
    await openApp(backend(), `/cockpit/r/${REALM_A}/`);
    const areas = await screen.findByRole('region', { name: 'Arbeitsbereiche' });
    expect(within(areas).getByRole('link', { name: 'Finanzierung' }).getAttribute('href')).toBe(FINANZIERUNG);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name: 'Finanzierung' }));
    expect(await screen.findByText('In diesem Bestand gibt es noch kein Darlehen.')).toBeTruthy();

    await createLoan();
    const created = await screen.findByText(new RegExp(`Darlehen bei ${BANK_NAME} über 250\\.000,00\\s€ angelegt`));
    expect(screen.queryByRole('option', { name: INACTIVE_NAME })).toBeNull();
    expect(screen.queryByText(FOREIGN_BANK_NAME)).toBeNull();
    const [loanId] = [...backend().financing.loans.values()].filter((l) => l.mreRealmId === REALM_A).map((l) => l.id);
    expect(bodies('/api/v1/loans')).toEqual([
      {
        lenderPartyId: backend().financing.bankId,
        borrowerPartyIds: [backend().financing.borrowerId],
        principalOriginal: { amount: '250000.00', currency: 'EUR' },
        startDate: '2026-01-15',
        disbursementDate: '2026-02-01',
        sourceReferences: ['Darlehensvertrag vom 15.01.2026 (synthetisch)'],
      },
    ]);

    fireEvent.click(within(created.closest('[role="status"]') as HTMLElement).getByRole('link', { name: 'Darlehen öffnen' }));
    expect(await screen.findByRole('heading', { level: 1, name: `Darlehen bei ${BANK_NAME}` })).toBeTruthy();
    const overview = screen.getByRole('region', { name: 'Angaben zum Darlehen' });
    expect(overview.textContent).toContain(BORROWER_NAME);
    expect(overview.textContent).toContain(`250.000,00${NBSP}€`);
    expect(overview.textContent).toContain('Aktiv');
    expect(overview.textContent).toContain('1 (ETag "1")');

    fireEvent.click(screen.getByRole('link', { name: 'Konditionen' }));
    expect(window.location.pathname).toBe(loanPath(REALM_A, loanId ?? '', 'konditionen'));
    await screen.findByText('Noch keine Konditionen erfasst. Ohne Periode hat das Darlehen keinen Plan.');
    type(label('Gültig ab'), '2026-02-01');
    type(label('Zinssatz in % p. a.'), '3,45');
    type(label('Rate in Euro'), '1.135,42');
    type(label('Erste Zahlung'), '2026-02-28');
    type(label('Zinsbindung bis (optional)'), '2036-01-31');
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    const periods = await screen.findByRole('list', { name: 'Perioden' });
    expect(periods.textContent).toContain(`3,450${NBSP}% p. a.`);
    expect(periods.textContent).toContain(`1.135,42${NBSP}€`);
    expect(periods.textContent).toContain('01.02.2026 bis offen');

    fireEvent.click(screen.getByRole('link', { name: 'Zuordnung' }));
    await screen.findByText('Noch nicht zugeordnet. Ohne Zuordnung gibt es keine Beträge je Objekt.');
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    type(label('Gültig ab'), '2026-02-01');
    type(label('Objekt 1'), PROPERTY);
    type(label('Anteil 1'), '1/1');
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    const sets = await screen.findByRole('list', { name: 'Zuordnungen' });
    expect(within(sets).getByRole('list', { name: 'Anteile je Objekt' }).textContent).toBe('Testhaus Wohnung 11/1');

    const commands = backend().sent.filter((s) => s.method !== 'GET');
    expect(commands.map((s) => `${s.method} ${s.path}`)).toEqual([
      'POST /api/v1/loans',
      `POST /api/v1/loans/${loanId}/terms`,
      `POST /api/v1/loans/${loanId}/allocations`,
    ]);
    expect(commands.every((s) => /^[0-9a-f-]{36}$/.test(s.headers.get('idempotency-key') ?? ''))).toBe(true);
    expect(new Set(commands.map((s) => s.headers.get('idempotency-key'))).size).toBe(3);
    expect(commands.some((s) => s.headers.has('if-match'))).toBe(false);
    expect(backend().sent.every((s) => s.path.startsWith('/api/v2/') || s.headers.get('organizationid') === REALM_A)).toBe(true);
    expect(bodies(/\/terms$/)).toEqual([
      {
        validFrom: '2026-02-01',
        interestRate: '3.45',
        repaymentModel: 'ANNUITY',
        scheduledPayment: { amount: '1135.42', currency: 'EUR' },
        firstPaymentDate: '2026-02-28',
        paymentIntervalMonths: 1,
        fixedRateUntil: '2036-01-31',
      },
    ]);
    expect(bodies(/\/allocations$/)).toEqual([{ validFrom: '2026-02-01', basis: 'MANUAL', allocations: [{ propertyReferenceId: PROPERTY, share: '1/1' }] }]);
  });
});

describe('a Realm without Parties: „Person anlegen“ in „Darlehen anlegen“ (#409 acceptance; Entscheidung 2026-12-06)', () => {
  it('lender and borrower made in the form, then the Loan; every command once, with its key, through the real schema', async () => {
    // Realm A starts without any Party (the production start: an empty database); Realm B keeps its own.
    const fake = backend().financing.parties;
    for (let i = fake.length - 1; i >= 0; i -= 1) if (fake[i]?.mreRealmId === REALM_A) fake.splice(i, 1);
    await openApp(backend(), FINANZIERUNG);
    fireEvent.click(await screen.findByRole('link', { name: 'Darlehen anlegen' }));
    expect(await screen.findByText(/Dieser Bestand hat noch keine aktive Person/)).toBeTruthy();
    expect(screen.queryByRole('option', { name: FOREIGN_BANK_NAME })).toBeNull();
    // The notice's second button: the borrower first, ticked once the form appears.
    click('Person anlegen (Darlehensnehmer)');
    type(label('Art'), 'PERSON');
    type(label('Name'), BORROWER_NAME);
    click('Person prüfen');
    click('Person jetzt anlegen');
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    await screen.findByText(`Person „${BORROWER_NAME}“ angelegt und als Darlehensnehmer gewählt.`);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: BORROWER_NAME }).checked).toBe(true);
    const borrower = backend().financing.parties.find((p) => p.mreRealmId === REALM_A && p.displayName === BORROWER_NAME);
    expect([borrower?.partyType, borrower?.firstName, borrower?.lastName, borrower?.legalName]).toEqual(['PERSON', null, null, null]);

    // The lender from the form's picker.
    click('Person anlegen (Kreditgeber)');
    type(label('Art'), 'ORGANIZATION');
    type(label('Name'), BANK_NAME);
    click('Person prüfen');
    click('Person jetzt anlegen');
    await screen.findByText(`Person „${BANK_NAME}“ angelegt und als Kreditgeber gewählt.`);
    const bank = backend().financing.parties.find((p) => p.mreRealmId === REALM_A && p.displayName === BANK_NAME);
    expect(label('Kreditgeber')).toHaveProperty('value', bank?.id);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: BORROWER_NAME }).checked).toBe(true);

    type(label('Ursprungsbetrag in Euro'), '250.000,00');
    type(label('Vertragsdatum'), '2026-01-15');
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    await screen.findByText(new RegExp(`Darlehen bei ${BANK_NAME} über 250\\.000,00\\s€ angelegt`));
    expect(bodies('/api/v1/parties')).toEqual([
      { partyType: 'PERSON', displayName: BORROWER_NAME },
      { partyType: 'ORGANIZATION', displayName: BANK_NAME },
    ]);
    expect(bodies('/api/v1/loans')).toEqual([
      { lenderPartyId: bank?.id, borrowerPartyIds: [borrower?.id], principalOriginal: { amount: '250000.00', currency: 'EUR' }, startDate: '2026-01-15' },
    ]);
    const commands = backend().sent.filter((s) => s.method !== 'GET');
    expect(commands.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /api/v1/parties', 'POST /api/v1/parties', 'POST /api/v1/loans']);
    expect(new Set(commands.map((s) => s.headers.get('idempotency-key'))).size).toBe(3);
    expect(commands.every((s) => s.headers.get('organizationid') === REALM_A)).toBe(true);
    expect(backend().financing.parties.filter((p) => p.mreRealmId === REALM_B)).toHaveLength(1);
  });

  it('a lost answer and „Erneut senden“: the same key, one Party, chosen as lender', async () => {
    const fake = backend().financing.parties;
    for (let i = fake.length - 1; i >= 0; i -= 1) if (fake[i]?.mreRealmId === REALM_A) fake.splice(i, 1);
    backend().fault('POST /api/v1/parties', { lose: true });
    await openApp(backend(), `${FINANZIERUNG}/neu`);
    await screen.findByRole('button', { name: 'Person anlegen (Kreditgeber)' });
    click('Person anlegen (Kreditgeber)');
    type(label('Art'), 'ORGANIZATION');
    type(label('Name'), BANK_NAME);
    click('Person prüfen');
    click('Person jetzt anlegen');
    await screen.findByRole('button', { name: 'Erneut senden' });
    click('Erneut senden');
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    const keys = posts('/api/v1/parties').map((s) => s.headers.get('idempotency-key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    const own = backend().financing.parties.filter((p) => p.mreRealmId === REALM_A);
    expect(own.map((p) => p.displayName)).toEqual([BANK_NAME]);
    expect(label('Kreditgeber')).toHaveProperty('value', own[0]?.id);
  });
});

describe('the refusals of the routes reach the right input (real schemas and readBody)', () => {
  it('BEFORE_START_DATE from the schema is bound to „Auszahlung“; nothing is created', async () => {
    await openApp(backend(), FINANZIERUNG);
    await createLoan('2026-01-01');
    expect(await screen.findByText('Kein Darlehen angelegt: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.')).toBeTruthy();
    expect(label('Auszahlung (optional)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: liegt vor dem Vertragsdatum.')).toBeTruthy();
    expect([...backend().financing.loans.values()].filter((l) => l.mreRealmId === REALM_A)).toHaveLength(0);
  });

  it('a lost answer and „Erneut senden“: the same key, one Loan in the list', async () => {
    backend().fault('POST /api/v1/loans', { lose: true });
    await openApp(backend(), FINANZIERUNG);
    await createLoan();
    await screen.findByRole('button', { name: 'Erneut senden' });
    click('Erneut senden');
    await screen.findByText(new RegExp(`Darlehen bei ${BANK_NAME} über`));
    const keys = posts('/api/v1/loans').map((s) => s.headers.get('idempotency-key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect([...backend().financing.loans.values()].filter((l) => l.mreRealmId === REALM_A)).toHaveLength(1);
    await go(FINANZIERUNG);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
  });

  it('TERMS_BEFORE_DEBT and SHARE_SUM_NOT_ONE are said in German; the entries are not stored', async () => {
    await openApp(backend(), FINANZIERUNG);
    await createLoan();
    fireEvent.click(await screen.findByRole('link', { name: 'Konditionen erfassen' }));
    await screen.findByRole('form', { name: 'Periode anhängen' });
    type(label('Gültig ab'), '2026-01-20');
    type(label('Zinssatz in % p. a.'), '3');
    type(label('Rate in Euro'), '1.000,00');
    type(label('Erste Zahlung'), '2026-02-28');
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    expect((await screen.findByRole('alert')).textContent).toContain('Die Periode beginnt vor dem Schuldbeginn des Darlehens (01.02.2026).');
    fireEvent.click(screen.getByRole('link', { name: 'Zuordnung' }));
    // The refused or open form keeps its draft (mre-integration.md §47.3 edge case 5): the Rückfrage, then „Verwerfen“.
    await discardDraft();
    await screen.findByRole('form', { name: 'Zuordnung anhängen' });
    type(label('Gültig ab'), '2026-02-01');
    type(label('Objekt 1'), PROPERTY);
    type(label('Anteil 1'), '1/2');
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    expect(await screen.findByText(/Vom Server abgelehnt \(allocations\): die Anteile ergeben zusammen nicht genau 1\./)).toBeTruthy();
    expect(backend().financing.terms).toHaveLength(0);
    expect(backend().financing.sets).toHaveLength(0);
  });
});

describe('Realm isolation (ui-guide.md §7.3)', () => {
  it('the Loan of Realm B is not found in Realm A, and the Party of B is in no list of A', async () => {
    await openApp(backend(), loanPath(REALM_A, backend().financing.foreignLoanId));
    expect(await screen.findByText('Nicht gefunden')).toBeTruthy();
    expect(screen.queryByText('FREMD-1')).toBeNull();
    await go(FINANZIERUNG);
    await screen.findByText('In diesem Bestand gibt es noch kein Darlehen.');
    await settle();
    expect(screen.queryByRole('option', { name: FOREIGN_BANK_NAME })).toBeNull();
    expect(
      backend()
        .sent.filter((s) => s.path.startsWith('/api/v1/'))
        .every((s) => s.headers.get('organizationid') === REALM_A),
    ).toBe(true);
  });
});
