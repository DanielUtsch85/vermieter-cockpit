// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import { allocationSet, BANK, INACTIVE, KAI, LOAN, loan, NORA, PROPERTY_2, terms } from '../../financing/fixtures.test-support';
import { loanPath, newLoanPath } from '../../routing';
import { page, property, PROPERTY, REALM_A } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * The three forms of step F1 (Issue #409; api-design.md §41.1–§41.3): each checks what it can know, asks before it sends
 * (ConfirmStep), sends one `POST` with the `Idempotency-Key` of the intent, retries a lost answer with the same key and
 * body, binds the server's field errors to its inputs and says each `422` and `409` of §41 in German. Synthetic data only.
 */

const NBSP = ' ';
const CREATE = 'POST /api/v1/loans';
const TERMS_POST = `POST /api/v1/loans/${LOAN}/terms`;
const TERMS_GET = `GET /api/v1/loans/${LOAN}/terms`;
const SETS_POST = `POST /api/v1/loans/${LOAN}/allocations`;
const SETS_GET = `GET /api/v1/loans/${LOAN}/allocations`;
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const sent = (calls: ReturnType<typeof financingArea>['calls'], route: string) =>
  callsOf(calls, route).map((call) => ({ body: JSON.parse(call.body ?? 'null') as unknown, key: call.headers.get('idempotency-key') }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function fillLoan() {
  await screen.findByRole('form', { name: 'Darlehen anlegen' });
  type('Kreditgeber', BANK);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Nora Nehmer' }));
  type('Ursprungsbetrag in Euro', '250.000,00');
  type('Vertragsdatum', '2026-01-15');
  type('Auszahlung (optional)', '2026-02-01');
}

const LOAN_BODY = {
  lenderPartyId: BANK,
  borrowerPartyIds: [NORA],
  principalOriginal: { amount: '250000.00', currency: 'EUR' },
  startDate: '2026-01-15',
  disbursementDate: '2026-02-01',
};

describe('„Darlehen anlegen“ (api-design.md §41.1)', () => {
  it('only active Parties are offered; the confirmation names what is stored; only its confirm sends, once', async () => {
    const { calls } = financingArea({ [CREATE]: [() => json(201, loan({ borrowerPartyIds: [NORA] }))] }, newLoanPath(REALM_A));
    await fillLoan();
    expect(screen.queryByRole('option', { name: 'Ina Inaktiv' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Ina Inaktiv' })).toBeNull();
    click('Angaben prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Darlehen jetzt anlegen?' });
    expect(dialog.textContent).toContain('Kreditgeber: Testbank Nord eG');
    expect(dialog.textContent).toContain('Darlehensnehmer: Nora Nehmer');
    expect(dialog.textContent).toContain(`Ursprungsbetrag: 250.000,00${NBSP}€`);
    expect(dialog.textContent).toContain('Auszahlung: 01.02.2026 · Fälligkeit: nicht angegeben');
    expect(callsOf(calls, CREATE)).toHaveLength(0);
    click('Abbrechen');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Angaben prüfen');
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    click('Darlehen wird angelegt …');
    const done = await screen.findByRole('status');
    expect(done.textContent).toContain(`Darlehen bei Testbank Nord eG über 250.000,00${NBSP}€ angelegt (Vertragsdatum 15.01.2026).`);
    expect(sent(calls, CREATE)).toEqual([{ body: LOAN_BODY, key: 'key-1' }]);
    expect(callsOf(calls, CREATE)[0]?.headers.has('if-match')).toBe(false);
    expect(within(done).getByRole('link', { name: 'Darlehen öffnen' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN));
    expect(within(done).getByRole('link', { name: 'Konditionen erfassen' }).getAttribute('href')).toBe(loanPath(REALM_A, LOAN, 'konditionen'));
  });

  it('what the form can know is said at the inputs, and nothing is sent', async () => {
    const { calls } = financingArea({}, newLoanPath(REALM_A));
    await screen.findByRole('form', { name: 'Darlehen anlegen' });
    type('Kreditgeber', BANK);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Testbank Nord eG' }));
    type('Ursprungsbetrag in Euro', '1.234');
    click('Angaben prüfen');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Der Kreditgeber kann nicht zugleich Darlehensnehmer sein.')).toBeTruthy();
    expect(screen.getByText('Kein Betrag: bitte wie 250.000,00 oder 250000 schreiben.')).toBeTruthy();
    expect(screen.getByText('Bitte das Vertragsdatum angeben.')).toBeTruthy();
    expect(screen.getByLabelText('Ursprungsbetrag in Euro').getAttribute('aria-invalid')).toBe('true');
    expect(callsOf(calls, CREATE)).toHaveLength(0);
  });

  it('a lost answer: „Erneut senden“ sends the same body with the same key; a changed input is a new intent', async () => {
    const { calls } = financingArea(
      { [CREATE]: [() => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => envelope(503, 'EXTERNAL_SYSTEM_ERROR'), () => json(201, loan())] },
      newLoanPath(REALM_A),
    );
    await fillLoan();
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    expect(await screen.findByText(/Ob das Darlehen angelegt wurde, ist unklar/)).toBeTruthy();
    click('Erneut senden');
    await waitFor(() => expect(callsOf(calls, CREATE)).toHaveLength(2));
    await screen.findByRole('button', { name: 'Erneut senden' });
    type('Vertragsdatum', '2026-01-16');
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    await screen.findByText(/Darlehen bei Testbank Nord eG über/);
    expect(sent(calls, CREATE)).toEqual([
      { body: LOAN_BODY, key: 'key-1' },
      { body: LOAN_BODY, key: 'key-1' },
      { body: { ...LOAN_BODY, startDate: '2026-01-16' }, key: 'key-2' },
    ]);
  });

  it('the server field errors of §41.1 are bound to their inputs, in German', async () => {
    financingArea(
      {
        [CREATE]: [
          () =>
            envelope(400, 'VALIDATION_ERROR', {
              fields: [
                { field: 'disbursementDate', code: 'BEFORE_START_DATE' },
                { field: 'maturityDate', code: 'NOT_AFTER_DISBURSEMENT' },
                { field: 'borrowerPartyIds.0', code: 'LENDER_IS_BORROWER' },
                { field: 'principalOriginal.amount', code: 'NOT_POSITIVE' },
              ],
            }),
        ],
      },
      newLoanPath(REALM_A),
    );
    await fillLoan();
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    expect(await screen.findByText('Kein Darlehen angelegt: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.')).toBeTruthy();
    expect(screen.getByLabelText('Auszahlung (optional)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByText('Vom Server abgelehnt: liegt vor dem Vertragsdatum.')).toHaveLength(1);
    expect(screen.getAllByText(/muss nach der Auszahlung liegen/).length).toBeGreaterThan(0);
    expect(screen.getByText('Vom Server abgelehnt: der Kreditgeber kann nicht zugleich Darlehensnehmer sein.')).toBeTruthy();
    expect(screen.getByText('Vom Server abgelehnt: muss größer als 0 sein.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Code (BEFORE_START_DATE|NOT_AFTER_DISBURSEMENT|LENDER_IS_BORROWER|NOT_POSITIVE)/);
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
  });

  it.each([
    [
      () => envelope(422, 'PARTY_INACTIVE', { partyId: INACTIVE }),
      'Kein Darlehen angelegt. Eine gewählte Person ist deaktiviert und bekommt keine neue Rolle.',
    ],
    [() => envelope(404, 'NOT_FOUND', { partyId: KAI }), 'Kein Darlehen angelegt. Eine gewählte Person ist in diesem Bestand nicht (mehr) vorhanden.'],
    [() => envelope(404, 'NOT_FOUND', { acquisitionId: KAI }), 'Kein Darlehen angelegt. Der gewählte Erwerb ist in diesem Bestand nicht (mehr) vorhanden.'],
    [() => envelope(409, 'CONFLICT'), 'Kein Darlehen angelegt: derselbe Vorgang wurde schon mit anderen Angaben gesendet.'],
  ])('a refusal says what it means for the Loan (%#)', async (answer, text) => {
    financingArea({ [CREATE]: [answer] }, newLoanPath(REALM_A));
    await fillLoan();
    click('Angaben prüfen');
    click('Darlehen jetzt anlegen');
    expect((await screen.findByRole('alert')).textContent).toContain(text);
  });

  it('a Realm without an active Party says so and offers no form', async () => {
    financingArea({ 'GET /api/v1/parties': [() => json(200, page([]))] }, newLoanPath(REALM_A));
    expect(await screen.findByText(/Dieser Bestand hat noch keine aktive Person/)).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Darlehen anlegen' })).toBeNull();
  });
});

const TERMS_BODY = {
  validFrom: '2026-02-01',
  interestRate: '3.45',
  repaymentModel: 'ANNUITY',
  scheduledPayment: { amount: '1135.42', currency: 'EUR' },
  firstPaymentDate: '2026-02-28',
  paymentIntervalMonths: 3,
};

async function fillTerms() {
  await screen.findByRole('form', { name: 'Periode anhängen' });
  type('Gültig ab', '2026-02-01');
  type('Zinssatz in % p. a.', '3,45');
  type('Rate in Euro', '1.135,42');
  type('Zahlungsintervall', '3');
  type('Erste Zahlung', '2026-02-28');
}

describe('„Neue Periode anhängen“ (api-design.md §41.2)', () => {
  it('sends the period after the confirmation and reads the periods again; „Restschuld zu Beginn“ only for a follow-up', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [TERMS_GET]: [() => json(200, { items: [] }), () => json(200, { items: [terms()] })],
        [TERMS_POST]: [() => json(201, terms())],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await fillTerms();
    expect(screen.queryByLabelText(/Restschuld zu Beginn/)).toBeNull();
    click('Angaben prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Periode jetzt anhängen?' });
    expect(dialog.textContent).toContain(`Gültig ab 01.02.2026, Zinssatz 3,45${NBSP}% p. a., Annuität`);
    expect(dialog.textContent).toContain(`Rate: 1.135,42${NBSP}€, vierteljährlich, erste Zahlung am 28.02.2026`);
    click('Periode jetzt anhängen');
    expect((await screen.findByRole('status')).textContent).toContain('Periode ab 01.02.2026 angehängt');
    expect(sent(calls, TERMS_POST)).toEqual([{ body: TERMS_BODY, key: 'key-1' }]);
    await screen.findByRole('list', { name: 'Perioden' });
    expect(callsOf(calls, TERMS_GET)).toHaveLength(2);
    expect(screen.getByLabelText('Restschuld zu Beginn in Euro (optional)')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Gültig ab').value).toBe('');
  });

  it('a Loan whose only period is void has no follow-up: no „Restschuld zu Beginn“ (aus dem Review von #411)', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [TERMS_GET]: [() => json(200, { items: [terms({ status: 'VOID', voidedAt: '2026-02-02T09:00:00.000Z', voidReason: 'Tippfehler' })] })],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await screen.findByRole('form', { name: 'Periode anhängen' });
    expect(screen.getByRole('list', { name: 'Perioden' }).textContent).toContain('Ungültig');
    expect(screen.queryByLabelText(/Restschuld zu Beginn/)).toBeNull();
  });

  it('interest only hides the payment and sends none', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [TERMS_GET]: [() => json(200, { items: [] }), () => json(200, { items: [] })],
        [TERMS_POST]: [() => json(201, terms())],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await fillTerms();
    type('Tilgungsart', 'INTEREST_ONLY');
    expect(screen.queryByLabelText('Rate in Euro')).toBeNull();
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    await screen.findByRole('status');
    const { scheduledPayment: _payment, ...rest } = TERMS_BODY;
    expect(sent(calls, TERMS_POST)).toEqual([{ body: { ...rest, repaymentModel: 'INTEREST_ONLY' }, key: 'key-1' }]);
  });

  it.each([
    ['TERMS_BEFORE_DEBT', { debtFrom: '2026-02-01' }, 'Die Periode beginnt vor dem Schuldbeginn des Darlehens (01.02.2026).'],
    ['TERMS_NOT_APPENDED', { lastValidFrom: '2026-02-01' }, 'nach dem Beginn der letzten gültigen Periode (01.02.2026) liegen.'],
    ['PREVIOUS_TERMS_WITHOUT_PAYMENT', { termsId: LOAN, firstPaymentDate: '2026-02-28' }, 'nach ihrer ersten Zahlung (28.02.2026) liegen.'],
    ['PRINCIPAL_AT_START_ON_FIRST_TERMS', undefined, '„Restschuld zu Beginn“ gibt es erst für eine Folgeperiode'],
    [
      'PRINCIPAL_AT_START_EXCEEDS_ORIGINAL',
      { principalOriginal: { amount: '250000.00', currency: 'EUR' } },
      `über dem Ursprungsbetrag des Darlehens (250.000,00${NBSP}€).`,
    ],
    [
      'PAYMENT_DOES_NOT_COVER_INTEREST',
      { firstInterest: { amount: '718.75', currency: 'EUR' }, balance: { amount: '250000.00', currency: 'EUR' } },
      `${'718,75'}${NBSP}€ Zinsen auf 250.000,00${NBSP}€.`,
    ],
  ])('422 %s is said in German with its details', async (code, details, text) => {
    financingArea(
      { [LOAN_GET]: [() => json(200, loan())], [TERMS_GET]: [() => json(200, { items: [] })], [TERMS_POST]: [() => envelope(422, code, details)] },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await fillTerms();
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Keine Periode angehängt.');
    expect(alert.textContent).toContain(text);
    expect(alert.textContent).not.toContain('Erneut senden');
  });

  it('400 field codes of §41.2 are bound to their inputs; 409 LOAN_NOT_ACTIVE says the Loan takes nothing new', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [TERMS_GET]: [() => json(200, { items: [] })],
        [TERMS_POST]: [
          () =>
            envelope(400, 'VALIDATION_ERROR', {
              fields: [
                { field: 'firstPaymentDate', code: 'BEFORE_VALID_FROM' },
                { field: 'scheduledPayment', code: 'NOT_ALLOWED_FOR_MODEL' },
                { field: 'paymentIntervalMonths', code: 'OUT_OF_RANGE' },
              ],
            }),
          () => envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: 'CLOSED' }),
        ],
      },
      loanPath(REALM_A, LOAN, 'konditionen'),
    );
    await fillTerms();
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Erste Zahlung').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Vom Server abgelehnt: liegt vor „Gültig ab“.')).toBeTruthy();
    expect(screen.getByText('Vom Server abgelehnt: bei dieser Tilgungsart nicht vorgesehen.')).toBeTruthy();
    expect(screen.getByLabelText('Zahlungsintervall').getAttribute('aria-invalid')).toBe('true');
    click('Angaben prüfen');
    click('Periode jetzt anhängen');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Das Darlehen ist nicht mehr aktiv (Abgeschlossen)'));
  });
});

async function fillAllocation() {
  await screen.findByRole('form', { name: 'Zuordnung anhängen' });
  await settle();
  type('Gültig ab', '2026-02-01');
  type('Objekt 1', PROPERTY);
  type('Anteil 1', '1/2');
  click('Objekt hinzufügen');
  type('Objekt 2', PROPERTY_2);
  type('Anteil 2', ' 1 / 2 ');
}

const SET_BODY = {
  validFrom: '2026-02-01',
  basis: 'MANUAL',
  allocations: [
    { propertyReferenceId: PROPERTY, share: '1/2' },
    { propertyReferenceId: PROPERTY_2, share: '1/2' },
  ],
};

describe('„Neue Zuordnung anhängen“ (api-design.md §41.3, §58V)', () => {
  // A function: a route's answers are a queue that a test uses up.
  const properties = () => ({
    'GET /api/v1/property-references': [() => json(200, page([property(), property({ propertyReferenceId: PROPERTY_2, displayName: 'Testhaus Wohnung 2' })]))],
  });

  it('the shares as fractions from the linked objects; the confirmation lists them; one POST with the key', async () => {
    const { calls } = financingArea(
      {
        ...properties(),
        // The single read again after the set (VC-X-121: a set from the end of letting resolves its review).
        [LOAN_GET]: [() => json(200, loan()), () => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] }), () => json(200, { items: [allocationSet()] })],
        [SETS_POST]: [() => json(201, allocationSet())],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await fillAllocation();
    click('Angaben prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Zuordnung jetzt anhängen?' });
    expect(dialog.textContent).toContain('Testhaus Wohnung 1: 1/2');
    expect(dialog.textContent).toContain('Testhaus Wohnung 2: 1/2');
    click('Zuordnung jetzt anhängen');
    expect((await screen.findByRole('status')).textContent).toContain('Zuordnung ab 01.02.2026 angehängt (2 Objekte).');
    expect(sent(calls, SETS_POST)).toEqual([{ body: SET_BODY, key: 'key-1' }]);
    await screen.findByRole('list', { name: 'Zuordnungen' });
  });

  it('a part outside letting needs its evidence; both are sent', async () => {
    const { calls } = financingArea(
      {
        ...properties(),
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] }), () => json(200, { items: [] })],
        [SETS_POST]: [() => json(201, allocationSet())],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await fillAllocation();
    type('Anteil 2', '3/10');
    type('Anteil außerhalb der Vermietung (optional)', '1/5');
    click('Angaben prüfen');
    expect(screen.getByText('Mit einem Anteil außerhalb der Vermietung ist der Nachweis der Mittelverwendung Pflicht.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    type('Nachweise der Mittelverwendung', 'Auszahlungsbeleg (synthetisch)');
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await screen.findByRole('status');
    expect(sent(calls, SETS_POST)[0]?.body).toEqual({
      ...SET_BODY,
      allocations: [SET_BODY.allocations[0], { propertyReferenceId: PROPERTY_2, share: '3/10' }],
      outsideLetting: { share: '1/5' },
      useEvidence: ['Auszahlungsbeleg (synthetisch)'],
    });
  });

  it('SHARE_SUM_NOT_ONE and DUPLICATE are bound to the shares; 422 ALLOCATION_NOT_APPENDED names the date', async () => {
    financingArea(
      {
        ...properties(),
        [LOAN_GET]: [() => json(200, loan())],
        [SETS_GET]: [() => json(200, { items: [] })],
        [SETS_POST]: [
          () =>
            envelope(400, 'VALIDATION_ERROR', {
              fields: [
                { field: 'allocations', code: 'SHARE_SUM_NOT_ONE' },
                { field: 'allocations.1.propertyReferenceId', code: 'DUPLICATE' },
                { field: 'allocations.0.share', code: 'OUT_OF_RANGE' },
              ],
            }),
          () => envelope(422, 'ALLOCATION_NOT_APPENDED', { lastValidFrom: '2026-03-01' }),
          () => envelope(404, 'NOT_FOUND', { propertyReferenceId: PROPERTY_2 }),
        ],
      },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await fillAllocation();
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await screen.findByRole('alert');
    expect(screen.getByText(/Vom Server abgelehnt \(allocations\): die Anteile ergeben zusammen nicht genau 1\./)).toBeTruthy();
    expect(screen.getByText(/Vom Server abgelehnt \(allocations\.1\.propertyReferenceId\): doppelt angegeben\./)).toBeTruthy();
    expect(screen.getByText(/Vom Server abgelehnt \(allocations\.0\.share\): außerhalb des zulässigen Bereichs\./)).toBeTruthy();
    expect(screen.getByLabelText('Notizen (optional)').getAttribute('aria-invalid')).toBe('false');
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('nach dem Beginn der letzten gültigen Zuordnung (01.03.2026) liegen.'));
    click('Angaben prüfen');
    click('Zuordnung jetzt anhängen');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Ein gewähltes Objekt ist in diesem Bestand nicht (mehr) verknüpft.'));
  });

  it('a share that is no fraction is said at the shares and nothing is sent', async () => {
    const { calls } = financingArea(
      { ...properties(), [LOAN_GET]: [() => json(200, loan())], [SETS_GET]: [() => json(200, { items: [] })] },
      loanPath(REALM_A, LOAN, 'zuordnung'),
    );
    await fillAllocation();
    type('Anteil 2', '0,5');
    click('Angaben prüfen');
    expect(screen.getByText('Jeder Anteil ist ein Bruch wie 1/2 oder 3/10.')).toBeTruthy();
    click('Zeile 2 entfernen');
    expect(screen.queryByLabelText('Anteil 2')).toBeNull();
    expect(callsOf(calls, SETS_POST)).toHaveLength(0);
  });
});
