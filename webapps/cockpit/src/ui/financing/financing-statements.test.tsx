// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import { LOAN, LOAN_OTHER, loan, remainingDebt, statement } from '../../financing/fixtures.test-support';
import { loanPath } from '../../routing';
import { REALM_A, REALM_B } from '../../transactions/fixtures.test-support';
import { callsOf, financingArea, settle } from './financing.test-support';

/**
 * The tab „Bankbestätigungen“ of step F2 (Issue #409; ui-guide.md §6.8 „Bankbestätigung ist Betrag/Datum/Quelle, kein
 * PDF-Upload. Abweichung verändert keine Buchung.“; api-design.md §41.6): the statements with DE's comparison, and
 * „Bankbestätigung erfassen“ with its confirmation step, the `Idempotency-Key` of the intent, the field errors and every
 * refusal in German. Synthetic data only.
 */

const NBSP = ' ';
const euro = (amount: string) => `${amount}${NBSP}€`;
const LOAN_GET = `GET /api/v1/loans/${LOAN}`;
const LIST = `GET /api/v1/loans/${LOAN}/balance-statements`;
const CREATE = `POST /api/v1/loans/${LOAN}/balance-statements`;
const DEBT = `GET /api/v1/loans/${LOAN}/remaining-debt`;
const SETS = `GET /api/v1/loans/${LOAN}/allocations`;
const TAB = loanPath(REALM_A, LOAN, 'bankbestaetigungen');
const sent = (calls: ReturnType<typeof financingArea>['calls']) =>
  callsOf(calls, CREATE).map((call) => ({ body: JSON.parse(call.body ?? 'null') as unknown, key: call.headers.get('idempotency-key') }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const BODY = { statementDate: '2027-02-28', balance: { amount: '410.00', currency: 'EUR' }, source: 'Jahreskontoauszug 2027 (synthetisch)' };

async function fill() {
  await screen.findByRole('form', { name: 'Bankbestätigung erfassen' });
  type('Datum der Bestätigung', '2027-02-28');
  type('Saldo laut Bank in Euro', '410,00');
  type('Quelle', 'Jahreskontoauszug 2027 (synthetisch)');
}

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

describe('the statements (api-design.md §41.6)', () => {
  it('each with balance, source and the comparison as sent; a void one marked with its reason; no upload', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [LIST]: [
          () =>
            json(200, {
              items: [
                statement(),
                statement({
                  statementId: LOAN_OTHER,
                  status: 'VOID',
                  balance: { amount: '0.00', currency: 'EUR' },
                  comparison: { actualOnDate: { amount: '408.53', currency: 'EUR' }, difference: { amount: '-408.53', currency: 'EUR' } },
                  voidedAt: '2027-03-02T09:00:00.000Z',
                  voidReason: 'Falscher Auszug',
                }),
              ],
            }),
        ],
      },
      TAB,
    );
    const list = await screen.findByRole('list', { name: 'Bankbestätigungen' });
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first?.textContent).toContain(`Saldo laut Bank${euro('410,00')}`);
    expect(first?.textContent).toContain('QuelleJahreskontoauszug 2027 (synthetisch)');
    expect(first?.textContent).toContain(`Ist-Restschuld an dem Tag${euro('408,53')}Aus bestätigten Buchungen`);
    expect(first?.textContent).toContain(`Abweichung${euro('1,47')}Bank minus Ist; verändert keine Buchung.`);
    expect(first?.textContent).toContain('Gültig');
    expect(second?.textContent).toContain('Ungültig');
    expect(second?.textContent).toContain(`Abweichung${euro('-408,53')}`);
    expect(second?.textContent).toContain('Grund: Falscher Auszug');
    expect(urlOf(calls)).toEqual([`/api/v1/loans/${LOAN}/balance-statements`]);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('none yet; a void Loan reads none and offers no form; a statement of another Loan refuses the list', async () => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [LIST]: [() => json(200, { items: [] })] }, TAB);
    expect(await screen.findByText('Noch keine Bankbestätigung erfasst.')).toBeTruthy();
    cleanup();
    const voided = financingArea({ [LOAN_GET]: [() => json(200, loan({ status: 'VOID' }))] }, TAB);
    expect(await screen.findByText('Das Darlehen ist ungültig gesetzt und zählt nirgends: es hat keine Bankbestätigungen.')).toBeTruthy();
    expect(callsOf(voided.calls, LIST)).toHaveLength(0);
    expect(screen.queryByRole('form', { name: 'Bankbestätigung erfassen' })).toBeNull();
    cleanup();
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [LIST]: [() => json(200, { items: [statement({ loanId: LOAN_OTHER, source: 'FREMD' })] })] }, TAB);
    expect(await screen.findByText('Unerwartete Antwort')).toBeTruthy();
    expect(screen.queryByText('FREMD')).toBeNull();
    expect(screen.queryByRole('form', { name: 'Bankbestätigung erfassen' })).toBeNull();
  });

  it('Realm isolation: a Loan of another Realm shows no statements and asks for none', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan({ mreRealmId: REALM_B }))] }, TAB);
    expect(await screen.findByText('Antwort eines anderen Bestands')).toBeTruthy();
    expect(callsOf(calls, LIST)).toHaveLength(0);
  });

  const urlOf = (calls: ReturnType<typeof financingArea>['calls']) => callsOf(calls, LIST).map((call) => call.url);
});

describe('„Bankbestätigung erfassen“ (api-design.md §41.6)', () => {
  it('only the confirmation sends, once, with the key; the list and the remaining debt are read again', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [LIST]: [() => json(200, { items: [] }), () => json(200, { items: [statement()] })],
        [CREATE]: [() => json(201, statement())],
      },
      TAB,
    );
    await fill();
    click('Angaben prüfen');
    const dialog = screen.getByRole('dialog', { name: 'Bankbestätigung jetzt erfassen?' });
    expect(dialog.textContent).toContain(`Saldo ${euro('410,00')} am 28.02.2027`);
    expect(dialog.textContent).toContain('Quelle: Jahreskontoauszug 2027 (synthetisch)');
    expect(dialog.textContent).toContain('eine Abweichung verändert keine Buchung');
    expect(sent(calls)).toEqual([]);
    click('Bankbestätigung jetzt erfassen');
    click(/Bankbestätigung wird erfasst/);
    expect((await screen.findByRole('status')).textContent).toContain(`Bankbestätigung vom 28.02.2027 über ${euro('410,00')} erfasst.`);
    expect(sent(calls)).toEqual([{ body: BODY, key: 'key-1' }]);
    expect(callsOf(calls, CREATE)[0]?.headers.has('if-match')).toBe(false);
    await screen.findByRole('list', { name: 'Bankbestätigungen' });
    expect(callsOf(calls, LIST)).toHaveLength(2);
    expect(screen.getByLabelText<HTMLInputElement>('Quelle').value).toBe('');
  });

  it('after recording, „Überblick“ reads the remaining debt again, even where nothing goes stale by time (F2 mutation M24)', async () => {
    // Answers never go stale by time here: only the invalidation after recording makes „Überblick“ read again.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } });
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [SETS]: [() => json(200, { items: [] })],
        [DEBT]: [() => json(200, remainingDebt()), () => json(200, remainingDebt({ latestStatement: statement() }))],
        [LIST]: [() => json(200, { items: [] }), () => json(200, { items: [statement()] })],
        [CREATE]: [() => json(201, statement())],
      },
      loanPath(REALM_A, LOAN),
      { queryClient },
    );
    await screen.findByLabelText(/^Restschuld am/);
    expect(callsOf(calls, DEBT)).toHaveLength(1);
    const tabs = screen.getByRole('navigation', { name: 'Teile des Darlehens' });
    fireEvent.click(within(tabs).getByRole('link', { name: 'Bankbestätigungen' }));
    await fill();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    await screen.findByText(/Bankbestätigung vom 28\.02\.2027 über .* erfasst\./);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Teile des Darlehens' })).getByRole('link', { name: 'Überblick' }));
    await waitFor(() => expect(callsOf(calls, DEBT)).toHaveLength(2));
    expect((await screen.findByLabelText(/^Restschuld am/)).textContent).toContain('Jahreskontoauszug 2027 (synthetisch)');
  });

  it('„Abbrechen“ sends nothing and gives the focus back; what the form can know is said at the inputs', async () => {
    const { calls } = financingArea({ [LOAN_GET]: [() => json(200, loan())], [LIST]: [() => json(200, { items: [] })] }, TAB);
    await fill();
    click('Angaben prüfen');
    click('Abbrechen');
    await settle();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Angaben prüfen' }));
    type('Saldo laut Bank in Euro', '-5,00');
    type('Quelle', ' ');
    click('Angaben prüfen');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Der Saldo einer Bankbestätigung ist nicht negativ.')).toBeTruthy();
    expect(screen.getByLabelText('Saldo laut Bank in Euro').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Bitte die Quelle angeben, etwa „Jahreskontoauszug 2027“.')).toBeTruthy();
    expect(sent(calls)).toEqual([]);
  });

  it('a lost answer: „Erneut senden“ sends the same body with the same key; a changed input is a new intent', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [LIST]: [() => json(200, { items: [] }), () => json(200, { items: [statement()] })],
        [CREATE]: [() => envelope(503, 'SERVICE_UNAVAILABLE'), () => envelope(503, 'SERVICE_UNAVAILABLE'), () => json(201, statement())],
      },
      TAB,
    );
    await fill();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    await screen.findByRole('button', { name: 'Erneut senden' });
    click('Erneut senden');
    await waitFor(() => expect(sent(calls)).toHaveLength(2));
    await screen.findByRole('button', { name: 'Erneut senden' });
    type('Quelle', 'Saldenmitteilung 2027 (synthetisch)');
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    await screen.findByRole('status');
    expect(sent(calls)).toEqual([
      { body: BODY, key: 'key-1' },
      { body: BODY, key: 'key-1' },
      { body: { ...BODY, source: 'Saldenmitteilung 2027 (synthetisch)' }, key: 'key-2' },
    ]);
  });

  it('the field errors of §41.6 are bound to their inputs, in German', async () => {
    financingArea(
      {
        [LOAN_GET]: [() => json(200, loan())],
        [LIST]: [() => json(200, { items: [] })],
        [CREATE]: [
          () =>
            envelope(400, 'VALIDATION_ERROR', {
              fields: [
                { field: 'balance.amount', code: 'NEGATIVE_AMOUNT' },
                { field: 'source', code: 'TOO_LONG' },
                { field: 'statementDate', code: 'INVALID_FORMAT' },
              ],
            }),
        ],
      },
      TAB,
    );
    await fill();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    expect(await screen.findByText('Keine Bankbestätigung erfasst: der Server hat die Angaben abgelehnt. Die betroffenen Felder sind markiert.')).toBeTruthy();
    for (const label of ['Saldo laut Bank in Euro', 'Quelle', 'Datum der Bestätigung']) {
      expect(screen.getByLabelText(label).getAttribute('aria-invalid'), label).toBe('true');
    }
    expect(screen.queryByRole('button', { name: 'Erneut senden' })).toBeNull();
  });

  it.each([
    [422, 'STATEMENT_BEFORE_DEBT', { debtFrom: '2027-01-01' }, 'Die Bankbestätigung liegt vor dem Schuldbeginn des Darlehens (01.01.2027).'],
    [422, 'STATEMENT_AFTER_CLOSING', { closingDate: '2027-02-01' }, 'Das Darlehen ist zum 01.02.2027 abgeschlossen'],
    [409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status: 'VOID' }, 'Das Darlehen ist nicht mehr aktiv (Ungültig)'],
    [404, 'NOT_FOUND', { loanId: LOAN }, 'Das Darlehen ist in diesem Bestand nicht (mehr) vorhanden.'],
    [422, 'STATEMENT_FROM_THE_FUTURE', {}, 'Keine Bankbestätigung erfasst: der Server hat die Angaben abgelehnt (STATEMENT_FROM_THE_FUTURE).'],
  ] as const)('%s %s is said in German with its details', async (status, code, details, text) => {
    financingArea({ [LOAN_GET]: [() => json(200, loan())], [LIST]: [() => json(200, { items: [] })], [CREATE]: [() => envelope(status, code, details)] }, TAB);
    await fill();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    expect(await screen.findByText(text, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a closed Loan still takes a statement; the latest one is shown on „Überblick“ after it is recorded', async () => {
    const { calls } = financingArea(
      {
        [LOAN_GET]: [() => json(200, loan({ status: 'CLOSED', closingDate: '2027-04-30', closingReason: 'REPAID' }))],
        [LIST]: [() => json(200, { items: [] }), () => json(200, { items: [statement()] })],
        [CREATE]: [() => json(201, statement())],
        [DEBT]: [() => json(200, remainingDebt({ latestStatement: statement() }))],
        [`GET /api/v1/loans/${LOAN}/allocations`]: [() => json(200, { items: [] })],
        'GET /api/v1/property-references': [() => json(200, { items: [], page: 1, pageSize: 200, total: 0 })],
      },
      TAB,
    );
    await fill();
    click('Angaben prüfen');
    click('Bankbestätigung jetzt erfassen');
    await screen.findByRole('status');
    fireEvent.click(screen.getByRole('link', { name: 'Überblick' }));
    const figures = await screen.findByLabelText('Restschuld am 15.03.2027');
    expect(figures.textContent).toContain(`28.02.2027: ${euro('410,00')}`);
    expect(callsOf(calls, DEBT)).toHaveLength(1);
  });
});
