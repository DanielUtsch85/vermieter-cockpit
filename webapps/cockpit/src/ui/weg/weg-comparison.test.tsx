// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { envelope, json } from '../../api/fetch.test-support';
import type { WegAnnualStatementDto } from '../../api/weg-statements';
import { transactionPath, wegEntryPath } from '../../routing';
import { page, REALM_A } from '../../transactions/fixtures.test-support';
import {
  comparison,
  membership,
  MEMBERSHIP,
  SETTLE_TX,
  SPLIT_TX,
  statement,
  STATEMENT,
  STATEMENT_2,
  STATEMENT_PREV,
  weg,
  WEG,
} from '../../weg/fixtures.test-support';
import { callsOf, settle } from '../financing/financing.test-support';
import { wegArea } from './weg.test-support';

/**
 * The comparison on a statement's page (VC-X-127 rule 8, edge cases 4 and 6; test 7; mutations 4, 5 and 10). Every
 * figure as the backend sends it, signed; no figure computed in the cockpit. Synthetic data only.
 */

const COMPARISON = `GET /api/v1/weg-annual-statements/${STATEMENT}/comparison`;
const eur = (amount: string) => ({ amount, currency: 'EUR' as const });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const many = (body: unknown, n = 8, headers: Record<string, string> = {}) => Array.from({ length: n }, () => () => json(200, body, headers));
const href = (id: string) => `${wegEntryPath(REALM_A, WEG, 'jahresabrechnung', id)}?mitgliedschaft=${MEMBERSHIP}`;

beforeEach(() => window.history.pushState(null, '', '/'));
afterEach(cleanup);

async function detail(s: WegAnnualStatementDto, answers: (() => Response)[]) {
  const area = wegArea(
    {
      [`GET /api/v1/wegs/${WEG}`]: many(weg()),
      [`GET /api/v1/wegs/${WEG}/memberships`]: many(page([membership()])),
      [`GET /api/v1/weg-annual-statements/${s.statementId}`]: many(s, 8, { etag: `"${s.version}"` }),
      [`GET /api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`]: many(page([s])),
      [COMPARISON]: answers,
    },
    href(s.statementId),
  );
  await screen.findByRole('region', { name: /^Jahresabrechnung 2026/ });
  await settle();
  await settle();
  return area;
}

const region = () => screen.getByRole('region', { name: 'Abgleich' });

describe('the comparison (rule 8, test 7)', () => {
  it('per class bezahlt, tatsächlich, Differenz as sent, signed; the advances with „nicht bezahlte Vorschüsse“; a negative Abrechnungsspitze stays negative (mutation 4)', async () => {
    const { calls } = await detail(
      statement({ status: 'CONFIRMED' }),
      many(
        comparison({
          advances: { requested: eur('1200.00'), counted: eur('1100.00'), unpaidAdvances: eur('100.00') },
          settlementPeak: eur('-45.10'),
          settlement: { settledBy: [], settled: eur('0.00'), open: eur('-45.10') },
        }),
      ),
    );
    expect(callsOf(calls, COMPARISON)).toHaveLength(1);
    const table = within(region()).getByRole('table', { name: 'Je Klasse' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Klasse', 'bezahlt (aus bestätigten Buchungen)', 'tatsächlich (laut Abrechnung)', 'Differenz']);
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => plain(row.textContent)),
    ).toEqual(['Umlagefähig100,00 €150,60 €50,60 €', 'Nicht umlagefähig20,00 €0,00 €-20,00 €', 'Rücklage0,00 €0,00 €0,00 €']);
    expect(plain(within(region()).getByLabelText('Vorschüsse').textContent)).toBe(
      'Vorschüsse angefordert1.200,00 €Vorschüsse gezählt1.100,00 €nicht bezahlte Vorschüsse100,00 €',
    );
    expect(plain(within(region()).getByLabelText('Abrechnungsspitze').textContent)).toBe('Abrechnungsspitze-45,10 €Guthabenausgeglichen0,00 €offen-45,10 €');
    expect(within(region()).getByText('Noch keine Buchung gleicht diese Abrechnung aus.')).toBeTruthy();
  });

  it('the settling bookings with links, a payment on the superseded predecessor named apart; the withdrawals as printed; every flag with its links (edge case 6, mutation 10)', async () => {
    await detail(
      statement({ status: 'CONFIRMED', supersedes: STATEMENT_PREV }),
      many(
        comparison({
          settlement: {
            settledBy: [
              { transactionId: SETTLE_TX, statementId: STATEMENT, bookingDate: '2027-04-02', amount: eur('20.00') },
              { transactionId: SPLIT_TX, statementId: STATEMENT_PREV, bookingDate: '2027-02-10', amount: eur('10.60') },
            ],
            settled: eur('30.60'),
            open: eur('0.00'),
          },
          reserveWithdrawals: [{ position: 1, description: 'Dach', withdrawal: eur('8000.00'), unitShare: eur('100.40'), date: '2026-09-01' }],
          flags: [
            { code: 'SETTLED_AGAINST_SUPERSEDED', details: { transactionIds: [SPLIT_TX] } },
            { code: 'UNCOUNTED_WEG_SPLITS', details: { transactionIds: [SETTLE_TX, SPLIT_TX] } },
            { code: 'PAID_DIFFERS_FROM_PRINTED', details: { block: 'HAUSGELD', counted: eur('1100.00'), printed: eur('1200.00') } },
            { code: 'SUPERSEDED', details: { supersededBy: STATEMENT_2 } },
            { code: 'SOMETHING_NEW', details: {} },
          ],
        }),
      ),
    );
    const settling = within(region())
      .getAllByRole('listitem')
      .filter((li) => li.parentElement?.getAttribute('aria-label') === 'Ausgleichende Buchungen');
    expect(settling.map((li) => plain(li.textContent))).toEqual([
      `Buchung ${SETTLE_TX.slice(0, 8)} vom 02.04.2027: 20,00 €`,
      `Buchung ${SPLIT_TX.slice(0, 8)} vom 10.02.2027: 10,60 € – Zahlung auf die ersetzte Abrechnung ${STATEMENT_PREV.slice(0, 8)}`,
    ]);
    expect(
      within(settling[1] ?? document.body)
        .getByRole('link', { name: STATEMENT_PREV.slice(0, 8) })
        .getAttribute('href'),
    ).toBe(href(STATEMENT_PREV));
    expect(
      within(settling[0] ?? document.body)
        .getByRole('link')
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, SETTLE_TX));
    const withdrawals = within(region()).getByRole('table', { name: 'Entnahmen aus der Rücklage (wie gedruckt)' });
    expect(plain(within(withdrawals).getAllByRole('row')[1]?.textContent)).toBe('1Dach01.09.20268.000,00 €100,40 €');
    const flags = within(region()).getByRole('list', { name: 'Hinweise zum Abgleich' });
    const items = [...flags.children].map((li) => li as HTMLElement);
    expect(items.map((li) => plain(li.firstChild?.textContent))).toEqual([
      'Eine Buchung gleicht eine ersetzte Vorgängerabrechnung aus; sie zählt zum Ausgleich dieser Abrechnung.',
      '2 Buchungen der Wohnung im Zeitraum sind noch nicht bestätigt und zählen noch nicht als bezahlt.',
      'Hausgeld: aus bestätigten Buchungen gezählt 1.100,00 €, laut Abrechnung bezahlt 1.200,00 €. Vielleicht fehlt ein Import oder eine Buchung liegt in einem anderen Jahr.',
      'Diese Abrechnung ist ersetzt. Der Abgleich zeigt ihre eigenen Zahlen und nur die Buchungen auf sie und ihre Vorgänger.',
      'Hinweis SOMETHING_NEW',
    ]);
    expect(
      within(items[0] ?? document.body)
        .getByRole('link', { name: `Buchung ${SPLIT_TX.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(transactionPath(REALM_A, SPLIT_TX));
    expect(within(items[1] ?? document.body).getAllByRole('link')).toHaveLength(2);
    expect(
      within(items[3] ?? document.body)
        .getByRole('link', { name: `Nachfolger ${STATEMENT_2.slice(0, 8)}` })
        .getAttribute('href'),
    ).toBe(href(STATEMENT_2));
  });

  it('a SUPERSEDED statement is compared too; a DRAFT and a VOID one never (mutation 5); a refusal of the read shows its text', async () => {
    const superseded = await detail(statement({ status: 'SUPERSEDED', supersededBy: STATEMENT_2 }), many(comparison({ status: 'SUPERSEDED' })));
    expect(callsOf(superseded.calls, COMPARISON)).toHaveLength(1);
    expect(region()).toBeTruthy();
    cleanup();
    for (const status of ['DRAFT', 'VOID'] as const) {
      const { calls } = await detail(statement({ status }), []);
      expect(callsOf(calls, COMPARISON)).toEqual([]);
      expect(screen.queryByRole('region', { name: 'Abgleich' })).toBeNull();
      cleanup();
    }
    await detail(statement({ status: 'CONFIRMED' }), [
      () => envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CONFIRMED' }),
      () => envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CONFIRMED' }),
      () => envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CONFIRMED' }),
      () => envelope(409, 'CONFLICT', { reason: 'STATEMENT_NOT_CONFIRMED' }),
    ]);
    await settle();
    expect(within(region()).getByRole('alert')).toBeTruthy();
  });
});
