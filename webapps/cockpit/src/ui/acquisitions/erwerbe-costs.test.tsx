// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AcquisitionCostDto, AcquisitionPaymentsDto } from '../../api/acquisition-costs';
import type { AcquisitionDto } from '../../api/acquisitions';
import { envelope, json, type Call } from '../../api/fetch.test-support';
import { ACQ, cost, COST, COST_2, draft, payment, PAYMENT, PAYMENT_2, paymentsOf } from '../../erwerbe/fixtures.test-support';
import { KAI } from '../../financing/fixtures.test-support';
import { acquisitionPath, transactionPath } from '../../routing';
import { listItem, page, PROPERTY, REALM_A, TX, TX_REPLACEMENT } from '../../transactions/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { erwerbeArea, ownershipReads } from './acquisitions.test-support';

/**
 * The tab „Kosten und Zahlungen“ (VC-X-128 rule 7, decided question 5; tests 6 and 9; edge cases 5, 6, 10; mutations 1, 4,
 * 8, 9): the price row first, every figure as sent, „Kosten erfassen“, „Ungültig setzen“, „Zahlung verknüpfen“ with the
 * booking chooser and „Lösen“, each with its Rückfrage and its refusals in words. Synthetic data only.
 */

const GET = `GET /api/v1/acquisitions/${ACQ}`;
const COSTS = `GET /api/v1/acquisitions/${ACQ}/costs`;
const PAYMENTS = `GET /api/v1/acquisitions/${ACQ}/payments`;
const BOOKINGS = 'GET /api/v1/transactions';
const HISTORY = `GET /api/v1/property-references/${PROPERTY}/ownerships`;
const cmd = (tail: string) => `POST /api/v1/acquisitions/${ACQ}/${tail}`;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
const sent = (calls: Call[], route: string) =>
  callsOf(calls, route).map((call) => ({
    ifMatch: call.headers.get('if-match'),
    key: call.headers.get('idempotency-key'),
    body: JSON.parse(call.body ?? 'null') as unknown,
  }));
const card = (name: string) => screen.getByRole('listitem', { name });
const value = (scope: HTMLElement, label: string) =>
  within(scope)
    .getByText(label, { selector: 'dt' })
    .nextElementSibling?.textContent?.replace(/\u00a0/g, ' ');
/** The direct items of a list (a card's own lists hold items too). */
const itemsOf = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .filter((li) => li.parentElement === list);

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

const times = <T,>(n: number, answer: () => T) => Array.from({ length: n }, () => answer);

function reads(options: { acquisition?: AcquisitionDto; costs?: readonly AcquisitionCostDto[]; payments?: AcquisitionPaymentsDto } = {}) {
  const a = options.acquisition ?? draft();
  return {
    [GET]: times(6, () => json(200, a, { etag: `"${a.version}"` })),
    [COSTS]: times(6, () => json(200, { items: options.costs ?? [cost()] })),
    [PAYMENTS]: times(6, () => json(200, options.payments ?? paymentsOf([]))),
    [HISTORY]: ownershipReads(() => json(200, page([], { pageSize: 200 }))),
  };
}

async function tab(routes: Record<string, (() => Response)[]>) {
  const area = erwerbeArea({ ...reads(), ...routes }, acquisitionPath(REALM_A, ACQ, 'kosten'));
  await screen.findByRole('region', { name: 'Kosten' });
  await settle();
  return area;
}

describe('the list (rule 7, test 6; mutation 4)', () => {
  it('the price row first, then the costs; `paidAmount` and `paymentStatus` as sent, never summed from the payments', async () => {
    // The payments sum to 1.000,00, the price says 2.500,00 paid: the cockpit shows what the backend sends.
    const payments = paymentsOf([payment(), payment({ paymentId: PAYMENT_2, amount: { amount: '0.00', currency: 'EUR' } })], {
      paidAmount: { amount: '2500.00', currency: 'EUR' },
      paymentStatus: 'PARTIALLY_PAID',
    });
    await tab(reads({ payments, costs: [cost({ counterpartyPartyId: KAI, paidAmount: { amount: '700.00', currency: 'EUR' }, paymentStatus: 'PAID' })] }));
    const items = itemsOf(screen.getByRole('list', { name: 'Kaufpreis und Kosten' }));
    expect(items.map((li) => li.getAttribute('aria-label'))).toEqual(['Kaufpreis', 'Notar']);
    expect(value(card('Kaufpreis'), 'erwartet')).toBe('250.000,00 €');
    expect(value(card('Kaufpreis'), 'bezahlt')).toBe('2.500,00 €');
    expect(value(card('Kaufpreis'), 'Status')).toBe('teilweise bezahlt');
    expect(value(card('Notar'), 'erwartet')).toBe('1.500,00 €');
    expect(value(card('Notar'), 'bezahlt')).toBe('700,00 €');
    expect(value(card('Notar'), 'Status')).toBe('bezahlt');
    expect(value(card('Notar'), 'Datum')).toBe('05.03.2026');
    expect(value(card('Notar'), 'Gegenpartei')).toBe('Kai Kreditnehmer');
  });

  it('a VOID cost only on request, marked „ungültig“', async () => {
    await tab(reads({ costs: [cost(), cost({ costId: COST_2, category: 'BROKER', status: 'VOID', voidReason: 'Doppelt', paymentStatus: null })] }));
    expect(screen.queryByRole('listitem', { name: 'Makler' })).toBeNull();
    fireEvent.click(screen.getByLabelText('Ungültige Kosten zeigen (1)'));
    expect(within(card('Makler')).getByText('ungültig')).toBeTruthy();
    expect(value(card('Makler'), 'Grund der Ungültigkeit')).toBe('Doppelt');
    expect(within(card('Makler')).queryByRole('button', { name: 'Ungültig setzen' })).toBeNull();
  });

  it('each payment links its booking; „zählt“, „zählt nicht“ with the reason; a corrected booking links its replacement, a reversed one does not (edge case 5; mutation 8)', async () => {
    const payments = paymentsOf([
      payment(),
      payment({
        paymentId: PAYMENT_2,
        acquisitionCostId: COST,
        counting: false,
        notCountingReason: 'TRANSACTION_CORRECTED',
        replacementTransactionId: TX_REPLACEMENT,
      }),
    ]);
    await tab(reads({ payments }));
    const [first, second] = itemsOf(screen.getByRole('list', { name: 'Verknüpfte Zahlungen' }));
    if (first === undefined || second === undefined) throw new Error('two payments');
    expect(
      within(first)
        .getByRole('link', { name: /^Buchung / })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, TX));
    expect(value(first, 'für')).toBe('Kaufpreis');
    expect(value(first, 'Zählt')).toBe('zählt');
    expect(value(second, 'für')).toBe('Notar');
    expect(within(second).getByText('zählt nicht: Buchung korrigiert oder storniert')).toBeTruthy();
    expect(within(second).getByText(/Die Buchung wurde korrigiert\. Diese Zahlung lösen und die Ersatzbuchung verknüpfen\./)).toBeTruthy();
    expect(within(second).getByRole('link', { name: 'Ersatzbuchung' }).getAttribute('href')).toBe(transactionPath(REALM_A, TX_REPLACEMENT));
    cleanup();
    await tab(reads({ payments: paymentsOf([payment({ counting: false, notCountingReason: 'TRANSACTION_CORRECTED', replacementTransactionId: null })]) }));
    expect(screen.getByText('zählt nicht: Buchung korrigiert oder storniert')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ersatzbuchung' })).toBeNull();
  });

  it('a CANCELLED Acquisition is read-only (edge case 10)', async () => {
    await tab(
      reads({ acquisition: draft({ status: 'CANCELLED' }), payments: paymentsOf([payment({ counting: false, notCountingReason: 'ACQUISITION_CANCELLED' })]) }),
    );
    expect(screen.getByText('Storniert: Kosten und Zahlungen zählen nicht.')).toBeTruthy();
    expect(screen.getByText('zählt nicht: Erwerb storniert')).toBeTruthy();
    for (const name of ['Kosten erfassen', 'Ungültig setzen', 'Zahlung verknüpfen', 'Lösen']) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('the commands (rules 7 and 10, test 9; mutations 1 and 9)', () => {
  it('„Kosten erfassen“: nothing before „Ja“, the body as entered with one key; „Erneut senden“ reuses it', async () => {
    const { calls } = await tab({ [cmd('costs')]: [() => json(503, {}), () => json(201, cost({ costId: COST_2 }))] });
    click('Kosten erfassen');
    click('Angaben prüfen');
    expect(screen.getByText('Bitte eine Art wählen.')).toBeTruthy();
    expect(screen.getByText('Bitte einen Betrag über 0 angeben, z. B. 1500,00.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'REAL_ESTATE_TRANSFER_TAX' } });
    type('Betrag', '12.500,00');
    type('Datum (optional)', '2026-03-10');
    fireEvent.change(screen.getByLabelText('Gegenpartei (optional)'), { target: { value: KAI } });
    type('Quellen (optional, eine je Zeile)', 'Bescheid (synthetisch)');
    click('Angaben prüfen');
    expect(screen.getByText('Art: Grunderwerbsteuer')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    click('Ja, Kosten erfassen');
    await screen.findByRole('button', { name: 'Erneut senden' });
    click('Erneut senden');
    await settle();
    const body = {
      category: 'REAL_ESTATE_TRANSFER_TAX',
      amount: { amount: '12500.00', currency: 'EUR' },
      incurredDate: '2026-03-10',
      counterpartyPartyId: KAI,
      sourceReferences: ['Bescheid (synthetisch)'],
    };
    expect(sent(calls, cmd('costs'))).toEqual([
      { ifMatch: null, key: 'key-1', body },
      { ifMatch: null, key: 'key-1', body },
    ]);
  });

  it('„Ungültig setzen“: the reason required, If-Match from the cost; `COST_HAS_PAYMENTS` names the payments with links', async () => {
    const { calls } = await tab({
      ...reads({ payments: paymentsOf([payment({ acquisitionCostId: COST })]) }),
      [cmd(`costs/${COST}/void`)]: [() => envelope(409, 'CONFLICT', { reason: 'COST_HAS_PAYMENTS', paymentIds: [PAYMENT] })],
    });
    click('Ungültig setzen');
    click('Weiter');
    expect(screen.getByText('Ein Grund ist Pflicht.')).toBeTruthy();
    type('Grund', '   ');
    click('Weiter');
    expect(writes(calls)).toEqual([]);
    type('Grund', 'Doppelt erfasst');
    click('Weiter');
    click('Ja, ungültig setzen');
    expect(await screen.findByText(/Nicht ungültig gesetzt\. An diesen Kosten hängen Zahlungen\. Zuerst die Zahlungen lösen\./)).toBeTruthy();
    const linked = within(card('Notar')).getByRole('list', { name: 'Verknüpfte Zahlungen' });
    expect(
      within(linked)
        .getByRole('link', { name: /^Zahlung über 1\.000,00\s€$/ })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, TX));
    expect(sent(calls, cmd(`costs/${COST}/void`))).toEqual([{ ifMatch: '"1"', key: null, body: { reason: 'Doppelt erfasst' } }]);
  });

  it('an unlinked payment stays readable and offers no „Lösen“', async () => {
    await tab(
      reads({
        payments: paymentsOf([
          payment({ counting: false, notCountingReason: 'UNLINKED', unlinkedAt: '2026-04-03T09:00:00.000Z', unlinkReason: 'Falsche Buchung' }),
        ]),
      }),
    );
    expect(screen.getByText(`Buchung ${TX.slice(0, 8)}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lösen' })).toBeNull();
  });

  it('„Lösen“: If-Match from the payment and the reason; a 200 without a change says „Bereits so erfasst.“', async () => {
    const { calls } = await tab({
      ...reads({ payments: paymentsOf([payment({ version: 4 })]) }),
      [cmd(`payments/${PAYMENT}/unlink`)]: [() => json(200, payment({ version: 4 }), { etag: '"4"' })],
    });
    click('Lösen');
    type('Grund', 'Falsche Buchung');
    click('Weiter');
    expect(writes(calls)).toEqual([]);
    click('Ja, lösen');
    expect(await screen.findByText('Bereits so erfasst.')).toBeTruthy();
    expect(sent(calls, cmd(`payments/${PAYMENT}/unlink`))).toEqual([{ ifMatch: '"4"', key: null, body: { reason: 'Falsche Buchung' } }]);
  });

  it("„Zahlung verknüpfen“ (question 5): the property's bookings in the range, only outflows; the amount prefilled; `null` for the price; `PAYMENT_EXCEEDS_PRICE` as sent, the draft kept (edge case 6)", async () => {
    const outflow = listItem({
      direction: 'OUTFLOW',
      status: 'CONFIRMED',
      amount: { amount: '30000.00', currency: 'EUR' },
      bookingDate: '2026-04-02',
      description: 'Kaufpreisrate',
    });
    const inflow = listItem({ transactionId: TX_REPLACEMENT, direction: 'INFLOW', status: 'CONFIRMED', description: 'Miete' });
    const { calls } = await tab({
      [BOOKINGS]: [() => json(200, page([outflow, inflow], { pageSize: 50 }))],
      [cmd('payments')]: [
        () =>
          envelope(409, 'INVARIANT_VIOLATION', {
            reason: 'PAYMENT_EXCEEDS_PRICE',
            expected: { amount: '250000.00', currency: 'EUR' },
            paid: { amount: '240000.00', currency: 'EUR' },
            remaining: { amount: '10000.00', currency: 'EUR' },
          }),
        () => json(201, payment({ acquisitionCostId: COST })),
      ],
    });
    click('Zahlung verknüpfen');
    type('bis', '2026-04-30');
    click('Buchungen suchen');
    const options = await screen.findByRole('list', { name: 'Buchungen' });
    expect(within(options).getAllByRole('radio')).toHaveLength(1);
    expect(within(options).queryByText(/Miete/)).toBeNull();
    expect(new URL(callsOf(calls, BOOKINGS)[0]?.url ?? '', 'https://x').search).toBe(
      `?propertyReferenceId=${PROPERTY}&status=CONFIRMED%2CRECONCILED&current=true&bookingDateFrom=2026-03-01&bookingDateTo=2026-04-30&page=1&pageSize=50`,
    );
    fireEvent.click(within(options).getByRole('radio'));
    expect(screen.getByLabelText<HTMLInputElement>('Betrag').value).toBe('30000,00');
    fireEvent.change(screen.getByLabelText('für'), { target: { value: 'kaufpreis' } });
    click('Angaben prüfen');
    expect(screen.getByText('für: Kaufpreis')).toBeTruthy();
    expect(writes(calls)).toEqual([]);
    click('Ja, Zahlung verknüpfen');
    expect(await screen.findByText(/Den Kaufpreis \(250\.000,00 €, bezahlt 240\.000,00 €\); offen sind 10\.000,00 €\./i)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Betrag').value).toBe('30000,00');
    fireEvent.change(screen.getByLabelText('für'), { target: { value: COST } });
    click('Angaben prüfen');
    click('Ja, Zahlung verknüpfen');
    await settle();
    expect(sent(calls, cmd('payments'))).toEqual([
      { ifMatch: null, key: 'key-1', body: { transactionId: TX, acquisitionCostId: null, amount: { amount: '30000.00', currency: 'EUR' } } },
      { ifMatch: null, key: 'key-2', body: { transactionId: TX, acquisitionCostId: COST, amount: { amount: '30000.00', currency: 'EUR' } } },
    ]);
  });

  it('`PAYMENT_EXCEEDS_TRANSACTION` names `available` as sent', async () => {
    const outflow = listItem({ direction: 'OUTFLOW', status: 'CONFIRMED', amount: { amount: '500.00', currency: 'EUR' } });
    await tab({
      [BOOKINGS]: [() => json(200, page([outflow], { pageSize: 50 }))],
      [cmd('payments')]: [
        () =>
          envelope(409, 'INVARIANT_VIOLATION', {
            reason: 'PAYMENT_EXCEEDS_TRANSACTION',
            transactionAmount: { amount: '500.00', currency: 'EUR' },
            linkedAmount: { amount: '400.00', currency: 'EUR' },
            available: { amount: '100.00', currency: 'EUR' },
          }),
      ],
    });
    click('Zahlung verknüpfen');
    click('Buchungen suchen');
    fireEvent.click(within(await screen.findByRole('list', { name: 'Buchungen' })).getByRole('radio'));
    fireEvent.change(screen.getByLabelText('für'), { target: { value: 'kaufpreis' } });
    click('Angaben prüfen');
    click('Ja, Zahlung verknüpfen');
    expect(await screen.findByText(/Betrag der Buchung \(500,00 €, bereits verknüpft 400,00 €\); verfügbar sind 100,00 €\./)).toBeTruthy();
  });
});
