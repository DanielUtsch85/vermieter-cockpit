// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act as testingLibraryAct, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createDeClient } from '../../api/client';
import { countingTokens, envelope, json, routedFetch, type Call } from '../../api/fetch.test-support';
import type { TransactionDetailDto } from '../../api/transactions';
import { LOAN, LOAN_OTHER, loan, organization, paymentProposal } from '../../financing/fixtures.test-support';
import { createQueryClient } from '../../query';
import { category, detail, page, property, REALM_A, REALM_B, split, TX } from '../../transactions/fixtures.test-support';
import { TransactionsArea } from './TransactionsArea';

/**
 * Finanzierung F3 (Issue #409; ui-guide.md §6.8, api-design.md §41.5): in the split editor of an outflow a Loan is a
 * reference to choose, for `LOAN_INTEREST` and `LOAN_PRINCIPAL` only, and „Zinsen und Tilgung vorschlagen“ fills
 * the draft from `GET /loans/{id}/payment-proposal`. Nothing is saved before „Aufteilung speichern“, nothing confirmed.
 * The whole Buchungen area in jsdom with `fireEvent`, the real client over a routed fetch, synthetic data only.
 */

const act = testingLibraryAct as unknown as (callback: () => void | Promise<void>) => Promise<void>;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const NBSP = ' ';
const DETAIL = `GET /api/v1/transactions/${TX}`;
const LOANS = 'GET /api/v1/loans';
const PARTIES = 'GET /api/v1/parties';
const PROPOSAL = `GET /api/v1/loans/${LOAN}/payment-proposal`;
const PUT = `PUT /api/v1/transactions/${TX}/splits`;
const routeOf = (call: Call) => `${call.method} ${new URL(call.url, 'https://cockpit.internal').pathname}`;
const callsTo = (calls: readonly Call[], route: string) => calls.filter((call) => routeOf(call) === route);
const commands = (calls: readonly Call[]) => calls.filter((call) => call.method !== 'GET').map(routeOf);

const outflow = (overrides: Partial<TransactionDetailDto> = {}) =>
  json(
    200,
    detail({ direction: 'OUTFLOW', amount: { amount: '1000.00', currency: 'EUR' }, bookingDate: '2026-02-28', description: 'Rate Februar', ...overrides }),
    { etag: '"3"' },
  );
const CATEGORIES = [
  category(),
  category({ code: 'LOAN_INTEREST', name: 'Darlehenszinsen', categoryType: 'FINANCING' }),
  category({ code: 'LOAN_PRINCIPAL', name: 'Darlehenstilgung', categoryType: 'FINANCING' }),
];

function area(routes: Record<string, (() => Response)[]>) {
  const { fetch, calls } = routedFetch({
    'GET /api/v1/financial-accounts': [() => json(200, page([]))],
    'GET /api/v1/property-references': [() => json(200, page([property()]))],
    'GET /api/v1/financial-categories': [() => json(200, { items: CATEGORIES })],
    ...routes,
  });
  const client = createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TransactionsArea client={client} realmId={REALM_A} epoch={1} transactionId={TX} search="" />
    </QueryClientProvider>,
  );
  return calls;
}

const control = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const options = (id: string) => [...control(id).options].map((option) => option.value);
const sent = (call: Call | undefined) => JSON.parse(call?.body ?? '{}') as { splits: Record<string, unknown>[] };
const rows = () =>
  Array.from({ length: 10 }, (_, i) => control(`split-${i}-amount`))
    .filter((input) => input !== null)
    .map((input, i) => [control(`split-${i}-category`).value, input.value, control(`split-${i}-reference`).value, control(`split-${i}-loan`)?.value ?? null]);
const saved = (version: number) =>
  json(
    200,
    {
      transactionId: TX,
      amount: { amount: '1000.00', currency: 'EUR' },
      direction: 'OUTFLOW',
      status: 'CLASSIFIED',
      version,
      splits: [split({ amount: { amount: '1000.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', propertyReferenceId: null, loanId: LOAN })],
    },
    { etag: `"${version}"` },
  );

afterEach(cleanup);

describe('F3: a Loan as the reference of a split (lifts #333 for Loans; deposit and WEG stay as they are)', () => {
  it('offered for LOAN_INTEREST and LOAN_PRINCIPAL of an outflow only; VOID Loans are not offered; the first page of 200', async () => {
    const calls = area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan(), loan({ loanId: LOAN_OTHER, status: 'VOID', contractNumber: 'TB-ALT' })], { pageSize: 200 }))],
      [PARTIES]: [() => json(200, page([organization()], { pageSize: 200 }))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(Object.fromEntries(new URL(callsTo(calls, LOANS)[0]?.url ?? '', 'https://cockpit.internal').searchParams)).toEqual({ page: '1', pageSize: '200' });
    type(control('split-0-category'), 'RENT_BASE');
    expect(options('split-0-reference')).toEqual(['none', 'property']);
    type(control('split-0-category'), 'LOAN_PRINCIPAL');
    expect(options('split-0-reference')).toEqual(['none', 'property', 'loan']);
    type(control('split-0-reference'), 'loan');
    // Issue #420 point 3: what tells the Loan apart first, the lender named by the Parties (first page of 200).
    expect([...control('split-0-loan').options].map((o) => o.text)).toEqual([
      'Darlehen wählen',
      `TB-2026-001 · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026`,
    ]);
    expect([...control('vorschlag-darlehen').options].map((o) => o.text)).toEqual([
      'Darlehen wählen',
      `TB-2026-001 · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026`,
    ]);
    expect(Object.fromEntries(new URL(callsTo(calls, PARTIES)[0]?.url ?? '', 'https://cockpit.internal').searchParams)).toEqual({ page: '1', pageSize: '200' });
    // Without a Loan chosen nothing is saved: the row names it.
    expect(button('Aufteilung speichern').disabled).toBe(true);
    expect(screen.getByText('Darlehen wählen.')).toBeTruthy();
  });

  it('a principal-only split with its Loan is saved as such (Sondertilgung later, #410); nothing is confirmed', async () => {
    const calls = area({ [DETAIL]: [() => outflow()], [LOANS]: [() => json(200, page([loan()]))], [PUT]: [() => saved(4)] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    type(control('split-0-category'), 'LOAN_PRINCIPAL');
    type(control('split-0-reference'), 'loan');
    type(control('split-0-loan'), LOAN);
    fireEvent.click(button('Aufteilung speichern'));
    await waitFor(() => expect(commands(calls)).toEqual([PUT]));
    expect(sent(callsTo(calls, PUT)[0]).splits).toEqual([
      { amount: { amount: '1000.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', loanId: LOAN },
    ]);
    await screen.findByText(/^Aufteilung gespeichert \(Status/);
    expect(commands(calls)).toEqual([PUT]);
  });

  it('a Loan with another category is named and not saved; a refused Loan split is said in German', async () => {
    const calls = area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan()]))],
      [PUT]: [() => envelope(422, 'INVALID_LOAN_SPLIT', { position: 1, reason: 'DIRECTION' })],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    type(control('split-0-category'), 'LOAN_INTEREST');
    type(control('split-0-reference'), 'loan');
    type(control('split-0-loan'), LOAN);
    type(control('split-0-category'), 'RENT_BASE');
    expect(screen.getByText('Ein Darlehen passt nur zu den Kategorien Darlehenszinsen und Darlehenstilgung.')).toBeTruthy();
    expect(button('Aufteilung speichern').disabled).toBe(true);
    type(control('split-0-category'), 'LOAN_INTEREST');
    fireEvent.click(button('Aufteilung speichern'));
    expect(await screen.findByText('Teilbetrag 1: Ein Darlehen kann nur an einem Ausgang hängen.')).toBeTruthy();
    expect(commands(calls)).toEqual([PUT]);
  });

  it('an inflow reads no Loans and offers no Loan and no payment proposal', async () => {
    const calls = area({ [DETAIL]: [() => json(200, detail({ amount: { amount: '850.00', currency: 'EUR' } }), { etag: '"3"' })] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    type(control('split-0-category'), 'LOAN_INTEREST');
    expect(options('split-0-reference')).toEqual(['none', 'property']);
    expect(screen.queryByRole('button', { name: 'Zinsen und Tilgung vorschlagen' })).toBeNull();
    expect(callsTo(calls, LOANS)).toHaveLength(0);
  });

  it('Realm isolation: a Loan list of another Realm is refused, no Loan of it is offered', async () => {
    area({ [DETAIL]: [() => outflow()], [LOANS]: [() => json(200, page([loan({ mreRealmId: REALM_B })]))] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const section = screen.getByRole('region', { name: 'Darlehensrate' });
    expect(within(section).getByRole('alert').textContent).toContain('Antwort eines anderen Bestands');
    expect(options('vorschlag-darlehen')).toEqual(['']);
    type(control('split-0-category'), 'LOAN_INTEREST');
    type(control('split-0-reference'), 'loan');
    expect(options('split-0-loan')).toEqual(['']);
  });
});

describe('F3: Zinsen und Tilgung vorschlagen (§41.5; §6.8: only a proposal, no unattended split or confirm chain)', () => {
  it('reads the proposal for this Transaction and fills the draft only; saving stays „Aufteilung speichern“, confirming stays locked', async () => {
    const stored = [split({ amount: { amount: '1000.00', currency: 'EUR' } })];
    const calls = area({
      [DETAIL]: [() => outflow({ status: 'CLASSIFIED', splits: stored })],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [() => json(200, paymentProposal())],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(button('Buchung bestätigen').disabled).toBe(false);
    // The Realm's only Loan is chosen already.
    expect(control('vorschlag-darlehen').value).toBe(LOAN);
    fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
    await screen.findByText(/Vorschlag in den Entwurf übernommen/);
    expect(new URL(callsTo(calls, PROPOSAL)[0]?.url ?? '', 'https://cockpit.internal').search).toBe(`?transactionId=${TX}`);
    expect(rows()).toEqual([
      ['LOAN_INTEREST', '60,00', 'loan', LOAN],
      ['LOAN_PRINCIPAL', '940,00', 'loan', LOAN],
    ]);
    const proposal = screen.getByRole('region', { name: 'Darlehensrate' });
    const facts = proposal.querySelector('dl[aria-label="Zahlungsvorschlag"]')?.textContent ?? '';
    expect(facts).toContain('Aus dem Tilgungsplan (Plan aus Konditionen)');
    expect(facts).toContain(`Nr. 1 · 28.02.2026: Rate 1.000,00${NBSP}€, Restschuld vorher 10.000,00${NBSP}€`);
    expect(facts).toContain(`Aufteilung laut Plan (Gegenprobe)Zinsen 60,00${NBSP}€, Tilgung 940,00${NBSP}€`);
    expect(within(proposal).getByRole('list', { name: 'Vorgeschlagene Teilbeträge' }).textContent).toContain(`Nicht zugeordneter Rest0,00${NBSP}€`);
    expect(commands(calls)).toEqual([]);
    // The lock follows the draft by the editor's effect (`onDraftChange`), one render after the notice: wait for it.
    await waitFor(() => expect(button('Buchung bestätigen').disabled).toBe(true));
  });

  it('the purpose text as source, a rest as its own row and every flag in German, an unknown one with its code', async () => {
    const proposal = paymentProposal({
      amount: { amount: '1100.00', currency: 'EUR' },
      splits: [{ financialCategoryCode: 'LOAN_INTEREST', loanId: LOAN, amount: { amount: '60.00', currency: 'EUR' } }],
      unallocated: { amount: '1040.00', currency: 'EUR' },
      source: 'PURPOSE_TEXT',
      purposeFormat: 'BBBANK_LOAN_DEBIT',
      flags: [
        { code: 'AMOUNT_DIFFERS_FROM_SCHEDULE', details: { difference: { amount: '100.00', currency: 'EUR' } } },
        { code: 'AMOUNT_BELOW_INTEREST' },
        { code: 'REST_NOT_PLANNED' },
        { code: 'PURPOSE_SPLIT_NOT_MATCHING', details: { format: 'BBBANK_LOAN_DEBIT', stated: null } },
        {
          code: 'SPLIT_DIFFERS_FROM_SCHEDULE',
          details: {
            purposeText: { interest: { amount: '61.00', currency: 'EUR' }, principal: { amount: '939.00', currency: 'EUR' } },
            schedule: { interest: { amount: '60.00', currency: 'EUR' }, principal: { amount: '940.00', currency: 'EUR' } },
          },
        },
        { code: 'ALREADY_SPLIT' },
        { code: 'NEW_FLAG' } as never,
      ],
    });
    area({
      [DETAIL]: [() => outflow({ amount: { amount: '1100.00', currency: 'EUR' } })],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [() => json(200, proposal)],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
    await screen.findByText(/Vorschlag in den Entwurf übernommen/);
    expect(rows()).toEqual([
      ['LOAN_INTEREST', '60,00', 'loan', LOAN],
      ['', '1040,00', 'none', null],
    ]);
    const region = screen.getByRole('region', { name: 'Darlehensrate' });
    expect(region.textContent).toContain('Aus dem Verwendungszweck der Buchung (Darlehenslastschrift der BBBank): die Bank nennt Zinsen und Tilgung.');
    // Issue #420 point 4: one style in the card, each flag a warning Notice, without the word „Hinweis:“.
    const items = within(within(region).getByRole('list', { name: 'Hinweise zum Vorschlag' })).getAllByRole('listitem');
    expect(items.every((item) => item.firstElementChild?.className.includes('bg-warning-bg') === true)).toBe(true);
    expect(region.textContent).not.toContain('Hinweis:');
    expect(region.querySelector('[role="status"] > div')?.className).toContain('bg-info-bg');
    const flags = items.map((item) => item.textContent);
    expect(flags).toEqual([
      // VC-X-164 question 9: above the rate, #410's text (ui-guide.md §6.8).
      `100,00${NBSP}€ über der Rate, geht in die Tilgung (Sondertilgung in der Rate).`,
      'Die Zahlung deckt die Zinsen des Planeintrags nicht; vorgeschlagen sind Zinsen in Höhe der Zahlung, keine Tilgung.',
      'Der Planeintrag sieht nur Zinsen vor (tilgungsfrei); der Rest der Zahlung ist nicht verplant und bleibt als nicht zugeordneter Rest stehen.',
      'Der Verwendungszweck passt zu Darlehenslastschrift der BBBank, nennt aber keine lesbare Aufteilung. Vorgeschlagen ist die Aufteilung laut Plan.',
      `Die Aufteilung laut Verwendungszweck (Zinsen 61,00${NBSP}€, Tilgung 939,00${NBSP}€) weicht vom Plan ab (Zinsen 60,00${NBSP}€, Tilgung 940,00${NBSP}€). Vorgeschlagen ist die Aufteilung laut Verwendungszweck.`,
      'Die Buchung ist schon aufgeteilt; der Vorschlag beachtet die gespeicherte Aufteilung nicht.',
      'Hinweis des Servers ohne deutsche Beschreibung (NEW_FLAG).',
    ]);
    expect(region.textContent).toContain('Der Rest wird als eigene Zeile ohne Kategorie übernommen; bitte selbst zuordnen.');
  });

  it('a proposal for another Transaction or another Loan is refused and leaves the draft as it was', async () => {
    area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [
        () => json(200, paymentProposal({ transactionId: '00000000-0000-4000-8000-000000000000' })),
        () =>
          json(
            200,
            paymentProposal({ splits: [{ financialCategoryCode: 'LOAN_PRINCIPAL', loanId: LOAN_OTHER, amount: { amount: '1000.00', currency: 'EUR' } }] }),
          ),
      ],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const before = rows();
    for (let i = 0; i < 2; i += 1) {
      fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
      expect((await within(screen.getByRole('region', { name: 'Darlehensrate' })).findByRole('alert')).textContent).toContain('Unerwartete Antwort');
      expect(rows()).toEqual(before);
    }
  });

  it('refusals in German: no schedule with its end, not proposable, a VOID Loan', async () => {
    area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [
        () => envelope(409, 'CONFLICT', { reason: 'NO_SCHEDULE', endReason: 'NO_TERMS' }),
        () => envelope(409, 'CONFLICT', { reason: 'NOT_PROPOSABLE', direction: 'OUTFLOW', status: 'CONFIRMED' }),
        () => envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', loanId: LOAN, status: 'VOID' }),
      ],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const texts = [
      'Der Tilgungsplan des Darlehens hat keine Zahlung (Keine gültigen Konditionen: das Darlehen hat keinen Plan. Die Restschuld am Ende ist der Ursprungsbetrag.).',
      'Einen Vorschlag gibt es nur für einen noch nicht bestätigten Ausgang.',
      'Das Darlehen ist ungültig gesetzt; es nimmt keine Zahlung an.',
    ];
    for (const text of texts) {
      fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
      expect((await screen.findByText(new RegExp(text.slice(0, 30)))).textContent).toContain(text);
    }
  });

  it('a proposal for another amount than the Transaction is shown, not taken over', async () => {
    area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan()]))],
      [PROPOSAL]: [() => json(200, paymentProposal({ amount: { amount: '999.00', currency: 'EUR' } }))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const before = rows();
    fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
    expect(await screen.findByText(/er wurde nicht übernommen/)).toBeTruthy();
    expect(rows()).toEqual(before);
  });

  it('with several Loans none is guessed: the button waits for a choice', async () => {
    const calls = area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan(), loan({ loanId: LOAN_OTHER, contractNumber: null, status: 'CLOSED' })]))],
      [PARTIES]: [() => json(200, page([organization()]))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(control('vorschlag-darlehen').value).toBe('');
    // Without a contract number the option starts with the lender (Issue #420 point 3).
    expect([...control('vorschlag-darlehen').options].map((o) => o.text)).toEqual([
      'Darlehen wählen',
      `TB-2026-001 · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026`,
      `Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026 · abgeschlossen`,
    ]);
    expect(button('Zinsen und Tilgung vorschlagen').disabled).toBe(true);
    fireEvent.click(button('Zinsen und Tilgung vorschlagen'));
    expect(callsTo(calls, PROPOSAL)).toHaveLength(0);
  });
});

describe('VC-X-164: „Als Sondertilgung buchen“ (ui-guide.md §6.8; question 9, the confirmation adapted; only into the draft)', () => {
  const ask = () => screen.getByRole('group', { name: 'Als Sondertilgung buchen?' });

  it('the Rückfrage with the amount and the value date; „Ja“ puts one LOAN_PRINCIPAL row of the Loan into the draft, nothing is sent', async () => {
    const calls = area({
      [DETAIL]: [() => outflow({ amount: { amount: '5000.00', currency: 'EUR' }, bookingDate: '2027-02-16', valueDate: '2027-02-15' })],
      [LOANS]: [() => json(200, page([loan()]))],
      [PARTIES]: [() => json(200, page([organization()]))],
      [PUT]: [() => saved(4)],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    fireEvent.click(button('Als Sondertilgung buchen'));
    expect(ask().textContent).toContain(`Die Restschuld sinkt um 5.000,00${NBSP}€ ab dem 15.02.2027; der Tilgungsplan wird ab diesem Tag neu gerechnet.`);
    expect(ask().textContent).toContain(`DarlehenTB-2026-001 · Testbank Nord eG · 250.000,00${NBSP}€ · 15.01.2026`);
    expect(ask().textContent).toContain(`TeilbetragDarlehenstilgung: 5.000,00${NBSP}€`);
    expect(commands(calls)).toEqual([]);
    fireEvent.click(within(ask()).getByRole('button', { name: 'Ja, in den Entwurf übernehmen' }));
    expect(rows()).toEqual([['LOAN_PRINCIPAL', '5000,00', 'loan', LOAN]]);
    expect(screen.getByText(/^Als Sondertilgung in den Entwurf übernommen\. Noch ist nichts gespeichert/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Als Sondertilgung buchen?' })).toBeNull();
    expect(commands(calls)).toEqual([]);
    // Saved only with „Aufteilung speichern“, as one principal-only split of the Loan; nothing is confirmed.
    fireEvent.click(button('Aufteilung speichern'));
    await waitFor(() => expect(commands(calls)).toEqual([PUT]));
    expect(sent(callsTo(calls, PUT)[0]).splits).toEqual([
      { amount: { amount: '5000.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', loanId: LOAN },
    ]);
  });

  it('without a value date the booking date stands in (question 11); „Nein“ leaves the draft as it was', async () => {
    const calls = area({
      [DETAIL]: [() => outflow({ valueDate: null, bookingDate: '2027-02-16' })],
      [LOANS]: [() => json(200, page([loan()]))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    const before = rows();
    fireEvent.click(button('Als Sondertilgung buchen'));
    expect(ask().textContent).toContain(`Die Restschuld sinkt um 1.000,00${NBSP}€ ab dem 16.02.2027; der Tilgungsplan wird ab diesem Tag neu gerechnet.`);
    fireEvent.click(within(ask()).getByRole('button', { name: 'Nein' }));
    expect(rows()).toEqual(before);
    expect(screen.getByText('Nicht übernommen; der Entwurf ist unverändert.')).toBeTruthy();
    expect(commands(calls)).toEqual([]);
  });

  it('with several Loans none is guessed; another Loan chosen closes an open Rückfrage; an inflow offers nothing', async () => {
    area({
      [DETAIL]: [() => outflow()],
      [LOANS]: [() => json(200, page([loan(), loan({ loanId: LOAN_OTHER, contractNumber: 'TB-ZWEI' })]))],
    });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(button('Als Sondertilgung buchen').disabled).toBe(true);
    type(control('vorschlag-darlehen'), LOAN_OTHER);
    fireEvent.click(button('Als Sondertilgung buchen'));
    expect(ask().textContent).toContain('TB-ZWEI');
    type(control('vorschlag-darlehen'), LOAN);
    expect(screen.queryByRole('group', { name: 'Als Sondertilgung buchen?' })).toBeNull();
    cleanup();
    area({ [DETAIL]: [() => json(200, detail({ direction: 'INFLOW' }), { etag: '"3"' })], [LOANS]: [() => json(200, page([loan()]))] });
    await screen.findByRole('form', { name: 'Aufteilung bearbeiten' });
    await settle();
    expect(screen.queryByRole('button', { name: 'Als Sondertilgung buchen' })).toBeNull();
  });
});
