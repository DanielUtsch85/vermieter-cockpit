// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { TransactionDetailDto } from '../../api/transactions';
import { LOAN, LOAN_OTHER, loan, organization, paymentProposal } from '../../financing/fixtures.test-support';
import { createQueryClient } from '../../query';
import { category, detail, page, property, REALM_A, split, TX } from '../../transactions/fixtures.test-support';
import { financingKeys } from '../financing/FinancingArea';
import { TransactionsArea } from './TransactionsArea';

/**
 * Nachträge zu Finanzierung F3 (Issue #420): the detail names the Loan of a stored split as the editor does, the lender
 * comes from the financing area's read of the Parties (same key), and „Korrigieren“ of an outflow offers a Loan with the
 * split editor's rules. Two pins from the review of #415: no „übernommen“ while the editor is locked (M6), and the
 * financing reads are marked stale after a save (M8). The whole Buchungen area in jsdom with `fireEvent`, synthetic data.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const NBSP = ' ';
const NAME = `TB-2026-001 · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026`;
const DETAIL = `GET /api/v1/transactions/${TX}`;
const LOANS = 'GET /api/v1/loans';
const PARTIES = 'GET /api/v1/parties';
const PROPOSAL = `GET /api/v1/loans/${LOAN}/payment-proposal`;
const PUT = `PUT /api/v1/transactions/${TX}/splits`;
const CORRECT = `POST /api/v1/transactions/${TX}/correct`;
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const callsTo = (calls: readonly Call[], route: string) => calls.filter((call) => routeOf(call) === route);

const EUR = (amount: string) => ({ amount, currency: 'EUR' });
const outflow = (overrides: Partial<TransactionDetailDto> = {}) =>
  json(200, detail({ direction: 'OUTFLOW', amount: EUR('1000.00'), bookingDate: '2026-02-28', description: 'Rate Februar', ...overrides }), { etag: '"3"' });
const CATEGORIES = [
  category(),
  category({ code: 'LOAN_INTEREST', name: 'Darlehenszinsen', categoryType: 'FINANCING' }),
  category({ code: 'LOAN_PRINCIPAL', name: 'Darlehenstilgung', categoryType: 'FINANCING' }),
];
const LOAN_LIST = () => json(200, page([loan(), loan({ loanId: LOAN_OTHER, status: 'VOID', contractNumber: 'TB-ALT' })]));
const PARTY_LIST = () => json(200, page([organization()]));
/** An answer that waits for `gate`: what the page does while a request is still open. */
const later = (gate: Promise<void>, answer: () => Response) => () => gate.then(answer) as unknown as Response;

function area(routes: Record<string, (() => Response)[]>, queryClient: QueryClient = createQueryClient()) {
  const { fetch, calls } = routedFetch({
    'GET /api/v1/financial-accounts': [() => json(200, page([]))],
    'GET /api/v1/property-references': [() => json(200, page([property()]))],
    'GET /api/v1/financial-categories': [() => json(200, { items: CATEGORIES })],
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={queryClient}>
      <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={TX} search="" />
    </QueryClientProvider>,
  );
  return calls;
}

const control = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const options = (id: string) => [...control(id).options].map((option) => option.value);
const optionTexts = (id: string) => [...control(id).options].map((option) => option.text);

afterEach(cleanup);

describe('Issue #420 point 1 and 3: one name for a Loan in the detail, the editor and the card', () => {
  it('the stored split set names its Loan as the editor does; the id only in the title', async () => {
    const stored = [split({ amount: EUR('1000.00'), financialCategoryCode: 'LOAN_INTEREST', propertyReferenceId: null, loanId: LOAN })];
    area({ [DETAIL]: [() => outflow({ status: 'CLASSIFIED', splits: stored })], [LOANS]: [LOAN_LIST], [PARTIES]: [PARTY_LIST] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const table = screen.getByRole('region', { name: 'Aufteilung' });
    await waitFor(() => expect(table.textContent).toContain(`Darlehen: ${NAME}`));
    expect(table.querySelector(`span[title="${LOAN}"]`)?.textContent).toBe(NAME);
    expect(table.textContent).not.toContain(LOAN);
    expect(control('split-0-loan').selectedOptions[0]?.text).toBe(NAME);
    expect(control('vorschlag-darlehen').selectedOptions[0]?.text).toBe(NAME);
  });

  it('a corrected outflow (no editor, no correction) whose split names a VOID Loan reads the Loans to name it', async () => {
    const stored = [split({ amount: EUR('1000.00'), financialCategoryCode: 'LOAN_PRINCIPAL', propertyReferenceId: null, loanId: LOAN_OTHER })];
    area({
      [DETAIL]: [() => outflow({ status: 'CORRECTED', version: 6, confirmedAt: '2026-03-05T10:00:00.000Z', splits: stored })],
      [LOANS]: [LOAN_LIST],
      [PARTIES]: [PARTY_LIST],
    });
    const table = await screen.findByRole('region', { name: 'Aufteilung' });
    await waitFor(() => expect(table.textContent).toContain(`Darlehen: TB-ALT · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026 · ungültig`));
  });

  it('a Realm without Loans reads no Parties; an inflow without a Loan reads neither', async () => {
    const outflowCalls = area({ [DETAIL]: [() => outflow()], [LOANS]: [() => json(200, page([]))] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(callsTo(outflowCalls, LOANS)).toHaveLength(1);
    expect(callsTo(outflowCalls, PARTIES)).toHaveLength(0);
    cleanup();
    const inflowCalls = area({ [DETAIL]: [() => json(200, detail({ amount: EUR('850.00') }), { etag: '"3"' })] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(callsTo(inflowCalls, LOANS)).toHaveLength(0);
    expect(callsTo(inflowCalls, PARTIES)).toHaveLength(0);
  });

  it('the lender comes from the financing area read of the Parties, under the same key: a cached answer is not read again', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } });
    queryClient.setQueryData(financingKeys.parties(REALM_A, 1), { items: [organization()], page: 1, pageSize: 200, total: 1 });
    const calls = area({ [DETAIL]: [() => outflow()], [LOANS]: [() => json(200, page([loan()]))] }, queryClient);
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(optionTexts('vorschlag-darlehen')).toEqual(['Darlehen wählen', NAME]);
    expect(callsTo(calls, PARTIES)).toHaveLength(0);
  });
});

describe('Issue #420 point 5: a Loan in „Korrigieren“, with the split editor rules (§41.5: a wrong loanId is fixed by correct)', () => {
  const CONFIRMED = (splits = [split({ amount: EUR('1000.00'), financialCategoryCode: 'LOAN_INTEREST', propertyReferenceId: null })]) =>
    outflow({ status: 'CONFIRMED', version: 5, confirmedAt: '2026-03-05T10:00:00.000Z', splits });

  async function openCorrection() {
    fireEvent.click(await screen.findByRole('button', { name: 'Korrektur erfassen' }));
    type(control('korrektur-reason'), 'Darlehen vergessen');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aufteilung der Ersatzbuchung ändern' }));
  }

  it('the replacement split sends the chosen loanId; VOID is not offered; a refusal of the Loan is said in German', async () => {
    const calls = area({
      [DETAIL]: [() => CONFIRMED()],
      [LOANS]: [LOAN_LIST],
      [PARTIES]: [PARTY_LIST],
      [CORRECT]: [() => envelope(422, 'INVALID_LOAN_SPLIT', { position: 1, reason: 'CATEGORY' })],
    });
    await settle();
    await openCorrection();
    expect(options('korrektur-split-0-reference')).toEqual(['none', 'property', 'loan']);
    type(control('korrektur-split-0-reference'), 'loan');
    await waitFor(() => expect(optionTexts('korrektur-split-0-loan')).toEqual(['Darlehen wählen', NAME]));
    expect(button('Korrektur ausführen').disabled).toBe(true);
    type(control('korrektur-split-0-loan'), LOAN);
    fireEvent.click(button('Korrektur ausführen'));
    fireEvent.click(button('Jetzt korrigieren'));
    expect(await screen.findByText('Teilbetrag 1: Ein Teilbetrag mit Darlehen braucht die Kategorie Darlehenszinsen oder Darlehenstilgung.')).toBeTruthy();
    const body = JSON.parse(callsTo(calls, CORRECT)[0]?.body ?? '{}') as { replacement: Record<string, unknown> };
    expect(body.replacement).toEqual({ splits: [{ amount: EUR('1000.00'), financialCategoryCode: 'LOAN_INTEREST', loanId: LOAN }] });
  });

  it('a Loan only for the Loan categories, no object beside it, none chosen anew while the replacement is an inflow', async () => {
    area({ [DETAIL]: [() => CONFIRMED()], [LOANS]: [LOAN_LIST], [PARTIES]: [PARTY_LIST] });
    await settle();
    await openCorrection();
    type(control('korrektur-split-0-category'), 'RENT_BASE');
    expect(options('korrektur-split-0-reference')).toEqual(['none', 'property']);
    type(control('korrektur-split-0-category'), 'LOAN_PRINCIPAL');
    type(control('korrektur-split-0-reference'), 'loan');
    expect(control('korrektur-split-0-property')).toBeNull();
    expect(screen.getByText('Darlehen wählen.')).toBeTruthy();
    type(control('korrektur-split-0-loan'), LOAN);
    type(control('korrektur-direction'), 'INFLOW');
    // The chosen Loan stays visible and changeable; a further row is not offered one.
    expect(control('korrektur-split-0-reference').value).toBe('loan');
    expect(control('korrektur-split-0-loan').value).toBe(LOAN);
    fireEvent.click(button('Teilbetrag hinzufügen'));
    type(control('korrektur-split-1-category'), 'LOAN_PRINCIPAL');
    expect(options('korrektur-split-1-reference')).toEqual(['none', 'property']);
    type(control('korrektur-direction'), 'OUTFLOW');
    expect(options('korrektur-split-1-reference')).toEqual(['none', 'property', 'loan']);
  });
});

describe('review of #415, noted for later', () => {
  it('M6: a proposal that arrives while the editor is locked by a save is not taken over and does not say so', async () => {
    let openProposal = () => undefined as void;
    let openSave = () => undefined as void;
    const proposalGate = new Promise<void>((resolve) => (openProposal = resolve));
    const saveGate = new Promise<void>((resolve) => (openSave = resolve));
    const stored = [split({ amount: EUR('1000.00') })];
    area({
      [DETAIL]: [() => outflow({ status: 'CLASSIFIED', splits: stored })],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [later(proposalGate, () => json(200, paymentProposal()))],
      [PUT]: [later(saveGate, () => envelope(409, 'CONFLICT', { reason: 'TRANSACTION_FROZEN' }))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
    type(control('split-0-description'), 'gesperrt');
    fireEvent.click(button('Aufteilung speichern'));
    await screen.findByRole('button', { name: 'Wird gespeichert …' });
    openProposal();
    expect(await screen.findByText(/oder der Entwurf ist gerade gesperrt; er wurde nicht übernommen/)).toBeTruthy();
    expect(screen.queryByText(/Vorschlag in den Entwurf übernommen/)).toBeNull();
    expect(control('split-0-category').value).toBe('RENT_BASE');
    openSave();
    await settle();
  });

  it('M8: a saved split set marks the financing reads stale without reading them again', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } });
    const schedule = financingKeys.schedule(REALM_A, 1, LOAN);
    queryClient.setQueryData(schedule, { items: [] });
    const saved = json(
      200,
      {
        transactionId: TX,
        amount: EUR('1000.00'),
        direction: 'OUTFLOW',
        status: 'CLASSIFIED',
        version: 4,
        splits: [split({ amount: EUR('1000.00'), financialCategoryCode: 'LOAN_PRINCIPAL', propertyReferenceId: null, loanId: LOAN })],
      },
      { etag: '"4"' },
    );
    const calls = area({ [DETAIL]: [() => outflow(), () => outflow()], [LOANS]: [() => json(200, page([loan()]))], [PUT]: [() => saved] }, queryClient);
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(queryClient.getQueryState(schedule)?.isInvalidated).toBe(false);
    type(control('split-0-category'), 'LOAN_PRINCIPAL');
    type(control('split-0-reference'), 'loan');
    type(control('split-0-loan'), LOAN);
    fireEvent.click(button('Aufteilung speichern'));
    await screen.findByText(/^Aufteilung gespeichert \(Status/);
    expect(queryClient.getQueryState(schedule)?.isInvalidated).toBe(true);
    expect(calls.filter((call) => routeOf(call).startsWith('GET /api/v1/loans/'))).toHaveLength(0);
  });
});
